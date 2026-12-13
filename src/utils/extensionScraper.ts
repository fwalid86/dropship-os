import type {
  ExtensionMarketplaceChannel,
  ExtensionScrapeItem,
  ExtensionScrapePageType,
  ExtensionScrapeSpecification,
  ExtensionScrapeVariant,
  ExtensionScrapeVariantGroup,
  ProductResearchItem,
  SupplierCandidate,
} from '../types/domain';
import { extractIndonesianCity, sanitizeExternalHttpUrl } from './gosomMapsImporter';
import { DEFAULT_FIRST_HAND_CHECKLIST } from './productResearch';

export const EXTENSION_SUPPORTED_MARKETPLACES: readonly ExtensionMarketplaceChannel[] = [
  'Shopee',
  'Tokopedia',
  'TikTok Shop',
  'Lazada',
  'Blibli',
] as const;

export const MARKETPLACE_DEFAULT_FEE_PERCENT: Record<ExtensionMarketplaceChannel, number> = {
  Shopee: 6.5,
  'TikTok Shop': 6.5,
  Tokopedia: 6.0,
  Lazada: 6.0,
  Blibli: 5.5,
};

export interface RawExtensionScrapeVariantInput {
  name?: string;
  sku?: string;
  attributes?: string;
  price?: number | string;
  originalPrice?: number | string;
  stock?: number | string;
  imageUrl?: string;
  image?: string;
}

export interface RawExtensionScrapeInput {
  channel?: string;
  pageType?: string;
  title?: string;
  productUrl?: string;
  url?: string;
  imageUrl?: string;
  image?: string;
  images?: string[];
  category?: string;
  brand?: string;
  sku?: string;
  price?: number | string;
  originalPrice?: number | string;
  priceMin?: number | string;
  priceMax?: number | string;
  discountPercent?: number | string;
  soldCount?: number | string;
  soldText?: string;
  rating?: number | string;
  reviewCount?: number | string;
  stock?: number | string;
  weightGrams?: number | string;
  weightText?: string;
  variants?: Array<RawExtensionScrapeVariantInput | string>;
  variantGroups?: Array<{ name?: string; options?: string[] }>;
  specifications?: Array<{ label?: string; value?: string }>;
  description?: string;
  reviewHighlights?: string;
  shopName?: string;
  shopHandle?: string;
  shopBadge?: string;
  shopCity?: string;
  shopLocation?: string;
  shopUrl?: string;
  shopRating?: number | string;
  shopFollowers?: string;
  scrapedAt?: string;
}

export function cleanScrapeText(raw: unknown, maxLen = 400): string {
  if (typeof raw !== 'string' && typeof raw !== 'number') return '';
  return String(raw)
    .replace(/<[^>]*>/g, ' ')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

export function isGenericShopName(raw?: string): boolean {
  const cleaned = cleanScrapeText(raw || '', 120);
  if (!cleaned) return true;
  if (/^(?:seller|toko|penjual|merchant)\s+(?:shopee|tokopedia|tiktok\s*shop|lazada|blibli)(?:\s+(?:mall|star\+?))?$/i.test(cleaned)) {
    return true;
  }
  if (/^(?:toko\s+tidak\s+diketahui|nama\s+toko\s+belum\s+terbaca|unknown\s*(?:seller|shop)|admin\s*toko|kunjungi\s*toko)$/i.test(cleaned)) {
    return true;
  }
  return false;
}

export function normalizeMarketplaceChannel(
  rawChannel?: string,
  productUrl?: string
): ExtensionMarketplaceChannel | null {
  const combined = `${rawChannel || ''} ${productUrl || ''}`.toLowerCase();
  if (combined.includes('tiktok') || combined.includes('shop-id.tokopedia.com')) {
    return 'TikTok Shop';
  }
  if (combined.includes('shopee')) return 'Shopee';
  if (combined.includes('tokopedia')) return 'Tokopedia';
  if (combined.includes('lazada')) return 'Lazada';
  if (combined.includes('blibli')) return 'Blibli';
  return null;
}

export function normalizeScrapePageType(raw?: string): ExtensionScrapePageType {
  const lower = String(raw || '').trim().toLowerCase();
  return lower === 'detail' || lower === 'pdp' || lower === 'product' ? 'detail' : 'search';
}

export function parseIndonesianCompactNumber(raw: unknown): number {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) && raw > 0 ? Math.round(raw) : 0;
  }
  if (typeof raw !== 'string') return 0;
  const text = raw.trim().toLowerCase();
  if (!text) return 0;

  // Compact suffix forms: "1,4rb+", "10rb+", "2,5 jt", "1.2k", "3.4m"
  const compactMatch = text.match(/(\d+(?:[.,]\d+)?)\s*(rb|ribu|k|jt|juta|m)\b/i);
  if (compactMatch) {
    const numStr = compactMatch[1].replace(',', '.');
    const base = Number(numStr);
    if (!Number.isFinite(base)) return 0;
    const suffix = compactMatch[2].toLowerCase();
    if (suffix === 'jt' || suffix === 'juta' || suffix === 'm') {
      return Math.round(base * 1_000_000);
    }
    return Math.round(base * 1_000);
  }

  // Standard currency/integer formats: "Rp 129.000", "1,250", "Rp149.900"
  const numMatch = text.match(/(\d[\d.,]*)/);
  if (!numMatch) return 0;
  const digitsOnly = numMatch[1].replace(/[.,](?=\d{3}(?:\D|$))/g, '').replace(/[^\d]/g, '');
  const parsed = Number(digitsOnly);
  return Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed) : 0;
}

