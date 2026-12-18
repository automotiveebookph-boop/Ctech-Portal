import type { ReminderType, RetentionPayload } from "@/lib/retention-types";
import { BUSINESS } from "@/lib/business";
import { DEFAULT_BOOKING_URL, buildPmsReminder } from "@/lib/floor";
import { getFleetAdmin } from "@/server/fleet-admin.server";
import { escapeHtml, resendConfigured, reviewUrl, sendCustomerEmail } from "@/server/email.server";
import { sendShopSms, smsConfigured } from "@/server/sms.server";
import { sendTelegram, telegramConfigured } from "@/server/telegram.server";

type QueueRow = {
  id: string;
  reminder_type: ReminderType;
  status: string;
  scheduled_for: string;
  customer_id: string | null;
  client_id: string | null;
  vehicle_id: string | null;
  target_km: number | null;
  payload: RetentionPayload | null;
};

type Contact = {
  name: string;
  email: string;
  phone: string;
  vehicle: string;
  plate: string;
  serviceDate: string;
  service: string;
  odometer: number | null;
  targetKm: number | null;
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function payloadOf(row: QueueRow): RetentionPayload {
  return row.payload && typeof row.payload === "object" ? row.payload : {};
}

function vehicleLabel(payload: RetentionPayload): string {
  const named = [payload.year, payload.make, payload.model].filter(Boolean).join(" ");
  const plate = text(payload.plate_number);
  if (named && plate) return `${named} (${plate})`;
  return named || plate || "your vehicle";
}

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export function cronAuthorized(
  request: Request,
): { ok: true } | { ok: false; status: number; error: string } {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return { ok: false, status: 503, error: "CRON_SECRET is not configured." };
  }
  const header = request.headers.get("x-cron-secret") ?? "";
  const auth = request.headers.get("authorization") ?? "";
  const bearer = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
  if (safeEqual(header, secret) || safeEqual(bearer, secret)) return { ok: true };
  return { ok: false, status: 401, error: "Unauthorized." };
}

async function loadContacts(rows: QueueRow[]): Promise<Map<string, Contact>> {
  const admin = getFleetAdmin();
  const customerIds = [...new Set(rows.map((row) => row.customer_id).filter(Boolean))] as string[];
  const clientIds = [...new Set(rows.map((row) => row.client_id).filter(Boolean))] as string[];

  const customers = new Map<
    string,
    { full_name: string | null; email: string | null; phone: string | null }
  >();
  const clients = new Map<
    string,
    {
      company_name: string | null;
      fleet_manager: string | null;
      email: string | null;
      contact_number: string | null;
    }
  >();

  if (customerIds.length) {
    const { data } = await admin
      .from("customers")
      .select("id, full_name, email, phone")
      .in("id", customerIds);
    for (const row of data ?? []) customers.set(row.id, row);
  }
  if (clientIds.length) {
    const { data } = await admin
      .from("fleet_clients")
      .select("id, company_name, fleet_manager, email, contact_number")
      .in("id", clientIds);
    for (const row of data ?? []) clients.set(row.id, row);
  }

  const contacts = new Map<string, Contact>();
  for (const row of rows) {
    const payload = payloadOf(row);
    const customer = row.customer_id ? customers.get(row.customer_id) : undefined;
    const client = row.client_id ? clients.get(row.client_id) : undefined;
    const odometer = typeof payload.odometer_km === "number" ? payload.odometer_km : null;
    contacts.set(row.id, {
      name:
        text(customer?.full_name) ||
        text(client?.company_name) ||
        text(client?.fleet_manager) ||
        text(payload.customer_name) ||
        "there",
      email: text(customer?.email) || text(client?.email) || text(payload.customer_email),
      phone: text(customer?.phone) || text(client?.contact_number) || text(payload.customer_phone),
      vehicle: vehicleLabel(payload),
      plate: text(payload.plate_number),
      serviceDate: text(payload.service_date),
      service: text(payload.service_performed),
      odometer,
      targetKm: row.target_km ?? (odometer && odometer > 0 ? odometer + 5000 : null),
    });
  }
  return contacts;
}

async function mark(id: string, patch: Record<string, unknown>): Promise<void> {
  const { error } = await getFleetAdmin()
    .from("retention_queue")
    .update(patch)
    .eq("id", id)
    .eq("status", "queued");
  if (error) throw new Error(error.message);
}

