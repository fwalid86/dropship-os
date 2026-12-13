import {
  SupplierCandidate,
  SupplierSourcingSource,
} from '../types/domain';
import { DEFAULT_FIRST_HAND_CHECKLIST } from './productResearch';

export interface GosomRawPlace {
  input_id?: string;
  link?: string;
  title?: string;
  category?: string;
  categories?: string[] | string;
  address?: string;
  complete_address?:
    | string
    | {
        city?: string;
        state?: string;
        street?: string;
        country?: string;
        postal_code?: string;
      };
  open_state?: string;
  website?: string;
  phone?: string;
  emails?: string[] | string;
  review_rating?: number | string;
  rating?: number | string;
  review_count?: number | string;
  reviews_count?: number | string;
  latitude?: number | string;
  longitude?: number | string;
  cid?: string;
  place_id?: string;
  id?: string;
  data_id?: string;
  price_range?: string;
}

export interface NormalizedGosomSupplierLead {
  key: string;
  placeId: string;
  title: string;
  category: string;
  address: string;
  city: string;
  phoneRaw: string;
  whatsapp: string;
  isMobileWhatsapp: boolean;
  website?: string;
  email?: string;
  googleMapsUrl?: string;
  rating: number;
  reviewCount: number;
  firstHandFitScore: number;
  matchedSignals: string[];
  warningSignals: string[];
  inferredSource: SupplierSourcingSource;
  isHubCity: boolean;
}

export const INDONESIAN_SCRAPER_HUBS = [
  'Bandung',
  'Jakarta Barat',
  'Jakarta Pusat',
  'Jakarta Utara',
  'Tangerang',
  'Bekasi',
  'Solo',
  'Surabaya',
  'Sidoarjo',
  'Semarang',
  'Pekalongan',
  'Jepara',
] as const;

const CITY_MATCHERS: Array<{ city: string; patterns: RegExp[]; isHub: boolean }> = [
  { city: 'Jakarta Barat', patterns: [/jakarta\s+barat/i, /jakbar/i, /cengkareng/i, /kalideres/i, /tambora/i, /kapuk/i], isHub: true },
  { city: 'Jakarta Pusat', patterns: [/jakarta\s+pusat/i, /jakpus/i, /tanah\s+abang/i, /senen/i, /mangga\s+dua/i], isHub: true },
  { city: 'Jakarta Utara', patterns: [/jakarta\s+utara/i, /jakut/i, /penjaringan/i, /pluit/i, /sunter/i, /kelapa\s+gading/i], isHub: true },
  { city: 'Jakarta Timur', patterns: [/jakarta\s+timur/i, /jaktim/i, /cakung/i, /pulogadung/i], isHub: true },
  { city: 'Jakarta Selatan', patterns: [/jakarta\s+selatan/i, /jaksel/i, /kebayoran/i], isHub: false },
  { city: 'Jakarta', patterns: [/\bjakarta\b/i, /\bdki\s+jakarta\b/i], isHub: true },
  { city: 'Tangerang', patterns: [/tangerang/i, /cikupa/i, /kosambi/i, /balaraja/i, /dadap/i], isHub: true },
  { city: 'Bekasi', patterns: [/bekasi/i, /cikarang/i, /jababeka/i], isHub: true },
  { city: 'Bandung', patterns: [/bandung/i, /cimahi/i, /soreang/i, /majalaya/i, /cibaduyut/i], isHub: true },
  { city: 'Solo', patterns: [/\bsolo\b/i, /surakarta/i, /laweyan/i, /kauman/i, /sukoharjo/i], isHub: true },
  { city: 'Surabaya', patterns: [/surabaya/i, /rungkut/i, /margomulyo/i, /kapasan/i], isHub: true },
  { city: 'Sidoarjo', patterns: [/sidoarjo/i, /waru/i, /tanggulangin/i], isHub: true },
  { city: 'Semarang', patterns: [/semarang/i, /ungaran/i], isHub: true },
  { city: 'Pekalongan', patterns: [/pekalongan/i], isHub: true },
  { city: 'Jepara', patterns: [/jepara/i], isHub: true },
  { city: 'Depok', patterns: [/depok/i], isHub: false },
  { city: 'Bogor', patterns: [/bogor/i, /citeureup/i, /cibinong/i], isHub: true },
  { city: 'Yogyakarta', patterns: [/yogyakarta/i, /jogja/i, /bantul/i, /sleman/i], isHub: false },
  { city: 'Malang', patterns: [/malang/i], isHub: false },
  { city: 'Medan', patterns: [/medan/i], isHub: false },
  { city: 'Makassar', patterns: [/makassar/i], isHub: false },
  { city: 'Cirebon', patterns: [/cirebon/i], isHub: true },
];

