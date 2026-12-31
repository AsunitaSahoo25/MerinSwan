import http from "node:http";
import crypto from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT) || 5173;
const host = process.env.HOST || "0.0.0.0";
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
};

const BLOCKED_STATIC_PREFIXES = [
  "/backend",
  "/data",
  "/.git",
  "/.vscode",
  "/.freebuff",
  "/.cloud-attachments",
  "/node_modules",
];

const BLOCKED_STATIC_FILES = new Set([
  "/server.mjs",
  "/package.json",
  "/package-lock.json",
  "/.env",
  "/.gitignore",
  "/.vercelignore",
  "/vercel.json",
]);

// Lightweight per-IP rate limiter for POST /api/inquiry (15 req / 15 min)
const rateBuckets = new Map();
const RATE_WINDOW_MS = 15 * 60 * 1000;
const RATE_MAX = 15;

function isRateLimited(req) {
  const forwarded = req.headers["x-forwarded-for"];
  const ip =
    (typeof forwarded === "string" ? forwarded.split(",")[0].trim() : "") ||
    req.socket?.remoteAddress ||
    "unknown";
  const now = Date.now();
  const entry = rateBuckets.get(ip);
  if (!entry || now > entry.resetAt) {
    rateBuckets.set(ip, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return false;
  }
  entry.count += 1;
  return entry.count > RATE_MAX;
}

function sendJson(res, status, payload) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  res.end(JSON.stringify(payload));
}

async function readJsonBody(req, maxBytes = 20 * 1024) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > maxBytes) {
      const err = new Error("Payload too large");
      err.status = 413;
      throw err;
    }
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString("utf8");
  return raw ? JSON.parse(raw) : {};
}

function validateInquiryPayload(body) {
  const errors = {};
  const src = body && typeof body === "object" ? body : {};

  const name = typeof src.name === "string" ? src.name.trim() : "";
  const email = typeof src.email === "string" ? src.email.trim() : "";
  const service = typeof src.service === "string" ? src.service.trim() : "";
  const description =
    typeof src.description === "string"
      ? src.description.trim()
      : typeof src.about === "string"
        ? src.about.trim()
        : "";
  const rawTimeline = typeof src.timeline === "string" ? src.timeline.trim() : "";
  const timeline = rawTimeline || null;

  if (name.length < 2) {
    errors.name = "Please enter your name (at least 2 characters).";
  } else if (name.length > 100) {
    errors.name = "Name must be 100 characters or fewer.";
  }

  if (!email) {
    errors.email = "Please enter your email address.";
  } else if (!EMAIL_RE.test(email) || email.length > 255) {
    errors.email = "Please enter a valid email address, such as you@company.com.";
  }

  if (service.length < 2) {
    errors.service = "Please choose the service you need.";
  } else if (service.length > 100) {
    errors.service = "Service selection is too long.";
  }

  if (!description) {
    errors.description = "Please share a little about your project.";
  } else if (description.length < 20) {
    errors.description = "Please share at least 20 characters so we have enough context.";
  } else if (description.length > 4000) {
    errors.description = "Project description must be 4000 characters or fewer.";
  }

  if (timeline && timeline.length > 50) {
    errors.timeline = "Timeline must be 50 characters or fewer.";
  }

  return {
    ok: Object.keys(errors).length === 0,
    errors,
    data: { name, email, service, description, timeline },
  };
}