export async function runRetentionQueue(request: Request): Promise<Record<string, unknown>> {
  const url = new URL(request.url);
  const limit = Math.min(100, Math.max(1, Number(url.searchParams.get("limit") ?? "40") || 40));
  const admin = getFleetAdmin();
  const now = new Date().toISOString();
  const review = reviewUrl();
  const reviewUrlRaw = process.env.CTECH_GOOGLE_REVIEW_URL?.trim() ?? "";
  const notes: string[] = [];
  let skippedReviews = 0;
  // Review rows stay queued when the link is missing. Keep them out of the
  // limited batch so they cannot crowd out PMS reminders that are ready to send.
  if (!review) {
    const reason = reviewUrlRaw
      ? "CTECH_GOOGLE_REVIEW_URL is not a valid http(s) URL; google_review emails were left queued."
      : "CTECH_GOOGLE_REVIEW_URL is not set; google_review emails were left queued.";
    notes.push(reason);
    console.info(`[retention] ${reason}`);
    const pending = await admin
      .from("retention_queue")
      .select("id", { count: "exact", head: true })
      .eq("status", "queued")
      .eq("reminder_type", "google_review")
      .lte("scheduled_for", now);
    if (pending.error) throw new Error(pending.error.message);
    skippedReviews = pending.count ?? 0;
  }

  let query = admin
    .from("retention_queue")
    .select(
      "id, reminder_type, status, scheduled_for, customer_id, client_id, vehicle_id, target_km, payload",
    )
    .eq("status", "queued")
    .lte("scheduled_for", now)
    .order("scheduled_for", { ascending: true })
    .limit(limit);
  if (!review) query = query.neq("reminder_type", "google_review");
  const { data, error } = await query;
  if (error) throw new Error(error.message);

  const due = (data ?? []) as QueueRow[];
  const contacts = await loadContacts(due);
  const results: Array<Record<string, unknown>> = [];
  let sent = 0;
  let failed = 0;

  for (const row of due) {
    const contact = contacts.get(row.id);
    if (!contact) continue;
    try {
      if (row.reminder_type === "google_review") {
        await sendReview(row, contact, review!);
      } else {
        await sendPms(row, contact);
      }
      sent += 1;
      results.push({ id: row.id, type: row.reminder_type, status: "sent" });
    } catch (err) {
      failed += 1;
      const message = err instanceof Error ? err.message : String(err);
      console.error(`[retention] ${row.id} ${row.reminder_type}: ${message}`);
      await getFleetAdmin()
        .from("retention_queue")
        .update({ status: "failed", last_error: message.slice(0, 500), sent_at: null })
        .eq("id", row.id)
        .eq("status", "queued");
      results.push({
        id: row.id,
        type: row.reminder_type,
        status: "failed",
        error: message.slice(0, 300),
      });
    }
  }

  return {
    processed: due.length,
    sent,
    failed,
    skipped_reviews: skippedReviews,
    notes,
    results,
  };
}

async function sendReview(row: QueueRow, contact: Contact, url: string): Promise<void> {
  if (!resendConfigured()) throw new Error("RESEND_API_KEY is not set.");
  if (!EMAIL_RE.test(contact.email)) {
    throw new Error("No customer email on file — review email was not sent.");
  }
  const first = contact.name.split(" ")[0] || "there";
  await sendCustomerEmail({
    to: contact.email,
    subject: "How was your visit to C-Tech Automotive?",
    heading: "Thank you for trusting us",
    paragraphs: [
      `Hi ${escapeHtml(first)},`,
      `Your ${escapeHtml(contact.vehicle)} was just in the shop. If we took care of you, a short Google review helps other drivers in Pulilan find C-Tech.`,
      `<a href="${escapeHtml(url)}">Leave a Google review</a>`,
      `Questions? Call us at ${escapeHtml(BUSINESS.phones)}.`,
    ],
    idempotencyKey: `retention-${row.id}-google-review`,
  });
  await mark(row.id, { status: "sent", sent_at: new Date().toISOString(), last_error: null });
}

