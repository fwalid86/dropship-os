import {
  CommunicationPartyType,
  Conversation,
  Customer,
  Order,
  OrderOperationalActionRecord,
  OrderStatus,
  Product,
  PurchaseOrder,
  Supplier,
  VerificationCheckKey,
  WaIntentCategory,
} from '../types/domain';
import {
  canCancelOrderAtStage,
  canRollbackOrderToStage,
  getAllowedRollbackStages,
  getNextAllowedStatuses,
  getOrderStageOwnerRole,
  getPreviousSequentialStage,
  isTerminalLockedOrderStatus,
  ORDER_WORKFLOW_SEQUENCE,
  OrderProgressPhaseDefinition,
  resolveLastSequentialStage,
} from './businessLogic';
import { normalizeIndonesianPhone } from './communicationTemplates';
import { formatDateID, formatIDR, ORDER_STATUS_META } from './formatters';
import {
  COD_RISK_LEVEL_META,
  evaluateOrderPaymentCodRisk,
  PAYMENT_METHOD_META,
  PaymentAndCodRiskEvaluation,
} from './paymentCodRisk';
import { getDeterministicUniqueCode } from './paymentValidationAutomation';
import {
  formatCustomerSegmentLabel,
  formatPaymentStatusLabel,
  formatPoStatusLabel,
} from './processFlow';
import {
  formatSettlementStatusLabel,
  getStockExpiryRemainingMinutes,
  isSupplierStockConfirmationExpired,
} from './settlementLifecycle';
import {
  calculateOrderWeightGrams,
  evaluateShippingFeeMarginGap,
  findRajaOngkirCity,
} from './rajaongkir';
import {
  buildMarginRemediationPlan,
  countCompletedVerificationChecks,
  evaluateOrderMarginSafety,
  evaluateOrderVerificationChecks,
  getAutoPassingCheckKeys,
  isCheckProcessVerified,
  isVerificationChecklistComplete,
  VERIFICATION_CHECK_KEYS,
  VerificationCheckAudit,
} from './verificationChecklist';

export interface StageOperationalGate {
  id: string;
  label: string;
  satisfied: boolean;
  detail: string;
}

export interface StageWaQuickAction {
  id: string;
  label: string;
  partyType: CommunicationPartyType;
  intent: WaIntentCategory;
  description: string;
}

export type StageStepControlType =
  | 'CONFIRM_ORDER_DATA'
  | 'WA_BUYER_INVOICE'
  | 'WA_SUPPLIER_STOCK'
  | 'VERIFY_PAYMENT_OR_COD'
  | 'AUDIT_DUPLICATE_CUSTOMER'
  | 'AUDIT_ADDRESS_COURIER'
  | 'AUDIT_SUPPLIER_STOCK'
  | 'AUDIT_MARGIN'
  | 'CREATE_PO'
  | 'WA_SEND_PO'
  | 'CONFIRM_SUPPLIER_PO'
  | 'MONITOR_PACKING'
  | 'WA_BUYER_STATUS'
  | 'INPUT_TRACKING'
  | 'SETTLE_PAYMENT'
  | 'WA_RETENTION'
  | 'EXCEPTION_COORDINATION'
  | 'ADVANCE_STAGE';

export interface WizardStepDetailRow {
  label: string;
  value: string;
  tone?: 'neutral' | 'good' | 'warn' | 'danger';
  mono?: boolean;
}

export interface WizardStepProcessResult {
  headline: string;
  executedBy?: string;
  executedAt?: string;
  evidenceRef?: string;
  rows: WizardStepDetailRow[];
  formulaSummary?: string;
  note?: string;
}

export interface WizardStepWaExchangeState {
  partyType: CommunicationPartyType;
  expectedIntent: WaIntentCategory;
  state: 'NOT_SENT' | 'WAITING_REPLY' | 'REPLIED';
  outboundAt?: string;
  outboundPreview?: string;
  outboundActor?: string;
  replyAt?: string;
  replyPreview?: string;
  replyActor?: string;
}

export interface StageWorkflowStep {
  id: string;
  stepNumber: number;
  title: string;
  description: string;
  status: 'done' | 'pending' | 'blocked' | 'optional';
  statusLabel: string;
  controlType: StageStepControlType;
  requiredForNextStage: boolean;
  blockReason?: string | null;
  processResult?: WizardStepProcessResult;
  waExchange?: WizardStepWaExchangeState;
  secondaryWaExchange?: WizardStepWaExchangeState;
}

export interface StageOperationalControlSpec {
  stage: OrderStatus;
  stageLabel: string;
  ownerRole: ReturnType<typeof getOrderStageOwnerRole>;
  slaTarget: string;
  controlObjective: string;
  gates: StageOperationalGate[];
  waActions: StageWaQuickAction[];
  workflowSteps: StageWorkflowStep[];
  audits: VerificationCheckAudit[];
  autoPassingKeys: ReturnType<typeof getAutoPassingCheckKeys>;
  paymentEvaluation: PaymentAndCodRiskEvaluation;
  canAdvancePrimary: boolean;
  primaryNextStatus: OrderStatus | null;
  allowedNextStatuses: OrderStatus[];
  blockReason: string | null;
}

export function canAdvanceWizardStep(step: StageWorkflowStep | undefined): boolean {
  if (!step) return false;
  return step.status === 'done';
}

export function getMaxUnlockedWizardStepIndex(workflowSteps: StageWorkflowStep[]): number {
  if (workflowSteps.length === 0) return 0;
  for (let i = 0; i < workflowSteps.length; i += 1) {
    if (!canAdvanceWizardStep(workflowSteps[i])) {
      return i;
    }
  }
  return workflowSteps.length - 1;
}

export function isWizardStepLocked(
  workflowSteps: StageWorkflowStep[],
  index: number
): boolean {
  if (index <= 0) return false;
  return index > getMaxUnlockedWizardStepIndex(workflowSteps);
}

export function getVerificationKeyForStepControl(
  controlType: StageStepControlType
): VerificationCheckKey | null {
  switch (controlType) {
    case 'VERIFY_PAYMENT_OR_COD':
      return 'payment';
    case 'AUDIT_DUPLICATE_CUSTOMER':
      return 'duplicate_customer';
    case 'AUDIT_ADDRESS_COURIER':
      return 'address_courier';
    case 'AUDIT_SUPPLIER_STOCK':
      return 'supplier_stock';
    case 'AUDIT_MARGIN':
      return 'margin';
    default:
      return null;
  }
}

export function canResetWizardStep(order: Order, step: StageWorkflowStep): boolean {
  if (step.controlType === 'ADVANCE_STAGE') return false;
  if (step.status === 'done') return true;
  if (order.wizardStepResets?.[step.id]) return false;
  if (
    step.controlType === 'AUDIT_SUPPLIER_STOCK' &&
    order.stockCheckStatus &&
    order.stockCheckStatus !== 'IDLE'
  ) {
    return true;
  }
  if (
    step.controlType === 'VERIFY_PAYMENT_OR_COD' &&
    (Boolean(order.codVerifiedAt) ||
      (order.paymentClaimStatus && order.paymentClaimStatus !== 'NONE'))
  ) {
    return true;
  }
  return false;
}

export function canRerunWizardStep(order: Order, step: StageWorkflowStep): boolean {
  if (step.controlType === 'ADVANCE_STAGE') return false;
  if (step.status === 'done') return true;
  if (step.status === 'blocked' && getVerificationKeyForStepControl(step.controlType) !== null) {
    return true;
  }
  if (Boolean(order.wizardStepResets?.[step.id])) return true;
  if (getVerificationKeyForStepControl(step.controlType) !== null) return true;
  return false;
}

export interface OrderStageLifecycleControls {
  isViewingActiveStage: boolean;
  isTerminalLocked: boolean;
  allowedRollbackStages: OrderStatus[];
  previousStage: OrderStatus | null;
  canRollbackToInspectedStage: boolean;
  canRerunInspectedStage: boolean;
  canResetActiveStageWizard: boolean;
  canCancelOrder: boolean;
}

export function getOrderStageLifecycleControls(params: {
  order: Order;
  inspectedStage: OrderStatus;
}): OrderStageLifecycleControls {
  const { order, inspectedStage } = params;
  const activeStage: OrderStatus =
    order.fulfillmentStatus === 'NEW' ? 'VERIFICATION' : order.fulfillmentStatus;
  const normalizedInspected: OrderStatus =
    inspectedStage === 'NEW' ? 'VERIFICATION' : inspectedStage;
  const isViewingActiveStage = normalizedInspected === activeStage;
  const isTerminalLocked = isTerminalLockedOrderStatus(activeStage);
  const allowedRollbackStages = getAllowedRollbackStages(activeStage, order.statusHistory);
  const previousStage = getPreviousSequentialStage(activeStage, order.statusHistory);
  const canRollbackToInspectedStage =
    !isViewingActiveStage &&
    canRollbackOrderToStage(activeStage, normalizedInspected, order.statusHistory);

  return {
    isViewingActiveStage,
    isTerminalLocked,
    allowedRollbackStages,
    previousStage,
    canRollbackToInspectedStage,
    canRerunInspectedStage: isViewingActiveStage || canRollbackToInspectedStage,
    canResetActiveStageWizard: isViewingActiveStage,
    canCancelOrder: canCancelOrderAtStage(activeStage),
  };
}

function getEffectiveResetCutoff(order: Order, stage: OrderStatus, stepId?: string): string {
  const stageCutoff = order.stageResetTimestamps?.[stage] || '';
  const stepCutoff = stepId ? order.wizardStepResets?.[stepId] || '' : '';
  if (!stageCutoff) return stepCutoff;
  if (!stepCutoff) return stageCutoff;
  return stageCutoff > stepCutoff ? stageCutoff : stepCutoff;
}

function hasLogAfterCutoff(
  logs: OrderOperationalActionRecord[],
  cutoffIso: string,
  predicate: (log: OrderOperationalActionRecord) => boolean
): boolean {
  return logs.some((l) => (!cutoffIso || l.timestamp > cutoffIso) && predicate(l));
}

