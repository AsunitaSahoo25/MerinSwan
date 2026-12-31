import nodemailer from "nodemailer";

let cachedTransporter = null;

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function getTransporter() {
  if (cachedTransporter) return cachedTransporter;

  const host = process.env.SMTP_HOST?.trim();
  const port = Number(process.env.SMTP_PORT) || 587;
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS?.trim();

  if (!host || !user || !pass) return null;

  cachedTransporter = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass },
  });

  return cachedTransporter;
}

function buildEmailContent(inquiry) {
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

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; color: #13273f; line-height: 1.6;">
      <h2 style="margin: 0 0 12px;">New MirenSwan Inquiry</h2>
      <p style="margin: 0 0 16px; color: #31485f;">A new inquiry was saved to Supabase.</p>
      <table style="border-collapse: collapse; width: 100%; max-width: 600px;">
        <tr><td style="padding: 6px 12px 6px 0; font-weight: 600;">Name</td><td style="padding: 6px 0;">${escapeHtml(inquiry.name)}</td></tr>
        <tr><td style="padding: 6px 12px 6px 0; font-weight: 600;">Email</td><td style="padding: 6px 0;">${escapeHtml(inquiry.email)}</td></tr>
        <tr><td style="padding: 6px 12px 6px 0; font-weight: 600;">Service</td><td style="padding: 6px 0;">${escapeHtml(inquiry.service)}</td></tr>
        ${inquiry.timeline ? `<tr><td style="padding: 6px 12px 6px 0; font-weight: 600;">Timeline</td><td style="padding: 6px 0;">${escapeHtml(inquiry.timeline)}</td></tr>` : ""}
        <tr><td style="padding: 6px 12px 6px 0; font-weight: 600;">Submitted</td><td style="padding: 6px 0;">${escapeHtml(inquiry.created_at)}</td></tr>
        <tr><td style="padding: 6px 12px 6px 0; font-weight: 600;">Record ID</td><td style="padding: 6px 0;">${escapeHtml(inquiry.id)}</td></tr>
      </table>
      <h3 style="margin: 18px 0 8px;">Project Description</h3>
      <p style="margin: 0; white-space: pre-wrap; background: #f6f9fc; padding: 12px 14px; border-radius: 8px;">${escapeHtml(inquiry.description)}</p>
    </div>
  `.trim();

  return { subject, text, html };
}

/**
 * Sends a team notification email after an inquiry is persisted.
 * Prefers Resend when RESEND_API_KEY is configured, otherwise falls back to Nodemailer SMTP.
 * Skips cleanly when email credentials are not configured.
 */
export async function sendInquiryNotification(inquiry) {
  const to = process.env.TEAM_EMAIL?.trim();
  const from = process.env.RESEND_FROM?.trim() || "MirenSwan Inquiries <no-reply@mirenswan.com>";

  if (!to) {
    return { sent: false, skipped: true, reason: "TEAM_EMAIL not configured" };
  }

  const { subject, text, html } = buildEmailContent(inquiry);

  const resendKey = process.env.RESEND_API_KEY?.trim();
  if (resendKey) {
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
        html,
      }),
    });

    if (!res.ok) {
      throw new Error(`Resend request failed with status ${res.status}`);
    }

    return { sent: true, provider: "resend" };
  }

  const transporter = getTransporter();
  if (!transporter) {
    return { sent: false, skipped: true, reason: "Email credentials not configured" };
  }

  await transporter.sendMail({
    from,
    to,
    replyTo: inquiry.email,
    subject,
    text,
    html,
  });

  return { sent: true, provider: "nodemailer" };
}
