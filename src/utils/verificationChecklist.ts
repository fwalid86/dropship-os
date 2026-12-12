import {
  Customer,
  Order,
  OrderVerificationChecklist,
  OrderVerificationEvidence,
  Product,
  Supplier,
  VerificationCheckKey,
  VerificationExecutionMethod,
  VerificationExecutionProof,
} from '../types/domain';
import { detectDuplicateOrder } from './businessLogic';
import { formatIDR } from './formatters';
import { evaluateOrderPaymentCodRisk, PAYMENT_METHOD_META } from './paymentCodRisk';

export const VERIFICATION_CHECK_KEYS: VerificationCheckKey[] = [
  'payment',
  'duplicate_customer',
  'address_courier',
  'supplier_stock',
  'margin',
];

export interface VerificationCheckAudit {
  key: VerificationCheckKey;
  label: string;
  description: string;
  autoPassed: boolean;
  auditDetail: string;
}

export function evaluateOrderVerificationChecks(params: {
  order: Order;
  allBusinessOrders: Order[];
  customer?: Customer;
  suppliers: Supplier[];
  products: Product[];
}): VerificationCheckAudit[] {
  const { order, allBusinessOrders, customer, suppliers, products } = params;
  const evidence = order.verificationEvidence || {};

  // 1. Payment & COD Risk
  const payEval = evaluateOrderPaymentCodRisk({
    order,
    allBusinessOrders,
    customer,
  });
  const methodLabel = PAYMENT_METHOD_META[payEval.paymentMethod].shortLabel;
  const isCodApproved =
    payEval.paymentPath === 'COD' &&
    (order.paymentStatus === 'PAID' ||
      Boolean(order.codVerifiedAt) ||
      payEval.riskLevel === 'LOW');
  const isPaid = order.paymentStatus === 'PAID' || isCodApproved;
  const isClaimPendingAdmin =
    order.paymentClaimStatus === 'CLAIMED_PENDING_ADMIN' && order.paymentStatus !== 'PAID';
  const paymentDetail =
    payEval.paymentPath === 'COD'
      ? `Metode COD · Skor Risiko ${payEval.riskScore}/100 (${
          payEval.riskLevel === 'HIGH'
            ? 'Tinggi'
            : payEval.riskLevel === 'MEDIUM'
              ? 'Sedang'
              : 'Rendah'
        }) — ${payEval.recommendedActionLabel}.`
      : order.paymentStatus === 'PAID'
        ? `Pembayaran ${methodLabel} lunas (PAID) terkonfirmasi.`
        : isClaimPendingAdmin
          ? `Pelanggan mengklaim sudah membayar (${order.paymentClaimNote || 'via chat AI'}) — wajib konfirmasi mutasi manual oleh Admin sebelum rilis PO.`
          : `Metode ${methodLabel} berstatus ${order.paymentStatus} — ${payEval.recommendedActionSummary}`;

  // 2. Duplicate & Customer History
  const otherOrders = allBusinessOrders.filter((o) => o.id !== order.id);
  const dupOrder = detectDuplicateOrder(
    otherOrders,
    order.customerId,
    order.items.map((i) => i.productId),
    order.orderDate
  );
  const unresolvedComplaints = customer
    ? customer.notes.filter((n) => n.type === 'COMPLAINT' && !n.resolved).length
    : 0;
  const isAtRiskCustomer = customer?.segment === 'AT_RISK';
  const hasCustomerWaOverride =
    evidence.duplicate_customer?.verified === true &&
    evidence.duplicate_customer.evidenceRef.startsWith('WA-');
  const dupCustomerPassed =
    (!dupOrder && unresolvedComplaints === 0 && !isAtRiskCustomer) || hasCustomerWaOverride;

  let dupCustomerDetail = 'Tidak ada pesanan ganda dalam 24 jam dan riwayat pelanggan aman.';
  if (hasCustomerWaOverride) {
    dupCustomerDetail = `Sudah dikonfirmasi ulang via WhatsApp (${evidence.duplicate_customer?.evidenceRef}).`;
  } else if (dupOrder) {
    dupCustomerDetail = `Terdeteksi potensi duplikat dengan ${dupOrder.orderNumber} dalam 24 jam.`;
  } else if (unresolvedComplaints > 0) {
    dupCustomerDetail = `Pelanggan memiliki ${unresolvedComplaints} catatan komplain aktif.`;
  } else if (isAtRiskCustomer) {
    dupCustomerDetail = 'Pelanggan masuk segmen AT_RISK — konfirmasi ulang via WA sebelum diproses.';
  }

  // 3. Address & Courier
  const addrTrimmed = order.shippingAddress.trim();
  const courierTrimmed = order.shippingProvider.trim();
  const addressPassed = addrTrimmed.length >= 12 && courierTrimmed.length >= 2;
  const addressDetail = addressPassed
    ? `Alamat lengkap (${addrTrimmed.length} karakter) · Kurir ${courierTrimmed}.`
    : 'Alamat pengiriman terlalu singkat atau ekspedisi belum ditentukan.';

  // 4. Supplier Stock & Status
  const hasSupplierWaStockProof =
    evidence.supplier_stock?.verified === true &&
    evidence.supplier_stock.method === 'WA_SUPPLIER_STOCK';
  const stockCheckStatus = order.stockCheckStatus;
  let stockPassed = order.items.length > 0;
  const stockNotes: string[] = [];

  if (stockCheckStatus === 'WAITING_SUPPLIER') {
    stockPassed = false;
    stockNotes.push(
      'Menunggu balasan cek stok dari supplier via WhatsApp (AI Agent siap mendeteksi Ready/Kosong)'
    );
  } else if (stockCheckStatus === 'STOCK_EMPTY') {
    stockPassed = false;
    stockNotes.push(
      order.stockCheckSummary ||
        'Supplier mengabarkan stok KOSONG/HABIS — PO ditahan. Alihkan ke supplier cadangan atau hubungi pembeli.'
    );
  } else if (stockCheckStatus === 'STOCK_PARTIAL') {
    stockPassed = false;
    stockNotes.push(
      order.stockCheckSummary ||
        `Stok supplier hanya tersedia ${order.stockCheckAvailableQty ?? 0} unit (kurang dari kebutuhan pesanan).`
    );
  } else {
    for (const item of order.items) {
      const sup = suppliers.find((s) => s.id === item.supplierId);
      const prod = products.find((p) => p.id === item.productId);
      const variant = prod?.variants.find((v) => v.id === item.variantId);
      const link = prod?.supplierLinks.find((l) => l.supplierId === item.supplierId);
      const availableStock = link?.stockAvailable ?? variant?.supplierStock;

      if (sup && sup.status !== 'ACTIVE') {
        stockPassed = false;
        stockNotes.push(`${sup.name} berstatus ${sup.status}`);
      } else if (typeof availableStock === 'number' && availableStock < item.quantity) {
        if (hasSupplierWaStockProof) {
          stockNotes.push(
            `${sup?.name || 'Supplier'} dikonfirmasi READY via WA (${evidence.supplier_stock?.evidenceRef})`
          );
        } else {
          stockPassed = false;
          stockNotes.push(`Stok ${item.sku} sisa ${availableStock} (butuh ${item.quantity})`);
        }
      } else if (typeof availableStock === 'number') {
        stockNotes.push(`${sup?.name || 'Supplier'} siap (${availableStock} stok)`);
      } else {
        stockNotes.push(`${sup?.name || 'Supplier'} tersedia`);
      }
    }
    if (hasSupplierWaStockProof) {
      stockPassed = order.items.length > 0;
    }
  }

  const supplierDetail =
    stockNotes.length > 0 ? stockNotes.join(' · ') : 'Belum ada item supplier tertaut.';

  // 5. Net Margin Check
  const netRevenue = order.subtotal - order.discount;
  const totalCogs = order.items.reduce((sum, i) => sum + i.purchaseCost * i.quantity, 0);
  const estNetProfit = netRevenue - totalCogs - order.marketplaceFee - order.adCostAttributed;
  const marginPct = netRevenue > 0 ? (estNetProfit / netRevenue) * 100 : 0;
  const marginPassed = estNetProfit > 0;
  const marginDetail = marginPassed
    ? `Estimasi laba bersih +${formatIDR(estNetProfit)} (${marginPct.toFixed(1)}%).`
    : `Margin negatif (${formatIDR(estNetProfit)}) setelah HPP, komisi, dan iklan.`;

  return [
    {
      key: 'payment',
      label: 'Validasi Pembayaran & Risiko COD',
      description: 'Pastikan status dana masuk atau konfirmasi order COD sebelum kunci stok.',
      autoPassed: isPaid,
      auditDetail: paymentDetail,
    },
    {
      key: 'duplicate_customer',
      label: 'Cek Duplikat & Riwayat Pelanggan',
      description: 'Hindari order ganda 24 jam dan periksa catatan komplain/retur pembeli.',
      autoPassed: dupCustomerPassed,
      auditDetail: dupCustomerDetail,
    },
    {
      key: 'address_courier',
      label: 'Kelengkapan Alamat & Ekspedisi',
      description: 'Pastikan alamat penerima jelas dan layanan kurir sesuai tujuan.',
      autoPassed: addressPassed,
      auditDetail: addressDetail,
    },
    {
      key: 'supplier_stock',
      label: 'Stok & Kesiapan Supplier',
      description: 'Verifikasi supplier aktif dan jumlah stok mencukupi sebelum terbit PO.',
      autoPassed: stockPassed,
      auditDetail: supplierDetail,
    },
    {
      key: 'margin',
      label: 'Validasi Margin Bersih',
      description: 'Pastikan transaksi tetap untung setelah HPP, komisi kanal, dan iklan.',
      autoPassed: marginPassed,
      auditDetail: marginDetail,
    },
  ];
}