export function getStageOperationalControlSpec(params: {
  order: Order;
  stage?: OrderStatus;
  allBusinessOrders: Order[];
  customer?: Customer;
  suppliers: Supplier[];
  products: Product[];
  purchaseOrders: PurchaseOrder[];
  conversations?: Conversation[];
}): StageOperationalControlSpec {
  const {
    order,
    allBusinessOrders,
    customer,
    suppliers,
    products,
    purchaseOrders,
    conversations = [],
  } = params;
  const rawStage = params.stage ?? order.fulfillmentStatus;
  const stage: OrderStatus = rawStage === 'NEW' ? 'VERIFICATION' : rawStage;
  const stageLabel = ORDER_STATUS_META[stage].label;
  const ownerRole = getOrderStageOwnerRole(stage);

  const primarySupplierId = order.items[0]?.supplierId;
  const supplier = suppliers.find((s) => s.id === primarySupplierId);
  const linkedPo = purchaseOrders.find((po) =>
    po.items.some((item) => item.orderId === order.id)
  );
  const audits = evaluateOrderVerificationChecks({
    order,
    allBusinessOrders,
    customer,
    suppliers,
    products,
  });
  const autoPassingKeys = getAutoPassingCheckKeys(audits);
  const paymentEvaluation = evaluateOrderPaymentCodRisk({
    order,
    allBusinessOrders,
    customer,
  });

  const checklistDone = countCompletedVerificationChecks(order.verificationChecklist);
  const checklistComplete = isVerificationChecklistComplete(order.verificationChecklist);
  const auditByKey = new Map(audits.map((a) => [a.key, a]));

  const isKeyVerified = (key: (typeof VERIFICATION_CHECK_KEYS)[number]) =>
    isCheckProcessVerified({ order, key, audit: auditByKey.get(key) });

  const hasPaymentPass = auditByKey.get('payment')?.autoPassed ?? false;
  const hasStockPass = auditByKey.get('supplier_stock')?.autoPassed ?? false;
  const hasTracking = order.trackingNumber.trim().length >= 5;
  const allowedNextStatuses = getNextAllowedStatuses(stage);

  const logs = order.operationalLogs || [];
  const sortedLogs = [...logs].sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  const findLatestLog = (
    predicate: (log: OrderOperationalActionRecord) => boolean,
    cutoffIso = ''
  ) =>
    sortedLogs.find((l) => (!cutoffIso || l.timestamp > cutoffIso) && predicate(l));

  const findPartyWhatsAppConversation = (partyType: CommunicationPartyType) => {
    const targetPhone =
      partyType === 'CUSTOMER'
        ? normalizeIndonesianPhone(customer?.whatsapp || customer?.phone || '')
        : normalizeIndonesianPhone(supplier?.whatsapp || supplier?.phone || '');
    return conversations.find((c) => {
      if (c.businessId !== order.businessId || c.channel !== 'WhatsApp') return false;
      if ((c.partyType || 'CUSTOMER') !== partyType) return false;
      if (partyType === 'CUSTOMER') {
        if (c.customerId && c.customerId === order.customerId) return true;
      } else if (c.supplierId && primarySupplierId && c.supplierId === primarySupplierId) {
        return true;
      }
      return Boolean(targetPhone && normalizeIndonesianPhone(c.phone || '') === targetPhone);
    });
  };

  const evaluateWaExchange = (
    partyType: CommunicationPartyType,
    intents: WaIntentCategory[] | undefined,
    defaultIntent: WaIntentCategory,
    cutoffIso = ''
  ): WizardStepWaExchangeState => {
    const actionCodes = intents ? intents.map((i) => `WA_${i}`) : null;
    const isInboundLog = (l: OrderOperationalActionRecord) =>
      l.targetParty === partyType &&
      (l.actionCode === 'WA_REPLY_CUSTOMER' ||
        l.actionCode === 'WA_REPLY_SUPPLIER' ||
        l.actionCode === 'WA_CONFIRM_REPLY_CUSTOMER' ||
        l.actionCode === 'WA_CONFIRM_REPLY_SUPPLIER');

    const latestOutLog = sortedLogs.find(
      (l) =>
        (!cutoffIso || l.timestamp > cutoffIso) &&
        l.targetParty === partyType &&
        !isInboundLog(l) &&
        (actionCodes ? actionCodes.includes(l.actionCode) : l.actionCode.startsWith('WA_'))
    );

    const conv = findPartyWhatsAppConversation(partyType);
    const convMessages = conv ? [...conv.messages] : [];
    const latestOutMsg = [...convMessages]
      .reverse()
      .find(
        (m) =>
          (!cutoffIso || m.timestamp > cutoffIso) &&
          m.sender === 'AGENT' &&
          !m.handledByAi &&
          (!m.relatedOrderNumber || m.relatedOrderNumber === order.orderNumber) &&
          (!intents || (m.intent && intents.includes(m.intent)))
      );

    let outboundAt = '';
    let outboundPreview: string | undefined;
    let outboundActor: string | undefined;
    if (latestOutLog && latestOutMsg) {
      if (latestOutLog.timestamp >= latestOutMsg.timestamp) {
        outboundAt = latestOutLog.timestamp;
        outboundPreview = latestOutLog.detail;
        outboundActor = latestOutLog.actor;
      } else {
        outboundAt = latestOutMsg.timestamp;
        outboundPreview = latestOutMsg.text;
        outboundActor = latestOutMsg.senderName;
      }
    } else if (latestOutLog) {
      outboundAt = latestOutLog.timestamp;
      outboundPreview = latestOutLog.detail;
      outboundActor = latestOutLog.actor;
    } else if (latestOutMsg) {
      outboundAt = latestOutMsg.timestamp;
      outboundPreview = latestOutMsg.text;
      outboundActor = latestOutMsg.senderName;
    }

    if (!outboundAt) {
      return {
        partyType,
        expectedIntent: defaultIntent,
        state: 'NOT_SENT',
      };
    }

    const latestReplyLog = sortedLogs.find(
      (l) =>
        (!cutoffIso || l.timestamp > cutoffIso) &&
        isInboundLog(l) &&
        l.timestamp >= outboundAt
    );
    const latestReplyMsg = [...convMessages]
      .reverse()
      .find(
        (m) =>
          (!cutoffIso || m.timestamp > cutoffIso) &&
          m.sender === partyType &&
          m.timestamp >= outboundAt &&
          (!m.relatedOrderNumber || m.relatedOrderNumber === order.orderNumber)
      );

    let replyAt = '';
    let replyPreview: string | undefined;
    let replyActor: string | undefined;
    if (latestReplyLog && latestReplyMsg) {
      if (latestReplyLog.timestamp >= latestReplyMsg.timestamp) {
        replyAt = latestReplyLog.timestamp;
        replyPreview = latestReplyLog.detail;
        replyActor = latestReplyLog.actor;
      } else {
        replyAt = latestReplyMsg.timestamp;
        replyPreview = latestReplyMsg.text;
        replyActor = latestReplyMsg.senderName;
      }
    } else if (latestReplyLog) {
      replyAt = latestReplyLog.timestamp;
      replyPreview = latestReplyLog.detail;
      replyActor = latestReplyLog.actor;
    } else if (latestReplyMsg) {
      replyAt = latestReplyMsg.timestamp;
      replyPreview = latestReplyMsg.text;
      replyActor = latestReplyMsg.senderName;
    }

    if (replyAt) {
      return {
        partyType,
        expectedIntent: defaultIntent,
        state: 'REPLIED',
        outboundAt,
        outboundPreview,
        outboundActor,
        replyAt,
        replyPreview,
        replyActor,
      };
    }

    return {
      partyType,
      expectedIntent: defaultIntent,
      state: 'WAITING_REPLY',
      outboundAt,
      outboundPreview,
      outboundActor,
    };
  };

  const hasWaBuyerNotified = (intent?: WaIntentCategory, cutoffIso = '') =>
    evaluateWaExchange('CUSTOMER', intent ? [intent] : undefined, intent || 'KIRIM_STATUS_PESANAN', cutoffIso).state === 'REPLIED';
  const hasWaSupplierContacted = (intent?: WaIntentCategory, cutoffIso = '') =>
    evaluateWaExchange('SUPPLIER', intent ? [intent] : undefined, intent || 'TANYA_STATUS_PROSES', cutoffIso).state === 'REPLIED';

  const codRiskMeta = COD_RISK_LEVEL_META[paymentEvaluation.riskLevel];
  const methodLabel = PAYMENT_METHOD_META[paymentEvaluation.paymentMethod].label;

  // Shared financial & operational metrics for step result breakdowns
  const totalUnits = order.items.reduce((sum, item) => sum + item.quantity, 0);
  const netRevenue = order.subtotal - order.discount;
  const totalCogs = order.items.reduce((sum, item) => sum + item.purchaseCost * item.quantity, 0);
  const grossProfit = netRevenue - totalCogs;
  const grossMarginPct = netRevenue > 0 ? (grossProfit / netRevenue) * 100 : 0;
  const estNetProfit = netRevenue - totalCogs - order.marketplaceFee - order.adCostAttributed;
  const marginPct = netRevenue > 0 ? (estNetProfit / netRevenue) * 100 : 0;
  const weightGrams = calculateOrderWeightGrams(order.items, products);
  const shippingGap = order.rajaongkirCheck
    ? evaluateShippingFeeMarginGap(order.shippingFeeCharged, order.rajaongkirCheck.estimatedCost)
    : null;
  const uniqueCode = getDeterministicUniqueCode(order.orderNumber);
  const originCity = findRajaOngkirCity(supplier?.city || 'Bandung');
  const destinationCity = findRajaOngkirCity(customer?.city || order.shippingAddress || 'Jakarta Selatan');
  const customerOrders = allBusinessOrders.filter((o) => o.customerId === order.customerId);
  const customerIssueCount = customerOrders.filter(
    (o) =>
      o.fulfillmentStatus === 'RETURNED' ||
      o.fulfillmentStatus === 'FAILED DELIVERY' ||
      o.fulfillmentStatus === 'DISPUTED'
  ).length;

  switch (stage) {
    case 'VERIFICATION': {
      const payDone = isKeyVerified('payment');
      const dupDone = isKeyVerified('duplicate_customer');
      const addrDone = isKeyVerified('address_courier');
      const stockDone = isKeyVerified('supplier_stock');
      const marginDone = isKeyVerified('margin');

      const payAudit = auditByKey.get('payment')!;
      const dupAudit = auditByKey.get('duplicate_customer')!;
      const addrAudit = auditByKey.get('address_courier')!;
      const stockAudit = auditByKey.get('supplier_stock')!;
      const marginAudit = auditByKey.get('margin')!;

      const payProof = order.verificationEvidence?.payment;
      const dupProof = order.verificationEvidence?.duplicate_customer;
      const addrProof = order.verificationEvidence?.address_courier;
      const stockProof = order.verificationEvidence?.supplier_stock;
      const marginProof = order.verificationEvidence?.margin;

      const invoiceCutoff = getEffectiveResetCutoff(order, 'VERIFICATION', 'step-ver-invoice');
      const payCutoff = getEffectiveResetCutoff(order, 'VERIFICATION', 'step-ver-payment');
      const dupCutoff = getEffectiveResetCutoff(order, 'VERIFICATION', 'step-ver-dup');
      const stockCutoff = getEffectiveResetCutoff(order, 'VERIFICATION', 'step-ver-stock');

      const stockWa = evaluateWaExchange('SUPPLIER', ['TANYA_STOK'], 'TANYA_STOK', stockCutoff);
      const dupWa = evaluateWaExchange('CUSTOMER', ['KONFIRMASI_COD'], 'KONFIRMASI_COD', dupCutoff);
      const invoiceWa = evaluateWaExchange(
        'CUSTOMER',
        ['KIRIM_INVOICE'],
        'KIRIM_INVOICE',
        invoiceCutoff
      );
      const invoiceConfirmedLog = findLatestLog(
        (l) =>
          l.actionCode === 'INVOICE_SENT_CONFIRMED' ||
          l.actionCode === 'STEP_RERUN_WA_BUYER_INVOICE',
        invoiceCutoff
      );
      const invoiceSentViaWa = invoiceWa.state === 'WAITING_REPLY' || invoiceWa.state === 'REPLIED';
      const invoiceDone =
        invoiceSentViaWa ||
        Boolean(invoiceConfirmedLog) ||
        (!invoiceCutoff && payDone);

      const payWa = evaluateWaExchange(
        'CUSTOMER',
        paymentEvaluation.paymentPath === 'COD'
          ? ['KONFIRMASI_COD']
          : ['MINTA_BUKTI_BAYAR'],
        paymentEvaluation.paymentPath === 'COD' ? 'KONFIRMASI_COD' : 'MINTA_BUKTI_BAYAR',
        payCutoff
      );

      const invoiceResultRows: WizardStepDetailRow[] = [
        {
          label: 'Penerima Invoice',
          value: `${order.customerName} (${customer?.whatsapp || customer?.phone || '-'})`,
        },
        { label: 'Metode Tagihan', value: methodLabel },
        {
          label:
            paymentEvaluation.paymentPath === 'MANUAL_TRANSFER'
              ? 'Total Tagihan + Kode Unik'
              : paymentEvaluation.paymentPath === 'COD'
                ? 'Total Tagihan Tunai COD'
                : 'Total Tagihan Invoice',
          value:
            paymentEvaluation.paymentPath === 'MANUAL_TRANSFER'
              ? `${formatIDR(order.totalOrderValue + uniqueCode)} (kode ${uniqueCode})`
              : formatIDR(order.totalOrderValue),
          mono: true,
        },
        {
          label: 'Status Pengiriman Invoice',
          value:
            invoiceWa.state === 'REPLIED'
              ? 'Terkirim via WA & Dibalas Pembeli'
              : invoiceSentViaWa
                ? 'Terkirim via WhatsApp'
                : invoiceConfirmedLog
                  ? 'Terkonfirmasi Terkirim (Kanal/Manual)'
                  : invoiceDone
                    ? 'Sudah Terbit (Pembayaran Terverifikasi)'
                    : 'Belum Dikirim ke Pembeli',
          tone: invoiceDone ? 'good' : 'warn',
        },
      ];

      const invoiceProcessResult: WizardStepProcessResult = {
        headline:
          invoiceWa.state === 'REPLIED'
            ? 'Invoice Terkirim & Dikonfirmasi Pembeli'
            : invoiceSentViaWa
              ? 'Invoice Resmi Terkirim ke Pembeli (WA)'
              : invoiceConfirmedLog
                ? 'Invoice Tagihan Dikonfirmasi Terkirim'
                : invoiceDone
                  ? 'Invoice Selesai (Pembayaran Terverifikasi)'
                  : 'Persiapan Pengiriman Invoice Tagihan',
        executedBy:
          invoiceWa.outboundActor ||
          invoiceConfirmedLog?.actor ||
          (invoiceDone ? payProof?.executedBy : undefined),
        executedAt:
          invoiceWa.outboundAt ||
          invoiceConfirmedLog?.timestamp ||
          (invoiceDone ? payProof?.executedAt : undefined),
        evidenceRef: `INV-${order.orderNumber}`,
        rows: invoiceResultRows,
        note:
          invoiceWa.replyPreview ||
          invoiceWa.outboundPreview ||
          invoiceConfirmedLog?.detail ||
          (paymentEvaluation.paymentPath === 'MANUAL_TRANSFER'
            ? `Kirim invoice resmi dengan nominal + kode unik (${formatIDR(order.totalOrderValue + uniqueCode)}) ke WhatsApp pembeli sebelum masuk langkah verifikasi pembayaran.`
            : paymentEvaluation.paymentPath === 'COD'
              ? `Kirim ringkasan invoice COD senilai ${formatIDR(order.totalOrderValue)} ke WhatsApp pembeli sebelum validasi risiko & konfirmasi COD.`
              : `Kirim invoice resmi via WhatsApp atau konfirmasi invoice kanal (${methodLabel}) sebelum validasi pembayaran.`),
      };

      const isClaimPendingAdmin =
        order.paymentClaimStatus === 'CLAIMED_PENDING_ADMIN' && order.paymentStatus !== 'PAID';
      const payDesc =
        payDone && payProof
          ? `${payProof.summary} (Bukti: ${payProof.evidenceRef})`
          : isClaimPendingAdmin
            ? `Klaim pembayaran masuk dari chat pelanggan (AI Agent) — butuh konfirmasi mutasi manual Admin. ${order.paymentClaimNote || ''}`
            : paymentEvaluation.paymentPath === 'COD'
              ? `Metode COD · Skor Risiko ${paymentEvaluation.riskScore}/100 (${codRiskMeta.label}) · Eksposur RTS ${formatIDR(paymentEvaluation.estimatedTotalRtsExposure)}. ${payAudit.auditDetail}`
              : `${methodLabel} · Status: ${formatPaymentStatusLabel(order.paymentStatus)}. ${payAudit.auditDetail}`;

      const payResultRows: WizardStepDetailRow[] = [
        { label: 'Metode Pembayaran', value: methodLabel },
        {
          label: 'Status Dana',
          value: formatPaymentStatusLabel(order.paymentStatus),
          tone:
            order.paymentStatus === 'PAID'
              ? 'good'
              : order.paymentStatus === 'PARTIAL'
                ? 'warn'
                : 'neutral',
        },
        { label: 'Total Tagihan Order', value: formatIDR(order.totalOrderValue), mono: true },
        {
          label: 'Status Chat WA Pembeli',
          value:
            payWa.state === 'REPLIED'
              ? 'Balasan Pembeli Diterima'
              : payWa.state === 'WAITING_REPLY'
                ? 'Menunggu Balasan Pembeli'
                : paymentEvaluation.paymentPath === 'PREPAID_AUTO'
                  ? 'Ditangani Kanal / Opsional'
                  : 'Belum Dikirim WA',
          tone:
            payWa.state === 'REPLIED'
              ? 'good'
              : payWa.state === 'WAITING_REPLY'
                ? 'warn'
                : 'neutral',
        },
        {
          label: 'Referensi / Bukti Bayar',
          value: payProof?.evidenceRef || order.paymentReference || 'Menunggu konfirmasi',
          mono: true,
        },
      ];
      if (paymentEvaluation.paymentPath === 'COD') {
        payResultRows.push(
          {
            label: 'Skor Risiko COD',
            value: `${paymentEvaluation.riskScore}/100 (${codRiskMeta.label})`,
            tone:
              paymentEvaluation.riskLevel === 'HIGH'
                ? 'danger'
                : paymentEvaluation.riskLevel === 'MEDIUM'
                  ? 'warn'
                  : 'good',
            mono: true,
          },
          {
            label: 'Eksposur Ongkir PP (RTS)',
            value: formatIDR(paymentEvaluation.estimatedTotalRtsExposure),
            mono: true,
          },
          {
            label: 'DP Keamanan COD',
            value: order.downPaymentAmount
              ? formatIDR(order.downPaymentAmount)
              : paymentEvaluation.riskLevel === 'HIGH'
                ? `Wajib min. ${formatIDR(paymentEvaluation.recommendedDpAmount)}`
                : 'Tidak diwajibkan',
            tone:
              order.downPaymentAmount
                ? 'good'
                : paymentEvaluation.riskLevel === 'HIGH'
                  ? 'warn'
                  : 'neutral',
            mono: true,
          }
        );
      } else if (paymentEvaluation.paymentPath === 'MANUAL_TRANSFER') {
        payResultRows.push({
          label: 'Nominal + Kode Unik 3 Digit',
          value: `${formatIDR(order.totalOrderValue + uniqueCode)} (kode ${uniqueCode})`,
          mono: true,
        });
      }

      const payProcessResult: WizardStepProcessResult = {
        headline: payDone
          ? 'Hasil Validasi Pembayaran & Risiko COD (Terpenuhi)'
          : 'Evaluasi Pembayaran & Mitigasi Risiko COD',
        executedBy: payProof?.executedBy,
        executedAt: payProof?.executedAt || order.codVerifiedAt,
        evidenceRef: payProof?.evidenceRef || order.paymentReference,
        rows: payResultRows,
        note: payProof?.summary || order.codVerificationNote || payAudit.auditDetail,
      };

      const unresolvedComplaints = customer
        ? customer.notes.filter((n) => n.type === 'COMPLAINT' && !n.resolved).length
        : 0;
      const dupResultRows: WizardStepDetailRow[] = [
        { label: 'Nama Pembeli', value: order.customerName },
        {
          label: 'Segmen Pelanggan',
          value: customer ? formatCustomerSegmentLabel(customer.segment) : 'Pelanggan Baru',
          tone: customer?.segment === 'AT_RISK' ? 'warn' : 'neutral',
        },
        {
          label: 'Scan Duplikat 24 Jam',
          value: dupAudit.autoPassed
            ? '0 order ganda terdeteksi'
            : dupAudit.auditDetail,
          tone: dupAudit.autoPassed ? 'good' : 'warn',
        },
        {
          label: 'Riwayat Transaksi & Kendala',
          value: `${customerOrders.length} pesanan · ${customerIssueCount} retur/gagal · ${unresolvedComplaints} komplain aktif`,
          mono: true,
        },
        {
          label: 'Referensi Audit',
          value: dupProof?.evidenceRef || (dupDone ? 'Terverifikasi' : 'Belum diaudit'),
          mono: true,
        },
      ];
      const dupProcessResult: WizardStepProcessResult = {
        headline: dupDone
          ? 'Hasil Audit Duplikat & Riwayat Pelanggan (Terpenuhi)'
          : dupAudit.autoPassed
            ? 'Hasil Pindai Awal Pelanggan (Siap Disahkan)'
            : 'Peringatan Duplikat / Riwayat Pelanggan',
        executedBy: dupProof?.executedBy,
        executedAt: dupProof?.executedAt,
        evidenceRef: dupProof?.evidenceRef,
        rows: dupResultRows,
        note: dupProof?.summary || dupAudit.auditDetail,
      };

      const addrResultRows: WizardStepDetailRow[] = [
        { label: 'Kurir / Ekspedisi', value: order.shippingProvider || '-' },
        { label: 'Alamat Penerima', value: order.shippingAddress || '-' },
        {
          label: 'Rute Estimasi & Berat',
          value: `${originCity.cityName} -> ${destinationCity.cityName} · ${weightGrams} gram`,
          mono: true,
        },
        {
          label: 'Ongkir Dibayar Pembeli',
          value: formatIDR(order.shippingFeeCharged),
          mono: true,
        },
      ];
      if (order.rajaongkirCheck && shippingGap) {
        addrResultRows.push(
          {
            label: `Tarif RajaOngkir (${order.rajaongkirCheck.courierCode.toUpperCase()} ${order.rajaongkirCheck.serviceName})`,
            value: `${formatIDR(order.rajaongkirCheck.estimatedCost)} (ETD ${order.rajaongkirCheck.etd})`,
            mono: true,
          },
          {
            label: 'Selisih Ongkir',
            value: shippingGap.statusLabel,
            tone: shippingGap.isUndercharged ? 'danger' : 'good',
            mono: true,
          }
        );
      }
      if (addrProof?.evidenceRef) {
        addrResultRows.push({ label: 'Referensi Audit', value: addrProof.evidenceRef, mono: true });
      }
      const addrProcessResult: WizardStepProcessResult = {
        headline: addrDone
          ? 'Hasil Audit Alamat, Ekspedisi & Ongkir (Terpenuhi)'
          : addrAudit.autoPassed
            ? 'Ringkasan Alamat, Kurir & Ongkir (Siap Disahkan)'
            : 'Alamat / Kurir Perlu Dilengkapi',
        executedBy: addrProof?.executedBy,
        executedAt: addrProof?.executedAt || order.rajaongkirCheck?.checkedAt,
        evidenceRef: addrProof?.evidenceRef,
        rows: addrResultRows,
        note: addrProof?.summary || addrAudit.auditDetail,
      };

      const primaryLink = products
        .find((p) => p.id === order.items[0]?.productId)
        ?.supplierLinks.find((l) => l.supplierId === primarySupplierId);
      const stockExpired = isSupplierStockConfirmationExpired(order);
      const stockExpiryMinutes = getStockExpiryRemainingMinutes(order);
      const stockStatusLabel = stockExpired
        ? 'Konfirmasi Stok Kedaluwarsa (> 4 jam)'
        : order.stockCheckStatus === 'STOCK_READY'
          ? stockExpiryMinutes !== null
            ? `READY (Sisa ${Math.floor(stockExpiryMinutes / 60)}j ${stockExpiryMinutes % 60}m)`
            : 'READY (Konfirmasi Supplier)'
          : order.stockCheckStatus === 'WAITING_SUPPLIER'
            ? 'Menunggu Balasan WA Supplier'
            : order.stockCheckStatus === 'STOCK_EMPTY'
              ? 'Stok Kosong'
              : order.stockCheckStatus === 'STOCK_PARTIAL'
                ? `Stok Kurang (${order.stockCheckAvailableQty ?? 0} unit)`
                : stockAudit.autoPassed
                  ? 'Stok Katalog Mencukupi'
                  : 'Perlu Cek Stok WA Supplier';

      const stockResultRows: WizardStepDetailRow[] = [
        {
          label: 'Supplier Utama',
          value: supplier ? `${supplier.name} (${supplier.city})` : 'Belum tertaut',
        },
        {
          label: 'Kebutuhan Order',
          value: `${totalUnits} unit · ${order.items.map((i) => `${i.sku} (${i.quantity}x)`).join(', ')}`,
        },
        {
          label: 'Status Kesiapan Stok',
          value: stockStatusLabel,
          tone:
            stockExpired || order.stockCheckStatus === 'STOCK_EMPTY' || order.stockCheckStatus === 'STOCK_PARTIAL'
              ? 'danger'
              : stockDone || order.stockCheckStatus === 'STOCK_READY'
                ? 'good'
                : 'warn',
        },
        {
          label: 'Stok Terverifikasi & SLA',
          value: `${order.stockCheckAvailableQty ?? primaryLink?.stockAvailable ?? '-'} unit · SLA ${supplier?.avgProcessingHours ?? 12} jam`,
          mono: true,
        },
        {
          label: 'Referensi Audit / WA',
          value: stockProof?.evidenceRef || (stockDone ? 'Terverifikasi' : 'Menunggu'),
          mono: true,
        },
      ];
      const stockProcessResult: WizardStepProcessResult = {
        headline: stockExpired
          ? 'Konfirmasi Stok Supplier Kedaluwarsa — Wajib Cek Ulang'
          : stockDone
            ? 'Hasil Verifikasi Stok & Kesiapan Supplier (Terpenuhi)'
            : stockAudit.autoPassed
              ? 'Evaluasi Kesiapan Stok Supplier (Siap Disahkan)'
              : 'Evaluasi Kesiapan Stok Supplier',
        executedBy: stockProof?.executedBy,
        executedAt: stockProof?.executedAt || order.stockCheckRespondedAt,
        evidenceRef: stockProof?.evidenceRef,
        rows: stockResultRows,
        note: stockProof?.summary || order.stockCheckSummary || stockAudit.auditDetail,
      };

      const marginSafety = evaluateOrderMarginSafety(order);
      const marginRemediation = buildMarginRemediationPlan({
        order,
        suppliers,
        products,
      });
      const marginItemBreakdown = order.items
        .map(
          (i) =>
            `${i.productName} (${i.quantity}x): Jual ${formatIDR(i.sellingPrice * i.quantity)} - HPP ${formatIDR(i.purchaseCost * i.quantity)} = ${formatIDR((i.sellingPrice - i.purchaseCost) * i.quantity)}`
        )
        .join(' · ');
      const marginRows: WizardStepDetailRow[] = [
        {
          label: 'Status Keamanan Margin',
          value: marginSafety.statusLabel,
          tone:
            marginSafety.safetyLevel === 'SAFE'
              ? 'good'
              : marginSafety.safetyLevel === 'THIN'
                ? 'warn'
                : 'danger',
        },
        { label: 'Harga Jual Produk (Subtotal)', value: formatIDR(order.subtotal), mono: true },
        { label: 'Diskon / Potongan Pembeli', value: `- ${formatIDR(order.discount)}`, mono: true },
        { label: 'Pendapatan Produk Bersih', value: formatIDR(netRevenue), mono: true },
        {
          label: `Total HPP Supplier (${totalUnits} unit)`,
          value: `- ${formatIDR(totalCogs)}`,
          mono: true,
        },
        {
          label: 'Laba Kotor (Gross Profit)',
          value: `${grossProfit >= 0 ? '+' : ''}${formatIDR(grossProfit)} (${grossMarginPct.toFixed(1)}%)`,
          tone: grossProfit > 0 ? 'good' : 'danger',
          mono: true,
        },
        {
          label: `Biaya Komisi Kanal (${order.channelType})`,
          value: `- ${formatIDR(order.marketplaceFee)}`,
          mono: true,
        },
        {
          label: 'Alokasi Biaya Iklan',
          value: `- ${formatIDR(order.adCostAttributed)}`,
          mono: true,
        },
        {
          label: 'Ongkir Dibayar Pembeli (Pass-through)',
          value: formatIDR(order.shippingFeeCharged),
          mono: true,
        },
      ];
      if (shippingGap && shippingGap.diff !== 0) {
        marginRows.push({
          label: 'Selisih Ongkir vs RajaOngkir',
          value: shippingGap.isUndercharged
            ? `- ${formatIDR(Math.abs(shippingGap.diff))} (Subsidi Kurang)`
            : `+ ${formatIDR(shippingGap.diff)} (Surplus)`,
          tone: shippingGap.isUndercharged ? 'warn' : 'good',
          mono: true,
        });
      }
      if (marginRemediation.isRemediationRequired) {
        marginRows.push({
          label:
            marginRemediation.breakEvenGapRp > 0
              ? 'Perbaikan Min. (Impas / Aman ≥10%)'
              : 'Tambahan untuk Margin Aman ≥10%',
          value:
            marginRemediation.breakEvenGapRp > 0
              ? `+${formatIDR(marginRemediation.breakEvenGapRp)} (Impas) · +${formatIDR(marginRemediation.safeMarginGapRp)} (Aman)`
              : `+${formatIDR(marginRemediation.safeMarginGapRp)}`,
          tone: marginRemediation.breakEvenGapRp > 0 ? 'danger' : 'warn',
          mono: true,
        });
      }
      marginRows.push(
        {
          label: 'Laba Bersih & Margin Bersih %',
          value: `${estNetProfit >= 0 ? '+' : ''}${formatIDR(estNetProfit)} (${marginPct.toFixed(1)}%)`,
          tone:
            marginSafety.safetyLevel === 'SAFE'
              ? 'good'
              : marginSafety.safetyLevel === 'THIN'
                ? 'warn'
                : 'danger',
          mono: true,
        },
        {
          label: 'Referensi Audit Margin',
          value: marginProof?.evidenceRef || (marginDone ? 'Terverifikasi' : 'Belum disahkan'),
          mono: true,
        }
      );

      const marginProcessResult: WizardStepProcessResult = {
        headline: marginDone
          ? `Hasil Audit Margin Bersih (${marginSafety.shortStatusLabel} · Terpenuhi)`
          : marginAudit.autoPassed
            ? `Rincian Margin Transaksi (${marginSafety.shortStatusLabel} · Siap Disahkan)`
            : `Peringatan Margin (${marginSafety.shortStatusLabel})`,
        executedBy: marginProof?.executedBy,
        executedAt: marginProof?.executedAt,
        evidenceRef: marginProof?.evidenceRef,
        rows: marginRows,
        formulaSummary: `${formatIDR(netRevenue)} (Net) - ${formatIDR(totalCogs)} (HPP) - ${formatIDR(order.marketplaceFee)} (Komisi) - ${formatIDR(order.adCostAttributed)} (Iklan) = ${estNetProfit >= 0 ? '+' : ''}${formatIDR(estNetProfit)} (${marginPct.toFixed(1)}%)`,
        note: marginItemBreakdown
          ? `${marginSafety.detail} Rincian item: ${marginItemBreakdown}`
          : marginAudit.auditDetail,
      };

      const allVerReady = checklistComplete && invoiceDone;

      const workflowSteps: StageWorkflowStep[] = [
        {
          id: 'step-ver-dup',
          stepNumber: 1,
          title: 'Audit Duplikat 24 Jam & Riwayat Pelanggan',
          description:
            dupDone && dupProof
              ? `${dupProof.summary} (Bukti: ${dupProof.evidenceRef})`
              : dupWa.state === 'WAITING_REPLY'
                ? 'Pesan klarifikasi sudah dikirim ke WhatsApp pembeli. Wajib tunggu balasan konfirmasi sebelum langkah ini diselesaikan.'
                : dupAudit.auditDetail,
          status: dupDone ? 'done' : 'pending',
          statusLabel: dupDone
            ? 'Terpenuhi'
            : dupWa.state === 'WAITING_REPLY'
              ? 'Menunggu Balasan Pembeli'
              : dupAudit.autoPassed
                ? 'Siap Diaudit'
                : 'Perlu Klarifikasi',
          controlType: 'AUDIT_DUPLICATE_CUSTOMER',
          requiredForNextStage: true,
          blockReason:
            dupWa.state === 'WAITING_REPLY'
              ? 'Wajib menunggu balasan klarifikasi pembeli di chat WhatsApp.'
              : null,
          processResult: dupProcessResult,
          waExchange: dupWa,
        },
        {
          id: 'step-ver-addr',
          stepNumber: 2,
          title: 'Audit Alamat, Kurir & Selisih Ongkir (RajaOngkir)',
          description:
            addrDone && addrProof
              ? `${addrProof.summary} (Bukti: ${addrProof.evidenceRef})`
              : `${addrAudit.auditDetail} Alamat: ${order.shippingAddress || '-'}`,
          status: addrDone ? 'done' : 'pending',
          statusLabel: addrDone
            ? 'Terpenuhi'
            : addrAudit.autoPassed
              ? 'Siap Diaudit'
              : 'Perlu Dilengkapi',
          controlType: 'AUDIT_ADDRESS_COURIER',
          requiredForNextStage: true,
          processResult: addrProcessResult,
        },
        {
          id: 'step-ver-stock',
          stepNumber: 3,
          title: 'Verifikasi Stok & Kesiapan Supplier',
          description:
            stockDone && stockProof
              ? `${stockProof.summary} (Bukti: ${stockProof.evidenceRef})`
              : stockAudit.auditDetail,
          status: stockDone
            ? 'done'
            : order.stockCheckStatus === 'STOCK_EMPTY' || order.stockCheckStatus === 'STOCK_PARTIAL'
              ? 'blocked'
              : 'pending',
          statusLabel: stockDone
            ? 'Terpenuhi'
            : order.stockCheckStatus === 'WAITING_SUPPLIER'
              ? 'Menunggu Supplier'
              : order.stockCheckStatus === 'STOCK_EMPTY'
                ? 'Stok Kosong'
                : order.stockCheckStatus === 'STOCK_PARTIAL'
                  ? 'Stok Kurang'
                  : stockAudit.autoPassed
                    ? 'Siap Diaudit'
                    : 'Wajib Cek WA Supplier',
          controlType: 'AUDIT_SUPPLIER_STOCK',
          requiredForNextStage: true,
          blockReason:
            order.stockCheckStatus === 'STOCK_EMPTY'
              ? 'Stok supplier kosong. Alihkan ke supplier cadangan atau hubungi pembeli.'
              : order.stockCheckStatus === 'STOCK_PARTIAL'
                ? 'Stok supplier kurang dari pesanan. Pilih supplier cadangan atau konfirmasi pembeli.'
                : order.stockCheckStatus === 'WAITING_SUPPLIER' || stockWa.state === 'WAITING_REPLY'
                  ? 'Pesan tanya stok sudah dikirim ke supplier. Wajib tunggu balasan konfirmasi supplier di chat WA sebelum lanjut.'
                  : null,
          processResult: stockProcessResult,
          waExchange: stockWa,
        },
        {
          id: 'step-ver-margin',
          stepNumber: 4,
          title: 'Validasi Margin Bersih Transaksi',
          description:
            marginDone && marginProof
              ? `${marginSafety.statusLabel} · ${marginProof.summary} (Bukti: ${marginProof.evidenceRef})`
              : marginAudit.auditDetail,
          status: marginDone ? 'done' : marginAudit.autoPassed ? 'pending' : 'blocked',
          statusLabel: marginDone
            ? `Terpenuhi · ${marginSafety.shortStatusLabel}`
            : marginAudit.autoPassed
              ? marginSafety.safetyLevel === 'SAFE'
                ? 'Margin Aman · Siap Diaudit'
                : `${marginSafety.shortStatusLabel} · Siap Diaudit`
              : 'Margin Tidak Aman',
          controlType: 'AUDIT_MARGIN',
          requiredForNextStage: true,
          blockReason: !marginAudit.autoPassed
            ? `${marginSafety.detail} Jalankan Prosedur Penanggulangan Margin di bawah: alihkan/nego supplier, koreksi diskon/iklan/ongkir/HPP, atau batalkan pesanan.`
            : null,
          processResult: marginProcessResult,
        },
        {
          id: 'step-ver-invoice',
          stepNumber: 5,
          title: 'Kirim Invoice ke Pembeli (WA)',
          description:
            invoiceWa.state === 'REPLIED'
              ? 'Invoice resmi telah dikirim via WhatsApp dan mendapat respons dari pembeli. Lanjut ke langkah 6 untuk validasi pembayaran.'
              : invoiceSentViaWa
                ? 'Invoice resmi telah dikirim ke WhatsApp pembeli. Lanjut ke langkah 6 untuk validasi pembayaran / risiko COD.'
                : invoiceConfirmedLog
                  ? `${invoiceConfirmedLog.detail} Lanjut ke langkah 6 untuk validasi pembayaran / risiko COD.`
                  : invoiceDone
                    ? 'Tagihan invoice telah diterbitkan seiring pembayaran terverifikasi.'
                    : paymentEvaluation.paymentPath === 'MANUAL_TRANSFER'
                      ? `Kirim invoice resmi + kode unik (${formatIDR(order.totalOrderValue + uniqueCode)}) ke WhatsApp pembeli sebelum memvalidasi mutasi transfer.`
                      : paymentEvaluation.paymentPath === 'COD'
                        ? `Kirim ringkasan invoice COD senilai ${formatIDR(order.totalOrderValue)} ke WhatsApp pembeli sebelum validasi risiko & konfirmasi COD.`
                        : `Kirim invoice tagihan (${methodLabel}) senilai ${formatIDR(order.totalOrderValue)} via WhatsApp atau konfirmasi invoice kanal sebelum validasi pembayaran.`,
          status: invoiceDone ? 'done' : 'pending',
          statusLabel:
            invoiceWa.state === 'REPLIED'
              ? 'Dibalas Pembeli'
              : invoiceDone
                ? 'Invoice Terkirim'
                : 'Belum Dikirim',
          controlType: 'WA_BUYER_INVOICE',
          requiredForNextStage: true,
          processResult: invoiceProcessResult,
          waExchange: invoiceWa,
        },
        {
          id: 'step-ver-payment',
          stepNumber: 6,
          title: 'Validasi Pembayaran / Risiko COD',
          description: payDesc,
          status: payDone ? 'done' : 'pending',
          statusLabel: payDone
            ? 'Terpenuhi'
            : isClaimPendingAdmin
              ? 'Konfirmasi Admin'
              : payWa.state === 'WAITING_REPLY'
                ? 'Menunggu Balasan Pembeli'
                : hasPaymentPass
                  ? 'Siap Disahkan'
                  : 'Belum Terpenuhi',
          controlType: 'VERIFY_PAYMENT_OR_COD',
          requiredForNextStage: true,
          blockReason:
            payWa.state === 'WAITING_REPLY'
              ? 'Wajib menunggu balasan konfirmasi pembayaran / COD dari pembeli di chat WhatsApp.'
              : null,
          processResult: payProcessResult,
          waExchange: payWa,
        },
        {
          id: 'step-ver-advance',
          stepNumber: 7,
          title: `Loloskan ke Status Terverifikasi (${checklistDone}/${VERIFICATION_CHECK_KEYS.length} Audit${invoiceDone ? ' · Invoice Terkirim' : ''})`,
          description: allVerReady
            ? 'Seluruh 5 audit pra-PO, pengiriman invoice, dan validasi pembayaran terbukti sah. Pesanan siap masuk tahap penerbitan PO supplier.'
            : 'Selesaikan langkah 1–6 secara berurutan (duplikat & riwayat, alamat & ongkir, stok supplier, margin, kirim invoice, lalu validasi bayar/COD) hingga lengkap.',
          status: allVerReady ? 'pending' : 'blocked',
          statusLabel: allVerReady ? 'Siap Lanjut' : 'Terkunci',
          controlType: 'ADVANCE_STAGE',
          requiredForNextStage: true,
          blockReason: allVerReady
            ? null
            : !invoiceDone
              ? 'Kirim invoice ke pembeli pada langkah 5 terlebih dahulu sebelum meluluskan verifikasi.'
              : `Masih ${VERIFICATION_CHECK_KEYS.length - checklistDone} proses verifikasi yang belum diselesaikan.`,
        },
      ];

      return {
        stage,
        stageLabel,
        ownerRole,
        slaTarget: '< 30 menit (Prepaid) / < 6 jam (COD)',
        controlObjective:
          'Audit duplikat & riwayat pelanggan, alamat & ongkir RajaOngkir, stok & kesiapan supplier, dan margin bersih lebih dulu, lalu kirim invoice dan lanjut validasi pembayaran/COD secara terpisah & berurutan.',
        gates: [
          {
            id: 'gate-ver-stock',
            label: 'Stok & kesiapan supplier terverifikasi',
            satisfied: stockDone,
            detail: stockDone
              ? 'Stok supplier terkonfirmasi aman'
              : hasStockPass
                ? 'Sahkan stok katalog atau tanya stok via WA supplier'
                : 'Stok katalog kurang — wajib konfirmasi stok via WA supplier',
          },
          {
            id: 'gate-ver-invoice',
            label: 'Invoice tagihan terkirim ke pembeli',
            satisfied: invoiceDone,
            detail: invoiceDone
              ? 'Invoice resmi telah dikirim / diterbitkan ke pembeli'
              : 'Kirim invoice ke WhatsApp pembeli atau konfirmasi invoice kanal pada langkah 5',
          },
          {
            id: 'gate-ver-pay',
            label: 'Validasi pembayaran / risiko COD sah',
            satisfied: payDone && hasPaymentPass,
            detail: payDone
              ? 'Bukti pembayaran / verifikasi COD tercatat'
              : 'Sahkan mutasi bank, gateway prepaid, atau konfirmasi WA COD pada langkah 6',
          },
          {
            id: 'gate-ver-5',
            label: `Checklist proses lengkap (${checklistDone}/${VERIFICATION_CHECK_KEYS.length})`,
            satisfied: checklistComplete,
            detail: checklistComplete
              ? 'Semua 5 proses audit & pembayaran telah selesai dan lolos'
              : 'Selesaikan seluruh 5 langkah audit secara berurutan (tidak bisa asal centang)',
          },
        ],
        waActions: [
          {
            id: 'wa-ver-stock',
            label: 'Tanya Stok ke Supplier',
            partyType: 'SUPPLIER',
            intent: 'TANYA_STOK',
            description: 'Kirim WA cek stok SKU & qty ke supplier sebelum janji ke pembeli.',
          },
          {
            id: 'wa-ver-inv',
            label: 'Kirim Invoice ke Pembeli',
            partyType: 'CUSTOMER',
            intent: 'KIRIM_INVOICE',
            description: 'Kirim rincian tagihan & instruksi bayar + kode unik ke pembeli via WhatsApp.',
          },
          {
            id: 'wa-ver-cod',
            label:
              order.paymentMethod === 'COD'
                ? 'Konfirmasi COD ke Pembeli'
                : 'Minta Bukti Bayar (WA)',
            partyType: 'CUSTOMER',
            intent: order.paymentMethod === 'COD' ? 'KONFIRMASI_COD' : 'MINTA_BUKTI_BAYAR',
            description:
              order.paymentMethod === 'COD'
                ? 'Kirim skrip konfirmasi SIAP TERIMA + patokan rumah.'
                : 'Minta bukti transfer atau kirim pengingat pembayaran.',
          },
        ],
        workflowSteps,
        audits,
        autoPassingKeys,
        paymentEvaluation,
        canAdvancePrimary: allVerReady,
        primaryNextStatus: 'VERIFIED',
        allowedNextStatuses,
        blockReason: allVerReady
          ? null
          : !invoiceDone
            ? 'Kirim invoice ke pembeli (langkah 5) dan selesaikan validasi pembayaran/COD (langkah 6) terlebih dahulu.'
            : 'Selesaikan seluruh langkah verifikasi (duplikat & riwayat → alamat/ongkir → stok supplier → margin → kirim invoice → bayar/COD) hingga lengkap.',
      };
    }

    case 'VERIFIED': {
      const buyerCutoff = getEffectiveResetCutoff(order, 'VERIFIED', 'step-vfd-buyer');
      const vfdBuyerWa = evaluateWaExchange(
        'CUSTOMER',
        ['KIRIM_STATUS_PESANAN'],
        'KIRIM_STATUS_PESANAN',
        buyerCutoff
      );
      const buyerNotified = vfdBuyerWa.state === 'REPLIED';
      const poReset = Boolean(order.wizardStepResets?.['step-vfd-po']);
      const poReady = Boolean(linkedPo) && !poReset;
      const auditOk = checklistComplete || order.fulfillmentStatus !== 'VERIFIED';
      const vfdBuyerDone = buyerNotified && auditOk;
      const allVfdDone = vfdBuyerDone && poReady;
      const vfdBlockReason = !vfdBuyerDone
        ? vfdBuyerWa.state === 'WAITING_REPLY'
          ? 'Pesan WA sudah dikirim ke pembeli. Wajib tunggu balasan konfirmasi pembeli di chat WA sebelum lanjut ke langkah berikutnya.'
          : 'Kabari pembeli status terverifikasi via WhatsApp dan tunggu balasan konfirmasinya pada langkah 1 terlebih dahulu.'
        : !poReady
          ? 'Terbitkan Purchase Order (PO) ke supplier pada langkah 2 terlebih dahulu.'
          : null;

      const vfdBuyerWaLog = findLatestLog(
        (l) => l.targetParty === 'CUSTOMER' && l.actionCode === 'WA_KIRIM_STATUS_PESANAN',
        buyerCutoff
      );
      const vfdBuyerResult: WizardStepProcessResult = {
        headline: vfdBuyerDone
          ? 'Konfirmasi Status Terverifikasi Diterima Pembeli'
          : vfdBuyerWa.state === 'WAITING_REPLY'
            ? 'Menunggu Balasan Konfirmasi Pembeli'
            : 'Kesiapan Audit & Notifikasi Pembeli',
        executedBy: vfdBuyerWa.replyActor || vfdBuyerWaLog?.actor,
        executedAt: vfdBuyerWa.replyAt || vfdBuyerWa.outboundAt || vfdBuyerWaLog?.timestamp,
        rows: [
          {
            label: 'Skor Audit Tahap Verifikasi',
            value: `${checklistDone}/${VERIFICATION_CHECK_KEYS.length} poin sah`,
            tone: auditOk ? 'good' : 'warn',
            mono: true,
          },
          {
            label: 'Penerima WhatsApp',
            value: `${order.customerName} (${customer?.whatsapp || customer?.phone || '-'})`,
          },
          {
            label: 'Status Balasan Konfirmasi WA',
            value: vfdBuyerDone
              ? 'Dibalas & Dikonfirmasi Pembeli'
              : vfdBuyerWa.state === 'WAITING_REPLY'
                ? 'Menunggu Balasan Pembeli'
                : 'Belum Dikirim WA',
            tone: vfdBuyerDone ? 'good' : 'warn',
          },
          {
            label: 'Nilai Transaksi',
            value: formatIDR(order.totalOrderValue),
            mono: true,
          },
        ],
        note:
          vfdBuyerWa.replyPreview ||
          vfdBuyerWa.outboundPreview ||
          vfdBuyerWaLog?.detail ||
          'Pembeli diberi tahu bahwa pesanan lolos verifikasi dan ditunggu balasan konfirmasinya.',
      };

      const vfdPoLog = findLatestLog(
        (l) => l.actionCode.includes('PO') || l.label.toLowerCase().includes('po'),
        order.wizardStepResets?.['step-vfd-po'] || ''
      );
      const vfdPoResult: WizardStepProcessResult = {
        headline:
          poReady && linkedPo
            ? `Detail Purchase Order ${linkedPo.poNumber}`
            : 'Rencana Penerbitan Purchase Order (PO)',
        executedBy: vfdPoLog?.actor,
        executedAt: linkedPo?.createdAt || vfdPoLog?.timestamp,
        evidenceRef: linkedPo?.poNumber,
        rows: [
          {
            label: 'Nomor PO Supplier',
            value: linkedPo ? linkedPo.poNumber : 'Belum Diterbitkan',
            tone: poReady ? 'good' : 'warn',
            mono: true,
          },
          {
            label: 'Supplier Tujuan',
            value: linkedPo?.supplierName || supplier?.name || '-',
          },
          {
            label: 'Total Item & Unit',
            value: `${order.items.length} SKU (${totalUnits} unit)`,
            mono: true,
          },
          {
            label: 'Estimasi HPP PO',
            value: formatIDR(linkedPo ? linkedPo.totalExpectedCost : totalCogs),
            mono: true,
          },
          {
            label: 'Status PO Saat Ini',
            value: linkedPo ? formatPoStatusLabel(linkedPo.status) : 'Draft / Siap Terbit',
            tone: poReady ? 'good' : 'neutral',
          },
        ],
        note: order.items.map((i) => `${i.sku} (${i.quantity}x @ ${formatIDR(i.purchaseCost)})`).join(' · '),
      };

      const workflowSteps: StageWorkflowStep[] = [
        {
          id: 'step-vfd-buyer',
          stepNumber: 1,
          title: 'Konfirmasi Lolos Verifikasi & Kabari Pembeli (WA)',
          description: auditOk
            ? `Skor audit ${checklistDone}/${VERIFICATION_CHECK_KEYS.length} terkonfirmasi. ${
                vfdBuyerDone
                  ? 'Pembeli sudah membalas & mengonfirmasi pesan status terverifikasi.'
                  : vfdBuyerWa.state === 'WAITING_REPLY'
                    ? 'Pesan WA sudah terkirim. Wajib tunggu balasan konfirmasi pembeli di chat WA sebelum lanjut ke langkah 2.'
                    : 'Wajib kirim WA ke pembeli bahwa pesanan lolos dan tunggu balasan konfirmasinya.'
              }`
            : `Audit verifikasi baru ${checklistDone}/${VERIFICATION_CHECK_KEYS.length}. Lengkapi audit pelengkap jika perlu.`,
          status: vfdBuyerDone ? 'done' : 'pending',
          statusLabel: vfdBuyerDone
            ? 'Terkonfirmasi WA'
            : vfdBuyerWa.state === 'WAITING_REPLY'
              ? 'Menunggu Balasan Pembeli'
              : auditOk
                ? 'Wajib Kirim & Tunggu WA'
                : 'Perlu Audit',
          controlType: 'WA_BUYER_STATUS',
          requiredForNextStage: true,
          blockReason:
            vfdBuyerWa.state === 'WAITING_REPLY'
              ? 'Wajib menunggu balasan konfirmasi dari pembeli di chat WhatsApp.'
              : null,
          processResult: vfdBuyerResult,
          waExchange: vfdBuyerWa,
        },
        {
          id: 'step-vfd-po',
          stepNumber: 2,
          title: 'Terbitkan Purchase Order (PO) ke Supplier',
          description: poReady && linkedPo
            ? `PO ${linkedPo.poNumber} sudah dibuat ke ${linkedPo.supplierName} (${formatPoStatusLabel(linkedPo.status)}).`
            : linkedPo && poReset
              ? `PO ${linkedPo.poNumber} diatur ulang untuk verifikasi ulang sebelum lanjut.`
              : `Wajib terbitkan PO resmi ke ${supplier?.name || 'supplier'} agar pesanan langsung masuk antrean pengemasan.`,
          status: poReady ? 'done' : 'pending',
          statusLabel: poReady ? 'PO Terbit' : poReset ? 'Perlu Terbit/Cek Ulang' : 'Wajib Buat PO',
          controlType: 'CREATE_PO',
          requiredForNextStage: true,
          processResult: vfdPoResult,
        },
        {
          id: 'step-vfd-advance',
          stepNumber: 3,
          title: 'Lanjutkan ke Antrean Menunggu Supplier',
          description: allVfdDone
            ? 'PO sudah terbit dan balasan konfirmasi pembeli sudah diterima. Lanjutkan ke tahap menunggu supplier.'
            : 'Selesaikan langkah 1 (termasuk balasan WA pembeli) & langkah 2 secara berurutan sebelum melanjutkan.',
          status: allVfdDone ? 'pending' : 'blocked',
          statusLabel: allVfdDone ? 'Siap Lanjut' : 'Terkunci',
          controlType: 'ADVANCE_STAGE',
          requiredForNextStage: true,
          blockReason: vfdBlockReason,
        },
      ];

      return {
        stage,
        stageLabel,
        ownerRole,
        slaTarget: '< 1 jam untuk terbit PO',
        controlObjective:
          'Kabari pembeli pesanan lolos dan tunggu balasan konfirmasinya, lalu terbitkan Purchase Order resmi ke supplier secara berurutan.',
        gates: [
          {
            id: 'gate-vfd-check',
            label: 'Audit verifikasi 5/5 & balasan WA Pembeli',
            satisfied: vfdBuyerDone,
            detail: vfdBuyerDone
              ? `Checklist ${checklistDone}/${VERIFICATION_CHECK_KEYS.length} & balasan WA pembeli diterima`
              : vfdBuyerWa.state === 'WAITING_REPLY'
                ? 'Menunggu balasan konfirmasi WA dari pembeli'
                : 'Wajib kabari pembeli via WA dan tunggu balasan konfirmasinya',
          },
          {
            id: 'gate-vfd-po',
            label: 'Purchase Order (PO) diterbitkan',
            satisfied: poReady,
            detail: linkedPo
              ? `PO ${linkedPo.poNumber} sudah dibuat (${linkedPo.status})`
              : 'Terbitkan PO ke supplier agar masuk antrean pengemasan',
          },
        ],
        waActions: [
          {
            id: 'wa-vfd-buyer',
            label: 'Kirim Status Terverifikasi',
            partyType: 'CUSTOMER',
            intent: 'KIRIM_STATUS_PESANAN',
            description: 'Kabari pembeli bahwa pembayaran/order lolos & segera diproses.',
          },
          {
            id: 'wa-vfd-sup',
            label: 'Tanya Kesiapan Supplier',
            partyType: 'SUPPLIER',
            intent: 'TANYA_STOK',
            description: 'Pastikan supplier siap menerima PO & kirim hari ini.',
          },
        ],
        workflowSteps,
        audits,
        autoPassingKeys,
        paymentEvaluation,
        canAdvancePrimary: allVfdDone,
        primaryNextStatus: 'WAITING FOR SUPPLIER',
        allowedNextStatuses,
        blockReason: vfdBlockReason,
      };
    }

    case 'WAITING FOR SUPPLIER': {
      const waitPoCutoff = getEffectiveResetCutoff(order, 'WAITING FOR SUPPLIER', 'step-wait-po');
      const waitConfirmCutoff = getEffectiveResetCutoff(
        order,
        'WAITING FOR SUPPLIER',
        'step-wait-confirm'
      );
      const waitPoWa = evaluateWaExchange('SUPPLIER', ['KIRIM_PO'], 'KIRIM_PO', waitPoCutoff);
      const waitConfirmWa = evaluateWaExchange(
        'SUPPLIER',
        ['TANYA_STATUS_PROSES'],
        'TANYA_STATUS_PROSES',
        waitConfirmCutoff
      );
      const poSent = Boolean(linkedPo) && waitPoWa.state === 'REPLIED';
      const supConfirmed =
        !order.wizardStepResets?.['step-wait-confirm'] &&
        waitConfirmWa.state !== 'WAITING_REPLY' &&
        (Boolean(linkedPo?.supplierConfirmedAt) || waitConfirmWa.state === 'REPLIED');
      const allWaitDone = poSent && supConfirmed;
      const waitBlockReason = !poSent
        ? waitPoWa.state === 'WAITING_REPLY'
          ? 'PO sudah dikirim via WA ke supplier. Wajib tunggu balasan konfirmasi supplier pada langkah 1 terlebih dahulu.'
          : 'Terbitkan, kirim PO ke WhatsApp supplier, dan tunggu balasannya pada langkah 1 terlebih dahulu.'
        : !supConfirmed
          ? waitConfirmWa.state === 'WAITING_REPLY'
            ? 'Pesan tanya status proses sudah dikirim. Wajib tunggu balasan konfirmasi dari supplier pada langkah 2.'
            : 'Konfirmasi antrean packing dari supplier pada langkah 2 terlebih dahulu.'
          : null;

      const waitPoWaLog = findLatestLog(
        (l) => l.targetParty === 'SUPPLIER' && l.actionCode === 'WA_KIRIM_PO',
        waitPoCutoff
      );
      const waitPoResult: WizardStepProcessResult = {
        headline: poSent
          ? `PO ${linkedPo?.poNumber || ''} Terkirim & Dikonfirmasi Supplier`
          : waitPoWa.state === 'WAITING_REPLY'
            ? `PO ${linkedPo?.poNumber || ''} Menunggu Balasan WA Supplier`
            : 'Detail Pengiriman PO ke WhatsApp Supplier',
        executedBy: waitPoWa.replyActor || waitPoWaLog?.actor,
        executedAt: waitPoWa.replyAt || waitPoWa.outboundAt || waitPoWaLog?.timestamp || linkedPo?.createdAt,
        evidenceRef: linkedPo?.poNumber,
        rows: [
          {
            label: 'Nomor PO',
            value: linkedPo?.poNumber || 'Belum Ada PO',
            tone: linkedPo ? 'good' : 'warn',
            mono: true,
          },
          {
            label: 'Supplier & Kontak WA',
            value: `${supplier?.name || linkedPo?.supplierName || '-'} (${supplier?.whatsapp || supplier?.phone || '-'})`,
          },
          {
            label: 'Nilai Pembelian (HPP)',
            value: formatIDR(linkedPo ? linkedPo.totalExpectedCost : totalCogs),
            mono: true,
          },
          {
            label: 'Status Pengiriman & Balasan WA PO',
            value: poSent
              ? 'Dibalas & Dikonfirmasi Supplier'
              : waitPoWa.state === 'WAITING_REPLY'
                ? 'Menunggu Balasan Supplier'
                : 'Belum Dikirim via WA',
            tone: poSent ? 'good' : 'warn',
          },
        ],
        note:
          waitPoWa.replyPreview ||
          waitPoWa.outboundPreview ||
          waitPoWaLog?.detail ||
          `Pengiriman PO white-label untuk ${totalUnits} unit ke alamat ${order.shippingAddress}.`,
      };

      const waitConfirmLog = findLatestLog(
        (l) =>
          (l.targetParty === 'SUPPLIER' && l.actionCode === 'WA_TANYA_STATUS_PROSES') ||
          l.actionCode.includes('CONFIRM'),
        waitConfirmCutoff
      );
      const waitConfirmResult: WizardStepProcessResult = {
        headline: supConfirmed
          ? 'Hasil Konfirmasi Antrean Gudang Supplier'
          : waitConfirmWa.state === 'WAITING_REPLY'
            ? 'Menunggu Balasan Antrean Gudang Supplier'
            : 'Status Konfirmasi Pengerjaan Supplier',
        executedBy: waitConfirmWa.replyActor || waitConfirmLog?.actor,
        executedAt: waitConfirmWa.replyAt || linkedPo?.supplierConfirmedAt || waitConfirmLog?.timestamp,
        evidenceRef: linkedPo?.poNumber,
        rows: [
          {
            label: 'Status Konfirmasi PO',
            value: linkedPo?.supplierConfirmedAt && waitConfirmWa.state !== 'WAITING_REPLY'
              ? `Terkonfirmasi (${formatDateID(linkedPo.supplierConfirmedAt, true)})`
              : supConfirmed
                ? 'Dibalas & Terkonfirmasi via WA'
                : waitConfirmWa.state === 'WAITING_REPLY'
                  ? 'Menunggu Balasan WA Supplier'
                  : 'Menunggu Konfirmasi',
            tone: supConfirmed ? 'good' : 'warn',
          },
          {
            label: 'Status PO Terkini',
            value: linkedPo ? formatPoStatusLabel(linkedPo.status) : '-',
          },
          {
            label: 'Target SLA Proses Gudang',
            value: `${supplier?.avgProcessingHours ?? 12} jam kerja`,
            mono: true,
          },
        ],
        note:
          waitConfirmWa.replyPreview ||
          waitConfirmLog?.detail ||
          `Pastikan ${supplier?.name || 'supplier'} mengunci stok & memasukkan PO ke jadwal packing.`,
      };

      const workflowSteps: StageWorkflowStep[] = [
        {
          id: 'step-wait-po',
          stepNumber: 1,
          title: 'Terbitkan & Kirim PO ke Supplier via WhatsApp',
          description: linkedPo
            ? `PO ${linkedPo.poNumber} (${formatPoStatusLabel(linkedPo.status)}). ${
                poSent
                  ? 'Rincian PO sudah dikirim dan dibalas supplier via WhatsApp.'
                  : waitPoWa.state === 'WAITING_REPLY'
                    ? 'Detail PO sudah dikirim. Wajib tunggu balasan konfirmasi supplier di chat WA sebelum lanjut ke langkah 2.'
                    : 'Wajib kirim rincian PO ke WhatsApp supplier dan tunggu balasan konfirmasinya.'
              }`
            : `Belum ada PO untuk ${supplier?.name || 'supplier'}. Terbitkan PO langsung di sini, kirim via WA, lalu tunggu balasan supplier.`,
          status: poSent ? 'done' : 'pending',
          statusLabel: poSent
            ? 'Dikonfirmasi Supplier'
            : waitPoWa.state === 'WAITING_REPLY'
              ? 'Menunggu Balasan Supplier'
              : linkedPo
                ? 'Kirim & Tunggu WA PO'
                : 'Buat & Kirim PO',
          controlType: 'WA_SEND_PO',
          requiredForNextStage: true,
          blockReason:
            waitPoWa.state === 'WAITING_REPLY'
              ? 'Wajib menunggu balasan konfirmasi PO dari supplier di chat WhatsApp.'
              : null,
          processResult: waitPoResult,
          waExchange: waitPoWa,
        },
        {
          id: 'step-wait-confirm',
          stepNumber: 2,
          title: 'Konfirmasi Antrean Packing dari Supplier',
          description: supConfirmed
            ? `Konfirmasi supplier tercatat (${linkedPo?.supplierConfirmedAt ? 'PO terkonfirmasi' : 'balasan WA diterima'}).`
            : waitConfirmWa.state === 'WAITING_REPLY'
              ? 'Pesan follow-up sudah dikirim. Wajib tunggu balasan konfirmasi antrean packing dari supplier.'
              : `Wajib pastikan ${supplier?.name || 'supplier'} mengonfirmasi stok & jadwal pengemasan.`,
          status: supConfirmed ? 'done' : 'pending',
          statusLabel: supConfirmed
            ? 'Terkonfirmasi'
            : waitConfirmWa.state === 'WAITING_REPLY'
              ? 'Menunggu Balasan Supplier'
              : 'Menunggu Konfirmasi',
          controlType: 'CONFIRM_SUPPLIER_PO',
          requiredForNextStage: true,
          blockReason:
            waitConfirmWa.state === 'WAITING_REPLY'
              ? 'Wajib menunggu balasan status proses dari supplier di chat WhatsApp.'
              : null,
          processResult: waitConfirmResult,
          waExchange: waitConfirmWa,
        },
        {
          id: 'step-wait-advance',
          stepNumber: 3,
          title: 'Masuk Tahap Diproses Supplier',
          description: allWaitDone
            ? 'Supplier sudah membalas & menyanggupi PO. Pindahkan ke status Diproses Supplier.'
            : 'Selesaikan langkah 1 & 2 (termasuk balasan konfirmasi WA supplier) secara berurutan.',
          status: allWaitDone ? 'pending' : 'blocked',
          statusLabel: allWaitDone ? 'Siap Lanjut' : 'Terkunci',
          controlType: 'ADVANCE_STAGE',
          requiredForNextStage: true,
          blockReason: waitBlockReason,
        },
      ];

      return {
        stage,
        stageLabel,
        ownerRole,
        slaTarget: 'Konfirmasi supplier < 4 jam',
        controlObjective:
          'Terbitkan & kirim PO ke WhatsApp supplier, tunggu balasan konfirmasi supplier, pastikan antrean packing, lalu lanjutkan ke Diproses Supplier secara berurutan.',
        gates: [
          {
            id: 'gate-wait-po',
            label: 'PO dikirim & dibalas Supplier',
            satisfied: poSent,
            detail: linkedPo
              ? poSent
                ? `PO ${linkedPo.poNumber} sudah dikirim & dibalas supplier`
                : waitPoWa.state === 'WAITING_REPLY'
                  ? `Menunggu balasan supplier untuk PO ${linkedPo.poNumber}`
                  : `Kirim PO ${linkedPo.poNumber} via WhatsApp ke supplier & tunggu balasannya`
              : 'Terbitkan PO, kirim detailnya via WhatsApp ke supplier, dan tunggu balasannya',
          },
          {
            id: 'gate-wait-confirm',
            label: 'Konfirmasi proses dari Supplier',
            satisfied: supConfirmed,
            detail: supConfirmed
              ? 'Supplier sudah mengonfirmasi antrean PO'
              : waitConfirmWa.state === 'WAITING_REPLY'
                ? 'Menunggu balasan status proses dari supplier di WhatsApp'
                : 'Konfirmasi PO atau follow-up supplier via WhatsApp',
          },
        ],
        waActions: [
          {
            id: 'wa-wait-po',
            label: linkedPo ? 'Kirim PO via WhatsApp' : 'Tanya Stok & Kirim Detail',
            partyType: 'SUPPLIER',
            intent: linkedPo ? 'KIRIM_PO' : 'TANYA_STOK',
            description: 'Kirim rincian PO white-label & alamat tujuan ke WhatsApp supplier.',
          },
          {
            id: 'wa-wait-proc',
            label: 'Tanya Status Proses',
            partyType: 'SUPPLIER',
            intent: 'TANYA_STATUS_PROSES',
            description: 'Tanyakan apakah PO sudah masuk antrean packing gudang.',
          },
        ],
        workflowSteps,
        audits,
        autoPassingKeys,
        paymentEvaluation,
        canAdvancePrimary: allWaitDone,
        primaryNextStatus: 'SUPPLIER PROCESSING',
        allowedNextStatuses,
        blockReason: waitBlockReason,
      };
    }

    case 'SUPPLIER PROCESSING': {
      const procSupCutoff = getEffectiveResetCutoff(order, 'SUPPLIER PROCESSING', 'step-proc-sup');
      const procBuyerCutoff = getEffectiveResetCutoff(
        order,
        'SUPPLIER PROCESSING',
        'step-proc-buyer'
      );
      const procSupWa = evaluateWaExchange(
        'SUPPLIER',
        ['TANYA_STATUS_PROSES', 'MINTA_RESI'],
        'TANYA_STATUS_PROSES',
        procSupCutoff
      );
      const procBuyerWa = evaluateWaExchange(
        'CUSTOMER',
        ['KIRIM_STATUS_PESANAN'],
        'KIRIM_STATUS_PESANAN',
        procBuyerCutoff
      );
      const packingFollowed =
        !order.wizardStepResets?.['step-proc-sup'] &&
        procSupWa.state !== 'WAITING_REPLY' &&
        (procSupWa.state === 'REPLIED' || linkedPo?.status === 'PROCESSING');
      const buyerUpdated = procBuyerWa.state === 'REPLIED';
      const allProcDone = packingFollowed && buyerUpdated;
      const procBlockReason = !packingFollowed
        ? procSupWa.state === 'WAITING_REPLY'
          ? 'Pesan tanya status packing sudah dikirim. Wajib tunggu balasan konfirmasi supplier pada langkah 1 terlebih dahulu.'
          : 'Pantau pengemasan & QC gudang supplier (dan tunggu balasan WA jika bertanya ke supplier) pada langkah 1 terlebih dahulu.'
        : !buyerUpdated
          ? procBuyerWa.state === 'WAITING_REPLY'
            ? 'Pesan status sedang dikemas sudah dikirim ke pembeli. Wajib tunggu balasan konfirmasi pembeli pada langkah 2.'
            : 'Kirim update status sedang dikemas ke pembeli (WA) dan tunggu balasannya pada langkah 2 terlebih dahulu.'
          : null;

      const procSupLog = findLatestLog(
        (l) => l.targetParty === 'SUPPLIER' && l.actionCode === 'WA_TANYA_STATUS_PROSES',
        procSupCutoff
      );
      const procSupResult: WizardStepProcessResult = {
        headline: packingFollowed
          ? 'Hasil Monitoring Packing & QC Gudang Supplier'
          : procSupWa.state === 'WAITING_REPLY'
            ? 'Menunggu Balasan Packing Gudang Supplier'
            : 'Status Antrean Packing & QC Gudang',
        executedBy: procSupWa.replyActor || procSupLog?.actor,
        executedAt: procSupWa.replyAt || procSupLog?.timestamp || linkedPo?.supplierConfirmedAt || undefined,
        evidenceRef: linkedPo?.poNumber,
        rows: [
          {
            label: 'PO & Supplier',
            value: `${linkedPo?.poNumber || '-'} · ${supplier?.name || linkedPo?.supplierName || '-'}`,
            mono: true,
          },
          {
            label: 'Status Packing & Balasan WA',
            value:
              procSupWa.state === 'WAITING_REPLY'
                ? 'Menunggu Balasan WA Supplier'
                : procSupWa.state === 'REPLIED'
                  ? 'Dibalas Supplier · Terpantau'
                  : linkedPo
                    ? formatPoStatusLabel(linkedPo.status)
                    : 'Dalam Pemantauan',
            tone: packingFollowed ? 'good' : 'warn',
          },
          {
            label: 'Kurir & Berat Paket',
            value: `${order.shippingProvider || '-'} · ${weightGrams} gram`,
            mono: true,
          },
          {
            label: 'Target Cut-off Pickup',
            value: '15.00 WIB hari ini',
            mono: true,
          },
        ],
        note:
          procSupWa.replyPreview ||
          procSupLog?.detail ||
          `Pastikan pengemasan white-label (${totalUnits} unit) lolos cek kualitas sebelum diserahkan ke kurir.`,
      };

      const procBuyerLog = findLatestLog(
        (l) => l.targetParty === 'CUSTOMER' && l.actionCode === 'WA_KIRIM_STATUS_PESANAN',
        procBuyerCutoff
      );
      const procBuyerResult: WizardStepProcessResult = {
        headline: buyerUpdated
          ? 'Konfirmasi Info Sedang Dikemas Diterima Pembeli'
          : procBuyerWa.state === 'WAITING_REPLY'
            ? 'Menunggu Balasan Pembeli (Info Packing)'
            : 'Notifikasi Status Pengemasan ke Pembeli',
        executedBy: procBuyerWa.replyActor || procBuyerLog?.actor,
        executedAt: procBuyerWa.replyAt || procBuyerWa.outboundAt || procBuyerLog?.timestamp,
        rows: [
          {
            label: 'Pembeli Tujuan',
            value: `${order.customerName} (${customer?.whatsapp || customer?.phone || '-'})`,
          },
          {
            label: 'Status Balasan Konfirmasi WA',
            value: buyerUpdated
              ? 'Dibalas & Dikonfirmasi Pembeli'
              : procBuyerWa.state === 'WAITING_REPLY'
                ? 'Menunggu Balasan Pembeli'
                : 'Belum Dikirim WA',
            tone: buyerUpdated ? 'good' : 'warn',
          },
          {
            label: 'Item Dikemas',
            value: `${totalUnits} unit (${order.items.map((i) => i.productName).join(', ')})`,
          },
        ],
        note:
          procBuyerWa.replyPreview ||
          procBuyerLog?.detail ||
          'Pembeli diinformasikan pesanan sedang dikemas dan ditunggu balasan konfirmasinya.',
      };

      const workflowSteps: StageWorkflowStep[] = [
        {
          id: 'step-proc-sup',
          stepNumber: 1,
          title: 'Pantau Pengemasan & QC Gudang Supplier',
          description:
            procSupWa.state === 'WAITING_REPLY'
              ? 'Pesan tanya status packing sudah dikirim ke supplier. Wajib tunggu balasan konfirmasi supplier di chat WA sebelum lanjut ke langkah 2.'
              : linkedPo
                ? `PO ${linkedPo.poNumber} berstatus ${formatPoStatusLabel(linkedPo.status)}. Pastikan QC & pengemasan selesai sebelum cut-off 15.00 WIB.`
                : 'Follow-up progres packing & QC pesanan di gudang supplier via WhatsApp dan tunggu balasannya.',
          status: packingFollowed ? 'done' : 'pending',
          statusLabel: packingFollowed
            ? 'Terpantau'
            : procSupWa.state === 'WAITING_REPLY'
              ? 'Menunggu Balasan Supplier'
              : 'Perlu Follow-up',
          controlType: 'MONITOR_PACKING',
          requiredForNextStage: true,
          blockReason:
            procSupWa.state === 'WAITING_REPLY'
              ? 'Wajib menunggu balasan status packing dari supplier di chat WhatsApp.'
              : null,
          processResult: procSupResult,
          waExchange: procSupWa,
        },
        {
          id: 'step-proc-buyer',
          stepNumber: 2,
          title: 'Update Status Sedang Dikemas ke Pembeli (WA)',
          description: buyerUpdated
            ? 'Pembeli sudah membalas & mengonfirmasi informasi status pengemasan.'
            : procBuyerWa.state === 'WAITING_REPLY'
              ? 'Info sedang dikemas sudah dikirim ke WA pembeli. Wajib tunggu balasan konfirmasinya sebelum lanjut.'
              : 'Wajib kirim pembaruan status pengemasan via WA dan tunggu balasan konfirmasi pembeli.',
          status: buyerUpdated ? 'done' : 'pending',
          statusLabel: buyerUpdated
            ? 'Terkonfirmasi WA'
            : procBuyerWa.state === 'WAITING_REPLY'
              ? 'Menunggu Balasan Pembeli'
              : 'Wajib Dikabari',
          controlType: 'WA_BUYER_STATUS',
          requiredForNextStage: true,
          blockReason:
            procBuyerWa.state === 'WAITING_REPLY'
              ? 'Wajib menunggu balasan konfirmasi dari pembeli di chat WhatsApp.'
              : null,
          processResult: procBuyerResult,
          waExchange: procBuyerWa,
        },
        {
          id: 'step-proc-advance',
          stepNumber: 3,
          title: 'Tandai Siap Dikirim (Masuk Tahap Input Resi)',
          description: allProcDone
            ? 'Seluruh langkah pemrosesan & balasan konfirmasi WA selesai. Lanjutkan ke Siap Dikirim untuk mencatat nomor resi.'
            : 'Selesaikan langkah 1 & 2 (termasuk balasan konfirmasi WA) secara berurutan sebelum melanjutkan ke Siap Dikirim.',
          status: allProcDone ? 'pending' : 'blocked',
          statusLabel: allProcDone ? 'Siap Lanjut' : 'Terkunci',
          controlType: 'ADVANCE_STAGE',
          requiredForNextStage: true,
          blockReason: procBlockReason,
        },
      ];

      return {
        stage,
        stageLabel,
        ownerRole,
        slaTarget: 'Cut-off resi pukul 15.00 WIB',
        controlObjective:
          'Pantau pengemasan & QC di gudang supplier dan kabari pembeli (serta tunggu balasan konfirmasi WA) secara berurutan sebelum tahap Siap Dikirim.',
        gates: [
          {
            id: 'gate-proc-wa',
            label: 'Monitoring status proses supplier',
            satisfied: packingFollowed,
            detail: packingFollowed
              ? 'Progres packing gudang supplier terkonfirmasi'
              : procSupWa.state === 'WAITING_REPLY'
                ? 'Menunggu balasan konfirmasi packing dari supplier di WhatsApp'
                : 'Tanya progres packing & QC di gudang supplier via WA atau tandai sedang dikemas',
          },
          {
            id: 'gate-proc-buyer',
            label: 'Update progres & balasan WA Pembeli',
            satisfied: buyerUpdated,
            detail: buyerUpdated
              ? 'Pembeli sudah membalas informasi status sedang dikemas'
              : procBuyerWa.state === 'WAITING_REPLY'
                ? 'Menunggu balasan konfirmasi WA dari pembeli'
                : 'Wajib kirim info sedang dikemas via WA & tunggu balasan pembeli',
          },
        ],
        waActions: [
          {
            id: 'wa-proc-sup',
            label: 'Tanya Status Proses Packing',
            partyType: 'SUPPLIER',
            intent: 'TANYA_STATUS_PROSES',
            description: 'Tanya progres packing & kesiapan pickup kurir hari ini.',
          },
          {
            id: 'wa-proc-resi',
            label: 'Minta Nomor Resi',
            partyType: 'SUPPLIER',
            intent: 'MINTA_RESI',
            description: 'Minta resi segera jika pengemasan hampir selesai.',
          },
          {
            id: 'wa-proc-buyer',
            label: 'Kirim Status ke Pembeli',
            partyType: 'CUSTOMER',
            intent: 'KIRIM_STATUS_PESANAN',
            description: 'Kabari pembeli bahwa pesanan sedang dikemas oleh gudang.',
          },
        ],
        workflowSteps,
        audits,
        autoPassingKeys,
        paymentEvaluation,
        canAdvancePrimary: allProcDone,
        primaryNextStatus: 'READY TO SHIP',
        allowedNextStatuses,
        blockReason: procBlockReason,
      };
    }

    case 'READY TO SHIP': {
      const rtsResiCutoff = getEffectiveResetCutoff(order, 'READY TO SHIP', 'step-rts-resi');
      const rtsWaCutoff = getEffectiveResetCutoff(order, 'READY TO SHIP', 'step-rts-wa');
      const rtsResiWa = evaluateWaExchange('SUPPLIER', ['MINTA_RESI'], 'MINTA_RESI', rtsResiCutoff);
      const rtsBuyerWa = evaluateWaExchange(
        'CUSTOMER',
        ['KIRIM_STATUS_PESANAN'],
        'KIRIM_STATUS_PESANAN',
        rtsWaCutoff
      );
      const buyerNotified = rtsBuyerWa.state === 'REPLIED';
      const trackingOk =
        hasTracking &&
        !order.wizardStepResets?.['step-rts-resi'] &&
        rtsResiWa.state !== 'WAITING_REPLY';
      const allRtsDone = trackingOk && buyerNotified;
      const rtsBlockReason = !trackingOk
        ? rtsResiWa.state === 'WAITING_REPLY'
          ? 'Permintaan resi sudah dikirim ke WA supplier. Wajib tunggu balasan resi dari supplier pada langkah 1.'
          : 'Masukkan nomor resi terlebih dahulu pada langkah 1.'
        : !buyerNotified
          ? rtsBuyerWa.state === 'WAITING_REPLY'
            ? 'Info resi sudah dikirim ke WA pembeli. Wajib tunggu balasan konfirmasi dari pembeli pada langkah 2.'
            : 'Kirim nomor resi & info kurir ke pembeli (WA) dan tunggu balasannya pada langkah 2 terlebih dahulu.'
          : null;

      const rtsResiLog = findLatestLog(
        (l) =>
          l.actionCode.includes('TRACKING') ||
          l.actionCode.includes('LOGISTICS') ||
          l.actionCode.includes('RESI')
      );
      const rtsResiResult: WizardStepProcessResult = {
        headline: trackingOk
          ? `Resi Ekspedisi Tercatat (${order.trackingNumber})`
          : rtsResiWa.state === 'WAITING_REPLY'
            ? 'Menunggu Balasan Nomor Resi dari Supplier'
            : 'Kelengkapan Kurir & Nomor Resi Pengiriman',
        executedBy: rtsResiWa.replyActor || rtsResiLog?.actor,
        executedAt: rtsResiWa.replyAt || rtsResiLog?.timestamp,
        evidenceRef: trackingOk ? order.trackingNumber : undefined,
        rows: [
          { label: 'Ekspedisi / Layanan', value: order.shippingProvider || '-' },
          {
            label: 'Nomor Resi Pengiriman',
            value: trackingOk
              ? order.trackingNumber
              : rtsResiWa.state === 'WAITING_REPLY'
                ? 'Menunggu Balasan Resi Supplier'
                : 'Belum Diisi',
            tone: trackingOk ? 'good' : 'warn',
            mono: true,
          },
          {
            label: 'Rute & Berat Paket',
            value: `${originCity.cityName} -> ${destinationCity.cityName} (${weightGrams}g)`,
            mono: true,
          },
          {
            label: 'Ongkir Tercatat',
            value: formatIDR(order.shippingFeeCharged),
            mono: true,
          },
        ],
        note:
          rtsResiWa.replyPreview ||
          rtsResiLog?.detail ||
          `Alamat tujuan: ${order.shippingAddress}`,
      };

      const rtsWaLog = findLatestLog(
        (l) => l.targetParty === 'CUSTOMER' && l.actionCode === 'WA_KIRIM_STATUS_PESANAN',
        rtsWaCutoff
      );
      const rtsWaResult: WizardStepProcessResult = {
        headline: buyerNotified
          ? 'Konfirmasi Info Resi Diterima Pembeli'
          : rtsBuyerWa.state === 'WAITING_REPLY'
            ? 'Menunggu Balasan Pembeli (Info Resi)'
            : 'Kesiapan Kirim Info Resi ke Pembeli',
        executedBy: rtsBuyerWa.replyActor || rtsWaLog?.actor,
        executedAt: rtsBuyerWa.replyAt || rtsBuyerWa.outboundAt || rtsWaLog?.timestamp,
        evidenceRef: trackingOk ? order.trackingNumber : undefined,
        rows: [
          {
            label: 'Pembeli & WhatsApp',
            value: `${order.customerName} (${customer?.whatsapp || customer?.phone || '-'})`,
          },
          {
            label: 'Resi yang Dikirim',
            value: trackingOk ? `${order.shippingProvider} · ${order.trackingNumber}` : 'Menunggu Input Resi',
            mono: true,
          },
          {
            label: 'Status Balasan Konfirmasi WA',
            value: buyerNotified
              ? 'Dibalas & Dikonfirmasi Pembeli'
              : rtsBuyerWa.state === 'WAITING_REPLY'
                ? 'Menunggu Balasan Pembeli'
                : 'Belum Dikirim WA',
            tone: buyerNotified ? 'good' : 'warn',
          },
        ],
        note:
          rtsBuyerWa.replyPreview ||
          rtsWaLog?.detail ||
          'Pembeli menerima nomor resi aktif dan ditunggu balasan konfirmasinya.',
      };

      const workflowSteps: StageWorkflowStep[] = [
        {
          id: 'step-rts-resi',
          stepNumber: 1,
          title: 'Minta & Input Nomor Resi Ekspedisi',
          description:
            rtsResiWa.state === 'WAITING_REPLY'
              ? 'Permintaan resi sudah dikirim ke supplier via WA. Wajib tunggu balasan resi dari supplier sebelum lanjut ke langkah 2.'
              : trackingOk
                ? `Resi tercatat: ${order.trackingNumber} (${order.shippingProvider}). Siap dikirim ke pembeli.`
                : 'Isi nama kurir dan nomor resi (min. 5 karakter) atau minta resi dari supplier via WhatsApp.',
          status: trackingOk ? 'done' : 'pending',
          statusLabel: trackingOk
            ? 'Resi Tercatat'
            : rtsResiWa.state === 'WAITING_REPLY'
              ? 'Menunggu Balasan Resi'
              : 'Wajib Diisi',
          controlType: 'INPUT_TRACKING',
          requiredForNextStage: true,
          blockReason:
            rtsResiWa.state === 'WAITING_REPLY'
              ? 'Wajib menunggu balasan nomor resi dari supplier di chat WhatsApp.'
              : null,
          processResult: rtsResiResult,
          waExchange: rtsResiWa,
        },
        {
          id: 'step-rts-wa',
          stepNumber: 2,
          title: 'Kirim Nomor Resi & Info Kurir ke Pembeli (WA)',
          description: buyerNotified
            ? 'Pembeli sudah membalas & mengonfirmasi penerimaan nomor resi via WhatsApp.'
            : rtsBuyerWa.state === 'WAITING_REPLY'
              ? 'Info nomor resi sudah dikirim ke WA pembeli. Wajib tunggu balasan konfirmasinya sebelum menandai Dikirim.'
              : 'Wajib kirim nomor resi via WA dan tunggu balasan konfirmasi pembeli sebelum diserahkan ke kurir.',
          status: buyerNotified ? 'done' : 'pending',
          statusLabel: buyerNotified
            ? 'Terkonfirmasi WA'
            : rtsBuyerWa.state === 'WAITING_REPLY'
              ? 'Menunggu Balasan Pembeli'
              : 'Wajib Dikirim',
          controlType: 'WA_BUYER_STATUS',
          requiredForNextStage: true,
          blockReason:
            rtsBuyerWa.state === 'WAITING_REPLY'
              ? 'Wajib menunggu balasan konfirmasi dari pembeli di chat WhatsApp.'
              : null,
          processResult: rtsWaResult,
          waExchange: rtsBuyerWa,
        },
        {
          id: 'step-rts-advance',
          stepNumber: 3,
          title: 'Serahkan ke Kurir & Tandai Dikirim',
          description: allRtsDone
            ? `Resi ${order.trackingNumber} siap & pembeli sudah mengonfirmasi WA. Klik untuk mengubah status menjadi Dikirim.`
            : 'Selesaikan input resi (langkah 1) dan tunggu balasan konfirmasi WA pembeli (langkah 2) terlebih dahulu.',
          status: allRtsDone ? 'pending' : 'blocked',
          statusLabel: allRtsDone ? 'Siap Dikirim' : 'Terkunci',
          controlType: 'ADVANCE_STAGE',
          requiredForNextStage: true,
          blockReason: rtsBlockReason,
        },
      ];

      return {
        stage,
        stageLabel,
        ownerRole,
        slaTarget: 'Serah kurir & input resi hari yang sama',
        controlObjective:
          'Catat nomor resi pada langkah 1, kirim info resi ke pembeli & tunggu balasannya pada langkah 2 secara berurutan sebelum menandai Dikirim.',
        gates: [
          {
            id: 'gate-rts-resi',
            label: 'Nomor resi ekspedisi terisi',
            satisfied: trackingOk,
            detail: trackingOk
              ? `Resi ${order.trackingNumber} (${order.shippingProvider})`
              : rtsResiWa.state === 'WAITING_REPLY'
                ? 'Menunggu balasan resi dari supplier via WhatsApp'
                : 'Input nomor resi terlebih dahulu atau minta resi dari supplier via WA',
          },
          {
            id: 'gate-rts-wa',
            label: 'Info resi terkirim & dibalas Pembeli',
            satisfied: buyerNotified,
            detail: buyerNotified
              ? 'Pembeli sudah membalas info nomor resi via WhatsApp'
              : rtsBuyerWa.state === 'WAITING_REPLY'
                ? 'Menunggu balasan konfirmasi WA dari pembeli'
                : 'Wajib kirim info resi ke pembeli via WhatsApp & tunggu balasannya',
          },
        ],
        waActions: [
          {
            id: 'wa-rts-sup',
            label: 'Minta Resi ke Supplier',
            partyType: 'SUPPLIER',
            intent: 'MINTA_RESI',
            description: 'Tagih nomor resi pengiriman dari supplier via WhatsApp.',
          },
          {
            id: 'wa-rts-buyer',
            label: 'Kirim Resi & Status ke Pembeli',
            partyType: 'CUSTOMER',
            intent: 'KIRIM_STATUS_PESANAN',
            description: 'Kirim nomor resi & info kurir langsung ke WhatsApp pembeli.',
          },
        ],
        workflowSteps,
        audits,
        autoPassingKeys,
        paymentEvaluation,
        canAdvancePrimary: allRtsDone,
        primaryNextStatus: 'SHIPPED',
        allowedNextStatuses,
        blockReason: rtsBlockReason,
      };
    }

    case 'SHIPPED': {
      const shpWaCutoff = getEffectiveResetCutoff(order, 'SHIPPED', 'step-shp-wa');
      const shpBuyerWa = evaluateWaExchange(
        'CUSTOMER',
        ['KIRIM_STATUS_PESANAN'],
        'KIRIM_STATUS_PESANAN',
        shpWaCutoff
      );
      const buyerNotified = shpBuyerWa.state === 'REPLIED';
      const shpTrackingOk =
        Boolean(order.trackingNumber) && !order.wizardStepResets?.['step-shp-resi'];
      const allShpDone = shpTrackingOk && buyerNotified;
      const shpBlockReason = !shpTrackingOk
        ? 'Pastikan nomor resi tercatat aktif pada langkah 1 terlebih dahulu.'
        : !buyerNotified
          ? shpBuyerWa.state === 'WAITING_REPLY'
            ? 'Notifikasi pengingat penerimaan sudah dikirim via WA. Wajib tunggu balasan konfirmasi pembeli pada langkah 2.'
            : 'Kirim notifikasi resi & pengingat penerimaan ke pembeli (WA) dan tunggu balasannya pada langkah 2 terlebih dahulu.'
          : null;

      const shpResiLog = findLatestLog(
        (l) => l.actionCode.includes('TRACKING') || l.actionCode.includes('SHIPPED')
      );
      const shpResiResult: WizardStepProcessResult = {
        headline: shpTrackingOk
          ? `Status Pengiriman Aktif (${order.shippingProvider})`
          : 'Verifikasi Nomor Resi & Ekspedisi',
        executedBy: shpResiLog?.actor,
        executedAt: shpResiLog?.timestamp,
        evidenceRef: shpTrackingOk ? order.trackingNumber : undefined,
        rows: [
          { label: 'Kurir & Resi', value: `${order.shippingProvider || '-'} · ${order.trackingNumber || '-'}`, mono: true },
          { label: 'Rute Pengiriman', value: `${originCity.cityName} -> ${destinationCity.cityName}` },
          {
            label: 'Estimasi ETD / Berat',
            value: `${order.rajaongkirCheck?.etd || '2-4'} hari · ${weightGrams}g`,
            mono: true,
          },
          {
            label: 'Status Resi',
            value: shpTrackingOk ? 'Aktif Terlacak' : 'Perlu Verifikasi',
            tone: shpTrackingOk ? 'good' : 'warn',
          },
        ],
        note: `Tujuan pengiriman: ${order.shippingAddress}`,
      };

      const codRemaining = Math.max(0, order.totalOrderValue - (order.downPaymentAmount || 0));
      const shpWaLog = findLatestLog(
        (l) => l.targetParty === 'CUSTOMER' && l.actionCode === 'WA_KIRIM_STATUS_PESANAN',
        shpWaCutoff
      );
      const shpWaResult: WizardStepProcessResult = {
        headline: buyerNotified
          ? 'Konfirmasi Pengingat Penerimaan Diterima Pembeli'
          : shpBuyerWa.state === 'WAITING_REPLY'
            ? 'Menunggu Balasan Pembeli (Pengingat Paket)'
            : 'Pengingat Penerimaan Paket ke Pembeli',
        executedBy: shpBuyerWa.replyActor || shpWaLog?.actor,
        executedAt: shpBuyerWa.replyAt || shpBuyerWa.outboundAt || shpWaLog?.timestamp,
        rows: [
          {
            label: 'Pembeli',
            value: `${order.customerName} (${customer?.whatsapp || customer?.phone || '-'})`,
          },
          {
            label: 'Tagihan COD Saat Tiba',
            value:
              order.paymentMethod === 'COD'
                ? formatIDR(codRemaining)
                : 'Non-COD (Sudah Lunas / Escrow)',
            tone: order.paymentMethod === 'COD' ? 'warn' : 'good',
            mono: true,
          },
          {
            label: 'Status Balasan Konfirmasi WA',
            value: buyerNotified
              ? 'Dibalas & Dikonfirmasi Pembeli'
              : shpBuyerWa.state === 'WAITING_REPLY'
                ? 'Menunggu Balasan Pembeli'
                : 'Belum Dikirim WA',
            tone: buyerNotified ? 'good' : 'warn',
          },
        ],
        note:
          shpBuyerWa.replyPreview ||
          shpWaLog?.detail ||
          (order.paymentMethod === 'COD'
            ? `Ingatkan pembeli menyiapkan tunai ${formatIDR(codRemaining)} saat kurir tiba.`
            : 'Pembeli diingatkan memantau paket hingga tiba.'),
      };

      const workflowSteps: StageWorkflowStep[] = [
        {
          id: 'step-shp-resi',
          stepNumber: 1,
          title: 'Verifikasi Resi & Ekspedisi Pengiriman',
          description: shpTrackingOk
            ? `Paket dalam perjalanan via ${order.shippingProvider} · Resi ${order.trackingNumber}.`
            : 'Nomor resi belum tercatat / diatur ulang — lengkapi agar pelacakan akurat.',
          status: shpTrackingOk ? 'done' : 'pending',
          statusLabel: shpTrackingOk ? 'Aktif' : 'Perlu Resi',
          controlType: 'INPUT_TRACKING',
          requiredForNextStage: true,
          processResult: shpResiResult,
        },
        {
          id: 'step-shp-wa',
          stepNumber: 2,
          title: 'Kirim Notifikasi Resi & Pengingat Penerimaan (WA)',
          description: buyerNotified
            ? 'Pembeli sudah membalas detail resi & pengingat penerimaan paket via WhatsApp.'
            : shpBuyerWa.state === 'WAITING_REPLY'
              ? 'Pengingat penerimaan paket sudah dikirim. Wajib tunggu balasan konfirmasi pembeli di chat WA sebelum lanjut.'
              : order.paymentMethod === 'COD'
                ? 'Wajib untuk COD: kirim WA pengingat menyiapkan tunai saat kurir tiba dan tunggu balasan pembeli.'
                : 'Wajib kirim nomor resi & tautan cek paket ke WhatsApp pembeli dan tunggu balasannya.',
          status: buyerNotified ? 'done' : 'pending',
          statusLabel: buyerNotified
            ? 'Terkonfirmasi WA'
            : shpBuyerWa.state === 'WAITING_REPLY'
              ? 'Menunggu Balasan Pembeli'
              : 'Wajib Dikirim',
          controlType: 'WA_BUYER_STATUS',
          requiredForNextStage: true,
          blockReason:
            shpBuyerWa.state === 'WAITING_REPLY'
              ? 'Wajib menunggu balasan konfirmasi dari pembeli di chat WhatsApp.'
              : null,
          processResult: shpWaResult,
          waExchange: shpBuyerWa,
        },
        {
          id: 'step-shp-advance',
          stepNumber: 3,
          title: 'Konfirmasi Paket Tiba di Pembeli (atau Catat Kendala)',
          description: allShpDone
            ? 'Jika kurir melaporkan paket telah diterima, tandai Terkirim. Jika gagal kirim/alamat bermasalah, catat Gagal Kirim.'
            : 'Selesaikan verifikasi resi dan tunggu balasan konfirmasi WA dari pembeli terlebih dahulu.',
          status: allShpDone ? 'pending' : 'blocked',
          statusLabel: allShpDone ? 'Menunggu Tiba' : 'Terkunci',
          controlType: 'ADVANCE_STAGE',
          requiredForNextStage: true,
          blockReason: shpBlockReason,
        },
      ];

      return {
        stage,
        stageLabel,
        ownerRole,
        slaTarget: 'Pantau pengiriman H+1 s/d H+5',
        controlObjective:
          'Pantau resi pengiriman dan kirim pengingat penerimaan ke pembeli (serta tunggu balasannya) secara berurutan sebelum menandai paket tiba.',
        gates: [
          {
            id: 'gate-shp-resi',
            label: 'Resi tercatat aktif',
            satisfied: shpTrackingOk,
            detail: shpTrackingOk
              ? `${order.shippingProvider} · ${order.trackingNumber}`
              : 'Resi belum tercatat',
          },
          {
            id: 'gate-shp-wa',
            label: 'Notifikasi resi terkirim & dibalas Pembeli',
            satisfied: buyerNotified,
            detail: buyerNotified
              ? 'Pembeli sudah membalas status pengiriman & resi'
              : shpBuyerWa.state === 'WAITING_REPLY'
                ? 'Menunggu balasan konfirmasi WA dari pembeli'
                : 'Wajib kirim nomor resi via WhatsApp & tunggu balasan pembeli',
          },
        ],
        waActions: [
          {
            id: 'wa-shp-buyer',
            label: 'Kirim Status & Resi ke Pembeli',
            partyType: 'CUSTOMER',
            intent: 'KIRIM_STATUS_PESANAN',
            description: 'Kirim detail pengiriman, resi, & pengingat penerimaan paket.',
          },
          {
            id: 'wa-shp-inv',
            label: 'Kirim Ulang Invoice',
            partyType: 'CUSTOMER',
            intent: 'KIRIM_INVOICE',
            description: 'Kirim salinan invoice resmi sebagai bukti transaksi.',
          },
        ],
        workflowSteps,
        audits,
        autoPassingKeys,
        paymentEvaluation,
        canAdvancePrimary: allShpDone,
        primaryNextStatus: 'DELIVERED',
        allowedNextStatuses,
        blockReason: shpBlockReason,
      };
    }

    case 'DELIVERED': {
      const delWaCutoff = getEffectiveResetCutoff(order, 'DELIVERED', 'step-del-wa');
      const delBuyerWa = evaluateWaExchange(
        'CUSTOMER',
        ['KIRIM_STATUS_PESANAN', 'KIRIM_INVOICE'],
        'KIRIM_STATUS_PESANAN',
        delWaCutoff
      );
      const settled =
        !order.wizardStepResets?.['step-del-pay'] &&
        (order.settlementStatus
          ? order.settlementStatus === 'SETTLED'
          : order.paymentStatus === 'PAID');
      const buyerWa = delBuyerWa.state === 'REPLIED';
      const allDelDone = settled && buyerWa;
      const delBlockReason = !settled
        ? 'Konfirmasi pelunasan / settlement dana pada langkah 1 terlebih dahulu.'
        : !buyerWa
          ? delBuyerWa.state === 'WAITING_REPLY'
            ? 'Pesan konfirmasi penerimaan sudah dikirim via WA. Wajib tunggu balasan konfirmasi pembeli pada langkah 2.'
            : 'Konfirmasi kepuasan & kirim invoice lunas ke pembeli (WA) serta tunggu balasannya pada langkah 2 terlebih dahulu.'
          : null;

      const delPayLog = findLatestLog(
        (l) => l.actionCode.includes('PAYMENT') || l.actionCode.includes('SETTLE')
      );
      const delPayResult: WizardStepProcessResult = {
        headline: settled
          ? 'Hasil Settlement & Rekonsiliasi Dana Pesanan'
          : 'Rincian Tagihan & Settlement Dana Pembeli',
        executedBy: delPayLog?.actor,
        executedAt: order.settledAt || delPayLog?.timestamp,
        evidenceRef: order.settlementReference || order.paymentReference,
        rows: [
          {
            label: 'Metode, Bayar & Settlement',
            value: `${methodLabel} · ${formatPaymentStatusLabel(order.paymentStatus)}${order.settlementStatus ? ` · ${formatSettlementStatusLabel(order.settlementStatus)}` : ''}`,
            tone: settled ? 'good' : 'warn',
          },
          { label: 'Total Nilai Tagihan', value: formatIDR(order.totalOrderValue), mono: true },
          {
            label: 'DP / Pembayaran Diterima',
            value: settled
              ? formatIDR(order.totalOrderValue)
              : formatIDR(order.downPaymentAmount || 0),
            mono: true,
          },
          {
            label: 'Status Tagihan PO Supplier',
            value: linkedPo
              ? linkedPo.isPaid
                ? `${linkedPo.poNumber} · Lunas ke Supplier`
                : `${linkedPo.poNumber} · Belum Dibayar (${formatIDR(linkedPo.totalActualCost)})`
              : 'Tanpa PO Tertaut',
            tone: linkedPo ? (linkedPo.isPaid ? 'good' : 'warn') : 'neutral',
            mono: true,
          },
          {
            label: 'Estimasi Laba Bersih',
            value: `${estNetProfit >= 0 ? '+' : ''}${formatIDR(estNetProfit)} (${marginPct.toFixed(1)}%)`,
            tone: estNetProfit > 0 ? 'good' : 'danger',
            mono: true,
          },
        ],
        formulaSummary: `${formatIDR(netRevenue)} (Net) - ${formatIDR(totalCogs)} (HPP) - ${formatIDR(order.marketplaceFee)} (Komisi) - ${formatIDR(order.adCostAttributed)} (Iklan) = ${estNetProfit >= 0 ? '+' : ''}${formatIDR(estNetProfit)} (${marginPct.toFixed(1)}%)`,
        note: delPayLog?.detail || 'Pastikan dana COD dari ekspedisi atau escrow kanal sudah cair penuh serta tagihan PO ke supplier tercatat.',
      };

      const delWaLog = findLatestLog(
        (l) =>
          l.targetParty === 'CUSTOMER' &&
          (l.actionCode === 'WA_KIRIM_STATUS_PESANAN' || l.actionCode === 'WA_KIRIM_INVOICE'),
        delWaCutoff
      );
      const delWaResult: WizardStepProcessResult = {
        headline: buyerWa
          ? 'Konfirmasi Penerimaan & Kepuasan Diterima Pembeli'
          : delBuyerWa.state === 'WAITING_REPLY'
            ? 'Menunggu Balasan Konfirmasi Terima Paket Pembeli'
            : 'Konfirmasi Penerimaan Paket Pembeli',
        executedBy: delBuyerWa.replyActor || delWaLog?.actor,
        executedAt: delBuyerWa.replyAt || delBuyerWa.outboundAt || delWaLog?.timestamp,
        rows: [
          {
            label: 'Pembeli',
            value: `${order.customerName} (${customer?.whatsapp || customer?.phone || '-'})`,
          },
          {
            label: 'Status Balasan Konfirmasi WA',
            value: buyerWa
              ? 'Dibalas & Dikonfirmasi Pembeli'
              : delBuyerWa.state === 'WAITING_REPLY'
                ? 'Menunggu Balasan Pembeli'
                : 'Belum Dikirim WA',
            tone: buyerWa ? 'good' : 'warn',
          },
        ],
        note:
          delBuyerWa.replyPreview ||
          delWaLog?.detail ||
          'Pastikan barang diterima dalam kondisi baik tanpa komplain.',
      };

      const workflowSteps: StageWorkflowStep[] = [
        {
          id: 'step-del-pay',
          stepNumber: 1,
          title: 'Verifikasi Pelunasan / Settlement Dana COD & Escrow',
          description: settled
            ? `Dana pembayaran sudah lunas (${formatPaymentStatusLabel(order.paymentStatus)}).`
            : `Status bayar saat ini: ${formatPaymentStatusLabel(order.paymentStatus)}. Wajib konfirmasi pelunasan dana COD/escrow sebelum menutup pesanan.`,
          status: settled ? 'done' : 'pending',
          statusLabel: settled ? 'Lunas' : 'Perlu Pelunasan',
          controlType: 'SETTLE_PAYMENT',
          requiredForNextStage: true,
          processResult: delPayResult,
        },
        {
          id: 'step-del-wa',
          stepNumber: 2,
          title: 'Konfirmasi Kepuasan & Kirim Invoice Lunas (WA)',
          description: buyerWa
            ? 'Pembeli sudah membalas & mengonfirmasi bahwa paket diterima dengan baik.'
            : delBuyerWa.state === 'WAITING_REPLY'
              ? 'Pesan konfirmasi terima paket / nota lunas sudah dikirim. Wajib tunggu balasan pembeli di chat WA sebelum menutup pesanan.'
              : 'Wajib konfirmasi penerimaan barang via WhatsApp dan tunggu balasan pembeli sebelum pesanan ditutup selesai.',
          status: buyerWa ? 'done' : 'pending',
          statusLabel: buyerWa
            ? 'Terkonfirmasi WA'
            : delBuyerWa.state === 'WAITING_REPLY'
              ? 'Menunggu Balasan Pembeli'
              : 'Wajib Dikonfirmasi',
          controlType: 'WA_BUYER_STATUS',
          requiredForNextStage: true,
          blockReason:
            delBuyerWa.state === 'WAITING_REPLY'
              ? 'Wajib menunggu balasan konfirmasi penerimaan paket dari pembeli di chat WhatsApp.'
              : null,
          processResult: delWaResult,
          waExchange: delBuyerWa,
        },
        {
          id: 'step-del-advance',
          stepNumber: 3,
          title: 'Tutup Pesanan ke Selesai & Akui Pendapatan',
          description: allDelDone
            ? 'Pelunasan & balasan konfirmasi pembeli selesai. Tandai Selesai untuk mencatat pendapatan ke buku keuangan.'
            : 'Selesaikan pelunasan (langkah 1) dan tunggu balasan konfirmasi WA pembeli (langkah 2) secara berurutan.',
          status: allDelDone ? 'pending' : 'blocked',
          statusLabel: allDelDone ? 'Siap Diselesaikan' : 'Terkunci',
          controlType: 'ADVANCE_STAGE',
          requiredForNextStage: true,
          blockReason: delBlockReason,
        },
      ];

      return {
        stage,
        stageLabel,
        ownerRole,
        slaTarget: 'Konfirmasi & settlement < 48 jam',
        controlObjective:
          'Pastikan dana COD/Escrow sudah lunas dan konfirmasi kondisi paket (serta tunggu balasan pembeli) secara berurutan sebelum menutup pesanan ke Selesai.',
        gates: [
          {
            id: 'gate-del-pay',
            label: 'Status dana lunas / settlement aman',
            satisfied: settled,
            detail: `Status bayar saat ini: ${formatPaymentStatusLabel(order.paymentStatus)}`,
          },
          {
            id: 'gate-del-wa',
            label: 'Konfirmasi kepuasan & balasan WA Pembeli',
            satisfied: buyerWa,
            detail: buyerWa
              ? 'Pembeli sudah membalas konfirmasi penerimaan barang'
              : delBuyerWa.state === 'WAITING_REPLY'
                ? 'Menunggu balasan konfirmasi penerimaan dari pembeli via WhatsApp'
                : 'Kirim pesan konfirmasi terima paket via WhatsApp & tunggu balasan pembeli',
          },
        ],
        waActions: [
          {
            id: 'wa-del-buyer',
            label: 'Konfirmasi Paket Diterima',
            partyType: 'CUSTOMER',
            intent: 'KIRIM_STATUS_PESANAN',
            description: 'Tanyakan kondisi paket & bantu kendala sebelum order selesai.',
          },
          {
            id: 'wa-del-inv',
            label: 'Kirim Invoice Lunas',
            partyType: 'CUSTOMER',
            intent: 'KIRIM_INVOICE',
            description: 'Kirim bukti nota lunas resmi ke WhatsApp pembeli.',
          },
        ],
        workflowSteps,
        audits,
        autoPassingKeys,
        paymentEvaluation,
        canAdvancePrimary: allDelDone,
        primaryNextStatus: 'COMPLETED',
        allowedNextStatuses,
        blockReason: delBlockReason,
      };
    }

    case 'COMPLETED': {
      const cmpRetCutoff = getEffectiveResetCutoff(order, 'COMPLETED', 'step-cmp-retention');
      const cmpRetWa = evaluateWaExchange(
        'CUSTOMER',
        ['KIRIM_STATUS_STOK'],
        'KIRIM_STATUS_STOK',
        cmpRetCutoff
      );
      const paid =
        !order.wizardStepResets?.['step-cmp-finance'] &&
        (order.settlementStatus
          ? order.settlementStatus === 'SETTLED'
          : order.paymentStatus === 'PAID');
      const retentionSent = cmpRetWa.state === 'REPLIED';

      const realizedPoItem = linkedPo?.items.find((i) => i.orderId === order.id);
      const realizedCogs = realizedPoItem ? realizedPoItem.actualCost : totalCogs;
      const realizedNetProfit =
        netRevenue - realizedCogs - order.marketplaceFee - order.adCostAttributed;
      const realizedMarginPct = netRevenue > 0 ? (realizedNetProfit / netRevenue) * 100 : 0;

      const cmpFinanceLog = findLatestLog(
        (l) => l.actionCode.includes('PAYMENT') || l.actionCode.includes('COMPLETED') || l.actionCode.includes('SETTLE')
      );
      const cmpFinanceResult: WizardStepProcessResult = {
        headline: paid
          ? 'Rekonsiliasi Laba Bersih & Pembukuan Final (Tercatat)'
          : 'Menunggu Settlement Dana COD / Escrow',
        executedBy: cmpFinanceLog?.actor,
        executedAt: order.settledAt || cmpFinanceLog?.timestamp,
        evidenceRef: order.settlementReference || order.paymentReference || linkedPo?.poNumber,
        rows: [
          { label: 'Pendapatan Produk Bersih', value: formatIDR(netRevenue), mono: true },
          { label: 'HPP Supplier Realisasi', value: `- ${formatIDR(realizedCogs)}`, mono: true },
          {
            label: `Komisi Kanal (${order.channelType}) + Iklan`,
            value: `- ${formatIDR(order.marketplaceFee + order.adCostAttributed)}`,
            mono: true,
          },
          {
            label: 'Laba Bersih Final & Margin %',
            value: `${realizedNetProfit >= 0 ? '+' : ''}${formatIDR(realizedNetProfit)} (${realizedMarginPct.toFixed(1)}%)`,
            tone: realizedNetProfit > 0 ? 'good' : 'danger',
            mono: true,
          },
          {
            label: 'Status Settlement Kas & PO Supplier',
            value: `${order.settlementStatus ? formatSettlementStatusLabel(order.settlementStatus) : formatPaymentStatusLabel(order.paymentStatus)} · PO ${linkedPo ? (linkedPo.isPaid ? 'Lunas' : 'Tempo/Belum Lunas') : '-'}`,
            tone: paid && (!linkedPo || linkedPo.isPaid) ? 'good' : 'warn',
          },
        ],
        formulaSummary: `${formatIDR(netRevenue)} (Net) - ${formatIDR(realizedCogs)} (HPP) - ${formatIDR(order.marketplaceFee)} (Komisi) - ${formatIDR(order.adCostAttributed)} (Iklan) = ${realizedNetProfit >= 0 ? '+' : ''}${formatIDR(realizedNetProfit)} (${realizedMarginPct.toFixed(1)}%)`,
        note: `PO Referensi: ${linkedPo?.poNumber || '-'} · Status Settlement: ${paid ? 'Cair & Diakui' : 'Piutang / Menunggu Pencairan'}`,
      };

      const cmpRetLog = findLatestLog(
        (l) => l.targetParty === 'CUSTOMER' && l.actionCode === 'WA_KIRIM_STATUS_STOK',
        cmpRetCutoff
      );
      const cmpRetResult: WizardStepProcessResult = {
        headline: retentionSent
          ? 'Hasil Follow-Up Retensi & Repeat Order (Direspons)'
          : cmpRetWa.state === 'WAITING_REPLY'
            ? 'Menunggu Balasan Retensi Pembeli'
            : 'Rencana Retensi Pelanggan',
        executedBy: cmpRetWa.replyActor || cmpRetLog?.actor,
        executedAt: cmpRetWa.replyAt || cmpRetWa.outboundAt || cmpRetLog?.timestamp,
        rows: [
          {
            label: 'Pelanggan & Segmen',
            value: `${order.customerName} (${customer ? formatCustomerSegmentLabel(customer.segment) : 'Reguler'})`,
          },
          {
            label: 'Total Order Pelanggan',
            value: `${customerOrders.length} transaksi`,
            mono: true,
          },
          {
            label: 'Status Balasan Retensi WA',
            value: retentionSent
              ? 'Dibalas Pembeli'
              : cmpRetWa.state === 'WAITING_REPLY'
                ? 'Menunggu Balasan Pembeli'
                : 'Belum Dikirim',
            tone: retentionSent ? 'good' : 'warn',
          },
        ],
        note:
          cmpRetWa.replyPreview ||
          cmpRetLog?.detail ||
          'Kirim informasi stok & promo repeat order dan tunggu respons pelanggan.',
      };

      const workflowSteps: StageWorkflowStep[] = [
        {
          id: 'step-cmp-finance',
          stepNumber: 1,
          title: 'Pembukuan Pendapatan, HPP & Salinan Invoice',
          description: paid
            ? 'Transaksi selesai, status pembayaran Lunas, dan laba tercatat pada laporan keuangan.'
            : `Pesanan selesai namun status bayar masih ${formatPaymentStatusLabel(order.paymentStatus)}. Konfirmasi pelunasan jika dana sudah diterima.`,
          status: paid ? 'done' : 'pending',
          statusLabel: paid ? 'Tercatat Lunas' : 'Cek Pelunasan',
          controlType: 'SETTLE_PAYMENT',
          requiredForNextStage: true,
          processResult: cmpFinanceResult,
        },
        {
          id: 'step-cmp-retention',
          stepNumber: 2,
          title: 'Retensi Pelanggan & Penawaran Repeat Order (WA)',
          description: retentionSent
            ? 'Pembeli sudah membalas pesan penawaran stok / repeat order.'
            : cmpRetWa.state === 'WAITING_REPLY'
              ? 'Pesan follow-up repeat order sudah dikirim ke pembeli. Menunggu balasan pelanggan di chat WhatsApp.'
              : 'Kirim info ketersediaan stok atau produk pelengkap via WhatsApp dan tunggu respons pembeli.',
          status: retentionSent ? 'done' : 'pending',
          statusLabel: retentionSent
            ? 'Direspons Pembeli'
            : cmpRetWa.state === 'WAITING_REPLY'
              ? 'Menunggu Balasan Pembeli'
              : 'Wajib Follow-Up',
          controlType: 'WA_RETENTION',
          requiredForNextStage: true,
          blockReason:
            cmpRetWa.state === 'WAITING_REPLY'
              ? 'Menunggu balasan pelanggan atas pesan follow-up WhatsApp.'
              : null,
          processResult: cmpRetResult,
          waExchange: cmpRetWa,
        },
      ];

      return {
        stage,
        stageLabel,
        ownerRole,
        slaTarget: 'Selesai & Retensi Pelanggan',
        controlObjective:
          'Pesanan telah selesai & pendapatan diakui. Pastikan pelunasan tercatat dan selesaikan follow-up retensi pelanggan.',
        gates: [
          {
            id: 'gate-cmp-done',
            label: 'Pendapatan & HPP tercatat di Keuangan',
            satisfied: paid,
            detail: 'Transaksi selesai dan tercatat pada buku kas',
          },
        ],
        waActions: [
          {
            id: 'wa-cmp-inv',
            label: 'Kirim Salinan Invoice',
            partyType: 'CUSTOMER',
            intent: 'KIRIM_INVOICE',
            description: 'Kirim ulang invoice resmi jika dibutuhkan pelanggan.',
          },
          {
            id: 'wa-cmp-stock',
            label: 'Kirim Update Stok Produk',
            partyType: 'CUSTOMER',
            intent: 'KIRIM_STATUS_STOK',
            description: 'Informasikan ketersediaan stok terbaru untuk repeat order.',
          },
        ],
        workflowSteps,
        audits,
        autoPassingKeys,
        paymentEvaluation,
        canAdvancePrimary: false,
        primaryNextStatus: null,
        allowedNextStatuses,
        blockReason: null,
      };
    }

    default: {
      // CANCELLED | FAILED DELIVERY | RETURNED | REFUNDED | DISPUTED
      const excCutoff = getEffectiveResetCutoff(order, stage, 'step-exc-coord');
      const excBuyerWa = evaluateWaExchange('CUSTOMER', undefined, 'KIRIM_STATUS_PESANAN', excCutoff);
      const excSupWa = evaluateWaExchange('SUPPLIER', undefined, 'TANYA_STATUS_PROSES', excCutoff);
      const hasForwardOrRerun = hasLogAfterCutoff(
        logs,
        excCutoff,
        (l) =>
          l.stage === stage &&
          (l.actionCode.startsWith('FORWARD_') ||
            l.actionCode === 'STEP_RERUN_EXCEPTION_COORDINATION')
      );
      const anyWaWaiting =
        excBuyerWa.state === 'WAITING_REPLY' || excSupWa.state === 'WAITING_REPLY';
      const anyWaReplied =
        excBuyerWa.state === 'REPLIED' || excSupWa.state === 'REPLIED';
      const hasCoord =
        (anyWaReplied && !anyWaWaiting) ||
        (hasForwardOrRerun && !anyWaWaiting);

      const excCoordLog = findLatestLog(
        (l) =>
          l.stage === stage &&
          (l.actionCode.startsWith('WA_') ||
            l.actionCode.startsWith('FORWARD_') ||
            l.actionCode === 'STEP_RERUN_EXCEPTION_COORDINATION'),
        excCutoff
      );
      const excResult: WizardStepProcessResult = {
        headline: hasCoord
          ? `Hasil Koordinasi Penanganan ${stageLabel}`
          : anyWaWaiting
            ? `Menunggu Balasan Koordinasi ${stageLabel}`
            : `Ringkasan Kasus ${stageLabel}`,
        executedBy: excBuyerWa.replyActor || excSupWa.replyActor || excCoordLog?.actor,
        executedAt: excBuyerWa.replyAt || excSupWa.replyAt || excCoordLog?.timestamp,
        rows: [
          { label: 'Status Kendala', value: stageLabel, tone: 'danger' },
          {
            label: 'Pembayaran & Nilai Order',
            value: `${methodLabel} (${formatPaymentStatusLabel(order.paymentStatus)}) · ${formatIDR(order.totalOrderValue)}`,
            mono: true,
          },
          {
            label: 'Referensi PO / Resi',
            value: `${linkedPo?.poNumber || 'Belum ada PO'} · ${order.trackingNumber || 'Tanpa resi'}`,
            mono: true,
          },
          {
            label: 'Status Balasan Koordinasi WA',
            value: hasCoord
              ? 'Dibalas & Terkoordinasi'
              : anyWaWaiting
                ? 'Menunggu Balasan WA'
                : 'Perlu Koordinasi WA',
            tone: hasCoord ? 'good' : 'warn',
          },
        ],
        note:
          excBuyerWa.replyPreview ||
          excSupWa.replyPreview ||
          excCoordLog?.detail ||
          'Hubungi pembeli atau supplier melalui WhatsApp dan tunggu balasan konfirmasinya sebelum tindak lanjut.',
      };

      const workflowSteps: StageWorkflowStep[] = [
        {
          id: 'step-exc-coord',
          stepNumber: 1,
          title: 'Koordinasi Penyelesaian Kendala via WhatsApp',
          description: hasCoord
            ? 'Koordinasi kendala dengan pembeli/supplier sudah mendapat balasan konfirmasi pada tahap ini.'
            : anyWaWaiting
              ? 'Pesan koordinasi sudah dikirim via WhatsApp. Wajib tunggu balasan konfirmasi pihak terkait sebelum memilih tindak lanjut.'
              : 'Wajib hubungi pembeli atau supplier via WhatsApp dan tunggu balasan konfirmasinya sebelum tindak lanjut.',
          status: hasCoord ? 'done' : 'pending',
          statusLabel: hasCoord
            ? 'Terkoordinasi'
            : anyWaWaiting
              ? 'Menunggu Balasan WA'
              : 'Perlu Koordinasi',
          controlType: 'EXCEPTION_COORDINATION',
          requiredForNextStage: true,
          blockReason: anyWaWaiting
            ? 'Wajib menunggu balasan konfirmasi dari pembeli/supplier di chat WhatsApp.'
            : null,
          processResult: excResult,
          waExchange: excBuyerWa,
          secondaryWaExchange: excSupWa,
        },
        {
          id: 'step-exc-next',
          stepNumber: 2,
          title: 'Tindak Lanjut Status Akhir Pesanan',
          description:
            allowedNextStatuses.length > 0
              ? hasCoord
                ? 'Pilih tindakan lanjutan yang sesuai setelah koordinasi mendapat balasan.'
                : 'Selesaikan koordinasi & tunggu balasan WA pada langkah 1 terlebih dahulu sebelum memilih tindak lanjut.'
              : 'Status ini bersifat final. Tidak ada transisi status lanjutan.',
          status:
            allowedNextStatuses.length > 0
              ? hasCoord
                ? 'pending'
                : 'blocked'
              : hasCoord
                ? 'done'
                : 'blocked',
          statusLabel:
            allowedNextStatuses.length > 0
              ? hasCoord
                ? 'Pilih Tindak Lanjut'
                : 'Terkunci'
              : hasCoord
                ? 'Final'
                : 'Terkunci',
          controlType: 'ADVANCE_STAGE',
          requiredForNextStage: true,
          blockReason: hasCoord
            ? null
            : anyWaWaiting
              ? 'Wajib menunggu balasan konfirmasi WhatsApp pada langkah 1 terlebih dahulu.'
              : 'Selesaikan koordinasi via WhatsApp pada langkah 1 terlebih dahulu.',
        },
      ];

      return {
        stage,
        stageLabel,
        ownerRole,
        slaTarget: 'Penanganan kendala < 12 jam',
        controlObjective:
          'Koordinasikan penyelesaian kendala dengan pembeli dan supplier melalui WhatsApp serta tunggu balasannya sebelum menentukan status akhir.',
        gates: [
          {
            id: 'gate-exc-log',
            label: 'Koordinasi kendala terkirim & dibalas',
            satisfied: hasCoord,
            detail: hasCoord
              ? 'Koordinasi WA telah mendapat balasan konfirmasi'
              : anyWaWaiting
                ? 'Menunggu balasan koordinasi WhatsApp'
                : 'Hubungi pembeli atau supplier & tunggu balasannya',
          },
        ],
        waActions: [
          {
            id: 'wa-exc-buyer',
            label: 'Hubungi Pembeli (WA)',
            partyType: 'CUSTOMER',
            intent: 'KIRIM_STATUS_PESANAN',
            description: 'Informasikan tindak lanjut kendala, pengiriman ulang, atau refund.',
          },
          {
            id: 'wa-exc-sup',
            label: 'Koordinasi Supplier (WA)',
            partyType: 'SUPPLIER',
            intent: 'TANYA_STATUS_PROSES',
            description: 'Laporkan retur / kendala pengiriman ke supplier terkait.',
          },
        ],
        workflowSteps,
        audits,
        autoPassingKeys,
        paymentEvaluation,
        canAdvancePrimary: stage === 'FAILED DELIVERY' && hasCoord,
        primaryNextStatus: stage === 'FAILED DELIVERY' ? 'SHIPPED' : null,
        allowedNextStatuses,
        blockReason:
          stage === 'FAILED DELIVERY' && !hasCoord
            ? anyWaWaiting
              ? 'Wajib menunggu balasan konfirmasi WhatsApp pada langkah 1 terlebih dahulu.'
              : 'Selesaikan koordinasi kendala via WhatsApp pada langkah 1 terlebih dahulu.'
            : null,
      };
    }
  }
}

