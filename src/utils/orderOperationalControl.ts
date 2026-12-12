import {
  CommunicationPartyType,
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
  resolveLastSequentialStage,
} from './businessLogic';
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
  calculateOrderWeightGrams,
  evaluateShippingFeeMarginGap,
  findRajaOngkirCity,
} from './rajaongkir';
import {
  countCompletedVerificationChecks,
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
}): StageOperationalControlSpec {
  const { order, allBusinessOrders, customer, suppliers, products, purchaseOrders } = params;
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

  const hasWaBuyerNotified = (intent?: WaIntentCategory, cutoffIso = '') =>
    hasLogAfterCutoff(
      logs,
      cutoffIso,
      (l) => l.targetParty === 'CUSTOMER' && (!intent || l.actionCode === `WA_${intent}`)
    );
  const hasWaSupplierContacted = (intent?: WaIntentCategory, cutoffIso = '') =>
    hasLogAfterCutoff(
      logs,
      cutoffIso,
      (l) => l.targetParty === 'SUPPLIER' && (!intent || l.actionCode === `WA_${intent}`)
    );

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

      const payProcessResult: WizardStepProcessResult | undefined =
        payDone ||
        Boolean(payProof) ||
        Boolean(order.codVerifiedAt) ||
        order.paymentClaimStatus !== 'NONE' ||
        order.paymentStatus === 'PAID' ||
        paymentEvaluation.paymentPath === 'COD'
          ? {
              headline: payDone
                ? 'Hasil Validasi Pembayaran & Risiko COD (Terpenuhi)'
                : 'Evaluasi Pembayaran & Mitigasi Risiko COD',
              executedBy: payProof?.executedBy,
              executedAt: payProof?.executedAt || order.codVerifiedAt,
              evidenceRef: payProof?.evidenceRef || order.paymentReference,
              rows: payResultRows,
              note: payProof?.summary || order.codVerificationNote || payAudit.auditDetail,
            }
          : undefined;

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
      const dupProcessResult: WizardStepProcessResult | undefined =
        dupDone || dupProof || !dupAudit.autoPassed
          ? {
              headline: dupDone
                ? 'Hasil Audit Duplikat & Riwayat Pelanggan (Terpenuhi)'
                : 'Hasil Pindai Awal Pelanggan',
              executedBy: dupProof?.executedBy,
              executedAt: dupProof?.executedAt,
              evidenceRef: dupProof?.evidenceRef,
              rows: dupResultRows,
              note: dupProof?.summary || dupAudit.auditDetail,
            }
          : undefined;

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
      const addrProcessResult: WizardStepProcessResult | undefined =
        addrDone || addrProof || order.rajaongkirCheck || !addrAudit.autoPassed
          ? {
              headline: addrDone
                ? 'Hasil Audit Alamat, Ekspedisi & Ongkir (Terpenuhi)'
                : 'Ringkasan Kelengkapan Alamat & Ongkir',
              executedBy: addrProof?.executedBy,
              executedAt: addrProof?.executedAt || order.rajaongkirCheck?.checkedAt,
              evidenceRef: addrProof?.evidenceRef,
              rows: addrResultRows,
              note: addrProof?.summary || addrAudit.auditDetail,
            }
          : undefined;

      const primaryLink = products
        .find((p) => p.id === order.items[0]?.productId)
        ?.supplierLinks.find((l) => l.supplierId === primarySupplierId);
      const stockStatusLabel =
        order.stockCheckStatus === 'STOCK_READY'
          ? 'READY (Konfirmasi Supplier)'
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
            stockDone || order.stockCheckStatus === 'STOCK_READY'
              ? 'good'
              : order.stockCheckStatus === 'STOCK_EMPTY' || order.stockCheckStatus === 'STOCK_PARTIAL'
                ? 'danger'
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
      const stockProcessResult: WizardStepProcessResult | undefined =
        stockDone ||
        stockProof ||
        (order.stockCheckStatus && order.stockCheckStatus !== 'IDLE') ||
        !stockAudit.autoPassed
          ? {
              headline: stockDone
                ? 'Hasil Verifikasi Stok & Kesiapan Supplier (Terpenuhi)'
                : 'Evaluasi Kesiapan Stok Supplier',
              executedBy: stockProof?.executedBy,
              executedAt: stockProof?.executedAt || order.stockCheckRespondedAt,
              evidenceRef: stockProof?.evidenceRef,
              rows: stockResultRows,
              note: stockProof?.summary || order.stockCheckSummary || stockAudit.auditDetail,
            }
          : undefined;

      const marginItemBreakdown = order.items
        .map(
          (i) =>
            `${i.productName} (${i.quantity}x): Jual ${formatIDR(i.sellingPrice * i.quantity)} - HPP ${formatIDR(i.purchaseCost * i.quantity)} = ${formatIDR((i.sellingPrice - i.purchaseCost) * i.quantity)}`
        )
        .join(' · ');
      const marginRows: WizardStepDetailRow[] = [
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
      marginRows.push(
        {
          label: 'Laba Bersih & Margin Bersih %',
          value: `${estNetProfit >= 0 ? '+' : ''}${formatIDR(estNetProfit)} (${marginPct.toFixed(1)}%)`,
          tone: estNetProfit > 0 ? 'good' : 'danger',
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
          ? 'Hasil Perhitungan & Audit Margin Bersih (Terpenuhi)'
          : marginAudit.autoPassed
            ? 'Rincian Perhitungan Margin Transaksi (Siap Disahkan)'
            : 'Peringatan Margin Bersih Negatif / Defisit',
        executedBy: marginProof?.executedBy,
        executedAt: marginProof?.executedAt,
        evidenceRef: marginProof?.evidenceRef,
        rows: marginRows,
        formulaSummary: `${formatIDR(netRevenue)} (Net) - ${formatIDR(totalCogs)} (HPP) - ${formatIDR(order.marketplaceFee)} (Komisi) - ${formatIDR(order.adCostAttributed)} (Iklan) = ${estNetProfit >= 0 ? '+' : ''}${formatIDR(estNetProfit)} (${marginPct.toFixed(1)}%)`,
        note: marginItemBreakdown || marginAudit.auditDetail,
      };

      const workflowSteps: StageWorkflowStep[] = [
        {
          id: 'step-ver-payment',
          stepNumber: 1,
          title: 'Validasi Pembayaran & Mitigasi Risiko COD',
          description: payDesc,
          status: payDone ? 'done' : 'pending',
          statusLabel: payDone
            ? 'Terpenuhi'
            : isClaimPendingAdmin
              ? 'Konfirmasi Admin'
              : hasPaymentPass
                ? 'Siap Disahkan'
                : 'Belum Terpenuhi',
          controlType: 'VERIFY_PAYMENT_OR_COD',
          requiredForNextStage: true,
          processResult: payProcessResult,
        },
        {
          id: 'step-ver-dup',
          stepNumber: 2,
          title: 'Audit Duplikat Order & Riwayat Pelanggan',
          description:
            dupDone && dupProof
              ? `${dupProof.summary} (Bukti: ${dupProof.evidenceRef})`
              : dupAudit.auditDetail,
          status: dupDone ? 'done' : 'pending',
          statusLabel: dupDone
            ? 'Terpenuhi'
            : dupAudit.autoPassed
              ? 'Siap Diaudit'
              : 'Perlu Klarifikasi',
          controlType: 'AUDIT_DUPLICATE_CUSTOMER',
          requiredForNextStage: true,
          processResult: dupProcessResult,
        },
        {
          id: 'step-ver-addr',
          stepNumber: 3,
          title: 'Audit Kelengkapan Alamat & Ekspedisi',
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
          stepNumber: 4,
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
                : null,
          processResult: stockProcessResult,
        },
        {
          id: 'step-ver-margin',
          stepNumber: 5,
          title: 'Validasi Margin Bersih Transaksi',
          description:
            marginDone && marginProof
              ? `${marginProof.summary} (Bukti: ${marginProof.evidenceRef})`
              : marginAudit.auditDetail,
          status: marginDone ? 'done' : marginAudit.autoPassed ? 'pending' : 'blocked',
          statusLabel: marginDone
            ? 'Terpenuhi'
            : marginAudit.autoPassed
              ? 'Siap Diaudit'
              : 'Margin Negatif',
          controlType: 'AUDIT_MARGIN',
          requiredForNextStage: true,
          processResult: marginProcessResult,
        },
        {
          id: 'step-ver-advance',
          stepNumber: 6,
          title: `Loloskan ke Status Terverifikasi (${checklistDone}/${VERIFICATION_CHECK_KEYS.length} Selesai)`,
          description: checklistComplete
            ? 'Seluruh 5 proses verifikasi terbukti sah. Pesanan siap masuk tahap pembuatan PO supplier.'
            : 'Selesaikan semua langkah 1–5 di atas langsung dari kontrol masing-masing hingga 5/5 terpenuhi.',
          status: checklistComplete ? 'pending' : 'blocked',
          statusLabel: checklistComplete ? 'Siap Lanjut' : 'Terkunci',
          controlType: 'ADVANCE_STAGE',
          requiredForNextStage: true,
          blockReason: checklistComplete
            ? null
            : `Masih ${VERIFICATION_CHECK_KEYS.length - checklistDone} proses verifikasi yang belum diselesaikan.`,
        },
      ];

      return {
        stage,
        stageLabel,
        ownerRole,
        slaTarget: '< 30 menit (Prepaid) / < 6 jam (COD)',
        controlObjective:
          'Jalankan seluruh 5 proses verifikasi langsung pada setiap langkah di bawah agar pesanan siap dibuatkan PO tanpa pindah halaman.',
        gates: [
          {
            id: 'gate-ver-pay',
            label: 'Proses validasi pembayaran / COD dijalankan',
            satisfied: payDone && hasPaymentPass,
            detail: payDone
              ? 'Bukti pembayaran / verifikasi COD tercatat'
              : 'Jalankan validasi mutasi, gateway, atau konfirmasi WA COD',
          },
          {
            id: 'gate-ver-stock',
            label: 'Stok & kesiapan supplier terverifikasi',
            satisfied: stockDone,
            detail: stockDone
              ? 'Stok supplier terkonfirmasi aman'
              : hasStockPass
                ? 'Jalankan konfirmasi stok katalog atau tanya stok via WA supplier'
                : 'Stok katalog kurang — wajib konfirmasi stok via WA supplier',
          },
          {
            id: 'gate-ver-5',
            label: `Checklist proses lengkap (${checklistDone}/${VERIFICATION_CHECK_KEYS.length})`,
            satisfied: checklistComplete,
            detail: checklistComplete
              ? 'Semua 5 proses verifikasi telah dijalankan dan lolos'
              : 'Selesaikan seluruh proses verifikasi (tidak bisa asal centang)',
          },
        ],
        waActions: [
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
          {
            id: 'wa-ver-inv',
            label: 'Kirim Invoice ke Pembeli',
            partyType: 'CUSTOMER',
            intent: 'KIRIM_INVOICE',
            description: 'Kirim rincian tagihan & instruksi bayar awal ke pembeli via WhatsApp.',
          },
          {
            id: 'wa-ver-stock',
            label: 'Tanya Stok ke Supplier',
            partyType: 'SUPPLIER',
            intent: 'TANYA_STOK',
            description: 'Kirim WA cek stok SKU & qty ke supplier (membantu verifikasi stok).',
          },
        ],
        workflowSteps,
        audits,
        autoPassingKeys,
        paymentEvaluation,
        canAdvancePrimary: checklistComplete,
        primaryNextStatus: 'VERIFIED',
        allowedNextStatuses,
        blockReason: checklistComplete
          ? null
          : 'Jalankan seluruh 5 proses verifikasi hingga checklist otomatis lengkap 5/5.',
      };
    }

    case 'VERIFIED': {
      const buyerCutoff = getEffectiveResetCutoff(order, 'VERIFIED', 'step-vfd-buyer');
      const buyerNotified = hasWaBuyerNotified('KIRIM_STATUS_PESANAN', buyerCutoff);
      const poReset = Boolean(order.wizardStepResets?.['step-vfd-po']);
      const poReady = Boolean(linkedPo) && !poReset;
      const auditOk = checklistComplete || order.fulfillmentStatus !== 'VERIFIED';
      const vfdBuyerDone = buyerNotified && auditOk;
      const allVfdDone = vfdBuyerDone && poReady;
      const vfdBlockReason = !vfdBuyerDone
        ? 'Kabari pembeli status terverifikasi via WhatsApp pada langkah 1 terlebih dahulu.'
        : !poReady
          ? 'Terbitkan Purchase Order (PO) ke supplier pada langkah 2 terlebih dahulu.'
          : null;

      const vfdBuyerWaLog = findLatestLog(
        (l) => l.targetParty === 'CUSTOMER' && l.actionCode === 'WA_KIRIM_STATUS_PESANAN',
        buyerCutoff
      );
      const vfdBuyerResult: WizardStepProcessResult = {
        headline: vfdBuyerDone
          ? 'Hasil Notifikasi Status Terverifikasi ke Pembeli'
          : 'Kesiapan Audit & Notifikasi Pembeli',
        executedBy: vfdBuyerWaLog?.actor,
        executedAt: vfdBuyerWaLog?.timestamp,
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
            label: 'Status Pesan Status Order',
            value: vfdBuyerDone ? 'Terkirim ke Pembeli' : 'Menunggu Kirim WA',
            tone: vfdBuyerDone ? 'good' : 'warn',
          },
          {
            label: 'Nilai Transaksi',
            value: formatIDR(order.totalOrderValue),
            mono: true,
          },
        ],
        note:
          vfdBuyerWaLog?.detail ||
          'Pembeli diberi tahu bahwa pesanan lolos verifikasi dan siap masuk penerbitan PO.',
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
                buyerNotified
                  ? 'Pembeli sudah dikabari pesanan lolos verifikasi.'
                  : 'Wajib kabari pembeli bahwa pesanan lolos & segera diproses ke gudang.'
              }`
            : `Audit verifikasi baru ${checklistDone}/${VERIFICATION_CHECK_KEYS.length}. Jalankan audit pelengkap jika perlu.`,
          status: vfdBuyerDone ? 'done' : 'pending',
          statusLabel: vfdBuyerDone ? 'Terkirim' : auditOk ? 'Wajib Dikabari' : 'Perlu Audit',
          controlType: 'WA_BUYER_STATUS',
          requiredForNextStage: true,
          processResult: vfdBuyerResult,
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
            ? 'PO sudah terbit dan pembeli sudah dikabari. Lanjutkan ke tahap pemrosesan supplier.'
            : 'Selesaikan langkah 1 & 2 secara berurutan sebelum melanjutkan.',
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
          'Kabari pembeli pesanan lolos dan terbitkan Purchase Order resmi ke supplier secara berurutan tanpa dilewati.',
        gates: [
          {
            id: 'gate-vfd-check',
            label: 'Audit verifikasi 5/5 & WA Pembeli',
            satisfied: vfdBuyerDone,
            detail: vfdBuyerDone
              ? `Checklist ${checklistDone}/${VERIFICATION_CHECK_KEYS.length} & pembeli sudah dikabari`
              : 'Wajib kabari pembeli status lolos verifikasi via WhatsApp',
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
      const poSent = Boolean(linkedPo) && hasWaSupplierContacted('KIRIM_PO', waitPoCutoff);
      const supConfirmed =
        !order.wizardStepResets?.['step-wait-confirm'] &&
        (Boolean(linkedPo?.supplierConfirmedAt) ||
          hasWaSupplierContacted('TANYA_STATUS_PROSES', waitConfirmCutoff));
      const allWaitDone = poSent && supConfirmed;
      const waitBlockReason = !poSent
        ? 'Terbitkan & kirim PO ke WhatsApp supplier pada langkah 1 terlebih dahulu.'
        : !supConfirmed
          ? 'Konfirmasi antrean packing dari supplier pada langkah 2 terlebih dahulu.'
          : null;

      const waitPoWaLog = findLatestLog(
        (l) => l.targetParty === 'SUPPLIER' && l.actionCode === 'WA_KIRIM_PO',
        waitPoCutoff
      );
      const waitPoResult: WizardStepProcessResult = {
        headline: poSent
          ? `Rincian PO ${linkedPo?.poNumber || ''} Terkirim ke Supplier`
          : 'Detail Pengiriman PO ke WhatsApp Supplier',
        executedBy: waitPoWaLog?.actor,
        executedAt: waitPoWaLog?.timestamp || linkedPo?.createdAt,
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
            label: 'Status Pengiriman WA PO',
            value: poSent ? 'Sudah Dikirim via WA' : 'Belum Dikirim via WA',
            tone: poSent ? 'good' : 'warn',
          },
        ],
        note:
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
          : 'Status Konfirmasi Pengerjaan Supplier',
        executedBy: waitConfirmLog?.actor,
        executedAt: linkedPo?.supplierConfirmedAt || waitConfirmLog?.timestamp,
        evidenceRef: linkedPo?.poNumber,
        rows: [
          {
            label: 'Status Konfirmasi PO',
            value: linkedPo?.supplierConfirmedAt
              ? `Terkonfirmasi (${formatDateID(linkedPo.supplierConfirmedAt, true)})`
              : supConfirmed
                ? 'Sudah Di-follow-up WA'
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
                  ? 'Rincian PO sudah dikirim via WhatsApp.'
                  : 'Wajib kirim rincian PO & alamat tujuan ke WhatsApp supplier.'
              }`
            : `Belum ada PO untuk ${supplier?.name || 'supplier'}. Terbitkan PO langsung di sini lalu kirim via WhatsApp.`,
          status: poSent ? 'done' : 'pending',
          statusLabel: poSent ? 'Terkirim' : linkedPo ? 'Kirim WA PO' : 'Buat & Kirim PO',
          controlType: 'WA_SEND_PO',
          requiredForNextStage: true,
          processResult: waitPoResult,
        },
        {
          id: 'step-wait-confirm',
          stepNumber: 2,
          title: 'Konfirmasi Antrean Packing dari Supplier',
          description: supConfirmed
            ? `Konfirmasi supplier tercatat (${linkedPo?.supplierConfirmedAt ? 'PO terkonfirmasi' : 'sudah di-follow-up WA'}).`
            : `Wajib pastikan ${supplier?.name || 'supplier'} mengonfirmasi stok & jadwal pengemasan.`,
          status: supConfirmed ? 'done' : 'pending',
          statusLabel: supConfirmed ? 'Terkonfirmasi' : 'Menunggu Konfirmasi',
          controlType: 'CONFIRM_SUPPLIER_PO',
          requiredForNextStage: true,
          processResult: waitConfirmResult,
        },
        {
          id: 'step-wait-advance',
          stepNumber: 3,
          title: 'Masuk Tahap Diproses Supplier',
          description: allWaitDone
            ? 'Supplier sudah menyanggupi PO. Pindahkan ke status Diproses Supplier.'
            : 'Selesaikan langkah 1 & 2 secara berurutan terlebih dahulu.',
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
          'Terbitkan & kirim PO ke WhatsApp supplier, konfirmasi kesiapan packing, lalu lanjutkan ke Diproses Supplier secara berurutan.',
        gates: [
          {
            id: 'gate-wait-po',
            label: 'PO dikirim ke Supplier',
            satisfied: poSent,
            detail: linkedPo
              ? poSent
                ? `PO ${linkedPo.poNumber} sudah dikirim ke supplier`
                : `Kirim PO ${linkedPo.poNumber} via WhatsApp ke supplier`
              : 'Terbitkan PO dan kirim detailnya via WhatsApp ke supplier',
          },
          {
            id: 'gate-wait-confirm',
            label: 'Konfirmasi proses dari Supplier',
            satisfied: supConfirmed,
            detail: linkedPo?.supplierConfirmedAt
              ? 'Supplier sudah mengonfirmasi PO'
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
      const packingFollowed =
        !order.wizardStepResets?.['step-proc-sup'] &&
        (hasWaSupplierContacted('TANYA_STATUS_PROSES', procSupCutoff) ||
          linkedPo?.status === 'PROCESSING' ||
          Boolean(linkedPo?.supplierConfirmedAt));
      const buyerUpdated = hasWaBuyerNotified('KIRIM_STATUS_PESANAN', procBuyerCutoff);
      const allProcDone = packingFollowed && buyerUpdated;
      const procBlockReason = !packingFollowed
        ? 'Pantau pengemasan & QC gudang supplier pada langkah 1 terlebih dahulu.'
        : !buyerUpdated
          ? 'Kirim update status sedang dikemas ke pembeli (WA) pada langkah 2 terlebih dahulu.'
          : null;

      const procSupLog = findLatestLog(
        (l) => l.targetParty === 'SUPPLIER' && l.actionCode === 'WA_TANYA_STATUS_PROSES',
        procSupCutoff
      );
      const procSupResult: WizardStepProcessResult = {
        headline: packingFollowed
          ? 'Hasil Monitoring Packing & QC Gudang Supplier'
          : 'Status Antrean Packing & QC Gudang',
        executedBy: procSupLog?.actor,
        executedAt: procSupLog?.timestamp || linkedPo?.supplierConfirmedAt || undefined,
        evidenceRef: linkedPo?.poNumber,
        rows: [
          {
            label: 'PO & Supplier',
            value: `${linkedPo?.poNumber || '-'} · ${supplier?.name || linkedPo?.supplierName || '-'}`,
            mono: true,
          },
          {
            label: 'Status Packing Gudang',
            value: linkedPo ? formatPoStatusLabel(linkedPo.status) : 'Dalam Pemantauan',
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
          procSupLog?.detail ||
          `Pastikan pengemasan white-label (${totalUnits} unit) lolos cek kualitas sebelum diserahkan ke kurir.`,
      };

      const procBuyerLog = findLatestLog(
        (l) => l.targetParty === 'CUSTOMER' && l.actionCode === 'WA_KIRIM_STATUS_PESANAN',
        procBuyerCutoff
      );
      const procBuyerResult: WizardStepProcessResult = {
        headline: buyerUpdated
          ? 'Bukti Notifikasi Sedang Dikemas ke Pembeli'
          : 'Notifikasi Status Pengemasan ke Pembeli',
        executedBy: procBuyerLog?.actor,
        executedAt: procBuyerLog?.timestamp,
        rows: [
          {
            label: 'Pembeli Tujuan',
            value: `${order.customerName} (${customer?.whatsapp || customer?.phone || '-'})`,
          },
          {
            label: 'Status Pesan Pengemasan',
            value: buyerUpdated ? 'Terkirim ke Pembeli' : 'Belum Dikirim',
            tone: buyerUpdated ? 'good' : 'warn',
          },
          {
            label: 'Item Dikemas',
            value: `${totalUnits} unit (${order.items.map((i) => i.productName).join(', ')})`,
          },
        ],
        note:
          procBuyerLog?.detail ||
          'Pembeli diinformasikan pesanan sedang dalam proses pengemasan & persiapan pickup kurir.',
      };

      const workflowSteps: StageWorkflowStep[] = [
        {
          id: 'step-proc-sup',
          stepNumber: 1,
          title: 'Pantau Pengemasan & QC Gudang Supplier',
          description: linkedPo
            ? `PO ${linkedPo.poNumber} berstatus ${formatPoStatusLabel(linkedPo.status)}. Pastikan QC & pengemasan selesai sebelum cut-off 15.00 WIB.`
            : 'Follow-up progres packing & QC pesanan di gudang supplier via WhatsApp.',
          status: packingFollowed ? 'done' : 'pending',
          statusLabel: packingFollowed ? 'Terpantau' : 'Perlu Follow-up',
          controlType: 'MONITOR_PACKING',
          requiredForNextStage: true,
          processResult: procSupResult,
        },
        {
          id: 'step-proc-buyer',
          stepNumber: 2,
          title: 'Update Status Sedang Dikemas ke Pembeli (WA)',
          description: buyerUpdated
            ? 'Pembeli sudah menerima informasi bahwa pesanan sedang dikemas.'
            : 'Wajib kirim pembaruan status pengemasan agar pembeli memperoleh info progres terkini.',
          status: buyerUpdated ? 'done' : 'pending',
          statusLabel: buyerUpdated ? 'Terkirim' : 'Wajib Dikabari',
          controlType: 'WA_BUYER_STATUS',
          requiredForNextStage: true,
          processResult: procBuyerResult,
        },
        {
          id: 'step-proc-advance',
          stepNumber: 3,
          title: 'Tandai Siap Dikirim (Masuk Tahap Input Resi)',
          description: allProcDone
            ? 'Seluruh langkah pemrosesan selesai. Lanjutkan ke Siap Dikirim untuk mencatat nomor resi.'
            : 'Selesaikan langkah 1 & 2 secara berurutan sebelum melanjutkan ke Siap Dikirim.',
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
          'Pantau pengemasan & QC di gudang supplier dan kabari pembeli secara berurutan sebelum tahap Siap Dikirim.',
        gates: [
          {
            id: 'gate-proc-wa',
            label: 'Monitoring status proses supplier',
            satisfied: packingFollowed,
            detail: hasWaSupplierContacted('TANYA_STATUS_PROSES')
              ? 'Sudah di-follow-up via WhatsApp ke supplier'
              : 'Tanya progres packing & QC di gudang supplier via WA',
          },
          {
            id: 'gate-proc-buyer',
            label: 'Update progres ke Pembeli',
            satisfied: buyerUpdated,
            detail: buyerUpdated
              ? 'Pembeli sudah menerima update sedang dikemas'
              : 'Wajib kirim info sedang dikemas ke pembeli via WhatsApp',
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
      const rtsWaCutoff = getEffectiveResetCutoff(order, 'READY TO SHIP', 'step-rts-wa');
      const buyerNotified = hasWaBuyerNotified('KIRIM_STATUS_PESANAN', rtsWaCutoff);
      const trackingOk = hasTracking && !order.wizardStepResets?.['step-rts-resi'];
      const allRtsDone = trackingOk && buyerNotified;
      const rtsBlockReason = !trackingOk
        ? 'Masukkan nomor resi terlebih dahulu pada langkah 1.'
        : !buyerNotified
          ? 'Kirim nomor resi & info kurir ke pembeli (WA) pada langkah 2 terlebih dahulu.'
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
          : 'Kelengkapan Kurir & Nomor Resi Pengiriman',
        executedBy: rtsResiLog?.actor,
        executedAt: rtsResiLog?.timestamp,
        evidenceRef: trackingOk ? order.trackingNumber : undefined,
        rows: [
          { label: 'Ekspedisi / Layanan', value: order.shippingProvider || '-' },
          {
            label: 'Nomor Resi Pengiriman',
            value: trackingOk ? order.trackingNumber : 'Belum Diisi',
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
          rtsResiLog?.detail ||
          `Alamat tujuan: ${order.shippingAddress}`,
      };

      const rtsWaLog = findLatestLog(
        (l) => l.targetParty === 'CUSTOMER' && l.actionCode === 'WA_KIRIM_STATUS_PESANAN',
        rtsWaCutoff
      );
      const rtsWaResult: WizardStepProcessResult = {
        headline: buyerNotified
          ? 'Notifikasi Resi & Kurir Terkirim ke Pembeli'
          : 'Kesiapan Kirim Info Resi ke Pembeli',
        executedBy: rtsWaLog?.actor,
        executedAt: rtsWaLog?.timestamp,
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
            label: 'Status Pengiriman Pesan WA',
            value: buyerNotified ? 'Terkirim' : 'Belum Dikirim',
            tone: buyerNotified ? 'good' : 'warn',
          },
        ],
        note:
          rtsWaLog?.detail ||
          'Pembeli menerima nomor resi aktif dan perkiraan estimasi tiba paket.',
      };

      const workflowSteps: StageWorkflowStep[] = [
        {
          id: 'step-rts-resi',
          stepNumber: 1,
          title: 'Minta & Input Nomor Resi Ekspedisi',
          description: trackingOk
            ? `Resi tercatat: ${order.trackingNumber} (${order.shippingProvider}). Siap dikirim ke pembeli.`
            : 'Isi nama kurir dan nomor resi (min. 5 karakter) atau minta resi dari supplier via WhatsApp.',
          status: trackingOk ? 'done' : 'pending',
          statusLabel: trackingOk ? 'Resi Tercatat' : 'Wajib Diisi',
          controlType: 'INPUT_TRACKING',
          requiredForNextStage: true,
          processResult: rtsResiResult,
        },
        {
          id: 'step-rts-wa',
          stepNumber: 2,
          title: 'Kirim Nomor Resi & Info Kurir ke Pembeli (WA)',
          description: buyerNotified
            ? 'Notifikasi nomor resi sudah terkirim ke WhatsApp pembeli.'
            : 'Wajib kirim nomor resi agar pembeli dapat melacak paket dan bersiap menerima kiriman.',
          status: buyerNotified ? 'done' : 'pending',
          statusLabel: buyerNotified ? 'Terkirim' : 'Wajib Dikirim',
          controlType: 'WA_BUYER_STATUS',
          requiredForNextStage: true,
          processResult: rtsWaResult,
        },
        {
          id: 'step-rts-advance',
          stepNumber: 3,
          title: 'Serahkan ke Kurir & Tandai Dikirim',
          description: allRtsDone
            ? `Resi ${order.trackingNumber} siap & pembeli sudah dikabari. Klik untuk mengubah status menjadi Dikirim.`
            : 'Selesaikan input resi (langkah 1) dan kirim info resi ke pembeli (langkah 2) terlebih dahulu.',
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
          'Catat nomor resi pada langkah 1 dan kirim info resi ke pembeli pada langkah 2 secara berurutan sebelum menandai Dikirim.',
        gates: [
          {
            id: 'gate-rts-resi',
            label: 'Nomor resi ekspedisi terisi',
            satisfied: trackingOk,
            detail: trackingOk
              ? `Resi ${order.trackingNumber} (${order.shippingProvider})`
              : 'Input nomor resi terlebih dahulu atau minta resi dari supplier via WA',
          },
          {
            id: 'gate-rts-wa',
            label: 'Info resi terkirim ke Pembeli',
            satisfied: buyerNotified,
            detail: buyerNotified
              ? 'Nomor resi sudah dikirim ke WhatsApp pembeli'
              : 'Wajib kirim info resi ke pembeli via WhatsApp',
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
      const buyerNotified = hasWaBuyerNotified('KIRIM_STATUS_PESANAN', shpWaCutoff);
      const shpTrackingOk =
        Boolean(order.trackingNumber) && !order.wizardStepResets?.['step-shp-resi'];
      const allShpDone = shpTrackingOk && buyerNotified;
      const shpBlockReason = !shpTrackingOk
        ? 'Pastikan nomor resi tercatat aktif pada langkah 1 terlebih dahulu.'
        : !buyerNotified
          ? 'Kirim notifikasi resi & pengingat penerimaan ke pembeli (WA) pada langkah 2 terlebih dahulu.'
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
          ? 'Notifikasi Pengiriman & Pengingat Penerimaan Terkirim'
          : 'Pengingat Penerimaan Paket ke Pembeli',
        executedBy: shpWaLog?.actor,
        executedAt: shpWaLog?.timestamp,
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
            label: 'Status Notifikasi WA',
            value: buyerNotified ? 'Terkirim ke Pembeli' : 'Belum Dikirim',
            tone: buyerNotified ? 'good' : 'warn',
          },
        ],
        note:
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
            ? 'Pembeli sudah dikirimi detail resi & pengingat penerimaan paket.'
            : order.paymentMethod === 'COD'
              ? 'Wajib untuk COD: ingatkan pembeli menyiapkan uang tunai sesuai tagihan saat kurir tiba.'
              : 'Wajib kirim nomor resi & tautan cek paket ke WhatsApp pembeli.',
          status: buyerNotified ? 'done' : 'pending',
          statusLabel: buyerNotified ? 'Terkirim' : 'Wajib Dikirim',
          controlType: 'WA_BUYER_STATUS',
          requiredForNextStage: true,
          processResult: shpWaResult,
        },
        {
          id: 'step-shp-advance',
          stepNumber: 3,
          title: 'Konfirmasi Paket Tiba di Pembeli (atau Catat Kendala)',
          description: allShpDone
            ? 'Jika kurir melaporkan paket telah diterima, tandai Terkirim. Jika gagal kirim/alamat bermasalah, catat Gagal Kirim.'
            : 'Selesaikan verifikasi resi dan kirim notifikasi WA ke pembeli terlebih dahulu.',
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
          'Pantau resi pengiriman dan kirim pengingat penerimaan ke pembeli secara berurutan sebelum menandai paket tiba.',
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
            label: 'Notifikasi resi terkirim ke Pembeli',
            satisfied: buyerNotified,
            detail: buyerNotified
              ? 'Pembeli sudah dikirimi status pengiriman & resi'
              : 'Wajib kirim nomor resi via WhatsApp agar pembeli siaga menerima paket',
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
      const settled =
        order.paymentStatus === 'PAID' && !order.wizardStepResets?.['step-del-pay'];
      const buyerWa =
        hasWaBuyerNotified('KIRIM_STATUS_PESANAN', delWaCutoff) ||
        hasWaBuyerNotified('KIRIM_INVOICE', delWaCutoff);
      const allDelDone = settled && buyerWa;
      const delBlockReason = !settled
        ? 'Konfirmasi pelunasan / settlement dana pada langkah 1 terlebih dahulu.'
        : !buyerWa
          ? 'Konfirmasi kepuasan & kirim invoice lunas ke pembeli (WA) pada langkah 2 terlebih dahulu.'
          : null;

      const delPayLog = findLatestLog(
        (l) => l.actionCode.includes('PAYMENT') || l.actionCode.includes('SETTLE')
      );
      const delPayResult: WizardStepProcessResult = {
        headline: settled
          ? 'Hasil Settlement & Rekonsiliasi Dana Pesanan'
          : 'Rincian Tagihan & Settlement Dana Pembeli',
        executedBy: delPayLog?.actor,
        executedAt: delPayLog?.timestamp,
        evidenceRef: order.paymentReference,
        rows: [
          { label: 'Metode & Status Dana', value: `${methodLabel} · ${formatPaymentStatusLabel(order.paymentStatus)}`, tone: settled ? 'good' : 'warn' },
          { label: 'Total Nilai Tagihan', value: formatIDR(order.totalOrderValue), mono: true },
          {
            label: 'DP / Pembayaran Diterima',
            value: settled
              ? formatIDR(order.totalOrderValue)
              : formatIDR(order.downPaymentAmount || 0),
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
        note: delPayLog?.detail || 'Pastikan dana COD dari ekspedisi atau escrow kanal sudah cair penuh.',
      };

      const delWaLog = findLatestLog(
        (l) =>
          l.targetParty === 'CUSTOMER' &&
          (l.actionCode === 'WA_KIRIM_STATUS_PESANAN' || l.actionCode === 'WA_KIRIM_INVOICE'),
        delWaCutoff
      );
      const delWaResult: WizardStepProcessResult = {
        headline: buyerWa
          ? 'Konfirmasi Kepuasan & Invoice Final Terkirim'
          : 'Konfirmasi Penerimaan Paket Pembeli',
        executedBy: delWaLog?.actor,
        executedAt: delWaLog?.timestamp,
        rows: [
          {
            label: 'Pembeli',
            value: `${order.customerName} (${customer?.whatsapp || customer?.phone || '-'})`,
          },
          {
            label: 'Status Konfirmasi WA',
            value: buyerWa ? 'Terkirim ke Pembeli' : 'Belum Dikonfirmasi',
            tone: buyerWa ? 'good' : 'warn',
          },
        ],
        note: delWaLog?.detail || 'Pastikan barang diterima dalam kondisi baik tanpa komplain.',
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
            ? 'Konfirmasi terima paket / nota lunas sudah dikirim ke pembeli.'
            : 'Wajib konfirmasi penerimaan barang dengan pembeli sebelum pesanan ditutup selesai.',
          status: buyerWa ? 'done' : 'pending',
          statusLabel: buyerWa ? 'Terkirim' : 'Wajib Dikonfirmasi',
          controlType: 'WA_BUYER_STATUS',
          requiredForNextStage: true,
          processResult: delWaResult,
        },
        {
          id: 'step-del-advance',
          stepNumber: 3,
          title: 'Tutup Pesanan ke Selesai & Akui Pendapatan',
          description: allDelDone
            ? 'Pelunasan & konfirmasi pembeli selesai. Tandai Selesai untuk mencatat pendapatan ke buku keuangan.'
            : 'Selesaikan pelunasan (langkah 1) dan konfirmasi pembeli (langkah 2) secara berurutan.',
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
          'Pastikan dana COD/Escrow sudah lunas dan konfirmasi kondisi paket ke pembeli secara berurutan sebelum menutup pesanan ke Selesai.',
        gates: [
          {
            id: 'gate-del-pay',
            label: 'Status dana lunas / settlement aman',
            satisfied: settled,
            detail: `Status bayar saat ini: ${formatPaymentStatusLabel(order.paymentStatus)}`,
          },
          {
            id: 'gate-del-wa',
            label: 'Konfirmasi kepuasan & invoice final',
            satisfied: buyerWa,
            detail: 'Kirim pesan konfirmasi terima paket & jaminan garansi via WhatsApp',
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
      const paid =
        order.paymentStatus === 'PAID' && !order.wizardStepResets?.['step-cmp-finance'];
      const retentionSent = hasWaBuyerNotified('KIRIM_STATUS_STOK', cmpRetCutoff);

      const realizedPoItem = linkedPo?.items.find((i) => i.orderId === order.id);
      const realizedCogs = realizedPoItem ? realizedPoItem.actualCost : totalCogs;
      const realizedNetProfit =
        netRevenue - realizedCogs - order.marketplaceFee - order.adCostAttributed;
      const realizedMarginPct = netRevenue > 0 ? (realizedNetProfit / netRevenue) * 100 : 0;

      const cmpFinanceLog = findLatestLog(
        (l) => l.actionCode.includes('PAYMENT') || l.actionCode.includes('COMPLETED')
      );
      const cmpFinanceResult: WizardStepProcessResult = {
        headline: paid
          ? 'Rekonsiliasi Laba Bersih & Pembukuan Final (Tercatat)'
          : 'Rekonsiliasi Keuangan Transaksi Selesai',
        executedBy: cmpFinanceLog?.actor,
        executedAt: cmpFinanceLog?.timestamp,
        evidenceRef: order.paymentReference || linkedPo?.poNumber,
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
            label: 'Status Kas Pembayaran',
            value: formatPaymentStatusLabel(order.paymentStatus),
            tone: paid ? 'good' : 'warn',
          },
        ],
        formulaSummary: `${formatIDR(netRevenue)} (Net) - ${formatIDR(realizedCogs)} (HPP) - ${formatIDR(order.marketplaceFee)} (Komisi) - ${formatIDR(order.adCostAttributed)} (Iklan) = ${realizedNetProfit >= 0 ? '+' : ''}${formatIDR(realizedNetProfit)} (${realizedMarginPct.toFixed(1)}%)`,
        note: `PO Referensi: ${linkedPo?.poNumber || '-'} · Status Pembukuan: ${paid ? 'Lunas & Diakui' : 'Menunggu Settlement'}`,
      };

      const cmpRetLog = findLatestLog(
        (l) => l.targetParty === 'CUSTOMER' && l.actionCode === 'WA_KIRIM_STATUS_STOK',
        cmpRetCutoff
      );
      const cmpRetResult: WizardStepProcessResult = {
        headline: retentionSent
          ? 'Hasil Follow-Up Retensi & Repeat Order'
          : 'Rencana Retensi Pelanggan',
        executedBy: cmpRetLog?.actor,
        executedAt: cmpRetLog?.timestamp,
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
            label: 'Status Pesan Retensi WA',
            value: retentionSent ? 'Terkirim ke Pembeli' : 'Belum Dikirim',
            tone: retentionSent ? 'good' : 'warn',
          },
        ],
        note:
          cmpRetLog?.detail ||
          'Kirim informasi stok & promo repeat order untuk meningkatkan retensi pelanggan.',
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
            ? 'Pesan pembaruan stok / penawaran repeat order sudah dikirim ke pelanggan.'
            : 'Kirim info ketersediaan stok atau produk pelengkap via WhatsApp untuk mendorong pembelian ulang.',
          status: retentionSent ? 'done' : 'pending',
          statusLabel: retentionSent ? 'Terkirim' : 'Wajib Follow-Up',
          controlType: 'WA_RETENTION',
          requiredForNextStage: true,
          processResult: cmpRetResult,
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
      const hasCoord = hasLogAfterCutoff(
        logs,
        excCutoff,
        (l) =>
          l.stage === stage &&
          (l.actionCode.startsWith('WA_') ||
            l.actionCode.startsWith('FORWARD_') ||
            l.actionCode === 'STEP_RERUN_EXCEPTION_COORDINATION')
      );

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
          : `Ringkasan Kasus ${stageLabel}`,
        executedBy: excCoordLog?.actor,
        executedAt: excCoordLog?.timestamp,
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
            label: 'Status Koordinasi WA',
            value: hasCoord ? 'Tercatat Selesai' : 'Perlu Koordinasi',
            tone: hasCoord ? 'good' : 'warn',
          },
        ],
        note:
          excCoordLog?.detail ||
          'Hubungi pembeli atau supplier melalui WhatsApp untuk menyelesaikan refund, retur, atau kirim ulang.',
      };

      const workflowSteps: StageWorkflowStep[] = [
        {
          id: 'step-exc-coord',
          stepNumber: 1,
          title: 'Koordinasi Penyelesaian Kendala via WhatsApp',
          description: hasCoord
            ? 'Riwayat koordinasi kendala dengan pembeli/supplier telah tercatat pada tahap ini.'
            : 'Wajib hubungi pembeli (penjadwalan ulang / refund) atau supplier (retur / klaim) langsung melalui WhatsApp sebelum tindak lanjut.',
          status: hasCoord ? 'done' : 'pending',
          statusLabel: hasCoord ? 'Terkoordinasi' : 'Perlu Koordinasi',
          controlType: 'EXCEPTION_COORDINATION',
          requiredForNextStage: true,
          processResult: excResult,
        },
        {
          id: 'step-exc-next',
          stepNumber: 2,
          title: 'Tindak Lanjut Status Akhir Pesanan',
          description:
            allowedNextStatuses.length > 0
              ? hasCoord
                ? 'Pilih tindakan lanjutan yang sesuai setelah koordinasi selesai.'
                : 'Selesaikan koordinasi pada langkah 1 terlebih dahulu sebelum memilih tindak lanjut.'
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
            : 'Selesaikan koordinasi via WhatsApp pada langkah 1 terlebih dahulu.',
        },
      ];

      return {
        stage,
        stageLabel,
        ownerRole,
        slaTarget: 'Penanganan kendala < 12 jam',
        controlObjective:
          'Koordinasikan penyelesaian kendala dengan pembeli dan supplier melalui WhatsApp secara berurutan sebelum menentukan status akhir.',
        gates: [
          {
            id: 'gate-exc-log',
            label: 'Koordinasi kendala tercatat',
            satisfied: hasCoord,
            detail: 'Hubungi pembeli atau supplier untuk penyelesaian kasus',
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
            ? 'Selesaikan koordinasi kendala via WhatsApp pada langkah 1 terlebih dahulu.'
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
      return 'Pesanan masuk ke tahap Verifikasi oleh Admin untuk validasi pembayaran/COD, audit duplikat, alamat, stok supplier, dan margin.';
    case 'VERIFIED':
      return 'Pesanan dinyatakan terverifikasi 5/5 & sah untuk segera diterbitkan Purchase Order (PO) ke supplier.';
    case 'WAITING FOR SUPPLIER':
      return 'Pesanan dipindahkan ke antrean Menunggu Supplier agar PO dapat dikirim dan dikonfirmasi jadwal pengemasannya.';
    case 'SUPPLIER PROCESSING':
      return 'Supplier telah mengonfirmasi pesanan; status dipantau di tahap Diproses Supplier hingga siap dikirim.';
    case 'READY TO SHIP':
      return 'Pengemasan selesai; pesanan siap masuk tahap pengisian/konfirmasi nomor resi ekspedisi sebelum diserahkan ke kurir.';
    case 'SHIPPED':
      return 'Paket diserahkan ke ekspedisi dengan nomor resi aktif dan status Dikirim dapat dipantau hingga tiba di pembeli.';
    case 'DELIVERED':
      return 'Paket telah tiba di alamat pembeli; lanjutkan konfirmasi kepuasan dan pelunasan/settlement COD atau escrow.';
    case 'COMPLETED':
      return 'Pesanan ditutup Selesai dan pendapatan bersih beserta HPP resmi diakui di buku keuangan bisnis.';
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