const FIRST_HAND_KEYWORDS: Array<{
  pattern: RegExp;
  label: string;
  points: number;
  source?: SupplierSourcingSource;
}> = [
  { pattern: /\b(pabrik|factory|manufaktur|manufacturer|manufacture)\b/i, label: 'Pabrik / Manufaktur', points: 28, source: 'Pabrik / Konveksi' },
  { pattern: /\b(konveksi|garment|garmen|jahit|tekstil|textile)\b/i, label: 'Konveksi / Garment', points: 26, source: 'Pabrik / Konveksi' },
  { pattern: /\b(produsen|producer|pengrajin|workshop|produksi)\b/i, label: 'Produsen / Workshop', points: 24, source: 'Pabrik / Konveksi' },
  { pattern: /\b(importir|importer|first\s*hand|tangan\s*pertama)\b/i, label: 'Importir / Tangan Pertama', points: 25, source: 'Importir Langsung / 1688' },
  { pattern: /\b(distributor|agen\s*utama|supplier\s*utama)\b/i, label: 'Distributor Utama', points: 22, source: 'Distributor Utama' },
  { pattern: /\b(grosir|wholesale|wholesaler|kulakan|pusat\s*grosir)\b/i, label: 'Pusat Grosir', points: 18, source: 'Marketplace Grosir' },
  { pattern: /\b(sentra|gudang|warehouse|industri)\b/i, label: 'Gudang / Sentra Industri', points: 18, source: 'Sentra Industri Lokal' },
];

const NON_SUPPLIER_PENALTY_KEYWORDS: Array<{ pattern: RegExp; label: string; penalty: number }> = [
  { pattern: /\b(eceran|retail|minimarket|indomaret|alfamart)\b/i, label: 'Indikasi toko eceran/retail', penalty: 20 },
  { pattern: /\b(cafe|kafe|restoran|restaurant|warung\s+makan|salon|barbershop)\b/i, label: 'Kategori kuliner/jasa non-supplier', penalty: 25 },
];

export function sanitizeExternalHttpUrl(raw?: string): string | undefined {
  if (!raw || typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return undefined;
  } catch {
    return undefined;
  }
}

export function normalizeIndonesianPhone(rawPhone?: string): {
  whatsapp: string;
  isMobileWhatsapp: boolean;
} {
  if (!rawPhone || typeof rawPhone !== 'string') {
    return { whatsapp: '', isMobileWhatsapp: false };
  }
  const digits = rawPhone.replace(/\D/g, '');
  if (!digits || digits.length < 8) {
    return { whatsapp: '', isMobileWhatsapp: false };
  }

  let normalized = digits;
  if (digits.startsWith('0')) {
    normalized = `62${digits.slice(1)}`;
  } else if (digits.startsWith('8')) {
    normalized = `62${digits}`;
  } else if (digits.startsWith('0062')) {
    normalized = `62${digits.slice(4)}`;
  }

  const isMobileWhatsapp = /^628\d{7,12}$/.test(normalized);
  return {
    whatsapp: normalized,
    isMobileWhatsapp,
  };
}

export function extractIndonesianCity(
  address?: string,
  completeAddress?: GosomRawPlace['complete_address']
): { city: string; isHubCity: boolean } {
  const structuredCity =
    completeAddress && typeof completeAddress === 'object' ? completeAddress.city || '' : '';
  const combined = `${structuredCity} ${address || ''} ${
    typeof completeAddress === 'string' ? completeAddress : ''
  }`.trim();

  for (const matcher of CITY_MATCHERS) {
    if (matcher.patterns.some((p) => p.test(combined))) {
      return { city: matcher.city, isHubCity: matcher.isHub };
    }
  }

  if (structuredCity.trim()) {
    return { city: structuredCity.trim(), isHubCity: false };
  }
  return { city: 'Indonesia', isHubCity: false };
}

