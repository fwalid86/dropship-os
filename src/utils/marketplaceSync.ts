import type {
  ChannelType,
  MarketplaceInboundOrderItem,
  MarketplaceProviderId,
  MarketplaceSettlementRecord,
  MarketplaceSkuMapping,
  Order,
  Product,
} from '../types/domain';

export interface MarketplaceProviderUiMeta {
  providerId: MarketplaceProviderId;
  label: string;
  shortLabel: string;
  channelType: 'Shopee' | 'TikTok Shop' | 'Tokopedia' | 'Lazada' | 'Blibli';
  badgeColor: string;
  protocolNote: string;
}

export const MARKETPLACE_PROVIDER_META: Record<
  MarketplaceProviderId,
  MarketplaceProviderUiMeta
> = {
  shopee: {
    providerId: 'shopee',
    label: 'Shopee Open Platform v2',
    shortLabel: 'Shopee',
    channelType: 'Shopee',
    badgeColor: 'text-orange-600 dark:text-orange-400',
    protocolNote: 'OAuth 2.0 Popup · HMAC-SHA256 v2',
  },
  tiktok_shop: {
    providerId: 'tiktok_shop',
    label: 'TikTok Shop Partner API v2',
    shortLabel: 'TikTok Shop',
    channelType: 'TikTok Shop',
    badgeColor: 'text-slate-900 dark:text-slate-100',
    protocolNote: 'OAuth 2.0 Popup · Partner API v2',
  },
  tokopedia_shop: {
    providerId: 'tokopedia_shop',
    label: 'Shop | Tokopedia (TikTok v2)',
    shortLabel: 'Shop | Tokopedia',
    channelType: 'Tokopedia',
    badgeColor: 'text-emerald-600 dark:text-emerald-400',
    protocolNote: 'OAuth 2.0 Popup · Migrasi Shop | Tokopedia',
  },
  tokopedia_legacy: {
    providerId: 'tokopedia_legacy',
    label: 'Tokopedia Open API (Legacy FS)',
    shortLabel: 'Tokopedia Legacy',
    channelType: 'Tokopedia',
    badgeColor: 'text-emerald-700 dark:text-emerald-300',
    protocolNote: 'Client Credentials + FS_ID (Akun Lama)',
  },
  lazada: {
    providerId: 'lazada',
    label: 'Lazada Open Platform (ID)',
    shortLabel: 'Lazada',
    channelType: 'Lazada',
    badgeColor: 'text-indigo-600 dark:text-indigo-400',
    protocolNote: 'OAuth 2.0 Popup · HMAC-SHA256 Uppercase',
  },
  blibli: {
    providerId: 'blibli',
    label: 'Blibli Seller API (MTA)',
    shortLabel: 'Blibli',
    channelType: 'Blibli',
    badgeColor: 'text-sky-600 dark:text-sky-400',
    protocolNote: 'Basic Auth API Client + Merchant Code',
  },
};

export const MARKETPLACE_PROVIDER_LIST: MarketplaceProviderId[] = [
  'shopee',
  'tiktok_shop',
  'tokopedia_shop',
  'tokopedia_legacy',
  'lazada',
  'blibli',
];

export function inferMarketplaceProviderFromOrder(
  order: Pick<Order, 'marketplaceProvider' | 'channelType'>
): MarketplaceProviderId | null {
  if (order.marketplaceProvider) return order.marketplaceProvider;
  const map: Partial<Record<ChannelType, MarketplaceProviderId>> = {
    Shopee: 'shopee',
    'TikTok Shop': 'tiktok_shop',
    Tokopedia: 'tokopedia_shop',
    Lazada: 'lazada',
    Blibli: 'blibli',
  };
  return map[order.channelType] || null;
}

export interface ResolvedMarketplaceOrderLine extends MarketplaceInboundOrderItem {
  isMatched: boolean;
  matchedProductId?: string;
  matchedVariantId?: string;
  matchedSupplierId?: string;
  matchedSku?: string;
  matchSource?: 'EXPLICIT_MAPPING' | 'MASTER_SKU' | 'VARIANT_SKU';
}

export interface MarketplaceSkuMatchEvaluation {
  allMatched: boolean;
  matchedCount: number;
  unmatchedCount: number;
  resolvedItems: ResolvedMarketplaceOrderLine[];
}

/**
 * Matches incoming marketplace order items against:
 * 1) Explicit saved MarketplaceSkuMapping for (provider, externalSku)
 * 2) Direct case-insensitive Product SKU or ProductVariant SKU in Dropship OS catalog.
 */
