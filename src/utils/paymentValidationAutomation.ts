import {
  Customer,
  Order,
  OrderStatus,
  PaymentAutomationRuleConfig,
  Product,
  Supplier,
  VerificationCheckKey,
} from '../types/domain';
import {
  evaluateOrderPaymentCodRisk,
  FlowNodeId,
  PaymentAndCodRiskEvaluation,
} from './paymentCodRisk';
import {
  evaluateOrderVerificationChecks,
  getAutoPassingCheckKeys,
} from './verificationChecklist';
import { formatIDR } from './formatters';

export const DEFAULT_PAYMENT_AUTOMATION_CONFIG: PaymentAutomationRuleConfig = {
  enabledOnOrderCreate: true,
  autoVerifyPaidPrepaid: true,
  autoApproveLowRiskCod: true,
  autoHoldHighRiskCod: true,
  autoCancelExpiredHold24h: false,
};

export type VerificationProcessKey =
  | 'auto_gateway'
  | 'manual_mutation'
  | 'cod_low'
  | 'cod_medium'
  | 'cod_high'
  | 'payment_hold'
  | 'cod_monitoring';

export interface VerificationProcessMeta {
  key: VerificationProcessKey;
  stepCode: string;
  title: string;
  shortLabel: string;
  pic: string;
  sla: string;
  verificationFocus: string;
  canBatchAutomate: boolean;
  batchButtonLabel?: string;
}

export const VERIFICATION_PROCESS_LIST: VerificationProcessMeta[] = [
  {
    key: 'auto_gateway',
    stepCode: '3A',
    title: 'Gateway Otomatis (Escrow / VA / QRIS)',
    shortLabel: 'Gateway Otomatis',
    pic: 'Sistem / Webhook',
    sla: 'Real-time (< 5 menit)',
    verificationFocus: 'Cocokkan status webhook PAID dan ID referensi transaksi sebelum rilis ke PO.',
    canBatchAutomate: true,
    batchButtonLabel: 'Auto-Verifikasi Semua Gateway PAID',
  },
  {
    key: 'manual_mutation',
    stepCode: '3B',
    title: 'Transfer Bank Manual (Mutasi & Kode Unik)',
    shortLabel: 'Cek Mutasi Bank',
    pic: 'Finance Officer',
    sla: '< 30 menit',
    verificationFocus: 'Verifikasi nominal + kode unik 3 digit pada mutasi rekening asli (bukan screenshot).',
    canBatchAutomate: false,
  },
  {
    key: 'cod_low',
    stepCode: 'C1',
    title: 'COD Risiko Rendah (0–29)',
    shortLabel: 'COD Rendah (0–29)',
    pic: 'Sistem Risk Engine',
    sla: '< 15 menit',
    verificationFocus: 'Auto-approve pembeli dengan riwayat aman, alamat lengkap, dan kurir COD aktif.',
    canBatchAutomate: true,
    batchButtonLabel: 'Auto-Approve Semua COD Rendah',
  },
  {
    key: 'cod_medium',
    stepCode: 'C2',
    title: 'COD Risiko Sedang (30–59 · Konfirmasi WA)',
    shortLabel: 'COD Sedang (30–59)',
    pic: 'CS & Order Admin',
    sla: '< 12 jam',
    verificationFocus: 'Verifikasi balasan SIAP TERIMA serta patokan rumah / warna pagar sebelum kirim.',
    canBatchAutomate: false,
  },
  {
    key: 'cod_high',
    stepCode: 'C3/M1',
    title: 'COD Risiko Tinggi (60–100) & Wajib DP',
    shortLabel: 'COD Tinggi / DP',
    pic: 'Operations Lead & CS',
    sla: '< 6 jam',
    verificationFocus: 'Blokir rilis PO tanpa DP minimal 25% ongkir PP atau pengalihan ke QRIS/Transfer.',
    canBatchAutomate: true,
    batchButtonLabel: 'Kunci & Tahan Semua COD Tinggi',
  },
  {
    key: 'payment_hold',
    stepCode: 'H1',
    title: 'Tahan Pembayaran (> 24 Jam / Pending)',
    shortLabel: 'Tahan > 24 Jam',
    pic: 'CS & Order Admin',
    sla: 'Follow-up 6 & 18 jam',
    verificationFocus: 'Tindak lanjuti order non-COD belum lunas atau batalkan aman jika melewati 24 jam.',
    canBatchAutomate: true,
    batchButtonLabel: 'Batalkan Order Expired > 24 Jam',
  },
  {
    key: 'cod_monitoring',
    stepCode: '05',
    title: 'Monitoring Kurir, RTS & Settlement COD',
    shortLabel: 'Settlement & RTS COD',
    pic: 'Operations & Finance',
    sla: 'H+1 s/d H+7',
    verificationFocus: 'Catat pencairan remittance COD dari ekspedisi ke kas atau tandai paket gagal kirim (RTS).',
    canBatchAutomate: false,
  },
];

