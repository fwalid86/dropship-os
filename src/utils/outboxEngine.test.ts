import test from 'node:test';
import assert from 'node:assert/strict';
import { Order, OutboxMessageItem, PurchaseOrder } from '../types/domain';
import {
  buildSlaWatchAlerts,
  enqueueOutboxItem,
  markOutboxAttemptResult,
  selectDueOutboxItems,
} from './outboxEngine';

test('enqueueOutboxItem deduplicates active idempotency keys and handles retry backoff to DEAD_LETTER', () => {
  const first = enqueueOutboxItem([], {
    businessId: 'biz-1',
    idempotencyKey: 'WA:INVOICE:ord-1',
    eventType: 'ORDER_CREATED_WA',
    channel: 'whatsapp',
    provider: 'fonnte',
    partyType: 'CUSTOMER',
    partyId: 'cust-1',
    partyName: 'Budi',
    recipientPhone: '628123456789',
    message: 'Invoice pesanan Anda',
    intent: 'KIRIM_INVOICE',
    relatedOrderId: 'ord-1',
    maxAttempts: 2,
    nowIso: '2026-12-12T10:00:00.000Z',
  });

  assert.equal(first.deduplicated, false);
  assert.equal(first.queue.length, 1);

  const dup = enqueueOutboxItem(first.queue, {
    businessId: 'biz-1',
    idempotencyKey: 'WA:INVOICE:ord-1',
    eventType: 'ORDER_CREATED_WA',
    channel: 'whatsapp',
    provider: 'fonnte',
    partyType: 'CUSTOMER',
    partyId: 'cust-1',
    partyName: 'Budi',
    recipientPhone: '628123456789',
    message: 'Invoice pesanan Anda',
    intent: 'KIRIM_INVOICE',
    nowIso: '2026-12-12T10:01:00.000Z',
  });
  assert.equal(dup.deduplicated, true);
  assert.equal(dup.queue.length, 1);

  const dueBefore = selectDueOutboxItems(first.queue, 'biz-1', '2026-12-12T10:00:05.000Z');
  assert.equal(dueBefore.length, 1);

  const fail1 = markOutboxAttemptResult(first.queue, first.item.id, {
    ok: false,
    error: 'Timeout gateway',
    nowIso: '2026-12-12T10:00:10.000Z',
  });
  assert.equal(fail1.updatedItem?.status, 'FAILED');
  assert.equal(fail1.updatedItem?.attempts, 1);

  // Backoff scheduled 1 min later, so not due immediately at +5s
  const notDueYet = selectDueOutboxItems(fail1.queue, 'biz-1', '2026-12-12T10:00:15.000Z');
  assert.equal(notDueYet.length, 0);

  const fail2 = markOutboxAttemptResult(fail1.queue, first.item.id, {
    ok: false,
    error: 'Timeout again',
    nowIso: '2026-12-12T10:02:00.000Z',
  });
  assert.equal(fail2.updatedItem?.status, 'DEAD_LETTER');
  assert.equal(fail2.updatedItem?.attempts, 2);
});

test('buildSlaWatchAlerts flags expired stock confirmation, >2h payment claim, and overdue POs', () => {
  const nowIso = '2026-12-12T15:00:00.000Z';
  const orders = [
    {
      id: 'ord-1',
      orderNumber: 'ORD-001',
      customerName: 'Siti',
      fulfillmentStatus: 'VERIFICATION',
      paymentStatus: 'PENDING',
      paymentClaimStatus: 'CLAIMED_PENDING_ADMIN',
      paymentClaimedAt: '2026-12-12T12:00:00.000Z',
      stockConfirmedExpiresAt: '2026-12-12T14:00:00.000Z',
      items: [],
    },
  ] as unknown as Order[];

  const pos = [
    {
      id: 'po-1',
      poNumber: 'PO-001',
      supplierName: 'Sentra Home',
      status: 'SENT_TO_SUPPLIER',
      slaDueAt: '2026-12-12T13:00:00.000Z',
    },
  ] as unknown as PurchaseOrder[];

  const alerts = buildSlaWatchAlerts({ orders, purchaseOrders: pos, nowIso });
  assert.equal(alerts.length, 3);
  assert.ok(alerts.some((a) => a.idempotencyKey === 'SLA:STOCK_EXPIRED:ord-1'));
  assert.ok(alerts.some((a) => a.idempotencyKey === 'SLA:CLAIM_AGING:ord-1'));
  assert.ok(alerts.some((a) => a.idempotencyKey === 'SLA:PO_OVERDUE:po-1'));
});
