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
import {
  getStockExpiryRemainingMinutes,
  isSupplierStockConfirmationExpired,
} from './settlementLifecycle';

export const VERIFICATION_CHECK_KEYS: VerificationCheckKey[] = [
  'duplicate_customer',
  'address_courier',
  'supplier_stock',
  'margin',
  'payment',
];

export interface VerificationCheckAudit {
  key: VerificationCheckKey;
  label: string;
  description: string;
  autoPassed: boolean;
  auditDetail: string;
}

export const SAFE_NET_MARGIN_PERCENT = 10;

export type OrderMarginSafetyLevel = 'SAFE' | 'THIN' | 'UNSAFE';

export interface OrderMarginSafetyEvaluation {
  netRevenue: number;
  totalCogs: number;
  estNetProfit: number;
  marginPct: number;
  shippingUndercharge: number;
  effectiveNetProfit: number;
  effectiveMarginPct: number;
  isSafe: boolean;
  safetyLevel: OrderMarginSafetyLevel;
  statusLabel: string;
  shortStatusLabel: string;
  detail: string;
}

export function evaluateOrderMarginSafety(order: Order): OrderMarginSafetyEvaluation {
  const netRevenue = order.subtotal - order.discount;
  const totalCogs = order.items.reduce((sum, i) => sum + i.purchaseCost * i.quantity, 0);
  const estNetProfit = netRevenue - totalCogs - order.marketplaceFee - order.adCostAttributed;
  const marginPct = netRevenue > 0 ? (estNetProfit / netRevenue) * 100 : 0;
  const shippingUndercharge = order.rajaongkirCheck
    ? Math.max(0, order.rajaongkirCheck.estimatedCost - order.shippingFeeCharged)
    : 0;
  const effectiveNetProfit = estNetProfit - shippingUndercharge;
  const effectiveMarginPct = netRevenue > 0 ? (effectiveNetProfit / netRevenue) * 100 : 0;

  if (estNetProfit <= 0) {
    const isZero = estNetProfit === 0;
    return {
      netRevenue,
      totalCogs,
      estNetProfit,
      marginPct,
      shippingUndercharge,
      effectiveNetProfit,
      effectiveMarginPct,
      isSafe: false,
      safetyLevel: 'UNSAFE',
      statusLabel: isZero
        ? 'Tidak Aman (Margin Impas / Rp 0)'
        : 'Tidak Aman (Margin Negatif / Defisit)',
      shortStatusLabel: 'Margin Tidak Aman',
      detail: isZero
        ? 'Status: Tidak Aman — Laba bersih Rp 0 (0.0%, impas tanpa untung) setelah HPP, komisi, dan iklan.'
        : `Status: Tidak Aman — Margin negatif (${formatIDR(estNetProfit)}) setelah HPP, komisi, dan iklan.`,
    };
  }

  if (effectiveNetProfit <= 0) {
    return {
      netRevenue,
      totalCogs,
      estNetProfit,
      marginPct,
      shippingUndercharge,
      effectiveNetProfit,
      effectiveMarginPct,
      isSafe: false,
      safetyLevel: 'UNSAFE',
      statusLabel: 'Tidak Aman (Tekor Selisih Ongkir)',
      shortStatusLabel: 'Margin Tidak Aman',
      detail: `Status: Tidak Aman — Laba bersih +${formatIDR(estNetProfit)} habis tertutup selisih ongkir RajaOngkir -${formatIDR(shippingUndercharge)}.`,
    };
  }

  if (effectiveMarginPct < SAFE_NET_MARGIN_PERCENT) {
    return {
      netRevenue,
      totalCogs,
      estNetProfit,
      marginPct,
      shippingUndercharge,
      effectiveNetProfit,
      effectiveMarginPct,
      isSafe: false,
      safetyLevel: 'THIN',
      statusLabel: `Kurang Aman (Margin Tipis < ${SAFE_NET_MARGIN_PERCENT}%)`,
      shortStatusLabel: 'Margin Tipis (Waspada)',
      detail: `Status: Kurang Aman (Margin Tipis < ${SAFE_NET_MARGIN_PERCENT}%) — Estimasi laba bersih +${formatIDR(estNetProfit)} (${marginPct.toFixed(1)}%).`,
    };
  }

  return {
    netRevenue,
    totalCogs,
    estNetProfit,
    marginPct,
    shippingUndercharge,
    effectiveNetProfit,
    effectiveMarginPct,
    isSafe: true,
    safetyLevel: 'SAFE',
    statusLabel: `Aman (Margin Sehat ≥ ${SAFE_NET_MARGIN_PERCENT}%)`,
    shortStatusLabel: 'Margin Aman',
    detail: `Status: Margin Aman — Estimasi laba bersih +${formatIDR(estNetProfit)} (${marginPct.toFixed(1)}%).`,
  };
}

