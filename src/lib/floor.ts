import { BUSINESS } from "@/lib/business";
import { firstName } from "@/lib/quotation-message";

export type InspectionStatus = "good" | "watch" | "urgent" | "na";

export type FloorPhoto = {
  id: string;
  dataUrl: string;
  kind: "repair";
};

export type InspectionItem = {
  key: string;
  group: string;
  label: string;
  status: InspectionStatus;
  note?: string;
  photo?: FloorPhoto | null;
  custom?: boolean;
};

export type RepairShot = {
  id: string;
  dataUrl: string;
  label: string;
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

export const INSPECTION_GROUPS: Array<{
  id: string;
  label: string;
  items: Array<{ key: string; label: string }>;
}> = [
  {
    id: "engine",
    label: "Engine Bay & Fluids",
    items: [
      { key: "engine_oil", label: "Engine Oil (level & condition)" },
      { key: "coolant", label: "Coolant Level & Hoses" },
      { key: "brake_fluid", label: "Brake Fluid" },
      { key: "atf", label: "ATF / CVT / Power Steering Fluid" },
      { key: "belts", label: "Drive Belts & Pulleys" },
      { key: "engine_filter", label: "Engine Air Filter" },
      { key: "cabin_filter", label: "Cabin Air Filter" },
      { key: "battery", label: "Battery & Terminals" },
      { key: "engine_leaks", label: "Engine Leaks & Mounts" },
    ],
  },
  {
    id: "brakes",
    label: "Brakes & Tires",
    items: [
      { key: "front_brakes", label: "Front Brake Pads & Rotors" },
      { key: "rear_brakes", label: "Rear Brake Pads / Shoes & Drums" },
      { key: "brake_lines", label: "Brake Lines & Calipers" },
      { key: "front_tires", label: "Front Tires (tread & pressure)" },
      { key: "rear_tires", label: "Rear Tires (tread & pressure)" },
      { key: "spare_tire", label: "Spare Tire & Wear Pattern" },
    ],
  },
  {
    id: "under",
    label: "Underchassis & Suspension",
    items: [
      { key: "shocks", label: "Shock Absorbers / Struts" },
      { key: "ball_joints", label: "Ball Joints & Control Arms" },
      { key: "tie_rods", label: "Tie Rods & Rack Ends" },
      { key: "stabilizer", label: "Stabilizer Links & Bushings" },
      { key: "cv_boots", label: "CV Boots & Drive Shafts" },
      { key: "exhaust", label: "Exhaust & Underbody Leaks" },
    ],
  },
  {
    id: "electrical",
    label: "Electrical, Lights & A/C",
    items: [
      { key: "lights", label: "Exterior Lights (headlights, tail, brake, signals)" },
      { key: "wipers", label: "Wipers & Washer Fluid" },
      { key: "horn_obd", label: "Horn & Dashboard Warning Lights / OBD Scan" },
      { key: "ac", label: "A/C Cooling & Blower" },
      { key: "alternator", label: "Alternator / Charging" },
    ],
  },
  {
    id: "road",
    label: "Exterior, Interior & Road Test",
    items: [
      { key: "glass", label: "Windshield & Glass" },
      { key: "clutch", label: "Clutch / Transmission Shift Feel" },
      { key: "steering", label: "Steering Feel & Unusual Noises" },
    ],
  },
];

export const STATUS_LABEL: Record<InspectionStatus, string> = {
  good: "Good",
  watch: "Watch Soon",
  urgent: "Urgent Now",
  na: "N/A",
};

const FINDING: Record<string, { watch: string; urgent: string }> = {
  engine_oil: {
    watch:
      "Madumi na o medyo mababa ang oil. Kaya pang hintayin ang susunod na PMS, huwag lagpasan.",
    urgent:
      "Kulang o ubos na ang oil, o maitim na at kailangan nang palitan para hindi masira ang makina.",
  },
  coolant: {
    watch: "Mababa ang coolant o may simula nang tumulo sa hose. Dagdagan at bantayan.",
    urgent: "Tumutulo ang coolant o sobrang baba. Ayusin ngayon bago uminit ang makina.",
  },
  brake_fluid: {
    watch: "Mababa o madumi na ang brake fluid. Palitan sa susunod na visit.",
    urgent: "Kulang ang brake fluid o may leak. Huwag ipagpabukas ang preno.",
  },
  atf: {
    watch: "Mababa o madumi ang ATF, CVT, o power steering fluid. Iskedyul ang palit.",
    urgent:
      "Kulang nang malala o may leak sa fluid na ito. Ayusin bago lumala ang hatak o manibela.",
  },
  belts: {
    watch: "May bitak na ang belt o may kaunting ingay ang pulley. Palitan bago maputol.",
    urgent: "Maluwag, bitak na, o malapit nang maputol ang belt. Palitan ngayon.",
  },
  engine_filter: {
    watch: "Marumi na ang engine air filter. Palitan sa susunod na PMS.",
    urgent: "Barado na ang filter. Palitan ngayon para hindi mawalan ng hatak ang makina.",
  },
  cabin_filter: {
    watch: "Marumi na ang cabin filter. Mahina ang hangin sa loob, pero kaya pang hintayin.",
    urgent: "Barado na ang cabin filter. Palitan para lumakas ang blower at A/C.",
  },
  battery: {
    watch: "May corrosion sa terminal o mahina na ang crank. Bantayan, lalo na sa mahabang byahe.",
    urgent: "Hindi na maaasahan ang battery. Palitan na para hindi maiwan sa daan.",
  },
  engine_leaks: {
    watch: "May bahid ng langis o may simula nang galaw ang mount. Bantayan.",
    urgent: "May aktibong leak o sira ang mount. Ayusin ngayon bago kumalat.",
  },
  front_brakes: {
    watch: "Manipis na ang front pad o may kaunting tunog. Iskedyul bago kumagat sa rotor.",
    urgent: "Ubos na ang pad o gasgas na ang rotor. Ayusin bago bumiyahe nang malayo.",
  },
  rear_brakes: {
    watch: "Manipis na ang rear pad o shoe. Kaya pang hintayin nang sandali.",
    urgent: "Ubos na ang rear brake o gasgas ang drum. Ayusin ngayon.",
  },
  brake_lines: {
    watch: "May simula nang kalawang o basa sa linya o caliper. Bantayan.",
    urgent: "Tumutulo ang brake line o caliper. Huwag nang ipagpabukas.",
  },
  front_tires: {
    watch: "Manipis na ang front tread o hindi pantay ang hangin. Palitan bago maubos ang uka.",
    urgent: "Ubos, bitak, o mababa nang mapanganib ang front tire. Palitan o ayusin ngayon.",
  },
  rear_tires: {
    watch: "Manipis na ang rear tread o kulang ang hangin. Abangan.",
    urgent: "Hindi na ligtas ang rear tire. Palitan o ayusin ngayon.",
  },
  spare_tire: {
    watch: "Mababa ang hangin ng spare o hindi pantay ang wear. Ihanda bago mag-biyahe.",
    urgent: "Walang magagamit na spare, o sira na ito. Ayusin bago umalis nang malayo.",
  },
  shocks: {
    watch: "May simula nang leak o tumatalbog ang shock. Palitan sa susunod na visit.",
    urgent: "Sira na ang shock o strut. Ayusin para hindi ma-alog ang manibela at gulong.",
  },
  ball_joints: {
    watch: "May kaunting play sa ball joint o control arm. Iskedyul ang palit.",
    urgent: "Maluwag na ang ball joint o control arm. Ayusin bago mahiwalay sa daan.",
  },
  tie_rods: {
    watch: "May kaunting play sa tie rod o rack end. Bantayan ang hatak ng manibela.",
    urgent: "Maluwag na ang tie rod o rack end. Ayusin ngayon.",
  },
  stabilizer: {
    watch: "May play o tuyot na ang stabilizer link o bushing. Puwede pang hintayin.",
    urgent: "Sira na ang link o bushing at umuuga ang sasakyan. Palitan ngayon.",
  },
  cv_boots: {
    watch: "May bitak ang CV boot. Palitan bago pumasok ang putik sa joint.",
    urgent: "Punit na ang boot o umiingay ang drive shaft. Ayusin ngayon.",
  },
  exhaust: {
    watch: "May bahid o kaunting leak sa ilalim. Bantayan.",
    urgent: "Malakas ang leak sa exhaust o may tumutulong tagas sa ilalim. Ayusin ngayon.",
  },
  lights: {
    watch: "May isang ilaw na malabo o hindi pareho ang liwanag. Palitan ang bulb.",
    urgent: "May ilaw na hindi na gumagana (headlight, tail, brake, o signal). Ayusin bago gumabi.",
  },
  wipers: {
    watch: "Gumuguhit na ang wiper o mababa ang washer. Palitan bago umulan.",
    urgent: "Hindi na lumilinaw ang wiper o walang washer. Ayusin bago bumiyahe sa ulan.",
  },
  horn_obd: {
    watch: "May warning light na hindi emergency, o mahina ang horn. Ipa-scan.",
    urgent: "May warning light na kailangan nang ayusin, o walang horn. Huwag balewalain.",
  },
  ac: {
    watch: "Mahina na ang lamig o ang blower. Kaya pang gamitin, ipa-check na.",
    urgent: "Halos hindi na lumalamig, o may amoy o leak. Kailangan nang ayusin.",
  },
  alternator: {
    watch: "May pagbabago sa charging. Bantayan bago mamatay ang battery.",
    urgent: "Hindi na nagcha-charge ang alternator. Ayusin ngayon.",
  },
  glass: {
    watch: "May maliit na bitak o bato sa salamin. Abangan bago kumalat.",
    urgent: "Bitak na sa paningin o sira ang windshield. Ayusin bago lumala.",
  },
  clutch: {
    watch: "May kaunting slip o matigas ang shift. Iskedyul ang check.",
    urgent: "Dumudulas ang clutch o hirap nang lumipat ang gear. Ayusin bago maiwan.",
  },
  steering: {
    watch: "May kaunting ingay o bahagyang hatak ang manibela. Ipa-check.",
    urgent: "Malakas ang ingay o hindi tuwid ang manibela. Ayusin ngayon.",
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

const STATUSES = new Set<InspectionStatus>(["good", "watch", "urgent", "na"]);

export function defaultInspection(): InspectionItem[] {
  return INSPECTION_GROUPS.flatMap((group) =>
    group.items.map((item) => ({
      key: item.key,
      group: group.id,
      label: item.label,
      status: "good" as const,
      note: "",
    })),
  );
}

export function normalizeInspection(raw: unknown): InspectionItem[] {
  const saved = Array.isArray(raw) ? raw : [];
  const known = new Set(defaultInspection().map((item) => item.key));
  const byKey = new Map<string, Partial<InspectionItem>>();
  const custom: InspectionItem[] = [];
  for (const entry of saved) {
    if (!entry || typeof entry !== "object") continue;
    const item = entry as Partial<InspectionItem>;
    if (typeof item.key !== "string") continue;
    if (item.custom || item.key === "custom") {
      custom.push(sanitizeItem(item, "custom"));
      continue;
    }
    if (known.has(item.key)) byKey.set(item.key, item);
  }
  return [
    ...defaultInspection().map((base) => {
      const savedItem = byKey.get(base.key);
      if (!savedItem) return base;
      return {
        ...base,
        status: isStatus(savedItem.status) ? savedItem.status : "good",
        note: clipNote(savedItem.note),
        photo: validPhoto(savedItem.photo),
      };
    }),
    ...custom,
  ];
}

function isStatus(value: unknown): value is InspectionStatus {
  return typeof value === "string" && STATUSES.has(value as InspectionStatus);
}

function clipNote(value: unknown): string {
  return typeof value === "string" ? value.trim().slice(0, 240) : "";
}

function validPhoto(value: unknown): FloorPhoto | null {
  if (!value || typeof value !== "object") return null;
  const photo = value as Partial<FloorPhoto>;
  if (typeof photo.dataUrl !== "string" || !photo.dataUrl.startsWith("data:image/")) return null;
  return { id: photo.id || newId(), dataUrl: photo.dataUrl, kind: "repair" };
}

function sanitizeItem(item: Partial<InspectionItem>, group: string): InspectionItem {
  return {
    key: item.key || "custom",
    group: item.group || group,
    label: (item.label || "Custom finding").slice(0, 80),
    status: isStatus(item.status) ? item.status : "watch",
    note: clipNote(item.note),
    photo: validPhoto(item.photo),
    custom: true,
  };
}

export function sectionBadge(items: InspectionItem[]): string {
  const urgent = items.filter((item) => item.status === "urgent").length;
  const watch = items.filter((item) => item.status === "watch").length;
  if (urgent || watch) {
    return [urgent ? `${urgent} Urgent` : "", watch ? `${watch} Watch` : ""]
      .filter(Boolean)
      .join(", ");
  }
  if (items.length > 0 && items.every((item) => item.status === "na")) return "N/A";
  return "All Good";
}

export function urgentMissingPhoto(items: InspectionItem[]): InspectionItem[] {
  return items.filter((item) => item.status === "urgent" && !item.photo?.dataUrl);
}

export function repairShots(items: InspectionItem[], extras: FloorPhoto[] = []): RepairShot[] {
  const shots: RepairShot[] = [];
  for (const item of items) {
    if ((item.status === "urgent" || item.status === "watch") && item.photo?.dataUrl) {
      shots.push({ id: item.photo.id, dataUrl: item.photo.dataUrl, label: item.label });
    }
  }
  for (const photo of extras) {
    if (photo?.dataUrl) shots.push({ id: photo.id, dataUrl: photo.dataUrl, label: "Repair" });
  }
  return shots;
}

export function checklistGroups(
  items: InspectionItem[],
): Array<{ id: string; label: string; items: InspectionItem[] }> {
  const groups = INSPECTION_GROUPS.map((group) => ({
    id: group.id,
    label: group.label,
    items: items.filter((item) => item.group === group.id && !item.custom),
  }));
  const custom = items.filter((item) => item.custom);
  if (custom.length) groups.push({ id: "custom", label: "Added on the floor", items: custom });
  return groups.filter((group) => group.items.length > 0);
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
  const label = item.label || "Item";
  if (item.status === "na") return `${label}: hindi kasama sa sasakyang ito.`;
  if (item.status === "good") return `${label}: okay pa. Hindi kailangan ayusin ngayon.`;
  const known = FINDING[item.key];
  if (item.status === "watch") {
    return known?.watch || `${label}: abangan. Puwede pang hintayin, pero huwag balewalain.`;
  }
  return known?.urgent || `${label}: kailangan nang ayusin ngayon para hindi lumala.`;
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
  const noted = items
    .filter((item) => (item.status === "urgent" || item.status === "watch") && item.note?.trim())
    .map((item) => `${item.label}: ${item.note?.trim()}`);
  if (noted.length) lines.push(noted.join(" "));
  if (good.length) lines.push(`Good ang natitirang na-check (${good.length}).`);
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
    .filter((item) => item.status === "watch" || item.status === "urgent")
    .map(
      (item) =>
        `${item.label} ${STATUS_LABEL[item.status]}${item.note?.trim() ? ` (${item.note.trim()})` : ""}`,
    );
  return [
    "Shop floor visit.",
    concern.trim() ? `Concern: ${concern.trim()}` : "",
    fixNote.trim() ? `Fixed: ${fixNote.trim()}` : "",
    flags.length ? `Inspection: ${flags.join(", ")}.` : "Inspection: no urgent or watch items.",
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
    inspection: normalizeInspection(record.inspection),
    fixNote: record.fixNote,
    photos: record.photos.filter((photo) => photo.kind === "repair"),
    summary: record.summaryTaglish,
    releasedAt: record.releasedAt,
    nextPmsDate: record.nextPmsDate,
    messages: record.messages,
    source: record.storage,
  };
}
