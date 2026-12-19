// Vehicle-, year-, and engine-based EGR Cleaning prices for C-Tech estimators.
// Loaded by the public landing calculators. Keep in sync with src/lib/egr-pricing.ts.

const EGR_CONTACT_LABEL = 'Contact us for quotation';

const EGR_TOYOTA_ENGINES = [
  { id: '2GD-FTV', label: '2.4L 2GD-FTV', price: 8500 },
  { id: '1GD-FTV', label: '2.8L 1GD-FTV', price: 8500 },
  { id: '1KD-FTV', label: '3.0L 1KD-FTV', price: 6500 },
  { id: '2KD-FTV', label: '2.5L 2KD-FTV', price: 6500 },
];

const EGR_MITSUBISHI_ENGINES = [
  { id: '4D56', label: '4D56', price: 7500 },
  { id: '4N14', label: '4N14', price: 8500 },
  { id: '4N15', label: '4N15', price: 8500 },
];

function egrNorm(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[_/]+/g, ' ')
    .replace(/[^a-z0-9.+\- ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function egrParseYear(year) {
  if (year == null || year === '') return null;
  if (typeof year === 'number' && Number.isFinite(year)) return year;
  const match = String(year).match(/(19|20)\d{2}/);
  return match ? parseInt(match[0], 10) : null;
}

function egrIsToyotaDieselModel(model) {
  const m = egrNorm(model);
  return /\b(hilux|fortuner|hiace|hi ace|innova)\b/.test(m);
}

function egrIsMitsubishiDieselModel(model) {
  const m = egrNorm(model);
  return /\b(montero|strada)\b/.test(m);
}

function egrNeedsEngine(brand, model) {
  const b = egrNorm(brand);
  if (b === 'toyota') return egrIsToyotaDieselModel(model);
  if (b === 'mitsubishi') return egrIsMitsubishiDieselModel(model);
  return false;
}

function egrEngineOptions(brand, model) {
  const b = egrNorm(brand);
  if (b === 'toyota' && egrIsToyotaDieselModel(model)) return EGR_TOYOTA_ENGINES.slice();
  if (b === 'mitsubishi' && egrIsMitsubishiDieselModel(model)) return EGR_MITSUBISHI_ENGINES.slice();
  return [];
}

function egrDetectEngine(text) {
  const raw = String(text || '');
  const s = egrNorm(raw).toUpperCase().replace(/\s+/g, '');
  if (!s) return null;
  if (s.includes('4N15')) return '4N15';
  if (s.includes('4N14')) return '4N14';
  if (s.includes('4D56')) return '4D56';
  if (s.includes('2GD')) return '2GD-FTV';
  if (s.includes('1GD')) return '1GD-FTV';
  if (s.includes('1KD')) return '1KD-FTV';
  if (s.includes('2KD')) return '2KD-FTV';
  const n = egrNorm(raw);
  // "2.4/2.8" model labels are not a chosen engine.
  if (/2\.4/.test(n) && /2\.8/.test(n)) return null;
  if (/(^|[^0-9])2\.4([^0-9]|$)/.test(n)) return '2GD-FTV';
  if (/(^|[^0-9])2\.8([^0-9]|$)/.test(n)) return '1GD-FTV';
  if (/(^|[^0-9])3\.0([^0-9]|$)/.test(n)) return '1KD-FTV';
  if (/(^|[^0-9])2\.5([^0-9]|$)/.test(n)) return '2KD-FTV';
  return null;
}

function egrInferEngineFromModel(model) {
  const m = egrNorm(model);
  // Combined labels such as "2.4/2.8" are ambiguous until the customer picks an engine.
  if (/2\.4/.test(m) && /2\.8/.test(m)) return null;
  return egrDetectEngine(model);
}

function egrContact() {
  return { status: 'contact', price: null, label: EGR_CONTACT_LABEL };
}

function egrPriced(price) {
  return { status: 'priced', price: price, label: '₱' + Number(price).toLocaleString() };
}

function resolveEgrCleaning(input) {
  const brand = egrNorm(input && input.brand);
  const model = egrNorm(input && input.model);
  const year = egrParseYear(input && input.year);
  const engineHint = (input && input.engine) || '';
  const haystack = [input && input.brand, input && input.model, input && input.engine, input && input.text]
    .filter(Boolean)
    .join(' ');

  if (!brand && !model && !(input && input.text)) return egrContact();

  const text = egrNorm(haystack);
  const resolvedBrand = brand || (
    /\bford\b/.test(text) ? 'ford' :
    /\btoyota\b/.test(text) ? 'toyota' :
    /\bisuzu\b/.test(text) ? 'isuzu' :
    /\bmitsubishi\b/.test(text) ? 'mitsubishi' :
    /\bnissan\b/.test(text) ? 'nissan' :
    /\bchevrolet\b/.test(text) ? 'chevrolet' :
    /\bhyundai\b/.test(text) ? 'hyundai' :
    ''
  );
  const resolvedModel = model || text;

  if (resolvedBrand === 'ford' || /\bford\b/.test(text)) {
    if (!/\b(ranger|everest)\b/.test(resolvedModel) && !/\b(ranger|everest)\b/.test(text)) return egrContact();
    if (year == null) return egrContact();
    if (year === 2015) return egrContact();
    if (year <= 2014) return egrPriced(6500);
    if (year >= 2016) return egrPriced(10500);
    return egrContact();
  }

  if (resolvedBrand === 'toyota' || /\btoyota\b/.test(text)) {
    if (!egrIsToyotaDieselModel(resolvedModel) && !egrIsToyotaDieselModel(text)) return egrContact();
    const engine = egrDetectEngine(engineHint) || egrInferEngineFromModel(input && input.model) || egrDetectEngine(haystack);
    const row = EGR_TOYOTA_ENGINES.find((item) => item.id === engine);
    return row ? egrPriced(row.price) : egrContact();
  }

  if (resolvedBrand === 'isuzu' || /\bisuzu\b/.test(text)) {
    if (/\b(d max|dmax|mu x|mux)\b/.test(resolvedModel) || /\b(d-max|dmax|mu-x|mux)\b/.test(text)) return egrPriced(7500);
    if (/\b(crosswind|sportivo)\b/.test(resolvedModel) || /\b(crosswind|sportivo)\b/.test(text)) return egrPriced(5500);
    return egrContact();
  }

  if (resolvedBrand === 'mitsubishi' || /\bmitsubishi\b/.test(text)) {
    if (!egrIsMitsubishiDieselModel(resolvedModel) && !egrIsMitsubishiDieselModel(text)) return egrContact();
    const engine = egrDetectEngine(engineHint) || egrDetectEngine(haystack);
    const row = EGR_MITSUBISHI_ENGINES.find((item) => item.id === engine);
    return row ? egrPriced(row.price) : egrContact();
  }

  if (resolvedBrand === 'nissan' || /\bnissan\b/.test(text)) {
    if (/\bfrontier\b/.test(resolvedModel) || /\bfrontier\b/.test(text)) return egrPriced(5500);
    if (/\b(calibre|terra|nv350|urvan)\b/.test(resolvedModel) || /\b(calibre|terra|nv350|urvan)\b/.test(text)) return egrPriced(8500);
    return egrContact();
  }

  if (resolvedBrand === 'chevrolet' || /\bchevrolet\b/.test(text)) {
    if (/\b(trailblazer|colorado)\b/.test(resolvedModel) || /\b(trailblazer|colorado)\b/.test(text)) return egrPriced(10500);
    return egrContact();
  }

  if (resolvedBrand === 'hyundai' || /\bhyundai\b/.test(text)) {
    const accent = /\baccent\b/.test(resolvedModel) || /\baccent\b/.test(text);
    const crdi = /\b(crdi|diesel)\b/.test(resolvedModel) || /\b(crdi|diesel)\b/.test(text);
    if (accent && crdi) return egrPriced(8500);
    return egrContact();
  }

  return egrContact();
}

function isEgrCleaningName(name) {
  return /\begr\b/.test(egrNorm(name)) && /\bclean/.test(egrNorm(name));
}

function parseEgrVehicleText(text) {
  const raw = String(text || '');
  const year = egrParseYear(raw);
  const brandMatch = raw.match(/\b(Ford|Toyota|Isuzu|Mitsubishi|Nissan|Chevrolet|Hyundai)\b/i);
  return {
    brand: brandMatch ? brandMatch[1] : '',
    model: raw,
    year: year,
    engine: egrDetectEngine(raw) || '',
    text: raw,
  };
}
