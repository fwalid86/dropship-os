import test from 'node:test';
import assert from 'node:assert/strict';
import { Customer, Order, Product, Supplier } from '../types/domain';
import {
  DEFAULT_PAYMENT_AUTOMATION_CONFIG,
  evaluateSingleOrderAutomation,
  getDeterministicUniqueCode,
  getOrdersForVerificationProcess,
  mapFlowNodeToProcessKey,
  planBatchPaymentAutomation,
} from './paymentValidationAutomation';
import { evaluateOrderPaymentCodRisk } from './paymentCodRisk';

function makeCustomer(overrides: Partial<Customer> = {}): Customer {
  return {
    id: 'cust-1',
    businessId: 'biz-1',
    name: 'Budi Santoso',
    phone: '081234567890',
    whatsapp: '081234567890',
    email: 'budi@example.com',
    city: 'Jakarta Selatan',
    segment: 'REPEAT',
    tags: [],
    addresses: [],
    notes: [],
    followUpDate: null,
    createdAt: '2026-12-01T08:00:00.000Z',
    ...overrides,
  };
}

function makeOrder(overrides: Partial<Order> = {}): Order {
  return {
    id: 'ord-1',
    businessId: 'biz-1',
    orderNumber: 'ORD-2612-2001',
    orderDate: '2026-12-12T04:00:00.000Z',
    channelId: 'ch-1',
    channelType: 'Shopee',
    customerId: 'cust-1',
    customerName: 'Budi Santoso',
    shippingAddress: 'Jl. Kemang Timur No. 12 RT 03 RW 05 Jakarta Selatan 12730',
    items: [
      {
        id: 'oi-1',
        productId: 'prod-1',
        productName: 'Lampu Meja Minimalis',
        variantId: 'var-1',
        variantName: 'Warm White',
        sku: 'LM-01',
        quantity: 1,
        sellingPrice: 185_000,
        purchaseCost: 90_000,
        supplierId: 'sup-1',
      },
    ],
    subtotal: 185_000,
    discount: 0,
    shippingFeeCharged: 15_000,
    marketplaceFee: 8_000,
    adCostAttributed: 10_000,
    totalOrderValue: 200_000,
    paymentStatus: 'PAID',
    paymentMethod: 'MARKETPLACE_ESCROW',
    fulfillmentStatus: 'NEW',
    shippingProvider: 'J&T Express',
    trackingNumber: '',
    notes: '',
    internalNotes: '',
    statusHistory: [],
    isDemoData: false,
    ...overrides,
  };
}

const suppliers: Supplier[] = [
  {
    id: 'sup-1',
    businessId: 'biz-1',
    code: 'SUP-01',
    name: 'PT Gudang Utama',
    businessName: 'PT Gudang Utama',
    contactPerson: 'Hendra',
    phone: '08111',
    whatsapp: '08111',
    email: 'sup@example.com',
    address: 'Jakarta',
    city: 'Jakarta',
    categories: ['Home'],
    notes: '',
    status: 'ACTIVE',
    rating: 4.8,
    paymentTerms: 'Transfer',
    shippingTerms: 'Sameday',
    avgProcessingHours: 12,
    lateShipmentsCount: 0,
    complaintsCount: 0,
    createdAt: '2026-01-01T00:00:00.000Z',
  },
];

const products: Product[] = [
  {
    id: 'prod-1',
    businessId: 'biz-1',
    sku: 'LM-01',
    name: 'Lampu Meja Minimalis',
    description: '',
    category: 'Lampu',
    imageCode: 'LM-01',
    variants: [
      {
        id: 'var-1',
        sku: 'LM-01-V1',
        name: 'Warm White',
        attributes: '',
        sellingPrice: 185_000,
        supplierCost: 90_000,
        supplierStock: 40,
        minStockAlert: 5,
      },
    ],
    supplierLinks: [
      {
        supplierId: 'sup-1',
        supplierSku: 'LM-S1',
        purchasePrice: 90_000,
        stockAvailable: 40,
        leadTimeHours: 12,
        isPrimary: true,
        lastUpdated: '2026-12-01T00:00:00.000Z',
      },
    ],
    sellingPrice: 185_000,
    weightGrams: 500,
    dimensionsCm: '20x15x15',
    estimatedMarketplaceFeePercent: 5,
    estimatedShippingSubsidy: 0,
    estimatedAdCostPerUnit: 10_000,
    status: 'ACTIVE',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  },
];

