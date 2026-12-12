import test from 'node:test';
import assert from 'node:assert/strict';
import { Order, PurchaseOrder } from '../types/domain';
import {
  buildDailyWorkflowStages,
  formatCampaignStatusLabel,
  formatChannelConnectionLabel,
  formatCustomerSegmentLabel,
  formatFollowUpStatusLabel,
  formatPaymentMethodLabel,
  formatPaymentStatusLabel,
  formatPoStatusLabel,
  formatPriorityLabel,
  formatShipmentStatusLabel,
  formatSupplierStatusLabel,
  formatTaskStatusLabel,
  getOrderNextGuidance,
  partitionFulfillmentQueue,
} from './processFlow';

function makeOrder(overrides: Partial<Order>): Order {
  return {
    id: overrides.id || 'ord-1',
    businessId: 'biz-1',
    orderNumber: overrides.orderNumber || 'ORD-001',
    orderDate: '2026-12-10T08:00:00.000Z',
    channelId: 'ch-1',
    channelType: 'Shopee',
    customerId: 'cust-1',
    customerName: 'Budi',
    shippingAddress: 'Jl. Merdeka No. 1, Bandung',
    items: [
      {
        id: 'item-1',
        productId: 'prod-1',
        productName: 'Lampu LED',
        variantId: 'var-1',
        variantName: 'Putih',
        sku: 'LED-1',
        quantity: 1,
        sellingPrice: 150000,
        purchaseCost: 90000,
        supplierId: 'sup-1',
      },
    ],
    subtotal: 150000,
    discount: 0,
    shippingFeeCharged: 15000,
    marketplaceFee: 7500,
    adCostAttributed: 10000,
    totalOrderValue: 165000,
    paymentStatus: 'UNPAID',
    paymentMethod: 'TRANSFER_BANK',
    fulfillmentStatus: 'NEW',
    shippingProvider: 'JNE',
    trackingNumber: '',
    notes: '',
    internalNotes: '',
    statusHistory: [],
    isDemoData: false,
    ...overrides,
  };
}

function makePo(orderIds: string[]): PurchaseOrder {
  return {
    id: 'po-1',
    businessId: 'biz-1',
    poNumber: 'PO-001',
    supplierId: 'sup-1',
    supplierName: 'Supplier Jaya',
    status: 'SENT_TO_SUPPLIER',
    items: orderIds.map((orderId, idx) => ({
      id: `poi-${idx}`,
      orderId,
      orderNumber: `ORD-${idx + 1}`,
      productId: 'prod-1',
      productName: 'Lampu LED',
      variantName: 'Putih',
      quantity: 1,
      expectedCost: 90000,
      actualCost: 90000,
      fulfilledQty: 0,
    })),
    totalExpectedCost: 90000,
    totalActualCost: 90000,
    supplierConfirmedAt: null,
    instructions: '',
    paymentDueDate: '2026-12-15T00:00:00.000Z',
    isPaid: false,
    createdAt: '2026-12-10T09:00:00.000Z',
  };
}

test('Indonesian formatters translate raw English enums cleanly', () => {
  assert.equal(formatPaymentStatusLabel('PAID'), 'Lunas');
  assert.equal(formatPaymentStatusLabel('UNPAID'), 'Belum Bayar');
  assert.equal(formatPaymentMethodLabel('COD'), 'COD (Bayar di Tempat)');
  assert.equal(formatPoStatusLabel('SENT_TO_SUPPLIER'), 'Terkirim ke Supplier');
  assert.equal(formatShipmentStatusLabel('IN_TRANSIT'), 'Dalam Perjalanan');
  assert.equal(formatPriorityLabel('HIGH'), 'Prioritas Tinggi');
  assert.equal(formatFollowUpStatusLabel('WAITING_CUSTOMER'), 'Menunggu Balasan');
  assert.equal(formatCustomerSegmentLabel('AT_RISK'), 'Perlu Perhatian');
  assert.equal(formatSupplierStatusLabel('ACTIVE'), 'Aktif');
  assert.equal(formatChannelConnectionLabel('DEMO_CONNECTED'), 'Terhubung (Simulasi)');
  assert.equal(formatCampaignStatusLabel('PAUSED'), 'Dijeda');
  assert.equal(formatTaskStatusLabel('IN_PROGRESS'), 'Sedang Dikerjakan');
});

