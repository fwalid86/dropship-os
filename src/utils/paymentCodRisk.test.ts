import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateCodPortfolioMetrics,
  evaluateOrderPaymentCodRisk,
  evaluatePaymentAndCodRisk,
  inferOrderPaymentMethod,
} from './paymentCodRisk';
import type { Customer, Order } from '../types/domain';

function makeBaseOrder(overrides: Partial<Order> = {}): Order {
  return {
    id: 'ord-1',
    businessId: 'biz-1',
    orderNumber: 'ORD-2612-1001',
    orderDate: '2026-12-12T08:00:00.000Z',
    channelId: 'ch-wa',
    channelType: 'WhatsApp',
    customerId: 'cust-1',
    customerName: 'Budi Santoso',
    shippingAddress: 'Jl. Melati No. 12, RT 02 RW 04, Kec. Kebayoran Baru, Jakarta Selatan',
    items: [
      {
        id: 'oi-1',
        productId: 'prod-1',
        productName: 'Lampu Meja Minimalis',
        variantId: 'var-1',
        variantName: 'Putih',
        sku: 'LM-01',
        quantity: 1,
        sellingPrice: 189_000,
        purchaseCost: 100_000,
        supplierId: 'sup-1',
      },
    ],
    subtotal: 189_000,
    discount: 0,
    shippingFeeCharged: 18_000,
    marketplaceFee: 0,
    adCostAttributed: 15_000,
    totalOrderValue: 207_000,
    paymentStatus: 'UNPAID',
    paymentMethod: 'COD',
    fulfillmentStatus: 'VERIFICATION',
    shippingProvider: 'J&T Express',
    trackingNumber: '',
    notes: '',
    internalNotes: '',
    statusHistory: [],
    isDemoData: false,
    ...overrides,
  };
}

test('inferOrderPaymentMethod respects explicit paymentMethod and falls back cleanly', () => {
  assert.equal(
    inferOrderPaymentMethod({ paymentMethod: 'TRANSFER_BANK', channelType: 'Shopee', paymentStatus: 'PAID' }),
    'TRANSFER_BANK'
  );
  assert.equal(
    inferOrderPaymentMethod({ channelType: 'WhatsApp', paymentStatus: 'UNPAID' }),
    'COD'
  );
  assert.equal(
    inferOrderPaymentMethod({ channelType: 'WhatsApp', paymentStatus: 'PENDING' }),
    'TRANSFER_BANK'
  );
  assert.equal(
    inferOrderPaymentMethod({ channelType: 'Shopee', paymentStatus: 'PAID' }),
    'MARKETPLACE_ESCROW'
  );
});

test('evaluatePaymentAndCodRisk routes prepaid orders cleanly without COD risk', () => {
  const autoPaid = evaluatePaymentAndCodRisk({
    paymentMethod: 'MARKETPLACE_ESCROW',
    paymentStatus: 'PAID',
    totalOrderValue: 650_000,
    shippingFeeCharged: 20_000,
    adCostAttributed: 15_000,
    channelType: 'Shopee',
    customerSegment: 'AT_RISK',
    unresolvedComplaintsCount: 2,
    pastReturnedOrdersCount: 1,
    shippingAddress: 'Jl. A',
    shippingProvider: 'JNE',
    isDuplicate24h: true,
  });

  assert.equal(autoPaid.paymentPath, 'PREPAID_AUTO');
  assert.equal(autoPaid.riskScore, 0);
  assert.equal(autoPaid.flowNodeId, 'release_po');
  assert.equal(autoPaid.estimatedTotalRtsExposure, 0);

  const manualPending = evaluatePaymentAndCodRisk({
    paymentMethod: 'TRANSFER_BANK',
    paymentStatus: 'PENDING',
    totalOrderValue: 350_000,
    shippingFeeCharged: 15_000,
    adCostAttributed: 10_000,
    channelType: 'WhatsApp',
    customerSegment: 'REPEAT',
    unresolvedComplaintsCount: 0,
    pastReturnedOrdersCount: 0,
    shippingAddress: 'Jl. Sudirman No. 45, Jakarta Pusat',
    shippingProvider: 'SiCepat BEST',
    isDuplicate24h: false,
  });

  assert.equal(manualPending.paymentPath, 'MANUAL_TRANSFER');
  assert.equal(manualPending.recommendedAction, 'MANUAL_MUTATION_CHECK');
  assert.equal(manualPending.flowNodeId, 'manual_mutation');
});