test('auto-releases paid prepaid gateway order from VERIFICATION to VERIFIED', () => {
  const customer = makeCustomer();
  const order = makeOrder({
    paymentMethod: 'QRIS_EWALLET',
    paymentStatus: 'PAID',
    fulfillmentStatus: 'VERIFICATION',
  });

  const decision = evaluateSingleOrderAutomation({
    order,
    allBusinessOrders: [order],
    customer,
    suppliers,
    products,
    config: DEFAULT_PAYMENT_AUTOMATION_CONFIG,
  });

  assert.ok(decision);
  assert.equal(decision.actionKind, 'AUTO_PREPAID_RELEASE');
  assert.equal(decision.intermediateStatus, undefined);
  assert.equal(decision.nextStatus, 'VERIFIED');
  assert.equal(decision.markChecks.includes('payment'), true);
});

test('auto-approves low-risk COD order and sets codVerified flag', () => {
  const customer = makeCustomer({ segment: 'VIP' });
  const order = makeOrder({
    id: 'ord-cod-low',
    paymentMethod: 'COD',
    paymentStatus: 'UNPAID',
    fulfillmentStatus: 'NEW',
    totalOrderValue: 200_000,
  });

  const decision = evaluateSingleOrderAutomation({
    order,
    allBusinessOrders: [order],
    customer,
    suppliers,
    products,
    config: DEFAULT_PAYMENT_AUTOMATION_CONFIG,
  });

  assert.ok(decision);
  assert.equal(decision.actionKind, 'AUTO_COD_LOW_APPROVE');
  assert.equal(decision.setCodVerified, true);
  assert.equal(decision.nextStatus, 'VERIFIED');
});

test('holds high-risk COD order at VERIFICATION without auto-approving', () => {
  const customer = makeCustomer({ segment: 'AT_RISK' });
  const order = makeOrder({
    id: 'ord-cod-high',
    paymentMethod: 'COD',
    paymentStatus: 'UNPAID',
    fulfillmentStatus: 'NEW',
    channelType: 'WhatsApp',
    shippingAddress: 'Dekat pasar',
    totalOrderValue: 620_000,
  });

  const decision = evaluateSingleOrderAutomation({
    order,
    allBusinessOrders: [order],
    customer,
    suppliers,
    products,
    config: DEFAULT_PAYMENT_AUTOMATION_CONFIG,
  });

  assert.ok(decision);
  assert.equal(decision.actionKind, 'AUTO_COD_HIGH_HOLD');
  assert.equal(decision.nextStatus, 'VERIFICATION');
  assert.equal(decision.setCodVerified, false);
});

test('cancels expired transfer order > 24h only when autoCancelExpiredHold24h is enabled', () => {
  const customer = makeCustomer();
  const oldTransfer = makeOrder({
    id: 'ord-trf-old',
    paymentMethod: 'TRANSFER_BANK',
    paymentStatus: 'PENDING',
    fulfillmentStatus: 'NEW',
    orderDate: '2026-12-10T01:00:00.000Z',
  });

  const offDecision = evaluateSingleOrderAutomation({
    order: oldTransfer,
    allBusinessOrders: [oldTransfer],
    customer,
    suppliers,
    products,
    config: { ...DEFAULT_PAYMENT_AUTOMATION_CONFIG, autoCancelExpiredHold24h: false },
    nowIso: '2026-12-12T05:00:00.000Z',
  });
  assert.equal(offDecision, null);

  const onDecision = evaluateSingleOrderAutomation({
    order: oldTransfer,
    allBusinessOrders: [oldTransfer],
    customer,
    suppliers,
    products,
    config: { ...DEFAULT_PAYMENT_AUTOMATION_CONFIG, autoCancelExpiredHold24h: true },
    nowIso: '2026-12-12T05:00:00.000Z',
  });
  assert.ok(onDecision);
  assert.equal(onDecision.actionKind, 'AUTO_HOLD_EXPIRED_CANCEL');
  assert.equal(onDecision.nextStatus, 'CANCELLED');
});