export function countCompletedVerificationChecks(
  checklist?: OrderVerificationChecklist
): number {
  if (!checklist) return 0;
  return VERIFICATION_CHECK_KEYS.filter((k) => checklist[k] === true).length;
}

export function isVerificationChecklistComplete(
  checklist?: OrderVerificationChecklist
): boolean {
  return countCompletedVerificationChecks(checklist) === VERIFICATION_CHECK_KEYS.length;
}

export function getAutoPassingCheckKeys(audits: VerificationCheckAudit[]): VerificationCheckKey[] {
  return audits.filter((a) => a.autoPassed).map((a) => a.key);
}

export function isCheckProcessVerified(params: {
  order: Order;
  key: VerificationCheckKey;
  audit?: VerificationCheckAudit;
}): boolean {
  const { order, key, audit } = params;
  const proof = order.verificationEvidence?.[key];
  if (!proof || !proof.verified) return false;
  if (audit && !audit.autoPassed) return false;
  return true;
}

export function syncChecklistFromEvidence(params: {
  order: Order;
  audits: VerificationCheckAudit[];
}): OrderVerificationChecklist {
  const { order, audits } = params;
  const auditMap = new Map(audits.map((a) => [a.key, a]));
  const nextChecklist: OrderVerificationChecklist = {};
  for (const key of VERIFICATION_CHECK_KEYS) {
    const audit = auditMap.get(key);
    nextChecklist[key] = isCheckProcessVerified({ order, key, audit });
  }
  return nextChecklist;
}

