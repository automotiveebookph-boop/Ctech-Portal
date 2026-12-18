import { BUSINESS } from "@/lib/business";
import { firstName } from "@/lib/quotation-message";

export type InspectionStatus = "good" | "watch" | "urgent";

export type InspectionItem = {
  key: string;
  label: string;
  status: InspectionStatus;
  custom?: boolean;
};

export type FloorPhoto = {
  id: string;
  dataUrl: string;
  kind: "repair";
};

export type ContentChannel = "facebook" | "google";

export type ContentPost = {
  id: string;
  channel: ContentChannel;
  status: "draft" | "approved";
  body: string;
  copiedAt: string | null;
  storage: "database" | "preview";
  floorToken: string;
  vehicleModel: string;
};

export type FloorMessage = {
  id: string;
  kind: "approve" | "message";
  body: string;
  createdAt: string;
};

export type FloorRecord = {
  id: string;
  publicToken: string;
  customerName: string;
  customerPhone: string;
  vehicleModel: string;
  plateNumber: string;
  concern: string;
  inspection: InspectionItem[];
  fixNote: string;
  photos: FloorPhoto[];
  summaryTaglish: string;
  pmsMonths: number | null;
  nextPmsDate: string;
  releasedAt: string;
  customerId: string | null;
  vehicleId: string | null;
  serviceHistoryId: string | null;
  retentionNote: string;
  checkinSentiment: "happy" | "unhappy" | null;
  checkinFeedback: string | null;
  checkinAt: string | null;
  feedbackSeenAt: string | null;
  smsStatus: "preview" | "sent" | "failed";
  smsBody: string;
  smsError: string | null;
  storage: "database" | "preview";
  messages: FloorMessage[];
  posts: ContentPost[];
  createdAt: string;
};

export type PublicReport = {
  token: string;
  customerName: string;
  vehicleModel: string;
  plateNumber: string;
  concern: string;
  inspection: InspectionItem[];
  fixNote: string;
  photos: FloorPhoto[];
  summary: string;
  releasedAt: string | null;
  nextPmsDate: string | null;
  messages: FloorMessage[];
  source: "database" | "preview";
};

export const CORE_ITEMS: Array<{ key: string; label: string }> = [
  { key: "oil", label: "Oil & Fluids" },
  { key: "brakes", label: "Brakes" },
  { key: "tires", label: "Tires" },
  { key: "underchassis", label: "Underchassis" },
  { key: "battery", label: "Battery" },
  { key: "ac", label: "A/C" },
];

export const STATUS_LABEL: Record<InspectionStatus, string> = {
  good: "Good",
  watch: "Watch Soon",
  urgent: "Urgent Now",
};

const EXPLAIN: Record<string, Record<InspectionStatus, string>> = {
  oil: {
    good: "Okay pa ang oil at fluids. Hindi pa kailangan palitan ngayon.",
    watch:
      "Malapit na madumi o kulang ang oil/fluids. Puwede pang hintayin ang susunod na PMS, pero huwag lagpasan.",
    urgent: "Kailangan nang palitan o dagdagan ang oil/fluids ngayon para hindi masira ang makina.",
  },
  brakes: {
    good: "Okay pa ang preno. May natitira pang pad at hindi kumakagat.",
    watch:
      "Manipis na ang pad o may kaunting tunog. Puwede pang i-schedule, huwag hintayin na tumunog nang malakas.",
    urgent:
      "Hindi na ligtas ipagpabukas ang preno. Kailangan nang ayusin bago bumiyahe nang malayo.",
  },
  tires: {
    good: "May groove pa ang gulong at okay ang hangin.",
    watch:
      "Manipis na ang tread o hindi pantay ang hangin. Abangan at palitan bago maubos ang uka.",
    urgent: "Mapanganib na ang gulong (ubos, bitak, o mababa ang hangin). Palitan o ayusin ngayon.",
  },
  underchassis: {
    good: "Walang malubhang tama sa ilalim. Okay ang bushing at walang tumutulong tagas.",
    watch: "May simula nang play o kalawang. Hindi pa emergency, pero isama sa susunod na visit.",
    urgent:
      "May tumutulong tagas o maluwag na piyesa sa ilalim. Ayusin ngayon bago lumala ang biyahe.",
  },
  battery: {
    good: "Malakas pa ang battery at malinis ang terminal.",
    watch:
      "Mahina na ang crank o may corrosion. Kaya pang hintayin, pero magdala ng jumper kapag mahaba ang byahe.",
    urgent: "Hindi na maaasahan ang battery. Palitan na para hindi maiwan sa daan.",
  },
  ac: {
    good: "Malamig pa ang A/C.",
    watch: "Mahina na ang lamig. Puwede pang gamitin, pero ipa-check bago tumagal ang tag-init.",
    urgent: "Halos hindi na lumalamig, o may amoy o leak. Kailangan nang ayusin.",
  },
};

export const DEFAULT_BOOKING_URL = "https://ctechautomotiveph.com";