export function mapFlowNodeToProcessKey(nodeId: FlowNodeId): VerificationProcessKey {
  switch (nodeId) {
    case 'order_in':
    case 'classify_payment':
    case 'auto_gateway':
      return 'auto_gateway';
    case 'manual_mutation':
      return 'manual_mutation';
    case 'cod_scoring':
    case 'cod_low':
      return 'cod_low';
    case 'cod_medium':
      return 'cod_medium';
    case 'cod_high':
    case 'require_dp':
      return 'cod_high';
    case 'payment_hold':
    case 'cancel_safe':
      return 'payment_hold';
    case 'release_po':
    case 'cod_monitoring':
      return 'cod_monitoring';
  }
}

export function getDeterministicUniqueCode(orderNumber: string): number {
  let hash = 0;
  for (let i = 0; i < orderNumber.length; i += 1) {
    hash = (hash * 31 + orderNumber.charCodeAt(i)) % 899;
  }
  return 101 + hash;
}

export function getOrdersForVerificationProcess(params: {
  processKey: VerificationProcessKey;
  orders: Order[];
  evaluations: Map<string, PaymentAndCodRiskEvaluation>;
  nowIso?: string;
}): Order[] {
  const { processKey, orders, evaluations, nowIso = new Date().toISOString() } = params;
  const nowMs = new Date(nowIso).getTime();

  return orders.filter((order) => {
    const ev = evaluations.get(order.id);
    if (!ev) return false;

    const isClosed =
      order.fulfillmentStatus === 'COMPLETED' ||
      order.fulfillmentStatus === 'CANCELLED' ||
      order.fulfillmentStatus === 'REFUNDED' ||
      order.fulfillmentStatus === 'RETURNED';

    const isPreShipping =
      !isClosed &&
      order.fulfillmentStatus !== 'SHIPPED' &&
      order.fulfillmentStatus !== 'DELIVERED' &&
      order.fulfillmentStatus !== 'FAILED DELIVERY';

    const ageHours = Math.max(0, (nowMs - new Date(order.orderDate).getTime()) / 3_600_000);

    switch (processKey) {
      case 'auto_gateway':
        return (
          ev.paymentPath === 'PREPAID_AUTO' &&
          isPreShipping &&
          (order.fulfillmentStatus === 'NEW' ||
            order.fulfillmentStatus === 'VERIFICATION' ||
            order.paymentStatus !== 'PAID')
        );
      case 'manual_mutation':
        return (
          ev.paymentMethod === 'TRANSFER_BANK' &&
          isPreShipping &&
          (order.paymentStatus !== 'PAID' ||
            order.fulfillmentStatus === 'NEW' ||
            order.fulfillmentStatus === 'VERIFICATION')
        );
      case 'cod_low':
        return (
          ev.paymentPath === 'COD' &&
          ev.riskLevel === 'LOW' &&
          isPreShipping &&
          order.paymentStatus !== 'PAID' &&
          (order.fulfillmentStatus === 'NEW' ||
            order.fulfillmentStatus === 'VERIFICATION' ||
            !order.codVerifiedAt)
        );
      case 'cod_medium':
        return (
          ev.paymentPath === 'COD' &&
          ev.riskLevel === 'MEDIUM' &&
          isPreShipping &&
          order.paymentStatus !== 'PAID' &&
          (!order.codVerifiedAt ||
            order.fulfillmentStatus === 'NEW' ||
            order.fulfillmentStatus === 'VERIFICATION')
        );
      case 'cod_high':
        return (
          ev.paymentPath === 'COD' &&
          ev.riskLevel === 'HIGH' &&
          isPreShipping &&
          order.paymentStatus !== 'PAID' &&
          (!order.codVerifiedAt ||
            order.fulfillmentStatus === 'NEW' ||
            order.fulfillmentStatus === 'VERIFICATION')
        );
      case 'payment_hold':
        return (
          ev.paymentPath !== 'COD' &&
          isPreShipping &&
          order.paymentStatus !== 'PAID' &&
          (ev.flowNodeId === 'payment_hold' || ageHours >= 6)
        );
      case 'cod_monitoring':
        return (
          ev.paymentPath === 'COD' &&
          order.fulfillmentStatus !== 'CANCELLED' &&
          order.fulfillmentStatus !== 'REFUNDED' &&
          (order.fulfillmentStatus === 'SHIPPED' ||
            order.fulfillmentStatus === 'DELIVERED' ||
            order.fulfillmentStatus === 'FAILED DELIVERY' ||
            order.fulfillmentStatus === 'RETURNED' ||
            (order.paymentStatus !== 'PAID' && Boolean(order.codVerifiedAt)))
        );
    }
  });
}

