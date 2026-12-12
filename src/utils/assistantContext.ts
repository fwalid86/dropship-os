import { Campaign, Order, Product } from '../types/domain';
import { calculateDashboardMetrics, calculateUnitEconomics } from './businessLogic';

export interface EnrichedAssistantContext {
  campaignRoasByChannel: Array<{
    channel: string;
    spent: number;
    attributedRevenue: number;
    roas: number;
    conversions: number;
  }>;
  codRtsByCity: Array<{
    city: string;
    totalCod: number;
    rtsOrFailed: number;
    rtsRatePercent: number;
  }>;
  codRtsByCourier: Array<{
    courier: string;
    totalCod: number;
    rtsOrFailed: number;
    rtsRatePercent: number;
  }>;
  lowStockVariants: Array<{
    productId: string;
    productName: string;
    sku: string;
    variantName: string;
    stock: number;
    minAlert: number;
  }>;
  thinOrNegativeMarginProducts: Array<{
    productId: string;
    productName: string;
    netProfitPerUnit: number;
    netMarginPercent: number;
  }>;
  adPausedRecommendations: string[];
}

function extractCityLabel(shippingAddress: string): string {
  const parts = shippingAddress.split(',').map((p) => p.trim()).filter(Boolean);
  return parts.length > 0 ? parts[parts.length - 1] : 'Lainnya';
}

