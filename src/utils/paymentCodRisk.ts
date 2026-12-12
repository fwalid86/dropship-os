import {
  ChannelType,
  Customer,
  Order,
  OrderPaymentMethod,
} from '../types/domain';
import { detectDuplicateOrder } from './businessLogic';
import { formatIDR } from './formatters';

export type PaymentPath = 'PREPAID_AUTO' | 'MANUAL_TRANSFER' | 'COD';
export type CodRiskLevel = 'LOW' | 'MEDIUM' | 'HIGH';
export type RecommendedPaymentAction =
  | 'APPROVE_TO_PO'
  | 'MANUAL_MUTATION_CHECK'
  | 'WA_DOUBLE_CONFIRM'
  | 'REQUIRE_DP_OR_PREPAID';

export type FlowNodeId =
  | 'order_in'
  | 'classify_payment'
  | 'auto_gateway'
  | 'manual_mutation'
  | 'payment_hold'
  | 'cod_scoring'
  | 'cod_low'
  | 'cod_medium'
  | 'cod_high'
  | 'require_dp'
  | 'release_po'
  | 'cod_monitoring'
  | 'cancel_safe';

export interface PaymentMethodMeta {
  key: OrderPaymentMethod;
  label: string;
  shortLabel: string;
  path: PaymentPath;
  feePercent: number;
  verificationType: string;
  description: string;
}

export const PAYMENT_METHOD_META: Record<OrderPaymentMethod, PaymentMethodMeta> = {
  MARKETPLACE_ESCROW: {
    key: 'MARKETPLACE_ESCROW',
    label: 'Escrow Marketplace',
    shortLabel: 'Escrow',
    path: 'PREPAID_AUTO',
    feePercent: 0,
    verificationType: 'Otomatis via Webhook Kanal',
    description: 'Dana pembeli ditahan aman oleh platform hingga pesanan diterima.',
  },
  VIRTUAL_ACCOUNT: {
    key: 'VIRTUAL_ACCOUNT',
    label: 'Virtual Account',
    shortLabel: 'VA',
    path: 'PREPAID_AUTO',
    feePercent: 0,
    verificationType: 'Otomatis via Payment Gateway',
    description: 'Konfirmasi instan setelah nomor VA dibayar tanpa cek mutasi manual.',
  },
  QRIS_EWALLET: {
    key: 'QRIS_EWALLET',
    label: 'QRIS / E-Wallet',
    shortLabel: 'QRIS',
    path: 'PREPAID_AUTO',
    feePercent: 0.7,
    verificationType: 'Otomatis Real-time',
    description: 'Cocok untuk konversi cepat dari WhatsApp & website dengan biaya rendah.',
  },
  TRANSFER_BANK: {
    key: 'TRANSFER_BANK',
    label: 'Transfer Bank Manual',
    shortLabel: 'Transfer',
    path: 'MANUAL_TRANSFER',
    feePercent: 0,
    verificationType: 'Rekonsiliasi Mutasi & Kode Unik',
    description: 'Wajib validasi mutasi rekening asli untuk mencegah bukti transfer palsu.',
  },
  COD: {
    key: 'COD',
    label: 'COD (Bayar di Tempat)',
    shortLabel: 'COD',
    path: 'COD',
    feePercent: 3.5,
    verificationType: 'Skoring Risiko & Konfirmasi WA',
    description: 'Rawan RTS (Return to Sender) bila alamat tidak jelas atau pembeli tidak siap bayar.',
  },
};

export const PAYMENT_METHOD_LIST: OrderPaymentMethod[] = [
  'MARKETPLACE_ESCROW',
  'VIRTUAL_ACCOUNT',
  'QRIS_EWALLET',
  'TRANSFER_BANK',
  'COD',
];

export const COD_RISK_LEVEL_META: Record<
  CodRiskLevel,
  { label: string; rangeText: string; textClass: string; bgClass: string; borderClass: string }
> = {
  LOW: {
    label: 'Rendah',
    rangeText: '0–29 poin',
    textClass: 'text-emerald-700 dark:text-emerald-400',
    bgClass: 'bg-emerald-500/10',
    borderClass: 'border-emerald-500/30',
  },
  MEDIUM: {
    label: 'Sedang',
    rangeText: '30–59 poin',
    textClass: 'text-amber-700 dark:text-amber-400',
    bgClass: 'bg-amber-500/10',
    borderClass: 'border-amber-500/30',
  },
  HIGH: {
    label: 'Tinggi',
    rangeText: '60–100 poin',
    textClass: 'text-red-700 dark:text-red-400',
    bgClass: 'bg-red-500/10',
    borderClass: 'border-red-500/30',
  },
};

export function inferOrderPaymentMethod(order: Pick<Order, 'paymentMethod' | 'channelType' | 'paymentStatus'>): OrderPaymentMethod {
  if (order.paymentMethod) {
    return order.paymentMethod;
  }
  if (order.paymentStatus === 'UNPAID') {
    return 'COD';
  }
  if (order.channelType === 'WhatsApp' || order.channelType === 'Manual Sales') {
    return order.paymentStatus === 'PENDING' ? 'TRANSFER_BANK' : 'QRIS_EWALLET';
  }
  if (order.channelType === 'Website') {
    return 'VIRTUAL_ACCOUNT';
  }
  return 'MARKETPLACE_ESCROW';
}

export interface RiskFactorResult {
  id: 'customer_history' | 'address_validity' | 'order_value' | 'duplicate_order' | 'channel_risk' | 'courier_zone';
  label: string;
  points: number;
  maxPoints: number;
  triggered: boolean;
  evidence: string;
  mitigation: string;
}