export type AutomationActionKind =
  | 'AUTO_PREPAID_RELEASE'
  | 'AUTO_COD_LOW_APPROVE'
  | 'AUTO_COD_HIGH_HOLD'
  | 'AUTO_HOLD_EXPIRED_CANCEL';

export interface OrderAutomationDecision {
  orderId: string;
  orderNumber: string;
  actionKind: AutomationActionKind;
  nextStatus: OrderStatus;
  intermediateStatus?: OrderStatus;
  markChecks: VerificationCheckKey[];
  setCodVerified: boolean;
  codNote?: string;
  paymentReference?: string;
  historyNote: string;
}

export function evaluateSingleOrderAutomation(params: {
  order: Order;
  allBusinessOrders: Order[];
  customer?: Customer;
  suppliers: Supplier[];
  products: Product[];
  config: PaymentAutomationRuleConfig;
  nowIso?: string;
}): OrderAutomationDecision | null {
  const {
    order,
    allBusinessOrders,
    customer,
    suppliers,
    products,
    config,
    nowIso = new Date().toISOString(),
  } = params;

  // Only automate pre-PO validation stages
  if (
    order.fulfillmentStatus !== 'NEW' &&
    order.fulfillmentStatus !== 'VERIFICATION'
  ) {
    return null;
  }

  const evalRes = evaluateOrderPaymentCodRisk({
    order,
    allBusinessOrders,
    customer,
  });

  const checks = evaluateOrderVerificationChecks({
    order,
    allBusinessOrders,
    customer,
    suppliers,
    products,
  });
  const passingKeys = getAutoPassingCheckKeys(checks);
  const allChecksPass = passingKeys.length === checks.length;

  // 1. Prepaid Auto Gateway (Escrow / VA / QRIS) already PAID
  if (
    evalRes.paymentPath === 'PREPAID_AUTO' &&
    order.paymentStatus === 'PAID' &&
    config.autoVerifyPaidPrepaid
  ) {
    const alreadyChecked = order.verificationChecklist?.payment === true;
    const targetStatus: OrderStatus = allChecksPass ? 'VERIFIED' : 'VERIFICATION';
    if (order.fulfillmentStatus === targetStatus && alreadyChecked) {
      return null;
    }
    return {
      orderId: order.id,
      orderNumber: order.orderNumber,
      actionKind: 'AUTO_PREPAID_RELEASE',
      intermediateStatus:
        order.fulfillmentStatus === 'NEW' && targetStatus === 'VERIFIED'
          ? 'VERIFICATION'
          : undefined,
      nextStatus: targetStatus,
      markChecks: Array.from(new Set<VerificationCheckKey>([...passingKeys, 'payment'])),
      setCodVerified: false,
      paymentReference: order.paymentReference || `GW-AUTO-${order.orderNumber.slice(-4)}`,
      historyNote: allChecksPass
        ? `Otomasi Gateway: Pembayaran ${evalRes.paymentMethod} PAID & 5 cek lulus -> Rilis Terverifikasi`
        : `Otomasi Gateway: Pembayaran ${evalRes.paymentMethod} PAID terverifikasi, masuk tahap cek lanjutan`,
    };
  }

  // 2. Low-Risk COD (score 0-29) Auto-Approve
  if (
    evalRes.paymentPath === 'COD' &&
    evalRes.riskLevel === 'LOW' &&
    config.autoApproveLowRiskCod
  ) {
    // Re-evaluate checks assuming payment is approved via auto COD
    const nonPaymentAllPass = checks
      .filter((c) => c.key !== 'payment')
      .every((c) => c.autoPassed);
    const targetStatus: OrderStatus = nonPaymentAllPass ? 'VERIFIED' : 'VERIFICATION';
    const alreadyApproved =
      Boolean(order.codVerifiedAt) &&
      order.verificationChecklist?.payment === true &&
      order.fulfillmentStatus === targetStatus;
    if (alreadyApproved) {
      return null;
    }

    const nextChecks = Array.from(
      new Set<VerificationCheckKey>([...passingKeys, 'payment'])
    );

    return {
      orderId: order.id,
      orderNumber: order.orderNumber,
      actionKind: 'AUTO_COD_LOW_APPROVE',
      intermediateStatus:
        order.fulfillmentStatus === 'NEW' && targetStatus === 'VERIFIED'
          ? 'VERIFICATION'
          : undefined,
      nextStatus: targetStatus,
      markChecks: nextChecks,
      setCodVerified: true,
      codNote: `Auto-Approve COD (Skor ${evalRes.riskScore}/100 Rendah) + notifikasi WA dikirim.`,
      historyNote: `Otomasi COD Rendah (${evalRes.riskScore}/100): Auto-Approve & log notifikasi WA -> ${targetStatus}`,
    };
  }

  // 3. High-Risk COD (score >= 60) Auto-Hold / Guardrail
  if (
    evalRes.paymentPath === 'COD' &&
    evalRes.riskLevel === 'HIGH' &&
    !order.codVerifiedAt &&
    order.paymentStatus !== 'PAID' &&
    config.autoHoldHighRiskCod
  ) {
    const alreadyFlagged =
      order.fulfillmentStatus === 'VERIFICATION' &&
      order.internalNotes.includes('[AUTO-GUARD COD TINGGI]');
    if (alreadyFlagged) {
      return null;
    }
    return {
      orderId: order.id,
      orderNumber: order.orderNumber,
      actionKind: 'AUTO_COD_HIGH_HOLD',
      nextStatus: 'VERIFICATION',
      markChecks: passingKeys.filter((k) => k !== 'payment'),
      setCodVerified: false,
      historyNote: `[AUTO-GUARD COD TINGGI] Skor ${evalRes.riskScore}/100 — PO ditahan otomatis sampai DP ${formatIDR(evalRes.recommendedDpAmount)} atau ubah non-COD`,
    };
  }

  // 4. Optional Auto-Cancel expired pending Transfer/Prepaid > 24h
  if (
    evalRes.paymentPath !== 'COD' &&
    order.paymentStatus !== 'PAID' &&
    config.autoCancelExpiredHold24h
  ) {
    const ageHours =
      (new Date(nowIso).getTime() - new Date(order.orderDate).getTime()) / 3_600_000;
    if (ageHours >= 24) {
      return {
        orderId: order.id,
        orderNumber: order.orderNumber,
        actionKind: 'AUTO_HOLD_EXPIRED_CANCEL',
        nextStatus: 'CANCELLED',
        markChecks: [],
        setCodVerified: false,
        historyNote: `Otomasi Hold > 24 Jam (${Math.round(ageHours)} jam): Dibatalkan aman otomatis tanpa penguncian stok`,
      };
    }
  }

  return null;
}