export function matchMarketplaceOrderItems(params: {
  provider: MarketplaceProviderId;
  items: MarketplaceInboundOrderItem[];
  products: Product[];
  skuMappings: MarketplaceSkuMapping[];
}): MarketplaceSkuMatchEvaluation {
  const { provider, items, products, skuMappings } = params;
  const resolvedItems: ResolvedMarketplaceOrderLine[] = items.map((item) => {
    const extSkuNorm = item.externalSku.trim().toLowerCase();

    // 1. Check saved explicit SKU mapping for this provider
    const explicit = skuMappings.find(
      (m) => m.provider === provider && m.externalSku.trim().toLowerCase() === extSkuNorm
    );
    if (explicit) {
      const prod = products.find((p) => p.id === explicit.localProductId);
      if (prod) {
        const variant =
          prod.variants.find((v) => v.id === explicit.localVariantId) || prod.variants[0];
        return {
          ...item,
          isMatched: true,
          matchedProductId: prod.id,
          matchedVariantId: variant?.id || prod.variants[0]?.id || '',
          matchedSupplierId: prod.supplierLinks[0]?.supplierId || 'sup-1',
          matchedSku: variant?.sku || prod.sku,
          matchSource: 'EXPLICIT_MAPPING',
        };
      }
    }

    // 2. Check exact Variant SKU match
    for (const prod of products) {
      const matchedVariant = prod.variants.find(
        (v) => v.sku.trim().toLowerCase() === extSkuNorm
      );
      if (matchedVariant) {
        return {
          ...item,
          isMatched: true,
          matchedProductId: prod.id,
          matchedVariantId: matchedVariant.id,
          matchedSupplierId: prod.supplierLinks[0]?.supplierId || 'sup-1',
          matchedSku: matchedVariant.sku,
          matchSource: 'VARIANT_SKU',
        };
      }
    }

    // 3. Check exact Master Product SKU match
    const masterProd = products.find((p) => p.sku.trim().toLowerCase() === extSkuNorm);
    if (masterProd) {
      return {
        ...item,
        isMatched: true,
        matchedProductId: masterProd.id,
        matchedVariantId: masterProd.variants[0]?.id || '',
        matchedSupplierId: masterProd.supplierLinks[0]?.supplierId || 'sup-1',
        matchedSku: masterProd.sku,
        matchSource: 'MASTER_SKU',
      };
    }

    return {
      ...item,
      isMatched: false,
    };
  });

  const matchedCount = resolvedItems.filter((i) => i.isMatched).length;
  const unmatchedCount = resolvedItems.length - matchedCount;

  return {
    allMatched: resolvedItems.length > 0 && unmatchedCount === 0,
    matchedCount,
    unmatchedCount,
    resolvedItems,
  };
}

/**
 * Computes effective selling price to push to a specific marketplace channel.
 */
export function calculateMarketplaceChannelPrice(
  baseSellingPrice: number,
  mapping?: Pick<MarketplaceSkuMapping, 'priceMarkupPercent' | 'fixedPriceOverride'> | null
): number {
  if (!mapping) return Math.max(1000, Math.round(baseSellingPrice));
  if (typeof mapping.fixedPriceOverride === 'number' && mapping.fixedPriceOverride > 0) {
    return Math.round(mapping.fixedPriceOverride);
  }
  const pct = Number(mapping.priceMarkupPercent) || 0;
  return Math.max(1000, Math.round(baseSellingPrice * (1 + pct / 100)));
}

export interface SettlementAggregateSummary {
  totalCount: number;
  settledCount: number;
  escrowHeldCount: number;
  unreconciledCount: number;
  totalGross: number;
  totalAdminFees: number;
  totalServiceFees: number;
  totalSubsidiesAndVouchers: number;
  totalNetPayout: number;
  effectiveFeePercent: number;
}

export function computeSettlementSummary(
  settlements: MarketplaceSettlementRecord[]
): SettlementAggregateSummary {
  let settledCount = 0;
  let escrowHeldCount = 0;
  let unreconciledCount = 0;
  let totalGross = 0;
  let totalAdminFees = 0;
  let totalServiceFees = 0;
  let totalSubsidiesAndVouchers = 0;
  let totalNetPayout = 0;

  for (const s of settlements) {
    if (s.status === 'SETTLED') settledCount++;
    else escrowHeldCount++;
    if (!s.reconciledToFinance) unreconciledCount++;
    totalGross += s.grossAmount;
    totalAdminFees += s.adminFee;
    totalServiceFees += s.serviceFee;
    totalSubsidiesAndVouchers += s.shippingSubsidy + s.voucherDiscount;
    totalNetPayout += s.netPayout;
  }

  const totalFees = totalAdminFees + totalServiceFees;
  const effectiveFeePercent = totalGross > 0 ? (totalFees / totalGross) * 100 : 0;

  return {
    totalCount: settlements.length,
    settledCount,
    escrowHeldCount,
    unreconciledCount,
    totalGross,
    totalAdminFees,
    totalServiceFees,
    totalSubsidiesAndVouchers,
    totalNetPayout,
    effectiveFeePercent,
  };
}
