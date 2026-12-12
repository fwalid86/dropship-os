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
  Play,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  Truck,
  Wallet,
} from 'lucide-react';
import { useAppStore } from '../../stores/useAppStore';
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
  buildWizardStageSummary,
  canAdvanceWizardStep,
  canRerunWizardStep,
  canResetWizardStep,
  getMaxUnlockedWizardStepIndex,
  getOrderStageLifecycleControls,
  getStageOperationalControlSpec,
  isWizardStepLocked,
  StageWorkflowStep,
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
import { Button } from '../ui/Primitives';
import { WhatsAppQuickLaunchContext } from '../communication/WhatsAppQuickModal';
import { StageLifecycleActionBar } from './StageLifecycleActionBar';

interface OrderStageControlPanelProps {
  order: Order;
  inspectedStage: OrderStatus;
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
  const updatePurchaseOrderStatus = useAppStore((s) => s.updatePurchaseOrderStatus);
  const confirmCustomerPaymentClaim = useAppStore((s) => s.confirmCustomerPaymentClaim);
  const switchOrderSupplier = useAppStore((s) => s.switchOrderSupplier);
  const updateOrderRajaOngkirCheck = useAppStore((s) => s.updateOrderRajaOngkirCheck);
  const rollbackOrderStage = useAppStore((s) => s.rollbackOrderStage);
  const cancelOrderStage = useAppStore((s) => s.cancelOrderStage);
  const resetOrderStageWizard = useAppStore((s) => s.resetOrderStageWizard);
  const rerunOrderStageWizard = useAppStore((s) => s.rerunOrderStageWizard);
  const resetWizardStep = useAppStore((s) => s.resetWizardStep);
  const rerunWizardStep = useAppStore((s) => s.rerunWizardStep);

  const [addressDraft, setAddressDraft] = useState(order.shippingAddress || '');
  const [courierDraft, setCourierDraft] = useState(order.shippingProvider || 'JNE Reguler');
  const [trackingDraft, setTrackingDraft] = useState(order.trackingNumber || '');
  const [editingLogistics, setEditingLogistics] = useState(false);

  const [paymentRefDraft, setPaymentRefDraft] = useState(order.paymentReference || '');
  const [codLandmarkDraft, setCodLandmarkDraft] = useState('');
  const [dpDraft, setDpDraft] = useState<number>(order.downPaymentAmount || 50_000);
  const [altSupplierId, setAltSupplierId] = useState<string>('');

  const [checkingOngkir, setCheckingOngkir] = useState(false);
  const [ongkirRates, setOngkirRates] = useState<RajaOngkirServiceRate[]>([]);
  const [ongkirMode, setOngkirMode] = useState<'LIVE' | 'SANDBOX'>('SANDBOX');

  const spec = useMemo(
    () =>
      getStageOperationalControlSpec({
        order,
        stage: inspectedStage,
        allBusinessOrders,
        customer,
        suppliers,
        products,
        purchaseOrders,
      }),
    [order, inspectedStage, allBusinessOrders, customer, suppliers, products, purchaseOrders]
  );