export interface CodRiskInput {
  paymentMethod: OrderPaymentMethod;
  paymentStatus: Order['paymentStatus'];
  totalOrderValue: number;
  shippingFeeCharged: number;
  adCostAttributed: number;
  channelType: ChannelType;
  customerSegment: Customer['segment'];
  unresolvedComplaintsCount: number;
  pastReturnedOrdersCount: number;
  shippingAddress: string;
  shippingProvider: string;
  isDuplicate24h: boolean;
  codVerifiedAt?: string;
  downPaymentAmount?: number;
  orderNumber?: string;
  customerName?: string;
  productSummary?: string;
}

export interface PaymentAndCodRiskEvaluation {
  paymentMethod: OrderPaymentMethod;
  paymentPath: PaymentPath;
  riskScore: number;
  riskLevel: CodRiskLevel;
  riskFactors: RiskFactorResult[];
  recommendedAction: RecommendedPaymentAction;
  recommendedActionLabel: string;
  recommendedActionSummary: string;
  estimatedCodFee: number;
  estimatedRtsShippingLoss: number;
  estimatedTotalRtsExposure: number;
  recommendedDpAmount: number;
  breakEvenDeliveryRatePercent: number;
  flowNodeId: FlowNodeId;
  activePathNodes: FlowNodeId[];
  waConfirmationScript: string;
}

export function getCodRiskLevel(score: number): CodRiskLevel {
  if (score >= 60) return 'HIGH';
  if (score >= 30) return 'MEDIUM';
  return 'LOW';
}

export function calculateCodRiskScoreAndFactors(input: CodRiskInput): {
  score: number;
  factors: RiskFactorResult[];
} {
  const factors: RiskFactorResult[] = [];

  // 1. Customer history & RTS / complaints (max 30)
  let custPoints = 0;
  let custEvidence = `Segmen ${input.customerSegment}, tidak ada komplain aktif atau retur sebelumnya.`;
  if (input.customerSegment === 'AT_RISK') {
    custPoints += 20;
    custEvidence = 'Pelanggan masuk segmen AT_RISK.';
  } else if (input.customerSegment === 'NEW') {
    custPoints += 8;
    custEvidence = 'Pelanggan baru (belum ada rekam jejak transaksi selesai).';
  }
  if (input.unresolvedComplaintsCount > 0) {
    custPoints += Math.min(10, input.unresolvedComplaintsCount * 5);
    custEvidence = `${custEvidence} Ada ${input.unresolvedComplaintsCount} komplain belum tuntas.`;
  }
  if (input.pastReturnedOrdersCount > 0) {
    custPoints += Math.min(15, input.pastReturnedOrdersCount * 10);
    custEvidence = `${custEvidence} Riwayat ${input.pastReturnedOrdersCount} pesanan retur/gagal kirim.`;
  }
  custPoints = Math.min(30, custPoints);
  factors.push({
    id: 'customer_history',
    label: 'Riwayat Pelanggan & RTS',
    points: custPoints,
    maxPoints: 30,
    triggered: custPoints >= 8,
    evidence: custEvidence,
    mitigation: 'Wajibkan DP minimal 25%–30% atau ubah ke pembayaran non-COD untuk akun berisiko.',
  });

  // 2. Address completeness (max 20)
  const trimmedAddr = input.shippingAddress.trim();
  const hasDetailKeyword = /(jl\.|jalan|rt|rw|no\.|blok|perum|kec\.|kel\.|gg\.|gang|kp\.)/i.test(trimmedAddr);
  let addrPoints = 0;
  let addrEvidence = `Alamat lengkap (${trimmedAddr.length} karakter) dengan detail lokasi jelas.`;
  if (trimmedAddr.length < 15) {
    addrPoints = 20;
    addrEvidence = `Alamat terlalu singkat (${trimmedAddr.length} karakter) tanpa nama jalan/patokan.`;
  } else if (trimmedAddr.length < 28 || !hasDetailKeyword) {
    addrPoints = 12;
    addrEvidence = `Alamat kurang spesifik (${trimmedAddr.length} karakter) — perlu patokan/RT-RW.`;
  }
  factors.push({
    id: 'address_validity',
    label: 'Kelengkapan Alamat & Patokan',
    points: addrPoints,
    maxPoints: 20,
    triggered: addrPoints > 0,
    evidence: addrEvidence,
    mitigation: 'Minta share lokasi atau patokan rumah/warna pagar sebelum cetak resi.',
  });

  // 3. COD Order value exposure (max 20)
  let valPoints = 0;
  let valEvidence = `Nominal order ${formatIDR(input.totalOrderValue)} masih dalam batas aman COD.`;
  if (input.totalOrderValue >= 500_000) {
    valPoints = 20;
    valEvidence = `Nominal tinggi (${formatIDR(input.totalOrderValue)} ≥ Rp 500.000) rawan pembeli belum siap uang tunai.`;
  } else if (input.totalOrderValue >= 300_000) {
    valPoints = 12;
    valEvidence = `Nominal menengah (${formatIDR(input.totalOrderValue)} ≥ Rp 300.000).`;
  }
  factors.push({
    id: 'order_value',
    label: 'Nilai Tagihan COD',
    points: valPoints,
    maxPoints: 20,
    triggered: valPoints > 0,
    evidence: valEvidence,
    mitigation: 'Terapkan batas plafon COD atau minta DP ongkir PP untuk order ≥ Rp 500.000.',
  });

  // 4. Duplicate order 24h (max 15)
  const dupPoints = input.isDuplicate24h ? 15 : 0;
  factors.push({
    id: 'duplicate_order',
    label: 'Deteksi Pesanan Ganda (24 Jam)',
    points: dupPoints,
    maxPoints: 15,
    triggered: input.isDuplicate24h,
    evidence: input.isDuplicate24h
      ? 'Terdeteksi order dengan produk & pelanggan sama dalam 24 jam terakhir.'
      : 'Tidak ada indikasi order ganda dalam 24 jam terakhir.',
    mitigation: 'Konfirmasi apakah pembeli sengaja memesan ganda atau salah klik checkout.',
  });

  // 5. Acquisition channel risk (max 10)
  let chanPoints = 0;
  let chanEvidence = `Kanal ${input.channelType} memiliki proteksi akun pembeli.`;
  if (input.channelType === 'WhatsApp' || input.channelType === 'Manual Sales') {
    chanPoints = 10;
    chanEvidence = `Kanal ${input.channelType} tanpa proteksi escrow/riwayat akun platform.`;
  } else if (input.channelType === 'Website') {
    chanPoints = 8;
    chanEvidence = 'Order langsung dari Website tanpa sistem verifikasi akun marketplace.';
  } else if (input.channelType === 'TikTok Shop') {
    chanPoints = 4;
    chanEvidence = 'Transaksi impulsif media sosial memiliki tingkat pembatalan/RTS sedikit lebih tinggi.';
  }
  factors.push({
    id: 'channel_risk',
    label: 'Risiko Kanal Akuisisi',
    points: chanPoints,
    maxPoints: 10,
    triggered: chanPoints > 0,
    evidence: chanEvidence,
    mitigation: 'Berikan insentif kecil (diskon Rp 5.000–Rp 10.000) untuk mendorong bayar QRIS/Transfer.',
  });

  // 6. Courier & zone COD readiness (max 5)
  const hasCourier = input.shippingProvider.trim().length >= 2;
  const courierPoints = hasCourier ? 0 : 5;
  factors.push({
    id: 'courier_zone',
    label: 'Kesiapan Ekspedisi COD',
    points: courierPoints,
    maxPoints: 5,
    triggered: courierPoints > 0,
    evidence: hasCourier
      ? `Kurir ${input.shippingProvider} aktif untuk pengiriman.`
      : 'Ekspedisi belum dipilih atau area COD belum dikonfirmasi.',
    mitigation: 'Pilih ekspedisi dengan cakupan COD & SLA retur terbaik di kota tujuan.',
  });

  const totalScore = Math.min(100, factors.reduce((sum, f) => sum + f.points, 0));
  return { score: totalScore, factors };
}

