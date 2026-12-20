/** Vehicle-, year-, and engine-based EGR Cleaning prices. Keep in sync with assets/egr-pricing.js. */

export const EGR_CONTACT_LABEL = "Contact us for quotation";

export type EgrQuote =
  | { status: "priced"; price: number; label: string }
  | { status: "contact"; price: null; label: string };

export type EgrVehicleInput = {
  brand?: string | null;
  model?: string | null;
  year?: string | number | null;
  engine?: string | null;
  text?: string | null;
};

const TOYOTA_ENGINES = [
  { id: "2GD-FTV", label: "2.4L 2GD-FTV", price: 8500 },
  { id: "1GD-FTV", label: "2.8L 1GD-FTV", price: 8500 },
  { id: "1KD-FTV", label: "3.0L 1KD-FTV", price: 6500 },
  { id: "2KD-FTV", label: "2.5L 2KD-FTV", price: 6500 },
] as const;

const MITSUBISHI_ENGINES = [
  { id: "4D56", label: "4D56", price: 7500 },
  { id: "4N14", label: "4N14", price: 8500 },
  { id: "4N15", label: "4N15", price: 8500 },
] as const;

function norm(value: unknown): string {
  return String(value || "")
    .toLowerCase()
    .replace(/[_/]+/g, " ")
    .replace(/[^a-z0-9.+\- ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function parseEgrYear(year: unknown): number | null {
  if (year == null || year === "") return null;
  if (typeof year === "number" && Number.isFinite(year)) return year;
  const match = String(year).match(/(19|20)\d{2}/);
  return match ? parseInt(match[0], 10) : null;
}

function isToyotaDieselModel(model: string): boolean {
  return /\b(hilux|fortuner|hiace|hi ace|innova)\b/.test(norm(model));
}

function isMitsubishiDieselModel(model: string): boolean {
  return /\b(montero|strada)\b/.test(norm(model));
}

export function egrNeedsEngine(brand?: string | null, model?: string | null): boolean {
  const b = norm(brand);
  if (b === "toyota") return isToyotaDieselModel(model ?? "");
  if (b === "mitsubishi") return isMitsubishiDieselModel(model ?? "");
  return false;
}

export function egrEngineOptions(brand?: string | null, model?: string | null): { id: string; label: string; price: number }[] {
  const b = norm(brand);
  if (b === "toyota" && isToyotaDieselModel(model ?? "")) return TOYOTA_ENGINES.map((item) => ({ ...item }));
  if (b === "mitsubishi" && isMitsubishiDieselModel(model ?? "")) return MITSUBISHI_ENGINES.map((item) => ({ ...item }));
  return [];
}

export function detectEgrEngine(text?: string | null): string | null {
  const raw = String(text || "");
  const s = norm(raw).toUpperCase().replace(/\s+/g, "");
  if (!s) return null;
  if (s.includes("4N15")) return "4N15";
  if (s.includes("4N14")) return "4N14";
  if (s.includes("4D56")) return "4D56";
  if (s.includes("2GD")) return "2GD-FTV";
  if (s.includes("1GD")) return "1GD-FTV";
  if (s.includes("1KD")) return "1KD-FTV";
  if (s.includes("2KD")) return "2KD-FTV";
  const n = norm(raw);
  // "2.4/2.8" model labels are not a chosen engine.
  if (/2\.4/.test(n) && /2\.8/.test(n)) return null;
  if (/(^|[^0-9])2\.4([^0-9]|$)/.test(n)) return "2GD-FTV";
  if (/(^|[^0-9])2\.8([^0-9]|$)/.test(n)) return "1GD-FTV";
  if (/(^|[^0-9])3\.0([^0-9]|$)/.test(n)) return "1KD-FTV";
  if (/(^|[^0-9])2\.5([^0-9]|$)/.test(n)) return "2KD-FTV";
  return null;
}

function inferEngineFromModel(model?: string | null): string | null {
  const m = norm(model);
  if (/2\.4/.test(m) && /2\.8/.test(m)) return null;
  return detectEgrEngine(model);
}

function contact(): EgrQuote {
  return { status: "contact", price: null, label: EGR_CONTACT_LABEL };
}

function priced(price: number): EgrQuote {
  return { status: "priced", price, label: `₱${price.toLocaleString()}` };
}

export function resolveEgrCleaning(input: EgrVehicleInput): EgrQuote {
  const brand = norm(input.brand);
  const model = norm(input.model);
  const year = parseEgrYear(input.year);
  const haystack = [input.brand, input.model, input.engine, input.text].filter(Boolean).join(" ");
  if (!brand && !model && !input.text) return contact();

  const text = norm(haystack);
  const resolvedBrand =
    brand ||
    (/\bford\b/.test(text)
      ? "ford"
      : /\btoyota\b/.test(text)
        ? "toyota"
        : /\bisuzu\b/.test(text)
          ? "isuzu"
          : /\bmitsubishi\b/.test(text)
            ? "mitsubishi"
            : /\bnissan\b/.test(text)
              ? "nissan"
              : /\bchevrolet\b/.test(text)
                ? "chevrolet"
                : /\bhyundai\b/.test(text)
                  ? "hyundai"
                  : "");
  const resolvedModel = model || text;

  if (resolvedBrand === "ford" || /\bford\b/.test(text)) {
    if (!/\b(ranger|everest)\b/.test(resolvedModel) && !/\b(ranger|everest)\b/.test(text)) return contact();
    if (year == null) return contact();
    if (year === 2015) return contact();
    if (year <= 2014) return priced(6500);
    if (year >= 2016) return priced(10500);
    return contact();
  }

  if (resolvedBrand === "toyota" || /\btoyota\b/.test(text)) {
    if (!isToyotaDieselModel(resolvedModel) && !isToyotaDieselModel(text)) return contact();
    const engine = detectEgrEngine(input.engine) || inferEngineFromModel(input.model) || detectEgrEngine(haystack);
    const row = TOYOTA_ENGINES.find((item) => item.id === engine);
    return row ? priced(row.price) : contact();
  }

  if (resolvedBrand === "isuzu" || /\bisuzu\b/.test(text)) {
    if (/\b(d max|dmax|mu x|mux)\b/.test(resolvedModel) || /\b(d-max|dmax|mu-x|mux)\b/.test(text)) return priced(7500);
    if (/\b(crosswind|sportivo)\b/.test(resolvedModel) || /\b(crosswind|sportivo)\b/.test(text)) return priced(5500);
    return contact();
  }

  if (resolvedBrand === "mitsubishi" || /\bmitsubishi\b/.test(text)) {
    if (!isMitsubishiDieselModel(resolvedModel) && !isMitsubishiDieselModel(text)) return contact();
    const engine = detectEgrEngine(input.engine) || detectEgrEngine(haystack);
    const row = MITSUBISHI_ENGINES.find((item) => item.id === engine);
    return row ? priced(row.price) : contact();
  }

  if (resolvedBrand === "nissan" || /\bnissan\b/.test(text)) {
    if (/\bfrontier\b/.test(resolvedModel) || /\bfrontier\b/.test(text)) return priced(5500);
    if (/\b(calibre|terra|nv350|urvan)\b/.test(resolvedModel) || /\b(calibre|terra|nv350|urvan)\b/.test(text)) return priced(8500);
    return contact();
  }

  if (resolvedBrand === "chevrolet" || /\bchevrolet\b/.test(text)) {
    if (/\b(trailblazer|colorado)\b/.test(resolvedModel) || /\b(trailblazer|colorado)\b/.test(text)) return priced(10500);
    return contact();
  }

  if (resolvedBrand === "hyundai" || /\bhyundai\b/.test(text)) {
    const accent = /\baccent\b/.test(resolvedModel) || /\baccent\b/.test(text);
    const crdi = /\b(crdi|diesel)\b/.test(resolvedModel) || /\b(crdi|diesel)\b/.test(text);
    if (accent && crdi) return priced(8500);
    return contact();
  }

  return contact();
}

export function isEgrCleaningName(name?: string | null): boolean {
  const n = norm(name);
  return /\begr\b/.test(n) && /\bclean/.test(n);
}

export function parseEgrVehicleText(text?: string | null): EgrVehicleInput {
  const raw = String(text || "");
  const brandMatch = raw.match(/\b(Ford|Toyota|Isuzu|Mitsubishi|Nissan|Chevrolet|Hyundai)\b/i);
  return {
    brand: brandMatch ? brandMatch[1] : "",
    model: raw,
    year: parseEgrYear(raw),
    engine: detectEgrEngine(raw) || "",
    text: raw,
  };
}

export function egrVehicleFromQuote(opts: {
  make?: string | null;
  model?: string | null;
  year?: number | null;
  engine?: string | null;
  description?: string | null;
}): EgrVehicleInput {
  if (opts.make || opts.model) {
    return {
      brand: opts.make,
      model: opts.model,
      year: opts.year,
      engine: opts.engine || detectEgrEngine(`${opts.model ?? ""} ${opts.engine ?? ""}`) || "",
      text: [opts.make, opts.model, opts.year, opts.engine].filter(Boolean).join(" "),
    };
  }
  return parseEgrVehicleText(opts.description);
}