  const lifecycle = useMemo(
    () => getOrderStageLifecycleControls({ order, inspectedStage }),
    [order, inspectedStage]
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
  }, [order.id, inspectedStage, defaultStepIdx]);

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
  }, [
    order.id,
    order.shippingAddress,
    order.shippingProvider,
    order.trackingNumber,
    order.paymentReference,
    order.downPaymentAmount,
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
        spec,
        supplier,
        linkedPo,
      }),
    [order, spec, supplier, linkedPo]
  );

  const isViewingActiveStage = inspectedStage === order.fulfillmentStatus;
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
      const resp = await fetch('/api/logistics/rajaongkir/cost', {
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

  const handleRerunActiveStep = (step: StageWorkflowStep) => {
    if (
      step.status === 'done' &&
      (step.controlType === 'CONFIRM_ORDER_DATA' ||
        step.controlType === 'INPUT_TRACKING' ||
        step.controlType === 'CREATE_PO' ||
        step.controlType === 'CONFIRM_SUPPLIER_PO' ||
        step.controlType === 'MONITOR_PACKING' ||
        step.controlType === 'SETTLE_PAYMENT')
    ) {
      resetWizardStep(order.id, inspectedStage, step.id, step.controlType);
      if (step.controlType === 'CONFIRM_ORDER_DATA') {
        setEditingLogistics(true);
      } else if (step.controlType === 'INPUT_TRACKING') {
        setTrackingDraft('');
      }
      return;
    }
    rerunWizardStep(order.id, inspectedStage, step.id, step.controlType);
    if (step.controlType === 'WA_BUYER_INVOICE') {
      handleQuickWaTrigger('CUSTOMER', 'KIRIM_INVOICE');
    } else if (step.controlType === 'WA_SUPPLIER_STOCK') {
      handleQuickWaTrigger('SUPPLIER', 'TANYA_STOK');
    } else if (step.controlType === 'WA_SEND_PO') {
      handleQuickWaTrigger('SUPPLIER', linkedPo ? 'KIRIM_PO' : 'TANYA_STOK');
    } else if (step.controlType === 'WA_BUYER_STATUS') {
      handleQuickWaTrigger('CUSTOMER', 'KIRIM_STATUS_PESANAN');
    } else if (step.controlType === 'WA_RETENTION') {
      handleQuickWaTrigger('CUSTOMER', 'KIRIM_STATUS_STOK');
    } else if (step.controlType === 'EXCEPTION_COORDINATION') {
      handleQuickWaTrigger('CUSTOMER', 'KIRIM_STATUS_PESANAN');
    }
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

  const renderStepControls = (step: StageWorkflowStep) => {
    if (!isViewingActiveStage) {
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
                  updateOrderLogistics(order.id, {
                    shippingAddress: addressDraft,
                    shippingProvider: courierDraft,
                  });
                  setEditingLogistics(false);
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
        return (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant={step.status === 'done' ? 'ghost' : 'secondary'}
              onClick={() => handleQuickWaTrigger('CUSTOMER', 'KIRIM_INVOICE')}
            >
              <MessageCircle className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
              <span>{step.status === 'done' ? 'Kirim Ulang Invoice (WA)' : 'Kirim Invoice via WA'}</span>
            </Button>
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
        if (step.status === 'done') return null;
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
                  <Button
                    size="sm"
                    onClick={() =>
                      confirmCustomerPaymentClaim(
                        order.id,
                        true,
                        'Mutasi transfer pelanggan diverifikasi & disahkan manual oleh Admin melalui Wizard.'
                      )
                    }
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Sahkan Pembayaran Lunas (Admin)</span>
                  </Button>
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={() =>
                      confirmCustomerPaymentClaim(
                        order.id,
                        false,
                        'Mutasi belum masuk rekening — minta bukti ulang dari pembeli.'
                      )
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
          if (payEval.riskLevel === 'LOW') {
            return (
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    updateOrderPaymentValidation(order.id, {
                      codVerified: true,
                      markPaymentCheckDone: true,
                      note: `COD Risiko Rendah (${payEval.riskScore}/100) disetujui langsung`,
                    })
                  }
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Setujui COD Risiko Rendah</span>
                </Button>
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
                  <input
                    type="text"
                    value={codLandmarkDraft}
                    onChange={(e) => setCodLandmarkDraft(e.target.value)}
                    placeholder="Patokan rumah / warna pagar (opsional)..."
                    aria-label="Catatan patokan alamat COD"
                    className="flex-1 min-w-[200px] px-2.5 py-1.5 text-xs rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                  />
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => handleQuickWaTrigger('CUSTOMER', 'KONFIRMASI_COD')}
                  >
                    <MessageCircle className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                    <span>Konfirmasi COD (WA)</span>
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() =>
                      updateOrderPaymentValidation(order.id, {
                        codVerified: true,
                        markPaymentCheckDone: true,
                        shippingAddressNote: codLandmarkDraft,
                        note: codLandmarkDraft.trim()
                          ? `COD Sedang terkonfirmasi WA · Patokan: ${codLandmarkDraft.trim()}`
                          : 'COD Risiko Sedang terkonfirmasi WA SIAP TERIMA',
                      })
                    }
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Tandai WA OK &amp; Loloskan COD</span>
                  </Button>
                </div>
              </div>
            );
          }

          return (
            <div className="space-y-2 pt-1">
              <div className="flex flex-wrap items-center gap-2">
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
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => handleQuickWaTrigger('CUSTOMER', 'KONFIRMASI_COD')}
                >
                  <MessageCircle className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                  <span>Minta DP via WA</span>
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={dpDraft <= 0}
                  onClick={() =>
                    updateOrderPaymentValidation(order.id, {
                      paymentStatus: 'PARTIAL',
                      downPaymentAmount: dpDraft,
                      codVerified: true,
                      markPaymentCheckDone: true,
                      note: `DP keamanan COD ${formatIDR(dpDraft)} tercatat`,
                    })
                  }
                >
                  <Wallet className="w-3.5 h-3.5" />
                  <span>Catat DP &amp; Loloskan</span>
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() =>
                    updateOrderPaymentValidation(order.id, {
                      paymentStatus: 'PAID',
                      paymentMethod: 'QRIS_EWALLET',
                      paymentReference: `SWITCH-QRIS-${order.orderNumber.slice(-4)}`,
                      markPaymentCheckDone: true,
                      note: 'Dialihkan dari COD Risiko Tinggi ke lunas QRIS',
                    })
                  }
                >
                  <span>Alihkan Lunas Non-COD</span>
                </Button>
              </div>
            </div>
          );
        }

        if (payEval.paymentPath === 'MANUAL_TRANSFER') {
          if (order.paymentStatus === 'PAID' && payAudit?.autoPassed) {
            return (
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => executeVerificationProcess(order.id, 'payment')}
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Sahkan Bukti Pembayaran</span>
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
                  onClick={() =>
                    updateOrderPaymentValidation(order.id, {
                      paymentStatus: 'PAID',
                      paymentMethod: 'TRANSFER_BANK',
                      paymentReference:
                        paymentRefDraft.trim() || `MUT-${order.orderNumber.slice(-4)}`,
                      markPaymentCheckDone: true,
                      note: `Mutasi bank cocok (${paymentRefDraft.trim() || `MUT-${order.orderNumber.slice(-4)}`})`,
                    })
                  }
                >
                  <Wallet className="w-3.5 h-3.5" />
                  <span>Cocokkan Mutasi &amp; Lunas</span>
                </Button>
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

        return (
          <div className="flex flex-wrap items-center gap-2">
            {order.paymentStatus === 'PAID' && payAudit?.autoPassed ? (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => executeVerificationProcess(order.id, 'payment')}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Sahkan Callback Gateway</span>
              </Button>
            ) : (
              <>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    updateOrderPaymentValidation(order.id, {
                      paymentStatus: 'PAID',
                      paymentReference:
                        order.paymentReference || `GW-${order.orderNumber.slice(-4)}`,
                      markPaymentCheckDone: true,
                      note: 'Pembayaran gateway / escrow dikonfirmasi lunas',
                    })
                  }
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Konfirmasi Dana Lunas</span>
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => handleQuickWaTrigger('CUSTOMER', 'MINTA_BUKTI_BAYAR')}
                >
                  <MessageCircle className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                  <span>Minta Bukti Bayar (WA)</span>
                </Button>
              </>
            )}
          </div>
        );
      }

      case 'AUDIT_DUPLICATE_CUSTOMER': {
        if (step.status === 'done') return null;
        const dupAudit = auditByKey.get('duplicate_customer');
        return (
          <div className="flex flex-wrap items-center gap-2">
            {dupAudit?.autoPassed ? (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => executeVerificationProcess(order.id, 'duplicate_customer')}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Jalankan Audit Pelanggan</span>
              </Button>
            ) : (
              <>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => handleQuickWaTrigger('CUSTOMER', 'KONFIRMASI_COD')}
                >
                  <MessageCircle className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                  <span>Klarifikasi Pembeli (WA)</span>
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    executeVerificationProcess(order.id, 'duplicate_customer', {
                      explicitEvidenceRef: `WA-CLR-${order.orderNumber.slice(-4)}`,
                      explicitSummary:
                        'Pembeli telah diklarifikasi dan dikonfirmasi bukan duplikat bermasalah.',
                    })
                  }
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Sahkan Hasil Klarifikasi</span>
                </Button>
              </>
            )}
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

            {step.status !== 'done' && !addrAudit?.autoPassed ? (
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
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={addressDraft.trim().length < 12 || courierDraft.trim().length < 2}
                  onClick={() =>
                    updateOrderLogistics(order.id, {
                      shippingAddress: addressDraft,
                      shippingProvider: courierDraft,
                    })
                  }
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Simpan Alamat &amp; Kurir</span>
                </Button>
              </div>
            ) : step.status !== 'done' ? (
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => executeVerificationProcess(order.id, 'address_courier')}
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Jalankan Audit Alamat &amp; Kurir</span>
                </Button>
              </div>
            ) : null}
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
                        onClick={() => switchOrderSupplier(order.id, altSupplierId)}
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
                      onAdvanceStatus(
                        order.id,
                        'CANCELLED',
                        'Dibatalkan karena stok supplier tidak tersedia'
                      )
                    }
                  >
                    <span>Batalkan Pesanan</span>
                  </Button>
                </div>
              </div>
            )}

            {stockStatus === 'STOCK_READY' && step.status === 'done' && (
              <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-[11px] text-emerald-700 dark:text-emerald-300">
                Konfirmasi READY diterima dari supplier ({order.stockCheckAvailableQty ?? 'stok cukup'} unit). Langkah verifikasi stok sudah terpenuhi.
              </div>
            )}

            {step.status !== 'done' && (
              <div className="flex flex-wrap items-center gap-2">
                {stockAudit?.autoPassed && stockStatus !== 'WAITING_SUPPLIER' && (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => executeVerificationProcess(order.id, 'supplier_stock')}
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>Audit Stok Katalog</span>
                  </Button>
                )}
                {stockStatus === 'WAITING_SUPPLIER' && (
                  <Button
                    size="sm"
                    variant="secondary"
                    data-testid="confirm-supplier-stock-manual-btn"
                    onClick={() =>
                      executeVerificationProcess(order.id, 'supplier_stock', {
                        explicitMethod: 'WA_SUPPLIER_STOCK',
                        explicitEvidenceRef: `WA-SUP-${order.orderNumber.slice(-4)}`,
                        explicitSummary: `Stok dikonfirmasi READY dari ${supplier?.name || 'supplier'} oleh operator.`,
                      })
                    }
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                    <span>Konfirmasi Supplier Ready (Manual)</span>
                  </Button>
                )}
                <Button
                  size="sm"
                  variant={stockAudit?.autoPassed ? 'ghost' : 'secondary'}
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
            )}
          </div>
        );
      }

      case 'AUDIT_MARGIN': {
        if (step.status === 'done') return null;
        const marginAudit = auditByKey.get('margin');
        return (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="secondary"
              disabled={!marginAudit?.autoPassed}
              onClick={() => executeVerificationProcess(order.id, 'margin')}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Jalankan Audit Margin</span>
            </Button>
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
                onClick={() => onGeneratePo(primarySupplierId, [order.id])}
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
                onClick={() => onGeneratePo(primarySupplierId, [order.id])}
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
        return (
          <div className="flex flex-wrap items-center gap-2">
            {linkedPo && !linkedPo.supplierConfirmedAt && (
              <Button
                size="sm"
                variant="secondary"
                onClick={() =>
                  updatePurchaseOrderStatus(
                    linkedPo.id,
                    'CONFIRMED',
                    linkedPo.totalActualCost
                  )
                }
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Konfirmasi PO Diterima Supplier</span>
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
        return (
          <div className="flex flex-wrap items-center gap-2">
            {linkedPo &&
              linkedPo.status !== 'PROCESSING' &&
              linkedPo.status !== 'SHIPPED' && (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    updatePurchaseOrderStatus(
                      linkedPo.id,
                      'PROCESSING',
                      linkedPo.totalActualCost
                    )
                  }
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Tandai Sedang Dikemas</span>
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
                {inspectedStage === 'READY TO SHIP' || inspectedStage === 'SHIPPED'
                  ? 'Kirim Info Resi ke Pembeli (WA)'
                  : inspectedStage === 'DELIVERED'
                    ? 'Konfirmasi Paket Diterima (WA)'
                    : 'Kabari Status ke Pembeli (WA)'}
              </span>
            </Button>
            {(inspectedStage === 'DELIVERED' || inspectedStage === 'SHIPPED') && (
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
                onClick={() =>
                  updateOrderLogistics(order.id, {
                    shippingProvider: courierDraft,
                    trackingNumber: trackingDraft.trim(),
                  })
                }
              >
                <Save className="w-3.5 h-3.5" />
                <span>Simpan Resi</span>
              </Button>
              {inspectedStage === 'READY TO SHIP' && (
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
        return (
          <div className="flex flex-wrap items-center gap-2">
            {order.paymentStatus !== 'PAID' && (
              <Button
                size="sm"
                variant="secondary"
                onClick={() =>
                  updateOrderPaymentValidation(order.id, {
                    paymentStatus: 'PAID',
                    markPaymentCheckDone: true,
                    note: 'Pelunasan / settlement dana pesanan dikonfirmasi',
                  })
                }
              >
                <Wallet className="w-3.5 h-3.5" />
                <span>Konfirmasi Dana Lunas</span>
              </Button>
            )}
            {inspectedStage === 'COMPLETED' && (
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

        return (
          <div className="space-y-3 pt-1">
            {renderStageSummaryCard()}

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
                      if (
                        primaryNext === 'SHIPPED' &&
                        linkedPo &&
                        linkedPo.status !== 'SHIPPED' &&
                        (order.trackingNumber || trackingDraft.trim())
                      ) {
                        updatePurchaseOrderStatus(
                          linkedPo.id,
                          'SHIPPED',
                          linkedPo.totalActualCost,
                          (order.trackingNumber || trackingDraft).trim(),
                          courierDraft || order.shippingProvider
                        );
                        return;
                      }
                      onAdvanceStatus(
                        order.id,
                        primaryNext,
                        `Diproses dari Wizard tahap ${spec.stageLabel}`,
                        trackingDraft.trim() || undefined
                      );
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
                        onAdvanceStatus(
                          order.id,
                          altStatus,
                          `Diubah ke ${ORDER_STATUS_META[altStatus].label} dari Wizard tahap ${spec.stageLabel}`
                        )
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
      className="p-4 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4"
      data-testid="order-stage-control-panel"
    >
      {/* Wizard Stage Header */}
      <div className="pb-3 border-b border-slate-200 dark:border-slate-800 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-semibold text-slate-900 dark:text-white">
              Wizard Kontrol Tahap: {spec.stageLabel}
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
            {!isViewingActiveStage && (
              <span className="text-[11px] font-medium text-amber-600 dark:text-amber-400">
                · Pratinjau (Status Aktif: {ORDER_STATUS_META[order.fulfillmentStatus].label})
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

        {/* Wizard Step Progress Bar */}
        <div className="w-full h-1.5 rounded-sm bg-slate-200 dark:bg-slate-800 overflow-hidden">
          <div
            className="h-full bg-blue-600 transition-all duration-200"
            style={{ width: `${stepProgressPct}%` }}
          />
        </div>
      </div>

      {/* Per-Stage Progress Rerun / Rollback / Cancel / Wizard Reset Bar */}
      <StageLifecycleActionBar
        order={order}
        inspectedStage={inspectedStage}
        lifecycle={lifecycle}
        onRollbackStage={(targetStage, rerun) =>
          rollbackOrderStage(order.id, targetStage, { rerun })
        }
        onRerunStageWizard={(stage) => rerunOrderStageWizard(order.id, stage)}
        onResetStageWizard={(stage) => resetOrderStageWizard(order.id, stage)}
        onCancelOrderStage={() => cancelOrderStage(order.id)}
      />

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
              <div className="text-[11px] font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                {step.title}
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
          className={`p-4 rounded-lg border space-y-3 ${
            activeStep.status === 'done'
              ? 'bg-emerald-500/5 border-emerald-500/30'
              : activeStep.status === 'blocked'
                ? 'bg-rose-500/5 border-rose-500/30'
                : 'bg-white dark:bg-slate-950 border-blue-500/40'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="font-mono text-xs font-bold text-blue-600 dark:text-blue-400">
                LANGKAH {activeStep.stepNumber}/{totalSteps}
              </span>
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

          {isViewingActiveStage ? (
            <div className="space-y-2.5">
              {renderStepControls(activeStep)}
              {safeStepIdx === totalSteps - 1 &&
                activeStep.controlType !== 'ADVANCE_STAGE' &&
                renderStageSummaryCard()}
              {activeStep.controlType !== 'ADVANCE_STAGE' &&
                (canResetWizardStep(order, activeStep) ||
                  canRerunWizardStep(order, activeStep)) && (
                  <div
                    data-testid={`step-lifecycle-actions-${activeStep.controlType}`}
                    className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-800"
                  >
                    {canRerunWizardStep(order, activeStep) && (
                      <Button
                        size="sm"
                        variant="ghost"
                        data-testid={`rerun-step-${activeStep.controlType}`}
                        onClick={() => handleRerunActiveStep(activeStep)}
                      >
                        <Play className="w-3 h-3 text-blue-500" />
                        <span>Jalankan Ulang Langkah</span>
                      </Button>
                    )}
                    {canResetWizardStep(order, activeStep) && (
                      <Button
                        size="sm"
                        variant="ghost"
                        data-testid={`reset-step-${activeStep.controlType}`}
                        className="text-amber-600 dark:text-amber-400 hover:bg-amber-500/10"
                        onClick={() =>
                          resetWizardStep(
                            order.id,
                            inspectedStage,
                            activeStep.id,
                            activeStep.controlType
                          )
                        }
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Atur Ulang / Batalkan Langkah</span>
                      </Button>
                    )}
                  </div>
                )}
            </div>
          ) : (
            <div className="space-y-2.5">
              {safeStepIdx === totalSteps - 1 && renderStageSummaryCard()}
              <div className="text-[11px] text-slate-400">
                {lifecycle.canRollbackToInspectedStage
                  ? `Mode pratinjau tahap — gunakan tombol "Atur Ulang ke Tahap ${ORDER_STATUS_META[inspectedStage].label}" atau "Jalankan Ulang Progress dari Tahap Ini" di atas untuk mengaktifkan kembali langkah tahap ini.`
                  : `Mode pratinjau tahap — pilih node tahap aktif (${ORDER_STATUS_META[order.fulfillmentStatus].label}) pada diagram di atas untuk menjalankan aksi langkah ini.`}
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
                Selesaikan langkah ini hingga berstatus selesai (done) sebelum lanjut ke langkah berikutnya — tidak ada langkah yang dapat dilewati.
              </span>
            </div>
          )}

          {/* Wizard Navigation Footer */}
          <div className="pt-3 border-t border-slate-200/80 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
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