export function buildWaConfirmationScript(params: {
  customerName: string;
  orderNumber: string;
  totalOrderValue: number;
  productSummary: string;
  paymentPath: PaymentPath;
  riskLevel: CodRiskLevel;
  recommendedDpAmount: number;
}): string {
  const {
    customerName,
    orderNumber,
    totalOrderValue,
    productSummary,
    paymentPath,
    riskLevel,
    recommendedDpAmount,
  } = params;
  const amountStr = formatIDR(totalOrderValue);
  const dpStr = formatIDR(recommendedDpAmount);

  if (paymentPath === 'MANUAL_TRANSFER') {
    return `Halo Kak ${customerName}, terima kasih sudah memesan ${productSummary} (${orderNumber}) sebesar ${amountStr}. Mohon kirimkan bukti transfer beserta nominal kode unik agar tim kami bisa segera memvalidasi mutasi dan memproses pengiriman hari ini.`;
  }

  if (paymentPath === 'PREPAID_AUTO') {
    return `Halo Kak ${customerName}, pembayaran untuk pesanan ${orderNumber} (${productSummary} · ${amountStr}) telah terverifikasi otomatis. Pesanan Anda segera kami teruskan ke gudang supplier untuk dikemas.`;
  }

  if (riskLevel === 'HIGH') {
    return `Halo Kak ${customerName}, terima kasih atas pesanan ${orderNumber} (${productSummary}, total ${amountStr}). Untuk pesanan COD bernilai tinggi / konfirmasi ekstra, kami memerlukan DP keamanan sebesar ${dpStr} via QRIS/Transfer (sisa ${formatIDR(Math.max(0, totalOrderValue - recommendedDpAmount))} dibayar tunai ke kurir) atau beralih ke pembayaran penuh agar bebas biaya COD. Balas SETUJU untuk melanjutkan ya Kak.`;
  }

  if (riskLevel === 'MEDIUM') {
    return `Halo Kak ${customerName}, kami ingin konfirmasi pesanan COD ${orderNumber} (${productSummary}) dengan total bayar di tempat ${amountStr}. Mohon balas dengan: (1) Patokan alamat lengkap/warna pagar, dan (2) Konfirmasi SIAP TERIMA agar paket segera kami serahkan ke kurir.`;
  }

  return `Halo Kak ${customerName}, pesanan COD ${orderNumber} (${productSummary} · ${amountStr}) sudah siap kami proses. Mohon pastikan nomor ini aktif saat kurir menghubungi dan uang pas tersedia. Terima kasih!`;
}

