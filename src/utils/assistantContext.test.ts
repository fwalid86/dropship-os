import test from 'node:test';
import assert from 'node:assert/strict';
import { Campaign, Order, Product } from '../types/domain';
import { calculateDashboardMetrics } from './businessLogic';
import {
  buildAssistantDemoGroundedReply,
  buildEnrichedAssistantContext,
} from './assistantContext';

test('buildEnrichedAssistantContext aggregates campaign ROAS, COD RTS rate, and low stock variants', () => {
  const campaigns: Campaign[] = [
    {
      id: 'c-1',
      businessId: 'b-1',
      name: 'TikTok Ads Batch 1',
      channelType: 'TikTok Ads',
      productId: 'p-1',
      budget: 1000000,
      spent: 500000,
      attributedRevenue: 800000,
      clicks: 300,
      conversions: 4,
      status: 'ACTIVE',
      startDate: '2026-12-01',
      endDate: '2026-12-30',
    },
  ];
  const orders = [
    {
      id: 'o-1',
      paymentMethod: 'COD',
      shippingAddress: 'Jl. Sudirman, Medan',
      shippingProvider: 'JNT',
      fulfillmentStatus: 'RETURNED',
      totalOrderValue: 200000,
      subtotal: 200000,
      discount: 0,
      marketplaceFee: 0,
      items: [],
    },
  ] as unknown as Order[];
  const products = [
    {
      id: 'p-1',
      name: 'Blender Portable',
      sku: 'BLD-1',
      sellingPrice: 120000,
      estimatedMarketplaceFeePercent: 8,
      estimatedShippingSubsidy: 5000,
      estimatedAdCostPerUnit: 25000,
      variants: [
        { id: 'v-1', sku: 'BLD-PNK', name: 'Pink', supplierStock: 2, minStockAlert: 5, sellingPrice: 120000, supplierCost: 85000, attributes: '' },
      ],
      supplierLinks: [{ supplierId: 's-1', purchasePrice: 85000, isPrimary: true }],
    },
  ] as unknown as Product[];

  const enriched = buildEnrichedAssistantContext({ orders, products, campaigns });
  assert.equal(enriched.campaignRoasByChannel[0].roas, 1.6);
  assert.equal(enriched.codRtsByCity[0].city, 'Medan');
  assert.equal(enriched.codRtsByCity[0].rtsRatePercent, 100);
  assert.equal(enriched.lowStockVariants.length, 1);
  assert.equal(enriched.adPausedRecommendations.length, 1);

  const metrics = calculateDashboardMetrics(orders, [], []);
  const reply = buildAssistantDemoGroundedReply({
    question: 'Bagaimana tingkat RTS COD dan ROAS iklan saya?',
    enriched,
    metrics,
    businessName: 'Toko Uji',
  });
  assert.match(reply.reply, /ROAS/i);
});