test('partitionFulfillmentQueue blocks unverified NEW and VERIFICATION orders from PO creation', () => {
  const newOrder = makeOrder({ id: 'o-new', fulfillmentStatus: 'NEW', paymentMethod: 'TRANSFER_BANK', paymentStatus: 'UNPAID' });
  const verifyCodOrder = makeOrder({ id: 'o-cod', fulfillmentStatus: 'VERIFICATION', paymentMethod: 'COD', paymentStatus: 'UNPAID' });
  const verifiedOrder = makeOrder({ id: 'o-ok', fulfillmentStatus: 'VERIFIED', paymentStatus: 'PAID' });
  const waitingPoOrder = makeOrder({ id: 'o-wait-po', fulfillmentStatus: 'WAITING FOR SUPPLIER', paymentStatus: 'PAID' });
  const alreadyPoOrder = makeOrder({ id: 'o-has-po', fulfillmentStatus: 'WAITING FOR SUPPLIER', paymentStatus: 'PAID' });

  const result = partitionFulfillmentQueue(
    [newOrder, verifyCodOrder, verifiedOrder, waitingPoOrder, alreadyPoOrder],
    [makePo(['o-has-po'])]
  );

  assert.deepEqual(
    result.readyForPo.map((o) => o.id),
    ['o-ok', 'o-wait-po']
  );
  assert.deepEqual(
    result.blockedByValidation.map((b) => b.order.id),
    ['o-new', 'o-cod']
  );
  assert.match(result.blockedByValidation[1].reason, /COD/i);
});

test('buildDailyWorkflowStages places orders accurately across the 5 daily steps', () => {
  const orders = [
    makeOrder({ id: 'o-1', fulfillmentStatus: 'NEW', paymentStatus: 'UNPAID' }),
    makeOrder({ id: 'o-2', fulfillmentStatus: 'VERIFICATION', paymentMethod: 'COD' }),
    makeOrder({ id: 'o-3', fulfillmentStatus: 'VERIFIED', paymentStatus: 'PAID' }),
    makeOrder({ id: 'o-4', fulfillmentStatus: 'WAITING FOR SUPPLIER', paymentStatus: 'PAID' }),
    makeOrder({ id: 'o-5', fulfillmentStatus: 'SUPPLIER PROCESSING', paymentStatus: 'PAID' }),
    makeOrder({ id: 'o-6', fulfillmentStatus: 'SHIPPED', paymentStatus: 'PAID', trackingNumber: 'JNE123' }),
  ];

  const stages = buildDailyWorkflowStages(orders, [makePo(['o-4'])]);

  assert.equal(stages.length, 5);
  assert.deepEqual(stages[0].orderIds, ['o-1', 'o-2']);
  assert.deepEqual(stages[1].orderIds, ['o-1', 'o-2']);
  assert.deepEqual(stages[2].orderIds, ['o-3']);
  assert.deepEqual(stages[3].orderIds, ['o-4', 'o-5']);
  assert.deepEqual(stages[4].orderIds, ['o-6']);
});

test('getOrderNextGuidance directs users to the right page based on order stage and PO state', () => {
  const g1 = getOrderNextGuidance(makeOrder({ fulfillmentStatus: 'NEW' }), false);
  assert.equal(g1.targetPage, 'payment-validation');

  const g2 = getOrderNextGuidance(makeOrder({ fulfillmentStatus: 'VERIFIED', paymentStatus: 'PAID' }), false);
  assert.equal(g2.targetPage, 'fulfillment');

  const g3 = getOrderNextGuidance(makeOrder({ fulfillmentStatus: 'SHIPPED', paymentStatus: 'PAID' }), true);
  assert.equal(g3.targetPage, 'world');
});

test('partitionFulfillmentQueue keeps multi-supplier order in readyForPo until all suppliers have POs', () => {
  const multiSupplierOrder = makeOrder({
    id: 'o-multi',
    fulfillmentStatus: 'WAITING FOR SUPPLIER',
    paymentStatus: 'PAID',
    items: [
      {
        id: 'item-1',
        productId: 'prod-1',
        productName: 'Lampu LED',
        variantId: 'var-1',
        variantName: 'Putih',
        sku: 'LED-1',
        quantity: 1,
        sellingPrice: 150000,
        purchaseCost: 90000,
        supplierId: 'sup-1',
      },
      {
        id: 'item-2',
        productId: 'prod-2',
        productName: 'Charger GaN',
        variantId: 'var-2',
        variantName: '65W',
        sku: 'GAN-65',
        quantity: 1,
        sellingPrice: 200000,
        purchaseCost: 110000,
        supplierId: 'sup-2',
      },
    ],
  });

  const partialResult = partitionFulfillmentQueue([multiSupplierOrder], [makePo(['o-multi'])]);
  assert.deepEqual(
    partialResult.readyForPo.map((o) => o.id),
    ['o-multi']
  );

  const poSup2: PurchaseOrder = {
    ...makePo(['o-multi']),
    id: 'po-2',
    poNumber: 'PO-002',
    supplierId: 'sup-2',
  };
  const completeResult = partitionFulfillmentQueue([multiSupplierOrder], [makePo(['o-multi']), poSup2]);
  assert.deepEqual(completeResult.readyForPo, []);
});