function parseExplicitStock(raw: unknown): number | undefined {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) && raw >= 0 ? Math.round(raw) : undefined;
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return undefined;
    if (/^(0|habis|kosong|out of stock)$/i.test(trimmed)) return 0;
    const val = parseIndonesianCompactNumber(trimmed);
    return val > 0 ? val : undefined;
  }
  return undefined;
}

export function parsePriceRangeFromRaw(input: {
  price?: number | string;
  originalPrice?: number | string;
  priceMin?: number | string;
  priceMax?: number | string;
}): {
  price: number;
  priceMin?: number;
  priceMax?: number;
  originalPrice?: number;
} {
  let priceMin = parseIndonesianCompactNumber(input.priceMin);
  let priceMax = parseIndonesianCompactNumber(input.priceMax);
  let primaryPrice = 0;

  if (typeof input.price === 'string' && /[-–~]/.test(input.price)) {
    const parts = input.price
      .split(/[-–~]/)
      .map((p) => parseIndonesianCompactNumber(p))
      .filter((n) => n > 0);
    if (parts.length >= 2) {
      priceMin = priceMin || Math.min(...parts);
      priceMax = priceMax || Math.max(...parts);
      primaryPrice = priceMin;
    } else if (parts.length === 1) {
      primaryPrice = parts[0];
    }
  } else {
    primaryPrice = parseIndonesianCompactNumber(input.price);
  }

  if (!primaryPrice && priceMin > 0) primaryPrice = priceMin;
  if (primaryPrice > 0 && !priceMin) priceMin = primaryPrice;
  if (priceMin > 0 && !priceMax) priceMax = primaryPrice;
  if (priceMax > 0 && priceMin > priceMax) {
    const tmp = priceMin;
    priceMin = priceMax;
    priceMax = tmp;
  }

  const originalPrice = parseIndonesianCompactNumber(input.originalPrice);

  return {
    price: primaryPrice,
    priceMin: priceMin > 0 ? priceMin : undefined,
    priceMax: priceMax > 0 ? priceMax : undefined,
    originalPrice: originalPrice > 0 ? originalPrice : undefined,
  };
}

export function parseWeightToGrams(raw: unknown): number | undefined {
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw) || raw <= 0) return undefined;
    return Math.max(10, Math.min(100_000, Math.round(raw)));
  }
  if (typeof raw !== 'string') return undefined;
  const text = raw.trim().toLowerCase();
  if (!text) return undefined;

  const kgMatch = text.match(/(\d+(?:[.,]\d+)?)\s*(?:kg|kilogram)\b/i);
  if (kgMatch) {
    const kg = Number(kgMatch[1].replace(',', '.'));
    if (Number.isFinite(kg) && kg > 0) {
      return Math.max(10, Math.min(100_000, Math.round(kg * 1000)));
    }
  }

  const gMatch = text.match(/(\d+(?:[.,]\d+)?)\s*(?:g|gr|gram)\b/i);
  if (gMatch) {
    const g = Number(gMatch[1].replace(',', '.'));
    if (Number.isFinite(g) && g > 0) {
      return Math.max(10, Math.min(100_000, Math.round(g)));
    }
  }

  const plainNum = parseIndonesianCompactNumber(text);
  return plainNum > 0 ? Math.max(10, Math.min(100_000, plainNum)) : undefined;
}

