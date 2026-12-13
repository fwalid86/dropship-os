import {
  Order,
  OrderPaymentMethod,
  OrderStatus,
  PaymentStatus,
  PurchaseOrder,
  ReturnReasonCategory,
  SettlementStatus,
} from '../types/domain';

export const STOCK_CONFIRMATION_TTL_HOURS = 4;
export const DEFAULT_PO_SLA_HOURS = 12;

export function formatSettlementStatusLabel(status?: SettlementStatus): string {
  switch (status) {
    case 'SETTLED':
      return 'Dana Cair (Settled)';
    case 'SETTLEMENT_PENDING':
      return 'Menunggu Pencairan';
    case 'IN_TRANSIT':
      return 'Dana di Kurir / Perjalanan';
    case 'DISPUTED':
      return 'Tertahan / Sengketa';
    case 'NOT_DUE':
    default:
      return 'Belum Jatuh Tempo';
  }
}

export function formatReturnReasonCategoryLabel(category?: ReturnReasonCategory): string {
  switch (category) {
    case 'BUYER_CANCEL_RTS':
      return 'Pembeli Batal / Menolak COD (RTS)';
    case 'SUPPLIER_ERROR':
      return 'Kesalahan Kirim Supplier';
    case 'COURIER_DAMAGE_LOST':
      return 'Rusak / Hilang di Kurir';
    case 'PRODUCT_DEFECT':
      return 'Produk Cacat / Tidak Sesuai';
    default:
      return 'Retur / Gagal Kirim';
  }
}

export function computeInitialSettlementStatus(
  paymentMethod?: OrderPaymentMethod,
  paymentStatus?: PaymentStatus
): SettlementStatus {
  if (paymentMethod === 'COD') {
    return paymentStatus === 'PAID' ? 'SETTLED' : 'NOT_DUE';
  }
  if (paymentMethod === 'MARKETPLACE_ESCROW') {
    return 'SETTLEMENT_PENDING';
  }
  if (paymentStatus === 'PAID') {
    return 'SETTLED';
  }
  return 'NOT_DUE';
}

export interface SettlementTransitionPlan {
  paymentStatus: PaymentStatus;
  settlementStatus: SettlementStatus;
  settledAt?: string;
  shouldCreateSettledInflowTx: boolean;
  shouldCreatePendingReceivableTx: boolean;
}

/**
 * Resolves payment & settlement lifecycle independently from fulfillment status.
 * Prevents COD and Marketplace Escrow orders from falsely registering as SETTLED cash
 * merely by marking fulfillment as COMPLETED.
 */
export function resolveOrderSettlementTransition(
  order: Order,
  nextStatus: OrderStatus,
  nowIso: string = new Date().toISOString()
): SettlementTransitionPlan {
  const method = order.paymentMethod || 'TRANSFER_BANK';
  const currentSettlement =
    order.settlementStatus ?? computeInitialSettlementStatus(method, order.paymentStatus);

  if (nextStatus === 'CANCELLED') {
    return {
      paymentStatus: order.paymentStatus,
      settlementStatus: 'NOT_DUE',
      shouldCreateSettledInflowTx: false,
      shouldCreatePendingReceivableTx: false,
    };
  }

  if (nextStatus === 'REFUNDED') {
    return {
      paymentStatus: 'REFUNDED',
      settlementStatus: 'NOT_DUE',
      shouldCreateSettledInflowTx: false,
      shouldCreatePendingReceivableTx: false,
    };
  }

  if (nextStatus === 'FAILED DELIVERY' || nextStatus === 'DISPUTED' || nextStatus === 'RETURNED') {
    return {
      paymentStatus: order.paymentStatus,
      settlementStatus: 'DISPUTED',
      shouldCreateSettledInflowTx: false,
      shouldCreatePendingReceivableTx: false,
    };
  }

  if (nextStatus === 'SHIPPED') {
    return {
      paymentStatus: order.paymentStatus,
      settlementStatus:
        currentSettlement === 'SETTLED'
          ? 'SETTLED'
          : method === 'COD' || method === 'MARKETPLACE_ESCROW'
            ? 'IN_TRANSIT'
            : currentSettlement,
      settledAt: order.settledAt,
      shouldCreateSettledInflowTx: false,
      shouldCreatePendingReceivableTx: false,
    };
  }

  if (nextStatus === 'DELIVERED') {
    if (currentSettlement === 'SETTLED' || (order.paymentStatus === 'PAID' && method !== 'MARKETPLACE_ESCROW')) {
      return {
        paymentStatus: 'PAID',
        settlementStatus: 'SETTLED',
        settledAt: order.settledAt || nowIso,
        shouldCreateSettledInflowTx: false,
        shouldCreatePendingReceivableTx: false,
      };
    }
    return {
      paymentStatus: order.paymentStatus,
      settlementStatus: 'SETTLEMENT_PENDING',
      shouldCreateSettledInflowTx: false,
      shouldCreatePendingReceivableTx: false,
    };
  }

  if (nextStatus === 'COMPLETED') {
    const alreadySettled =
      currentSettlement === 'SETTLED' ||
      (order.paymentStatus === 'PAID' && method !== 'COD' && method !== 'MARKETPLACE_ESCROW');

    if (alreadySettled) {
      return {
        paymentStatus: 'PAID',
        settlementStatus: 'SETTLED',
        settledAt: order.settledAt || nowIso,
        shouldCreateSettledInflowTx: true,
        shouldCreatePendingReceivableTx: false,
      };
    }

    // COD or Marketplace Escrow not yet settled via bank/escrow reconciliation
    return {
      paymentStatus: order.paymentStatus,
      settlementStatus: 'SETTLEMENT_PENDING',
      shouldCreateSettledInflowTx: false,
      shouldCreatePendingReceivableTx: true,
    };
  }

  return {
    paymentStatus: order.paymentStatus,
    settlementStatus: currentSettlement,
    settledAt: order.settledAt,
    shouldCreateSettledInflowTx: false,
    shouldCreatePendingReceivableTx: false,
  };
}

