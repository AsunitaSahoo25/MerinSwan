import http from "node:http";
import { appendFile, mkdir, readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT) || 5173;
const dataDir = path.join(root, "data");
const inquiriesFile = path.join(dataDir, "inquiries.jsonl");
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const ALLOWED_SERVICES = new Set([
  "Website Development",
  "Website Redesign",
  "Web Application",
  "UI/UX Design",
  "E-commerce",
  "Landing Page / Marketing Site",
  "Maintenance & Support",
  "Something else",
]);
const ALLOWED_TIMELINES = new Set([
  "As soon as possible",
  "Within a month",
  "Just exploring",
]);

const types = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
};

function sendJson(res, status, payload) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(JSON.stringify(payload));
}

async function readJsonBody(req, maxBytes = 64 * 1024) {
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

function validateInquiry(body) {
  const errors = {};
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const email = typeof body.email === "string" ? body.email.trim() : "";
  const service = typeof body.service === "string" ? body.service.trim() : "";
  const idea = typeof body.idea === "string" ? body.idea.trim() : "";
  const timeline = typeof body.timeline === "string" ? body.timeline.trim() : "";

  if (name.length < 2) errors.name = "Please enter your name.";
  if (!email) {
    errors.email = "Please enter your email address.";
  } else if (!EMAIL_RE.test(email)) {
    errors.email = "Please enter a valid email address, like you@company.com.";
  }
  if (!ALLOWED_SERVICES.has(service)) {
    errors.service = "Please select what you are looking for.";
  }
  if (!idea) {
    errors.idea = "Please tell us a little about your idea.";
  }
  if (!ALLOWED_TIMELINES.has(timeline)) {
    errors.timeline = "Please choose when you are looking to start.";
  }

  return {
    errors,
    data: { name, email, service, idea, timeline },
  };
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://localhost");
    let pathname = decodeURIComponent(url.pathname);

    if (pathname === "/api/contact") {
      if (req.method !== "POST") {
        sendJson(res, 405, { ok: false, error: "Method not allowed." });
        return;
      }

      let body;
      try {
        body = await readJsonBody(req);
      } catch (err) {
        const status = err.status === 413 ? 413 : 400;
        sendJson(res, status, { ok: false, error: "Invalid request payload." });
        return;
      }

      const { errors, data } = validateInquiry(body);
      if (Object.keys(errors).length > 0) {
        sendJson(res, 400, {
          ok: false,
          error: "Please review the highlighted fields.",
          errors,
        });
        return;
      }

      const record = {
        id: randomUUID(),
        receivedAt: new Date().toISOString(),
        ...data,
      };

      await mkdir(dataDir, { recursive: true });
      await appendFile(inquiriesFile, `${JSON.stringify(record)}\n`, "utf8");
      console.log(`New inquiry received (${record.id}) from ${record.name} <${record.email}>`);

      sendJson(res, 201, {
        ok: true,
        id: record.id,
        receivedAt: record.receivedAt,
      });
      return;
    }

    if (pathname === "/") pathname = "/index.html";

    const file = path.join(root, pathname);
    if (!file.startsWith(root + path.sep) && file !== root) {
      res.writeHead(403).end("Forbidden");
      return;
    }

    const data = await readFile(file);
    res.writeHead(200, {
      "Content-Type": types[path.extname(file).toLowerCase()] || "application/octet-stream",
      "Cache-Control": "no-cache",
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

server.listen(port, "127.0.0.1", () => {
  console.log(`MirenSwan running at http://127.0.0.1:${port}`);
});