const ALLOWED_MARKETPLACE_HOST_PATTERNS: Record<ExtensionMarketplaceChannel, RegExp[]> = {
  Shopee: [/(^|\.)shopee\.co\.id$/i],
  Tokopedia: [/(^|\.)tokopedia\.com$/i],
  'TikTok Shop': [/(^|\.)tiktok\.com$/i, /^shop-id\.tokopedia\.com$/i],
  Lazada: [/(^|\.)lazada\.co\.id$/i],
  Blibli: [/(^|\.)blibli\.com$/i],
};

export function canonicalizeMarketplaceProductUrl(
  rawUrl: string | undefined,
  channel: ExtensionMarketplaceChannel
): { productUrl: string; canonicalKey: string } | null {
  const safeUrl = sanitizeExternalHttpUrl(rawUrl);
  if (!safeUrl) return null;

  try {
    const parsed = new URL(safeUrl);
    const hostLower = parsed.hostname.toLowerCase();
    const hostOk = ALLOWED_MARKETPLACE_HOST_PATTERNS[channel].some((re) => re.test(hostLower));
    if (!hostOk) return null;

    // Strip tracking query params; keep clean path
    const cleanUrl = `${parsed.protocol}//${hostLower}${parsed.pathname.replace(/\/+$/, '')}`;
    const pathLower = parsed.pathname.toLowerCase();

    if (channel === 'Shopee') {
      const iMatch = pathLower.match(/-i\.(\d+)\.(\d+)/) || pathLower.match(/\/product\/(\d+)\/(\d+)/);
      if (iMatch) {
        return {
          productUrl: cleanUrl,
          canonicalKey: `Shopee::${iMatch[1]}.${iMatch[2]}`,
        };
      }
    }

    if (channel === 'Lazada') {
      const lazMatch = pathLower.match(/-i(\d+)(?:-s(\d+))?\.html/);
      if (lazMatch) {
        return {
          productUrl: cleanUrl,
          canonicalKey: `Lazada::${lazMatch[1]}`,
        };
      }
    }

    if (channel === 'Blibli') {
      const bliMatch = pathLower.match(/\/(ps--[a-z0-9-]+)/i);
      if (bliMatch) {
        return {
          productUrl: cleanUrl,
          canonicalKey: `Blibli::${bliMatch[1].toLowerCase()}`,
        };
      }
    }

    return {
      productUrl: cleanUrl,
      canonicalKey: `${channel}::${hostLower}${parsed.pathname.replace(/\/+$/, '').toLowerCase()}`,
    };
  } catch {
    return null;
  }
}

const RESERVED_TOKOPEDIA_SEGMENTS = new Set([
  'search',
  'find',
  'p',
  'discovery',
  'promo',
  'official-store',
  'cart',
  'checkout',
  'wishlist',
  'help',
  'blog',
  'rekomendasi',
]);

export function extractShopInfoFromMarketplaceUrls(
  channel: ExtensionMarketplaceChannel,
  productUrl: string,
  rawShopUrl?: string
): { shopUrl?: string; shopHandle?: string } {
  const safeShopUrl = sanitizeExternalHttpUrl(rawShopUrl);
  if (safeShopUrl) {
    try {
      const parsed = new URL(safeShopUrl);
      const segs = parsed.pathname.split('/').filter(Boolean);
      const lastSeg = segs[segs.length - 1] || '';
      const shopHandle =
        channel === 'Lazada' && segs[0] === 'shop' && segs[1]
          ? segs[1]
          : channel === 'Blibli' && segs[0] === 'merchant' && segs[1]
            ? segs[1]
            : channel === 'Shopee' && segs[0] === 'shop' && segs[1]
              ? segs[1]
              : segs[0] || lastSeg || undefined;
      return {
        shopUrl: `${parsed.protocol}//${parsed.hostname.toLowerCase()}${parsed.pathname.replace(/\/+$/, '')}`,
        shopHandle: shopHandle ? cleanScrapeText(shopHandle.replace(/^@/, ''), 80) : undefined,
      };
    } catch {
      // fallback below
    }
  }

  try {
    const parsedProd = new URL(productUrl);
    const segs = parsedProd.pathname.split('/').filter(Boolean);
    if (channel === 'Tokopedia' && segs.length >= 2 && !RESERVED_TOKOPEDIA_SEGMENTS.has(segs[0].toLowerCase())) {
      const handle = cleanScrapeText(segs[0], 80);
      if (handle) {
        return {
          shopHandle: handle,
          shopUrl: `https://www.tokopedia.com/${handle}`,
        };
      }
    }
    if (channel === 'Shopee') {
      const iMatch = parsedProd.pathname.match(/-i\.(\d+)\.(\d+)/) || parsedProd.pathname.match(/\/product\/(\d+)\/(\d+)/);
      if (iMatch?.[1]) {
        return {
          shopUrl: `https://shopee.co.id/shop/${iMatch[1]}`,
        };
      }
    }
  } catch {
    // ignore
  }
  return {};
}

