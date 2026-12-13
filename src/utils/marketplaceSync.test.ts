import assert from 'node:assert/strict';
import test from 'node:test';
import type { MarketplaceSettlementRecord, MarketplaceSkuMapping, Product } from '../types/domain';
import {
  calculateMarketplaceChannelPrice,
  computeSettlementSummary,
  inferMarketplaceProviderFromOrder,
  matchMarketplaceOrderItems,
} from './marketplaceSync';

const sampleProducts: Product[] = [
  {
    id: 'prod-1',
    businessId: 'biz-1',
    sku: 'NL-LMP-01',
    name: 'Lampu Meja Minimalis Nordic',
    description: 'Lampu meja LED estetik',
    category: 'Dekorasi',
    imageCode: 'NL-LMP-01',
    variants: [
      {
        id: 'var-1',
        sku: 'NL-LMP-01-WHT',
        name: 'Putih Warm',
        attributes: 'Warna: Putih',
        sellingPrice: 185000,
        supplierCost: 95000,
        supplierStock: 42,
        minStockAlert: 10,
      },
    ],
    supplierLinks: [
      {
        supplierId: 'sup-1',
        supplierSku: 'SUP-LMP-01',
        purchasePrice: 95000,
        stockAvailable: 42,
        leadTimeHours: 16,
        isPrimary: true,
        lastUpdated: '2026-12-01T00:00:00Z',
      },
    ],
    sellingPrice: 185000,
    weightGrams: 500,
    dimensionsCm: '20x15x15',
    estimatedMarketplaceFeePercent: 6,
    estimatedShippingSubsidy: 5000,
    estimatedAdCostPerUnit: 10000,
    status: 'ACTIVE',
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
  },
];

const sampleMappings: MarketplaceSkuMapping[] = [
  {
    id: 'map-1',
    businessId: 'biz-1',
    provider: 'shopee',
    externalSku: 'SHP-FLASH-LMP01',
    localProductId: 'prod-1',
    localVariantId: 'var-1',
    localSku: 'NL-LMP-01-WHT',
    priceMarkupPercent: 5,
    updatedAt: '2026-12-10T00:00:00Z',
  },
];

test('matchMarketplaceOrderItems resolves explicit mapping, variant SKU, master SKU, and flags unmatched SKUs', () => {
  // 1. Explicit mapping
  const explicitEval = matchMarketplaceOrderItems({
    provider: 'shopee',
    items: [
      {
        externalSku: 'shp-flash-lmp01',
        productName: 'Promo Lampu',
        variantName: 'Putih',
        quantity: 2,
        unitPrice: 194000,
      },
    ],
    products: sampleProducts,
    skuMappings: sampleMappings,
  });
  assert.equal(explicitEval.allMatched, true);
  assert.equal(explicitEval.resolvedItems[0].matchSource, 'EXPLICIT_MAPPING');
  assert.equal(explicitEval.resolvedItems[0].matchedProductId, 'prod-1');

  // 2. Direct variant & master SKU match
  const directEval = matchMarketplaceOrderItems({
    provider: 'lazada',
    items: [
      {
        externalSku: 'NL-LMP-01-WHT',
        productName: 'Lampu',
        variantName: 'Putih',
        quantity: 1,
        unitPrice: 185000,
      },
      {
        externalSku: 'NL-LMP-01',
        productName: 'Lampu Master',
        variantName: 'Default',
        quantity: 1,
        unitPrice: 185000,
      },
    ],
    products: sampleProducts,
    skuMappings: sampleMappings,
  });
  assert.equal(directEval.allMatched, true);
  assert.equal(directEval.resolvedItems[0].matchSource, 'VARIANT_SKU');
  assert.equal(directEval.resolvedItems[1].matchSource, 'MASTER_SKU');

  // 3. Unmatched SKU routes to review queue
  const mixedEval = matchMarketplaceOrderItems({
    provider: 'blibli',
    items: [
      {
        externalSku: 'NL-LMP-01',
        productName: 'Lampu',
        variantName: 'Default',
        quantity: 1,
        unitPrice: 185000,
      },
      {
        externalSku: 'BLI-UNKNOWN-999',
        productName: 'Bundling Spesial',
        variantName: 'Paket',
        quantity: 1,
        unitPrice: 250000,
      },
    ],
    products: sampleProducts,
    skuMappings: sampleMappings,
  });
  assert.equal(mixedEval.allMatched, false);
  assert.equal(mixedEval.matchedCount, 1);
  assert.equal(mixedEval.unmatchedCount, 1);
});

test('calculateMarketplaceChannelPrice applies fixed override or percentage markup accurately', () => {
  assert.equal(calculateMarketplaceChannelPrice(100000, null), 100000);
  assert.equal(
    calculateMarketplaceChannelPrice(100000, { priceMarkupPercent: 6.5 }),
    106500
  );
  assert.equal(
    calculateMarketplaceChannelPrice(100000, {
      priceMarkupPercent: 6.5,
      fixedPriceOverride: 112000,
    }),
    112000
  );
});

test('computeSettlementSummary aggregates gross, fees, subsidies, and unreconciled counts', () => {
  const records: MarketplaceSettlementRecord[] = [
    {
      id: 'stl-1',
      businessId: 'biz-1',
      provider: 'shopee',
      channelType: 'Shopee',
      externalOrderId: 'SHP-1',
      settledAt: '2026-12-10T00:00:00Z',
      grossAmount: 200000,
      adminFee: 10000,
      serviceFee: 4000,
      shippingSubsidy: 6000,
      voucherDiscount: 0,
      netPayout: 180000,
      currency: 'IDR',
      note: 'Pencairan Shopee',
      status: 'SETTLED',
      reconciledToFinance: false,
    },
    {
      id: 'stl-2',
      businessId: 'biz-1',
      provider: 'tiktok_shop',
      channelType: 'TikTok Shop',
      externalOrderId: 'TTS-2',
      settledAt: '2026-12-11T00:00:00Z',
      grossAmount: 300000,
      adminFee: 12000,
      serviceFee: 4000,
      shippingSubsidy: 5000,
      voucherDiscount: 5000,
      netPayout: 274000,
      currency: 'IDR',
      note: 'Escrow TikTok Shop',
      status: 'ESCROW_HELD',
      reconciledToFinance: true,
    },
  ];

  const sum = computeSettlementSummary(records);
  assert.equal(sum.totalCount, 2);
  assert.equal(sum.settledCount, 1);
  assert.equal(sum.escrowHeldCount, 1);
  assert.equal(sum.unreconciledCount, 1);
  assert.equal(sum.totalGross, 500000);
  assert.equal(sum.totalAdminFees, 22000);
  assert.equal(sum.totalServiceFees, 8000);
  assert.equal(sum.totalSubsidiesAndVouchers, 16000);
  assert.equal(sum.totalNetPayout, 454000);
  assert.equal(sum.effectiveFeePercent, 6);
});

test('inferMarketplaceProviderFromOrder maps channel types and prefers explicit provider', () => {
  assert.equal(
    inferMarketplaceProviderFromOrder({ channelType: 'Tokopedia', marketplaceProvider: 'tokopedia_legacy' }),
    'tokopedia_legacy'
  );
  assert.equal(inferMarketplaceProviderFromOrder({ channelType: 'Blibli' }), 'blibli');
  assert.equal(inferMarketplaceProviderFromOrder({ channelType: 'WhatsApp' }), null);
});
