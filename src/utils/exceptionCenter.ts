import {
  ApprovalRequest,
  NavPage,
  Order,
  Product,
  PurchaseOrder,
  Supplier,
} from '../types/domain';
import { calculateUnitEconomics } from './businessLogic';
import { formatIDR } from './formatters';
import {
  formatSettlementStatusLabel,
  isPurchaseOrderSlaOverdue,
  isSupplierStockConfirmationExpired,
} from './settlementLifecycle';

export type OperationalExceptionSeverity = 'CRITICAL' | 'HIGH' | 'MEDIUM';

export type OperationalExceptionCategory =
  | 'STOCK_EXPIRY'
  | 'PAYMENT_CLAIM'
  | 'PO_SLA_EXCEPTION'
  | 'SETTLEMENT_AGING'
  | 'MARGIN_ALERT'
  | 'APPROVAL_PENDING';

export interface OperationalExceptionItem {
  id: string;
  category: OperationalExceptionCategory;
  severity: OperationalExceptionSeverity;
  title: string;
  detail: string;
  targetPage: NavPage;
  actionLabel: string;
  orderId?: string;
  poId?: string;
  productId?: string;
  approvalId?: string;
  createdAt: string;
}

const SEVERITY_ORDER: Record<OperationalExceptionSeverity, number> = {
  CRITICAL: 0,
  HIGH: 1,
  MEDIUM: 2,
};