export function deriveChecklistFromEvidenceMap(
  evidence?: OrderVerificationEvidence
): OrderVerificationChecklist {
  const nextChecklist: OrderVerificationChecklist = {};
  for (const key of VERIFICATION_CHECK_KEYS) {
    nextChecklist[key] = Boolean(evidence?.[key]?.verified);
  }
  return nextChecklist;
}

function defaultMethodForKey(
  key: VerificationCheckKey,
  order: Order
): VerificationExecutionMethod {
  switch (key) {
    case 'payment':
      if (order.paymentMethod === 'COD') {
        return order.downPaymentAmount && order.downPaymentAmount > 0
          ? 'COD_DP_SECURITY'
          : order.codVerifiedAt
            ? 'COD_WA_CONFIRM'
            : 'COD_RISK_ENGINE';
      }
      return order.paymentMethod === 'TRANSFER_BANK' ? 'MANUAL_MUTATION' : 'AUTO_GATEWAY';
    case 'duplicate_customer':
      return 'DUPLICATE_CUSTOMER_AUDIT';
    case 'address_courier':
      return 'ADDRESS_COURIER_AUDIT';
    case 'supplier_stock':
      return 'CATALOG_STOCK_AUDIT';
    case 'margin':
      return 'MARGIN_AUDIT';
  }
}

export interface ExecuteVerificationProcessResult {
  verifiedKeys: VerificationCheckKey[];
  rejectedKeys: Array<{ key: VerificationCheckKey; reason: string }>;
  verificationEvidence: OrderVerificationEvidence;
  verificationChecklist: OrderVerificationChecklist;
}

/**
 * Executes real operational verification for a single check key or all eligible checks.
 * Never allows blind checking: a check turns true ONLY if its underlying audit passes
 * or an explicit operational confirmation (e.g., WhatsApp supplier stock reply) was executed.
 */