function getSupabaseConfig() {
  const url = (process.env.SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const secretKey = (
    process.env.SUPABASE_SECRET_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SERVICE_KEY ||
    ""
  ).trim();
  if (!url || !secretKey) {
    return null;
  }
  return { url, secretKey };
}

async function insertInquiryIntoSupabase(data) {
  const cfg = getSupabaseConfig();
  if (!cfg) {
    const err = new Error("Supabase configuration missing on server.");
    err.code = "SUPABASE_NOT_CONFIGURED";
    throw err;
  }

  const response = await fetch(`${cfg.url}/rest/v1/inquiries`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: cfg.secretKey,
      Authorization: `Bearer ${cfg.secretKey}`,
      Prefer: "return=representation",
    },
    body: JSON.stringify({
      name: data.name,
      email: data.email,
      service: data.service,
      description: data.description,
      timeline: data.timeline,
      status: "new",
    }),
  });

  if (!response.ok) {
    const text = await response.text().catch(() => "");
    const err = new Error(`Supabase insert failed (${response.status}): ${text.slice(0, 300)}`);
    err.code = "SUPABASE_INSERT_FAILED";
    throw err;
  }

  const rows = await response.json();
  const inserted = Array.isArray(rows) ? rows[0] : rows;
  if (!inserted || !inserted.id) {
    const err = new Error("Supabase returned empty response after insert.");
    err.code = "SUPABASE_EMPTY_RESPONSE";
    throw err;
  }
  return inserted;
}

async function sendOptionalEmailNotification(inquiry) {
  const to = (process.env.TEAM_EMAIL || "").trim();
  const resendKey = (process.env.RESEND_API_KEY || "").trim();
  if (!to || !resendKey) return false;

  const from = (process.env.RESEND_FROM || "").trim() || "MirenSwan Inquiries <no-reply@mirenswan.com>";
  const subject = `New MirenSwan inquiry from ${inquiry.name} (${inquiry.service})`;
  const text = [
    "New project inquiry received:",
    "",
    `ID: ${inquiry.id}`,
    `Submitted: ${inquiry.created_at}`,
    `Status: ${inquiry.status}`,
    `Name: ${inquiry.name}`,
    `Email: ${inquiry.email}`,
    `Service: ${inquiry.service}`,
    inquiry.timeline ? `Timeline: ${inquiry.timeline}` : null,
    "",
    "Project description:",
    inquiry.description,
  ]
    .filter(Boolean)
    .join("\n");

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${resendKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: [to],
      reply_to: inquiry.email,
      subject,
      text,
    }),
  });

  if (!res.ok) {
    throw new Error(`Resend request failed with status ${res.status}`);
  }
  return true;
}