function splitCsvLine(line: string): string[] {
  const result: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  result.push(cur.trim());
  return result;
}

function normalizeEmailField(emails: GosomRawPlace['emails']): string | undefined {
  if (!emails) return undefined;
  const list = Array.isArray(emails)
    ? emails
    : String(emails)
        .split(/[,;\s]+/)
        .map((x) => x.trim())
        .filter(Boolean);
  const valid = list.find((e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e));
  return valid || undefined;
}

function normalizeCategoryField(
  category?: string,
  categories?: string[] | string
): string {
  if (category && category.trim()) return category.trim();
  if (Array.isArray(categories) && categories.length > 0) {
    return String(categories[0]).trim();
  }
  if (typeof categories === 'string' && categories.trim()) {
    return categories.split(',')[0].trim();
  }
  return 'Pabrik & Grosir';
}

export function normalizeGosomPlace(
  raw: GosomRawPlace,
  index = 0
): NormalizedGosomSupplierLead | null {
  const title = (raw.title || '').trim();
  if (!title) return null;

  const category = normalizeCategoryField(raw.category, raw.categories);
  const allCategoryText = Array.isArray(raw.categories)
    ? `${category} ${raw.categories.join(' ')}`
    : `${category} ${raw.categories || ''}`;
  const address = (
    raw.address ||
    (typeof raw.complete_address === 'string'
      ? raw.complete_address
      : raw.complete_address?.street || '') ||
    ''
  ).trim();

  const { city, isHubCity } = extractIndonesianCity(address, raw.complete_address);
  const phoneRaw = (raw.phone || '').trim();
  const { whatsapp, isMobileWhatsapp } = normalizeIndonesianPhone(phoneRaw);
  const website = sanitizeExternalHttpUrl(raw.website);
  const googleMapsUrl = sanitizeExternalHttpUrl(raw.link);
  const email = normalizeEmailField(raw.emails);

  const rating = Number(raw.review_rating ?? raw.rating ?? 0) || 0;
  const reviewCount = Number(raw.review_count ?? raw.reviews_count ?? 0) || 0;
  const placeId = String(raw.place_id || raw.cid || raw.id || raw.data_id || `gmap-${index}`);

  let score = 20;
  const matchedSignals: string[] = [];
  const warningSignals: string[] = [];
  let inferredSource: SupplierSourcingSource = 'Google Maps Scraper';

  const haystack = `${title} ${allCategoryText} ${address}`;
  for (const kw of FIRST_HAND_KEYWORDS) {
    if (kw.pattern.test(haystack)) {
      score += kw.points;
      matchedSignals.push(kw.label);
      if (kw.source && inferredSource === 'Google Maps Scraper') {
        inferredSource = kw.source;
      }
      break;
    }
  }

  // Additional second-keyword match for combined signals (e.g. "Pabrik Grosir")
  const extraMatches = FIRST_HAND_KEYWORDS.filter(
    (kw) => kw.pattern.test(haystack) && !matchedSignals.includes(kw.label)
  );
  if (extraMatches.length > 0) {
    score += 10;
    matchedSignals.push(extraMatches[0].label);
  }

  for (const pen of NON_SUPPLIER_PENALTY_KEYWORDS) {
    if (pen.pattern.test(haystack)) {
      score -= pen.penalty;
      warningSignals.push(pen.label);
    }
  }

  if (isHubCity) {
    score += 15;
    matchedSignals.push(`Sentra ${city}`);
  }
  if (whatsapp) {
    score += isMobileWhatsapp ? 20 : 12;
    matchedSignals.push(isMobileWhatsapp ? 'No. WA Aktif' : 'Telepon Kantor');
  } else {
    warningSignals.push('Belum ada nomor telepon/WA di Maps');
  }

  if (website || email) {
    score += 10;
    matchedSignals.push(website ? 'Website Resmi' : 'Email Kontak');
  }

  if (rating >= 4.2 && reviewCount >= 10) {
    score += 10;
    matchedSignals.push(`Rating ${rating.toFixed(1)} (${reviewCount} ulasan)`);
  } else if (rating > 0 && rating < 3.5) {
    score -= 10;
    warningSignals.push(`Rating rendah (${rating.toFixed(1)})`);
  }

  const firstHandFitScore = Math.max(0, Math.min(100, score));
  const key = `${title.toLowerCase()}::${city.toLowerCase()}::${placeId}`;

  return {
    key,
    placeId,
    title,
    category,
    address,
    city,
    phoneRaw,
    whatsapp,
    isMobileWhatsapp,
    website,
    email,
    googleMapsUrl,
    rating,
    reviewCount,
    firstHandFitScore,
    matchedSignals,
    warningSignals,
    inferredSource,
    isHubCity,
  };
}

