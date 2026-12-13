import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  ClipboardCopy,
  GitBranch,
  ListChecks,
  Lock,
  MessageCircle,
  Play,
  Plus,
  Search,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Wallet,
} from 'lucide-react';
import { useAppStore } from '../stores/useAppStore';
import { requestConfirm } from '../stores/useConfirmStore';
import {
  ChannelType,
  Customer,
  Order,
  OrderPaymentMethod,
} from '../types/domain';
import { formatDateID, formatIDR, formatPercent, ORDER_STATUS_META } from '../utils/formatters';
import { formatCustomerSegmentLabel, formatPaymentStatusLabel } from '../utils/processFlow';
import { getRolePermissions } from '../utils/rbac';
import {
  calculateCodPortfolioMetrics,
  COD_RISK_LEVEL_META,
  evaluateOrderPaymentCodRisk,
  evaluatePaymentAndCodRisk,
  FLOW_NODES,
  FlowNodeId,
  PAYMENT_COD_SOP_MATRIX,
  PAYMENT_METHOD_LIST,
  PAYMENT_METHOD_META,
  PaymentAndCodRiskEvaluation,
} from '../utils/paymentCodRisk';
import {
  DEFAULT_PAYMENT_AUTOMATION_CONFIG,
  mapFlowNodeToProcessKey,
  planBatchPaymentAutomation,
  VerificationProcessKey,
} from '../utils/paymentValidationAutomation';
import {
  WhatsAppQuickLaunchContext,
  WhatsAppQuickModal,
} from '../components/communication/WhatsAppQuickModal';
import { PaymentCodFlowDiagram } from '../components/orders/PaymentCodFlowDiagram';
import { ProcessVerificationWorkbench } from '../components/orders/ProcessVerificationWorkbench';
import {
  Accordion,
  Button,
  EmptyState,
  Modal,
  OrderStatusText,
  SectionHeader,
  Surface,
} from '../components/ui/Primitives';

type PageTab = 'flowchart' | 'process-verify' | 'queue' | 'simulator' | 'sop';
type QueueFilter =
  | 'NEEDS_ACTION'
  | 'COD_HIGH'
  | 'COD_MEDIUM'
  | 'MANUAL_TRANSFER'
  | 'COD_SETTLEMENT'
  | 'ALL';