function normalizeVariants(raw: RawExtensionScrapeInput['variants']): ExtensionScrapeVariant[] {
  if (!Array.isArray(raw)) return [];
  const results: ExtensionScrapeVariant[] = [];
  const seen = new Set<string>();

  for (const item of raw) {
    if (results.length >= 60) break;
    if (typeof item === 'string') {
      const name = cleanScrapeText(item, 100);
      if (!name || seen.has(name.toLowerCase())) continue;
      seen.add(name.toLowerCase());
      results.push({ name });
    } else if (item && typeof item === 'object') {
      const name = cleanScrapeText(item.name, 100);
      if (!name) continue;
      const sku = cleanScrapeText(item.sku, 80) || undefined;
      const dedupeKey = `${name.toLowerCase()}::${(sku || '').toLowerCase()}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);
      const rawAttrs = item.attributes as unknown;
      const attributes =
        typeof rawAttrs === 'string'
          ? cleanScrapeText(rawAttrs, 140) || undefined
          : rawAttrs && typeof rawAttrs === 'object' && !Array.isArray(rawAttrs)
            ? cleanScrapeText(
                Object.entries(rawAttrs as Record<string, unknown>)
                  .map(([k, v]) => {
                    const ck = cleanScrapeText(k, 40);
                    const cv = cleanScrapeText(v, 60);
                    return ck && cv ? `${ck}: ${cv}` : cv || ck;
                  })
                  .filter(Boolean)
                  .join(' · '),
                140
              ) || undefined
            : undefined;
      const price = parseIndonesianCompactNumber(item.price);
      const originalPrice = parseIndonesianCompactNumber(item.originalPrice);
      const stock = parseExplicitStock(item.stock);
      const imageUrl = sanitizeExternalHttpUrl(item.imageUrl || item.image);
      results.push({
        name,
        ...(sku ? { sku } : {}),
        ...(attributes ? { attributes } : {}),
        ...(price > 0 ? { price } : {}),
        ...(originalPrice > 0 ? { originalPrice } : {}),
        ...(stock !== undefined ? { stock } : {}),
        ...(imageUrl ? { imageUrl } : {}),
      });
    }
  }
  return results;
}

function normalizeVariantGroups(
  raw: RawExtensionScrapeInput['variantGroups']
): ExtensionScrapeVariantGroup[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const groups: ExtensionScrapeVariantGroup[] = [];
  for (const g of raw.slice(0, 6)) {
    if (!g || typeof g !== 'object') continue;
    const name = cleanScrapeText(g.name, 60);
    const options = Array.isArray(g.options)
      ? Array.from(
          new Set(
            g.options
              .map((o) => cleanScrapeText(o, 60))
              .filter(Boolean)
          )
        ).slice(0, 30)
      : [];
    if (name && options.length > 0) {
      groups.push({ name, options });
    }
  }
  return groups.length > 0 ? groups : undefined;
}

function normalizeSpecifications(
  raw: RawExtensionScrapeInput['specifications']
): ExtensionScrapeSpecification[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const specs: ExtensionScrapeSpecification[] = [];
  const seen = new Set<string>();
  for (const row of raw.slice(0, 25)) {
    if (!row || typeof row !== 'object') continue;
    const label = cleanScrapeText(row.label, 80);
    const value = cleanScrapeText(row.value, 200);
    if (!label || !value) continue;
    const key = label.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    specs.push({ label, value });
  }
  return specs.length > 0 ? specs : undefined;
}

function normalizeImageGallery(
  primaryImage: string | undefined,
  rawImages: unknown
): string[] | undefined {
  const seen = new Set<string>();
  const list: string[] = [];
  if (primaryImage) {
    seen.add(primaryImage);
    list.push(primaryImage);
  }
  if (Array.isArray(rawImages)) {
    for (const candidate of rawImages) {
      if (list.length >= 12) break;
      const safe = sanitizeExternalHttpUrl(candidate);
      if (safe && !seen.has(safe)) {
        seen.add(safe);
        list.push(safe);
      }
    }
  }
  return list.length > 0 ? list : undefined;
}

function scoreVariantsRichness(variants: ExtensionScrapeVariant[]): number {
  if (!variants || variants.length === 0) return 0;
  let score = variants.length;
  for (const v of variants) {
    if (v.price && v.price > 0) score += 2;
    if (v.stock !== undefined) score += 1;
    if (v.sku) score += 1;
    if (v.imageUrl) score += 1;
  }
  return score;
}

export function normalizeExtensionScrapeInput(
  raw: RawExtensionScrapeInput,
  options: {
    businessId?: string;
    transport?: ExtensionScrapeItem['sourceTransport'];
    nowIso?: string;
  } = {}
): ExtensionScrapeItem | null {
  const rawUrl = raw.productUrl || raw.url;
  const channel = normalizeMarketplaceChannel(raw.channel, rawUrl);
  if (!channel) return null;

  const title = cleanScrapeText(raw.title, 220);
  if (!title) return null;

  const urlInfo = canonicalizeMarketplaceProductUrl(rawUrl, channel);
  if (!urlInfo) return null;

  const variants = normalizeVariants(raw.variants);
  const variantPrices = variants.map((v) => v.price || 0).filter((p) => p > 0);
  const prices = parsePriceRangeFromRaw({
    price: raw.price || (variantPrices.length > 0 ? Math.min(...variantPrices) : undefined),
    originalPrice: raw.originalPrice,
    priceMin: raw.priceMin ?? (variantPrices.length > 0 ? Math.min(...variantPrices) : undefined),
    priceMax: raw.priceMax ?? (variantPrices.length > 0 ? Math.max(...variantPrices) : undefined),
  });
  if (prices.price <= 0) return null;

  const soldCount =
    parseIndonesianCompactNumber(raw.soldCount) ||
    parseIndonesianCompactNumber(raw.soldText);

  const ratingRaw = Number(String(raw.rating ?? '').replace(',', '.'));
  const rating =
    Number.isFinite(ratingRaw) && ratingRaw > 0 && ratingRaw <= 5
      ? Number(ratingRaw.toFixed(1))
      : undefined;

  const reviewCount = parseIndonesianCompactNumber(raw.reviewCount);
  const stock = parseExplicitStock(raw.stock);
  const weightGrams = parseWeightToGrams(raw.weightGrams ?? raw.weightText);

  const rawLocation = cleanScrapeText(raw.shopCity || raw.shopLocation || '', 100);
  const cityInfo = rawLocation ? extractIndonesianCity(rawLocation) : { city: 'Indonesia', isHubCity: false };
  const shopCity =
    cityInfo.city !== 'Indonesia'
      ? cityInfo.city
      : rawLocation
        ? rawLocation.replace(/^(kota|kab\.?|kabupaten)\s+/i, '').trim() || 'Indonesia'
        : 'Indonesia';

  const now = options.nowIso || new Date().toISOString();
  const scrapedAt =
    raw.scrapedAt && !Number.isNaN(Date.parse(raw.scrapedAt))
      ? new Date(raw.scrapedAt).toISOString()
      : now;

  let discountPercent = Number(raw.discountPercent) || 0;
  if (!discountPercent && prices.originalPrice && prices.originalPrice > prices.price) {
    discountPercent = Math.round(
      ((prices.originalPrice - prices.price) / prices.originalPrice) * 100
    );
  }

  const pageType = normalizeScrapePageType(raw.pageType);
  const imageUrl = sanitizeExternalHttpUrl(raw.imageUrl || raw.image || raw.images?.[0]);
  const images = normalizeImageGallery(imageUrl, raw.images);

  const urlShopMeta = extractShopInfoFromMarketplaceUrls(channel, urlInfo.productUrl, raw.shopUrl);
  const rawShopName = cleanScrapeText(raw.shopName, 120);
  const shopName = !isGenericShopName(rawShopName) ? rawShopName : '';
  const shopHandle = cleanScrapeText(raw.shopHandle, 80) || urlShopMeta.shopHandle;

  const shopRatingRaw = Number(String(raw.shopRating ?? '').replace(',', '.'));
  const shopRating =
    Number.isFinite(shopRatingRaw) && shopRatingRaw > 0 && shopRatingRaw <= 5
      ? Number(shopRatingRaw.toFixed(1))
      : undefined;

  const variantGroups = normalizeVariantGroups(raw.variantGroups);
  const specifications = normalizeSpecifications(raw.specifications);

  return {
    id: `ext-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    businessId: options.businessId || 'biz-1',
    canonicalKey: urlInfo.canonicalKey,
    channel,
    pageType,
    title,
    productUrl: urlInfo.productUrl,
    ...(imageUrl ? { imageUrl } : {}),
    ...(images ? { images } : {}),
    category: cleanScrapeText(raw.category, 120) || undefined,
    brand: cleanScrapeText(raw.brand, 80) || undefined,
    sku: cleanScrapeText(raw.sku, 80) || undefined,
    price: prices.price,
    ...(prices.originalPrice ? { originalPrice: prices.originalPrice } : {}),
    ...(prices.priceMin ? { priceMin: prices.priceMin } : {}),
    ...(prices.priceMax ? { priceMax: prices.priceMax } : {}),
    ...(discountPercent > 0 && discountPercent < 99 ? { discountPercent } : {}),
    soldCount,
    soldText: cleanScrapeText(raw.soldText, 40) || undefined,
    ...(rating ? { rating } : {}),
    ...(reviewCount > 0 ? { reviewCount } : {}),
    ...(stock !== undefined ? { stock } : {}),
    ...(weightGrams ? { weightGrams } : {}),
    variants,
    ...(variantGroups ? { variantGroups } : {}),
    ...(specifications ? { specifications } : {}),
    description: cleanScrapeText(raw.description, 2500) || undefined,
    reviewHighlights: cleanScrapeText(raw.reviewHighlights, 600) || undefined,
    shopName,
    ...(shopHandle ? { shopHandle } : {}),
    shopBadge: cleanScrapeText(raw.shopBadge, 60) || undefined,
    shopCity,
    ...(urlShopMeta.shopUrl ? { shopUrl: urlShopMeta.shopUrl } : {}),
    ...(shopRating ? { shopRating } : {}),
    shopFollowers: cleanScrapeText(raw.shopFollowers, 40) || undefined,
    scrapedAt,
    updatedAt: now,
    sourceTransport: options.transport || 'API',
    status: 'NEW',
  };
}

export function mergeExtensionScrapeQueue(
  existingList: ExtensionScrapeItem[],
  incomingItems: ExtensionScrapeItem[],
  maxItems = 200
): {
  items: ExtensionScrapeItem[];
  createdCount: number;
  updatedCount: number;
} {
  const byKey = new Map<string, ExtensionScrapeItem>();
  for (const item of existingList) {
    byKey.set(`${item.businessId}::${item.canonicalKey}`, item);
  }

  let createdCount = 0;
  let updatedCount = 0;

  for (const incoming of incomingItems) {
    const mapKey = `${incoming.businessId}::${incoming.canonicalKey}`;
    const prev = byKey.get(mapKey);

    if (!prev) {
      byKey.set(mapKey, incoming);
      createdCount += 1;
      continue;
    }

    updatedCount += 1;
    const mergedPageType: ExtensionScrapePageType =
      prev.pageType === 'detail' || incoming.pageType === 'detail' ? 'detail' : 'search';

    const incomingVariants = incoming.variants || [];
    const prevVariants = prev.variants || [];
    const chosenVariants =
      scoreVariantsRichness(incomingVariants) >= scoreVariantsRichness(prevVariants) &&
      incomingVariants.length > 0
        ? incomingVariants
        : prevVariants;

    const mergedShopName =
      incoming.shopName && !isGenericShopName(incoming.shopName)
        ? incoming.shopName
        : prev.shopName && !isGenericShopName(prev.shopName)
          ? prev.shopName
          : '';

    const merged: ExtensionScrapeItem = {
      ...prev,
      pageType: mergedPageType,
      title:
        incoming.pageType === 'detail' || incoming.title.length >= prev.title.length
          ? incoming.title
          : prev.title,
      productUrl: incoming.productUrl || prev.productUrl,
      imageUrl: incoming.imageUrl || prev.imageUrl,
      images:
        incoming.images && incoming.images.length >= (prev.images?.length || 0)
          ? incoming.images
          : prev.images,
      category: incoming.category || prev.category,
      brand: incoming.brand || prev.brand,
      sku: incoming.sku || prev.sku,
      price: incoming.price > 0 ? incoming.price : prev.price,
      originalPrice: incoming.originalPrice ?? prev.originalPrice,
      priceMin: incoming.priceMin ?? prev.priceMin,
      priceMax: incoming.priceMax ?? prev.priceMax,
      discountPercent: incoming.discountPercent ?? prev.discountPercent,
      soldCount: Math.max(prev.soldCount || 0, incoming.soldCount || 0),
      soldText: incoming.soldText || prev.soldText,
      rating: incoming.rating ?? prev.rating,
      reviewCount: Math.max(prev.reviewCount || 0, incoming.reviewCount || 0) || undefined,
      stock: incoming.stock ?? prev.stock,
      weightGrams: incoming.weightGrams ?? prev.weightGrams,
      variants: chosenVariants,
      variantGroups:
        incoming.variantGroups && incoming.variantGroups.length > 0
          ? incoming.variantGroups
          : prev.variantGroups,
      specifications:
        incoming.specifications && incoming.specifications.length > 0
          ? incoming.specifications
          : prev.specifications,
      description:
        incoming.description && incoming.description.length >= (prev.description?.length || 0)
          ? incoming.description
          : prev.description,
      reviewHighlights: incoming.reviewHighlights || prev.reviewHighlights,
      shopName: mergedShopName,
      shopHandle: incoming.shopHandle || prev.shopHandle,
      shopBadge: incoming.shopBadge || prev.shopBadge,
      shopCity: incoming.shopCity !== 'Indonesia' ? incoming.shopCity : prev.shopCity,
      shopUrl: incoming.shopUrl || prev.shopUrl,
      shopRating: incoming.shopRating ?? prev.shopRating,
      shopFollowers: incoming.shopFollowers || prev.shopFollowers,
      scrapedAt: prev.scrapedAt,
      updatedAt: incoming.updatedAt,
      sourceTransport: incoming.sourceTransport,
      status: prev.status,
      promotedResearchId: prev.promotedResearchId,
      promotedSupplierCandidateId: prev.promotedSupplierCandidateId,
    };
    byKey.set(mapKey, merged);
  }

  const sorted = Array.from(byKey.values())
    .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
    .slice(0, maxItems);

  return {
    items: sorted,
    createdCount,
    updatedCount,
  };
}

export function parseExtensionScrapeBatch(
  payload: unknown,
  options: {
    businessId?: string;
    transport?: ExtensionScrapeItem['sourceTransport'];
  } = {}
): {
  items: ExtensionScrapeItem[];
  skippedCount: number;
} {
  let rawRows: RawExtensionScrapeInput[] = [];
  if (typeof payload === 'string') {
    try {
      const parsed = JSON.parse(payload);
      rawRows = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed?.items)
          ? parsed.items
          : parsed && typeof parsed === 'object'
            ? [parsed]
            : [];
    } catch {
      return { items: [], skippedCount: 1 };
    }
  } else if (Array.isArray(payload)) {
    rawRows = payload as RawExtensionScrapeInput[];
  } else if (payload && typeof payload === 'object') {
    const obj = payload as { items?: unknown };
    rawRows = Array.isArray(obj.items)
      ? (obj.items as RawExtensionScrapeInput[])
      : [payload as RawExtensionScrapeInput];
  }

  const normalized: ExtensionScrapeItem[] = [];
  let skippedCount = 0;

  for (const row of rawRows.slice(0, 100)) {
    const item = normalizeExtensionScrapeInput(row, options);
    if (item) {
      normalized.push(item);
    } else {
      skippedCount += 1;
    }
  }

  return { items: normalized, skippedCount };
}

