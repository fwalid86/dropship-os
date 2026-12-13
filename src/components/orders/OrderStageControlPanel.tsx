import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Clock,
  Lock,
  MessageCircle,
  RefreshCw,
  Save,
  Truck,
} from 'lucide-react';
import { useAppStore } from '../../stores/useAppStore';
import { requestConfirm } from '../../stores/useConfirmStore';
import {
  Customer,
  Order,
  OrderRajaOngkirCheck,
  OrderStatus,
  Product,
  PurchaseOrder,
  RajaOngkirServiceRate,
  Supplier,
  WaIntentCategory,
} from '../../types/domain';
import {
  getPhaseForOrderStatus,
  ORDER_WORKFLOW_SEQUENCE,
  OrderProgressPhaseDefinition,
} from '../../utils/businessLogic';
import {
  buildWizardStageSummary,
  canAdvanceWizardStep,
  canRerunWizardStep,
  canResetWizardStep,
  getMaxUnlockedWizardStepIndex,
  getOrderStageLifecycleControls,
  getPhaseOperationalControlSpec,
  getVerificationKeyForStepControl,
  isWizardStepLocked,
  PhaseWorkflowStep,
  WizardStepProcessResult,
  WizardStepWaExchangeState,
} from '../../utils/orderOperationalControl';
import { getDeterministicUniqueCode } from '../../utils/paymentValidationAutomation';
import {
  calculateOrderWeightGrams,
  computeSandboxRajaOngkirRates,
  evaluateShippingFeeMarginGap,
  findRajaOngkirCity,
  inferCourierCodeFromProvider,
} from '../../utils/rajaongkir';
import { formatDateID, formatIDR, ORDER_STATUS_META } from '../../utils/formatters';
import {
  buildMarginRemediationPlan,
  evaluateOrderMarginSafety,
  SAFE_NET_MARGIN_PERCENT,
} from '../../utils/verificationChecklist';
import {
  getStockExpiryRemainingMinutes,
  isSupplierStockConfirmationExpired,
} from '../../utils/settlementLifecycle';
import { apiFetch } from '../../utils/apiAuthFetch';
import { Button } from '../ui/Primitives';
import { WhatsAppQuickLaunchContext } from '../communication/WhatsAppQuickModal';
import { StageLifecycleActionBar } from './StageLifecycleActionBar';

interface OrderStageControlPanelProps {
  order: Order;
  inspectedStage: OrderStatus;
  inspectedPhase?: OrderProgressPhaseDefinition | null;
  allBusinessOrders: Order[];
  customer?: Customer;
  suppliers: Supplier[];
  products: Product[];
  purchaseOrders: PurchaseOrder[];
  onAdvanceStatus: (
    orderId: string,
    nextStatus: OrderStatus,
    note?: string,
    trackingNumber?: string
  ) => boolean;
  onGeneratePo?: (supplierId: string, orderIds: string[]) => void;
  onLaunchWa: (ctx: WhatsAppQuickLaunchContext) => void;
}