export function buildOperationalExceptions(input: {
  orders: Order[];
  products: Product[];
  suppliers: Supplier[];
  purchaseOrders: PurchaseOrder[];
  approvalRequests?: ApprovalRequest[];
  nowIso?: string;
}): OperationalExceptionItem[] {
  const nowMs = input.nowIso ? new Date(input.nowIso).getTime() : Date.now();
  const list: OperationalExceptionItem[] = [];

  for (const req of input.approvalRequests || []) {
    if (req.status !== 'PENDING') continue;
    list.push({
      id: `exc-apr-${req.id}`,
      category: 'APPROVAL_PENDING',
      severity: 'HIGH',
      title: `Persetujuan Dibutuhkan: ${req.entityLabel}`,
      detail: `${req.reason} (Diajukan ${req.requestedBy} · ${req.requestedRole})`,
      targetPage: 'team',
      actionLabel: 'Tinjau Approval',
      approvalId: req.id,
      createdAt: req.requestedAt,
    });
  }

  for (const po of input.purchaseOrders) {
    if (po.status === 'SHIPPED' || po.status === 'COMPLETED') continue;
    const isExceptionStatus =
      po.status === 'REJECTED_BY_SUPPLIER' ||
      po.status === 'PRICE_CHANGED' ||
      po.status === 'DELAYED';
    const isSlaOverdue = isPurchaseOrderSlaOverdue(po, nowMs);

    if (isExceptionStatus || isSlaOverdue) {
      list.push({
        id: `exc-po-${po.id}`,
        category: 'PO_SLA_EXCEPTION',
        severity: po.status === 'REJECTED_BY_SUPPLIER' ? 'CRITICAL' : 'HIGH',
        title:
          po.status === 'REJECTED_BY_SUPPLIER'
            ? `PO ${po.poNumber} Ditolak Supplier`
            : po.status === 'PRICE_CHANGED'
              ? `PO ${po.poNumber} Perubahan Harga Modal`
              : `PO ${po.poNumber} Melewati SLA Supplier`,
        detail:
          po.rejectionReason ||
          po.priceAdjustmentNote ||
          `${po.supplierName} belum mengirim resi melewati batas SLA (${po.slaDueAt?.slice(0, 16).replace('T', ' ') || '24 jam'}).`,
        targetPage: 'fulfillment',
        actionLabel: 'Buka Detail PO',
        poId: po.id,
        createdAt: po.updatedAt || po.createdAt,
      });
    }
  }

  for (const order of input.orders) {
    if (order.fulfillmentStatus === 'CANCELLED' || order.fulfillmentStatus === 'REFUNDED') {
      continue;
    }

    if (isSupplierStockConfirmationExpired(order, nowMs)) {
      list.push({
        id: `exc-stk-${order.id}`,
        category: 'STOCK_EXPIRY',
        severity: 'HIGH',
        title: `Konfirmasi Stok Kedaluwarsa: ${order.orderNumber}`,
        detail: `Konfirmasi READY supplier untuk ${order.customerName} sudah lewat 4 jam. Cek ulang stok WA sebelum membuat PO.`,
        targetPage: 'orders',
        actionLabel: 'Cek Ulang Stok',
        orderId: order.id,
        createdAt: order.stockConfirmedExpiresAt || order.orderDate,
      });
    }

    if (order.paymentClaimStatus === 'CLAIMED_PENDING_ADMIN' && order.paymentStatus !== 'PAID') {
      const claimRefMs = new Date(order.updatedAt || order.orderDate).getTime();
      const hoursPending = Number.isFinite(claimRefMs)
        ? Math.max(0, (nowMs - claimRefMs) / 3600_000)
        : 0;
      const isUrgent = hoursPending >= 2;
      list.push({
        id: `exc-claim-${order.id}`,
        category: 'PAYMENT_CLAIM',
        severity: isUrgent ? 'CRITICAL' : 'MEDIUM',
        title: `Klaim Transfer Menunggu Admin: ${order.orderNumber}`,
        detail: `${order.customerName} (${formatIDR(order.totalOrderValue)}) mengklaim sudah transfer${hoursPending >= 2 ? ` (${Math.floor(hoursPending)} jam lalu)` : ''}.`,
        targetPage: 'payment-validation',
        actionLabel: 'Sahkan Mutasi',
        orderId: order.id,
        createdAt: order.updatedAt || order.orderDate,
      });
    }

    if (
      (order.fulfillmentStatus === 'DELIVERED' || order.fulfillmentStatus === 'COMPLETED') &&
      (order.settlementStatus === 'SETTLEMENT_PENDING' || order.settlementStatus === 'IN_TRANSIT')
    ) {
      const refMs = new Date(order.updatedAt || order.orderDate).getTime();
      const daysWaiting = Number.isFinite(refMs) ? Math.max(0, (nowMs - refMs) / 86_400_000) : 0;
      if (daysWaiting >= 3) {
        list.push({
          id: `exc-stl-${order.id}`,
          category: 'SETTLEMENT_AGING',
          severity: daysWaiting >= 7 ? 'CRITICAL' : 'HIGH',
          title: `Settlement ${Math.floor(daysWaiting)} Hari Belum Cair: ${order.orderNumber}`,
          detail: `${order.customerName} · ${formatIDR(order.totalOrderValue)} masih berstatus ${formatSettlementStatusLabel(order.settlementStatus)}.`,
          targetPage: 'finance',
          actionLabel: 'Cairkan / Rekonsiliasi',
          orderId: order.id,
          createdAt: order.updatedAt || order.orderDate,
        });
      }
    }
  }

  for (const prod of input.products) {
    if (prod.status === 'ARCHIVED') continue;
    const primaryCost =
      prod.supplierLinks.find((l) => l.isPrimary)?.purchasePrice ??
      prod.supplierLinks[0]?.purchasePrice ??
      prod.variants[0]?.supplierCost ??
      0;
    const econ = calculateUnitEconomics({
      sellingPrice: prod.sellingPrice,
      purchaseCost: primaryCost,
      marketplaceFeePercent: prod.estimatedMarketplaceFeePercent,
      shippingSubsidy: prod.estimatedShippingSubsidy,
      adCostPerUnit: prod.estimatedAdCostPerUnit,
    });

    const isNegative =
      prod.marginAlertStatus === 'NEGATIVE_MARGIN' || econ.estimatedNetProfitPerUnit <= 0;
    const isThin =
      !isNegative &&
      (prod.marginAlertStatus === 'THIN_MARGIN' || econ.estimatedNetMarginPercent < 10);

    if (isNegative || isThin) {
      list.push({
        id: `exc-mrg-${prod.id}`,
        category: 'MARGIN_ALERT',
        severity: isNegative ? 'CRITICAL' : 'MEDIUM',
        title: isNegative
          ? `Margin Defisit pada SKU ${prod.sku}`
          : `Margin Tipis (<10%) pada SKU ${prod.sku}`,
        detail:
          prod.marginAlertSummary ||
          `${prod.name}: estimasi laba ${formatIDR(econ.estimatedNetProfitPerUnit)}/unit (${econ.estimatedNetMarginPercent.toFixed(1)}%).`,
        targetPage: 'products',
        actionLabel: 'Sesuaikan Harga/HPP',
        productId: prod.id,
        createdAt: prod.lastCostChangeAt || prod.updatedAt,
      });
    }
  }

  return list.sort((a, b) => {
    const sevDiff = SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity];
    if (sevDiff !== 0) return sevDiff;
    return b.createdAt.localeCompare(a.createdAt);
  });
}
