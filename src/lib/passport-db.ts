import { supabaseFleet } from "@/lib/supabase-fleet";
import { readPreviewJob } from "@/lib/floor-preview";
import type { FloorRecord } from "@/lib/floor";
import {
  PASSPORT_BOOKING_URL,
  normalizePassportInspection,
  type PassportHistoryItem,
  type PassportVisit,
  type VehiclePassport,
  type VisitStep,
} from "@/lib/passport";
import {
  ensurePreviewPassport,
  previewPassportForPlate,
  readPreviewPassport,
} from "@/lib/passport-preview";

type DbError = { message?: string; code?: string } | null;

function missingPassport(error: DbError): boolean {
  if (!error) return false;
  const code = error.code ?? "";
  const message = (error.message ?? "").toLowerCase();
  return (
    code === "PGRST202" ||
    code === "PGRST205" ||
    code === "42883" ||
    code === "42P01" ||
    message.includes("does not exist") ||
    message.includes("schema cache") ||
    message.includes("could not find the function") ||
    message.includes("vehicle_passports") ||
    message.includes("get_vehicle_passport") ||
    message.includes("ensure_vehicle_passport")
  );
}

function asVisit(raw: unknown): PassportVisit {
  const value = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const step = String(value.step || "completed") as VisitStep;
  const allowed: VisitStep[] = ["checked_in", "inspecting", "working", "ready", "completed"];
  return {
    label: typeof value.label === "string" ? value.label : "Completed",
    step: allowed.includes(step) ? step : "completed",
    active: Boolean(value.active),
    at: typeof value.at === "string" ? value.at : null,
  };
}

function asHistory(raw: unknown): PassportHistoryItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((row): row is Record<string, unknown> => Boolean(row) && typeof row === "object")
    .map((row) => ({
      id: String(row.id || ""),
      date: String(row.date || ""),
      odometerKm: row.odometerKm == null ? null : Number(row.odometerKm),
      services: String(row.services || ""),
      total: Number(row.total) || 0,
      reference: row.reference ? String(row.reference) : null,
      source: String(row.source || "history"),
    }));
}

function fromRpc(raw: Record<string, unknown>): VehiclePassport | null {
  const passport = raw.passport && typeof raw.passport === "object" ? (raw.passport as Record<string, unknown>) : null;
  if (!raw.ok || !passport || typeof passport.token !== "string") return null;
  const inspectionRaw =
    passport.inspection && typeof passport.inspection === "object"
      ? (passport.inspection as Record<string, unknown>)
      : null;
  return {
    token: passport.token,
    plateNumber: String(passport.plateNumber || ""),
    vehicleModel: String(passport.vehicleModel || "Vehicle"),
    year: passport.year == null ? null : Number(passport.year),
    make: passport.make ? String(passport.make) : null,
    model: passport.model ? String(passport.model) : null,
    ownerLabel: String(passport.ownerLabel || ""),
    phoneMasked: passport.phoneMasked ? String(passport.phoneMasked) : null,
    currentKm: passport.currentKm == null ? null : Number(passport.currentKm),
    visit: asVisit(passport.visit),
    inspection: inspectionRaw
      ? {
          source: inspectionRaw.source === "health_check" ? "health_check" : "floor",
          inspectToken: inspectionRaw.inspectToken ? String(inspectionRaw.inspectToken) : null,
          inspectionId: inspectionRaw.inspectionId ? String(inspectionRaw.inspectionId) : null,
          inspectedAt: inspectionRaw.inspectedAt ? String(inspectionRaw.inspectedAt) : null,
          summary: inspectionRaw.summary ? String(inspectionRaw.summary) : null,
          concern: inspectionRaw.concern ? String(inspectionRaw.concern) : null,
          fixNote: inspectionRaw.fixNote ? String(inspectionRaw.fixNote) : null,
          items:
            inspectionRaw.source === "health_check"
              ? normalizePassportInspection(
                  Array.isArray(inspectionRaw.items)
                    ? inspectionRaw.items.map((item) =>
                        item && typeof item === "object" ? { ...(item as object), group: "health" } : item,
                      )
                    : [],
                )
              : normalizePassportInspection(inspectionRaw.items),
          photos: Array.isArray(inspectionRaw.photos)
            ? (inspectionRaw.photos as VehiclePassport["inspection"] extends infer T
                ? T extends { photos: infer P }
                  ? P
                  : never
                : never)
            : [],
        }
      : null,
    history: asHistory(passport.history),
    totalSpend: Number(passport.totalSpend) || 0,
    nextPmsDate: passport.nextPmsDate ? String(passport.nextPmsDate) : null,
    nextPmsKm: passport.nextPmsKm == null ? null : Number(passport.nextPmsKm),
    bookingUrl:
      typeof passport.bookingUrl === "string" && /^https?:\/\//i.test(passport.bookingUrl)
        ? passport.bookingUrl
        : PASSPORT_BOOKING_URL,
    source: "database",
  };
}

export async function loadVehiclePassport(token: string): Promise<VehiclePassport | null> {
  const { data, error } = await supabaseFleet.rpc("get_vehicle_passport", { p_token: token });
  if (!error && data && typeof data === "object") {
    const parsed = fromRpc(data as Record<string, unknown>);
    if (parsed) return parsed;
  }
  const preview = readPreviewPassport(token);
  if (preview) return preview;
  const floor = readPreviewJob(token);
  if (floor) {
    return ensurePreviewPassport({
      plateNumber: floor.plateNumber,
      vehicleModel: floor.vehicleModel,
      ownerName: floor.customerName,
      phone: floor.customerPhone,
      nextPmsDate: floor.nextPmsDate,
      record: floor,
    });
  }
  return null;
}

export async function ensureVehiclePassport(input: {
  vehicleId?: string | null;
  plateNumber: string;
  vehicleModel: string;
  ownerName?: string | null;
  phone?: string | null;
  nextPmsDate?: string | null;
  record?: FloorRecord | null;
}): Promise<{ token: string; source: "database" | "preview"; warning: string | null }> {
  const { data, error } = await supabaseFleet.rpc("ensure_vehicle_passport", {
    p_vehicle_id: input.vehicleId || null,
    p_plate: input.plateNumber,
  });
  const res = data as { ok?: boolean; token?: string } | null;
  if (!error && res?.ok && res.token) {
    return { token: res.token, source: "database", warning: null };
  }
  const preview = ensurePreviewPassport(input);
  return {
    token: preview.token,
    source: "preview",
    warning: missingPassport(error)
      ? "Preview on this phone. Apply supabase/migrations/20261220120000_vehicle_passport.sql so the link works on any phone."
      : error?.message || "Passport link is in preview mode on this phone.",
  };
}

export async function staffPassportToken(input: {
  vehicleId?: string | null;
  plateNumber: string;
  vehicleModel: string;
  ownerName?: string | null;
  phone?: string | null;
  nextPmsDate?: string | null;
  record?: FloorRecord | null;
}): Promise<{ token: string; source: "database" | "preview"; warning: string | null }> {
  const local = previewPassportForPlate(input.plateNumber);
  const ensured = await ensureVehiclePassport(input);
  if (ensured.source === "preview" && local) {
    return { token: local.token, source: "preview", warning: ensured.warning };
  }
  return ensured;
}