export function evaluatePaymentAndCodRisk(input: CodRiskInput): PaymentAndCodRiskEvaluation {
  const meta = PAYMENT_METHOD_META[input.paymentMethod];
  const paymentPath = meta.path;
  const estimatedCodFee =
    paymentPath === 'COD' ? Math.round((input.totalOrderValue * meta.feePercent) / 100) : 0;

  // Estimate roundtrip shipping loss + packaging/handling/ad cost exposure if RTS occurs
  const shippingOneWay = Math.max(10_000, input.shippingFeeCharged || 15_000);
  const estimatedRtsShippingLoss = shippingOneWay * 2;
  const estimatedTotalRtsExposure =
    paymentPath === 'COD'
      ? Math.max(0, estimatedRtsShippingLoss + Math.max(0, input.adCostAttributed) - (input.downPaymentAmount || 0))
      : 0;

  // Suggested DP covers roundtrip shipping + 20% safety buffer, minimum 25% of order value
  const rawDp = Math.max(
    Math.round(input.totalOrderValue * 0.25),
    estimatedRtsShippingLoss
  );
  const recommendedDpAmount = Math.min(input.totalOrderValue, Math.ceil(rawDp / 5_000) * 5_000);

  // Break-even delivery rate assuming avg net contribution of ~30% of order value before RTS loss
  const estContribution = Math.max(1, input.totalOrderValue * 0.3 - estimatedCodFee);
  const breakEvenDeliveryRatePercent =
    paymentPath === 'COD'
      ? Math.min(
          98,
          Math.max(
            50,
            Math.round((estimatedTotalRtsExposure / (estimatedTotalRtsExposure + estContribution)) * 100)
          )
        )
      : 0;

  // Calculate COD risk factors (still computed for transparency, zeroed on prepaid risk decision)
  const { score: rawScore, factors } = calculateCodRiskScoreAndFactors(input);
  const isPaidAlready = input.paymentStatus === 'PAID';
  const riskScore = paymentPath === 'COD' && !isPaidAlready ? rawScore : 0;
  const riskLevel = getCodRiskLevel(riskScore);

  let recommendedAction: RecommendedPaymentAction = 'APPROVE_TO_PO';
  let recommendedActionLabel = 'Rilis ke Fulfillment / PO';
  let recommendedActionSummary = 'Pembayaran aman, pesanan dapat diteruskan ke supplier.';
  let flowNodeId: FlowNodeId = 'release_po';
  let activePathNodes: FlowNodeId[] = ['order_in', 'classify_payment'];

  if (paymentPath === 'PREPAID_AUTO') {
    activePathNodes.push('auto_gateway');
    if (isPaidAlready) {
      flowNodeId = 'release_po';
      activePathNodes.push('release_po');
      recommendedAction = 'APPROVE_TO_PO';
      recommendedActionLabel = 'Lolos Otomatis -> Rilis PO';
      recommendedActionSummary = 'Dana terverifikasi otomatis melalui escrow/payment gateway.';
    } else {
      flowNodeId = 'payment_hold';
      activePathNodes.push('payment_hold');
      recommendedAction = 'MANUAL_MUTATION_CHECK';
      recommendedActionLabel = 'Tahan Order (Menunggu Gateway)';
      recommendedActionSummary = 'Jangan terbitkan PO sebelum status pembayaran berubah menjadi PAID.';
    }
  } else if (paymentPath === 'MANUAL_TRANSFER') {
    activePathNodes.push('manual_mutation');
    if (isPaidAlready) {
      flowNodeId = 'release_po';
      activePathNodes.push('release_po');
      recommendedAction = 'APPROVE_TO_PO';
      recommendedActionLabel = 'Mutasi Cocok -> Rilis PO';
      recommendedActionSummary = 'Transfer telah terkonfirmasi pada mutasi bank.';
    } else {
      flowNodeId = 'manual_mutation';
      activePathNodes.push('payment_hold');
      recommendedAction = 'MANUAL_MUTATION_CHECK';
      recommendedActionLabel = 'Cek Mutasi Bank & Kode Unik';
      recommendedActionSummary =
        'Verifikasi mutasi rekening asli (hindari screenshot editan) sebelum kunci stok.';
    }
  } else {
    // COD Path
    activePathNodes.push('cod_scoring');
    if (isPaidAlready || Boolean(input.codVerifiedAt) || (input.downPaymentAmount || 0) >= recommendedDpAmount) {
      flowNodeId = 'cod_monitoring';
      activePathNodes.push(
        riskLevel === 'HIGH' ? 'cod_high' : riskLevel === 'MEDIUM' ? 'cod_medium' : 'cod_low',
        'release_po',
        'cod_monitoring'
      );
      recommendedAction = 'APPROVE_TO_PO';
      recommendedActionLabel = isPaidAlready
        ? 'Berhasil Dialihkan ke Lunas'
        : 'COD Terverifikasi -> Pantau RTS';
      recommendedActionSummary = isPaidAlready
        ? 'Pembeli sudah melunasi pembayaran sebelum pengiriman.'
        : 'Verifikasi COD/DP tercatat. Lanjutkan PO & pantau pengiriman kurir hingga remittance cair.';
    } else if (riskLevel === 'HIGH') {
      flowNodeId = 'require_dp';
      activePathNodes.push('cod_high', 'require_dp');
      recommendedAction = 'REQUIRE_DP_OR_PREPAID';
      recommendedActionLabel = `Wajib DP ${formatIDR(recommendedDpAmount)} / Ubah Non-COD`;
      recommendedActionSummary =
        'Risiko RTS tinggi. Tahan PO hingga pembeli membayar DP ongkir PP atau beralih ke QRIS/Transfer.';
    } else if (riskLevel === 'MEDIUM') {
      flowNodeId = 'cod_medium';
      activePathNodes.push('cod_medium');
      recommendedAction = 'WA_DOUBLE_CONFIRM';
      recommendedActionLabel = 'Wajib Konfirmasi WA / Telepon CS';
      recommendedActionSummary =
        'Kirim template konfirmasi alamat patokan dan kesiapan uang tunai sebelum menerbitkan PO.';
    } else {
      flowNodeId = 'cod_low';
      activePathNodes.push('cod_low', 'release_po');
      recommendedAction = 'APPROVE_TO_PO';
      recommendedActionLabel = 'Auto-Approve COD -> Kirim Notifikasi WA';
      recommendedActionSummary =
        'Skor risiko rendah. Kirim pengingat singkat via WA dan proses pesanan ke supplier.';
    }
  }

  const waConfirmationScript = buildWaConfirmationScript({
    customerName: input.customerName || 'Pelanggan',
    orderNumber: input.orderNumber || 'ORD-SIMULASI',
    totalOrderValue: input.totalOrderValue,
    productSummary: input.productSummary || 'pesanan Anda',
    paymentPath,
    riskLevel,
    recommendedDpAmount,
  });

  return {
    paymentMethod: input.paymentMethod,
    paymentPath,
    riskScore,
    riskLevel,
    riskFactors: factors,
    recommendedAction,
    recommendedActionLabel,
    recommendedActionSummary,
    estimatedCodFee,
    estimatedRtsShippingLoss,
    estimatedTotalRtsExposure,
    recommendedDpAmount,
    breakEvenDeliveryRatePercent,
    flowNodeId,
    activePathNodes,
    waConfirmationScript,
  };
}