export interface MarginSupplierAlternativeOption {
  supplierId: string;
  supplierName: string;
  supplierCity: string;
  projectedTotalCogs: number;
  cogsSavings: number;
  projectedNetProfit: number;
  projectedMarginPct: number;
  projectedSafetyLevel: OrderMarginSafetyLevel;
}

export interface MarginRemediationStep {
  stepNumber: number;
  code:
    | 'DIAGNOSE_COST'
    | 'SWITCH_OR_NEGOTIATE_SUPPLIER'
    | 'ADJUST_ECONOMICS'
    | 'CANCEL_OR_CONFIRM_BUYER';
  title: string;
  description: string;
  recommendedActionLabel: string;
}

export interface MarginRemediationPlan {
  isRemediationRequired: boolean;
  isZeroOrNegative: boolean;
  breakEvenGapRp: number;
  safeMarginGapRp: number;
  primaryCauses: string[];
  cheaperSupplierOptions: MarginSupplierAlternativeOption[];
  steps: MarginRemediationStep[];
}

export function buildMarginRemediationPlan(params: {
  order: Order;
  suppliers: Supplier[];
  products: Product[];
}): MarginRemediationPlan {
  const { order, suppliers, products } = params;
  const safety = evaluateOrderMarginSafety(order);
  const isZeroOrNegative = safety.effectiveNetProfit <= 0;
  const isRemediationRequired = safety.safetyLevel !== 'SAFE';

  const breakEvenGapRp =
    safety.effectiveNetProfit <= 0 ? Math.abs(safety.effectiveNetProfit) + 1 : 0;
  const safeTargetNetProfit = Math.ceil((safety.netRevenue * SAFE_NET_MARGIN_PERCENT) / 100);
  const safeMarginGapRp =
    safety.effectiveNetProfit < safeTargetNetProfit
      ? safeTargetNetProfit - safety.effectiveNetProfit
      : 0;

  const primaryCauses: string[] = [];
  if (safety.netRevenue > 0 && order.discount > safety.netRevenue * 0.1) {
    primaryCauses.push(
      `Diskon / potongan pembeli tinggi (${formatIDR(order.discount)}) menekan pendapatan bersih.`
    );
  }
  if (order.subtotal > 0 && safety.totalCogs / order.subtotal >= 0.72) {
    primaryCauses.push(
      `Porsi HPP supplier tinggi (${formatIDR(safety.totalCogs)} atau ${((safety.totalCogs / order.subtotal) * 100).toFixed(0)}% dari harga jual).`
    );
  }
  if (order.adCostAttributed > Math.max(0, safety.netRevenue - safety.totalCogs) * 0.35) {
    primaryCauses.push(
      `Alokasi biaya iklan besar (${formatIDR(order.adCostAttributed)}) menggerus laba bersih.`
    );
  }
  if (order.marketplaceFee > 0 && safety.netRevenue > 0 && order.marketplaceFee / safety.netRevenue >= 0.08) {
    primaryCauses.push(
      `Biaya komisi kanal ${order.channelType} sebesar ${formatIDR(order.marketplaceFee)} cukup signifikan.`
    );
  }
  if (safety.shippingUndercharge > 0) {
    primaryCauses.push(
      `Tarif ongkir tertagih kurang ${formatIDR(safety.shippingUndercharge)} dibanding tarif riil RajaOngkir.`
    );
  }
  if (primaryCauses.length === 0 && isRemediationRequired) {
    primaryCauses.push(
      'Kombinasi HPP, komisi kanal, diskon, dan biaya iklan membuat margin bersih belum mencapai standar aman ≥ 10%.'
    );
  }

  const currentSupplierIds = new Set(order.items.map((i) => i.supplierId));
  const candidateSuppliers = suppliers.filter(
    (s) =>
      s.businessId === order.businessId &&
      s.status === 'ACTIVE' &&
      !currentSupplierIds.has(s.id)
  );

  const cheaperSupplierOptions: MarginSupplierAlternativeOption[] = [];
  for (const sup of candidateSuppliers) {
    let hasAllOrAnyLink = false;
    const projectedTotalCogs = order.items.reduce((sum, item) => {
      const prod = products.find((p) => p.id === item.productId);
      const link = prod?.supplierLinks.find((l) => l.supplierId === sup.id);
      if (link) hasAllOrAnyLink = true;
      const unitCost = link ? link.purchasePrice : item.purchaseCost;
      return sum + unitCost * item.quantity;
    }, 0);

    const cogsSavings = safety.totalCogs - projectedTotalCogs;
    if (hasAllOrAnyLink && cogsSavings > 0) {
      const projectedNetProfit = safety.estNetProfit + cogsSavings;
      const projectedEffective = projectedNetProfit - safety.shippingUndercharge;
      const projectedMarginPct =
        safety.netRevenue > 0 ? (projectedNetProfit / safety.netRevenue) * 100 : 0;
      const projectedEffectivePct =
        safety.netRevenue > 0 ? (projectedEffective / safety.netRevenue) * 100 : 0;

      const projectedSafetyLevel: OrderMarginSafetyLevel =
        projectedNetProfit <= 0 || projectedEffective <= 0
          ? 'UNSAFE'
          : projectedEffectivePct < SAFE_NET_MARGIN_PERCENT
            ? 'THIN'
            : 'SAFE';

      cheaperSupplierOptions.push({
        supplierId: sup.id,
        supplierName: sup.name,
        supplierCity: sup.city,
        projectedTotalCogs,
        cogsSavings,
        projectedNetProfit,
        projectedMarginPct,
        projectedSafetyLevel,
      });
    }
  }
  cheaperSupplierOptions.sort((a, b) => b.cogsSavings - a.cogsSavings);

  const steps: MarginRemediationStep[] = isRemediationRequired
    ? [
        {
          stepNumber: 1,
          code: 'DIAGNOSE_COST',
          title: 'Identifikasi Kebocoran Margin & Target Perbaikan',
          description:
            breakEvenGapRp > 0
              ? `Order butuh perbaikan minimal ${formatIDR(breakEvenGapRp)} agar tidak rugi (> Rp 0) dan ${formatIDR(safeMarginGapRp)} untuk mencapai margin aman ≥ ${SAFE_NET_MARGIN_PERCENT}%.`
              : `Order masih profit tipis (${safety.marginPct.toFixed(1)}%). Butuh tambahan ${formatIDR(safeMarginGapRp)} untuk mencapai standar aman ≥ ${SAFE_NET_MARGIN_PERCENT}%.`,
          recommendedActionLabel: 'Periksa komponen HPP, diskon, iklan, dan ongkir',
        },
        {
          stepNumber: 2,
          code: 'SWITCH_OR_NEGOTIATE_SUPPLIER',
          title: 'Alihkan ke Supplier Lebih Murah atau Negosiasi HPP (WA)',
          description:
            cheaperSupplierOptions.length > 0
              ? `Tersedia ${cheaperSupplierOptions.length} supplier alternatif dengan potensi hemat HPP hingga ${formatIDR(cheaperSupplierOptions[0].cogsSavings)}. Anda juga bisa menegosiasikan diskon grosir ke supplier aktif via WhatsApp.`
              : 'Belum ada supplier cadangan yang lebih murah di katalog. Hubungi supplier aktif via WhatsApp untuk negosiasi harga beli (HPP) atau paket bundling.',
          recommendedActionLabel:
            cheaperSupplierOptions.length > 0
              ? `Alihkan ke ${cheaperSupplierOptions[0].supplierName}`
              : 'Negosiasi HPP via WA Supplier',
        },
        {
          stepNumber: 3,
          code: 'ADJUST_ECONOMICS',
          title: 'Koreksi Diskon, Biaya Iklan, Selisih Ongkir, atau Harga Jual',
          description:
            safety.shippingUndercharge > 0
              ? `Samakan ongkir tagihan dengan tarif RajaOngkir (tutup kekurangan ${formatIDR(safety.shippingUndercharge)}), kurangi diskon/alokasi iklan, atau perbarui HPP hasil negosiasi agar estimasi laba bersih kembali positif.`
              : 'Evaluasi ulang diskon promo, alokasi biaya iklan per unit, fee kanal, atau perbarui HPP/harga jual setelah dikonfirmasi dengan supplier/pembeli.',
          recommendedActionLabel: 'Terapkan Penyesuaian Ekonomi Order',
        },
        {
          stepNumber: 4,
          code: 'CANCEL_OR_CONFIRM_BUYER',
          title: 'Konfirmasi Ulang Pembeli atau Batalkan Pesanan Defisit',
          description:
            'Jika koreksi harga atau ongkir tidak disetujui pembeli dan pesanan tetap menghasilkan margin ≤ Rp 0, sampaikan pembatalan sopan via WhatsApp lalu batalkan pesanan agar toko tidak menanggung kerugian.',
          recommendedActionLabel:
            isZeroOrNegative ? 'Kabari Pembeli / Batalkan Pesanan' : 'Konfirmasi ke Pembeli (WA)',
        },
      ]
    : [];

  return {
    isRemediationRequired,
    isZeroOrNegative,
    breakEvenGapRp,
    safeMarginGapRp,
    primaryCauses,
    cheaperSupplierOptions,
    steps,
  };
}