export interface WizardStageSummaryStepItem {
  stepNumber: number;
  title: string;
  status: StageWorkflowStep['status'];
  statusLabel: string;
  detail: string;
  processHeadline?: string;
}

export interface WizardStageSummaryMetric {
  label: string;
  value: string;
  tone?: 'neutral' | 'good' | 'warn';
}

export interface PreviousStageResultItem {
  stage: OrderStatus;
  stageLabel: string;
  ownerRole: string;
  completedAt?: string;
  highlight: string;
  detail: string;
  metrics: string[];
}

export interface WizardStageSummary {
  stage: OrderStatus;
  stageLabel: string;
  nextStage: OrderStatus | null;
  nextStageLabel: string | null;
  nextStageOwnerRole: string | null;
  readyToAdvance: boolean;
  completedStepsCount: number;
  totalActionStepsCount: number;
  stepSummaries: WizardStageSummaryStepItem[];
  operationalSnapshot: WizardStageSummaryMetric[];
  previousStageResults: PreviousStageResultItem[];
  transitionImpactNote: string;
}

function getStageTransitionImpactNote(
  currentStage: OrderStatus,
  nextStage: OrderStatus | null
): string {
  if (!nextStage) {
    if (currentStage === 'COMPLETED') {
      return 'Seluruh proses pesanan telah tuntas, pendapatan & HPP tercatat, serta pesan retensi pelanggan terdokumentasi.';
    }
    return 'Pesanan berada pada tahap akhir penanganan kendala dan seluruh riwayat koordinasi telah tersimpan.';
  }

  switch (nextStage) {
    case 'VERIFICATION':
      return 'Pesanan masuk ke tahap Verifikasi oleh Admin untuk audit duplikat & riwayat pelanggan, alamat & ongkir RajaOngkir, stok & kesiapan supplier, margin, kirim invoice, lalu validasi bayar/COD.';
    case 'VERIFIED':
      return 'Pesanan dinyatakan terverifikasi 5/5 & sah untuk segera diberi kabar ke pembeli serta diterbitkan Purchase Order (PO) ke supplier.';
    case 'WAITING FOR SUPPLIER':
      return 'Pesanan dipindahkan ke antrean Menunggu Supplier agar PO dapat dikirim via WhatsApp dan dikonfirmasi jadwal pengemasannya.';
    case 'SUPPLIER PROCESSING':
      return 'Supplier telah mengonfirmasi PO; status dipantau di tahap Diproses Supplier untuk QC & packing sebelum cut-off pickup.';
    case 'READY TO SHIP':
      return 'Pengemasan selesai; pesanan masuk tahap input nomor resi ekspedisi dan kirim info tracking ke pembeli sebelum diserahkan ke kurir.';
    case 'SHIPPED':
      return 'Paket diserahkan ke ekspedisi dengan nomor resi aktif dan status Dikirim dipantau hingga tiba di pembeli.';
    case 'DELIVERED':
      return 'Paket telah tiba di alamat pembeli; lakukan settlement dana COD/escrow, pelunasan PO supplier, dan kirim invoice lunas.';
    case 'COMPLETED':
      return 'Pesanan ditutup Selesai, pendapatan bersih beserta HPP resmi diakui di buku keuangan, dan lanjut follow-up repeat order.';
    default:
      return `Status pesanan akan diperbarui dari ${ORDER_STATUS_META[currentStage].label} ke ${ORDER_STATUS_META[nextStage].label}.`;
  }
}

