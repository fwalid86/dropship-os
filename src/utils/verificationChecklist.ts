import {
  Customer,
  Order,
  OrderVerificationChecklist,
  Product,
  Supplier,
  VerificationCheckKey,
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
  const dupCustomerPassed = !dupOrder && unresolvedComplaints === 0 && !isAtRiskCustomer;
  let dupCustomerDetail = 'Tidak ada pesanan ganda dalam 24 jam dan riwayat pelanggan aman.';
  if (dupOrder) {
    dupCustomerDetail = `Terdeteksi potensi duplikat dengan ${dupOrder.orderNumber} dalam 24 jam.`;
  } else if (unresolvedComplaints > 0) {
    dupCustomerDetail = `Pelanggan memiliki ${unresolvedComplaints} catatan komplain aktif.`;
  } else if (isAtRiskCustomer) {
    dupCustomerDetail = 'Pelanggan masuk segmen AT_RISK — konfirmasi ulang sebelum diproses.';
  }

  // 3. Address & Courier
  const addrTrimmed = order.shippingAddress.trim();
  const courierTrimmed = order.shippingProvider.trim();
  const addressPassed = addrTrimmed.length >= 12 && courierTrimmed.length >= 2;
  const addressDetail = addressPassed
    ? `Alamat lengkap (${addrTrimmed.length} karakter) · Kurir ${courierTrimmed}.`
    : 'Alamat pengiriman terlalu singkat atau ekspedisi belum ditentukan.';

  // 4. Supplier Stock & Status
  let stockPassed = order.items.length > 0;
  const stockNotes: string[] = [];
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
      stockPassed = false;
      stockNotes.push(`Stok ${item.sku} sisa ${availableStock} (butuh ${item.quantity})`);
    } else if (typeof availableStock === 'number') {
      stockNotes.push(`${sup?.name || 'Supplier'} siap (${availableStock} stok)`);
    } else {
      stockNotes.push(`${sup?.name || 'Supplier'} tersedia`);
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