export function executeOrderVerificationProcess(params: {
  order: Order;
  targetKey: VerificationCheckKey | 'ALL_ELIGIBLE';
  actorName: string;
  allBusinessOrders: Order[];
  customer?: Customer;
  suppliers: Supplier[];
  products: Product[];
  nowIso?: string;
  explicitMethod?: VerificationExecutionMethod;
  explicitEvidenceRef?: string;
  explicitSummary?: string;
  allowWaConfirmedPayment?: boolean;
}): ExecuteVerificationProcessResult {
  const {
    order,
    targetKey,
    actorName,
    allBusinessOrders,
    customer,
    suppliers,
    products,
    nowIso = new Date().toISOString(),
    explicitMethod,
    explicitEvidenceRef,
    explicitSummary,
    allowWaConfirmedPayment = false,
  } = params;

  const workingOrder: Order = {
    ...order,
    stockCheckStatus:
      targetKey === 'supplier_stock' && explicitMethod === 'WA_SUPPLIER_STOCK'
        ? 'STOCK_READY'
        : order.stockCheckStatus,
    verificationEvidence: { ...(order.verificationEvidence || {}) },
  };

  // If explicit WA proof is supplied (e.g. WA_SUPPLIER_STOCK or WA customer confirmation),
  // pre-attach it before auditing so evaluateOrderVerificationChecks sees the proof.
  if (targetKey !== 'ALL_ELIGIBLE' && explicitMethod === 'WA_SUPPLIER_STOCK') {
    workingOrder.verificationEvidence![targetKey] = {
      key: targetKey,
      verified: true,
      method: 'WA_SUPPLIER_STOCK',
      executedBy: actorName,
      executedAt: nowIso,
      evidenceRef: explicitEvidenceRef || `WA-${order.orderNumber.slice(-4)}`,
      summary: explicitSummary || 'Stok dikonfirmasi tersedia oleh supplier melalui WhatsApp.',
    };
  }
  if (
    targetKey === 'duplicate_customer' &&
    explicitEvidenceRef &&
    explicitEvidenceRef.startsWith('WA-')
  ) {
    workingOrder.verificationEvidence!.duplicate_customer = {
      key: 'duplicate_customer',
      verified: true,
      method: 'DUPLICATE_CUSTOMER_AUDIT',
      executedBy: actorName,
      executedAt: nowIso,
      evidenceRef: explicitEvidenceRef,
      summary: explicitSummary || 'Pelanggan telah dikonfirmasi ulang melalui WhatsApp.',
    };
  }

  const audits = evaluateOrderVerificationChecks({
    order: workingOrder,
    allBusinessOrders,
    customer,
    suppliers,
    products,
  });
  const auditMap = new Map(audits.map((a) => [a.key, a]));

  const keysToRun: VerificationCheckKey[] =
    targetKey === 'ALL_ELIGIBLE' ? VERIFICATION_CHECK_KEYS : [targetKey];

  const verifiedKeys: VerificationCheckKey[] = [];
  const rejectedKeys: Array<{ key: VerificationCheckKey; reason: string }> = [];

  for (const key of keysToRun) {
    const audit = auditMap.get(key);
    if (!audit) continue;

    // Payment requires genuine paid status or COD verification unless explicitly confirmed via payment process
    const isPaymentBlocked =
      key === 'payment' &&
      !audit.autoPassed &&
      !allowWaConfirmedPayment;

    if (!audit.autoPassed || isPaymentBlocked) {
      rejectedKeys.push({ key, reason: audit.auditDetail });
      // Invalidate stale evidence if condition no longer passes
      if (workingOrder.verificationEvidence?.[key]) {
        delete workingOrder.verificationEvidence[key];
      }
      continue;
    }

    // For COD payment in payment check, require actual codVerifiedAt or PAID or explicit risk engine execution
    if (
      key === 'payment' &&
      order.paymentMethod === 'COD' &&
      order.paymentStatus !== 'PAID' &&
      !order.codVerifiedAt &&
      !allowWaConfirmedPayment
    ) {
      // Allow COD LOW risk only when risk engine runs
      const payEval = evaluateOrderPaymentCodRisk({
        order,
        allBusinessOrders,
        customer,
      });
      if (payEval.riskLevel !== 'LOW') {
        rejectedKeys.push({
          key,
          reason: `COD risiko ${payEval.riskLevel} wajib konfirmasi WA atau DP keamanan terlebih dahulu.`,
        });
        continue;
      }
    }

    const proof: VerificationExecutionProof = {
      key,
      verified: true,
      method: explicitMethod || defaultMethodForKey(key, order),
      executedBy: actorName,
      executedAt: nowIso,
      evidenceRef:
        explicitEvidenceRef ||
        `PROC-${key.toUpperCase().slice(0, 4)}-${order.orderNumber.slice(-4)}`,
      summary: explicitSummary || audit.auditDetail,
    };

    workingOrder.verificationEvidence![key] = proof;
    verifiedKeys.push(key);
  }

  const verificationChecklist = syncChecklistFromEvidence({
    order: workingOrder,
    audits,
  });

  return {
    verifiedKeys,
    rejectedKeys,
    verificationEvidence: workingOrder.verificationEvidence!,
    verificationChecklist,
  };
}