function timingSafeMatch(provided, expected) {
  if (typeof provided !== "string" || typeof expected !== "string" || !expected) return false;
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function escapeCsvCell(value) {
  const str = value == null ? "" : String(value);
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${safe.replaceAll('"', '""')}"`;
}

async function handleExportCsv(req, res) {
  const adminKey = (process.env.ADMIN_EXPORT_KEY || "").trim();
  if (!adminKey) {
    sendJson(res, 503, { ok: false, error: "CSV export is not configured on the server." });
    return;
  }
  const providedKey = String(req.headers["x-admin-key"] || "");
  if (!timingSafeMatch(providedKey, adminKey)) {
    sendJson(res, 401, { ok: false, error: "Unauthorized." });
    return;
  }

  const cfg = getSupabaseConfig();
  if (!cfg) {
    sendJson(res, 503, { ok: false, error: "Database service is not configured." });
    return;
  }

  const response = await fetch(
    `${cfg.url}/rest/v1/inquiries?select=id,name,email,service,description,timeline,status,created_at&order=created_at.desc`,
    {
      headers: {
        apikey: cfg.secretKey,
        Authorization: `Bearer ${cfg.secretKey}`,
      },
    }
  );
  if (!response.ok) {
    sendJson(res, 500, { ok: false, error: "Unable to export inquiries right now." });
    return;
  }
  const rows = await response.json();
  const headers = ["id", "name", "email", "service", "description", "timeline", "status", "created_at"];
  const lines = [
    headers.join(","),
    ...(Array.isArray(rows) ? rows : []).map((row) => headers.map((col) => escapeCsvCell(row[col])).join(",")),
  ];

  res.writeHead(200, {
    "Content-Type": "text/csv; charset=utf-8",
    "Content-Disposition": 'attachment; filename="inquiries.csv"',
    "Cache-Control": "no-store",
  });
  res.end(`\uFEFF${lines.join("\r\n")}\r\n`);
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://localhost");
    let pathname = decodeURIComponent(url.pathname);

    // Health check route
    if (pathname === "/api/health") {
      if (req.method !== "GET" && req.method !== "HEAD") {
        sendJson(res, 405, { ok: false, error: "Method not allowed." });
        return;
      }
      sendJson(res, 200, { ok: true, status: "ok", service: "MirenSwan API" });
      return;
    }

    // CSV export route (admin-only)
    if (pathname === "/api/inquiries/export.csv" || pathname === "/api/inquiry/export.csv") {
      if (req.method !== "GET") {
        sendJson(res, 405, { ok: false, error: "Method not allowed." });
        return;
      }
      await handleExportCsv(req, res);
      return;
    }

    // Inquiry submission route (supports both /api/inquiry and /api/inquiries)
    if (pathname === "/api/inquiry" || pathname === "/api/inquiries") {
      if (req.method === "OPTIONS") {
        res.writeHead(204, {
          Allow: "POST, OPTIONS",
          "Cache-Control": "no-store",
        });
        res.end();
        return;
      }
      if (req.method !== "POST") {
        sendJson(res, 405, { ok: false, error: "Method not allowed." });
        return;
      }
      if (isRateLimited(req)) {
        sendJson(res, 429, {
          ok: false,
          error: "Too many inquiries submitted from this address. Please wait a few minutes and try again.",
        });
        return;
      }

      let body;
      try {
        body = await readJsonBody(req);
      } catch (err) {
        const status = err.status === 413 ? 413 : 400;
        sendJson(res, status, {
          ok: false,
          error: status === 413 ? "Request payload too large." : "Invalid JSON payload.",
        });
        return;
      }

      const validation = validateInquiryPayload(body);
      if (!validation.ok) {
        sendJson(res, 400, {
          ok: false,
          error: "Please review the highlighted fields.",
          errors: validation.errors,
        });
        return;
      }

      let inserted;
      try {
        inserted = await insertInquiryIntoSupabase(validation.data);
      } catch (err) {
        if (err.code === "SUPABASE_NOT_CONFIGURED") {
          console.error("Supabase configuration error: set SUPABASE_URL and SUPABASE_SECRET_KEY.");
          sendJson(res, 503, {
            ok: false,
            error: "Inquiry service is not configured yet. Please try again later.",
          });
          return;
        }
        console.error("Supabase insert failed:", err.message);
        sendJson(res, 500, {
          ok: false,
          error: "Unable to save your inquiry right now. Please try again shortly.",
        });
        return;
      }

      let emailSent = false;
      try {
        emailSent = await sendOptionalEmailNotification(inserted);
      } catch (emailErr) {
        console.error("Notification email failed after DB insert:", emailErr?.message || "Unknown error");
      }

      sendJson(res, 201, {
        ok: true,
        id: inserted.id,
        status: inserted.status,
        createdAt: inserted.created_at,
        emailSent,
      });
      return;
    }

    if (pathname.startsWith("/api/")) {
      sendJson(res, 404, { ok: false, error: "Not found." });
      return;
    }

    // Static site serving (never expose server source, env, or backend files)
    if (pathname === "/") pathname = "/index.html";
    const lowerPath = pathname.toLowerCase();
    if (
      BLOCKED_STATIC_FILES.has(lowerPath) ||
      BLOCKED_STATIC_PREFIXES.some((prefix) => lowerPath === prefix || lowerPath.startsWith(prefix + "/")) ||
      path.basename(lowerPath).startsWith(".env")
    ) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" }).end("Not found");
      return;
    }

    const file = path.resolve(root, "." + pathname);
    if (!file.startsWith(root + path.sep) && file !== root) {
      res.writeHead(403).end("Forbidden");
      return;
    }

    const data = await readFile(file);
    res.writeHead(200, {
      "Content-Type": MIME_TYPES[path.extname(file).toLowerCase()] || "application/octet-stream",
      "Cache-Control": "no-cache",
      "X-Content-Type-Options": "nosniff",
    });
    res.end(data);
  } catch (err) {
    if (err?.code === "ENOENT") {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" }).end("Not found");
      return;
    }
    console.error("Server error:", err);
    res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" }).end("Internal server error");
  }
});

server.listen(port, host, () => {
  console.log(`MirenSwan running on http://${host}:${port}`);
});
