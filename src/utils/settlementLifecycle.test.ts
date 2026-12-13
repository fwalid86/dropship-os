import test from 'node:test';
import assert from 'node:assert/strict';
import { Order, PurchaseOrder } from '../types/domain';
import {
  computePurchaseOrderSlaDueAt,
  computeStockConfirmationExpiryIso,
  isPurchaseOrderSlaOverdue,
  isSupplierStockConfirmationExpired,
  resolveOrderSettlementTransition,
} from './settlementLifecycle';

function makeBaseOrder(overrides: Partial<Order> = {}): Order {
  return {
    id: 'ord-1',
    businessId: 'biz-1',
    orderNumber: 'ORD-2612-0001',
    orderDate: '2026-12-12T08:00:00.000Z',
    channelId: 'ch-1',
    channelType: 'Shopee',
    customerId: 'cust-1',
    customerName: 'Budi',
    shippingAddress: 'Jl. Merdeka No. 10, Jakarta Selatan',
    items: [],
    subtotal: 200_000,
    discount: 0,
    shippingFeeCharged: 15_000,
    marketplaceFee: 10_000,
    adCostAttributed: 10_000,
    totalOrderValue: 215_000,
    paymentStatus: 'UNPAID',
    paymentMethod: 'COD',
    fulfillmentStatus: 'DELIVERED',
    shippingProvider: 'JNE Reguler',
    trackingNumber: 'JNE123456',
    notes: '',
    internalNotes: '',
    statusHistory: [],
    isDemoData: false,
    ...overrides,
  };
}

test('resolveOrderSettlementTransition keeps COD COMPLETED in SETTLEMENT_PENDING instead of auto-PAID', () => {
  const codOrder = makeBaseOrder({
    paymentMethod: 'COD',
    paymentStatus: 'UNPAID',
    settlementStatus: 'IN_TRANSIT',
  });

  const plan = resolveOrderSettlementTransition(codOrder, 'COMPLETED', '2026-12-12T15:00:00.000Z');
  assert.equal(plan.settlementStatus, 'SETTLEMENT_PENDING');
  assert.equal(plan.paymentStatus, 'UNPAID');
  assert.equal(plan.shouldCreateSettledInflowTx, false);
  assert.equal(plan.shouldCreatePendingReceivableTx, true);
});

test('resolveOrderSettlementTransition keeps unsettled Marketplace Escrow COMPLETED in SETTLEMENT_PENDING', () => {
  const mpOrder = makeBaseOrder({
    paymentMethod: 'MARKETPLACE_ESCROW',
    paymentStatus: 'PENDING',
    settlementStatus: 'IN_TRANSIT',
  });

  const plan = resolveOrderSettlementTransition(mpOrder, 'COMPLETED', '2026-12-12T15:00:00.000Z');
  assert.equal(plan.settlementStatus, 'SETTLEMENT_PENDING');
  assert.equal(plan.shouldCreateSettledInflowTx, false);
  assert.equal(plan.shouldCreatePendingReceivableTx, true);
});

test('resolveOrderSettlementTransition settles paid prepaid order upon COMPLETED', () => {
  const prepaidOrder = makeBaseOrder({
    paymentMethod: 'VIRTUAL_ACCOUNT',
    paymentStatus: 'PAID',
    settlementStatus: 'SETTLED',
  });

  const plan = resolveOrderSettlementTransition(prepaidOrder, 'COMPLETED', '2026-12-12T15:00:00.000Z');
  assert.equal(plan.settlementStatus, 'SETTLED');
  assert.equal(plan.paymentStatus, 'PAID');
  assert.equal(plan.shouldCreateSettledInflowTx, true);
  assert.equal(plan.shouldCreatePendingReceivableTx, false);
});

test('isSupplierStockConfirmationExpired flags pre-PO orders past 4-hour stock confirmation TTL', () => {
  const respondedAt = '2026-12-12T08:00:00.000Z';
  const expiresAt = computeStockConfirmationExpiryIso(respondedAt, 4);

  const prePoOrder = makeBaseOrder({
    fulfillmentStatus: 'VERIFICATION',
    stockCheckStatus: 'STOCK_READY',
    stockCheckRespondedAt: respondedAt,
    stockConfirmedExpiresAt: expiresAt,
  });

  assert.equal(
    isSupplierStockConfirmationExpired(prePoOrder, Date.parse('2026-12-12T11:30:00.000Z')),
    false
  );
  assert.equal(
    isSupplierStockConfirmationExpired(prePoOrder, Date.parse('2026-12-12T12:30:00.000Z')),
    true
  );

  const shippedOrder = makeBaseOrder({
    fulfillmentStatus: 'SHIPPED',
    stockConfirmedExpiresAt: expiresAt,
  });
  assert.equal(
    isSupplierStockConfirmationExpired(shippedOrder, Date.parse('2026-12-12T12:30:00.000Z')),
    false
  );
});

test('isPurchaseOrderSlaOverdue checks slaDueAt for open POs only', () => {
  const po: PurchaseOrder = {
    id: 'po-1',
    businessId: 'biz-1',
    poNumber: 'PO-2612-0101',
    supplierId: 'sup-1',
    supplierName: 'Supplier A',
    status: 'SENT_TO_SUPPLIER',
    items: [],
    totalExpectedCost: 100_000,
    totalActualCost: 100_000,
    supplierConfirmedAt: null,
    instructions: '',
    paymentDueDate: '2026-12-20',
    slaDueAt: computePurchaseOrderSlaDueAt('2026-12-12T08:00:00.000Z', 12),
    isPaid: false,
    createdAt: '2026-12-12T08:00:00.000Z',
  };

  assert.equal(isPurchaseOrderSlaOverdue(po, Date.parse('2026-12-12T19:00:00.000Z')), false);
  assert.equal(isPurchaseOrderSlaOverdue(po, Date.parse('2026-12-12T20:30:00.000Z')), true);
  assert.equal(
    isPurchaseOrderSlaOverdue({ ...po, status: 'SHIPPED' }, Date.parse('2026-12-12T20:30:00.000Z')),
    false
  );
});