export function evaluateOrderPaymentCodRisk(params: {
  order: Order;
  allBusinessOrders: Order[];
  customer?: Customer;
}): PaymentAndCodRiskEvaluation {
  const { order, allBusinessOrders, customer } = params;
  const paymentMethod = inferOrderPaymentMethod(order);

  const otherOrders = allBusinessOrders.filter((o) => o.id !== order.id);
  const dupOrder = detectDuplicateOrder(
    otherOrders,
    order.customerId,
    order.items.map((i) => i.productId),
    order.orderDate
  );

  const unresolvedComplaintsCount = customer
    ? customer.notes.filter((n) => n.type === 'COMPLAINT' && !n.resolved).length
    : 0;

  const pastReturnedOrdersCount = otherOrders.filter(
    (o) =>
      o.customerId === order.customerId &&
      (o.fulfillmentStatus === 'RETURNED' || o.fulfillmentStatus === 'FAILED DELIVERY')
  ).length;

  const firstItem = order.items[0];
  const productSummary = firstItem
    ? `${firstItem.productName}${order.items.length > 1 ? ` + ${order.items.length - 1} produk` : ''}`
    : 'pesanan Anda';

  const result = evaluatePaymentAndCodRisk({
    paymentMethod,
    paymentStatus: order.paymentStatus,
    totalOrderValue: order.totalOrderValue,
    shippingFeeCharged: order.shippingFeeCharged,
    adCostAttributed: order.adCostAttributed,
    channelType: order.channelType,
    customerSegment: customer?.segment || 'NEW',
    unresolvedComplaintsCount,
    pastReturnedOrdersCount,
    shippingAddress: order.shippingAddress,
    shippingProvider: order.shippingProvider,
    isDuplicate24h: Boolean(dupOrder),
    codVerifiedAt: order.codVerifiedAt,
    downPaymentAmount: order.downPaymentAmount,
    orderNumber: order.orderNumber,
    customerName: order.customerName,
    productSummary,
  });

  // Override visual node for cancelled/returned live orders
  if (order.fulfillmentStatus === 'CANCELLED' || order.fulfillmentStatus === 'REFUNDED') {
    return {
      ...result,
      flowNodeId: 'cancel_safe',
      activePathNodes: Array.from(new Set([...result.activePathNodes, 'cancel_safe'])),
    };
  }
  if (
    paymentMethod === 'COD' &&
    (order.fulfillmentStatus === 'SHIPPED' ||
      order.fulfillmentStatus === 'FAILED DELIVERY' ||
      order.fulfillmentStatus === 'RETURNED' ||
      order.fulfillmentStatus === 'DELIVERED' ||
      order.fulfillmentStatus === 'COMPLETED')
  ) {
    return {
      ...result,
      flowNodeId: 'cod_monitoring',
      activePathNodes: Array.from(new Set([...result.activePathNodes, 'release_po', 'cod_monitoring'])),
    };
  }

  return result;
}

export interface FlowNodeSpec {
  id: FlowNodeId;
  stepCode: string;
  title: string;
  shortTitle: string;
  branch: 'shared' | 'non_cod' | 'cod' | 'outcome';
  owner: string;
  sla: string;
  summary: string;
  inputs: string[];
  passCriteria: string;
  failAction: string;
  // Grid coordinates for clean SVG + HTML flowchart rendering
  col: number;
  row: number;
}