export interface GosomParseResult {
  format: 'JSON' | 'JSONL' | 'CSV' | 'EMPTY';
  leads: NormalizedGosomSupplierLead[];
  skippedRows: number;
}

export function parseGosomMapsOutput(rawText: string): GosomParseResult {
  const trimmed = (rawText || '').trim();
  if (!trimmed) {
    return { format: 'EMPTY', leads: [], skippedRows: 0 };
  }

  const leads: NormalizedGosomSupplierLead[] = [];
  const seen = new Set<string>();
  let skippedRows = 0;

  const pushNormalized = (raw: GosomRawPlace, idx: number) => {
    const norm = normalizeGosomPlace(raw, idx);
    if (!norm) {
      skippedRows += 1;
      return;
    }
    const dedupeKey = `${norm.title.toLowerCase()}::${norm.city.toLowerCase()}`;
    if (seen.has(dedupeKey)) {
      skippedRows += 1;
      return;
    }
    seen.add(dedupeKey);
    leads.push(norm);
  };

  // 1. JSON Array or Wrapper Object
  if (trimmed.startsWith('[') || (trimmed.startsWith('{') && !trimmed.includes('\n{'))) {
    try {
      const parsed = JSON.parse(trimmed);
      const arr: GosomRawPlace[] = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed?.results)
          ? parsed.results
          : Array.isArray(parsed?.data)
            ? parsed.data
            : parsed?.title
              ? [parsed]
              : [];
      arr.forEach((row, idx) => pushNormalized(row, idx));
      return {
        format: 'JSON',
        leads: leads.sort((a, b) => b.firstHandFitScore - a.firstHandFitScore),
        skippedRows,
      };
    } catch {
      // Fall through to JSONL / CSV
    }
  }

  // 2. JSON Lines (NDJSON / .jsonl from `gosom/google-maps-scraper -json`)
  const lines = trimmed.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length > 0 && lines[0].startsWith('{')) {
    let jsonlCount = 0;
    lines.forEach((line, idx) => {
      try {
        const obj = JSON.parse(line) as GosomRawPlace;
        jsonlCount += 1;
        pushNormalized(obj, idx);
      } catch {
        skippedRows += 1;
      }
    });
    if (jsonlCount > 0) {
      return {
        format: 'JSONL',
        leads: leads.sort((a, b) => b.firstHandFitScore - a.firstHandFitScore),
        skippedRows,
      };
    }
  }

  // 3. CSV (`gosom/google-maps-scraper -results suppliers.csv`)
  if (lines.length >= 2) {
    const headers = splitCsvLine(lines[0]).map((h) => h.toLowerCase().trim());
    const idxOf = (...names: string[]) => headers.findIndex((h) => names.includes(h));

    const colTitle = idxOf('title', 'name', 'nama', 'business_name');
    if (colTitle !== -1) {
      const colCategory = idxOf('category', 'kategori');
      const colCategories = idxOf('categories');
      const colAddress = idxOf('address', 'alamat');
      const colCompleteAddr = idxOf('complete_address');
      const colPhone = idxOf('phone', 'telephone', 'whatsapp', 'telp');
      const colWebsite = idxOf('website', 'web');
      const colEmails = idxOf('emails', 'email');
      const colRating = idxOf('review_rating', 'rating');
      const colReviews = idxOf('review_count', 'reviews_count');
      const colLink = idxOf('link', 'url', 'maps_url');
      const colPlaceId = idxOf('place_id', 'cid', 'id', 'data_id');

      for (let i = 1; i < lines.length; i++) {
        const cols = splitCsvLine(lines[i]);
        const getVal = (idx: number) => (idx >= 0 ? cols[idx] || '' : '');
        pushNormalized(
          {
            title: getVal(colTitle),
            category: getVal(colCategory),
            categories: getVal(colCategories),
            address: getVal(colAddress),
            complete_address: getVal(colCompleteAddr),
            phone: getVal(colPhone),
            website: getVal(colWebsite),
            emails: getVal(colEmails),
            review_rating: getVal(colRating),
            review_count: getVal(colReviews),
            link: getVal(colLink),
            place_id: getVal(colPlaceId),
          },
          i
        );
      }
      return {
        format: 'CSV',
        leads: leads.sort((a, b) => b.firstHandFitScore - a.firstHandFitScore),
        skippedRows,
      };
    }
  }

  return { format: 'CSV', leads: [], skippedRows: lines.length };
}