function bookingLink(payload: RetentionPayload): string {
  const fromPayload = text(payload.booking_url);
  if (/^https?:\/\//i.test(fromPayload)) return fromPayload;
  const fromEnv = process.env.CTECH_BOOKING_URL?.trim() || "";
  if (/^https?:\/\//i.test(fromEnv)) return fromEnv;
  return DEFAULT_BOOKING_URL;
}

function isFloorPms(payload: RetentionPayload): boolean {
  return payload.taglish === true || payload.source === "floor";
}

async function sendPmsSmsOnce(
  row: QueueRow,
  contact: Contact,
  payload: RetentionPayload,
): Promise<void> {
  if (!isFloorPms(payload) || payload.pms_sms_sent || !smsConfigured() || !contact.phone) return;
  const copy = buildPmsReminder({
    firstName: contact.name.split(" ")[0] || "",
    vehicle: contact.vehicle,
    nextDate: text(payload.next_pms_date) || null,
    months: typeof payload.pms_months === "number" ? payload.pms_months : null,
    bookingUrl: bookingLink(payload),
    phones: BUSINESS.phones,
  });
  const sms = await sendShopSms(contact.phone, copy.sms);
  if (!sms.sent) return;
  const next = { ...payload, pms_sms_sent: true };
  await getFleetAdmin()
    .from("retention_queue")
    .update({ payload: next })
    .eq("id", row.id)
    .eq("status", "queued");
}

async function sendPms(row: QueueRow, contact: Contact): Promise<void> {
  if (!telegramConfigured()) {
    throw new Error("TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID is not set. PMS alert was not sent.");
  }
  const payload = payloadOf(row);
  const floor = isFloorPms(payload);
  const when = floor
    ? `Interval chosen on the shop floor: ${
        typeof payload.pms_months === "number" ? `${payload.pms_months} months` : "custom date"
      }${text(payload.next_pms_date) ? ` · due ${text(payload.next_pms_date)}` : ""}.`
    : "Scheduled follow-up: 6 months or 5,000 km after the completed job.";
  const kmLine = contact.targetKm
    ? `Next PMS target: about ${contact.targetKm.toLocaleString("en-PH")} km (5,000 km after the last reading${contact.odometer ? ` of ${contact.odometer.toLocaleString("en-PH")} km` : ""}).`
    : floor
      ? "Odometer was not recorded on the shop floor, so this follow-up uses the date the shop picked."
      : "Odometer was not recorded, so follow up on the 6-month mark.";
  const emailLine = EMAIL_RE.test(contact.email)
    ? `Customer email: ${contact.email}`
    : "No customer email on file — please call.";

  await sendTelegram(
    [
      "PMS reminder due — C-Tech Automotive",
      "",
      `Customer: ${contact.name}`,
      `Phone: ${contact.phone || "—"}`,
      emailLine,
      `Vehicle: ${contact.vehicle}`,
      contact.serviceDate
        ? `Last service: ${contact.serviceDate}${contact.service ? ` · ${contact.service}` : ""}`
        : "",
      kmLine,
      when,
      floor ? `Booking link in the customer message: ${bookingLink(payload)}` : "",
      "",
      "Please follow up. This alert is Telegram only.",
    ]
      .filter(Boolean)
      .join("\n"),
  );

  await sendPmsSmsOnce(row, contact, payload);

  let emailNote: string | null = null;
  if (EMAIL_RE.test(contact.email)) {
    if (!resendConfigured()) {
      emailNote = "Telegram sent. RESEND_API_KEY is not set, so the customer email was not sent.";
    } else if (floor) {
      const copy = buildPmsReminder({
        firstName: contact.name.split(" ")[0] || "po",
        vehicle: contact.vehicle,
        nextDate: text(payload.next_pms_date) || null,
        months: typeof payload.pms_months === "number" ? payload.pms_months : null,
        bookingUrl: bookingLink(payload),
        phones: BUSINESS.phones,
      });
      try {
        await sendCustomerEmail({
          to: contact.email,
          subject: copy.subject,
          heading: "Oras na para sa susunod na PMS",
          paragraphs: copy.paragraphs.map((paragraph) => escapeHtml(paragraph)),
          idempotencyKey: `retention-${row.id}-pms-due`,
        });
      } catch (err) {
        emailNote =
          `Telegram sent. Customer email failed: ${err instanceof Error ? err.message : String(err)}`.slice(
            0,
            500,
          );
      }
    } else {
      const first = contact.name.split(" ")[0] || "there";
      const due = contact.targetKm
        ? `around ${contact.targetKm.toLocaleString("en-PH")} km or about six months after your last visit`
        : "about six months after your last visit";
      try {
        await sendCustomerEmail({
          to: contact.email,
          subject: `Your ${contact.vehicle} is coming up for PMS — C-Tech Automotive`,
          heading: "Time for the next PMS",
          paragraphs: [
            `Hi ${escapeHtml(first)},`,
            `Your ${escapeHtml(contact.vehicle)} is coming up for PMS ${escapeHtml(due)}. Shop slots for PMS and oil change are 8:00 AM, 10:00 AM, 1:00 PM, and 3:00 PM.`,
            `Reply to this email or call ${escapeHtml(BUSINESS.phones)} and we will reserve a slot.`,
          ],
          idempotencyKey: `retention-${row.id}-pms-due`,
        });
      } catch (err) {
        emailNote =
          `Telegram sent. Customer email failed: ${err instanceof Error ? err.message : String(err)}`.slice(
            0,
            500,
          );
      }
    }
  }

  await mark(row.id, {
    status: emailNote ? "failed" : "sent",
    sent_at: emailNote ? null : new Date().toISOString(),
    last_error: emailNote,
  });
  if (emailNote) {
    throw new Error(emailNote);
  }
}
