import { BUSINESS } from "@/lib/business";

const DEFAULT_FROM = "C-Tech Automotive <noreply@ctechautomotiveph.com>";

export function resendConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY);
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function shell(heading: string, paragraphs: string[]): string {
  const body = paragraphs
    .map(
      (paragraph) =>
        `<p style="margin:0 0 16px;color:#44403c;font-size:15px;line-height:1.6;">${paragraph}</p>`,
    )
    .join("");
  return `<!DOCTYPE html>
<html>
<body style="margin:0;padding:0;background:#f5f5f4;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f5f5f4;padding:32px 16px;">
    <tr><td align="center">
      <table width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;">
        <tr><td style="background:#0F1E3A;border-radius:12px 12px 0 0;padding:28px 32px;">
          <div style="color:#C9A227;font-size:12px;font-weight:700;letter-spacing:0.16em;">C-TECH AUTOMOTIVE</div>
          <div style="color:#ffffff;font-size:20px;font-weight:700;margin-top:6px;">${escapeHtml(heading)}</div>
        </td></tr>
        <tr><td style="background:#ffffff;padding:28px 32px;border-radius:0 0 12px 12px;">
          ${body}
          <p style="margin:24px 0 0;color:#78716c;font-size:12px;line-height:1.6;">
            ${escapeHtml(BUSINESS.name)} · ${escapeHtml(BUSINESS.address)}<br/>
            ${escapeHtml(BUSINESS.phones)} · ${escapeHtml(BUSINESS.email)}<br/>
            ${escapeHtml(BUSINESS.hours)}
          </p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

export async function sendCustomerEmail(input: {
  to: string;
  subject: string;
  heading: string;
  paragraphs: string[];
  idempotencyKey: string;
}): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) throw new Error("RESEND_API_KEY is not set.");
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      "Idempotency-Key": input.idempotencyKey,
    },
    body: JSON.stringify({
      from: process.env.RESEND_FROM_EMAIL || DEFAULT_FROM,
      to: [input.to],
      subject: input.subject,
      html: shell(input.heading, input.paragraphs),
    }),
  });
  if (!res.ok) {
    const detail = (await res.text()).slice(0, 400);
    throw new Error(`Resend ${res.status}: ${detail}`);
  }
}

export function reviewUrl(): string | null {
  const raw = process.env.CTECH_GOOGLE_REVIEW_URL?.trim();
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    return url.toString();
  } catch {
    return null;
  }
}

export { escapeHtml };