export function evaluateOrderVerificationChecks(params: {
  order: Order;
  allBusinessOrders: Order[];
  customer?: Customer;
  suppliers: Supplier[];
  products: Product[];
  nowMs?: number;
}): VerificationCheckAudit[] {
  const { order, allBusinessOrders, customer, suppliers, products, nowMs = Date.now() } = params;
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
  } else if (isSupplierStockConfirmationExpired(order, nowMs)) {
    stockPassed = false;
    stockNotes.push(
      'Konfirmasi stok supplier sudah kedaluwarsa (> 4 jam). Wajib cek ulang stok via WA sebelum rilis PO.'
    );
  } else {
    const remainingMins = getStockExpiryRemainingMinutes(order, nowMs);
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
            `${sup?.name || 'Supplier'} dikonfirmasi READY via WA (${evidence.supplier_stock?.evidenceRef})${
              remainingMins !== null && remainingMins > 0 ? ` · berlaku ${remainingMins} mnt` : ''
            }`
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
  const marginSafety = evaluateOrderMarginSafety(order);
  const marginPassed = marginSafety.estNetProfit > 0;
  const marginDetail = marginSafety.detail;

  return [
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
    {
      key: 'payment',
      label: 'Validasi Pembayaran & Risiko COD',
      description: 'Pastikan status dana masuk atau konfirmasi order COD sebelum kunci stok.',
      autoPassed: isPaid,
      auditDetail: paymentDetail,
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