export function OrderStageControlPanel({
  order,
  inspectedStage,
  inspectedPhase,
  allBusinessOrders,
  customer,
  suppliers,
  products,
  purchaseOrders,
  onAdvanceStatus,
  onGeneratePo,
  onLaunchWa,
}: OrderStageControlPanelProps) {
  const executeVerificationProcess = useAppStore((s) => s.executeVerificationProcess);
  const updateOrderLogistics = useAppStore((s) => s.updateOrderLogistics);
  const updateOrderPaymentValidation = useAppStore((s) => s.updateOrderPaymentValidation);
  const settleOrderPayment = useAppStore((s) => s.settleOrderPayment);
  const updatePurchaseOrderStatus = useAppStore((s) => s.updatePurchaseOrderStatus);
  const confirmCustomerPaymentClaim = useAppStore((s) => s.confirmCustomerPaymentClaim);
  const confirmOrderInvoiceSent = useAppStore((s) => s.confirmOrderInvoiceSent);
  const markPurchaseOrderPaid = useAppStore((s) => s.markPurchaseOrderPaid);
  const switchOrderSupplier = useAppStore((s) => s.switchOrderSupplier);
  const updateOrderMarginEconomics = useAppStore((s) => s.updateOrderMarginEconomics);
  const updateOrderRajaOngkirCheck = useAppStore((s) => s.updateOrderRajaOngkirCheck);
  const rerunWizardStep = useAppStore((s) => s.rerunWizardStep);
  const resetWizardStep = useAppStore((s) => s.resetWizardStep);
  const cancelOrderStage = useAppStore((s) => s.cancelOrderStage);
  const conversations = useAppStore((s) => s.conversations);

  const [addressDraft, setAddressDraft] = useState(order.shippingAddress || '');
  const [courierDraft, setCourierDraft] = useState(order.shippingProvider || 'JNE Reguler');
  const [trackingDraft, setTrackingDraft] = useState(order.trackingNumber || '');
  const [editingLogistics, setEditingLogistics] = useState(false);

  const [paymentRefDraft, setPaymentRefDraft] = useState(order.paymentReference || '');
  const [codLandmarkDraft, setCodLandmarkDraft] = useState('');
  const [dpDraft, setDpDraft] = useState<number>(order.downPaymentAmount || 50_000);
  const [altSupplierId, setAltSupplierId] = useState<string>('');
  const [marginSupplierChoiceId, setMarginSupplierChoiceId] = useState<string>('');
  const [marginDiscountDraft, setMarginDiscountDraft] = useState<number>(order.discount);
  const [marginAdCostDraft, setMarginAdCostDraft] = useState<number>(order.adCostAttributed);
  const [marginFeeDraft, setMarginFeeDraft] = useState<number>(order.marketplaceFee);
  const [marginShippingDraft, setMarginShippingDraft] = useState<number>(order.shippingFeeCharged);
  const [marginItemCostDrafts, setMarginItemCostDrafts] = useState<Record<string, number>>({});
  const [marginItemSellDrafts, setMarginItemSellDrafts] = useState<Record<string, number>>({});
  const [showThinRemediation, setShowThinRemediation] = useState(false);

  const [checkingOngkir, setCheckingOngkir] = useState(false);
  const [ongkirRates, setOngkirRates] = useState<RajaOngkirServiceRate[]>([]);
  const [ongkirMode, setOngkirMode] = useState<'LIVE' | 'SANDBOX'>('SANDBOX');

  const activeOrderStage: OrderStatus =
    order.fulfillmentStatus === 'NEW' ? 'VERIFICATION' : order.fulfillmentStatus;
  const normalizedInspectedStage: OrderStatus =
    inspectedStage === 'NEW' ? 'VERIFICATION' : inspectedStage;

  const effectivePhase = useMemo(() => {
    if (inspectedPhase !== undefined) return inspectedPhase;
    if (ORDER_WORKFLOW_SEQUENCE.includes(normalizedInspectedStage)) {
      return getPhaseForOrderStatus(normalizedInspectedStage, order.statusHistory);
    }
    return null;
  }, [inspectedPhase, normalizedInspectedStage, order.statusHistory]);

  const spec = useMemo(
    () =>
      getPhaseOperationalControlSpec({
        order,
        phase: effectivePhase,
        exceptionStage: effectivePhase ? undefined : normalizedInspectedStage,
        allBusinessOrders,
        customer,
        suppliers,
        products,
        purchaseOrders,
        conversations,
      }),
    [
      order,
      effectivePhase,
      normalizedInspectedStage,
      allBusinessOrders,
      customer,
      suppliers,
      products,
      purchaseOrders,
      conversations,
    ]
  );

  const lifecycle = useMemo(
    () => getOrderStageLifecycleControls({ order, inspectedStage: spec.activeStage }),
    [order, spec.activeStage]
  );

  const maxUnlockedStepIdx = useMemo(
    () => getMaxUnlockedWizardStepIndex(spec.workflowSteps),
    [spec.workflowSteps]
  );

  // Pick the first incomplete step (pending or blocked) as default active wizard step
  const defaultStepIdx = useMemo(() => {
    const idx = spec.workflowSteps.findIndex(
      (s) => s.status === 'pending' || s.status === 'blocked'
    );
    return idx >= 0 ? Math.min(idx, maxUnlockedStepIdx) : 0;
  }, [spec.workflowSteps, maxUnlockedStepIdx]);

  const [activeStepIdx, setActiveStepIdx] = useState<number>(defaultStepIdx);

  useEffect(() => {
    setActiveStepIdx(defaultStepIdx);
  }, [order.id, effectivePhase?.id, normalizedInspectedStage, defaultStepIdx]);

  const safeStepIdx = Math.min(
    activeStepIdx,
    maxUnlockedStepIdx,
    Math.max(0, spec.workflowSteps.length - 1)
  );
  const activeStep = spec.workflowSteps[safeStepIdx];

  const primarySupplierId = order.items[0]?.supplierId;
  const supplier = suppliers.find((s) => s.id === primarySupplierId);
  const backupSuppliers = useMemo(
    () =>
      suppliers.filter(
        (s) => s.businessId === order.businessId && s.status === 'ACTIVE' && s.id !== primarySupplierId
      ),
    [suppliers, order.businessId, primarySupplierId]
  );

  useEffect(() => {
    setAddressDraft(order.shippingAddress || '');
    setCourierDraft(order.shippingProvider || 'JNE Reguler');
    setTrackingDraft(order.trackingNumber || '');
    setPaymentRefDraft(order.paymentReference || '');
    setCodLandmarkDraft('');
    setDpDraft(order.downPaymentAmount || spec.paymentEvaluation.recommendedDpAmount || 50_000);
    setEditingLogistics(false);
    setOngkirRates([]);
    setAltSupplierId(backupSuppliers[0]?.id || '');
    setMarginDiscountDraft(order.discount);
    setMarginAdCostDraft(order.adCostAttributed);
    setMarginFeeDraft(order.marketplaceFee);
    setMarginShippingDraft(order.shippingFeeCharged);
    const costs: Record<string, number> = {};
    const sells: Record<string, number> = {};
    for (const item of order.items) {
      costs[item.id] = item.purchaseCost;
      sells[item.id] = item.sellingPrice;
    }
    setMarginItemCostDrafts(costs);
    setMarginItemSellDrafts(sells);
    setShowThinRemediation(false);
  }, [
    order.id,
    order.shippingAddress,
    order.shippingProvider,
    order.trackingNumber,
    order.paymentReference,
    order.downPaymentAmount,
    order.discount,
    order.adCostAttributed,
    order.marketplaceFee,
    order.shippingFeeCharged,
    order.items,
    spec.paymentEvaluation.recommendedDpAmount,
    backupSuppliers,
  ]);

  const linkedPo = purchaseOrders.find((po) =>
    po.items.some((item) => item.orderId === order.id)
  );

  const stageSummary = useMemo(
    () =>
      buildWizardStageSummary({
        order,
        spec: spec.activeSubStageSpec,
        supplier,
        linkedPo,
      }),
    [order, spec.activeSubStageSpec, supplier, linkedPo]
  );

  const isViewingActivePhase = effectivePhase
    ? effectivePhase.stages.includes(activeOrderStage)
    : normalizedInspectedStage === activeOrderStage;
  const isStepInteractive = (step: PhaseWorkflowStep) =>
    isViewingActivePhase && step.ownerStage === activeOrderStage;
  const recentLogs = (order.operationalLogs || []).slice(0, 4);
  const uniqueCode = getDeterministicUniqueCode(order.orderNumber);
  const auditByKey = useMemo(
    () => new Map(spec.audits.map((a) => [a.key, a])),
    [spec.audits]
  );

  const completedStepsCount = spec.workflowSteps.filter((s) => s.status === 'done').length;
  const totalSteps = spec.workflowSteps.length;
  const stepProgressPct =
    totalSteps > 0 ? Math.round((completedStepsCount / totalSteps) * 100) : 100;
  const canGoNextStep =
    Boolean(activeStep) && safeStepIdx < totalSteps - 1 && canAdvanceWizardStep(activeStep);

  const originCity = useMemo(
    () => findRajaOngkirCity(supplier?.city || 'Bandung'),
    [supplier?.city]
  );
  const destinationCity = useMemo(
    () => findRajaOngkirCity(customer?.city || order.shippingAddress || 'Jakarta Selatan'),
    [customer?.city, order.shippingAddress]
  );
  const orderWeightGrams = useMemo(
    () => calculateOrderWeightGrams(order.items, products),
    [order.items, products]
  );

  const handleCheckRajaOngkir = async () => {
    setCheckingOngkir(true);
    const courierCode = inferCourierCodeFromProvider(order.shippingProvider);
    try {
      const resp = await apiFetch('/api/logistics/rajaongkir/cost', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          originCityId: originCity.cityId,
          destinationCityId: destinationCity.cityId,
          weightGrams: orderWeightGrams,
          courierCode,
        }),
      });
      if (resp.ok) {
        const json = (await resp.json()) as {
          mode?: 'LIVE' | 'SANDBOX';
          results?: RajaOngkirServiceRate[];
        };
        if (json.results && json.results.length > 0) {
          setOngkirRates(json.results);
          setOngkirMode(json.mode || 'SANDBOX');
          return;
        }
      }
    } catch {
      // fallback to deterministic rates
    } finally {
      setCheckingOngkir(false);
    }
    const fallback = computeSandboxRajaOngkirRates({
      originCityId: originCity.cityId,
      destinationCityId: destinationCity.cityId,
      weightGrams: orderWeightGrams,
      courierCode,
    });
    setOngkirRates(fallback);
    setOngkirMode('SANDBOX');
  };

  const applyRajaOngkirRate = (rate: RajaOngkirServiceRate, applyFeeToOrder: boolean) => {
    requestConfirm({
      title: 'Terapkan Tarif Ongkir ke Pesanan',
      message: `Terapkan tarif ${rate.courierName} ${rate.service} sebesar ${formatIDR(rate.cost)} (ETD ${rate.etd}) pada pesanan ${order.orderNumber}?`,
      confirmLabel: 'Ya, Terapkan Tarif',
      onConfirm: () => {
        const check: OrderRajaOngkirCheck = {
          originCityId: originCity.cityId,
          originCityName: originCity.cityName,
          destinationCityId: destinationCity.cityId,
          destinationCityName: destinationCity.cityName,
          weightGrams: orderWeightGrams,
          courierCode: rate.courierCode,
          serviceName: rate.service,
          estimatedCost: rate.cost,
          etd: rate.etd,
          mode: ongkirMode,
          checkedAt: new Date().toISOString(),
        };
        updateOrderRajaOngkirCheck(order.id, check, applyFeeToOrder);
      },
    });
  };

  const handleQuickWaTrigger = (
    party: 'CUSTOMER' | 'SUPPLIER',
    intent: WaIntentCategory
  ) => {
    if (party === 'SUPPLIER') {
      if (!supplier) return;
      onLaunchWa({
        partyType: 'SUPPLIER',
        partyId: supplier.id,
        partyName: supplier.name,
        phone: supplier.whatsapp || supplier.phone,
        intent,
        orderId: order.id,
        poId: linkedPo?.id,
      });
    } else {
      onLaunchWa({
        partyType: 'CUSTOMER',
        partyId: customer?.id || order.customerId,
        partyName: customer?.name || order.customerName,
        phone: customer?.whatsapp || customer?.phone || '',
        intent,
        orderId: order.id,
        markWaVerification: intent === 'KONFIRMASI_COD' ? 'COD_CONFIRM' : undefined,
      });
    }
  };

  const renderStepProcessResultCard = (result: WizardStepProcessResult) => (
    <div
      data-testid="step-process-result-detail"
      className="p-3 rounded-lg bg-slate-50/90 dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 space-y-2.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-slate-200/70 dark:border-slate-800">
        <div className="text-[11px] font-semibold text-slate-900 dark:text-slate-100">
          Detail Hasil Proses · {result.headline}
        </div>
        <div className="flex flex-wrap items-center gap-2 text-[10px] font-mono text-slate-500 dark:text-slate-400">
          {result.evidenceRef && (
            <span className="px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
              Ref: {result.evidenceRef}
            </span>
          )}
          {result.executedAt && (
            <span>
              {result.executedBy ? `${result.executedBy} · ` : ''}
              {formatDateID(result.executedAt, true)}
            </span>
          )}
        </div>
      </div>

      {result.rows.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
          {result.rows.map((row) => (
            <div
              key={row.label}
              className="px-2.5 py-1.5 rounded-md bg-white dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800 flex items-center justify-between gap-2"
            >
              <span className="text-[11px] text-slate-500 dark:text-slate-400">{row.label}</span>
              <span
                className={`text-[11px] font-semibold text-right ${
                  row.mono ? 'font-mono tabular-nums' : ''
                } ${
                  row.tone === 'good'
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : row.tone === 'warn'
                      ? 'text-amber-600 dark:text-amber-400'
                      : row.tone === 'danger'
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-slate-900 dark:text-slate-100'
                }`}
              >
                {row.value}
              </span>
            </div>
          ))}
        </div>
      )}

      {result.formulaSummary && (
        <div
          data-testid="step-process-formula"
          className="px-2.5 py-1.5 rounded-md bg-blue-500/5 border border-blue-500/20 text-[11px] font-mono text-blue-700 dark:text-blue-300 leading-relaxed"
        >
          <span className="font-sans font-semibold mr-1.5">Rumus Perhitungan:</span>
          {result.formulaSummary}
        </div>
      )}

      {result.note && (
        <div className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
          <span className="font-semibold text-slate-700 dark:text-slate-200">Rincian: </span>
          {result.note}
        </div>
      )}
    </div>
  );

  const renderOpenChatButton = (
    exchange: WizardStepWaExchangeState,
    requiresReply = true
  ) => {
    const partyRoleLabel = exchange.partyType === 'SUPPLIER' ? 'Supplier' : 'Pembeli';
    const isWaiting = exchange.state === 'WAITING_REPLY';
    const isBlockingWait = isWaiting && requiresReply;

    return (
      <Button
        key={`${exchange.partyType}-${exchange.expectedIntent}`}
        size="sm"
        variant={isBlockingWait ? 'primary' : 'secondary'}
        data-testid={`open-step-chat-${exchange.partyType}`}
        disabled={exchange.partyType === 'SUPPLIER' && !supplier}
        onClick={() => handleQuickWaTrigger(exchange.partyType, exchange.expectedIntent)}
      >
        <MessageCircle
          className={`w-3.5 h-3.5 shrink-0 ${isBlockingWait ? '' : 'text-emerald-500'}`}
        />
        <span>
          {isBlockingWait
            ? `Buka Chat & Terima Balasan ${partyRoleLabel} (WA)`
            : `Buka Chat ${partyRoleLabel} (WA)`}
        </span>
      </Button>
    );
  };

  const renderStepWaChatPanel = (step: PhaseWorkflowStep) => {
    if (!step.waExchange && !step.secondaryWaExchange) return null;
    if (!isStepInteractive(step)) return null;
    const requiresReply = step.controlType !== 'WA_BUYER_INVOICE';
    return (
      <div data-testid="step-wa-chat-panel" className="flex flex-wrap items-center gap-2">
        {step.waExchange && renderOpenChatButton(step.waExchange, requiresReply)}
        {step.secondaryWaExchange && renderOpenChatButton(step.secondaryWaExchange, true)}
      </div>
    );
  };

  const renderStageSummaryCard = () => (
    <div
      data-testid="wizard-stage-summary"
      className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200/80 dark:border-slate-800">
        <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-white">
          <ClipboardList className="w-3.5 h-3.5 text-blue-500 shrink-0" />
          <span>Ringkasan Tahap {stageSummary.stageLabel}</span>
          {stageSummary.nextStageLabel && (
            <>
              <ArrowRight className="w-3 h-3 text-slate-400 shrink-0" />
              <span className="text-blue-600 dark:text-blue-400">
                {stageSummary.nextStageLabel}
              </span>
              {stageSummary.nextStageOwnerRole && (
                <span className="font-mono text-[11px] font-normal text-slate-500">
                  (PIC: {stageSummary.nextStageOwnerRole})
                </span>
              )}
            </>
          )}
        </div>
        <span
          className={`font-mono text-[11px] font-semibold ${
            stageSummary.readyToAdvance
              ? 'text-emerald-600 dark:text-emerald-400'
              : 'text-amber-600 dark:text-amber-400'
          }`}
        >
          {stageSummary.completedStepsCount}/{stageSummary.totalActionStepsCount} Langkah Selesai
        </span>
      </div>

      {/* Previous Completed Stage Process Results */}
      {stageSummary.previousStageResults.length > 0 && (
        <div
          data-testid="wizard-previous-stage-results"
          className="p-2.5 rounded-lg bg-white dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800 space-y-2"
        >
          <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
            Hasil Proses Tahap Sebelumnya ({stageSummary.previousStageResults.length} Tahap Selesai)
          </div>
          <div className="space-y-2">
            {stageSummary.previousStageResults.map((prev) => (
              <div
                key={prev.stage}
                className="p-2 rounded-md bg-slate-50 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 space-y-1"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {prev.stageLabel}
                    </span>
                    <span className="font-mono text-[10px] text-slate-500">
                      (PIC: {prev.ownerRole})
                    </span>
                  </div>
                  <span className="font-mono text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold">
                    {prev.highlight}
                  </span>
                </div>
                <div className="text-[11px] text-slate-600 dark:text-slate-300 leading-snug">
                  {prev.detail}
                </div>
                {prev.metrics.length > 0 && (
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[10px] font-mono text-slate-500 dark:text-slate-400 pt-0.5">
                    {prev.metrics.map((m) => (
                      <span key={m}>{m}</span>
                    ))}
                    {prev.completedAt && (
                      <span>Selesai: {formatDateID(prev.completedAt, true)}</span>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Completed & Pending Step Checklist Recap */}
      <div className="space-y-1.5">
        {stageSummary.stepSummaries.map((item) => (
          <div
            key={item.stepNumber}
            className="flex items-start justify-between gap-2 text-xs"
          >
            <div className="flex items-start gap-2 min-w-0">
              {item.status === 'done' ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
              )}
              <div className="min-w-0">
                <div className="font-medium text-slate-800 dark:text-slate-100">
                  {item.stepNumber}. {item.title}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                  {item.detail}
                </div>
              </div>
            </div>
            <span
              className={`font-mono text-[10px] shrink-0 ${
                item.status === 'done'
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-amber-600 dark:text-amber-400'
              }`}
            >
              {item.statusLabel}
            </span>
          </div>
        ))}
      </div>

      {/* Order Snapshot Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-slate-200/80 dark:border-slate-800">
        {stageSummary.operationalSnapshot.map((metric) => (
          <div
            key={metric.label}
            className="p-2 rounded-md bg-white dark:bg-slate-950 border border-slate-200/70 dark:border-slate-800"
          >
            <div className="text-[10px] text-slate-500 dark:text-slate-400">
              {metric.label}
            </div>
            <div
              className={`text-[11px] font-medium mt-0.5 leading-snug ${
                metric.tone === 'good'
                  ? 'text-emerald-700 dark:text-emerald-300'
                  : metric.tone === 'warn'
                    ? 'text-amber-700 dark:text-amber-300'
                    : 'text-slate-800 dark:text-slate-200'
              }`}
            >
              {metric.value}
            </div>
          </div>
        ))}
      </div>

      {/* Transition Impact Note */}
      <div className="text-[11px] text-slate-600 dark:text-slate-300 bg-blue-500/5 border border-blue-500/20 rounded-md px-2.5 py-2 leading-relaxed">
        <span className="font-semibold text-blue-700 dark:text-blue-300">
          Dampak progress berikutnya:{' '}
        </span>
        {stageSummary.transitionImpactNote}
      </div>
    </div>
  );

  const renderStepControls = (step: PhaseWorkflowStep) => {
    if (!isStepInteractive(step)) {
      return null;
    }

    const payEval = spec.paymentEvaluation;

    switch (step.controlType) {
      case 'CONFIRM_ORDER_DATA': {
        const needsInput = step.status !== 'done' || editingLogistics;
        if (!needsInput) {
          return (
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" variant="ghost" onClick={() => setEditingLogistics(true)}>
                <span>Ubah Alamat / Kurir</span>
              </Button>
            </div>
          );
        }
        return (
          <div className="space-y-2 pt-1">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                type="text"
                value={addressDraft}
                onChange={(e) => setAddressDraft(e.target.value)}
                placeholder="Alamat lengkap penerima (min. 12 karakter)..."
                aria-label="Alamat pengiriman"
                className="sm:col-span-2 px-2.5 py-1.5 text-xs rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
              />
              <input
                type="text"
                value={courierDraft}
                onChange={(e) => setCourierDraft(e.target.value)}
                placeholder="Nama kurir (mis. JNE Reguler)"
                aria-label="Ekspedisi pengiriman"
                className="px-2.5 py-1.5 text-xs rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant="secondary"
                disabled={addressDraft.trim().length < 12 || courierDraft.trim().length < 2}
                onClick={() => {
                  const nextAddr = addressDraft;
                  const nextCourier = courierDraft;
                  requestConfirm({
                    title: 'Simpan Alamat & Kurir',
                    message: `Simpan pembaruan alamat pengiriman dan kurir (${nextCourier}) untuk pesanan ${order.orderNumber}?`,
                    confirmLabel: 'Ya, Simpan Data',
                    onConfirm: () => {
                      updateOrderLogistics(order.id, {
                        shippingAddress: nextAddr,
                        shippingProvider: nextCourier,
                      });
                      setEditingLogistics(false);
                    },
                  });
                }}
              >
                <Save className="w-3.5 h-3.5" />
                <span>Simpan Alamat &amp; Kurir</span>
              </Button>
              {editingLogistics && (
                <Button size="sm" variant="ghost" onClick={() => setEditingLogistics(false)}>
                  <span>Batal</span>
                </Button>
              )}
            </div>
          </div>
        );
      }

      case 'WA_BUYER_INVOICE': {
        const isStepDone = step.status === 'done';
        const invoiceButtonLabel = isStepDone
          ? 'Kirim Ulang Invoice (WA)'
          : payEval.paymentPath === 'MANUAL_TRANSFER'
            ? 'Kirim Invoice + Kode Unik (WA)'
            : payEval.paymentPath === 'COD'
              ? 'Kirim Invoice COD (WA)'
              : 'Kirim Invoice via WA';

        return (
          <div className="space-y-2 pt-1">
            <div className="text-[11px] font-mono text-blue-600 dark:text-blue-400">
              {payEval.paymentPath === 'MANUAL_TRANSFER'
                ? `Nominal + Kode Unik Wajib: ${formatIDR(order.totalOrderValue + uniqueCode)} (kode ${uniqueCode})`
                : payEval.paymentPath === 'COD'
                  ? `Total Tagihan Tunai COD: ${formatIDR(order.totalOrderValue)}`
                  : `Total Tagihan Invoice (${order.paymentMethod || 'Prepaid'}): ${formatIDR(order.totalOrderValue)}`}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant={isStepDone ? 'ghost' : 'secondary'}
                onClick={() => handleQuickWaTrigger('CUSTOMER', 'KIRIM_INVOICE')}
              >
                <MessageCircle className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                <span>{invoiceButtonLabel}</span>
              </Button>
              {!isStepDone && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() =>
                    requestConfirm({
                      title: 'Tandai Invoice Terkirim',
                      message: `Tandai invoice pesanan ${order.orderNumber} (${formatIDR(order.totalOrderValue)}) sudah dikirim ke pembeli (melalui kanal marketplace atau chat manual) agar dapat lanjut ke langkah Validasi Pembayaran?`,
                      confirmLabel: 'Ya, Tandai Terkirim',
                      onConfirm: () =>
                        confirmOrderInvoiceSent(
                          order.id,
                          `Invoice tagihan ${order.orderNumber} (${order.channelType}) dikonfirmasi sudah dikirim ke pembeli.`
                        ),
                    })
                  }
                >
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                  <span>Tandai Invoice Terkirim (Kanal/Manual)</span>
                </Button>
              )}
            </div>
          </div>
        );
      }

      case 'WA_SUPPLIER_STOCK': {
        return (
          <div className="space-y-2">
            {order.stockCheckStatus === 'WAITING_SUPPLIER' && (
              <div className="p-2.5 rounded-lg bg-blue-500/10 border border-blue-500/30 text-[11px] text-blue-700 dark:text-blue-300">
                Sedang menunggu balasan stok dari {supplier?.name || 'supplier'} via WhatsApp. AI Agent akan otomatis mendeteksi balasan Ready / Kosong.
              </div>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant={step.status === 'done' ? 'ghost' : 'secondary'}
                disabled={!supplier}
                onClick={() => handleQuickWaTrigger('SUPPLIER', 'TANYA_STOK')}
              >
                <MessageCircle className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                <span>Tanya Stok ke Supplier (WA)</span>
              </Button>
            </div>
          </div>
        );
      }

      case 'VERIFY_PAYMENT_OR_COD': {
        const isStepDone = step.status === 'done';
        const payAudit = auditByKey.get('payment');
        const isClaimPendingAdmin =
          order.paymentClaimStatus === 'CLAIMED_PENDING_ADMIN' && order.paymentStatus !== 'PAID';

        if (isClaimPendingAdmin) {
          return (
            <div className="space-y-2.5 pt-1">
              <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 space-y-2 text-xs">
                <div className="font-semibold text-amber-800 dark:text-amber-300">
                  Klaim Pembayaran Pelanggan Terdeteksi Agen AI (Butuh Konfirmasi Manual Admin)
                </div>
                <div className="text-[11px] text-slate-700 dark:text-slate-300">
                  {order.paymentClaimNote || 'Pelanggan mengirim konfirmasi sudah transfer melalui chat.'}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {!isStepDone && (
                    <Button
                      size="sm"
                      onClick={() =>
                        requestConfirm({
                          title: 'Sahkan Lunas & Tandai Selesai',
                          message: `Konfirmasi mutasi transfer untuk pesanan ${order.orderNumber} (${formatIDR(order.totalOrderValue)}) sudah masuk rekening dan tandai langkah ini SELESAI?`,
                          confirmLabel: 'Ya, Sahkan & Selesai',
                          onConfirm: () =>
                            confirmCustomerPaymentClaim(
                              order.id,
                              true,
                              'Mutasi transfer pelanggan diverifikasi & disahkan manual oleh Admin melalui Wizard.'
                            ),
                        })
                      }
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Sahkan Lunas &amp; Tandai Selesai (Admin)</span>
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={() =>
                      requestConfirm({
                        title: 'Tolak Klaim Pembayaran',
                        message: `Tolak klaim pembayaran pelanggan untuk pesanan ${order.orderNumber} dan kembalikan status ke belum lunas?`,
                        confirmLabel: 'Ya, Tolak Klaim',
                        danger: true,
                        onConfirm: () =>
                          confirmCustomerPaymentClaim(
                            order.id,
                            false,
                            'Mutasi belum masuk rekening — minta bukti ulang dari pembeli.'
                          ),
                      })
                    }
                  >
                    <span>Tolak Klaim</span>
                  </Button>
                </div>
              </div>
            </div>
          );
        }

        if (payEval.paymentPath === 'COD') {
          const isWaitingBuyerWa = step.waExchange?.state === 'WAITING_REPLY';
          const isBuyerWaReplied = step.waExchange?.state === 'REPLIED';
          if (payEval.riskLevel === 'LOW') {
            return (
              <div className="flex flex-wrap items-center gap-2">
                {!isStepDone && (
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={isWaitingBuyerWa}
                    onClick={() =>
                      requestConfirm({
                        title: 'Setujui COD & Tandai Selesai',
                        message: `Setujui pengiriman COD untuk pesanan ${order.orderNumber} (Skor Risiko ${payEval.riskScore}/100) dan tandai langkah pembayaran SELESAI?`,
                        confirmLabel: 'Ya, Setujui & Selesai',
                        onConfirm: () =>
                          updateOrderPaymentValidation(order.id, {
                            codVerified: true,
                            markPaymentCheckDone: true,
                            note: `COD Risiko Rendah (${payEval.riskScore}/100) disetujui`,
                          }),
                      })
                    }
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                    <span>Setujui COD &amp; Tandai Selesai</span>
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => handleQuickWaTrigger('CUSTOMER', 'KONFIRMASI_COD')}
                >
                  <MessageCircle className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                  <span>Kirim Pengingat WA</span>
                </Button>
              </div>
            );
          }

          if (payEval.riskLevel === 'MEDIUM') {
            return (
              <div className="space-y-2 pt-1">
                <div className="flex flex-wrap items-center gap-2">
                  {!isStepDone && (
                    <input
                      type="text"
                      value={codLandmarkDraft}
                      onChange={(e) => setCodLandmarkDraft(e.target.value)}
                      placeholder="Patokan rumah / warna pagar (opsional)..."
                      aria-label="Catatan patokan alamat COD"
                      className="flex-1 min-w-[200px] px-2.5 py-1.5 text-xs rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                    />
                  )}
                  <Button
                    size="sm"
                    variant={isStepDone ? 'ghost' : 'secondary'}
                    onClick={() => handleQuickWaTrigger('CUSTOMER', 'KONFIRMASI_COD')}
                  >
                    <MessageCircle className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                    <span>Konfirmasi COD (WA)</span>
                  </Button>
                  {!isStepDone && (
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={!isBuyerWaReplied}
                      title={
                        !isBuyerWaReplied
                          ? 'Wajib kirim Konfirmasi COD (WA) dan tunggu balasan pembeli sebelum menandai selesai'
                          : undefined
                      }
                      onClick={() => {
                        const landmark = codLandmarkDraft;
                        requestConfirm({
                          title: 'Tandai WA OK & Selesaikan Langkah COD',
                          message: `Tandai konfirmasi WhatsApp pembeli OK dan selesaikan verifikasi COD pesanan ${order.orderNumber}?`,
                          confirmLabel: 'Ya, Tandai Selesai',
                          onConfirm: () =>
                            updateOrderPaymentValidation(order.id, {
                              codVerified: true,
                              markPaymentCheckDone: true,
                              shippingAddressNote: landmark,
                              note: landmark.trim()
                                ? `COD Sedang terkonfirmasi WA · Patokan: ${landmark.trim()}`
                                : 'COD Risiko Sedang terkonfirmasi WA SIAP TERIMA',
                            }),
                        });
                      }}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                      <span>Tandai WA OK &amp; Selesai</span>
                    </Button>
                  )}
                </div>
                {!isStepDone && !isBuyerWaReplied && (
                  <div className="text-[11px] text-amber-600 dark:text-amber-400">
                    Kirim WA Konfirmasi COD terlebih dahulu dan tunggu balasan konfirmasi &ldquo;SIAP TERIMA&rdquo; dari pembeli melalui chat WhatsApp sebelum menandai langkah ini selesai.
                  </div>
                )}
              </div>
            );
          }

          return (
            <div className="space-y-2 pt-1">
              <div className="flex flex-wrap items-center gap-2">
                {!isStepDone && (
                  <>
                    <label className="text-[11px] text-slate-500 dark:text-slate-400">
                      DP Keamanan:
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={5000}
                      value={dpDraft}
                      onChange={(e) => setDpDraft(Math.max(0, Number(e.target.value) || 0))}
                      aria-label="Nominal DP keamanan COD"
                      className="w-32 px-2.5 py-1.5 text-xs font-mono rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                    />
                  </>
                )}
                <Button
                  size="sm"
                  variant={isStepDone ? 'ghost' : 'secondary'}
                  onClick={() => handleQuickWaTrigger('CUSTOMER', 'KONFIRMASI_COD')}
                >
                  <MessageCircle className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                  <span>Minta DP via WA</span>
                </Button>
                {!isStepDone && (
                  <>
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={dpDraft <= 0}
                      onClick={() => {
                        const dpAmount = dpDraft;
                        requestConfirm({
                          title: 'Catat DP Keamanan & Tandai Selesai',
                          message: `Catat pembayaran DP keamanan COD sebesar ${formatIDR(dpAmount)} dan tandai langkah verifikasi pesanan ${order.orderNumber} SELESAI?`,
                          confirmLabel: 'Ya, Catat DP & Selesai',
                          onConfirm: () =>
                            updateOrderPaymentValidation(order.id, {
                              paymentStatus: 'PARTIAL',
                              downPaymentAmount: dpAmount,
                              codVerified: true,
                              markPaymentCheckDone: true,
                              note: `DP keamanan COD ${formatIDR(dpAmount)} tercatat`,
                            }),
                        });
                      }}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                      <span>Catat DP &amp; Tandai Selesai</span>
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        requestConfirm({
                          title: 'Alihkan Non-COD & Tandai Selesai',
                          message: `Ubah metode pembayaran pesanan ${order.orderNumber} dari COD menjadi QRIS/E-Wallet (Lunas) dan tandai langkah SELESAI?`,
                          confirmLabel: 'Ya, Alihkan & Selesai',
                          onConfirm: () =>
                            updateOrderPaymentValidation(order.id, {
                              paymentStatus: 'PAID',
                              paymentMethod: 'QRIS_EWALLET',
                              paymentReference: `SWITCH-QRIS-${order.orderNumber.slice(-4)}`,
                              markPaymentCheckDone: true,
                              note: 'Dialihkan dari COD Risiko Tinggi ke lunas QRIS',
                            }),
                        })
                      }
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                      <span>Alihkan Non-COD (Tandai Selesai)</span>
                    </Button>
                  </>
                )}
              </div>
            </div>
          );
        }

        if (payEval.paymentPath === 'MANUAL_TRANSFER') {
          if (order.paymentStatus === 'PAID' && payAudit?.autoPassed) {
            if (isStepDone) return null;
            return (
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    requestConfirm({
                      title: 'Sahkan Bukti & Tandai Selesai',
                      message: `Sahkan bukti transfer bank untuk pesanan ${order.orderNumber} dan tandai langkah pembayaran SELESAI?`,
                      confirmLabel: 'Ya, Tandai Selesai',
                      onConfirm: () => executeVerificationProcess(order.id, 'payment'),
                    })
                  }
                >
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                  <span>Sahkan Bukti &amp; Tandai Selesai</span>
                </Button>
              </div>
            );
          }

          return (
            <div className="space-y-2 pt-1">
              <div className="text-[11px] font-mono text-blue-600 dark:text-blue-400">
                Nominal + Kode Unik Wajib: {formatIDR(order.totalOrderValue + uniqueCode)} (kode{' '}
                {uniqueCode})
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {!isStepDone && (
                  <>
                    <input
                      type="text"
                      value={paymentRefDraft}
                      onChange={(e) => setPaymentRefDraft(e.target.value)}
                      placeholder={`ID Mutasi (mis. MUT-${order.orderNumber.slice(-4)})`}
                      aria-label="Kode mutasi transfer bank"
                      className="w-52 px-2.5 py-1.5 text-xs font-mono rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                    />
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        const ref = paymentRefDraft.trim() || `MUT-${order.orderNumber.slice(-4)}`;
                        requestConfirm({
                          title: 'Cocokkan Mutasi & Tandai Selesai',
                          message: `Konfirmasi mutasi rekening (${ref}) untuk pesanan ${order.orderNumber} sudah masuk dan tandai LUNAS + SELESAI?`,
                          confirmLabel: 'Ya, Lunas & Selesai',
                          onConfirm: () =>
                            updateOrderPaymentValidation(order.id, {
                              paymentStatus: 'PAID',
                              paymentMethod: 'TRANSFER_BANK',
                              paymentReference: ref,
                              markPaymentCheckDone: true,
                              note: `Mutasi bank cocok (${ref})`,
                            }),
                        });
                      }}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                      <span>Cocokkan Mutasi &amp; Tandai Selesai</span>
                    </Button>
                  </>
                )}
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => handleQuickWaTrigger('CUSTOMER', 'MINTA_BUKTI_BAYAR')}
                >
                  <MessageCircle className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                  <span>Minta Bukti Bayar (WA)</span>
                </Button>
              </div>
            </div>
          );
        }

        if (order.paymentStatus === 'PAID' && payAudit?.autoPassed) {
          if (isStepDone) return null;
          return (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant="secondary"
                onClick={() =>
                  requestConfirm({
                    title: 'Sahkan Gateway & Tandai Selesai',
                    message: `Sahkan verifikasi pembayaran gateway untuk pesanan ${order.orderNumber} dan tandai langkah pembayaran SELESAI?`,
                    confirmLabel: 'Ya, Tandai Selesai',
                    onConfirm: () => executeVerificationProcess(order.id, 'payment'),
                  })
                }
              >
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                <span>Sahkan Gateway &amp; Tandai Selesai</span>
              </Button>
            </div>
          );
        }

        return (
          <div className="flex flex-wrap items-center gap-2">
            {!isStepDone && (
              <Button
                size="sm"
                variant="secondary"
                onClick={() =>
                  requestConfirm({
                    title: 'Konfirmasi Lunas & Tandai Selesai',
                    message: `Konfirmasi dana pembayaran gateway/escrow untuk pesanan ${order.orderNumber} sudah diterima lunas dan tandai langkah SELESAI?`,
                    confirmLabel: 'Ya, Lunas & Selesai',
                    onConfirm: () =>
                      updateOrderPaymentValidation(order.id, {
                        paymentStatus: 'PAID',
                        paymentReference:
                          order.paymentReference || `GW-${order.orderNumber.slice(-4)}`,
                        markPaymentCheckDone: true,
                        note: 'Pembayaran gateway / escrow dikonfirmasi lunas',
                      }),
                  })
                }
              >
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                <span>Konfirmasi Lunas &amp; Tandai Selesai</span>
              </Button>
            )}
            <Button
              size="sm"
              variant="ghost"
              onClick={() => handleQuickWaTrigger('CUSTOMER', 'MINTA_BUKTI_BAYAR')}
            >
              <MessageCircle className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
              <span>Minta Bukti Bayar (WA)</span>
            </Button>
          </div>
        );
      }

      case 'AUDIT_DUPLICATE_CUSTOMER': {
        const isStepDone = step.status === 'done';
        const isWaitingReply = step.waExchange?.state === 'WAITING_REPLY';
        const dupAudit = auditByKey.get('duplicate_customer');
        return (
          <div className="flex flex-wrap items-center gap-2">
            {!isStepDone && (
              dupAudit?.autoPassed ? (
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={isWaitingReply}
                  onClick={() =>
                    requestConfirm({
                      title: 'Tandai Audit Pelanggan Selesai',
                      message: `Tandai audit duplikasi pelanggan untuk pesanan ${order.orderNumber} sebagai SELESAI dan lolos pemeriksaan?`,
                      confirmLabel: 'Ya, Tandai Selesai',
                      onConfirm: () => executeVerificationProcess(order.id, 'duplicate_customer'),
                    })
                  }
                >
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                  <span>Tandai Bebas Duplikat (Selesai)</span>
                </Button>
              ) : (
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={isWaitingReply}
                  onClick={() =>
                    requestConfirm({
                      title: 'Tandai Klarifikasi Selesai',
                      message: `Tandai klarifikasi duplikasi pelanggan pada pesanan ${order.orderNumber} sudah beres dan SELESAI?`,
                      confirmLabel: 'Ya, Tandai Selesai',
                      onConfirm: () =>
                        executeVerificationProcess(order.id, 'duplicate_customer', {
                          explicitEvidenceRef: `WA-CLR-${order.orderNumber.slice(-4)}`,
                          explicitSummary:
                            'Pembeli telah diklarifikasi dan dikonfirmasi bukan duplikat bermasalah.',
                        }),
                    })
                  }
                >
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                  <span>Tandai Klarifikasi Selesai</span>
                </Button>
              )
            )}
            <Button
              size="sm"
              variant={!isStepDone && !dupAudit?.autoPassed ? 'secondary' : 'ghost'}
              onClick={() => handleQuickWaTrigger('CUSTOMER', 'KONFIRMASI_COD')}
            >
              <MessageCircle className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
              <span>Klarifikasi Pembeli (WA)</span>
            </Button>
          </div>
        );
      }

      case 'AUDIT_ADDRESS_COURIER': {
        const addrAudit = auditByKey.get('address_courier');
        const currentRajaOngkir = order.rajaongkirCheck;
        const feeGap = currentRajaOngkir
          ? evaluateShippingFeeMarginGap(order.shippingFeeCharged, currentRajaOngkir.estimatedCost)
          : null;

        return (
          <div className="space-y-3 pt-1">
            {/* RajaOngkir Verification Box */}
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-semibold text-slate-900 dark:text-slate-100">
                    Cek Tarif Ongkir RajaOngkir ({originCity.cityName} &rarr; {destinationCity.cityName})
                  </div>
                  <div className="text-[11px] text-slate-500 font-mono">
                    Berat Total: {orderWeightGrams}g · Ongkir Order: {formatIDR(order.shippingFeeCharged)}
                    {currentRajaOngkir
                      ? ` · Estimasi RajaOngkir (${currentRajaOngkir.courierCode.toUpperCase()} ${currentRajaOngkir.serviceName}): ${formatIDR(currentRajaOngkir.estimatedCost)}`
                      : ''}
                  </div>
                  {feeGap && (
                    <div
                      className={`text-[11px] font-medium mt-0.5 ${
                        feeGap.isUndercharged
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                    >
                      {feeGap.statusLabel} dibanding tarif RajaOngkir
                    </div>
                  )}
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={checkingOngkir}
                  onClick={handleCheckRajaOngkir}
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${checkingOngkir ? 'animate-spin' : ''}`} />
                  <span>{checkingOngkir ? 'Mengecek...' : 'Cek Tarif RajaOngkir'}</span>
                </Button>
              </div>

              {ongkirRates.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                  {ongkirRates.slice(0, 3).map((r) => (
                    <div
                      key={`${r.courierCode}-${r.service}`}
                      className="p-2 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-1.5"
                    >
                      <div>
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          {r.courierName} {r.service}
                        </div>
                        <div className="font-mono text-blue-600 dark:text-blue-400 font-semibold tabular-nums">
                          {formatIDR(r.cost)} · ETD {r.etd}
                        </div>
                      </div>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => applyRajaOngkirRate(r, true)}
                      >
                        <span>Terapkan ke Order</span>
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {(step.status !== 'done' && !addrAudit?.autoPassed) || editingLogistics ? (
              <div className="space-y-2">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={addressDraft}
                    onChange={(e) => setAddressDraft(e.target.value)}
                    placeholder="Lengkapi alamat pengiriman (min. 12 karakter)..."
                    aria-label="Perbaiki alamat pengiriman"
                    className="sm:col-span-2 px-2.5 py-1.5 text-xs rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                  />
                  <input
                    type="text"
                    value={courierDraft}
                    onChange={(e) => setCourierDraft(e.target.value)}
                    placeholder="Ekspedisi"
                    aria-label="Perbaiki ekspedisi pengiriman"
                    className="px-2.5 py-1.5 text-xs rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={addressDraft.trim().length < 12 || courierDraft.trim().length < 2}
                    onClick={() => {
                      const nextAddress = addressDraft.trim();
                      const nextCourier = courierDraft.trim();
                      requestConfirm({
                        title: 'Simpan Perubahan Alamat & Kurir',
                        message: `Perbarui alamat pengiriman dan ekspedisi (${nextCourier}) pada pesanan ${order.orderNumber}?`,
                        confirmLabel: 'Ya, Simpan Perubahan',
                        onConfirm: () => {
                          updateOrderLogistics(order.id, {
                            shippingAddress: nextAddress,
                            shippingProvider: nextCourier,
                          });
                          setEditingLogistics(false);
                        },
                      });
                    }}
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>Simpan Alamat &amp; Kurir</span>
                  </Button>
                  {editingLogistics && (
                    <Button size="sm" variant="ghost" onClick={() => setEditingLogistics(false)}>
                      <span>Batal</span>
                    </Button>
                  )}
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                {step.status !== 'done' && addrAudit?.autoPassed && (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() =>
                      requestConfirm({
                        title: 'Tandai Alamat & Kurir Selesai',
                        message: `Konfirmasi kelengkapan alamat dan ekspedisi (${order.shippingProvider}) untuk pesanan ${order.orderNumber} sudah sesuai dan tandai SELESAI?`,
                        confirmLabel: 'Ya, Tandai Selesai',
                        onConfirm: () => executeVerificationProcess(order.id, 'address_courier'),
                      })
                    }
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                    <span>Tandai Alamat &amp; Kurir Selesai</span>
                  </Button>
                )}
                <Button size="sm" variant="ghost" onClick={() => setEditingLogistics(true)}>
                  <span>Ubah Alamat / Kurir</span>
                </Button>
              </div>
            )}
          </div>
        );
      }

      case 'AUDIT_SUPPLIER_STOCK': {
        const stockAudit = auditByKey.get('supplier_stock');
        const stockStatus = order.stockCheckStatus;

        return (
          <div className="space-y-2.5 pt-1">
            {stockStatus === 'WAITING_SUPPLIER' && (
              <div className="p-3 rounded-lg bg-blue-500/10 border border-blue-500/30 text-xs space-y-1">
                <div className="font-semibold text-blue-700 dark:text-blue-300">
                  Menunggu Respons Stok Supplier via WhatsApp
                </div>
                <div className="text-[11px] text-slate-600 dark:text-slate-300">
                  {order.stockCheckSummary ||
                    `Pesan Tanya Stok sudah dikirim ke ${supplier?.name || 'supplier'}. Saat supplier membalas, Agen AI Chat otomatis mendeteksi apakah stok Ready atau Kosong.`}
                </div>
              </div>
            )}

            {(stockStatus === 'STOCK_EMPTY' || stockStatus === 'STOCK_PARTIAL') && (
              <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs space-y-2.5">
                <div className="font-semibold text-rose-700 dark:text-rose-300">
                  {stockStatus === 'STOCK_EMPTY'
                    ? 'Stok Supplier Kosong / Habis — Pembuatan PO Ditahan'
                    : `Stok Supplier Kurang (${order.stockCheckAvailableQty ?? 0} unit tersedia)`}
                </div>
                <div className="text-[11px] text-slate-700 dark:text-slate-300">
                  {order.stockCheckSummary ||
                    'Pilih supplier cadangan untuk mengalihkan pemenuhan, kabari pembeli via WhatsApp, atau batalkan pesanan.'}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {backupSuppliers.length > 0 && (
                    <>
                      <select
                        value={altSupplierId}
                        onChange={(e) => setAltSupplierId(e.target.value)}
                        aria-label="Pilih supplier cadangan"
                        className="px-2.5 py-1.5 text-xs rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                      >
                        {backupSuppliers.map((sup) => (
                          <option key={sup.id} value={sup.id}>
                            {sup.name} ({sup.city})
                          </option>
                        ))}
                      </select>
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={!altSupplierId}
                        onClick={() => {
                          const targetSupId = altSupplierId;
                          const targetSupName =
                            backupSuppliers.find((s) => s.id === targetSupId)?.name || 'supplier cadangan';
                          requestConfirm({
                            title: 'Alihkan ke Supplier Cadangan',
                            message: `Alihkan pemenuhan pesanan ${order.orderNumber} ke ${targetSupName}?`,
                            confirmLabel: 'Ya, Alihkan Supplier',
                            onConfirm: () => switchOrderSupplier(order.id, targetSupId),
                          });
                        }}
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>Alihkan ke Supplier Cadangan</span>
                      </Button>
                    </>
                  )}
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => handleQuickWaTrigger('CUSTOMER', 'KIRIM_STATUS_STOK')}
                  >
                    <MessageCircle className="w-3.5 h-3.5 text-emerald-500" />
                    <span>Kabari Pembeli (WA)</span>
                  </Button>
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={() =>
                      requestConfirm({
                        title: 'Batalkan Pesanan',
                        message: `Yakin ingin membatalkan pesanan ${order.orderNumber} karena stok supplier tidak tersedia?`,
                        confirmLabel: 'Ya, Batalkan Pesanan',
                        danger: true,
                        onConfirm: () =>
                          onAdvanceStatus(
                            order.id,
                            'CANCELLED',
                            'Dibatalkan karena stok supplier tidak tersedia'
                          ),
                      })
                    }
                  >
                    <span>Batalkan Pesanan</span>
                  </Button>
                </div>
              </div>
            )}

            {(() => {
              const stockExpired = isSupplierStockConfirmationExpired(order);
              const stockRemainingMins = getStockExpiryRemainingMinutes(order);
              if (stockExpired) {
                return (
                  <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-[11px] text-rose-700 dark:text-rose-300">
                    Konfirmasi stok supplier sudah kedaluwarsa (&gt; 4 jam). Mohon tanya ulang ketersediaan stok supplier via WhatsApp sebelum PO dibuat.
                  </div>
                );
              }
              if (stockStatus === 'STOCK_READY' && step.status === 'done') {
                return (
                  <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-[11px] text-emerald-700 dark:text-emerald-300">
                    Konfirmasi READY diterima dari supplier ({order.stockCheckAvailableQty ?? 'stok cukup'} unit). Langkah verifikasi stok sudah terpenuhi
                    {stockRemainingMins !== null
                      ? ` (berlaku ${Math.floor(stockRemainingMins / 60)}j ${stockRemainingMins % 60}m lagi).`
                      : '.'}
                  </div>
                );
              }
              return null;
            })()}

            <div className="flex flex-wrap items-center gap-2">
              {step.status !== 'done' &&
                stockAudit?.autoPassed &&
                stockStatus !== 'WAITING_SUPPLIER' && (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() =>
                      requestConfirm({
                        title: 'Tandai Stok Katalog Selesai',
                        message: `Konfirmasi ketersediaan stok katalog untuk pesanan ${order.orderNumber} siap dipenuhi dan tandai langkah SELESAI?`,
                        confirmLabel: 'Ya, Tandai Selesai',
                        onConfirm: () => executeVerificationProcess(order.id, 'supplier_stock'),
                      })
                    }
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                    <span>Tandai Stok Katalog Selesai</span>
                  </Button>
                )}
              {step.status !== 'done' && stockStatus === 'WAITING_SUPPLIER' && (
                <Button
                  size="sm"
                  variant="secondary"
                  data-testid="confirm-supplier-stock-manual-btn"
                  disabled={step.waExchange?.state === 'WAITING_REPLY'}
                  title={
                    step.waExchange?.state === 'WAITING_REPLY'
                      ? 'Menunggu balasan konfirmasi supplier di chat WhatsApp terlebih dahulu'
                      : undefined
                  }
                  onClick={() =>
                    requestConfirm({
                      title: 'Konfirmasi Stok Ready (Tandai Selesai)',
                      message: `Tandai stok pesanan ${order.orderNumber} sudah dikonfirmasi READY oleh ${supplier?.name || 'supplier'} dan selesaikan langkah ini?`,
                      confirmLabel: 'Ya, Ready & Selesai',
                      onConfirm: () =>
                        executeVerificationProcess(order.id, 'supplier_stock', {
                          explicitMethod: 'WA_SUPPLIER_STOCK',
                          explicitEvidenceRef: `WA-SUP-${order.orderNumber.slice(-4)}`,
                          explicitSummary: `Stok dikonfirmasi READY dari ${supplier?.name || 'supplier'} oleh operator.`,
                        }),
                    })
                  }
                >
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                  <span>Konfirmasi Stok Ready (Tandai Selesai)</span>
                </Button>
              )}
              <Button
                size="sm"
                variant={
                  step.status === 'done'
                    ? 'ghost'
                    : stockAudit?.autoPassed
                      ? 'ghost'
                      : 'secondary'
                }
                disabled={!supplier}
                onClick={() => handleQuickWaTrigger('SUPPLIER', 'TANYA_STOK')}
              >
                <MessageCircle className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                <span>
                  {stockStatus === 'WAITING_SUPPLIER'
                    ? 'Follow-up Tanya Stok (WA)'
                    : 'Tanya Stok Supplier (WA)'}
                </span>
              </Button>
            </div>
          </div>
        );
      }

      case 'AUDIT_MARGIN': {
        const marginAudit = auditByKey.get('margin');
        const marginSafety = evaluateOrderMarginSafety(order);
        const remediation = buildMarginRemediationPlan({
          order,
          suppliers,
          products,
        });
        const safetyToneClass =
          marginSafety.safetyLevel === 'SAFE'
            ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
            : marginSafety.safetyLevel === 'THIN'
              ? 'bg-amber-500/10 border-amber-500/30 text-amber-700 dark:text-amber-300'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300';

        const selectedAltSupplierId =
          marginSupplierChoiceId || remediation.cheaperSupplierOptions[0]?.supplierId || '';
        const selectedAltSupplier = remediation.cheaperSupplierOptions.find(
          (opt) => opt.supplierId === selectedAltSupplierId
        );

        const simSubtotal = order.items.reduce(
          (sum, it) => sum + (marginItemSellDrafts[it.id] ?? it.sellingPrice) * it.quantity,
          0
        );
        const simCogs = order.items.reduce(
          (sum, it) => sum + (marginItemCostDrafts[it.id] ?? it.purchaseCost) * it.quantity,
          0
        );
        const simNetRevenue = Math.max(0, simSubtotal - Math.max(0, marginDiscountDraft));
        const simShippingUndercharge = order.rajaongkirCheck
          ? Math.max(0, order.rajaongkirCheck.estimatedCost - Math.max(0, marginShippingDraft))
          : 0;
        const simNetProfit =
          simNetRevenue -
          simCogs -
          Math.max(0, marginFeeDraft) -
          Math.max(0, marginAdCostDraft);
        const simEffectiveProfit = simNetProfit - simShippingUndercharge;
        const simMarginPct = simNetRevenue > 0 ? (simNetProfit / simNetRevenue) * 100 : 0;
        const simEffectivePct =
          simNetRevenue > 0 ? (simEffectiveProfit / simNetRevenue) * 100 : 0;
        const simLevel =
          simNetProfit <= 0 || simEffectiveProfit <= 0
            ? 'UNSAFE'
            : simEffectivePct < SAFE_NET_MARGIN_PERCENT
              ? 'THIN'
              : 'SAFE';

        const shouldShowRemediation =
          step.status !== 'done' &&
          (marginSafety.safetyLevel === 'UNSAFE' ||
            (marginSafety.safetyLevel === 'THIN' && showThinRemediation));

        return (
          <div className="space-y-2.5 pt-1">
            <div
              data-testid="margin-safety-banner"
              className={`px-3 py-2.5 rounded-lg border text-xs flex flex-wrap items-center justify-between gap-2 ${safetyToneClass}`}
            >
              <div className="flex items-center gap-2">
                {marginSafety.safetyLevel === 'SAFE' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                ) : (
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                )}
                <div>
                  <div className="font-semibold">
                    Status Margin: {marginSafety.statusLabel}
                  </div>
                  <div className="text-[11px] opacity-90">{marginSafety.detail}</div>
                </div>
              </div>
              <div className="font-mono font-semibold text-xs tabular-nums">
                {marginSafety.estNetProfit >= 0 ? '+' : ''}
                {formatIDR(marginSafety.estNetProfit)} ({marginSafety.marginPct.toFixed(1)}%)
              </div>
            </div>

            {shouldShowRemediation && (
              <div
                data-testid="margin-remediation-panel"
                className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900 border border-rose-500/30 space-y-3 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-slate-800">
                  <div>
                    <div className="font-semibold text-rose-700 dark:text-rose-300">
                      Prosedur Penanggulangan Margin {marginSafety.estNetProfit <= 0 ? '0 / Defisit' : 'Tidak Aman'}
                    </div>
                    <div className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                      {remediation.breakEvenGapRp > 0
                        ? `Target minimal +${formatIDR(remediation.breakEvenGapRp)} agar tidak rugi (> Rp 0) · +${formatIDR(remediation.safeMarginGapRp)} untuk margin aman (≥ ${SAFE_NET_MARGIN_PERCENT}%).`
                        : `Butuh tambahan +${formatIDR(remediation.safeMarginGapRp)} untuk mencapai standar margin aman ≥ ${SAFE_NET_MARGIN_PERCENT}%.`}
                    </div>
                  </div>
                </div>

                {/* Penyebab Terdeteksi */}
                <div className="space-y-1">
                  <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                    Penyebab Utama Terdeteksi:
                  </div>
                  <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                    {remediation.primaryCauses.map((cause, idx) => (
                      <li key={idx}>{cause}</li>
                    ))}
                  </ul>
                </div>

                {/* Langkah 1: Alihkan ke Supplier Lebih Murah / Negosiasi HPP */}
                <div className="p-2.5 rounded-md bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="font-semibold text-[11px] text-slate-900 dark:text-slate-100">
                    Langkah 1 · Alihkan Supplier Lebih Murah / Negosiasi HPP (WA)
                  </div>
                  {remediation.cheaperSupplierOptions.length > 0 ? (
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          value={selectedAltSupplierId}
                          onChange={(e) => setMarginSupplierChoiceId(e.target.value)}
                          aria-label="Pilih supplier dengan HPP lebih murah"
                          className="flex-1 min-w-[200px] px-2.5 py-1.5 text-xs rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                        >
                          {remediation.cheaperSupplierOptions.map((opt) => (
                            <option key={opt.supplierId} value={opt.supplierId}>
                              {opt.supplierName} ({opt.supplierCity}) — Hemat {formatIDR(opt.cogsSavings)} → Laba{' '}
                              {opt.projectedNetProfit >= 0 ? '+' : ''}
                              {formatIDR(opt.projectedNetProfit)} ({opt.projectedMarginPct.toFixed(1)}%)
                            </option>
                          ))}
                        </select>
                        {selectedAltSupplier && (
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() =>
                              requestConfirm({
                                title: 'Alihkan ke Supplier Lebih Murah',
                                message: `Alihkan pesanan ${order.orderNumber} ke ${selectedAltSupplier.supplierName} (hemat HPP ${formatIDR(selectedAltSupplier.cogsSavings)})? Stok supplier baru perlu diverifikasi ulang.`,
                                confirmLabel: 'Ya, Alihkan Supplier',
                                onConfirm: () =>
                                  switchOrderSupplier(order.id, selectedAltSupplier.supplierId),
                              })
                            }
                          >
                            <RefreshCw className="w-3.5 h-3.5" />
                            <span>Alihkan ke Supplier Ini</span>
                          </Button>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      Tidak ditemukan supplier cadangan yang lebih murah di katalog SKU ini. Negosiasikan diskon grosir / potongan HPP ke supplier aktif via WhatsApp.
                    </div>
                  )}
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={!supplier}
                      onClick={() => handleQuickWaTrigger('SUPPLIER', 'UMUM')}
                    >
                      <MessageCircle className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                      <span>Negosiasi HPP Supplier (WA)</span>
                    </Button>
                  </div>
                </div>

                {/* Langkah 2: Koreksi Komponen Ekonomi Order */}
                <div className="p-2.5 rounded-md bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-semibold text-[11px] text-slate-900 dark:text-slate-100">
                      Langkah 2 · Koreksi Diskon, Biaya Iklan, Ongkir, atau HPP/Harga Deal
                    </div>
                    {order.rajaongkirCheck &&
                      order.rajaongkirCheck.estimatedCost > marginShippingDraft && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() =>
                            setMarginShippingDraft(order.rajaongkirCheck!.estimatedCost)
                          }
                        >
                          <span>
                            Samakan Ongkir RajaOngkir ({formatIDR(order.rajaongkirCheck.estimatedCost)})
                          </span>
                        </Button>
                      )}
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <label className="space-y-1">
                      <span className="text-[10px] text-slate-500">Diskon (Rp)</span>
                      <input
                        type="number"
                        min={0}
                        step={1000}
                        value={marginDiscountDraft}
                        onChange={(e) => setMarginDiscountDraft(Number(e.target.value) || 0)}
                        className="w-full px-2 py-1 text-xs font-mono rounded-md bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[10px] text-slate-500">Biaya Iklan (Rp)</span>
                      <input
                        type="number"
                        min={0}
                        step={1000}
                        value={marginAdCostDraft}
                        onChange={(e) => setMarginAdCostDraft(Number(e.target.value) || 0)}
                        className="w-full px-2 py-1 text-xs font-mono rounded-md bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[10px] text-slate-500">Fee Kanal (Rp)</span>
                      <input
                        type="number"
                        min={0}
                        step={500}
                        value={marginFeeDraft}
                        onChange={(e) => setMarginFeeDraft(Number(e.target.value) || 0)}
                        className="w-full px-2 py-1 text-xs font-mono rounded-md bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[10px] text-slate-500">Ongkir Ditagih (Rp)</span>
                      <input
                        type="number"
                        min={0}
                        step={1000}
                        value={marginShippingDraft}
                        onChange={(e) => setMarginShippingDraft(Number(e.target.value) || 0)}
                        className="w-full px-2 py-1 text-xs font-mono rounded-md bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                      />
                    </label>
                  </div>

                  {/* Per-item HPP & Selling Price after negotiation */}
                  <div className="space-y-1.5">
                    {order.items.map((item) => (
                      <div
                        key={item.id}
                        className="grid grid-cols-1 sm:grid-cols-3 gap-2 items-center p-2 rounded bg-slate-50 dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800"
                      >
                        <div className="text-[11px] font-medium truncate">
                          {item.productName} ({item.quantity}x)
                        </div>
                        <label className="flex items-center justify-between gap-2 text-[10px] text-slate-500">
                          <span>HPP/unit:</span>
                          <input
                            type="number"
                            min={0}
                            step={1000}
                            value={marginItemCostDrafts[item.id] ?? item.purchaseCost}
                            onChange={(e) =>
                              setMarginItemCostDrafts((prev) => ({
                                ...prev,
                                [item.id]: Number(e.target.value) || 0,
                              }))
                            }
                            className="w-28 px-2 py-1 text-xs font-mono rounded bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700"
                          />
                        </label>
                        <label className="flex items-center justify-between gap-2 text-[10px] text-slate-500">
                          <span>Harga Jual/unit:</span>
                          <input
                            type="number"
                            min={0}
                            step={1000}
                            value={marginItemSellDrafts[item.id] ?? item.sellingPrice}
                            onChange={(e) =>
                              setMarginItemSellDrafts((prev) => ({
                                ...prev,
                                [item.id]: Number(e.target.value) || 0,
                              }))
                            }
                            className="w-28 px-2 py-1 text-xs font-mono rounded bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700"
                          />
                        </label>
                      </div>
                    ))}
                  </div>

                  {/* Live Simulation Preview */}
                  <div
                    className={`px-2.5 py-2 rounded-md border flex flex-wrap items-center justify-between gap-2 text-[11px] ${
                      simLevel === 'SAFE'
                        ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                        : simLevel === 'THIN'
                          ? 'bg-amber-500/10 border-amber-500/30 text-amber-700 dark:text-amber-300'
                          : 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300'
                    }`}
                  >
                    <span>
                      Simulasi Laba Baru:{' '}
                      <strong className="font-mono">
                        {simNetProfit >= 0 ? '+' : ''}
                        {formatIDR(simNetProfit)} ({simMarginPct.toFixed(1)}%)
                      </strong>{' '}
                      · Status:{' '}
                      <strong>
                        {simLevel === 'SAFE'
                          ? 'Margin Aman'
                          : simLevel === 'THIN'
                            ? 'Kurang Aman (Tipis)'
                            : 'Tidak Aman'}
                      </strong>
                    </span>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() =>
                        requestConfirm({
                          title: 'Terapkan Penyesuaian Ekonomi Margin',
                          message: `Perbarui komponen harga/biaya pesanan ${order.orderNumber}? Estimasi laba bersih baru menjadi ${simNetProfit >= 0 ? '+' : ''}${formatIDR(simNetProfit)} (${simMarginPct.toFixed(1)}%).`,
                          confirmLabel: 'Ya, Terapkan Penyesuaian',
                          onConfirm: () =>
                            updateOrderMarginEconomics(order.id, {
                              discount: marginDiscountDraft,
                              adCostAttributed: marginAdCostDraft,
                              marketplaceFee: marginFeeDraft,
                              shippingFeeCharged: marginShippingDraft,
                              itemPurchaseCosts: marginItemCostDrafts,
                              itemSellingPrices: marginItemSellDrafts,
                              remediationNote: 'Koreksi margin melalui Prosedur Penanggulangan Wizard',
                            }),
                        })
                      }
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>Terapkan Penyesuaian Margin</span>
                    </Button>
                  </div>
                </div>

                {/* Langkah 3: Konfirmasi Pembeli atau Batalkan Pesanan */}
                <div className="p-2.5 rounded-md bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="font-semibold text-[11px] text-slate-900 dark:text-slate-100">
                    Langkah 3 · Eskalasi Pembeli atau Batalkan Pesanan Defisit
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Jika koreksi harga/ongkir butuh persetujuan pembeli, kirim pesan via WA terlebih dahulu. Jika tetap merugi dan tidak layak diproses, batalkan pesanan agar toko tidak menanggung defisit.
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => handleQuickWaTrigger('CUSTOMER', 'UMUM')}
                    >
                      <MessageCircle className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                      <span>Konfirmasi Penyesuaian ke Pembeli (WA)</span>
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={() =>
                        requestConfirm({
                          title: 'Batalkan Pesanan (Margin Defisit)',
                          message: `Yakin ingin membatalkan pesanan ${order.orderNumber} karena estimasi margin (${formatIDR(marginSafety.estNetProfit)}) tidak layak/defisit?`,
                          confirmLabel: 'Ya, Batalkan Pesanan',
                          danger: true,
                          onConfirm: () =>
                            onAdvanceStatus(
                              order.id,
                              'CANCELLED',
                              `Dibatalkan melalui Prosedur Penanggulangan Margin (${marginSafety.statusLabel}: ${formatIDR(marginSafety.estNetProfit)}).`
                            ),
                        })
                      }
                    >
                      <span>Batalkan Pesanan (Margin Tidak Aman)</span>
                    </Button>
                  </div>
                </div>
              </div>
            )}

            {step.status !== 'done' && (
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={!marginAudit?.autoPassed}
                  onClick={() =>
                    requestConfirm({
                      title: 'Tandai Validasi Margin Selesai',
                      message: `Status margin pesanan ${order.orderNumber}: ${marginSafety.statusLabel}. Konfirmasi hasil margin layak lanjut ke tagihan/PO dan tandai SELESAI?`,
                      confirmLabel: 'Ya, Tandai Selesai',
                      onConfirm: () => executeVerificationProcess(order.id, 'margin'),
                    })
                  }
                >
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                  <span>
                    {marginSafety.safetyLevel === 'THIN'
                      ? 'Sahkan Margin Tipis (Selesai)'
                      : 'Tandai Margin Aman (Selesai)'}
                  </span>
                </Button>
                {marginSafety.safetyLevel === 'THIN' && (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setShowThinRemediation((v) => !v)}
                  >
                    <span>
                      {showThinRemediation
                        ? 'Tutup Prosedur Perbaikan Margin'
                        : 'Buka Prosedur Perbaikan Margin'}
                    </span>
                  </Button>
                )}
              </div>
            )}
          </div>
        );
      }

      case 'CREATE_PO': {
        if (!linkedPo && onGeneratePo && primarySupplierId) {
          return (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant="secondary"
                onClick={() =>
                  requestConfirm({
                    title: 'Terbitkan PO Supplier',
                    message: `Terbitkan Purchase Order resmi ke ${supplier?.name || 'supplier'} untuk pesanan ${order.orderNumber}?`,
                    confirmLabel: 'Ya, Terbitkan PO',
                    onConfirm: () => onGeneratePo(primarySupplierId, [order.id]),
                  })
                }
              >
                <ClipboardList className="w-3.5 h-3.5" />
                <span>Terbitkan PO Supplier</span>
              </Button>
            </div>
          );
        }
        if (linkedPo) {
          return (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant="secondary"
                disabled={!supplier}
                onClick={() => handleQuickWaTrigger('SUPPLIER', 'KIRIM_PO')}
              >
                <MessageCircle className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                <span>Kirim PO ke Supplier (WA)</span>
              </Button>
            </div>
          );
        }
        return null;
      }

      case 'WA_SEND_PO': {
        return (
          <div className="flex flex-wrap items-center gap-2">
            {!linkedPo && onGeneratePo && primarySupplierId && (
              <Button
                size="sm"
                variant="secondary"
                onClick={() =>
                  requestConfirm({
                    title: 'Terbitkan PO Supplier',
                    message: `Terbitkan Purchase Order resmi ke ${supplier?.name || 'supplier'} untuk pesanan ${order.orderNumber}?`,
                    confirmLabel: 'Ya, Terbitkan PO',
                    onConfirm: () => onGeneratePo(primarySupplierId, [order.id]),
                  })
                }
              >
                <ClipboardList className="w-3.5 h-3.5" />
                <span>Terbitkan PO Supplier</span>
              </Button>
            )}
            <Button
              size="sm"
              variant={step.status === 'done' ? 'ghost' : 'secondary'}
              disabled={!supplier}
              onClick={() =>
                handleQuickWaTrigger('SUPPLIER', linkedPo ? 'KIRIM_PO' : 'TANYA_STOK')
              }
            >
              <MessageCircle className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
              <span>{linkedPo ? 'Kirim PO via WhatsApp' : 'Tanya Stok & Detail (WA)'}</span>
            </Button>
          </div>
        );
      }

      case 'CONFIRM_SUPPLIER_PO': {
        const isWaitingSupReply = step.waExchange?.state === 'WAITING_REPLY';
        return (
          <div className="flex flex-wrap items-center gap-2">
            {step.status !== 'done' &&
              !isWaitingSupReply &&
              linkedPo &&
              !linkedPo.supplierConfirmedAt && (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    requestConfirm({
                      title: 'Tandai PO Diterima Supplier (Selesai)',
                      message: `Tandai PO ${linkedPo.poNumber} sudah diterima & dikonfirmasi oleh ${linkedPo.supplierName}, lalu selesaikan langkah ini?`,
                      confirmLabel: 'Ya, Tandai Selesai',
                      onConfirm: () =>
                        updatePurchaseOrderStatus(
                          linkedPo.id,
                          'CONFIRMED',
                          linkedPo.totalActualCost
                        ),
                    })
                  }
                >
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                  <span>Tandai PO Diterima Supplier (Selesai)</span>
                </Button>
              )}
            <Button
              size="sm"
              variant={step.status === 'done' ? 'ghost' : 'secondary'}
              disabled={!supplier}
              onClick={() => handleQuickWaTrigger('SUPPLIER', 'TANYA_STATUS_PROSES')}
            >
              <MessageCircle className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
              <span>Tanya Status Proses (WA)</span>
            </Button>
          </div>
        );
      }

      case 'MONITOR_PACKING': {
        const isWaitingSupReply = step.waExchange?.state === 'WAITING_REPLY';
        return (
          <div className="flex flex-wrap items-center gap-2">
            {step.status !== 'done' &&
              !isWaitingSupReply &&
              linkedPo &&
              linkedPo.status !== 'PROCESSING' &&
              linkedPo.status !== 'SHIPPED' && (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    requestConfirm({
                      title: 'Tandai Sedang Dikemas (Selesai)',
                      message: `Perbarui status PO ${linkedPo.poNumber} menjadi sedang dikemas oleh supplier dan selesaikan langkah ini?`,
                      confirmLabel: 'Ya, Tandai Selesai',
                      onConfirm: () =>
                        updatePurchaseOrderStatus(
                          linkedPo.id,
                          'PROCESSING',
                          linkedPo.totalActualCost
                        ),
                    })
                  }
                >
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                  <span>Tandai Sedang Dikemas (Selesai)</span>
                </Button>
              )}
            <Button
              size="sm"
              variant="secondary"
              disabled={!supplier}
              onClick={() => handleQuickWaTrigger('SUPPLIER', 'TANYA_STATUS_PROSES')}
            >
              <MessageCircle className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
              <span>Tanya Status Packing (WA)</span>
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={!supplier}
              onClick={() => handleQuickWaTrigger('SUPPLIER', 'MINTA_RESI')}
            >
              <MessageCircle className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
              <span>Minta Nomor Resi (WA)</span>
            </Button>
          </div>
        );
      }

      case 'WA_BUYER_STATUS': {
        return (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant={step.status === 'done' ? 'ghost' : 'secondary'}
              onClick={() => handleQuickWaTrigger('CUSTOMER', 'KIRIM_STATUS_PESANAN')}
            >
              <MessageCircle className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
              <span>
                {step.ownerStage === 'READY TO SHIP' || step.ownerStage === 'SHIPPED'
                  ? 'Kirim Info Resi ke Pembeli (WA)'
                  : step.ownerStage === 'DELIVERED'
                    ? 'Konfirmasi Paket Diterima (WA)'
                    : 'Kabari Status ke Pembeli (WA)'}
              </span>
            </Button>
            {(step.ownerStage === 'DELIVERED' || step.ownerStage === 'SHIPPED') && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => handleQuickWaTrigger('CUSTOMER', 'KIRIM_INVOICE')}
              >
                <MessageCircle className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                <span>Kirim Invoice (WA)</span>
              </Button>
            )}
          </div>
        );
      }

      case 'INPUT_TRACKING': {
        return (
          <div className="space-y-2 pt-1">
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={courierDraft}
                onChange={(e) => setCourierDraft(e.target.value)}
                placeholder="Kurir"
                aria-label="Ekspedisi pengiriman"
                className="px-2.5 py-1.5 text-xs rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 w-36"
              />
              <input
                type="text"
                value={trackingDraft}
                onChange={(e) => setTrackingDraft(e.target.value)}
                placeholder="Nomor resi (min. 5 karakter)..."
                aria-label="Nomor resi pengiriman"
                className="px-2.5 py-1.5 text-xs font-mono rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 w-52"
              />
              <Button
                size="sm"
                variant="secondary"
                disabled={trackingDraft.trim().length < 5}
                onClick={() => {
                  const nextCourier = courierDraft;
                  const nextTracking = trackingDraft.trim();
                  requestConfirm({
                    title: 'Simpan Nomor Resi',
                    message: `Simpan nomor resi ${nextTracking} (${nextCourier}) untuk pesanan ${order.orderNumber}?`,
                    confirmLabel: 'Ya, Simpan Resi',
                    onConfirm: () =>
                      updateOrderLogistics(order.id, {
                        shippingProvider: nextCourier,
                        trackingNumber: nextTracking,
                      }),
                  });
                }}
              >
                <Save className="w-3.5 h-3.5" />
                <span>Simpan Resi</span>
              </Button>
              {step.ownerStage === 'READY TO SHIP' && (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={!supplier}
                  onClick={() => handleQuickWaTrigger('SUPPLIER', 'MINTA_RESI')}
                >
                  <MessageCircle className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                  <span>Minta Resi Supplier (WA)</span>
                </Button>
              )}
            </div>
          </div>
        );
      }

      case 'SETTLE_PAYMENT': {
        const needsBuyerSettle =
          order.settlementStatus
            ? order.settlementStatus !== 'SETTLED'
            : order.paymentStatus !== 'PAID';
        const needsPoSettle = Boolean(linkedPo && !linkedPo.isPaid);
        const showInvoiceButton =
          step.ownerStage === 'DELIVERED' || step.ownerStage === 'COMPLETED';
        if (!needsBuyerSettle && !needsPoSettle && !showInvoiceButton) {
          return null;
        }
        return (
          <div className="flex flex-wrap items-center gap-2">
            {needsBuyerSettle && (
              <Button
                size="sm"
                variant="secondary"
                onClick={() =>
                  requestConfirm({
                    title: 'Tandai Dana Pembeli Lunas (Selesai)',
                    message: `Tandai dana pesanan ${order.orderNumber} (${formatIDR(order.totalOrderValue)}) sudah cair/settled ke rekening toko dan catat ke buku kas?`,
                    confirmLabel: 'Ya, Cairkan & Tandai Lunas',
                    onConfirm: () => {
                      settleOrderPayment(
                        order.id,
                        order.paymentReference || `STL-${order.orderNumber.slice(-5)}`,
                        order.totalOrderValue,
                        'Pelunasan / pencairan settlement dana pesanan dikonfirmasi via Wizard'
                      );
                      updateOrderPaymentValidation(order.id, {
                        paymentStatus: 'PAID',
                        markPaymentCheckDone: true,
                        note: 'Pelunasan / settlement dana pesanan dikonfirmasi',
                      });
                    },
                  })
                }
              >
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                <span>Cairkan Settlement &amp; Tandai Lunas</span>
              </Button>
            )}
            {linkedPo && needsPoSettle && (
              <Button
                size="sm"
                variant="secondary"
                onClick={() =>
                  requestConfirm({
                    title: `Tandai ${linkedPo.poNumber} Lunas (Selesai)`,
                    message: `Tandai tagihan ${linkedPo.poNumber} ke ${linkedPo.supplierName} sebesar ${formatIDR(linkedPo.totalActualCost || linkedPo.totalExpectedCost)} sebagai LUNAS?`,
                    confirmLabel: 'Ya, Tandai PO Lunas',
                    onConfirm: () => markPurchaseOrderPaid(linkedPo.id),
                  })
                }
              >
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                <span>Tandai {linkedPo.poNumber} Lunas (Selesai)</span>
              </Button>
            )}
            {showInvoiceButton && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => handleQuickWaTrigger('CUSTOMER', 'KIRIM_INVOICE')}
              >
                <MessageCircle className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                <span>Kirim Salinan Invoice (WA)</span>
              </Button>
            )}
          </div>
        );
      }

      case 'WA_RETENTION': {
        return (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => handleQuickWaTrigger('CUSTOMER', 'KIRIM_STATUS_STOK')}
            >
              <MessageCircle className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
              <span>Kirim Update Stok / Repeat Order (WA)</span>
            </Button>
          </div>
        );
      }

      case 'EXCEPTION_COORDINATION': {
        return (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => handleQuickWaTrigger('CUSTOMER', 'KIRIM_STATUS_PESANAN')}
            >
              <MessageCircle className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
              <span>Hubungi Pembeli (WA)</span>
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={!supplier}
              onClick={() => handleQuickWaTrigger('SUPPLIER', 'TANYA_STATUS_PROSES')}
            >
              <MessageCircle className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
              <span>Koordinasi Supplier (WA)</span>
            </Button>
          </div>
        );
      }

      case 'ADVANCE_STAGE': {
        const primaryNext = spec.primaryNextStatus;
        const secondaryNexts = spec.allowedNextStatuses.filter((st) => st !== primaryNext);
        const subStageLabel = spec.activeSubStageSpec.stageLabel;

        return (
          <div className="space-y-3 pt-1">
            {step.blockReason && (
              <div className="text-[11px] font-medium text-amber-600 dark:text-amber-400">
                {step.blockReason}
              </div>
            )}

            {(primaryNext || secondaryNexts.length > 0) && (
              <div className="flex flex-wrap items-center gap-2">
                {primaryNext && (
                  <Button
                    size="sm"
                    data-testid="wizard-advance-primary-btn"
                    disabled={!spec.canAdvancePrimary || safeStepIdx > maxUnlockedStepIdx}
                    onClick={() => {
                      const nextLabel = ORDER_STATUS_META[primaryNext].label;
                      const resiSnapshot = trackingDraft.trim();
                      const courierSnapshot = courierDraft || order.shippingProvider;
                      requestConfirm({
                        title: `Lanjut ke ${nextLabel}`,
                        message: `Pindahkan status pesanan ${order.orderNumber} dari ${subStageLabel} ke ${nextLabel}?`,
                        confirmLabel: `Ya, Lanjut ke ${nextLabel}`,
                        onConfirm: () => {
                          if (
                            primaryNext === 'SHIPPED' &&
                            linkedPo &&
                            linkedPo.status !== 'SHIPPED' &&
                            (order.trackingNumber || resiSnapshot)
                          ) {
                            updatePurchaseOrderStatus(
                              linkedPo.id,
                              'SHIPPED',
                              linkedPo.totalActualCost,
                              (order.trackingNumber || resiSnapshot).trim(),
                              courierSnapshot
                            );
                            return;
                          }
                          onAdvanceStatus(
                            order.id,
                            primaryNext,
                            `Diproses dari Wizard tahap ${subStageLabel}`,
                            resiSnapshot || undefined
                          );
                        },
                      });
                    }}
                  >
                    {primaryNext === 'SHIPPED' && <Truck className="w-3.5 h-3.5" />}
                    <span>Lanjut ke {ORDER_STATUS_META[primaryNext].label}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Button>
                )}

                {secondaryNexts.map((altStatus) => {
                  const isDanger =
                    altStatus === 'CANCELLED' ||
                    altStatus === 'REFUNDED' ||
                    altStatus === 'FAILED DELIVERY';
                  const actionLabel =
                    altStatus === 'CANCELLED'
                      ? 'Batalkan Pesanan'
                      : altStatus === 'FAILED DELIVERY'
                        ? 'Tandai Gagal Kirim'
                        : altStatus === 'RETURNED'
                          ? 'Proses Retur'
                          : altStatus === 'REFUNDED'
                            ? 'Proses Refund'
                            : altStatus === 'DISPUTED'
                              ? 'Tandai Sengketa'
                              : `Ubah ke ${ORDER_STATUS_META[altStatus].label}`;
                  return (
                    <Button
                      key={altStatus}
                      size="sm"
                      variant="ghost"
                      className={
                        isDanger
                          ? 'border border-rose-500/30 text-rose-500 dark:text-rose-400 hover:bg-rose-500/10'
                          : 'border border-slate-200 dark:border-slate-700'
                      }
                      onClick={() =>
                        requestConfirm({
                          title: `Konfirmasi: ${actionLabel}`,
                          message: `Ubah status pesanan ${order.orderNumber} ke ${ORDER_STATUS_META[altStatus].label}?`,
                          confirmLabel: `Ya, ${actionLabel}`,
                          danger: isDanger,
                          onConfirm: () =>
                            onAdvanceStatus(
                              order.id,
                              altStatus,
                              `Diubah ke ${ORDER_STATUS_META[altStatus].label} dari Wizard tahap ${subStageLabel}`
                            ),
                        })
                      }
                    >
                      <span>{actionLabel}</span>
                    </Button>
                  );
                })}
              </div>
            )}
          </div>
        );
      }

      default:
        return null;
    }
  };

  return (
    <div
      className="p-3.5 sm:p-4 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3"
      data-testid="order-stage-control-panel"
    >
      {/* Wizard Stage Header */}
      <div className="pb-2.5 border-b border-slate-200 dark:border-slate-800 space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-semibold text-slate-900 dark:text-white">
              {effectivePhase
                ? `Wizard Fase ${effectivePhase.phaseNumber}: ${effectivePhase.label}`
                : `Wizard Kontrol Tahap: ${spec.stageLabel}`}
            </span>
            <span className="text-slate-400">·</span>
            <span className="font-mono text-[11px] text-blue-600 dark:text-blue-400">
              PIC {spec.ownerRole}
            </span>
            <span className="text-slate-400">·</span>
            <span className="inline-flex items-center gap-1 font-mono text-[11px] text-slate-500">
              <Clock className="w-3 h-3" />
              SLA {spec.slaTarget}
            </span>
            {!isViewingActivePhase && (
              <span className="text-[11px] font-medium text-amber-600 dark:text-amber-400">
                · Pratinjau (Status Aktif: {ORDER_STATUS_META[activeOrderStage].label})
              </span>
            )}
          </div>
          <span className="font-mono text-[11px] font-semibold tabular-nums text-slate-600 dark:text-slate-300">
            Langkah {safeStepIdx + 1} dari {totalSteps} · {completedStepsCount}/{totalSteps} Selesai
          </span>
        </div>

        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          {spec.controlObjective}
        </p>

        {effectivePhase && effectivePhase.stages.length > 1 && (
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
            <span className="font-medium text-slate-600 dark:text-slate-300">Sub-tahap:</span>
            {effectivePhase.stages.map((sub, idx) => {
              const isActiveSub = sub === activeOrderStage;
              const isDoneSub =
                ORDER_WORKFLOW_SEQUENCE.indexOf(sub) <
                ORDER_WORKFLOW_SEQUENCE.indexOf(activeOrderStage);
              return (
                <span key={sub} className="inline-flex items-center gap-1">
                  {idx > 0 && <ArrowRight className="w-3 h-3 text-slate-400" />}
                  <span
                    className={
                      isActiveSub
                        ? 'font-semibold text-blue-600 dark:text-blue-400'
                        : isDoneSub
                          ? 'font-medium text-emerald-600 dark:text-emerald-400'
                          : 'text-slate-400'
                    }
                  >
                    {ORDER_STATUS_META[sub].label}
                  </span>
                </span>
              );
            })}
          </div>
        )}

        {/* Wizard Step Progress Bar */}
        <div className="w-full h-1.5 rounded-sm bg-slate-200 dark:bg-slate-800 overflow-hidden">
          <div
            className="h-full bg-blue-600 transition-all duration-200"
            style={{ width: `${stepProgressPct}%` }}
          />
        </div>
      </div>

      {/* Clickable Wizard Step Navigation Rail */}
      <div
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2"
        data-testid="stage-workflow-steps"
      >
        {spec.workflowSteps.map((step, idx) => {
          const isCurrent = idx === safeStepIdx;
          const isDone = step.status === 'done';
          const isBlocked = step.status === 'blocked';
          const isPending = step.status === 'pending';
          const isLocked = isWizardStepLocked(spec.workflowSteps, idx);
          const displayStatusLabel =
            isLocked && !isDone && !isBlocked ? 'Terkunci' : step.statusLabel;

          return (
            <button
              key={step.id}
              type="button"
              disabled={isLocked}
              aria-disabled={isLocked}
              title={
                isLocked
                  ? 'Selesaikan langkah sebelumnya hingga done terlebih dahulu'
                  : undefined
              }
              data-testid={`wizard-tab-${step.controlType}`}
              onClick={() => {
                if (!isLocked) setActiveStepIdx(idx);
              }}
              className={`text-left p-2.5 rounded-lg border transition-colors flex flex-col justify-between gap-1.5 ${
                isLocked
                  ? 'bg-slate-100/70 dark:bg-slate-950/60 border-slate-200 dark:border-slate-800 opacity-60 cursor-not-allowed'
                  : isCurrent
                    ? 'bg-blue-600/10 border-blue-500 ring-1 ring-blue-500/40 cursor-pointer'
                    : isDone
                      ? 'bg-emerald-500/5 border-emerald-500/30 hover:border-emerald-500/60 cursor-pointer'
                      : isBlocked
                        ? 'bg-slate-100/70 dark:bg-slate-950/60 border-slate-200 dark:border-slate-800 cursor-pointer'
                        : 'bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800 hover:border-slate-400 cursor-pointer'
              }`}
            >
              <div className="flex items-start justify-between gap-1.5">
                <span
                  className={`w-5 h-5 shrink-0 rounded-md flex items-center justify-center text-[10px] font-mono font-bold ${
                    isDone
                      ? 'bg-emerald-600 text-white'
                      : isLocked || isBlocked
                        ? 'bg-slate-200 dark:bg-slate-800 text-slate-500'
                        : isCurrent || isPending
                          ? 'bg-blue-600 text-white'
                          : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {isDone ? (
                    <Check className="w-3 h-3" />
                  ) : isLocked || isBlocked ? (
                    <Lock className="w-2.5 h-2.5" />
                  ) : (
                    step.stepNumber
                  )}
                </span>
                <span
                  className={`text-[10px] font-mono leading-tight text-right ${
                    isDone
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : isLocked || isBlocked
                        ? 'text-rose-500 dark:text-rose-400'
                        : isPending
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-slate-400'
                  }`}
                >
                  {displayStatusLabel}
                </span>
              </div>
              <div className="space-y-0.5">
                {effectivePhase && effectivePhase.stages.length > 1 && (
                  <div className="text-[10px] font-mono text-slate-400 truncate">
                    {step.ownerStageLabel}
                  </div>
                )}
                <div className="text-[11px] font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                  {step.title}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Focused Active Wizard Step Panel */}
      {activeStep && (
        <div
          key={activeStep.id}
          data-testid={`workflow-step-${activeStep.controlType}`}
          className={`p-3.5 sm:p-4 rounded-lg border space-y-2.5 ${
            activeStep.status === 'done'
              ? 'bg-emerald-500/5 border-emerald-500/30'
              : activeStep.status === 'blocked'
                ? 'bg-rose-500/5 border-rose-500/30'
                : 'bg-white dark:bg-slate-950 border-blue-500/40'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs font-bold text-blue-600 dark:text-blue-400">
                LANGKAH {activeStep.stepNumber}/{totalSteps}
              </span>
              {effectivePhase && effectivePhase.stages.length > 1 && (
                <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                  [{activeStep.ownerStageLabel}]
                </span>
              )}
              <span className="text-sm font-bold text-slate-900 dark:text-white">
                {activeStep.title}
              </span>
            </div>
            <span
              className={`text-xs font-mono font-semibold inline-flex items-center gap-1 ${
                activeStep.status === 'done'
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : activeStep.status === 'blocked'
                    ? 'text-rose-600 dark:text-rose-400'
                    : activeStep.status === 'pending'
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {activeStep.status === 'done' ? (
                <CheckCircle2 className="w-3.5 h-3.5" />
              ) : activeStep.status === 'pending' || activeStep.status === 'blocked' ? (
                <AlertTriangle className="w-3.5 h-3.5" />
              ) : null}
              <span>{activeStep.statusLabel}</span>
            </span>
          </div>

          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            {activeStep.description}
          </p>

          {activeStep.processResult && renderStepProcessResultCard(activeStep.processResult)}

          {renderStepWaChatPanel(activeStep)}

          {isStepInteractive(activeStep) ? (
            <div className="space-y-2.5">
              {renderStepControls(activeStep)}

              {(() => {
                const verKey = getVerificationKeyForStepControl(activeStep.controlType);
                const isAuditRerun = verKey !== null;
                const showRefreshAudit =
                  isAuditRerun &&
                  canRerunWizardStep(order, activeStep) &&
                  (activeStep.status === 'done' ||
                    activeStep.status === 'blocked' ||
                    Boolean(order.wizardStepResets?.[activeStep.id]));
                const showResetDone =
                  canResetWizardStep(order, activeStep) && activeStep.status === 'done';

                if (!showRefreshAudit && !showResetDone) return null;

                return (
                  <div className="pt-1 flex flex-wrap items-center gap-2">
                    {showRefreshAudit && (
                      <Button
                        size="sm"
                        variant="ghost"
                        data-testid="wizard-step-rerun-btn"
                        className="border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-blue-500/50"
                        onClick={() =>
                          requestConfirm({
                            title: `Perbarui Evaluasi Langkah ${activeStep.stepNumber}`,
                            message: `Evaluasi ulang "${activeStep.title}" pada pesanan ${order.orderNumber} dengan data terkini dan perbarui rincian hasilnya?`,
                            confirmLabel: 'Ya, Perbarui Evaluasi',
                            onConfirm: () =>
                              rerunWizardStep(
                                order.id,
                                activeStep.ownerStage,
                                activeStep.id,
                                activeStep.controlType
                              ),
                          })
                        }
                      >
                        <RefreshCw className="w-3.5 h-3.5 text-blue-500 shrink-0" />
                        <span>Perbarui Hasil Evaluasi</span>
                      </Button>
                    )}

                    {showResetDone && (
                      <Button
                        size="sm"
                        variant="ghost"
                        data-testid="wizard-step-reset-btn"
                        className="border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-amber-500/50"
                        onClick={() =>
                          requestConfirm({
                            title: `Batalkan Status Selesai Langkah ${activeStep.stepNumber}`,
                            message: `Buka kembali langkah "${activeStep.title}" pada pesanan ${order.orderNumber} ke status belum selesai? Langkah berikutnya akan terkunci hingga diselesaikan ulang.`,
                            confirmLabel: 'Ya, Buka Kembali Langkah',
                            onConfirm: () =>
                              resetWizardStep(
                                order.id,
                                activeStep.ownerStage,
                                activeStep.id,
                                activeStep.controlType
                              ),
                          })
                        }
                      >
                        <RefreshCw className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                        <span>Batalkan Status Selesai</span>
                      </Button>
                    )}
                  </div>
                );
              })()}
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="text-[11px] text-slate-400">
                {ORDER_WORKFLOW_SEQUENCE.includes(activeStep.ownerStage) &&
                ORDER_WORKFLOW_SEQUENCE.includes(activeOrderStage) &&
                ORDER_WORKFLOW_SEQUENCE.indexOf(activeStep.ownerStage) <
                  ORDER_WORKFLOW_SEQUENCE.indexOf(activeOrderStage)
                  ? `Sub-tahap ${activeStep.ownerStageLabel} sudah selesai dilewati (Mode Riwayat Audit).`
                  : isViewingActivePhase
                    ? `Langkah sub-tahap ${activeStep.ownerStageLabel} aktif setelah sub-tahap ${ORDER_STATUS_META[activeOrderStage].label} diselesaikan.`
                    : `Mode pratinjau fase — pilih fase aktif (${ORDER_STATUS_META[activeOrderStage].label}) pada diagram di atas untuk memproses aksi langkah ini.`}
              </div>
            </div>
          )}

          {/* Lock notice when current step is not yet done */}
          {safeStepIdx < totalSteps - 1 && !canAdvanceWizardStep(activeStep) && (
            <div
              data-testid="wizard-step-lock-notice"
              className="flex items-center gap-1.5 text-[11px] font-medium text-amber-600 dark:text-amber-400"
            >
              <Lock className="w-3 h-3 shrink-0" />
              <span>
                {activeStep.waExchange?.state === 'WAITING_REPLY' ||
                activeStep.secondaryWaExchange?.state === 'WAITING_REPLY'
                  ? 'Pesan WhatsApp sudah terkirim — wajib menunggu balasan konfirmasi pembeli/supplier di chat sebelum lanjut ke langkah berikutnya.'
                  : 'Selesaikan langkah ini hingga berstatus selesai (done) sebelum lanjut ke langkah berikutnya — tidak ada langkah yang dapat dilewati.'}
              </span>
            </div>
          )}

          {/* Wizard Navigation Footer */}
          <div className="pt-2.5 border-t border-slate-200/80 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <Button
              size="sm"
              variant="secondary"
              disabled={safeStepIdx === 0}
              onClick={() => setActiveStepIdx((i) => Math.max(0, i - 1))}
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>Langkah Sebelumnya</span>
            </Button>

            <div className="flex flex-wrap items-center gap-2">
              {defaultStepIdx !== safeStepIdx && defaultStepIdx <= maxUnlockedStepIdx && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setActiveStepIdx(defaultStepIdx)}
                >
                  <span>Lompat ke Langkah Aktif ({defaultStepIdx + 1})</span>
                </Button>
              )}
              <Button
                size="sm"
                variant="secondary"
                data-testid="wizard-next-step-btn"
                disabled={!canGoNextStep}
                title={
                  safeStepIdx < totalSteps - 1 && !canAdvanceWizardStep(activeStep)
                    ? 'Selesaikan langkah ini terlebih dahulu sebelum lanjut'
                    : undefined
                }
                onClick={() => {
                  if (!canGoNextStep) return;
                  setActiveStepIdx((i) => Math.min(maxUnlockedStepIdx, totalSteps - 1, i + 1));
                }}
              >
                <span>Langkah Berikutnya</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Per-Stage Summary & Accumulated Previous Stage Process Results */}
      {renderStageSummaryCard()}

      {/* Cancel Order Action Bar */}
      <StageLifecycleActionBar
        order={order}
        inspectedStage={spec.activeStage}
        lifecycle={lifecycle}
        onCancelOrderStage={() => cancelOrderStage(order.id)}
      />

      {/* Recent Operational Activity Log for Order */}
      {recentLogs.length > 0 && (
        <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-1.5">
          <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            Jejak Aktivitas Operasional &amp; Komunikasi Terbaru
          </div>
          <div className="space-y-1 text-[11px]">
            {recentLogs.map((log) => (
              <div
                key={log.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-slate-600 dark:text-slate-300"
              >
                <div className="truncate">
                  <span className="font-semibold text-slate-800 dark:text-slate-100">
                    {log.label}
                  </span>{' '}
                  · {log.detail}
                </div>
                <span className="font-mono text-[10px] text-slate-400 shrink-0">
                  {log.actor} · {formatDateID(log.timestamp, true)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