export function planBatchPaymentAutomation(params: {
  orders: Order[];
  customers: Customer[];
  suppliers: Supplier[];
  products: Product[];
  config: PaymentAutomationRuleConfig;
  targetProcessKey?: VerificationProcessKey;
  nowIso?: string;
}): OrderAutomationDecision[] {
  const {
    orders,
    customers,
    suppliers,
    products,
    config,
    targetProcessKey,
    nowIso = new Date().toISOString(),
  } = params;
  const customerMap = new Map(customers.map((c) => [c.id, c]));

  const evalMap = new Map<string, PaymentAndCodRiskEvaluation>();
  for (const ord of orders) {
    evalMap.set(
      ord.id,
      evaluateOrderPaymentCodRisk({
        order: ord,
        allBusinessOrders: orders,
        customer: customerMap.get(ord.customerId),
      })
    );
  }

  const candidateIds = targetProcessKey
    ? new Set(
        getOrdersForVerificationProcess({
          processKey: targetProcessKey,
          orders,
          evaluations: evalMap,
          nowIso,
        }).map((o) => o.id)
      )
    : null;

  const decisions: OrderAutomationDecision[] = [];
  for (const order of orders) {
    if (candidateIds && !candidateIds.has(order.id)) continue;
    const dec = evaluateSingleOrderAutomation({
      order,
      allBusinessOrders: orders,
      customer: customerMap.get(order.customerId),
      suppliers,
      products,
      config,
      nowIso,
    });
    if (dec) {
      decisions.push(dec);
    }
  }

  return decisions;
}