export function convertGosomLeadToCandidate(
  lead: NormalizedGosomSupplierLead
): Omit<SupplierCandidate, 'id' | 'businessId' | 'createdAt' | 'updatedAt'> {
  const signalLine =
    lead.matchedSignals.length > 0
      ? `Sinyal Maps: ${lead.matchedSignals.join(', ')}.`
      : 'Diimpor dari Google Maps Scraper.';
  const addressLine = lead.address ? ` Alamat: ${lead.address}.` : '';
  const ratingLine =
    lead.rating > 0
      ? ` Rating Maps ${lead.rating.toFixed(1)} (${lead.reviewCount} ulasan).`
      : '';

  return {
    name: lead.title,
    businessName: lead.title,
    contactPerson: 'Admin Gudang / Sales',
    whatsapp: lead.whatsapp || lead.phoneRaw || '',
    city: lead.city,
    address: lead.address || undefined,
    website: lead.website,
    email: lead.email,
    googleMapsUrl: lead.googleMapsUrl,
    googleRating: lead.rating > 0 ? lead.rating : undefined,
    googleReviewCount: lead.reviewCount > 0 ? lead.reviewCount : undefined,
    externalPlaceId: lead.placeId,
    category: lead.category,
    sourcingSource: lead.inferredSource,
    stage: 'LEAD',
    moqUnits: 12,
    wholesalePriceNote: 'Perlu minta daftar harga grosir bertingkat via WA',
    avgLeadTimeHours: 24,
    checklist: {
      ...DEFAULT_FIRST_HAND_CHECKLIST,
      locatedInProductionHub: lead.isHubCity,
    },
    notes: `${signalLine}${ratingLine}${addressLine}`.trim(),
  };
}

export function buildGosomQueryPackage(params: {
  nicheKeyword: string;
  cities: string[];
  extractEmails?: boolean;
  depth?: number;
}): {
  queries: string[];
  queriesText: string;
  dockerCommand: string;
  apiPayloadJson: string;
} {
  const cleanNiche = params.nicheKeyword.trim() || 'perlengkapan rumah tangga';
  const targetCities =
    params.cities.length > 0 ? params.cities : ['Bandung', 'Jakarta Barat', 'Surabaya'];
  const prefixes = ['pabrik', 'konveksi', 'produsen', 'distributor grosir', 'gudang importir'];

  const queries: string[] = [];
  for (const city of targetCities.slice(0, 8)) {
    for (const prefix of prefixes.slice(0, 3)) {
      queries.push(`${prefix} ${cleanNiche} ${city}`);
    }
  }

  const queriesText = queries.join('\n');
  const depth = Math.max(1, Math.min(20, Number(params.depth) || 5));
  const emailFlag = params.extractEmails ? ' -email' : '';
  const dockerCommand =
    `docker run --rm -v "$(pwd)/gmapsdata:/gmapsdata" gosom/google-maps-scraper ` +
    `-input /gmapsdata/queries.txt -results /gmapsdata/suppliers.json -json${emailFlag} -lang id -depth ${depth}`;

  const apiPayloadJson = JSON.stringify(
    {
      name: `Sourcing ${cleanNiche}`,
      keywords: queries,
      lang: 'id',
      depth,
      email: Boolean(params.extractEmails),
      max_time: 180,
    },
    null,
    2
  );

  return {
    queries,
    queriesText,
    dockerCommand,
    apiPayloadJson,
  };
}