export function convertScrapeItemToResearchInput(
  item: ExtensionScrapeItem,
  options: {
    skuIndex?: number;
    estimatedWholesaleCost?: number;
  } = {}
): Omit<ProductResearchItem, 'id' | 'businessId' | 'createdAt' | 'updatedAt'> {
  const skuSeq = String((options.skuIndex ?? 0) + 1).padStart(3, '0');
  const compMin = item.priceMin || item.price;
  const compMax = Math.max(item.priceMax || item.originalPrice || item.price, compMin);
  const targetPrice = item.price;
  const competitionLevel: ProductResearchItem['competitionLevel'] =
    item.soldCount >= 1000 ? 'HIGH' : item.soldCount >= 200 ? 'MEDIUM' : 'LOW';
  const feePct = MARKETPLACE_DEFAULT_FEE_PERCENT[item.channel] ?? 6.5;

  const variantNote =
    item.variants.length > 0
      ? `Varian (${item.variants.length}): ${item.variants
          .slice(0, 8)
          .map((v) =>
            v.price
              ? `${v.name} (Rp ${v.price.toLocaleString('id-ID')})`
              : v.name
          )
          .join(', ')}. `
      : '';
  const ratingNote = item.rating
    ? `Rating ${item.rating}/5${item.reviewCount ? ` (${item.reviewCount} ulasan)` : ''}. `
    : '';

  const reviewNotes = [
    ratingNote.trim(),
    item.reviewHighlights || '',
    variantNote.trim(),
  ]
    .filter(Boolean)
    .join(' ');

  const displayShop = item.shopName || (item.shopHandle ? `@${item.shopHandle}` : 'Belum terbaca');
  const notes = [
    `Diambil dari ${item.channel} (${item.pageType === 'detail' ? 'Halaman Detail' : 'Halaman Pencarian'}).`,
    `Toko: ${displayShop}${item.shopBadge ? ` [${item.shopBadge}]` : ''} (${item.shopCity}).`,
    item.brand ? `Merek: ${item.brand}.` : '',
    item.stock !== undefined ? `Stok terdeteksi: ${item.stock} pcs.` : '',
    item.description ? `Ringkasan: ${item.description.slice(0, 260)}` : '',
  ]
    .filter(Boolean)
    .join(' ');

  const estWholesale = Number(options.estimatedWholesaleCost || 0);
  const quoteId = `rq-ext-${Date.now()}`;

  return {
    name: item.title,
    skuDraft: item.sku || `EXT-${skuSeq}`,
    category: item.category || 'Riset Marketplace',
    ...(item.brand ? { brand: item.brand } : {}),
    stage: estWholesale > 0 ? 'MARGIN_CHECK' : 'IDEA',
    targetChannel: item.channel,
    referenceUrl: item.productUrl,
    competitorMinPrice: compMin,
    competitorMaxPrice: compMax,
    targetSellingPrice: targetPrice,
    estimatedMonthlySales: item.soldCount || 100,
    competitionLevel,
    repeatOrderPotential: 'MEDIUM',
    weightGrams: item.weightGrams || 400,
    marketplaceFeePercent: feePct,
    shippingSubsidy: 5000,
    estimatedAdCostPerUnit: Math.round(targetPrice * 0.1),
    estimatedCodRtsPercent: 7,
    supplierQuotes:
      estWholesale > 0
        ? [
            {
              id: quoteId,
              supplierName: item.shopName
                ? `Referensi Modal (${item.shopCity})`
                : `Estimasi Sourcing (${item.shopCity})`,
              city: item.shopCity,
              wholesalePrice: estWholesale,
              moqUnits: 12,
              estimatedShippingToBuyer: 12000,
              leadTimeHours: 24,
              isFirstHandVerified: false,
              notes: 'Estimasi modal awal untuk validasi margin dari scrape.',
            },
          ]
        : [],
    selectedQuoteId: estWholesale > 0 ? quoteId : undefined,
    ...(item.variants.length > 0 ? { variantsDraft: item.variants } : {}),
    ...(item.specifications && item.specifications.length > 0
      ? { specifications: item.specifications }
      : {}),
    competitorReviewNotes: reviewNotes,
    notes,
  };
}

