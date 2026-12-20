import { BUSINESS } from "@/lib/business";
import { firstName } from "@/lib/quotation-message";
import {
  inspectionBlurb,
  normalizeInspection,
  portalOrigin,
  type InspectionItem,
} from "@/lib/floor";
import { itemLabel, photoUrl, type ItemResult } from "@/lib/inspection";

export const PASSPORT_BOOKING_URL = "https://www.ctechautomotiveph.com";

export type VisitStep = "checked_in" | "inspecting" | "working" | "ready" | "completed";

export type PassportVisit = {
  label: string;
  step: VisitStep;
  active: boolean;
  at: string | null;
};

export type PassportHistoryItem = {
  id: string;
  date: string;
  odometerKm: number | null;
  services: string;
  total: number;
  reference: string | null;
  source: string;
};

export type PassportInspection = {
  source: "floor" | "health_check" | "preview";
  inspectToken: string | null;
  inspectionId: string | null;
  inspectedAt: string | null;
  summary: string | null;
  concern: string | null;
  fixNote: string | null;
  items: InspectionItem[];
  photos: Array<{ id: string; dataUrl?: string; path?: string; kind?: string }>;
};

export type VehiclePassport = {
  token: string;
  plateNumber: string;
  vehicleModel: string;
  year: number | null;
  make: string | null;
  model: string | null;
  ownerLabel: string;
  phoneMasked: string | null;
  currentKm: number | null;
  visit: PassportVisit;
  inspection: PassportInspection | null;
  history: PassportHistoryItem[];
  totalSpend: number;
  nextPmsDate: string | null;
  nextPmsKm: number | null;
  bookingUrl: string;
  source: "database" | "preview";
};

export const VISIT_STEPS: Array<{ id: VisitStep; label: string }> = [
  { id: "checked_in", label: "Checked In" },
  { id: "inspecting", label: "Inspecting" },
  { id: "working", label: "Working" },
  { id: "ready", label: "Ready" },
];

export function normalizePlate(plate: string): string {
  return plate.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
}

export function passportPath(token: string): string {
  return `/passport/${token}`;
}

export function passportUrl(token: string): string {
  return `${portalOrigin()}${passportPath(token)}`;
}

export function maskPhone(phone: string | null | undefined): string | null {
  const digits = (phone ?? "").replace(/\D/g, "");
  if (digits.length < 4) return null;
  return `•••• ${digits.slice(-4)}`;
}

export function ownerLabel(name: string | null | undefined): string {
  return firstName(name);
}

export function passportShareMessage(input: {
  ownerName?: string | null;
  vehicleModel: string;
  plateNumber: string;
  url: string;
}): string {
  const who = ownerLabel(input.ownerName);
  const hello = who ? `Hi ${who}! ` : "Hi! ";
  return [
    `${hello}Ito po ang permanenteng Vehicle Passport ng ${input.vehicleModel} (${input.plateNumber}).`,
    "I-open o i-scan para sa live status, inspection, at service history — walang account, isang tap lang:",
    input.url,
    "",
    `C-Tech Automotive · ${BUSINESS.phones}`,
  ].join("\n");
}

export function daysUntil(isoDate: string | null | undefined): number | null {
  if (!isoDate) return null;
  const [y, m, d] = isoDate.split("-").map(Number);
  if (!y || !m || !d) return null;
  const due = Date.UTC(y, m - 1, d);
  const today = new Date();
  const manila = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(today);
  const [ty, tm, td] = manila.split("-").map(Number);
  const now = Date.UTC(ty, (tm || 1) - 1, td || 1);
  return Math.round((due - now) / 86400000);
}

export function countdownLabel(isoDate: string | null | undefined): string {
  const days = daysUntil(isoDate);
  if (days == null) return "";
  if (days < 0) return `${Math.abs(days)} day${Math.abs(days) === 1 ? "" : "s"} overdue`;
  if (days === 0) return "Due today";
  if (days === 1) return "Due tomorrow";
  return `${days} days left`;
}

export function inspectionPhotoSrc(item: InspectionItem): string | null {
  if (item.photo?.dataUrl) return item.photo.dataUrl;
  const path = (item.photo as { path?: string } | null | undefined)?.path;
  if (path) return photoUrl(path);
  return null;
}

export function findingBlurb(item: InspectionItem): string {
  if (item.group === "health" || item.label === item.key) {
    const label = itemLabel(item.key);
    if (item.status === "good") return `${label}: okay pa. Hindi kailangan ayusin ngayon.`;
    if (item.status === "watch") {
      return item.note?.trim() || `${label}: abangan. Puwede pang hintayin, pero huwag balewalain.`;
    }
    if (item.status === "urgent") {
      return item.note?.trim() || `${label}: kailangan nang ayusin ngayon para hindi lumala.`;
    }
  }
  return inspectionBlurb(item);
}

export function findingLabel(item: InspectionItem): string {
  if (item.group === "health" || item.label === item.key) return itemLabel(item.key);
  return item.label;
}

export function normalizePassportInspection(raw: unknown): InspectionItem[] {
  if (!Array.isArray(raw)) return [];
  const looksLikeFloor = raw.some((entry) => {
    if (!entry || typeof entry !== "object") return false;
    const group = (entry as { group?: string }).group;
    return Boolean(group && group !== "health");
  });
  if (looksLikeFloor) return normalizeInspection(raw);
  return raw
    .filter((entry): entry is Record<string, unknown> => Boolean(entry) && typeof entry === "object")
    .map((entry) => {
      const statusRaw = String(entry.status || "na");
      const status =
        statusRaw === "ok" || statusRaw === "good"
          ? "good"
          : statusRaw === "watch"
            ? "watch"
            : statusRaw === "urgent"
              ? "urgent"
              : "na";
      const photo = entry.photo && typeof entry.photo === "object" ? (entry.photo as Record<string, unknown>) : null;
      return {
        key: String(entry.key || "item"),
        group: String(entry.group || "health"),
        label: String(entry.label || entry.key || "Item"),
        status,
        note: typeof entry.note === "string" ? entry.note : "",
        photo:
          photo && typeof photo.dataUrl === "string"
            ? { id: String(photo.id || entry.key), dataUrl: photo.dataUrl, kind: "repair" as const }
            : photo && typeof photo.path === "string"
              ? ({
                  id: String(photo.id || entry.key),
                  dataUrl: "",
                  kind: "repair" as const,
                  path: photo.path,
                } as InspectionItem["photo"] & { path: string })
              : null,
      } as InspectionItem;
    });
}

export function healthResultsToItems(results: Record<string, ItemResult>): InspectionItem[] {
  return Object.entries(results).map(([key, result]) => ({
    key,
    group: "health",
    label: itemLabel(key),
    status: result.status === "ok" ? "good" : result.status === "watch" ? "watch" : result.status === "urgent" ? "urgent" : "na",
    note: result.note || "",
    photo: result.photos?.[0]
      ? ({ id: key, dataUrl: "", kind: "repair", path: result.photos[0] } as InspectionItem["photo"] & { path: string })
      : null,
  }));
}