export const FLOW_NODES: FlowNodeSpec[] = [
  {
    id: 'order_in',
    stepCode: '01',
    title: 'Pesanan Masuk',
    shortTitle: 'Order Masuk',
    branch: 'shared',
    owner: 'Sistem / Admin',
    sla: 'Instan',
    summary: 'Semua pesanan dari Marketplace, Website, WhatsApp, dan Input Manual masuk ke tahap antrean verifikasi.',
    inputs: ['Data item & SKU', 'Total tagihan & ongkir', 'Kanal akuisisi'],
    passCriteria: 'Data pesanan lengkap dan belum berstatus dibatalkan.',
    failAction: 'Kembalikan ke draf atau minta kelengkapan data pembeli.',
    col: 0,
    row: 1,
  },
  {
    id: 'classify_payment',
    stepCode: '02',
    title: 'Klasifikasi Metode Pembayaran',
    shortTitle: 'Cek Metode Bayar',
    branch: 'shared',
    owner: 'Sistem / Admin',
    sla: '< 5 menit',
    summary: 'Memisahkan pesanan menjadi 3 jalur validasi: Pembayaran Otomatis (Escrow/VA/QRIS), Transfer Manual, atau COD.',
    inputs: ['Metode pembayaran order', 'Status pembayaran kanal'],
    passCriteria: 'Jalur verifikasi teridentifikasi secara pasti sebelum stok dikunci.',
    failAction: 'Hubungi pembeli untuk memilih metode pembayaran yang tersedia.',
    col: 1,
    row: 1,
  },
  {
    id: 'auto_gateway',
    stepCode: '3A',
    title: 'Verifikasi Otomatis (Escrow / VA / QRIS)',
    shortTitle: 'Gateway Otomatis',
    branch: 'non_cod',
    owner: 'Sistem / Webhook',
    sla: 'Real-time',
    summary: 'Validasi instan status PAID dari Escrow Marketplace, Virtual Account, atau QRIS tanpa perlu cek mutasi manual.',
    inputs: ['Webhook status PAID', 'ID referensi transaksi'],
    passCriteria: 'Nominal bayar sesuai tagihan dan status dana settled/hold aman.',
    failAction: 'Arahkan ke status Tahan (Menunggu Bayar) hingga pembayaran berhasil.',
    col: 2,
    row: 0,
  },
  {
    id: 'manual_mutation',
    stepCode: '3B',
    title: 'Cek Mutasi Bank & Kode Unik',
    shortTitle: 'Cek Mutasi Manual',
    branch: 'non_cod',
    owner: 'Finance Officer',
    sla: '< 30 menit',
    summary: 'Mencocokkan bukti transfer dengan mutasi rekening bank asli untuk mencegah penipuan screenshot palsu atau editan.',
    inputs: ['Rekening koran / m-Banking', 'Kode unik nominal', 'Nama pengirim'],
    passCriteria: 'Dana benar-benar masuk ke rekening sesuai nominal + kode unik.',
    failAction: 'Tahan order dan kirim permintaan verifikasi ulang kepada pembeli.',
    col: 3,
    row: 0,
  },
  {
    id: 'payment_hold',
    stepCode: 'H1',
    title: 'Tahan Order (Batas 24 Jam)',
    shortTitle: 'Tahan Pembayaran',
    branch: 'non_cod',
    owner: 'CS & Order Admin',
    sla: 'Follow-up 6 & 18 jam',
    summary: 'Pesanan non-COD yang belum lunas ditahan sementara agar stok supplier tidak terkunci sia-sia.',
    inputs: ['Timestamp order masuk', 'Riwayat reminder pembeli'],
    passCriteria: 'Pembeli menyelesaikan pembayaran sebelum batas 24 jam.',
    failAction: 'Batalkan otomatis (Cancel Aman) jika melewati batas waktu.',
    col: 4,
    row: 0,
  },
  {
    id: 'cod_scoring',
    stepCode: '3C',
    title: 'Skoring Risiko COD (6 Faktor)',
    shortTitle: 'Skoring COD',
    branch: 'cod',
    owner: 'Sistem Risk Engine',
    sla: '< 1 menit',
    summary: 'Menghitung skor risiko 0–100 dari riwayat pelanggan/RTS, alamat, nominal tagihan, duplikat 24 jam, kanal, dan kurir.',
    inputs: ['Segmen & riwayat retur', 'Panjang & detail alamat', 'Nominal COD & duplikat'],
    passCriteria: 'Skor dihitung otomatis dan dikelompokkan ke Rendah / Sedang / Tinggi.',
    failAction: 'Eskalasi manual ke Operations Lead jika data pelanggan tidak lengkap.',
    col: 2,
    row: 2,
  },
  {
    id: 'cod_low',
    stepCode: 'C1',
    title: 'Risiko Rendah (0–29): Auto-Approve',
    shortTitle: 'Rendah (0–29)',
    branch: 'cod',
    owner: 'Sistem / Admin',
    sla: '< 15 menit',
    summary: 'Pembeli tepercaya dengan alamat jelas dan nominal aman. Kirim pengingat WhatsApp singkat lalu rilis ke PO.',
    inputs: ['Skor risiko 0–29', 'Template WA standar'],
    passCriteria: 'Notifikasi pengiriman terkirim & nomor pembeli aktif.',
    failAction: 'Naikkan ke verifikasi manual bila nomor tidak terdaftar di WhatsApp.',
    col: 3,
    row: 1,
  },
  {
    id: 'cod_medium',
    stepCode: 'C2',
    title: 'Risiko Sedang (30–59): Konfirmasi WA/Telp',
    shortTitle: 'Sedang (30–59)',
    branch: 'cod',
    owner: 'CS & Order Admin',
    sla: '< 12 jam',
    summary: 'Wajib konfirmasi dua arah via WhatsApp atau telepon: patokan rumah/warna pagar dan kesiapan uang tunai.',
    inputs: ['Skor risiko 30–59', 'Balasan konfirmasi pembeli'],
    passCriteria: 'Pembeli membalas SIAP TERIMA + melengkapi patokan alamat.',
    failAction: 'Tawarkan diskon kecil untuk pindah ke QRIS/Transfer, atau batalkan jika no-respon > 12 jam.',
    col: 3,
    row: 2,
  },
  {
    id: 'cod_high',
    stepCode: 'C3',
    title: 'Risiko Tinggi (60–100): Tahan & Eskalasi',
    shortTitle: 'Tinggi (60–100)',
    branch: 'cod',
    owner: 'Operations Lead',
    sla: '< 6 jam',
    summary: 'Potensi RTS sangat tinggi (akun berisiko, order ganda, atau tagihan besar). COD tanpa jaminan diblokir.',
    inputs: ['Skor risiko 60–100', 'Estimasi rugi ongkir PP'],
    passCriteria: 'Disetujui lanjut hanya jika ada jaminan DP atau beralih ke Prepaid.',
    failAction: 'Jangan kirim barang — batalkan sebelum PO terbit ke supplier.',
    col: 3,
    row: 3,
  },
  {
    id: 'require_dp',
    stepCode: 'M1',
    title: 'Wajib DP Ongkir PP / Alihkan Non-COD',
    shortTitle: 'Wajib DP / Prepaid',
    branch: 'cod',
    owner: 'CS & Finance',
    sla: '< 24 jam',
    summary: 'Minta DP minimal 25% (atau setara ongkir pulang-pergi) via QRIS/Transfer untuk menutup risiko jika paket ditolak.',
    inputs: ['Nominal DP rekomendasi', 'Bukti transfer DP/lunas'],
    passCriteria: 'DP masuk mutasi atau order berubah status menjadi PAID (Prepaid).',
    failAction: 'Batalkan order secara aman (tanpa kerugian ongkir/stok).',
    col: 4,
    row: 3,
  },
  {
    id: 'release_po',
    stepCode: '04',
    title: 'Rilis ke Fulfillment & Terbit PO',
    shortTitle: 'Rilis ke PO',
    branch: 'outcome',
    owner: 'Admin / Supplier',
    sla: 'Cut-off 15.00 WIB',
    summary: 'Pembayaran valid atau risiko COD terkendali. Pesanan lolos cek 5 poin dan siap diterbitkan Purchase Order ke supplier.',
    inputs: ['Checklist verifikasi 5/5', 'Stok supplier aktif'],
    passCriteria: 'PO terbit & gudang supplier memproses packing sesuai label.',
    failAction: 'Pindahkan ke supplier cadangan bila stok kosong.',
    col: 4,
    row: 1,
  },
  {
    id: 'cod_monitoring',
    stepCode: '05',
    title: 'Monitoring Kurir, RTS & Settlement COD',
    shortTitle: 'Pantau RTS & Cair',
    branch: 'outcome',
    owner: 'Operations & Finance',
    sla: 'H+1 s/d H+7',
    summary: 'Pantau pengantaran kurir COD. Jika gagal kirim (FAILED DELIVERY), segera hubungi pembeli. Rekonsiliasi pencairan dana minus fee COD.',
    inputs: ['Nomor resi aktif', 'Laporan remittance ekspedisi'],
    passCriteria: 'Paket diterima (COMPLETED) & dana bersih masuk Buku Besar Kas.',
    failAction: 'Tandai RTS/RETURNED, catat ke riwayat pelanggan (AT_RISK), dan klaim retur ke supplier.',
    col: 5,
    row: 2,
  },
  {
    id: 'cancel_safe',
    stepCode: 'X1',
    title: 'Pembatalan Aman (Sebelum Kirim)',
    shortTitle: 'Batal Aman',
    branch: 'outcome',
    owner: 'CS & Order Admin',
    sla: 'Instan',
    summary: 'Order dibatalkan sebelum PO/barang keluar gudang sehingga tidak menimbulkan rugi ongkos kirim bolak-balik maupun retur.',
    inputs: ['Alasan pembatalan tercatat', 'Log riwayat status'],
    passCriteria: 'Stok tetap utuh dan jika ada DP dilakukan refund tercatat.',
    failAction: 'N/A — status terminal aman.',
    col: 5,
    row: 3,
  },
];