export function convertScrapeItemToSupplierCandidate(
  item: ExtensionScrapeItem
): Omit<SupplierCandidate, 'id' | 'businessId' | 'createdAt' | 'updatedAt'> {
  const { isHubCity } = extractIndonesianCity(item.shopCity);
  const resolvedShopName =
    item.shopName && !isGenericShopName(item.shopName)
      ? item.shopName
      : item.shopHandle
        ? `@${item.shopHandle}`
        : '';

  return {
    name: resolvedShopName,
    businessName: resolvedShopName,
    contactPerson: 'Admin Toko / Sales',
    whatsapp: '',
    city: item.shopCity || 'Indonesia',
    website: item.shopUrl || item.productUrl,
    category: item.category || 'Marketplace Grosir',
    sourcingSource: 'Marketplace Grosir',
    stage: 'LEAD',
    moqUnits: 6,
    wholesalePriceNote: `Harga jual di ${item.channel}: Rp ${item.price.toLocaleString('id-ID')}. Perlu konfirmasi harga grosir/tangan pertama.`,
    avgLeadTimeHours: 24,
    checklist: {
      ...DEFAULT_FIRST_HAND_CHECKLIST,
      locatedInProductionHub: isHubCity,
    },
    notes: `Referensi toko real dari scrape ${item.channel}${item.shopBadge ? ` (${item.shopBadge})` : ''}${item.shopRating ? ` · Rating toko ${item.shopRating}/5` : ''}. Produk acuan: ${item.title}. URL: ${item.productUrl}`,
  };
}