export function PaymentCodRiskPage() {
  const activeBusinessId = useAppStore((s) => s.activeBusinessId);
  const orders = useAppStore((s) => s.orders);
  const customers = useAppStore((s) => s.customers);
  const suppliers = useAppStore((s) => s.suppliers);
  const products = useAppStore((s) => s.products);
  const paymentAutomation = useAppStore((s) => s.paymentAutomation) ?? DEFAULT_PAYMENT_AUTOMATION_CONFIG;
  const automationLogs = useAppStore((s) => s.automationLogs) ?? [];
  const advanceOrderStatus = useAppStore((s) => s.advanceOrderStatus);
  const updateOrderPaymentValidation = useAppStore((s) => s.updateOrderPaymentValidation);
  const confirmCustomerPaymentClaim = useAppStore((s) => s.confirmCustomerPaymentClaim);
  const updatePaymentAutomationConfig = useAppStore((s) => s.updatePaymentAutomationConfig);
  const runPaymentAutomationBatch = useAppStore((s) => s.runPaymentAutomationBatch);
  const setSelectedOrderId = useAppStore((s) => s.setSelectedOrderId);
  const setSelectedProgressOrderId = useAppStore((s) => s.setSelectedProgressOrderId);
  const setActivePage = useAppStore((s) => s.setActivePage);
  const setQuickCreateOrderOpen = useAppStore((s) => s.setQuickCreateOrderOpen);
  const pushToast = useAppStore((s) => s.pushToast);
  const activeRole = useAppStore((s) => s.activeRole);
  const uxMode = useAppStore((s) => s.uxMode);

  const perms = getRolePermissions(activeRole);
  const [tab, setTab] = useState<PageTab>('queue');
  const [showAutomationRules, setShowAutomationRules] = useState(false);
  const [selectedNodeId, setSelectedNodeId] = useState<FlowNodeId>('cod_scoring');
  const [activeProcessKey, setActiveProcessKey] = useState<VerificationProcessKey>('manual_mutation');
  const [tracedOrderId, setTracedOrderId] = useState<string>('');
  const [queueFilter, setQueueFilter] = useState<QueueFilter>('NEEDS_ACTION');
  const [search, setSearch] = useState('');
  const [auditOrderId, setAuditOrderId] = useState<string | null>(null);
  const [dpDraft, setDpDraft] = useState<number>(50_000);
  const [paymentRefDraft, setPaymentRefDraft] = useState('');
  const [waModalCtx, setWaModalCtx] = useState<WhatsAppQuickLaunchContext | null>(null);

  // Simulator state
  const [simMethod, setSimMethod] = useState<OrderPaymentMethod>('COD');
  const [simOrderValue, setSimOrderValue] = useState<number>(520_000);
  const [simShippingFee, setSimShippingFee] = useState<number>(20_000);
  const [simAdCost, setSimAdCost] = useState<number>(18_000);
  const [simSegment, setSimSegment] = useState<Customer['segment']>('NEW');
  const [simChannel, setSimChannel] = useState<ChannelType>('WhatsApp');
  const [simAddressMode, setSimAddressMode] = useState<'COMPLETE' | 'SHORT' | 'MINIMAL'>('SHORT');
  const [simComplaints, setSimComplaints] = useState<number>(0);
  const [simPastReturns, setSimPastReturns] = useState<number>(0);
  const [simDuplicate, setSimDuplicate] = useState<boolean>(false);
  const [simCourier, setSimCourier] = useState<string>('J&T Express');

  const bizOrders = useMemo(
    () => orders.filter((o) => o.businessId === activeBusinessId),
    [orders, activeBusinessId]
  );
  const bizCustomers = useMemo(
    () => customers.filter((c) => c.businessId === activeBusinessId),
    [customers, activeBusinessId]
  );
  const bizSuppliers = useMemo(
    () => suppliers.filter((s) => s.businessId === activeBusinessId),
    [suppliers, activeBusinessId]
  );
  const bizProducts = useMemo(
    () => products.filter((p) => p.businessId === activeBusinessId),
    [products, activeBusinessId]
  );
  const bizAutoLogs = useMemo(
    () => automationLogs.filter((l) => l.businessId === activeBusinessId),
    [automationLogs, activeBusinessId]
  );
  const plannedAutomationCount = useMemo(
    () =>
      planBatchPaymentAutomation({
        orders: bizOrders,
        customers: bizCustomers,
        suppliers: bizSuppliers,
        products: bizProducts,
        config: paymentAutomation,
      }).length,
    [bizOrders, bizCustomers, bizSuppliers, bizProducts, paymentAutomation]
  );

  const customerMap = useMemo(
    () => new Map(bizCustomers.map((c) => [c.id, c])),
    [bizCustomers]
  );

  const evaluationMap = useMemo(() => {
    const map = new Map<string, PaymentAndCodRiskEvaluation>();
    for (const order of bizOrders) {
      map.set(
        order.id,
        evaluateOrderPaymentCodRisk({
          order,
          allBusinessOrders: bizOrders,
          customer: customerMap.get(order.customerId),
        })
      );
    }
    return map;
  }, [bizOrders, customerMap]);

  const metrics = useMemo(
    () => calculateCodPortfolioMetrics(bizOrders, evaluationMap),
    [bizOrders, evaluationMap]
  );

  const nodeOrderCounts = useMemo(() => {
    const counts = {} as Record<FlowNodeId, number>;
    for (const n of FLOW_NODES) counts[n.id] = 0;
    for (const order of bizOrders) {
      const ev = evaluationMap.get(order.id);
      if (ev) {
        counts[ev.flowNodeId] = (counts[ev.flowNodeId] || 0) + 1;
      }
    }
    return counts;
  }, [bizOrders, evaluationMap]);

  const tracedOrder = useMemo(
    () => bizOrders.find((o) => o.id === tracedOrderId) || null,
    [bizOrders, tracedOrderId]
  );
  const tracedEval = tracedOrder ? evaluationMap.get(tracedOrder.id) || null : null;

  const selectedNodeSpec = useMemo(
    () => FLOW_NODES.find((n) => n.id === selectedNodeId) || FLOW_NODES[0],
    [selectedNodeId]
  );

  const ordersAtSelectedNode = useMemo(
    () =>
      bizOrders.filter((o) => evaluationMap.get(o.id)?.flowNodeId === selectedNodeId),
    [bizOrders, evaluationMap, selectedNodeId]
  );

  const prePoValidationCount = useMemo(
    () =>
      bizOrders.filter((o) => {
        if (o.paymentClaimStatus === 'CLAIMED_PENDING_ADMIN' && o.paymentStatus !== 'PAID') {
          return true;
        }
        if (o.fulfillmentStatus === 'VERIFICATION') return true;
        if (o.fulfillmentStatus === 'NEW') {
          return o.paymentMethod === 'COD' ? !o.codVerifiedAt : o.paymentStatus !== 'PAID';
        }
        return false;
      }).length,
    [bizOrders]
  );

  const filteredQueueOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return bizOrders
      .filter((o) => {
        const ev = evaluationMap.get(o.id);
        if (!ev) return false;
        const isPrePoStage = o.fulfillmentStatus === 'NEW' || o.fulfillmentStatus === 'VERIFICATION';
        const isAiClaimPending =
          o.paymentClaimStatus === 'CLAIMED_PENDING_ADMIN' && o.paymentStatus !== 'PAID';

        if (queueFilter === 'NEEDS_ACTION') {
          const needsVal =
            isAiClaimPending ||
            o.fulfillmentStatus === 'VERIFICATION' ||
            (o.fulfillmentStatus === 'NEW' &&
              (o.paymentMethod === 'COD' ? !o.codVerifiedAt : o.paymentStatus !== 'PAID'));
          if (!needsVal) return false;
        } else if (queueFilter === 'COD_HIGH') {
          if (!isPrePoStage || ev.paymentMethod !== 'COD' || ev.riskLevel !== 'HIGH') return false;
        } else if (queueFilter === 'COD_MEDIUM') {
          if (!isPrePoStage || ev.paymentMethod !== 'COD' || ev.riskLevel !== 'MEDIUM') return false;
        } else if (queueFilter === 'MANUAL_TRANSFER') {
          if (!isAiClaimPending && (ev.paymentMethod !== 'TRANSFER_BANK' || o.paymentStatus === 'PAID')) {
            return false;
          }
        } else if (queueFilter === 'COD_SETTLEMENT') {
          if (
            ev.paymentMethod !== 'COD' ||
            o.paymentStatus === 'PAID' ||
            (o.fulfillmentStatus !== 'SHIPPED' &&
              o.fulfillmentStatus !== 'DELIVERED' &&
              o.fulfillmentStatus !== 'FAILED DELIVERY')
          ) {
            return false;
          }
        }

        if (!q) return true;
        return (
          o.orderNumber.toLowerCase().includes(q) ||
          o.customerName.toLowerCase().includes(q) ||
          o.shippingAddress.toLowerCase().includes(q) ||
          PAYMENT_METHOD_META[ev.paymentMethod].label.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const ea = evaluationMap.get(a.id)?.riskScore ?? 0;
        const eb = evaluationMap.get(b.id)?.riskScore ?? 0;
        return eb - ea;
      });
  }, [bizOrders, evaluationMap, queueFilter, search]);

  const auditOrder = useMemo(
    () => bizOrders.find((o) => o.id === auditOrderId) || null,
    [bizOrders, auditOrderId]
  );
  const auditEval = auditOrder ? evaluationMap.get(auditOrder.id) || null : null;
  const auditCustomer = auditOrder ? customerMap.get(auditOrder.customerId) : undefined;

  const simAddressText =
    simAddressMode === 'COMPLETE'
      ? 'Jl. Kemang Selatan VIII No. 14, RT 04 RW 02, Kec. Mampang Prapatan, Jakarta Selatan 12730'
      : simAddressMode === 'SHORT'
        ? 'Griya Indah, Bekasi'
        : 'Dekat pasar';

  const simEval = useMemo(
    () =>
      evaluatePaymentAndCodRisk({
        paymentMethod: simMethod,
        paymentStatus: simMethod === 'COD' ? 'UNPAID' : 'PENDING',
        totalOrderValue: simOrderValue,
        shippingFeeCharged: simShippingFee,
        adCostAttributed: simAdCost,
        channelType: simChannel,
        customerSegment: simSegment,
        unresolvedComplaintsCount: simComplaints,
        pastReturnedOrdersCount: simPastReturns,
        shippingAddress: simAddressText,
        shippingProvider: simCourier,
        isDuplicate24h: simDuplicate,
        orderNumber: 'ORD-SIMULASI-01',
        customerName: 'Calon Pembeli',
        productSummary: 'Paket Produk Simulasi',
      }),
    [
      simMethod,
      simOrderValue,
      simShippingFee,
      simAdCost,
      simChannel,
      simSegment,
      simComplaints,
      simPastReturns,
      simAddressText,
      simCourier,
      simDuplicate,
    ]
  );

  const copyScript = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      pushToast({
        title: 'Template WhatsApp Disalin',
        description: 'Siap ditempel ke WhatsApp pelanggan untuk konfirmasi.',
        variant: 'success',
      });
    } catch {
      pushToast({
        title: 'Salin Manual',
        description: 'Gunakan Ctrl+C / Cmd+C pada kotak teks skrip konfirmasi.',
        variant: 'info',
      });
    }
  };

  const applySimPreset = (preset: 'SAFE_COD' | 'RISKY_COD' | 'MANUAL_TRANSFER') => {
    if (preset === 'SAFE_COD') {
      setSimMethod('COD');
      setSimOrderValue(185_000);
      setSimShippingFee(15_000);
      setSimAdCost(12_000);
      setSimSegment('REPEAT');
      setSimChannel('Shopee');
      setSimAddressMode('COMPLETE');
      setSimComplaints(0);
      setSimPastReturns(0);
      setSimDuplicate(false);
    } else if (preset === 'RISKY_COD') {
      setSimMethod('COD');
      setSimOrderValue(640_000);
      setSimShippingFee(24_000);
      setSimAdCost(25_000);
      setSimSegment('AT_RISK');
      setSimChannel('WhatsApp');
      setSimAddressMode('MINIMAL');
      setSimComplaints(1);
      setSimPastReturns(1);
      setSimDuplicate(true);
    } else {
      setSimMethod('TRANSFER_BANK');
      setSimOrderValue(320_000);
      setSimShippingFee(16_000);
      setSimAdCost(15_000);
      setSimSegment('NEW');
      setSimChannel('WhatsApp');
      setSimAddressMode('COMPLETE');
      setSimComplaints(0);
      setSimPastReturns(0);
      setSimDuplicate(false);
    }
  };

  const openAuditModal = (order: Order) => {
    const ev = evaluationMap.get(order.id);
    setAuditOrderId(order.id);
    setDpDraft(order.downPaymentAmount || ev?.recommendedDpAmount || 50_000);
    setPaymentRefDraft(order.paymentReference || '');
  };

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">
            2. Cek Pembayaran &amp; Risiko COD
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Validasi pembayaran transfer atau risiko COD sebelum membuat PO ke supplier.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {uxMode === 'advanced' && perms.canReconcileMutations && (
            <Button variant="secondary" size="sm" onClick={() => setActivePage('finance')}>
              <span>Rekonsiliasi Mutasi</span>
            </Button>
          )}
          <Button variant="secondary" size="sm" onClick={() => setActivePage('fulfillment')}>
            <span>Lanjut ke 3. Pesan ke Supplier (PO)</span>
          </Button>
          <Button size="sm" onClick={() => setQuickCreateOrderOpen(true)}>
            <Plus className="w-3.5 h-3.5" />
            <span>Buat Pesanan</span>
          </Button>
        </div>
      </div>

      {/* Ringkasan KPI & Kontrol Otomasi (Ringkas di Mode Simpel) */}
      <Accordion
        key={`pay-summary-${uxMode}`}
        defaultOpen={uxMode === 'advanced'}
        title="Ringkasan Validasi, Risiko COD & Otomasi"
        meta={`${metrics.pendingValidationCount} perlu cek · ${metrics.highRiskCodCount} COD risiko tinggi · RTS ${formatPercent(metrics.codRtsRatePercent)}`}
        action={
          <Button
            size="sm"
            onClick={() =>
              requestConfirm({
                title: 'Jalankan Otomasi Validasi Pembayaran',
                message: `Proses ${plannedAutomationCount} pesanan secara otomatis sesuai aturan pengecekan pembayaran & risiko COD aktif?`,
                confirmLabel: `Ya, Jalankan (${plannedAutomationCount})`,
                onConfirm: () => runPaymentAutomationBatch(),
              })
            }
            disabled={plannedAutomationCount === 0}
          >
            <Play className="w-3.5 h-3.5" />
            <span>Jalankan Otomasi ({plannedAutomationCount})</span>
          </Button>
        }
      >
        <div className="space-y-4">
          {/* KPI Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        <Surface className="p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Menunggu Validasi Bayar
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums mt-1 text-slate-900 dark:text-white">
            {metrics.pendingValidationCount} order
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
            {metrics.manualTransferPendingCount} transfer cek mutasi ·{' '}
            {metrics.activeCodCount} COD aktif
          </div>
        </Surface>

        <Surface className="p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Nilai Tagihan COD Berjalan
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums mt-1 text-amber-600 dark:text-amber-400">
            {formatIDR(metrics.activeCodValue)}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
            {metrics.activeCodCount} pengiriman belum settled ke kas
          </div>
        </Surface>

        <Surface className="p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            COD Risiko Tinggi & Sedang
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums mt-1 text-red-600 dark:text-red-400">
            {metrics.highRiskCodCount} tinggi
            <span className="text-sm font-normal text-slate-500 dark:text-slate-400">
              {' '}
              · {metrics.mediumRiskCodCount} sedang
            </span>
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
            Estimasi eksposur RTS: {formatIDR(metrics.totalEstimatedRtsExposure)}
          </div>
        </Surface>

        <Surface className="p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Rasio RTS COD Historis
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums mt-1 text-slate-900 dark:text-white">
            {formatPercent(metrics.codRtsRatePercent)}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
            Target sehat &lt; 8,0% melalui pre-screening WA/DP
          </div>
        </Surface>
      </div>

      {/* Automation Engine Control Strip (Compact by default) */}
      <Surface className="p-3.5 space-y-2.5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <Bot className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Pengecekan Otomatis Pembayaran &amp; Filter COD
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                Loloskan otomatis order prepaid lunas &amp; COD risiko rendah, sambil menahan COD risiko tinggi.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <label className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={paymentAutomation.enabledOnOrderCreate}
                onChange={(e) => {
                  const next = e.target.checked;
                  requestConfirm({
                    title: 'Ubah Aturan Otomasi Order Masuk',
                    message: `${next ? 'Aktifkan' : 'Nonaktifkan'} evaluasi pembayaran & COD otomatis saat pesanan masuk?`,
                    confirmLabel: next ? 'Ya, Aktifkan' : 'Ya, Nonaktifkan',
                    onConfirm: () => updatePaymentAutomationConfig({ enabledOnOrderCreate: next }),
                  });
                }}
                className="w-3.5 h-3.5 rounded border-slate-300 text-blue-600"
              />
              <span>Otomatis Saat Order Masuk</span>
            </label>
            <Button
              size="sm"
              variant="secondary"
              aria-expanded={showAutomationRules}
              onClick={() => setShowAutomationRules((v) => !v)}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>{showAutomationRules ? 'Tutup Aturan' : 'Atur Aturan'}</span>
            </Button>
            <Button
              size="sm"
              onClick={() =>
                requestConfirm({
                  title: 'Jalankan Otomasi Validasi Pembayaran',
                  message: `Proses ${plannedAutomationCount} pesanan secara otomatis sesuai aturan pengecekan pembayaran & risiko COD aktif?`,
                  confirmLabel: `Ya, Jalankan (${plannedAutomationCount})`,
                  onConfirm: () => runPaymentAutomationBatch(),
                })
              }
              disabled={plannedAutomationCount === 0}
            >
              <Play className="w-3.5 h-3.5" />
              <span>Jalankan Otomasi ({plannedAutomationCount})</span>
            </Button>
          </div>
        </div>

        {showAutomationRules && (
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2 text-xs pt-2 border-t border-slate-100 dark:border-slate-800">
            <label className="flex items-center gap-2 cursor-pointer py-1">
              <input
                type="checkbox"
                checked={paymentAutomation.autoVerifyPaidPrepaid}
                onChange={(e) => {
                  const next = e.target.checked;
                  requestConfirm({
                    title: 'Ubah Aturan Loloskan Otomatis Prepaid',
                    message: `${next ? 'Aktifkan' : 'Nonaktifkan'} pelolosan otomatis pesanan Escrow / VA / QRIS lunas?`,
                    confirmLabel: next ? 'Ya, Aktifkan' : 'Ya, Nonaktifkan',
                    onConfirm: () => updatePaymentAutomationConfig({ autoVerifyPaidPrepaid: next }),
                  });
                }}
                className="w-4 h-4 rounded border-slate-300 text-blue-600 shrink-0"
              />
              <span className="text-slate-700 dark:text-slate-300">
                Loloskan otomatis Escrow / VA / QRIS lunas
              </span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer py-1">
              <input
                type="checkbox"
                checked={paymentAutomation.autoApproveLowRiskCod}
                onChange={(e) => {
                  const next = e.target.checked;
                  requestConfirm({
                    title: 'Ubah Aturan Persetujuan COD Rendah',
                    message: `${next ? 'Aktifkan' : 'Nonaktifkan'} persetujuan otomatis pesanan COD risiko rendah (0–29)?`,
                    confirmLabel: next ? 'Ya, Aktifkan' : 'Ya, Nonaktifkan',
                    onConfirm: () => updatePaymentAutomationConfig({ autoApproveLowRiskCod: next }),
                  });
                }}
                className="w-4 h-4 rounded border-slate-300 text-blue-600 shrink-0"
              />
              <span className="text-slate-700 dark:text-slate-300">
                Setujui otomatis COD risiko rendah (0–29)
              </span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer py-1">
              <input
                type="checkbox"
                checked={paymentAutomation.autoHoldHighRiskCod}
                onChange={(e) => {
                  const next = e.target.checked;
                  requestConfirm({
                    title: 'Ubah Aturan Penahanan COD Tinggi',
                    message: `${next ? 'Aktifkan' : 'Nonaktifkan'} penahanan otomatis pesanan COD risiko tinggi (≥ 60)?`,
                    confirmLabel: next ? 'Ya, Aktifkan' : 'Ya, Nonaktifkan',
                    onConfirm: () => updatePaymentAutomationConfig({ autoHoldHighRiskCod: next }),
                  });
                }}
                className="w-4 h-4 rounded border-slate-300 text-blue-600 shrink-0"
              />
              <span className="text-slate-700 dark:text-slate-300">
                Tahan otomatis COD risiko tinggi (≥ 60)
              </span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer py-1">
              <input
                type="checkbox"
                checked={paymentAutomation.autoCancelExpiredHold24h}
                onChange={(e) => {
                  const next = e.target.checked;
                  requestConfirm({
                    title: 'Ubah Aturan Pembatalan Otomatis > 24 Jam',
                    message: `${next ? 'Aktifkan' : 'Nonaktifkan'} pembatalan aman otomatis untuk order belum bayar lebih dari 24 jam?`,
                    confirmLabel: next ? 'Ya, Aktifkan' : 'Ya, Nonaktifkan',
                    danger: next,
                    onConfirm: () => updatePaymentAutomationConfig({ autoCancelExpiredHold24h: next }),
                  });
                }}
                className="w-4 h-4 rounded border-slate-300 text-blue-600 shrink-0"
              />
              <span className="text-slate-700 dark:text-slate-300">
                Batalkan aman order belum bayar &gt; 24 jam
              </span>
            </label>
          </div>
        )}

        {bizAutoLogs.length > 0 && (
          <div
            data-testid="automation-last-run"
            className="px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-[11px] flex flex-col sm:flex-row sm:items-center justify-between gap-2"
          >
            <div className="text-slate-600 dark:text-slate-300">
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                Eksekusi Terakhir ({formatDateID(bizAutoLogs[0].timestamp, true)}):
              </span>{' '}
              {bizAutoLogs[0].processedCount} order diproses ·{' '}
              {bizAutoLogs[0].autoReleasedCount} Lunas otomatis ·{' '}
              {bizAutoLogs[0].codAutoApprovedCount} COD rendah disetujui ·{' '}
              {bizAutoLogs[0].highRiskHeldCount} COD tinggi ditahan
              {bizAutoLogs[0].expiredCancelledCount > 0
                ? ` · ${bizAutoLogs[0].expiredCancelledCount} kadaluarsa dibatalkan`
                : ''}
            </div>
            <span className="font-mono text-slate-400 shrink-0">
              {bizAutoLogs[0].processLabel}
            </span>
          </div>
        )}
      </Surface>
        </div>
      </Accordion>

      {/* Sub-navigation Segmented Tabs */}
      <div
        role="tablist"
        aria-label="Bagian Validasi Pembayaran dan Risiko COD"
        className="inline-flex flex-wrap p-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 gap-1"
      >
        {(
          [
            ['queue', `1. Antrean Perlu Validasi (${prePoValidationCount})`, ListChecks],
            ['process-verify', '2. Meja Cek per Jalur', ShieldCheck],
            ['flowchart', '3. Peta Alur SOP', GitBranch],
            ['simulator', '4. Simulasi Risiko COD', SlidersHorizontal],
            ['sop', '5. Panduan Keputusan', ShieldCheck],
          ] as const
        ).map(([key, label, Icon]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer transition-colors ${
              tab === key
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            <Icon className="w-3.5 h-3.5 shrink-0" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {/* TAB 1: INTERACTIVE FLOWCHART */}
      {tab === 'flowchart' && (
        <div className="space-y-4">
          <Surface className="p-4 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <SectionHeader
                title="Peta Keputusan Validasi Pembayaran & Mitigasi COD"
                subtitle="Setiap pesanan melewati klasifikasi metode bayar sebelum stok supplier dikunci dan PO diterbitkan."
              />

              <div className="flex flex-wrap items-center gap-2">
                <label htmlFor="trace-order-select" className="text-xs font-medium text-slate-500">
                  Lacak Pesanan:
                </label>
                <select
                  id="trace-order-select"
                  value={tracedOrderId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setTracedOrderId(nextId);
                    const ev = nextId ? evaluationMap.get(nextId) : null;
                    if (ev) {
                      setSelectedNodeId(ev.flowNodeId);
                    }
                  }}
                  className="px-3 py-1.5 text-xs rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 max-w-xs"
                >
                  <option value="">Tampilkan Semua Jalur SOP</option>
                  {bizOrders.slice(0, 18).map((o) => {
                    const ev = evaluationMap.get(o.id);
                    const mLabel = ev ? PAYMENT_METHOD_META[ev.paymentMethod].shortLabel : 'Order';
                    return (
                      <option key={o.id} value={o.id}>
                        {o.orderNumber} · {o.customerName} ({mLabel}
                        {ev?.paymentPath === 'COD' ? ` · Skor ${ev.riskScore}` : ''})
                      </option>
                    );
                  })}
                </select>
                {tracedOrder && (
                  <Button size="sm" variant="secondary" onClick={() => openAuditModal(tracedOrder)}>
                    Audit {tracedOrder.orderNumber}
                  </Button>
                )}
              </div>
            </div>

            {tracedOrder && tracedEval && (
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div className="space-y-0.5">
                  <div className="font-semibold text-slate-900 dark:text-slate-100">
                    Jejak Aktif: <span className="font-mono">{tracedOrder.orderNumber}</span> ·{' '}
                    {tracedOrder.customerName}
                  </div>
                  <div className="text-slate-500 dark:text-slate-400">
                    Metode: {PAYMENT_METHOD_META[tracedEval.paymentMethod].label} · Status Bayar:{' '}
                    {formatPaymentStatusLabel(tracedOrder.paymentStatus)} · Rekomendasi:{' '}
                    <span className="font-medium text-slate-800 dark:text-slate-200">
                      {tracedEval.recommendedActionLabel}
                    </span>
                  </div>
                </div>
                <Button size="sm" variant="ghost" onClick={() => setTracedOrderId('')}>
                  Reset Pelacakan
                </Button>
              </div>
            )}

            <PaymentCodFlowDiagram
              selectedNodeId={selectedNodeId}
              onSelectNode={setSelectedNodeId}
              highlightedNodes={tracedEval?.activePathNodes || []}
              currentTracedNodeId={tracedEval?.flowNodeId || null}
              nodeOrderCounts={nodeOrderCounts}
            />
          </Surface>

          {/* Selected Node SOP Inspector + Matching Orders */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
            <Surface className="lg:col-span-7 p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
                <div>
                  <div className="text-xs font-mono text-blue-600 dark:text-blue-400 font-semibold">
                    Tahap {selectedNodeSpec.stepCode} · PIC: {selectedNodeSpec.owner} · SLA:{' '}
                    {selectedNodeSpec.sla}
                  </div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white mt-0.5">
                    {selectedNodeSpec.title}
                  </h3>
                </div>
                <span className="font-mono text-xs font-semibold tabular-nums text-slate-600 dark:text-slate-300">
                  {ordersAtSelectedNode.length} pesanan di tahap ini
                </span>
              </div>

              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {selectedNodeSpec.summary}
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-1.5">
                  <div className="font-semibold text-slate-900 dark:text-slate-100">
                    Data Input Wajib
                  </div>
                  <ul className="space-y-1 text-slate-600 dark:text-slate-400 list-disc list-inside">
                    {selectedNodeSpec.inputs.map((inp) => (
                      <li key={inp}>{inp}</li>
                    ))}
                  </ul>
                </div>

                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-1.5">
                  <div className="font-semibold text-emerald-700 dark:text-emerald-400">
                    Kriteria Lolos
                  </div>
                  <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                    {selectedNodeSpec.passCriteria}
                  </p>
                </div>

                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-1.5">
                  <div className="font-semibold text-red-600 dark:text-red-400">
                    Tindakan Jika Gagal
                  </div>
                  <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                    {selectedNodeSpec.failAction}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Buka meja verifikasi khusus untuk tahap {selectedNodeSpec.stepCode}.
                </span>
                <Button
                  size="sm"
                  onClick={() => {
                    setActiveProcessKey(mapFlowNodeToProcessKey(selectedNodeSpec.id));
                    setTab('process-verify');
                  }}
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Buka Verifikasi Proses {selectedNodeSpec.stepCode}</span>
                </Button>
              </div>
            </Surface>

            <Surface className="lg:col-span-5 p-5 flex flex-col justify-between space-y-3">
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Pesanan pada Tahap {selectedNodeSpec.stepCode}
                  </h3>
                  <button
                    type="button"
                    onClick={() => setTab('queue')}
                    className="text-xs text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                  >
                    Lihat Semua Antrean
                  </button>
                </div>

                {ordersAtSelectedNode.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 py-6 text-center">
                    Saat ini tidak ada pesanan yang tertahan pada tahap ini.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-60 overflow-y-auto text-xs">
                    {ordersAtSelectedNode.slice(0, 6).map((ord) => {
                      const ev = evaluationMap.get(ord.id)!;
                      const riskMeta = COD_RISK_LEVEL_META[ev.riskLevel];
                      return (
                        <div
                          key={ord.id}
                          className="py-2.5 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                                {ord.orderNumber}
                              </span>
                              <span className="text-slate-500 dark:text-slate-400 truncate">
                                {ord.customerName}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                              {PAYMENT_METHOD_META[ev.paymentMethod].shortLabel} ·{' '}
                              <span className="font-mono tabular-nums">
                                {formatIDR(ord.totalOrderValue)}
                              </span>
                              {ev.paymentPath === 'COD' && (
                                <span className={`ml-1.5 font-medium ${riskMeta.textClass}`}>
                                  · Skor {ev.riskScore} ({riskMeta.label})
                                </span>
                              )}
                            </div>
                          </div>
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => openAuditModal(ord)}
                          >
                            Audit
                          </Button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </Surface>
          </div>
        </div>
      )}

      {/* TAB 2: DEDICATED PER-PROCESS VERIFICATION WORKBENCH */}
      {tab === 'process-verify' && (
        <ProcessVerificationWorkbench
          activeProcess={activeProcessKey}
          onSelectProcess={setActiveProcessKey}
          orders={bizOrders}
          customers={bizCustomers}
          suppliers={bizSuppliers}
          products={bizProducts}
          evaluationMap={evaluationMap}
          automationConfig={paymentAutomation}
          onUpdatePaymentValidation={updateOrderPaymentValidation}
          onAdvanceOrderStatus={advanceOrderStatus}
          onRunProcessAutomation={(procKey) => runPaymentAutomationBatch(procKey)}
          onCopyScript={copyScript}
          onSendWa={(ord, intent, scriptText) => {
            const cust = customerMap.get(ord.customerId);
            setWaModalCtx({
              partyType: 'CUSTOMER',
              partyId: cust?.id || ord.customerId,
              partyName: cust?.name || ord.customerName,
              phone: cust?.whatsapp || cust?.phone || '',
              intent,
              orderId: ord.id,
              initialMessage: scriptText,
              markWaVerification: intent === 'KONFIRMASI_COD' ? 'COD_CONFIRM' : undefined,
            });
          }}
          onOpenFullAudit={openAuditModal}
        />
      )}

      {/* TAB 2: LIVE VALIDATION & COD QUEUE */}
      {tab === 'queue' && (
        <div className="space-y-4">
          <Surface className="p-3.5 space-y-3">
            <div className="flex flex-col md:flex-row md:items-center gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Cari nomor pesanan, nama pembeli, alamat, atau metode bayar..."
                  className="w-full pl-9 pr-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                />
              </div>
              <div className="flex flex-wrap items-center gap-1">
                {(
                  [
                    ['NEEDS_ACTION', `Perlu Validasi (${prePoValidationCount})`],
                    ['COD_HIGH', 'COD Risiko Tinggi'],
                    ['COD_MEDIUM', 'COD Risiko Sedang'],
                    ['MANUAL_TRANSFER', 'Transfer Manual'],
                    ['COD_SETTLEMENT', 'COD Menunggu Cair'],
                    ['ALL', 'Semua Pesanan'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setQueueFilter(key)}
                    className={`px-2.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer transition-colors ${
                      queueFilter === key
                        ? 'bg-blue-600 text-white'
                        : 'bg-slate-100 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </Surface>

          <Surface className="overflow-hidden">
            {filteredQueueOrders.length === 0 ? (
              <EmptyState
                title="Tidak ada pesanan pada filter ini"
                description="Semua antrean validasi pada kategori ini telah ditangani atau tidak cocok dengan kata kunci."
                action={
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      setQueueFilter('ALL');
                      setSearch('');
                    }}
                  >
                    Tampilkan Semua Pesanan
                  </Button>
                }
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-900/50">
                      <th className="py-2.5 px-3">Pesanan</th>
                      <th className="py-2.5 px-3">Pelanggan</th>
                      <th className="py-2.5 px-3">Metode & Status Bayar</th>
                      <th className="py-2.5 px-3 text-right">Nilai Tagihan</th>
                      <th className="py-2.5 px-3">Skor Risiko COD</th>
                      <th className="py-2.5 px-3 text-right">Eksposur RTS</th>
                      <th className="py-2.5 px-3">Rekomendasi Sistem</th>
                      <th className="py-2.5 px-3 text-right">Tindakan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                    {filteredQueueOrders.map((o) => {
                      const ev = evaluationMap.get(o.id)!;
                      const cust = customerMap.get(o.customerId);
                      const riskMeta = COD_RISK_LEVEL_META[ev.riskLevel];
                      return (
                        <tr
                          key={o.id}
                          className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                        >
                          <td className="py-2.5 px-3">
                            <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                              {o.orderNumber}
                            </div>
                            <div className="text-[11px] text-slate-400">
                              {o.channelType} · <OrderStatusText status={o.fulfillmentStatus} />
                            </div>
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="font-medium text-slate-900 dark:text-slate-100">
                              {o.customerName}
                            </div>
                            <div className="text-[11px] text-slate-400">
                              {formatCustomerSegmentLabel(cust?.segment)} · {o.shippingProvider}
                            </div>
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="font-medium text-slate-800 dark:text-slate-200">
                              {PAYMENT_METHOD_META[ev.paymentMethod].label}
                            </div>
                            <div className="text-[11px] font-mono text-slate-500">
                              {formatPaymentStatusLabel(o.paymentStatus)}
                              {o.codVerifiedAt ? ' · WA Terkonfirmasi' : ''}
                              {o.downPaymentAmount ? ` · DP ${formatIDR(o.downPaymentAmount)}` : ''}
                            </div>
                            {o.paymentClaimStatus === 'CLAIMED_PENDING_ADMIN' &&
                              o.paymentStatus !== 'PAID' && (
                                <div className="text-[10px] font-semibold text-amber-600 dark:text-amber-400">
                                  Klaim Bayar via Chat AI · Cek Admin
                                </div>
                              )}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono font-semibold tabular-nums">
                            {formatIDR(o.totalOrderValue)}
                          </td>
                          <td className="py-2.5 px-3">
                            {ev.paymentPath === 'COD' ? (
                              <div className={`font-mono font-semibold tabular-nums ${riskMeta.textClass}`}>
                                {ev.riskScore}/100 · {riskMeta.label}
                              </div>
                            ) : (
                              <span className="text-slate-400">Non-COD (0/100)</span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                            {ev.estimatedTotalRtsExposure > 0
                              ? formatIDR(ev.estimatedTotalRtsExposure)
                              : '-'}
                          </td>
                          <td className="py-2.5 px-3 min-w-[190px]">
                            <div className="font-medium text-slate-800 dark:text-slate-200 leading-snug">
                              {o.paymentClaimStatus === 'CLAIMED_PENDING_ADMIN' &&
                              o.paymentStatus !== 'PAID'
                                ? 'Pembeli klaim transfer via WA · Wajib konfirmasi Admin'
                                : ev.recommendedActionLabel}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              {o.paymentClaimStatus === 'CLAIMED_PENDING_ADMIN' &&
                                o.paymentStatus !== 'PAID' && (
                                  <Button
                                    size="sm"
                                    disabled={!perms.canConfirmPaymentClaim}
                                    data-testid={`payment-confirm-claim-${o.orderNumber}`}
                                    onClick={() =>
                                      requestConfirm({
                                        title: 'Sahkan Klaim Pembayaran Lunas',
                                        message: `Sahkan pembayaran pesanan ${o.orderNumber} (${o.customerName}) senilai ${formatIDR(o.totalOrderValue)} sebagai Lunas?`,
                                        confirmLabel: 'Ya, Sahkan Lunas',
                                        onConfirm: () =>
                                          confirmCustomerPaymentClaim(
                                            o.id,
                                            true,
                                            'Mutasi klaim pembeli disahkan Admin dari antrean Cek Bayar.'
                                          ),
                                      })
                                    }
                                  >
                                    {perms.canConfirmPaymentClaim ? (
                                      <CheckCircle2 className="w-3.5 h-3.5" />
                                    ) : (
                                      <Lock className="w-3.5 h-3.5" />
                                    )}
                                    <span>
                                      {perms.canConfirmPaymentClaim
                                        ? 'Sahkan Lunas'
                                        : 'Terkunci (Finance/Owner)'}
                                    </span>
                                  </Button>
                                )}
                              <Button size="sm" variant="secondary" onClick={() => openAuditModal(o)}>
                                Audit &amp; Aksi
                              </Button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Surface>
        </div>
      )}

      {/* TAB 3: COD RISK SIMULATOR */}
      {tab === 'simulator' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
          <Surface className="lg:col-span-6 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Parameter Simulasi Pesanan
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Uji kombinasi faktor pelanggan, nilai order, dan alamat untuk melihat skor risiko COD.
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <Button size="sm" variant="secondary" onClick={() => applySimPreset('SAFE_COD')}>
                  COD Aman
                </Button>
                <Button size="sm" variant="secondary" onClick={() => applySimPreset('RISKY_COD')}>
                  COD Risiko Tinggi
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => applySimPreset('MANUAL_TRANSFER')}
                >
                  Transfer Manual
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
              <div>
                <label htmlFor="sim-method" className="block font-medium mb-1">
                  Metode Pembayaran
                </label>
                <select
                  id="sim-method"
                  value={simMethod}
                  onChange={(e) => setSimMethod(e.target.value as OrderPaymentMethod)}
                  className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                >
                  {PAYMENT_METHOD_LIST.map((m) => (
                    <option key={m} value={m}>
                      {PAYMENT_METHOD_META[m].label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="sim-channel" className="block font-medium mb-1">
                  Kanal Penjualan
                </label>
                <select
                  id="sim-channel"
                  value={simChannel}
                  onChange={(e) => setSimChannel(e.target.value as ChannelType)}
                  className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                >
                  <option value="WhatsApp">WhatsApp</option>
                  <option value="Website">Website</option>
                  <option value="TikTok Shop">TikTok Shop</option>
                  <option value="Shopee">Shopee</option>
                  <option value="Tokopedia">Tokopedia</option>
                  <option value="Lazada">Lazada</option>
                </select>
              </div>

              <div>
                <label htmlFor="sim-value" className="block font-medium mb-1">
                  Total Tagihan Order (IDR)
                </label>
                <input
                  id="sim-value"
                  type="number"
                  min={20_000}
                  step={10_000}
                  value={simOrderValue}
                  onChange={(e) => setSimOrderValue(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full px-3 py-2 rounded-lg font-mono bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                />
              </div>

              <div>
                <label htmlFor="sim-segment" className="block font-medium mb-1">
                  Segmen Pelanggan
                </label>
                <select
                  id="sim-segment"
                  value={simSegment}
                  onChange={(e) => setSimSegment(e.target.value as Customer['segment'])}
                  className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                >
                  <option value="VIP">Pelanggan VIP (Loyal)</option>
                  <option value="REPEAT">Pelanggan Tetap</option>
                  <option value="NEW">Pembeli Baru</option>
                  <option value="AT_RISK">Perlu Perhatian (Pernah Bermasalah)</option>
                </select>
              </div>

              <div>
                <label htmlFor="sim-address" className="block font-medium mb-1">
                  Kelengkapan Alamat
                </label>
                <select
                  id="sim-address"
                  value={simAddressMode}
                  onChange={(e) =>
                    setSimAddressMode(e.target.value as 'COMPLETE' | 'SHORT' | 'MINIMAL')
                  }
                  className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                >
                  <option value="COMPLETE">Lengkap (Jalan, RT/RW, Kecamatan, Kode Pos)</option>
                  <option value="SHORT">Sedang (Tanpa patokan / RT-RW)</option>
                  <option value="MINIMAL">Singkat / Tidak Jelas (&lt; 15 karakter)</option>
                </select>
              </div>

              <div>
                <label htmlFor="sim-courier" className="block font-medium mb-1">
                  Ekspedisi COD
                </label>
                <input
                  id="sim-courier"
                  type="text"
                  value={simCourier}
                  onChange={(e) => setSimCourier(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                />
              </div>

              <div>
                <label htmlFor="sim-shipping" className="block font-medium mb-1">
                  Ongkos Kirim Satu Arah (IDR)
                </label>
                <input
                  id="sim-shipping"
                  type="number"
                  min={0}
                  step={1000}
                  value={simShippingFee}
                  onChange={(e) => setSimShippingFee(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full px-3 py-2 rounded-lg font-mono bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                />
              </div>

              <div>
                <label htmlFor="sim-adcost" className="block font-medium mb-1">
                  Biaya Iklan / Akuisisi Order (IDR)
                </label>
                <input
                  id="sim-adcost"
                  type="number"
                  min={0}
                  step={1000}
                  value={simAdCost}
                  onChange={(e) => setSimAdCost(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full px-3 py-2 rounded-lg font-mono bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                />
              </div>

              <div>
                <label htmlFor="sim-complaints" className="block font-medium mb-1">
                  Komplain Aktif Pelanggan
                </label>
                <input
                  id="sim-complaints"
                  type="number"
                  min={0}
                  max={5}
                  value={simComplaints}
                  onChange={(e) => setSimComplaints(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full px-3 py-2 rounded-lg font-mono bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                />
              </div>

              <div>
                <label htmlFor="sim-returns" className="block font-medium mb-1">
                  Riwayat RTS / Gagal Kirim
                </label>
                <input
                  id="sim-returns"
                  type="number"
                  min={0}
                  max={5}
                  value={simPastReturns}
                  onChange={(e) => setSimPastReturns(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full px-3 py-2 rounded-lg font-mono bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                />
              </div>
            </div>

            <label className="flex items-center gap-2.5 text-xs cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={simDuplicate}
                onChange={(e) => setSimDuplicate(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-blue-600"
              />
              <span>Terdeteksi pesanan ganda (produk & pembeli sama dalam 24 jam)</span>
            </label>
          </Surface>

          <Surface className="lg:col-span-6 p-5 space-y-4 flex flex-col justify-between">
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Hasil Evaluasi Keputusan
                  </div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-white mt-0.5">
                    {simEval.recommendedActionLabel}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {simEval.recommendedActionSummary}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-[11px] text-slate-400">Skor Risiko COD</div>
                  <div
                    data-testid="sim-risk-score"
                    className={`text-2xl font-bold font-mono tabular-nums ${
                      COD_RISK_LEVEL_META[simEval.riskLevel].textClass
                    }`}
                  >
                    {simEval.riskScore}/100
                  </div>
                  <div
                    className={`text-xs font-semibold ${
                      COD_RISK_LEVEL_META[simEval.riskLevel].textClass
                    }`}
                  >
                    Tier {COD_RISK_LEVEL_META[simEval.riskLevel].label}
                  </div>
                </div>
              </div>

              {/* Financial Exposure Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <div className="text-[11px] text-slate-400">Estimasi Fee COD</div>
                  <div className="font-mono font-semibold tabular-nums mt-0.5">
                    {formatIDR(simEval.estimatedCodFee)}
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <div className="text-[11px] text-slate-400">Eksposur Rugi RTS</div>
                  <div className="font-mono font-semibold tabular-nums text-red-600 dark:text-red-400 mt-0.5">
                    {formatIDR(simEval.estimatedTotalRtsExposure)}
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <div className="text-[11px] text-slate-400">Saran DP Aman</div>
                  <div className="font-mono font-semibold tabular-nums text-blue-600 dark:text-blue-400 mt-0.5">
                    {simEval.paymentPath === 'COD' ? formatIDR(simEval.recommendedDpAmount) : '-'}
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <div className="text-[11px] text-slate-400">Min. Sukses Kirim</div>
                  <div className="font-mono font-semibold tabular-nums mt-0.5">
                    {simEval.paymentPath === 'COD'
                      ? `${simEval.breakEvenDeliveryRatePercent}%`
                      : '100% Prepaid'}
                  </div>
                </div>
              </div>

              {/* 6 Factors Breakdown */}
              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Rincian 6 Faktor Risiko
                </div>
                <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {simEval.riskFactors.map((f) => (
                    <div key={f.id} className="py-2 flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="font-medium text-slate-800 dark:text-slate-200">
                          {f.label}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {f.evidence}
                        </div>
                      </div>
                      <span
                        className={`font-mono font-semibold tabular-nums shrink-0 ${
                          f.points > 0
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        +{f.points}/{f.maxPoints}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Dynamic WhatsApp Script */}
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    Skrip Konfirmasi WhatsApp Otomatis
                  </span>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => copyScript(simEval.waConfirmationScript)}
                  >
                    <ClipboardCopy className="w-3.5 h-3.5" />
                    <span>Salin Skrip</span>
                  </Button>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {simEval.waConfirmationScript}
                </p>
              </div>
            </div>
          </Surface>
        </div>
      )}

      {/* TAB 4: SOP DECISION MATRIX */}
      {tab === 'sop' && (
        <div className="space-y-4">
          <Surface className="overflow-hidden">
            <div className="p-4 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Matriks SOP Keputusan Validasi Pembayaran & COD
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Panduan standar tim CS, Finance, dan Operations sebelum menerbitkan Purchase Order ke supplier.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-900/50">
                    <th className="py-2.5 px-4">Metode / Tier Risiko</th>
                    <th className="py-2.5 px-3">Jalur Alur</th>
                    <th className="py-2.5 px-3">Bukti Validasi Wajib</th>
                    <th className="py-2.5 px-3">SLA Target</th>
                    <th className="py-2.5 px-3">Tingkat Risiko RTS</th>
                    <th className="py-2.5 px-3">Syarat Rilis PO</th>
                    <th className="py-2.5 px-4">Aturan Eskalasi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {PAYMENT_COD_SOP_MATRIX.map((row) => (
                    <tr
                      key={row.methodOrTier}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/40"
                    >
                      <td className="py-3 px-4 font-semibold text-slate-900 dark:text-slate-100">
                        {row.methodOrTier}
                      </td>
                      <td className="py-3 px-3 text-slate-600 dark:text-slate-300">
                        {row.pathLabel}
                      </td>
                      <td className="py-3 px-3 text-slate-600 dark:text-slate-300">
                        {row.proofRequired}
                      </td>
                      <td className="py-3 px-3 font-mono text-slate-700 dark:text-slate-200 whitespace-nowrap">
                        {row.slaTarget}
                      </td>
                      <td className="py-3 px-3 text-slate-700 dark:text-slate-200">
                        {row.rtsRiskLevel}
                      </td>
                      <td className="py-3 px-3 text-slate-600 dark:text-slate-300">
                        {row.releaseCondition}
                      </td>
                      <td className="py-3 px-4 text-slate-600 dark:text-slate-300">
                        {row.escalationRule}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Surface>
        </div>
      )}

      {/* ORDER PAYMENT & COD AUDIT MODAL */}
      <Modal
        open={Boolean(auditOrder && auditEval)}
        onClose={() => setAuditOrderId(null)}
        title={auditOrder ? `Audit Pembayaran & COD · ${auditOrder.orderNumber}` : ''}
        subtitle={
          auditOrder && auditEval
            ? `${auditOrder.customerName} (${auditCustomer?.segment || 'NEW'}) · ${PAYMENT_METHOD_META[auditEval.paymentMethod].label}`
            : undefined
        }
        maxWidth="max-w-3xl"
      >
        {auditOrder && auditEval && (
          <div className="space-y-5 text-xs">
            {/* Summary Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                <div className="text-[11px] text-slate-400">Nilai Tagihan</div>
                <div className="text-sm font-bold font-mono tabular-nums mt-0.5">
                  {formatIDR(auditOrder.totalOrderValue)}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                <div className="text-[11px] text-slate-400">Status Pembayaran</div>
                <div className="text-sm font-bold font-mono mt-0.5">
                  {formatPaymentStatusLabel(auditOrder.paymentStatus)}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                <div className="text-[11px] text-slate-400">Skor Risiko COD</div>
                <div
                  className={`text-sm font-bold font-mono tabular-nums mt-0.5 ${
                    COD_RISK_LEVEL_META[auditEval.riskLevel].textClass
                  }`}
                >
                  {auditEval.riskScore}/100 · {COD_RISK_LEVEL_META[auditEval.riskLevel].label}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                <div className="text-[11px] text-slate-400">Eksposur Rugi RTS</div>
                <div className="text-sm font-bold font-mono tabular-nums text-red-600 dark:text-red-400 mt-0.5">
                  {formatIDR(auditEval.estimatedTotalRtsExposure)}
                </div>
              </div>
            </div>

            {/* AI Payment Claim Admin Confirmation Banner */}
            {auditOrder.paymentClaimStatus === 'CLAIMED_PENDING_ADMIN' &&
              auditOrder.paymentStatus !== 'PAID' && (
                <div className="p-3.5 rounded-lg bg-amber-500/10 border border-amber-500/30 space-y-2">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                    <div>
                      <div className="font-semibold text-amber-800 dark:text-amber-300">
                        Klaim Pembayaran Terdeteksi Agen AI Chat — Memerlukan Konfirmasi Manual Admin
                      </div>
                      <div className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                        {auditOrder.paymentClaimNote || 'Pembeli mengirim konfirmasi transfer melalui chat.'}
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      onClick={() => {
                        const orderId = auditOrder.id;
                        const orderNum = auditOrder.orderNumber;
                        const note = paymentRefDraft.trim() || 'Mutasi disahkan manual oleh Admin.';
                        requestConfirm({
                          title: 'Sahkan Pembayaran Lunas',
                          message: `Sahkan pembayaran klaim pembeli untuk pesanan ${orderNum} senilai ${formatIDR(auditOrder.totalOrderValue)}?`,
                          confirmLabel: 'Ya, Sahkan Lunas',
                          onConfirm: () => {
                            confirmCustomerPaymentClaim(orderId, true, note);
                            setAuditOrderId(null);
                          },
                        });
                      }}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Sahkan Pembayaran Lunas (Admin)</span>
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={() => {
                        const orderId = auditOrder.id;
                        const orderNum = auditOrder.orderNumber;
                        const note = paymentRefDraft.trim() || 'Dana transfer belum masuk ke rekening.';
                        requestConfirm({
                          title: 'Tolak Klaim Pembayaran',
                          message: `Tolak klaim pembayaran pada pesanan ${orderNum}? Pesanan akan tetap ditahan.`,
                          confirmLabel: 'Ya, Tolak Klaim',
                          danger: true,
                          onConfirm: () => {
                            confirmCustomerPaymentClaim(orderId, false, note);
                            setAuditOrderId(null);
                          },
                        });
                      }}
                    >
                      <span>Tolak Klaim</span>
                    </Button>
                  </div>
                </div>
              )}

            {/* Recommendation Callout */}
            <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-start gap-2.5">
              {auditEval.riskLevel === 'HIGH' ? (
                <ShieldAlert className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
              ) : auditEval.recommendedAction === 'APPROVE_TO_PO' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
              )}
              <div>
                <div className="font-semibold text-slate-900 dark:text-slate-100">
                  Keputusan Sistem: {auditEval.recommendedActionLabel}
                </div>
                <div className="text-slate-500 dark:text-slate-400 mt-0.5">
                  {auditEval.recommendedActionSummary}
                </div>
                {auditOrder.codVerifiedAt && (
                  <div className="text-emerald-600 dark:text-emerald-400 font-medium mt-1">
                    Terkonfirmasi pada {formatDateID(auditOrder.codVerifiedAt, true)} ·{' '}
                    {auditOrder.codVerificationNote}
                  </div>
                )}
              </div>
            </div>

            {/* 6 Factors Audit */}
            <div>
              <h4 className="font-semibold text-slate-900 dark:text-slate-100 mb-2">
                Audit 6 Faktor Risiko & Kelengkapan Alamat
              </h4>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {auditEval.riskFactors.map((f) => (
                  <div
                    key={f.id}
                    className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 flex items-start justify-between gap-2.5"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-slate-900 dark:text-slate-100">{f.label}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {f.evidence}
                      </div>
                    </div>
                    <span
                      className={`font-mono font-semibold tabular-nums shrink-0 ${
                        f.points > 0
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                    >
                      +{f.points}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* WA Script */}
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  Template Pesan Konfirmasi WhatsApp
                </span>
                <div className="flex items-center gap-1.5">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => copyScript(auditEval.waConfirmationScript)}
                  >
                    <ClipboardCopy className="w-3.5 h-3.5" />
                    <span>Salin Skrip WA</span>
                  </Button>
                  <Button
                    size="sm"
                    variant="primary"
                    onClick={() =>
                      setWaModalCtx({
                        partyType: 'CUSTOMER',
                        partyId: auditCustomer?.id || auditOrder.customerId,
                        partyName: auditCustomer?.name || auditOrder.customerName,
                        phone: auditCustomer?.whatsapp || auditCustomer?.phone || '',
                        intent:
                          auditEval.paymentMethod === 'COD'
                            ? 'KONFIRMASI_COD'
                            : 'MINTA_BUKTI_BAYAR',
                        orderId: auditOrder.id,
                        initialMessage: auditEval.waConfirmationScript,
                        markWaVerification:
                          auditEval.paymentMethod === 'COD' ? 'COD_CONFIRM' : undefined,
                      })
                    }
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    <span>Kirim via WA (Fonnte)</span>
                  </Button>
                </div>
              </div>
              <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                {auditEval.waConfirmationScript}
              </p>
            </div>

            {/* Operational Decision Actions */}
            <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
              <div className="font-semibold text-slate-900 dark:text-slate-100">
                Eksekusi Keputusan Validasi
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="audit-ref" className="block text-[11px] text-slate-500 mb-1">
                    Referensi Mutasi / Catatan Konfirmasi
                  </label>
                  <input
                    id="audit-ref"
                    type="text"
                    value={paymentRefDraft}
                    onChange={(e) => setPaymentRefDraft(e.target.value)}
                    placeholder="Mis. Mutasi BCA 12/12 atau WA balas SIAP"
                    className="w-full px-3 py-1.5 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700"
                  />
                </div>
                <div>
                  <label htmlFor="audit-dp" className="block text-[11px] text-slate-500 mb-1">
                    Nominal DP Keamanan COD (IDR)
                  </label>
                  <input
                    id="audit-dp"
                    type="number"
                    min={0}
                    step={5000}
                    value={dpDraft}
                    onChange={(e) => setDpDraft(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full px-3 py-1.5 font-mono rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex flex-wrap items-center gap-2">
                  {auditOrder.paymentStatus !== 'PAID' && (
                    <Button
                      size="sm"
                      disabled={!perms.canConfirmPaymentClaim}
                      onClick={() => {
                        const orderId = auditOrder.id;
                        const orderNum = auditOrder.orderNumber;
                        const isCod = auditEval.paymentMethod === 'COD';
                        const refText = paymentRefDraft.trim();
                        requestConfirm({
                          title: isCod ? 'Alihkan COD ke Lunas' : 'Konfirmasi Pembayaran Lunas',
                          message: isCod
                            ? `Alihkan pesanan COD ${orderNum} ke Transfer Lunas dan tandai verifikasi bayar selesai?`
                            : `Konfirmasi pembayaran pesanan ${orderNum} sudah masuk dan Lunas?`,
                          confirmLabel: 'Ya, Sahkan Lunas',
                          onConfirm: () => {
                            updateOrderPaymentValidation(orderId, {
                              paymentStatus: 'PAID',
                              paymentMethod: isCod ? 'TRANSFER_BANK' : auditEval.paymentMethod,
                              paymentReference: refText || 'MUTASI-TERVERIFIKASI',
                              markPaymentCheckDone: true,
                              note: isCod
                                ? `Order COD dialihkan ke Lunas (${refText || 'Transfer/QRIS'})`
                                : `Mutasi pembayaran lunas terverifikasi (${refText || 'Bank'})`,
                            });
                            setAuditOrderId(null);
                          },
                        });
                      }}
                    >
                      <Wallet className="w-3.5 h-3.5" />
                      <span>
                        {!perms.canConfirmPaymentClaim
                          ? 'Pengesahan Lunas Terkunci (Finance/Owner)'
                          : auditEval.paymentMethod === 'COD'
                            ? 'Alihkan ke Sudah Lunas'
                            : 'Konfirmasi Sudah Lunas'}
                      </span>
                    </Button>
                  )}

                  {auditEval.paymentMethod === 'COD' && !auditOrder.codVerifiedAt && (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        const orderId = auditOrder.id;
                        const orderNum = auditOrder.orderNumber;
                        const noteText =
                          paymentRefDraft.trim() ||
                          'Konfirmasi WA kesiapan tunai & patokan alamat disetujui.';
                        requestConfirm({
                          title: 'Setujui Pesanan COD',
                          message: `Setujui validasi COD untuk pesanan ${orderNum} (${auditOrder.customerName}) agar dapat diteruskan ke PO supplier?`,
                          confirmLabel: 'Ya, Setujui COD',
                          onConfirm: () => {
                            updateOrderPaymentValidation(orderId, {
                              codVerified: true,
                              markPaymentCheckDone: true,
                              note: noteText,
                            });
                            setAuditOrderId(null);
                          },
                        });
                      }}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Setujui COD (WA OK)</span>
                    </Button>
                  )}

                  {auditEval.paymentMethod === 'COD' && (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        const orderId = auditOrder.id;
                        const orderNum = auditOrder.orderNumber;
                        const dpValue = dpDraft;
                        requestConfirm({
                          title: 'Catat DP Keamanan COD',
                          message: `Catat pembayaran DP sebesar ${formatIDR(dpValue)} dan setujui pesanan COD ${orderNum}?`,
                          confirmLabel: 'Ya, Catat DP',
                          onConfirm: () => {
                            updateOrderPaymentValidation(orderId, {
                              paymentStatus: 'PARTIAL',
                              downPaymentAmount: dpValue,
                              codVerified: true,
                              markPaymentCheckDone: true,
                              note: `DP keamanan COD diterima ${formatIDR(dpValue)}`,
                            });
                            setAuditOrderId(null);
                          },
                        });
                      }}
                    >
                      <span>Catat DP {formatIDR(dpDraft)}</span>
                    </Button>
                  )}

                  {(auditOrder.fulfillmentStatus === 'NEW' ||
                    auditOrder.fulfillmentStatus === 'VERIFICATION' ||
                    auditOrder.fulfillmentStatus === 'VERIFIED' ||
                    auditOrder.fulfillmentStatus === 'WAITING FOR SUPPLIER') && (
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={() => {
                        const orderId = auditOrder.id;
                        const orderNum = auditOrder.orderNumber;
                        requestConfirm({
                          title: 'Batalkan Aman Pesanan',
                          message: `Yakin ingin membatalkan pesanan ${orderNum} (${auditOrder.customerName}) pada tahap validasi pembayaran / COD?`,
                          confirmLabel: 'Ya, Batalkan Pesanan',
                          danger: true,
                          onConfirm: () => {
                            advanceOrderStatus(
                              orderId,
                              'CANCELLED',
                              'Dibatalkan aman pada tahap validasi pembayaran / mitigasi risiko COD'
                            );
                            setAuditOrderId(null);
                          },
                        });
                      }}
                    >
                      <span>Batalkan Aman</span>
                    </Button>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      setSelectedProgressOrderId(auditOrder.id);
                      setAuditOrderId(null);
                    }}
                  >
                    <GitBranch className="w-3.5 h-3.5" />
                    <span>Buka Wizard</span>
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setSelectedOrderId(auditOrder.id);
                      setAuditOrderId(null);
                    }}
                  >
                    <span>Detail Pesanan ({ORDER_STATUS_META[auditOrder.fulfillmentStatus].label})</span>
                  </Button>
                </div>
              </div>
            </div>
          </div>
        )}
      </Modal>

      <WhatsAppQuickModal
        open={Boolean(waModalCtx)}
        onClose={() => setWaModalCtx(null)}
        context={waModalCtx}
      />
    </div>
  );
}