export interface FlowEdgeSpec {
  from: FlowNodeId;
  to: FlowNodeId;
  label?: string;
  branch: 'shared' | 'non_cod' | 'cod' | 'danger';
}

export const FLOW_EDGES: FlowEdgeSpec[] = [
  { from: 'order_in', to: 'classify_payment', branch: 'shared' },
  { from: 'classify_payment', to: 'auto_gateway', label: 'Escrow/VA/QRIS', branch: 'non_cod' },
  { from: 'classify_payment', to: 'manual_mutation', label: 'Transfer Manual', branch: 'non_cod' },
  { from: 'classify_payment', to: 'cod_scoring', label: 'COD', branch: 'cod' },
  { from: 'auto_gateway', to: 'release_po', label: 'PAID', branch: 'non_cod' },
  { from: 'auto_gateway', to: 'payment_hold', label: 'Pending', branch: 'danger' },
  { from: 'manual_mutation', to: 'release_po', label: 'Mutasi Cocok', branch: 'non_cod' },
  { from: 'manual_mutation', to: 'payment_hold', label: 'Belum Masuk', branch: 'danger' },
  { from: 'payment_hold', to: 'cancel_safe', label: '> 24 Jam', branch: 'danger' },
  { from: 'cod_scoring', to: 'cod_low', label: '0–29', branch: 'cod' },
  { from: 'cod_scoring', to: 'cod_medium', label: '30–59', branch: 'cod' },
  { from: 'cod_scoring', to: 'cod_high', label: '60–100', branch: 'danger' },
  { from: 'cod_low', to: 'release_po', label: 'Auto-Lolos', branch: 'cod' },
  { from: 'cod_medium', to: 'release_po', label: 'WA OK', branch: 'cod' },
  { from: 'cod_medium', to: 'cancel_safe', label: 'No Respon', branch: 'danger' },
  { from: 'cod_high', to: 'require_dp', branch: 'danger' },
  { from: 'require_dp', to: 'release_po', label: 'DP / Lunas', branch: 'non_cod' },
  { from: 'require_dp', to: 'cancel_safe', label: 'Menolak', branch: 'danger' },
  { from: 'release_po', to: 'cod_monitoring', label: 'Kirim Resi', branch: 'cod' },
];

export interface CodPortfolioMetrics {
  pendingValidationCount: number;
  activeCodCount: number;
  activeCodValue: number;
  highRiskCodCount: number;
  mediumRiskCodCount: number;
  totalEstimatedRtsExposure: number;
  codRtsRatePercent: number;
  manualTransferPendingCount: number;
}