export function buildEnrichedAssistantContext(params: {
  orders: Order[];
  products: Product[];
  campaigns: Campaign[];
}): EnrichedAssistantContext {
  // 1. Campaign ROAS by channel
  const channelAgg = new Map<
    string,
    { spent: number; attributedRevenue: number; conversions: number }
  >();
  for (const camp of params.campaigns) {
    const prev = channelAgg.get(camp.channelType) || {
      spent: 0,
      attributedRevenue: 0,
      conversions: 0,
    };
    prev.spent += camp.spent;
    prev.attributedRevenue += camp.attributedRevenue;
    prev.conversions += camp.conversions;
    channelAgg.set(camp.channelType, prev);
  }
  const campaignRoasByChannel = Array.from(channelAgg.entries())
    .map(([channel, stats]) => ({
      channel,
      spent: stats.spent,
      attributedRevenue: stats.attributedRevenue,
      roas: stats.spent > 0 ? Math.round((stats.attributedRevenue / stats.spent) * 100) / 100 : 0,
      conversions: stats.conversions,
    }))
    .sort((a, b) => b.roas - a.roas);

  // 2. COD RTS rate by city and courier
  const cityCodMap = new Map<string, { total: number; rts: number }>();
  const courierCodMap = new Map<string, { total: number; rts: number }>();
  const rtsStatuses = new Set(['FAILED DELIVERY', 'RETURNED', 'REFUNDED']);

  for (const ord of params.orders) {
    if (ord.paymentMethod !== 'COD') continue;
    const city = extractCityLabel(ord.shippingAddress);
    const courier = ord.shippingProvider || 'Lainnya';
    const isRts = rtsStatuses.has(ord.fulfillmentStatus);

    const cStat = cityCodMap.get(city) || { total: 0, rts: 0 };
    cStat.total += 1;
    if (isRts) cStat.rts += 1;
    cityCodMap.set(city, cStat);

    const kStat = courierCodMap.get(courier) || { total: 0, rts: 0 };
    kStat.total += 1;
    if (isRts) kStat.rts += 1;
    courierCodMap.set(courier, kStat);
  }

  const codRtsByCity = Array.from(cityCodMap.entries())
    .map(([city, s]) => ({
      city,
      totalCod: s.total,
      rtsOrFailed: s.rts,
      rtsRatePercent: s.total > 0 ? Math.round((s.rts / s.total) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.rtsRatePercent - a.rtsRatePercent || b.totalCod - a.totalCod);

  const codRtsByCourier = Array.from(courierCodMap.entries())
    .map(([courier, s]) => ({
      courier,
      totalCod: s.total,
      rtsOrFailed: s.rts,
      rtsRatePercent: s.total > 0 ? Math.round((s.rts / s.total) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.rtsRatePercent - a.rtsRatePercent || b.totalCod - a.totalCod);

  // 3. Low stock variants & thin margin products
  const lowStockVariants: EnrichedAssistantContext['lowStockVariants'] = [];
  const thinOrNegativeMarginProducts: EnrichedAssistantContext['thinOrNegativeMarginProducts'] = [];

  for (const prod of params.products) {
    for (const v of prod.variants) {
      if (v.supplierStock <= v.minStockAlert) {
        lowStockVariants.push({
          productId: prod.id,
          productName: prod.name,
          sku: v.sku || prod.sku,
          variantName: v.name,
          stock: v.supplierStock,
          minAlert: v.minStockAlert,
        });
      }
    }
    const primaryLink = prod.supplierLinks.find((l) => l.isPrimary) || prod.supplierLinks[0];
    const purchaseCost = primaryLink?.purchasePrice ?? prod.variants[0]?.supplierCost ?? 0;
    const econ = calculateUnitEconomics({
      sellingPrice: prod.sellingPrice,
      purchaseCost,
      marketplaceFeePercent: prod.estimatedMarketplaceFeePercent,
      shippingSubsidy: prod.estimatedShippingSubsidy,
      adCostPerUnit: prod.estimatedAdCostPerUnit,
    });
    if (econ.estimatedNetMarginPercent < 15) {
      thinOrNegativeMarginProducts.push({
        productId: prod.id,
        productName: prod.name,
        netProfitPerUnit: econ.estimatedNetProfitPerUnit,
        netMarginPercent: Math.round(econ.estimatedNetMarginPercent * 10) / 10,
      });
    }
  }

  const adPausedRecommendations = params.campaigns
    .filter((c) => c.status === 'ACTIVE' && c.spent > 0 && c.attributedRevenue / c.spent < 2)
    .map(
      (c) =>
        `Kampanye "${c.name}" (${c.channelType}) memiliki ROAS ${(c.attributedRevenue / c.spent).toFixed(2)}x — pertimbangkan jeda iklan atau naikkan harga jual produk.`
    );

  return {
    campaignRoasByChannel,
    codRtsByCity,
    codRtsByCourier,
    lowStockVariants,
    thinOrNegativeMarginProducts,
    adPausedRecommendations,
  };
}

export function buildAssistantDemoGroundedReply(params: {
  question: string;
  enriched: EnrichedAssistantContext;
  metrics: ReturnType<typeof calculateDashboardMetrics>;
  businessName: string;
  topProduct?: { id: string; name: string; sellingPrice: number };
}): {
  reply: string;
  highlights: string[];
  suggestedAction?: {
    type: string;
    title: string;
    description: string;
    requiresConfirmation: boolean;
    targetId?: string;
    payloadValue?: number;
  };
} {
  const q = params.question.toLowerCase();

  if (q.includes('roas') || q.includes('iklan') || q.includes('boncos') || q.includes('kampanye')) {
    const topCh = params.enriched.campaignRoasByChannel[0];
    const weakRec = params.enriched.adPausedRecommendations[0];
    return {
      reply: topCh
        ? `Berdasarkan data kampanye ${params.businessName}, kanal dengan ROAS tertinggi adalah ${topCh.channel} (${topCh.roas}x dari belanja Rp ${topCh.spent.toLocaleString('id-ID')}). ${weakRec || 'Semua kampanye aktif masih di atas ambang ROAS 2.0x.'}`
        : `Belum ada data kampanye iklan aktif pada bisnis ${params.businessName}.`,
      highlights: [
        ...params.enriched.campaignRoasByChannel
          .slice(0, 3)
          .map((c) => `${c.channel}: ROAS ${c.roas}x (${c.conversions} konversi)`),
      ],
    };
  }

  if (q.includes('cod') || q.includes('rts') || q.includes('retur') || q.includes('ekspedisi')) {
    const topRtsCity = params.enriched.codRtsByCity[0];
    const topRtsCourier = params.enriched.codRtsByCourier[0];
    return {
      reply:
        topRtsCity
          ? `Analisis COD ${params.businessName}: kota dengan pantauan retur/gagal kirim tertinggi adalah ${topRtsCity.city} (${topRtsCity.rtsRatePercent}% dari ${topRtsCity.totalCod} order COD). Ekspedisi paling sensitif: ${topRtsCourier?.courier || '-'} (${topRtsCourier?.rtsRatePercent || 0}%). Wajibkan DP ongkir atau konfirmasi WhatsApp dobel untuk kota berisiko.`
          : 'Belum ada transaksi COD yang tercatat pada bisnis aktif.',
      highlights: [
        ...params.enriched.codRtsByCity
          .slice(0, 2)
          .map((c) => `COD ${c.city}: ${c.rtsOrFailed}/${c.totalCod} RTS (${c.rtsRatePercent}%)`),
        ...params.enriched.codRtsByCourier
          .slice(0, 1)
          .map((k) => `Kurir ${k.courier}: RTS ${k.rtsRatePercent}%`),
      ],
    };
  }

  if (q.includes('stok') || q.includes('menipis') || q.includes('habis') || q.includes('varian')) {
    const low = params.enriched.lowStockVariants;
    return {
      reply:
        low.length > 0
          ? `Ditemukan ${low.length} varian produk dengan stok supplier menipis di bawah batas aman: ${low
              .slice(0, 3)
              .map((v) => `${v.productName} (${v.variantName}: sisa ${v.stock})`)
              .join(', ')}. Segera konfirmasi restock ke supplier atau siapkan supplier cadangan.`
          : `Seluruh varian produk di ${params.businessName} masih berada di atas batas minimum stok aman.`,
      highlights: low
        .slice(0, 3)
        .map((v) => `${v.sku}: sisa ${v.stock} pcs (batas alert ${v.minAlert})`),
    };
  }

  if (q.includes('harga') || q.includes('margin') || q.includes('naik')) {
    const thin = params.enriched.thinOrNegativeMarginProducts[0];
    const target = thin
      ? { id: thin.productId, name: thin.productName, sellingPrice: params.topProduct?.sellingPrice || 200000 }
      : params.topProduct;
    return {
      reply: thin
        ? `Produk "${thin.productName}" memiliki margin bersih tipis/tergerus (${thin.netMarginPercent}%, laba bersih Rp ${thin.netProfitPerUnit.toLocaleString('id-ID')}/unit). Disarankan menaikkan harga jual +Rp 15.000 agar tetap aman menutup biaya iklan & admin marketplace.`
        : `Gross profit ${params.businessName} saat ini Rp ${params.metrics.grossProfit.toLocaleString('id-ID')} dan net profit Rp ${params.metrics.netProfit.toLocaleString('id-ID')}. Menjaga margin di atas 18% membantu meredam kenaikan biaya admin marketplace.`,
      highlights: [
        `Gross Profit: Rp ${params.metrics.grossProfit.toLocaleString('id-ID')}`,
        `Net Profit Aktual: Rp ${params.metrics.netProfit.toLocaleString('id-ID')} (${params.metrics.profitMarginPercent.toFixed(1)}%)`,
        thin ? `Margin tipis: ${thin.productName} (${thin.netMarginPercent}%)` : 'Semua margin produk terjaga >15%',
      ],
      suggestedAction: target
        ? {
            type: 'ADJUST_PRICE',
            title: `Naikkan Harga Jual ${target.name} (+Rp 15.000)`,
            description: 'Menyesuaikan harga jual +Rp 15.000 untuk melindungi margin bersih dari kenaikan biaya modal & iklan.',
            requiresConfirmation: true,
            targetId: target.id,
            payloadValue: 15000,
          }
        : undefined,
    };
  }

  return {
    reply: `Ringkasan kondisi ${params.businessName}: omzet diakui Rp ${params.metrics.recognizedRevenue.toLocaleString('id-ID')}, laba kotor Rp ${params.metrics.grossProfit.toLocaleString('id-ID')}, dan estimasi laba bersih Rp ${params.metrics.netProfit.toLocaleString('id-ID')}. Terdapat ${params.metrics.pendingOrders} pesanan aktif serta ${params.enriched.lowStockVariants.length} varian stok menipis.`,
    highlights: [
      `Omzet Terkirim: Rp ${params.metrics.recognizedRevenue.toLocaleString('id-ID')}`,
      `Laba Bersih: Rp ${params.metrics.netProfit.toLocaleString('id-ID')} (${params.metrics.profitMarginPercent.toFixed(1)}%)`,
      `Varian Stok Menipis: ${params.enriched.lowStockVariants.length} SKU`,
    ],
  };
}