export function computeStockConfirmationExpiryIso(
  respondedAtIso: string,
  ttlHours: number = STOCK_CONFIRMATION_TTL_HOURS
): string {
  const baseMs = Date.parse(respondedAtIso);
  const safeBase = Number.isFinite(baseMs) ? baseMs : Date.now();
  return new Date(safeBase + ttlHours * 3600_000).toISOString();
}

const PRE_PO_STAGES: ReadonlySet<OrderStatus> = new Set([
  'NEW',
  'VERIFICATION',
  'VERIFIED',
]);

export function isSupplierStockConfirmationExpired(
  order: Order,
  nowMs: number = Date.now()
): boolean {
  if (!PRE_PO_STAGES.has(order.fulfillmentStatus)) return false;
  if (!order.stockConfirmedExpiresAt) return false;
  const expMs = Date.parse(order.stockConfirmedExpiresAt);
  if (!Number.isFinite(expMs)) return false;
  return nowMs > expMs;
}

export function getStockExpiryRemainingMinutes(
  order: Order,
  nowMs: number = Date.now()
): number | null {
  if (!order.stockConfirmedExpiresAt) return null;
  const expMs = Date.parse(order.stockConfirmedExpiresAt);
  if (!Number.isFinite(expMs)) return null;
  return Math.round((expMs - nowMs) / 60_000);
}

export function computePurchaseOrderSlaDueAt(
  createdAtIso: string,
  avgProcessingHours: number = DEFAULT_PO_SLA_HOURS
): string {
  const baseMs = Date.parse(createdAtIso);
  const safeBase = Number.isFinite(baseMs) ? baseMs : Date.now();
  const safeHours = Math.max(4, Math.round(avgProcessingHours || DEFAULT_PO_SLA_HOURS));
  return new Date(safeBase + safeHours * 3600_000).toISOString();
}

const OPEN_PO_SLA_STATUSES: ReadonlySet<PurchaseOrder['status']> = new Set([
  'DRAFT',
  'SENT_TO_SUPPLIER',
  'CONFIRMED',
  'PROCESSING',
  'PARTIAL',
  'DELAYED',
  'PRICE_CHANGED',
]);

export function isPurchaseOrderSlaOverdue(
  po: PurchaseOrder,
  nowMs: number = Date.now()
): boolean {
  if (!OPEN_PO_SLA_STATUSES.has(po.status)) return false;
  const dueIso = po.slaDueAt || computePurchaseOrderSlaDueAt(po.createdAt, 24);
  const dueMs = Date.parse(dueIso);
  if (!Number.isFinite(dueMs)) return false;
  return nowMs > dueMs;
}

export function normalizeLegacyOrderV2(order: Order): Order {
  const method = order.paymentMethod || 'TRANSFER_BANK';
  let settlementStatus = order.settlementStatus;

  if (!settlementStatus) {
    if (order.fulfillmentStatus === 'CANCELLED' || order.fulfillmentStatus === 'REFUNDED') {
      settlementStatus = 'NOT_DUE';
    } else if (
      order.fulfillmentStatus === 'FAILED DELIVERY' ||
      order.fulfillmentStatus === 'RETURNED' ||
      order.fulfillmentStatus === 'DISPUTED'
    ) {
      settlementStatus = 'DISPUTED';
    } else if (order.paymentStatus === 'PAID' && method !== 'MARKETPLACE_ESCROW') {
      settlementStatus = 'SETTLED';
    } else if (order.fulfillmentStatus === 'COMPLETED' || order.fulfillmentStatus === 'DELIVERED') {
      settlementStatus = order.paymentStatus === 'PAID' && method !== 'COD' ? 'SETTLED' : 'SETTLEMENT_PENDING';
    } else if (order.fulfillmentStatus === 'SHIPPED' && (method === 'COD' || method === 'MARKETPLACE_ESCROW')) {
      settlementStatus = 'IN_TRANSIT';
    } else {
      settlementStatus = computeInitialSettlementStatus(method, order.paymentStatus);
    }
  }

  return {
    ...order,
    settlementStatus,
  };
}
