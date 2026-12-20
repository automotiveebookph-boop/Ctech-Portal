export type ChatTurn = { role: "user" | "assistant"; content: string };

export type LeadDraft = {
  name: string;
  phone: string;
  email: string;
  vehicleMake: string;
  vehicleModel: string;
  vehicleYear: string;
  vehicleSummary: string;
  serviceNeeded: string;
  preferredDatetime: string;
  wantsBooking: boolean;
};

export type ChatRequestBody = {
  sessionId: string;
  messages: ChatTurn[];
};

const MAX_MESSAGES = 24;
const MAX_MESSAGE_CHARS = 2000;
const MAX_TOTAL_CHARS = 12000;
const MAX_BODY_CHARS = 32000;
const SESSION_RE = /^[A-Za-z0-9_-]{8,80}$/;
const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
const PHONE_RE = /(?:\+63|0)9\d{2}[\s-]?\d{3}[\s-]?\d{4}/;
const BOOKING_RE =
  /\b(book(?:ing)?|reserve|reservation|schedule|callback|call me back|call me|set an appointment)\b/i;

export function clip(value: string, max: number): string {
  let cleaned = "";
  for (const char of value.trim()) {
    const code = char.charCodeAt(0);
    if (code === 9 || code === 10 || code === 13 || code >= 32) cleaned += char;
  }
  return cleaned.length > max ? cleaned.slice(0, max) : cleaned;
}

export function phoneDigits(value: string): string {
  return value.replace(/\D/g, "");
}

export function last10Phone(value: string): string {
  const digits = phoneDigits(value);
  return digits.length >= 10 ? digits.slice(-10) : "";
}

export function extractEmail(text: string): string {
  return text.match(EMAIL_RE)?.[0]?.toLowerCase() ?? "";
}

export function extractPhone(text: string): string {
  const match = text.match(PHONE_RE)?.[0] ?? "";
  return match.replace(/[^\d+]/g, "");
}

export function looksLikeBookingRequest(text: string): boolean {
  return BOOKING_RE.test(text);
}

export function emptyLead(): LeadDraft {
  return {
    name: "",
    phone: "",
    email: "",
    vehicleMake: "",
    vehicleModel: "",
    vehicleYear: "",
    vehicleSummary: "",
    serviceNeeded: "",
    preferredDatetime: "",
    wantsBooking: false,
  };
}

function asText(value: unknown, max: number): string {
  return typeof value === "string" ? clip(value, max) : "";
}

export function leadFromModel(payload: unknown): LeadDraft {
  const lead = emptyLead();
  if (!payload || typeof payload !== "object") return lead;
  const root = payload as Record<string, unknown>;
  const raw =
    root.lead && typeof root.lead === "object" ? (root.lead as Record<string, unknown>) : {};
  lead.name = asText(raw.name, 120);
  lead.phone = asText(raw.phone, 40);
  lead.email = asText(raw.email, 160).toLowerCase();
  lead.vehicleMake = asText(raw.vehicle_make, 60);
  lead.vehicleModel = asText(raw.vehicle_model, 60);
  lead.vehicleYear = asText(raw.vehicle_year, 4);
  lead.vehicleSummary = asText(raw.vehicle_summary, 160);
  lead.serviceNeeded = asText(raw.service_needed, 200);
  lead.preferredDatetime = asText(raw.preferred_datetime, 120);
  lead.wantsBooking = root.wants_booking === true || raw.wants_booking === true;
  return lead;
}

export function mergeLead(modelLead: LeadDraft, userText: string): LeadDraft {
  const lead = { ...modelLead };
  if (!lead.phone) lead.phone = extractPhone(userText);
  if (!lead.email) lead.email = extractEmail(userText);
  if (!lead.wantsBooking && looksLikeBookingRequest(userText)) lead.wantsBooking = true;
  if (!lead.vehicleSummary && (lead.vehicleMake || lead.vehicleModel)) {
    lead.vehicleSummary = [lead.vehicleYear, lead.vehicleMake, lead.vehicleModel]
      .filter(Boolean)
      .join(" ");
  }
  const year = Number(lead.vehicleYear);
  if (!Number.isInteger(year) || year < 1980 || year > 2035) lead.vehicleYear = "";
  if (lead.email && !EMAIL_RE.test(lead.email)) lead.email = extractEmail(lead.email);
  return lead;
}