export function manilaToday(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export function addMonthsIso(isoDate: string, months: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  const day = dt.getUTCDate();
  dt.setUTCMonth(dt.getUTCMonth() + months);
  if (dt.getUTCDate() < day) dt.setUTCDate(0);
  return dt.toISOString().slice(0, 10);
}

/** 09:00 Asia/Manila as UTC. */
export function manilaMorningIso(date: string): string {
  return `${date}T01:00:00.000Z`;
}

export function formatDatePh(iso: string | null | undefined): string {
  if (!iso) return "";
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return iso;
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-PH", {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function newToken(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function newId(): string {
  return crypto.randomUUID();
}

export function defaultInspection(): InspectionItem[] {
  return CORE_ITEMS.map((item) => ({ key: item.key, label: item.label, status: "good" }));
}

export function splitVehicle(input: string): { make: string; model: string } {
  const trimmed = input.trim();
  const parts = trimmed.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return { make: parts[0], model: parts.slice(1).join(" ") };
  const name = trimmed || "Unknown";
  return { make: name, model: name };
}

export function portalOrigin(): string {
  if (typeof window !== "undefined" && window.location?.origin) return window.location.origin;
  return "https://admin.ctechautomotiveph.com";
}

export function reportPath(token: string): string {
  return `/inspect/${token}`;
}

export function checkinPath(token: string): string {
  return `/checkin/${token}`;
}

function escapeReg(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function stripTerm(text: string, term: string): string {
  const cleaned = term.trim();
  if (cleaned.length < 3) return text;
  return text.replace(new RegExp(`\\b${escapeReg(cleaned)}\\b`, "gi"), " ");
}

/** Remove customer name, plate, and phone so a public post cannot identify the car. */
export function redactShopText(text: string, name: string, plate: string, phone: string): string {
  let out = text;
  out = stripTerm(out, name);
  for (const part of name.split(/\s+/)) out = stripTerm(out, part);
  const plateClean = plate.replace(/\s+/g, "").trim();
  out = stripTerm(out, plate);
  if (plateClean.length >= 3) out = stripTerm(out, plateClean);
  const digits = phone.replace(/\D/g, "");
  if (digits.length >= 7) {
    out = out.replace(new RegExp(escapeReg(digits), "g"), " ");
    out = out.replace(new RegExp(escapeReg(digits.slice(-10)), "g"), " ");
    out = out.replace(new RegExp(escapeReg(digits.slice(-7)), "g"), " ");
  }
  out = stripTerm(out, phone);
  out = out.replace(/\b09\d{9}\b/g, " ");
  out = out.replace(/\+63\d{10}\b/g, " ");
  for (let pass = 0; pass < 4; pass++) {
    out = out.replace(/\b(ng|ni|kay|si|tawag|call)\b\s*(?=[.,]|$)/gi, " ");
    out = out.replace(/\b(ng|ni|kay|si)\s+(ng|ni|kay|si)\b/gi, " ");
  }
  return out
    .replace(/\s+/g, " ")
    .replace(/\s+([,.])/g, "$1")
    .replace(/[.,]{2,}/g, ".")
    .trim();
}

export function inspectionBlurb(item: InspectionItem): string {
  return explain(item);
}

function explain(item: InspectionItem): string {
  const known = EXPLAIN[item.key];
  if (known) return known[item.status];
  const label = item.label || "Item";
  if (item.status === "good") return `${label}: okay pa. Hindi kailangan ayusin ngayon.`;
  if (item.status === "watch")
    return `${label}: abangan. Puwede pang hintayin, pero huwag balewalain.`;
  return `${label}: kailangan nang ayusin ngayon para hindi lumala.`;
}

export function taglishSummary(items: InspectionItem[], concern: string, fixNote: string): string {
  const urgent = items.filter((item) => item.status === "urgent").map((item) => item.label);
  const watch = items.filter((item) => item.status === "watch").map((item) => item.label);
  const good = items.filter((item) => item.status === "good").map((item) => item.label);
  const lines = [
    "Ito ang resulta ng inspection. Good means okay pa. Watch Soon means abangan. Urgent Now means ayusin na habang maliit pa.",
  ];
  if (concern.trim()) lines.push(`Concern ninyo: ${concern.trim()}.`);
  if (fixNote.trim()) lines.push(`Ang ginawa namin: ${fixNote.trim()}.`);
  lines.push(
    urgent.length ? `Urgent Now: ${urgent.join(", ")}.` : "Walang Urgent Now sa inspection na ito.",
  );
  if (watch.length) lines.push(`Watch Soon: ${watch.join(", ")}.`);
  if (good.length) lines.push(`Good: ${good.join(", ")}.`);
  lines.push(
    "Kung may tanong, i-message niyo kami dito. Hindi namin ipo-post ang pangalan o plaka ninyo.",
  );
  return lines.join("\n");
}

export function draftCheckinSms(customerName: string, url: string): string {
  const who = firstName(customerName);
  const hello = who ? `Hi ${who}! ` : "";
  return `${hello}Salamat po sa pagbisita sa C-Tech Automotive. Kamusta po ang service namin ngayon? Isang tap lang: ${url}`;
}

export function draftSocialPosts(input: {
  concern: string;
  fixNote: string;
  vehicleModel: string;
  customerName: string;
  plateNumber: string;
  phone: string;
}): { facebook: string; google: string } {
  const concern =
    redactShopText(input.concern, input.customerName, input.plateNumber, input.phone) ||
    "a check-up";
  const fix =
    redactShopText(input.fixNote, input.customerName, input.plateNumber, input.phone) ||
    "a careful inspection and the repair that was needed";
  const model = redactShopText(
    input.vehicleModel,
    input.customerName,
    input.plateNumber,
    input.phone,
  );
  const facebook = redactShopText(
    [
      "Another job done today at C-Tech Automotive, Pulilan.",
      "",
      model ? `Vehicle type: ${model}.` : "",
      `Concern: ${concern}.`,
      `What we found and fixed: ${fix}.`,
      "",
      `Kung may kakaibang tunog, vibration, o warning light, pa-check na habang maliit pa. ${BUSINESS.hours}. ${BUSINESS.address}.`,
      "",
      "#CTechAutomotive #Pulilan #Bulacan #AutoRepair",
    ]
      .filter((line) => line !== "")
      .join("\n"),
    input.customerName,
    input.plateNumber,
    input.phone,
  );
  const google = redactShopText(
    [
      `Completed a repair today at C-Tech Automotive on DRT Highway, Sto. Cristo, Pulilan.`,
      model ? `Vehicle type: ${model}.` : "",
      `The visit was for ${concern}.`,
      `What we found and fixed: ${fix}.`,
      "Kung kailangan ng PMS, oil change, o inspection, message o tawag lang.",
    ]
      .filter(Boolean)
      .join(" "),
    input.customerName,
    input.plateNumber,
    input.phone,
  );
  return { facebook, google };
}

export function buildPmsReminder(input: {
  firstName: string;
  vehicle: string;
  nextDate: string | null;
  months: number | null;
  bookingUrl: string;
  phones: string;
}): { subject: string; paragraphs: string[]; sms: string } {
  const who = input.firstName || "po";
  const when =
    input.months === 3 || input.months === 6
      ? `mga ${input.months} buwan mula sa huling visit${input.nextDate ? ` (${formatDatePh(input.nextDate)})` : ""}`
      : input.nextDate
        ? formatDatePh(input.nextDate)
        : "sa takdang petsa na sinet ng shop";
  const subject = "Paalala: PMS / oil change na po — C-Tech Automotive";
  const paragraphs = [
    `Hi ${who},`,
    `Paalala lang po mula sa C-Tech Automotive. Due na ang PMS / oil change ng ${input.vehicle} ${when}.`,
    `Mag-book po ng shop slot dito: ${input.bookingUrl}`,
    `O tumawag sa ${input.phones}. Slots for PMS and oil change: 8:00 AM, 10:00 AM, 1:00 PM, and 3:00 PM.`,
    "Salamat po.",
  ];
  const sms = `Paalala po mula sa C-Tech: due na ang PMS/oil change ng ${input.vehicle} ${when}. Mag-book: ${input.bookingUrl} o tawag ${input.phones}.`;
  return { subject, paragraphs, sms };
}

export function serviceSummary(concern: string, fixNote: string, items: InspectionItem[]): string {
  const flags = items
    .filter((item) => item.status !== "good")
    .map((item) => `${item.label} ${STATUS_LABEL[item.status]}`);
  return [
    "Shop floor visit.",
    concern.trim() ? `Concern: ${concern.trim()}` : "",
    fixNote.trim() ? `Fixed: ${fixNote.trim()}` : "",
    flags.length ? `Inspection: ${flags.join(", ")}.` : "Inspection: all listed items Good.",
  ]
    .filter(Boolean)
    .join(" ")
    .slice(0, 2000);
}

export function containsPii(text: string, name: string, plate: string, phone: string): boolean {
  const hay = text.toLowerCase();
  const plateClean = plate.replace(/\s+/g, "").toLowerCase();
  if (plateClean.length >= 3 && hay.includes(plateClean)) return true;
  const digits = phone.replace(/\D/g, "");
  if (digits.length >= 7 && hay.replace(/\D/g, "").includes(digits.slice(-7))) return true;
  for (const part of name.split(/\s+/)) {
    if (part.length >= 3 && new RegExp(`\\b${escapeReg(part)}\\b`, "i").test(text)) return true;
  }
  return false;
}

export function publicReportFromRecord(record: FloorRecord): PublicReport {
  return {
    token: record.publicToken,
    customerName: record.customerName,
    vehicleModel: record.vehicleModel,
    plateNumber: record.plateNumber,
    concern: record.concern,
    inspection: record.inspection,
    fixNote: record.fixNote,
    photos: record.photos.filter((photo) => photo.kind === "repair"),
    summary: record.summaryTaglish,
    releasedAt: record.releasedAt,
    nextPmsDate: record.nextPmsDate,
    messages: record.messages,
    source: record.storage,
  };
}
