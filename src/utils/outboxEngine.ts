import {
  Order,
  OutboxEventType,
  OutboxMessageItem,
  PurchaseOrder,
  CommunicationChannelId,
  CommunicationPartyType,
  WaIntentCategory,
  WhatsAppProviderId,
} from '../types/domain';
import {
  isPurchaseOrderSlaOverdue,
  isSupplierStockConfirmationExpired,
} from './settlementLifecycle';

export interface EnqueueOutboxInput {
  businessId: string;
  idempotencyKey: string;
  eventType: OutboxEventType;
  channel: CommunicationChannelId;
  provider: WhatsAppProviderId;
  partyType: CommunicationPartyType;
  partyId: string;
  partyName: string;
  recipientPhone: string;
  message: string;
  intent: WaIntentCategory;
  relatedOrderId?: string;
  relatedPoId?: string;
  maxAttempts?: number;
  nowIso?: string;
}

export function computeNextRetryIso(attempts: number, nowIso = new Date().toISOString()): string {
  const backoffMinutes =
    attempts <= 1 ? 1 : attempts === 2 ? 5 : attempts === 3 ? 15 : 60;
  const baseMs = new Date(nowIso).getTime();
  return new Date(baseMs + backoffMinutes * 60_000).toISOString();
}

export function enqueueOutboxItem(
  queue: OutboxMessageItem[],
  input: EnqueueOutboxInput
): {
  queue: OutboxMessageItem[];
  item: OutboxMessageItem;
  deduplicated: boolean;
} {
  const nowIso = input.nowIso || new Date().toISOString();
  const existing = queue.find(
    (entry) =>
      entry.businessId === input.businessId &&
      entry.idempotencyKey === input.idempotencyKey &&
      entry.status !== 'DEAD_LETTER'
  );
  if (existing) {
    return {
      queue,
      item: existing,
      deduplicated: true,
    };
  }

  const newItem: OutboxMessageItem = {
    id: `outbox-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    businessId: input.businessId,
    idempotencyKey: input.idempotencyKey,
    eventType: input.eventType,
    channel: input.channel,
    provider: input.provider,
    partyType: input.partyType,
    partyId: input.partyId,
    partyName: input.partyName,
    recipientPhone: input.recipientPhone,
    message: input.message,
    intent: input.intent,
    relatedOrderId: input.relatedOrderId,
    relatedPoId: input.relatedPoId,
    status: 'QUEUED',
    attempts: 0,
    maxAttempts: Math.max(1, input.maxAttempts ?? 4),
    nextRetryAt: nowIso,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  return {
    queue: [newItem, ...queue].slice(0, 200),
    item: newItem,
    deduplicated: false,
  };
}

export function markOutboxAttemptResult(
  queue: OutboxMessageItem[],
  outboxId: string,
  result: { ok: boolean; error?: string; nowIso?: string }
): {
  queue: OutboxMessageItem[];
  updatedItem: OutboxMessageItem | null;
} {
  const nowIso = result.nowIso || new Date().toISOString();
  let updatedItem: OutboxMessageItem | null = null;

  const nextQueue = queue.map((item) => {
    if (item.id !== outboxId) return item;
    const nextAttempts = item.attempts + 1;
    if (result.ok) {
      updatedItem = {
        ...item,
        status: 'SENT',
        attempts: nextAttempts,
        lastAttemptAt: nowIso,
        sentAt: nowIso,
        lastError: undefined,
        updatedAt: nowIso,
      };
      return updatedItem;
    }

    const deadLetter = nextAttempts >= item.maxAttempts;
    updatedItem = {
      ...item,
      status: deadLetter ? 'DEAD_LETTER' : 'FAILED',
      attempts: nextAttempts,
      lastAttemptAt: nowIso,
      nextRetryAt: deadLetter ? item.nextRetryAt : computeNextRetryIso(nextAttempts, nowIso),
      lastError: result.error || 'Pengiriman gateway gagal',
      updatedAt: nowIso,
    };
    return updatedItem;
  });

  return {
    queue: nextQueue,
    updatedItem,
  };
}

export function selectDueOutboxItems(
  queue: OutboxMessageItem[],
  businessId: string,
  nowIso = new Date().toISOString()
): OutboxMessageItem[] {
  const nowMs = new Date(nowIso).getTime();
  return queue.filter(
    (item) =>
      item.businessId === businessId &&
      (item.status === 'QUEUED' || item.status === 'FAILED') &&
      new Date(item.nextRetryAt).getTime() <= nowMs
  );
}

export interface SlaWatchAlert {
  idempotencyKey: string;
  targetType: 'ORDER' | 'PURCHASE_ORDER';
  targetId: string;
  module: 'orders' | 'fulfillment';
  title: string;
  message: string;
  severity: 'CRITICAL' | 'HIGH';
}

export function buildSlaWatchAlerts(params: {
  orders: Order[];
  purchaseOrders: PurchaseOrder[];
  nowIso?: string;
}): SlaWatchAlert[] {
  const nowIso = params.nowIso || new Date().toISOString();
  const nowMs = new Date(nowIso).getTime();
  const alerts: SlaWatchAlert[] = [];

  for (const order of params.orders) {
    if (isSupplierStockConfirmationExpired(order, nowMs)) {
      alerts.push({
        idempotencyKey: `SLA:STOCK_EXPIRED:${order.id}`,
        targetType: 'ORDER',
        targetId: order.id,
        module: 'orders',
        title: `SLA Konfirmasi Stok Kedaluwarsa (${order.orderNumber})`,
        message: `Konfirmasi stok supplier untuk ${order.orderNumber} sudah melewati TTL 4 jam. Wajib re-cek stok sebelum PO diterbitkan.`,
        severity: 'HIGH',
      });
    }

    if (
      order.paymentClaimStatus === 'CLAIMED_PENDING_ADMIN' &&
      order.paymentStatus !== 'PAID' &&
      order.paymentClaimedAt
    ) {
      const hoursPending = (nowMs - new Date(order.paymentClaimedAt).getTime()) / 3_600_000;
      if (hoursPending >= 2) {
        alerts.push({
          idempotencyKey: `SLA:CLAIM_AGING:${order.id}`,
          targetType: 'ORDER',
          targetId: order.id,
          module: 'orders',
          title: `Klaim Transfer Menunggu > 2 Jam (${order.orderNumber})`,
          message: `Klaim bayar ${order.customerName} menunggu konfirmasi Finance selama ${Math.floor(hoursPending)} jam.`,
          severity: 'CRITICAL',
        });
      }
    }
  }

  for (const po of params.purchaseOrders) {
    if (isPurchaseOrderSlaOverdue(po, nowMs)) {
      alerts.push({
        idempotencyKey: `SLA:PO_OVERDUE:${po.id}`,
        targetType: 'PURCHASE_ORDER',
        targetId: po.id,
        module: 'fulfillment',
        title: `PO Melewati Batas SLA (${po.poNumber})`,
        message: `PO ${po.poNumber} ke ${po.supplierName} melewati target SLA proses. Segera follow-up WA atau alihkan ke supplier cadangan.`,
        severity: 'CRITICAL',
      });
    }
  }

  return alerts;
}
