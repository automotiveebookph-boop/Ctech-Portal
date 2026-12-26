import type { FloorRecord } from "@/lib/floor";
import { newToken } from "@/lib/floor";
import {
  maskPhone,
  normalizePlate,
  ownerLabel,
  type VehiclePassport,
} from "@/lib/passport";

const KEY = "ctech-vehicle-passport-preview-v1";

type Store = {
  byToken: Record<string, VehiclePassport>;
  byPlate: Record<string, string>;
};

function empty(): Store {
  return { byToken: {}, byPlate: {} };
}

function readStore(): Store {
  if (typeof localStorage === "undefined") return empty();
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY) || "") as Store;
    if (!parsed || typeof parsed !== "object") return empty();
    return {
      byToken: parsed.byToken && typeof parsed.byToken === "object" ? parsed.byToken : {},
      byPlate: parsed.byPlate && typeof parsed.byPlate === "object" ? parsed.byPlate : {},
    };
  } catch {
    return empty();
  }
}

function writeStore(store: Store) {
  if (typeof localStorage === "undefined") return;
  const tokens = Object.keys(store.byToken).slice(-20);
  const byToken: Record<string, VehiclePassport> = {};
  const byPlate: Record<string, string> = {};
  for (const token of tokens) {
    const passport = store.byToken[token];
    if (!passport) continue;
    byToken[token] = passport;
    byPlate[normalizePlate(passport.plateNumber)] = token;
  }
  try {
    localStorage.setItem(KEY, JSON.stringify({ byToken, byPlate }));
  } catch {
    // Preview still works for the current screen if storage is full.
  }
}

export function readPreviewPassport(token: string): VehiclePassport | null {
  return readStore().byToken[token] ?? null;
}

export function previewPassportForPlate(plate: string): VehiclePassport | null {
  const store = readStore();
  const token = store.byPlate[normalizePlate(plate)];
  return token ? store.byToken[token] ?? null : null;
}

export function savePreviewPassport(passport: VehiclePassport): VehiclePassport {
  const store = readStore();
  store.byToken[passport.token] = passport;
  store.byPlate[normalizePlate(passport.plateNumber)] = passport.token;
  writeStore(store);
  return passport;
}

export function ensurePreviewPassport(input: {
  plateNumber: string;
  vehicleModel: string;
  ownerName?: string | null;
  phone?: string | null;
  nextPmsDate?: string | null;
  record?: FloorRecord | null;
}): VehiclePassport {
  const existing = previewPassportForPlate(input.plateNumber);
  const token = existing?.token || newToken();
  const record = input.record;
  const history = existing?.history ? [...existing.history] : [];
  if (record) {
    const already = history.some((item) => item.id === record.id);
    if (!already) {
      history.unshift({
        id: record.id,
        date: record.releasedAt.slice(0, 10),
        odometerKm: null,
        services: record.fixNote || record.concern || "Shop floor visit",
        total: 0,
        reference: `FL-${record.publicToken.slice(0, 6).toUpperCase()}`,
        source: "preview",
      });
    }
  }
  const passport: VehiclePassport = {
    token,
    plateNumber: input.plateNumber.trim().toUpperCase(),
    vehicleModel: input.vehicleModel,
    year: existing?.year ?? null,
    make: existing?.make ?? null,
    model: existing?.model ?? null,
    ownerLabel: ownerLabel(input.ownerName) || existing?.ownerLabel || "",
    phoneMasked: maskPhone(input.phone) || existing?.phoneMasked || null,
    currentKm: existing?.currentKm ?? null,
    visit: {
      label: record ? "Completed" : existing?.visit.label || "Completed",
      step: record ? "completed" : existing?.visit.step || "completed",
      active: false,
      at: record?.releasedAt || existing?.visit.at || null,
    },
    inspection: record
      ? {
          source: "preview",
          inspectToken: record.publicToken,
          inspectionId: null,
          inspectedAt: record.releasedAt,
          summary: record.summaryTaglish,
          concern: record.concern,
          fixNote: record.fixNote,
          items: record.inspection,
          photos: record.photos,
        }
      : existing?.inspection ?? null,
    history,
    totalSpend: history.reduce((sum, item) => sum + (Number(item.total) || 0), 0),
    nextPmsDate: input.nextPmsDate || record?.nextPmsDate || existing?.nextPmsDate || null,
    nextPmsKm: existing?.nextPmsKm ?? null,
    bookingUrl: existing?.bookingUrl || "https://www.ctechautomotiveph.com",
    source: "preview",
  };
  return savePreviewPassport(passport);
}