test('evaluatePaymentAndCodRisk classifies LOW, MEDIUM, and HIGH COD risk properly', () => {
  const lowCod = evaluatePaymentAndCodRisk({
    paymentMethod: 'COD',
    paymentStatus: 'UNPAID',
    totalOrderValue: 165_000,
    shippingFeeCharged: 15_000,
    adCostAttributed: 12_000,
    channelType: 'Shopee',
    customerSegment: 'VIP',
    unresolvedComplaintsCount: 0,
    pastReturnedOrdersCount: 0,
    shippingAddress: 'Jl. Dago Pakar Barat No. 18, RT 03 RW 05, Kec. Cimenyan, Bandung',
    shippingProvider: 'JNE Reguler',
    isDuplicate24h: false,
  });
  assert.equal(lowCod.riskLevel, 'LOW');
  assert.ok(lowCod.riskScore < 30);
  assert.equal(lowCod.flowNodeId, 'cod_low');

  const mediumCod = evaluatePaymentAndCodRisk({
    paymentMethod: 'COD',
    paymentStatus: 'UNPAID',
    totalOrderValue: 340_000,
    shippingFeeCharged: 18_000,
    adCostAttributed: 15_000,
    channelType: 'WhatsApp',
    customerSegment: 'NEW',
    unresolvedComplaintsCount: 0,
    pastReturnedOrdersCount: 0,
    shippingAddress: 'Perum Graha Asri Blok B12, Bekasi Selatan',
    shippingProvider: 'J&T Express',
    isDuplicate24h: false,
  });
  assert.equal(mediumCod.riskLevel, 'MEDIUM');
  assert.ok(mediumCod.riskScore >= 30 && mediumCod.riskScore < 60);
  assert.equal(mediumCod.recommendedAction, 'WA_DOUBLE_CONFIRM');
  assert.equal(mediumCod.flowNodeId, 'cod_medium');

  const highCod = evaluatePaymentAndCodRisk({
    paymentMethod: 'COD',
    paymentStatus: 'UNPAID',
    totalOrderValue: 680_000,
    shippingFeeCharged: 25_000,
    adCostAttributed: 24_000,
    channelType: 'WhatsApp',
    customerSegment: 'AT_RISK',
    unresolvedComplaintsCount: 1,
    pastReturnedOrdersCount: 1,
    shippingAddress: 'Depan pasar',
    shippingProvider: 'J&T Express',
    isDuplicate24h: true,
  });
  assert.equal(highCod.riskLevel, 'HIGH');
  assert.ok(highCod.riskScore >= 60);
  assert.equal(highCod.recommendedAction, 'REQUIRE_DP_OR_PREPAID');
  assert.equal(highCod.flowNodeId, 'require_dp');
  assert.equal(highCod.estimatedRtsShippingLoss, 50_000);
  assert.equal(highCod.estimatedTotalRtsExposure, 74_000);
  assert.ok(highCod.recommendedDpAmount >= 50_000);
});

test('evaluateOrderPaymentCodRisk detects duplicate order and past returns, and updates portfolio metrics', () => {
  const customer: Customer = {
    id: 'cust-risk',
    businessId: 'biz-1',
    name: 'Raka Pratama',
    phone: '081200009999',
    whatsapp: '6281200009999',
    email: 'raka@mail.id',
    city: 'Depok',
    segment: 'AT_RISK',
    tags: [],
    addresses: [],
    notes: [
      {
        id: 'n1',
        author: 'CS',
        content: 'Pernah menolak paket COD',
        type: 'COMPLAINT',
        createdAt: '2026-12-10T00:00:00.000Z',
        resolved: false,
      },
    ],
    followUpDate: null,
    createdAt: '2026-11-01T00:00:00.000Z',
  };

  const activeHighCod = makeBaseOrder({
    id: 'ord-a',
    customerId: 'cust-risk',
    customerName: 'Raka Pratama',
    totalOrderValue: 540_000,
    shippingAddress: 'Jl. Raya Margonda',
  });
  const dupOrder = makeBaseOrder({
    id: 'ord-b',
    orderNumber: 'ORD-2612-1002',
    customerId: 'cust-risk',
    customerName: 'Raka Pratama',
    orderDate: '2026-12-12T06:00:00.000Z',
  });
  const pastReturned = makeBaseOrder({
    id: 'ord-c',
    orderNumber: 'ORD-2611-0900',
    customerId: 'cust-risk',
    customerName: 'Raka Pratama',
    orderDate: '2026-11-20T06:00:00.000Z',
    fulfillmentStatus: 'RETURNED',
  });
  const manualTransfer = makeBaseOrder({
    id: 'ord-d',
    paymentMethod: 'TRANSFER_BANK',
    paymentStatus: 'PENDING',
    customerId: 'cust-ok',
    shippingAddress: 'Jl. Kemang Raya No. 20, Jakarta Selatan',
  });

  const allOrders = [activeHighCod, dupOrder, pastReturned, manualTransfer];
  const evalMap = new Map(
    allOrders.map((o) => [
      o.id,
      evaluateOrderPaymentCodRisk({
        order: o,
        allBusinessOrders: allOrders,
        customer: o.customerId === 'cust-risk' ? customer : undefined,
      }),
    ])
  );

  const highEval = evalMap.get('ord-a')!;
  assert.equal(highEval.riskLevel, 'HIGH');
  assert.equal(
    highEval.riskFactors.find((f) => f.id === 'duplicate_order')?.triggered,
    true
  );

  const metrics = calculateCodPortfolioMetrics(allOrders, evalMap);
  assert.equal(metrics.activeCodCount, 2);
  assert.equal(metrics.highRiskCodCount, 1);
  assert.equal(metrics.mediumRiskCodCount, 1);
  assert.equal(metrics.manualTransferPendingCount, 1);
  assert.equal(metrics.pendingValidationCount, 3);
  assert.equal(metrics.codRtsRatePercent, 100);
});