test('process grouping, deterministic unique codes, and batch planning behave consistently', () => {
  const customerGood = makeCustomer({ id: 'c1', segment: 'VIP' });
  const customerRisky = makeCustomer({ id: 'c2', segment: 'AT_RISK' });
  const ordTransfer = makeOrder({
    id: 'o-trf',
    orderNumber: 'ORD-2612-1044',
    customerId: 'c1',
    paymentMethod: 'TRANSFER_BANK',
    paymentStatus: 'PENDING',
  });
  const ordHigh = makeOrder({
    id: 'o-high',
    orderNumber: 'ORD-2612-1045',
    customerId: 'c2',
    paymentMethod: 'COD',
    paymentStatus: 'UNPAID',
    channelType: 'WhatsApp',
    shippingAddress: 'Depan pasar',
    totalOrderValue: 560_000,
  });

  const ordShippedCod = makeOrder({
    id: 'o-ship-cod',
    orderNumber: 'ORD-2612-1031',
    customerId: 'c1',
    paymentMethod: 'COD',
    paymentStatus: 'UNPAID',
    fulfillmentStatus: 'SHIPPED',
    totalOrderValue: 200_000,
  });
  const ordShippedPrepaid = makeOrder({
    id: 'o-ship-pre',
    orderNumber: 'ORD-2612-1033',
    customerId: 'c1',
    paymentMethod: 'MARKETPLACE_ESCROW',
    paymentStatus: 'PAID',
    fulfillmentStatus: 'SHIPPED',
  });

  const orders = [ordTransfer, ordHigh, ordShippedCod, ordShippedPrepaid];
  const custMap = new Map([
    ['c1', customerGood],
    ['c2', customerRisky],
  ]);
  const evalMap = new Map(
    orders.map((o) => [
      o.id,
      evaluateOrderPaymentCodRisk({
        order: o,
        allBusinessOrders: orders,
        customer: custMap.get(o.customerId),
      }),
    ])
  );

  const manualGroup = getOrdersForVerificationProcess({
    processKey: 'manual_mutation',
    orders,
    evaluations: evalMap,
  });
  assert.equal(manualGroup.length, 1);
  assert.equal(manualGroup[0].id, 'o-trf');

  const highGroup = getOrdersForVerificationProcess({
    processKey: 'cod_high',
    orders,
    evaluations: evalMap,
  });
  assert.equal(highGroup.length, 1);
  assert.equal(highGroup[0].id, 'o-high');

  assert.equal(
    getOrdersForVerificationProcess({
      processKey: 'auto_gateway',
      orders,
      evaluations: evalMap,
    }).length,
    0
  );
  assert.equal(
    getOrdersForVerificationProcess({
      processKey: 'cod_low',
      orders,
      evaluations: evalMap,
    }).length,
    0
  );
  const monGroup = getOrdersForVerificationProcess({
    processKey: 'cod_monitoring',
    orders,
    evaluations: evalMap,
  });
  assert.equal(monGroup.length, 1);
  assert.equal(monGroup[0].id, 'o-ship-cod');

  const batch = planBatchPaymentAutomation({
    orders,
    customers: [customerGood, customerRisky],
    suppliers,
    products,
    config: DEFAULT_PAYMENT_AUTOMATION_CONFIG,
  });
  assert.equal(batch.length, 1);
  assert.equal(batch[0].orderId, 'o-high');

  const code1 = getDeterministicUniqueCode('ORD-2612-1044');
  const code2 = getDeterministicUniqueCode('ORD-2612-1044');
  assert.equal(code1, code2);
  assert.ok(code1 >= 101 && code1 <= 999);
  assert.equal(mapFlowNodeToProcessKey('manual_mutation'), 'manual_mutation');
});
