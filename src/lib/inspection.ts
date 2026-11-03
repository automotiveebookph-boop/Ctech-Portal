import { supabaseFleet } from "@/lib/supabase-fleet";

// Vehicle Health / Safety Check — the digital version of the paper form.
// The template lives in code; each saved inspection keeps template_version so
// old reports still read correctly if items change later.

export const INSPECTION_TEMPLATE_VERSION = 1;

export type InspStatus = "ok" | "watch" | "urgent";
export type ItemResult = { status?: InspStatus; mm?: number | null; psi?: number | null; dot?: string; note?: string; photos?: string[] };
export type DamagePin = { x: number; y: number; note: string; photo?: string };
export type InspectionState = {
  id: string;
  results: Record<string, ItemResult>;
  damage: DamagePin[];
  comments: string;
};

export type CheckItem = { key: string; label: string; hint?: string };

export const CHECKPOINT_1: CheckItem[] = [
  { key: "dtc_scan", label: "Scan modules for DTC codes", hint: "Take a photo of the scanner printout/screen" },
  { key: "parking_lights", label: "Parking lights" },
  { key: "turn_hazard", label: "Turn / hazard lights" },
  { key: "head_fog", label: "Head lights / fog lights" },
  { key: "horn", label: "Horn" },
  { key: "brake_lights", label: "Brake lights" },
  { key: "reverse_lights", label: "Reverse lights" },
  { key: "internal_lights", label: "Internal lights" },
  { key: "parking_brake", label: "Parking brake" },
];

export const CHECKPOINT_2: CheckItem[] = [
  { key: "engine_oil", label: "Engine oil" },
  { key: "trans_oil", label: "Transmission oil" },
  { key: "brake_fluid", label: "Brake fluid" },
  { key: "ps_fluid", label: "Power steering fluid" },
  { key: "coolant_hoses", label: "Coolant & hoses" },
  { key: "drive_belts", label: "All drive belts" },
  { key: "air_filter", label: "Air filter" },
  { key: "cabin_filter", label: "A/C cabin filter" },
  { key: "battery", label: "Battery", hint: "Take a photo of the battery tester result" },
  { key: "noises", label: "Abnormal noises" },
  { key: "leaks_underneath", label: "Leaks & defects underneath" },
];

export const WHEELS = ["LF", "RF", "LR", "RR"] as const;
export type Wheel = (typeof WHEELS)[number];
export const WHEEL_NAME: Record<Wheel, string> = { LF: "Left front", RF: "Right front", LR: "Left rear", RR: "Right rear" };

// Checkpoint 3 is per wheel: brake disc, pad thickness, tire wear and tread (+ DOT date, PSI).
export const WHEEL_ITEMS = [
  { part: "disc", label: "Brake disc condition", measured: false },
  { part: "pad", label: "Brake pad thickness", measured: true },
  { part: "wear", label: "Tire wear pattern / damage", measured: false },
  { part: "tread", label: "Tread depth", measured: true },
] as const;
export const wheelKey = (part: string, w: Wheel) => `${part}_${w}`;

// The paper legend left 2–3mm and 5–6mm uncovered; this closes the gaps.
export function statusFromMm(mm: number): InspStatus {
  return mm >= 6 ? "ok" : mm >= 3 ? "watch" : "urgent";
}
export const MM_LEGEND = "6mm+ OK · 3–5.9mm watch · under 3mm urgent";

// DOT date code is week+year, e.g. "2321" = week 23 of 2021.
export function tireAgeYears(dot: string | undefined): number | null {
  if (!dot || !/^\d{4}$/.test(dot)) return null;
  const week = Number(dot.slice(0, 2));
  const year = 2000 + Number(dot.slice(2));
  if (week < 1 || week > 53) return null;
  const made = new Date(year, 0, 1 + (week - 1) * 7);
  return (Date.now() - made.getTime()) / (365.25 * 86400000);
}

export function allItemKeys(): string[] {
  return [
    ...CHECKPOINT_1.map((i) => i.key),
    ...CHECKPOINT_2.map((i) => i.key),
    ...WHEELS.flatMap((w) => WHEEL_ITEMS.map((i) => wheelKey(i.part, w))),
  ];
}

export function itemLabel(key: string): string {
  const flat = [...CHECKPOINT_1, ...CHECKPOINT_2].find((i) => i.key === key);
  if (flat) return flat.label;
  const [part, w] = key.split("_") as [string, Wheel];
  const item = WHEEL_ITEMS.find((i) => i.part === part);
  return item && WHEEL_NAME[w] ? `${item.label} — ${WHEEL_NAME[w]}` : key;
}

export function counts(results: Record<string, ItemResult>) {
  const c = { ok: 0, watch: 0, urgent: 0, missing: 0 };
  for (const k of allItemKeys()) {
    const s = results[k]?.status;
    if (s) c[s]++;
    else c.missing++;
  }
  return c;
}

// What's still stopping the technician from moving on, or null when complete.
export function inspectionProblem(state: InspectionState): string | null {
  const c = counts(state.results);
  if (c.missing) return `${c.missing} item${c.missing === 1 ? "" : "s"} still not checked`;
  for (const k of allItemKeys()) {
    const r = state.results[k];
    if (r?.status && r.status !== "ok" && !r.note?.trim() && !r.photos?.length) {
      return `Add a photo or note for "${itemLabel(k)}"`;
    }
  }
  return null;
}

export function summaryLine(results: Record<string, ItemResult>): string {
  const c = counts(results);
  return `Health check: ${c.urgent} urgent, ${c.watch} watch, ${c.ok} OK`;
}

export const newInspection = (): InspectionState => ({ id: crypto.randomUUID(), results: {}, damage: [], comments: "" });

export const STATUS_META: Record<InspStatus, { label: string; short: string; bg: string; soft: string; text: string }> = {
  ok: { label: "Checked and OK", short: "OK", bg: "#1D4ED8", soft: "#DBEAFE", text: "#1E3A8A" },
  watch: { label: "May require attention", short: "Watch", bg: "#EAB308", soft: "#FEF9C3", text: "#713F12" },
  urgent: { label: "Requires immediate attention", short: "Urgent", bg: "#DC2626", soft: "#FEE2E2", text: "#7F1D1D" },
};

const BUCKET = "inspection-photos";
export const photoUrl = (path: string) => supabaseFleet.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;

// Phone photos are 3–6 MB; shrink to ~1280px JPEG before uploading over mobile data.
async function shrink(file: File): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, 1280 / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close();
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Couldn't read the photo"))), "image/jpeg", 0.72));
}

export async function uploadInspectionPhoto(inspectionId: string, file: File): Promise<string> {
  const blob = await shrink(file);
  const path = `${inspectionId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;
  const { error } = await supabaseFleet.storage.from(BUCKET).upload(path, blob, { contentType: "image/jpeg" });
  if (error) throw error;
  return path;
}