export function calculateCodPortfolioMetrics(
  orders: Order[],
  evaluations: Map<string, PaymentAndCodRiskEvaluation>
): CodPortfolioMetrics {
  let pendingValidationCount = 0;
  let activeCodCount = 0;
  let activeCodValue = 0;
  let highRiskCodCount = 0;
  let mediumRiskCodCount = 0;
  let totalEstimatedRtsExposure = 0;
  let manualTransferPendingCount = 0;

  let historicalCodOrders = 0;
  let historicalCodRts = 0;

  for (const order of orders) {
    const evalRes = evaluations.get(order.id);
    if (!evalRes) continue;

    const isClosed =
      order.fulfillmentStatus === 'COMPLETED' ||
      order.fulfillmentStatus === 'DELIVERED' ||
      order.fulfillmentStatus === 'CANCELLED' ||
      order.fulfillmentStatus === 'REFUNDED' ||
      order.fulfillmentStatus === 'RETURNED';

    if (evalRes.paymentMethod === 'COD') {
      if (
        order.fulfillmentStatus === 'COMPLETED' ||
        order.fulfillmentStatus === 'DELIVERED' ||
        order.fulfillmentStatus === 'RETURNED' ||
        order.fulfillmentStatus === 'FAILED DELIVERY'
      ) {
        historicalCodOrders += 1;
        if (
          order.fulfillmentStatus === 'RETURNED' ||
          order.fulfillmentStatus === 'FAILED DELIVERY'
        ) {
          historicalCodRts += 1;
        }
      }

      if (!isClosed && order.paymentStatus !== 'PAID') {
        activeCodCount += 1;
        activeCodValue += order.totalOrderValue;
        if (evalRes.riskLevel === 'HIGH' && !order.codVerifiedAt) {
          highRiskCodCount += 1;
        } else if (evalRes.riskLevel === 'MEDIUM' && !order.codVerifiedAt) {
          mediumRiskCodCount += 1;
        }
        totalEstimatedRtsExposure += evalRes.estimatedTotalRtsExposure;
      }
    }

    if (!isClosed && order.paymentStatus !== 'PAID') {
      pendingValidationCount += 1;
      if (evalRes.paymentMethod === 'TRANSFER_BANK') {
        manualTransferPendingCount += 1;
      }
    }
  }

  const codRtsRatePercent =
    historicalCodOrders > 0 ? Math.round((historicalCodRts / historicalCodOrders) * 1000) / 10 : 0;

  return {
    pendingValidationCount,
    activeCodCount,
    activeCodValue,
    highRiskCodCount,
    mediumRiskCodCount,
    totalEstimatedRtsExposure,
    codRtsRatePercent,
    manualTransferPendingCount,
  };
}

export interface SopMatrixRow {
  methodOrTier: string;
  pathLabel: string;
  proofRequired: string;
  slaTarget: string;
  rtsRiskLevel: string;
  releaseCondition: string;
  escalationRule: string;
}

export const PAYMENT_COD_SOP_MATRIX: SopMatrixRow[] = [
  {
    methodOrTier: 'Escrow Marketplace',
    pathLabel: 'Prepaid Otomatis',
    proofRequired: 'Webhook / status order PAID di seller center',
    slaTarget: 'Real-time (< 5 menit)',
    rtsRiskLevel: 'Sangat Rendah',
    releaseCondition: 'Dana ditahan aman oleh platform marketplace',
    escalationRule: 'Jika status pending > 2 jam, sinkronisasi ulang kanal.',
  },
  {
    methodOrTier: 'Virtual Account & QRIS',
    pathLabel: 'Prepaid Otomatis',
    proofRequired: 'Callback sukses dari payment gateway',
    slaTarget: 'Real-time (< 5 menit)',
    rtsRiskLevel: 'Sangat Rendah',
    releaseCondition: 'ID referensi & nominal bayar cocok otomatis',
    escalationRule: 'Jika dana terpotong tapi status pending, eskalasi ke Finance.',
  },
  {
    methodOrTier: 'Transfer Bank Manual',
    pathLabel: 'Rekonsiliasi Manual',
    proofRequired: 'Cek mutasi rekening bank asli + kode unik (bukan screenshot saja)',
    slaTarget: 'Maks. 30 menit (jam kerja)',
    rtsRiskLevel: 'Rendah (rawan bukti palsu)',
    releaseCondition: 'Nominal masuk sesuai tagihan di m-Banking / koran',
    escalationRule: 'Tahan 24 jam jika belum masuk; batalkan otomatis jika expired.',
  },
  {
    methodOrTier: 'COD Risiko Rendah (0–29)',
    pathLabel: 'Jalur COD',
    proofRequired: 'Pengingat WA otomatis terkirim & alamat lengkap',
    slaTarget: 'Maks. 15 menit',
    rtsRiskLevel: 'Rendah',
    releaseCondition: 'Skor < 30 & kurir COD aktif di kecamatan tujuan',
    escalationRule: 'Bila nomor WA tidak aktif, naikkan ke tier Risiko Sedang.',
  },
  {
    methodOrTier: 'COD Risiko Sedang (30–59)',
    pathLabel: 'Jalur COD',
    proofRequired: 'Balasan konfirmasi WA / telepon (patokan + siap tunai)',
    slaTarget: 'Maks. 12 jam',
    rtsRiskLevel: 'Sedang',
    releaseCondition: 'Pembeli membalas SIAP TERIMA & patokan jelas',
    escalationRule: 'No-respon > 12 jam: tawarkan pindah QRIS atau batalkan aman.',
  },
  {
    methodOrTier: 'COD Risiko Tinggi (60–100)',
    pathLabel: 'Jalur COD',
    proofRequired: 'Bukti DP minimal 25% (setara ongkir PP) atau ubah ke Prepaid',
    slaTarget: 'Maks. 6 jam',
    rtsRiskLevel: 'Tinggi (rawan RTS)',
    releaseCondition: 'DP terkonfirmasi mutasi atau status berubah ke PAID',
    escalationRule: 'Dilarang terbit PO tanpa DP. Batalkan aman bila pembeli menolak.',
  },
];