export function buildWizardStageSummary(params: {
  order: Order;
  spec: StageOperationalControlSpec;
  supplier?: Supplier;
  linkedPo?: PurchaseOrder;
}): WizardStageSummary {
  const { order, spec, supplier, linkedPo } = params;
  const actionSteps = spec.workflowSteps.filter((s) => s.controlType !== 'ADVANCE_STAGE');
  const completedStepsCount = actionSteps.filter((s) => s.status === 'done').length;
  const nextStage = spec.primaryNextStatus;
  const nextStageLabel = nextStage ? ORDER_STATUS_META[nextStage].label : null;
  const nextStageOwnerRole = nextStage ? getOrderStageOwnerRole(nextStage) : null;

  const totalUnits = order.items.reduce((sum, item) => sum + item.quantity, 0);
  const methodLabel = PAYMENT_METHOD_META[spec.paymentEvaluation.paymentMethod].label;
  const paymentStatusLabel = formatPaymentStatusLabel(order.paymentStatus);

  const netRevenue = order.subtotal - order.discount;
  const totalCogs = order.items.reduce((sum, item) => sum + item.purchaseCost * item.quantity, 0);
  const estNetProfit = netRevenue - totalCogs - order.marketplaceFee - order.adCostAttributed;
  const marginPct = netRevenue > 0 ? (estNetProfit / netRevenue) * 100 : 0;

  const currentSeqIdx = ORDER_WORKFLOW_SEQUENCE.indexOf(spec.stage);
  const fallbackAnchor = resolveLastSequentialStage(order.fulfillmentStatus, order.statusHistory);
  const anchorIdx =
    currentSeqIdx >= 0
      ? currentSeqIdx
      : Math.max(0, ORDER_WORKFLOW_SEQUENCE.indexOf(fallbackAnchor) + 1);

  const pickStageNote = (note: string | undefined, fallback: string) =>
    note && !/^Pembaruan status ke\b/i.test(note.trim()) ? note : fallback;

  const previousStageResults: PreviousStageResultItem[] = [];
  for (let i = 0; i < anchorIdx && i < ORDER_WORKFLOW_SEQUENCE.length; i += 1) {
    const prevStage = ORDER_WORKFLOW_SEQUENCE[i];
    const transitionLog = [...order.statusHistory]
      .reverse()
      .find(
        (h) =>
          h.fromStatus === prevStage ||
          (prevStage === 'VERIFICATION' && h.fromStatus === 'NEW')
      );
    const stageOpLogs = (order.operationalLogs || []).filter(
      (l) => l.stage === prevStage || (prevStage === 'VERIFICATION' && l.stage === 'NEW')
    );
    const completedAt = transitionLog?.timestamp || stageOpLogs[0]?.timestamp;
    const ownerRole = getOrderStageOwnerRole(prevStage);

    switch (prevStage) {
      case 'VERIFICATION': {
        const verifiedCount = countCompletedVerificationChecks(order.verificationChecklist);
        const payEvidence = order.verificationEvidence?.payment?.evidenceRef || order.paymentReference;
        const marginEvidence = order.verificationEvidence?.margin?.evidenceRef;
        previousStageResults.push({
          stage: prevStage,
          stageLabel: ORDER_STATUS_META[prevStage].label,
          ownerRole,
          completedAt,
          highlight: `Audit Verifikasi ${verifiedCount}/${VERIFICATION_CHECK_KEYS.length} Sah · Margin ${marginPct.toFixed(1)}%`,
          detail: pickStageNote(
            transitionLog?.note,
            `Pembayaran ${methodLabel} (${paymentStatusLabel}), alamat & kurir ${order.shippingProvider}, stok ${supplier?.name || 'supplier'}, serta laba bersih +${formatIDR(estNetProfit)} telah terverifikasi.`
          ),
          metrics: [
            `Bayar: ${methodLabel} (${paymentStatusLabel})${payEvidence ? ` · ${payEvidence}` : ''}`,
            `Laba Bersih: ${estNetProfit >= 0 ? '+' : ''}${formatIDR(estNetProfit)} (${marginPct.toFixed(1)}%)${marginEvidence ? ` · ${marginEvidence}` : ''}`,
            `Stok: ${supplier?.name || 'Supplier'} (${totalUnits} unit)`,
          ],
        });
        break;
      }
      case 'VERIFIED': {
        previousStageResults.push({
          stage: prevStage,
          stageLabel: ORDER_STATUS_META[prevStage].label,
          ownerRole,
          completedAt,
          highlight: linkedPo
            ? `PO ${linkedPo.poNumber} Terbit ke ${linkedPo.supplierName}`
            : 'Siap Terbit PO & Pembeli Terinfo',
          detail: pickStageNote(
            transitionLog?.note,
            `Pembeli dikabari lolos verifikasi dan Purchase Order ${linkedPo?.poNumber || ''} diterbitkan ke ${supplier?.name || 'supplier'}.`
          ),
          metrics: [
            linkedPo ? `PO: ${linkedPo.poNumber}` : 'PO: Tercatat',
            `HPP PO: ${formatIDR(linkedPo ? linkedPo.totalExpectedCost : totalCogs)}`,
            `Status PO: ${linkedPo ? formatPoStatusLabel(linkedPo.status) : 'Terbit'}`,
          ],
        });
        break;
      }
      case 'WAITING FOR SUPPLIER': {
        previousStageResults.push({
          stage: prevStage,
          stageLabel: ORDER_STATUS_META[prevStage].label,
          ownerRole,
          completedAt,
          highlight: `PO Terkirim WA & Dikonfirmasi ${supplier?.name || 'Supplier'}`,
          detail: pickStageNote(
            transitionLog?.note,
            `PO dikirim ke WhatsApp supplier dan antrean pengemasan telah disanggupi.`
          ),
          metrics: [
            linkedPo?.supplierConfirmedAt
              ? `Konfirmasi: ${formatDateID(linkedPo.supplierConfirmedAt, true)}`
              : 'Konfirmasi: Tercatat',
            `Supplier: ${supplier?.name || '-'}`,
          ],
        });
        break;
      }
      case 'SUPPLIER PROCESSING': {
        previousStageResults.push({
          stage: prevStage,
          stageLabel: ORDER_STATUS_META[prevStage].label,
          ownerRole,
          completedAt,
          highlight: 'Packing & QC Gudang Selesai · Pembeli Terinfo',
          detail: pickStageNote(
            transitionLog?.note,
            `Gudang ${supplier?.name || 'supplier'} menyelesaikan pengemasan & QC dan pembeli telah diberi info progres.`
          ),
          metrics: [
            `Kurir: ${order.shippingProvider || '-'}`,
            `Jumlah: ${totalUnits} unit`,
          ],
        });
        break;
      }
      case 'READY TO SHIP': {
        previousStageResults.push({
          stage: prevStage,
          stageLabel: ORDER_STATUS_META[prevStage].label,
          ownerRole,
          completedAt,
          highlight: order.trackingNumber
            ? `Resi ${order.trackingNumber} (${order.shippingProvider})`
            : 'Nomor Resi & Kurir Tercatat',
          detail: pickStageNote(
            transitionLog?.note,
            `Resi pengiriman dicatat dan dikirim ke WhatsApp pembeli sebelum serah kurir.`
          ),
          metrics: [
            `Resi: ${order.trackingNumber || '-'}`,
            `Ongkir: ${formatIDR(order.shippingFeeCharged)}`,
          ],
        });
        break;
      }
      case 'SHIPPED': {
        previousStageResults.push({
          stage: prevStage,
          stageLabel: ORDER_STATUS_META[prevStage].label,
          ownerRole,
          completedAt,
          highlight: `Paket Dikirim & Diterima (${order.shippingProvider})`,
          detail: pickStageNote(
            transitionLog?.note,
            `Pengiriman melalui ${order.shippingProvider} (${order.trackingNumber || '-'}) selesai hingga tiba di alamat pembeli.`
          ),
          metrics: [
            `Resi: ${order.trackingNumber || '-'}`,
            `Alamat: ${order.shippingAddress}`,
          ],
        });
        break;
      }
      case 'DELIVERED': {
        previousStageResults.push({
          stage: prevStage,
          stageLabel: ORDER_STATUS_META[prevStage].label,
          ownerRole,
          completedAt,
          highlight: `Settlement Dana (${paymentStatusLabel}) & Konfirmasi Pembeli`,
          detail: pickStageNote(
            transitionLog?.note,
            `Dana pesanan terkonfirmasi ${paymentStatusLabel} dan kepuasan penerimaan paket telah dikonfirmasi pembeli.`
          ),
          metrics: [
            `Total Order: ${formatIDR(order.totalOrderValue)}`,
            `Laba Bersih: +${formatIDR(estNetProfit)} (${marginPct.toFixed(1)}%)`,
          ],
        });
        break;
      }
      default:
        break;
    }
  }

  const operationalSnapshot: WizardStageSummaryMetric[] = [
    {
      label: 'Pembeli & Pengiriman',
      value: `${order.customerName} · ${order.shippingProvider || 'Kurir belum diisi'}`,
      tone: order.shippingAddress.trim().length >= 12 ? 'neutral' : 'warn',
    },
    {
      label: 'Item & Supplier',
      value: `${totalUnits} unit (${order.items.length} SKU) · ${supplier?.name || 'Supplier utama'}${
        linkedPo ? ` · ${linkedPo.poNumber}` : ''
      }`,
      tone: supplier ? 'neutral' : 'warn',
    },
    {
      label: 'Pembayaran & Total',
      value: `${methodLabel} (${paymentStatusLabel}) · ${formatIDR(order.totalOrderValue)}`,
      tone:
        order.paymentStatus === 'PAID'
          ? 'good'
          : spec.paymentEvaluation.paymentPath === 'COD' && order.codVerifiedAt
            ? 'good'
            : 'warn',
    },
  ];

  if (order.trackingNumber.trim().length >= 5) {
    operationalSnapshot.push({
      label: 'Nomor Resi Ekspedisi',
      value: `${order.shippingProvider} · ${order.trackingNumber}`,
      tone: 'good',
    });
  } else if (spec.stage === 'VERIFICATION') {
    const doneAuditCount = spec.audits.filter((a) =>
      isCheckProcessVerified({ order, key: a.key, audit: a })
    ).length;
    operationalSnapshot.push({
      label: 'Audit Verifikasi 5 Poin',
      value: `${doneAuditCount}/${VERIFICATION_CHECK_KEYS.length} poin terverifikasi`,
      tone: doneAuditCount === VERIFICATION_CHECK_KEYS.length ? 'good' : 'warn',
    });
  } else if (order.stockCheckStatus && order.stockCheckStatus !== 'IDLE') {
    operationalSnapshot.push({
      label: 'Status Cek Stok Supplier',
      value:
        order.stockCheckStatus === 'STOCK_READY'
          ? `READY (${order.stockCheckAvailableQty ?? totalUnits}+ unit)`
          : order.stockCheckStatus === 'WAITING_SUPPLIER'
            ? 'Menunggu balasan WA supplier'
            : order.stockCheckStatus === 'STOCK_EMPTY'
              ? 'Stok Kosong'
              : `Stok Kurang (${order.stockCheckAvailableQty ?? 0} unit)`,
      tone: order.stockCheckStatus === 'STOCK_READY' ? 'good' : 'warn',
    });
  }

  return {
    stage: spec.stage,
    stageLabel: spec.stageLabel,
    nextStage,
    nextStageLabel,
    nextStageOwnerRole,
    readyToAdvance: nextStage ? spec.canAdvancePrimary : completedStepsCount === actionSteps.length,
    completedStepsCount,
    totalActionStepsCount: actionSteps.length,
    stepSummaries: actionSteps.map((s) => ({
      stepNumber: s.stepNumber,
      title: s.title,
      status: s.status,
      statusLabel: s.statusLabel,
      detail: s.description,
      processHeadline: s.processResult?.headline,
    })),
    operationalSnapshot,
    previousStageResults,
    transitionImpactNote: getStageTransitionImpactNote(spec.stage, nextStage),
  };
}

