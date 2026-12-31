import crypto from "node:crypto";
import { getSupabaseClient } from "../config/supabase.js";
import { sendInquiryNotification } from "../services/email.service.js";
import { validateInquiryPayload } from "../validators/inquiry.validator.js";

function timingSafeMatch(provided, expected) {
  if (typeof provided !== "string" || typeof expected !== "string" || !expected) {
    return false;
  }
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

export async function createInquiry(req, res) {
  const validation = validateInquiryPayload(req.body);
  if (!validation.ok) {
    return res.status(400).json({
      ok: false,
      error: "Please review the highlighted fields.",
      errors: validation.errors,
    });
  }

  let supabase;
  try {
    supabase = getSupabaseClient();
  } catch (err) {
    console.error("Supabase configuration error:", err.message);
    return res.status(503).json({
      ok: false,
      error: "Inquiry service is not configured yet. Please try again later.",
    });
  }

  const { name, email, service, description, timeline } = validation.data;

  const { data: inserted, error: dbError } = await supabase
    .from("inquiries")
    .insert({
      name,
      email,
      service,
      description,
      timeline: timeline ?? null,
      status: "new",
    })
    .select("id, name, email, service, description, timeline, status, created_at")
    .single();

  if (dbError || !inserted) {
    console.error("Supabase insert failed:", dbError?.code || dbError?.message || "Unknown error");
    return res.status(500).json({
      ok: false,
      error: "Unable to save your inquiry right now. Please try again shortly.",
    });
  }

  let emailSent = false;
  try {
    const emailResult = await sendInquiryNotification(inserted);
    emailSent = Boolean(emailResult.sent);
  } catch (emailErr) {
    console.error("Notification email failed after DB insert:", emailErr?.message || "Unknown error");
  }

  return res.status(201).json({
    ok: true,
    id: inserted.id,
    status: inserted.status,
    createdAt: inserted.created_at,
    emailSent,
  });
}

export async function exportInquiriesCsv(req, res) {
  const adminKey = process.env.ADMIN_EXPORT_KEY?.trim();
  if (!adminKey) {
    return res.status(503).json({
      ok: false,
      error: "CSV export is not configured on the server.",
    });
  }

  const providedKey = req.get("x-admin-key") || "";
  if (!timingSafeMatch(providedKey, adminKey)) {
    return res.status(401).json({
      ok: false,
      error: "Unauthorized.",
    });
  }

  let supabase;
  try {
    supabase = getSupabaseClient();
  } catch (err) {
    console.error("Supabase configuration error:", err.message);
    return res.status(503).json({
      ok: false,
      error: "Database service is not configured.",
    });
  }

  const { data: rows, error: dbError } = await supabase
    .from("inquiries")
    .select("id, name, email, service, description, timeline, status, created_at")
    .order("created_at", { ascending: false });

  if (dbError) {
    console.error("Supabase export query failed:", dbError.code || dbError.message);
    return res.status(500).json({
      ok: false,
      error: "Unable to export inquiries right now.",
    });
  }

  const headers = ["id", "name", "email", "service", "description", "timeline", "status", "created_at"];
  const lines = [
    headers.join(","),
    ...(rows || []).map((row) => headers.map((col) => escapeCsvCell(row[col])).join(",")),
  ];

  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="inquiries.csv"');
  res.setHeader("Cache-Control", "no-store");

  return res.status(200).send(`\uFEFF${lines.join("\r\n")}\r\n`);
}