/** A lead is someone the shop can contact, with a reason to call. */
export function isQualifiedLead(lead: LeadDraft): boolean {
  const hasContact = Boolean(last10Phone(lead.phone) || lead.email);
  if (!hasContact) return false;
  if (lead.wantsBooking) return true;
  const hasName = Boolean(lead.name);
  const hasNeed = Boolean(lead.vehicleSummary || lead.vehicleMake || lead.serviceNeeded);
  return hasName && hasNeed;
}

/** YYYY-MM-DD on or after today in Manila, within the next year. */
export function parsePreferredDate(value: string, todayIso: string): string | null {
  const match = value.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
  if (!match) return null;
  const iso = match[1];
  if (iso < todayIso) return null;
  const latest = addDaysIso(todayIso, 370);
  if (iso > latest) return null;
  const [year, month, day] = iso.split("-").map(Number);
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return iso;
}

export function manilaTodayIso(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

function addDaysIso(iso: string, days: number): string {
  const [year, month, day] = iso.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function parseModelJson(text: string): unknown {
  const trimmed = text.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i)?.[1] ?? trimmed;
  const start = fenced.indexOf("{");
  const end = fenced.lastIndexOf("}");
  if (start === -1 || end <= start) return null;
  try {
    return JSON.parse(fenced.slice(start, end + 1));
  } catch {
    return null;
  }
}

export function validateChatBody(
  raw: string,
): { ok: true; body: ChatRequestBody } | { ok: false; status: number; error: string } {
  if (raw.length > MAX_BODY_CHARS) {
    return { ok: false, status: 413, error: "Message is too long." };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ok: false, status: 400, error: "Send a JSON body." };
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { ok: false, status: 400, error: "Body must be a JSON object." };
  }
  const record = parsed as Record<string, unknown>;
  const sessionRaw = typeof record.session_id === "string" ? record.session_id.trim() : "";
  if (sessionRaw && !SESSION_RE.test(sessionRaw)) {
    return { ok: false, status: 400, error: "session_id must be 8–80 letters, numbers, _ or -." };
  }
  if (!Array.isArray(record.messages) || record.messages.length === 0) {
    return { ok: false, status: 400, error: "messages must be a non-empty array." };
  }
  if (record.messages.length > MAX_MESSAGES) {
    return { ok: false, status: 400, error: `Send at most ${MAX_MESSAGES} messages.` };
  }
  const messages: ChatTurn[] = [];
  let total = 0;
  for (const item of record.messages) {
    if (!item || typeof item !== "object") {
      return { ok: false, status: 400, error: "Each message needs a role and content." };
    }
    const msg = item as Record<string, unknown>;
    if (msg.role !== "user" && msg.role !== "assistant") {
      return { ok: false, status: 400, error: "Message role must be user or assistant." };
    }
    if (typeof msg.content !== "string" || !msg.content.trim()) {
      return { ok: false, status: 400, error: "Message content must be text." };
    }
    if (msg.content.length > MAX_MESSAGE_CHARS) {
      return {
        ok: false,
        status: 400,
        error: `Each message must be ${MAX_MESSAGE_CHARS} characters or fewer.`,
      };
    }
    total += msg.content.length;
    if (total > MAX_TOTAL_CHARS) {
      return { ok: false, status: 400, error: "Conversation is too long. Start a new chat." };
    }
    messages.push({ role: msg.role, content: clip(msg.content, MAX_MESSAGE_CHARS) });
  }
  if (messages[messages.length - 1]?.role !== "user") {
    return { ok: false, status: 400, error: "The last message must be from the user." };
  }
  return {
    ok: true,
    body: { sessionId: sessionRaw, messages },
  };
}