export interface PhaseWorkflowStep extends StageWorkflowStep {
  ownerStage: OrderStatus;
  ownerStageLabel: string;
}

export interface PhaseOperationalControlSpec {
  phase: OrderProgressPhaseDefinition | null;
  isExceptionPhase: boolean;
  activeStage: OrderStatus;
  stageLabel: string;
  ownerRole: string;
  slaTarget: string;
  controlObjective: string;
  gates: StageOperationalGate[];
  waActions: StageWaQuickAction[];
  workflowSteps: PhaseWorkflowStep[];
  audits: VerificationCheckAudit[];
  autoPassingKeys: ReturnType<typeof getAutoPassingCheckKeys>;
  paymentEvaluation: PaymentAndCodRiskEvaluation;
  canAdvancePrimary: boolean;
  primaryNextStatus: OrderStatus | null;
  allowedNextStatuses: OrderStatus[];
  blockReason: string | null;
  activeSubStageSpec: StageOperationalControlSpec;
}

export function getPhaseOperationalControlSpec(params: {
  order: Order;
  phase?: OrderProgressPhaseDefinition | null;
  exceptionStage?: OrderStatus;
  allBusinessOrders: Order[];
  customer?: Customer;
  suppliers: Supplier[];
  products: Product[];
  purchaseOrders: PurchaseOrder[];
  conversations?: Conversation[];
}): PhaseOperationalControlSpec {
  const {
    order,
    phase,
    exceptionStage,
    allBusinessOrders,
    customer,
    suppliers,
    products,
    purchaseOrders,
    conversations = [],
  } = params;

  const activeOrderStage: OrderStatus =
    order.fulfillmentStatus === 'NEW' ? 'VERIFICATION' : order.fulfillmentStatus;

  if (!phase || (exceptionStage && !ORDER_WORKFLOW_SEQUENCE.includes(exceptionStage))) {
    const targetStage = exceptionStage || activeOrderStage;
    const singleSpec = getStageOperationalControlSpec({
      order,
      stage: targetStage,
      allBusinessOrders,
      customer,
      suppliers,
      products,
      purchaseOrders,
      conversations,
    });
    return {
      phase: null,
      isExceptionPhase: true,
      activeStage: singleSpec.stage,
      stageLabel: singleSpec.stageLabel,
      ownerRole: singleSpec.ownerRole,
      slaTarget: singleSpec.slaTarget,
      controlObjective: singleSpec.controlObjective,
      gates: singleSpec.gates,
      waActions: singleSpec.waActions,
      workflowSteps: singleSpec.workflowSteps.map((step) => ({
        ...step,
        ownerStage: singleSpec.stage,
        ownerStageLabel: singleSpec.stageLabel,
      })),
      audits: singleSpec.audits,
      autoPassingKeys: singleSpec.autoPassingKeys,
      paymentEvaluation: singleSpec.paymentEvaluation,
      canAdvancePrimary: singleSpec.canAdvancePrimary,
      primaryNextStatus: singleSpec.primaryNextStatus,
      allowedNextStatuses: singleSpec.allowedNextStatuses,
      blockReason: singleSpec.blockReason,
      activeSubStageSpec: singleSpec,
    };
  }

  const isExceptionOrder = !ORDER_WORKFLOW_SEQUENCE.includes(activeOrderStage);
  const lastSeqStage = resolveLastSequentialStage(activeOrderStage, order.statusHistory);
  const activeSeqIdx = ORDER_WORKFLOW_SEQUENCE.indexOf(lastSeqStage);

  const subSpecs = phase.stages.map((subStage) =>
    getStageOperationalControlSpec({
      order,
      stage: subStage,
      allBusinessOrders,
      customer,
      suppliers,
      products,
      purchaseOrders,
      conversations,
    })
  );

  const mergedSteps: PhaseWorkflowStep[] = [];
  const mergedGates: StageOperationalGate[] = [];
  const mergedWaActions: StageWaQuickAction[] = [];
  const seenWaKeys = new Set<string>();

  for (const subSpec of subSpecs) {
    const subSeqIdx = ORDER_WORKFLOW_SEQUENCE.indexOf(subSpec.stage);
    const isPastSubStage = isExceptionOrder
      ? subSeqIdx < activeSeqIdx || (subSeqIdx === activeSeqIdx && activeOrderStage !== subSpec.stage)
      : subSeqIdx < activeSeqIdx;

    for (const gate of subSpec.gates) {
      mergedGates.push(
        isPastSubStage && !gate.satisfied
          ? {
              ...gate,
              satisfied: true,
              detail: `${gate.detail} (Sub-tahap selesai)`,
            }
          : gate
      );
    }

    for (const wa of subSpec.waActions) {
      const key = `${wa.partyType}:${wa.intent}`;
      if (!seenWaKeys.has(key)) {
        seenWaKeys.add(key);
        mergedWaActions.push(wa);
      }
    }

    for (const step of subSpec.workflowSteps) {
      const normalizedStep: PhaseWorkflowStep =
        isPastSubStage && step.status !== 'done'
          ? {
              ...step,
              status: 'done',
              statusLabel:
                step.controlType === 'ADVANCE_STAGE' ? 'Sub-Tahap Selesai' : 'Terpenuhi',
              blockReason: null,
              ownerStage: subSpec.stage,
              ownerStageLabel: subSpec.stageLabel,
            }
          : {
              ...step,
              ownerStage: subSpec.stage,
              ownerStageLabel: subSpec.stageLabel,
            };
      mergedSteps.push(normalizedStep);
    }
  }

  const renumberedSteps: PhaseWorkflowStep[] = mergedSteps.map((step, index) => ({
    ...step,
    stepNumber: index + 1,
  }));

  const activeIdxInPhase = subSpecs.findIndex((s) => s.stage === activeOrderStage);
  const lastPhaseSeqIdx = ORDER_WORKFLOW_SEQUENCE.indexOf(phase.stages[phase.stages.length - 1]);
  const activeSubStageSpec =
    activeIdxInPhase >= 0
      ? subSpecs[activeIdxInPhase]
      : activeSeqIdx > lastPhaseSeqIdx
        ? subSpecs[subSpecs.length - 1]
        : subSpecs[0];

  return {
    phase,
    isExceptionPhase: false,
    activeStage: activeSubStageSpec.stage,
    stageLabel: phase.label,
    ownerRole: phase.ownerRole,
    slaTarget: activeSubStageSpec.slaTarget,
    controlObjective:
      phase.stages.length > 1
        ? `${phase.shortDescription}. Seluruh langkah dari ${phase.stages
            .map((st) => ORDER_STATUS_META[st].label)
            .join(' → ')} disatukan berurutan tanpa menghilangkan satu pun tahapan audit.`
        : activeSubStageSpec.controlObjective,
    gates: mergedGates,
    waActions: mergedWaActions,
    workflowSteps: renumberedSteps,
    audits: activeSubStageSpec.audits,
    autoPassingKeys: activeSubStageSpec.autoPassingKeys,
    paymentEvaluation: activeSubStageSpec.paymentEvaluation,
    canAdvancePrimary: activeSubStageSpec.canAdvancePrimary,
    primaryNextStatus: activeSubStageSpec.primaryNextStatus,
    allowedNextStatuses: activeSubStageSpec.allowedNextStatuses,
    blockReason: activeSubStageSpec.blockReason,
    activeSubStageSpec,
  };
}



