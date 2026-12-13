import test from 'node:test';
import assert from 'node:assert/strict';
import { createSeedData } from '../data/seedData';
import { buildOperationalExceptions } from './exceptionCenter';

test('buildOperationalExceptions detects expired stock TTL, stale payment claim, overdue PO, and settlement aging', () => {
  const seed = createSeedData();
  const baseOrder = seed.orders[0];
  const basePo = seed.purchaseOrders[0];

  const nowIso = '2026-12-20T12:00:00.000Z';
  const expiredStockOrder = {
    ...baseOrder,
    id: 'ord-exp-stock',
    orderNumber: 'ORD-EXP-1',
    fulfillmentStatus: 'VERIFICATION' as const,
    stockCheckStatus: 'STOCK_READY' as const,
    stockConfirmedExpiresAt: '2026-12-20T06:00:00.000Z',
  };
  const staleClaimOrder = {
    ...baseOrder,
    id: 'ord-stale-claim',
    orderNumber: 'ORD-CLM-1',
    fulfillmentStatus: 'VERIFICATION' as const,
    paymentStatus: 'UNPAID' as const,
    paymentClaimStatus: 'CLAIMED_PENDING_ADMIN' as const,
    updatedAt: '2026-12-20T08:00:00.000Z',
  };
  const agingSettlementOrder = {
    ...baseOrder,
    id: 'ord-stl-age',
    orderNumber: 'ORD-STL-1',
    fulfillmentStatus: 'COMPLETED' as const,
    paymentMethod: 'COD' as const,
    settlementStatus: 'SETTLEMENT_PENDING' as const,
    updatedAt: '2026-12-15T10:00:00.000Z',
  };
  const overduePo = {
    ...basePo,
    id: 'po-late',
    poNumber: 'PO-LATE-1',
    status: 'DELAYED' as const,
    slaDueAt: '2026-12-19T12:00:00.000Z',
    exceptionReason: 'Supplier butuh tambahan waktu 1 hari',
  };

  const exceptions = buildOperationalExceptions({
    orders: [expiredStockOrder, staleClaimOrder, agingSettlementOrder],
    products: [],
    suppliers: seed.suppliers,
    purchaseOrders: [overduePo],
    approvalRequests: [
      {
        id: 'apr-1',
        businessId: seed.activeBusinessId,
        requestType: 'REFUND_HIGH_VALUE',
        entityId: baseOrder.id,
        entityLabel: baseOrder.orderNumber,
        requestedBy: 'Rani CS',
        requestedRole: 'CS & Order Admin',
        requestedAt: nowIso,
        reason: 'Refund nominal besar >= Rp 500.000',
        status: 'PENDING',
      },
    ],
    nowIso,
  });

  const categories = new Set(exceptions.map((e) => e.category));
  assert.ok(categories.has('STOCK_EXPIRY'));
  assert.ok(categories.has('PAYMENT_CLAIM'));
  assert.ok(categories.has('PO_SLA_EXCEPTION'));
  assert.ok(categories.has('SETTLEMENT_AGING'));
  assert.ok(categories.has('APPROVAL_PENDING'));
  assert.equal(exceptions[0].severity, 'CRITICAL');
});

test('buildOperationalExceptions detects negative/thin product margins', () => {
  const seed = createSeedData();
  const lossyProd = {
    ...seed.products[0],
    id: 'prod-lossy',
    sku: 'LOSS-01',
    sellingPrice: 50_000,
    supplierLinks: [
      {
        ...seed.products[0].supplierLinks[0],
        purchasePrice: 55_000,
      },
    ],
  };

  const exceptions = buildOperationalExceptions({
    orders: [],
    products: [lossyProd],
    suppliers: seed.suppliers,
    purchaseOrders: [],
    nowIso: '2026-12-20T12:00:00.000Z',
  });

  assert.equal(exceptions.length, 1);
  assert.equal(exceptions[0].category, 'MARGIN_ALERT');
  assert.equal(exceptions[0].severity, 'CRITICAL');
});
