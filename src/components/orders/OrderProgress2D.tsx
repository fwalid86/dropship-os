import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  ExternalLink,
  Package,
  Search,
  Truck,
  UserCheck,
} from 'lucide-react';
import { useAppStore } from '../../stores/useAppStore';
import { Order, OrderStatus, PurchaseOrder, Supplier } from '../../types/domain';
import {
  calculateOrderProgressSummary,
  calculateOverallOrderPipeline,
  getOrderStageOwnerRole,
} from '../../utils/businessLogic';
import { formatCompactIDR, formatDateID, formatIDR, ORDER_STATUS_META } from '../../utils/formatters';
import {
  WhatsAppQuickLaunchContext,
  WhatsAppQuickModal,
} from '../communication/WhatsAppQuickModal';
import { Button, OrderStatusText, Surface } from '../ui/Primitives';
import { OrderStageControlPanel } from './OrderStageControlPanel';

interface SingleOrderProgress2DProps {
  order: Order;
  suppliers: Supplier[];
  purchaseOrders: PurchaseOrder[];
  onAdvanceStatus: (
    orderId: string,
    nextStatus: OrderStatus,
    note?: string,
    trackingNumber?: string
  ) => boolean;
  onGeneratePo?: (supplierId: string, orderIds: string[]) => void;
  onOpenDetail?: (orderId: string) => void;
  onOpenInvoice?: (order: Order) => void;
  onLaunchWa?: (ctx: WhatsAppQuickLaunchContext) => void;
  compact?: boolean;
  headerActions?: React.ReactNode;
}

export function SingleOrderProgress2D({
  order,
  suppliers,
  purchaseOrders,
  onAdvanceStatus,
  onGeneratePo,
  onOpenDetail,
  onOpenInvoice,
  onLaunchWa,
  compact = false,
  headerActions,
}: SingleOrderProgress2DProps) {
  const allOrders = useAppStore((s) => s.orders);
  const customers = useAppStore((s) => s.customers);
  const products = useAppStore((s) => s.products);

  const [inspectedStage, setInspectedStage] = useState<OrderStatus>(order.fulfillmentStatus);
  const [localWaContext, setLocalWaContext] = useState<WhatsAppQuickLaunchContext | null>(null);

  useEffect(() => {
    setInspectedStage(order.fulfillmentStatus);
  }, [order.id, order.fulfillmentStatus]);

  const summary = useMemo(() => calculateOrderProgressSummary(order), [order]);
  const bizOrders = useMemo(
    () => allOrders.filter((o) => o.businessId === order.businessId),
    [allOrders, order.businessId]
  );
  const bizProducts = useMemo(
    () => products.filter((p) => p.businessId === order.businessId),
    [products, order.businessId]
  );
  const customer = useMemo(
    () => customers.find((c) => c.id === order.customerId),
    [customers, order.customerId]
  );

  const primarySupplierId = order.items[0]?.supplierId;
  const supplier = suppliers.find((s) => s.id === primarySupplierId);
  const linkedPo = purchaseOrders.find((po) =>
    po.items.some((item) => item.orderId === order.id)
  );

  const handleLaunchWa = (ctx: WhatsAppQuickLaunchContext) => {
    if (onLaunchWa) {
      onLaunchWa(ctx);
    } else {
      setLocalWaContext(ctx);
    }
  };

  return (
    <div className="space-y-3" data-testid="single-order-progress-2d">
      {/* Header Summary Strip */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 pb-2.5 border-b border-slate-200 dark:border-slate-800">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-sm font-bold text-slate-900 dark:text-white">
              {order.orderNumber}
            </span>
            <OrderStatusText status={order.fulfillmentStatus} />
            <span className="text-xs text-slate-500 dark:text-slate-400">
              · {order.channelType} · {order.customerName}
            </span>
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <span className="font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-200">
              {formatIDR(order.totalOrderValue)}
            </span>
            <span>
              · PIC:{' '}
              <strong className="text-slate-800 dark:text-slate-200">{summary.ownerRole}</strong>
            </span>
            {supplier && (
              <span>
                · Supplier:{' '}
                <strong className="text-slate-800 dark:text-slate-200">{supplier.name}</strong>
              </span>
            )}
            {linkedPo && (
              <span className="font-mono text-indigo-600 dark:text-indigo-400">
                · PO: {linkedPo.poNumber} ({linkedPo.status})
              </span>
            )}
            <span>
              · Kurir: {order.shippingProvider}{' '}
              {order.trackingNumber ? (
                <span className="font-mono text-slate-700 dark:text-slate-200">
                  ({order.trackingNumber})
                </span>
              ) : (
                '(Resi belum terbit)'
              )}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <div className="text-left lg:text-right mr-1">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              Tahap {summary.currentStepNumber} dari {summary.totalSteps}
            </div>
            <div className="font-mono text-sm font-bold tabular-nums text-blue-600 dark:text-blue-400">
              {summary.progressPercent}%
            </div>
          </div>
          {headerActions}
          {!headerActions && onOpenDetail && (
            <Button size="sm" variant="ghost" onClick={() => onOpenDetail(order.id)}>
              <span>Detail</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </Button>
          )}
        </div>
      </div>

      {/* Overall Linear Completion Bar */}
      <div className="w-full h-2 rounded-sm bg-slate-200 dark:bg-slate-800 overflow-hidden">
        <div
          className={`h-full transition-all duration-300 ${
            summary.isException
              ? 'bg-red-500'
              : order.fulfillmentStatus === 'COMPLETED' || order.fulfillmentStatus === 'DELIVERED'
                ? 'bg-emerald-500'
                : 'bg-blue-600'
          }`}
          style={{ width: `${summary.progressPercent}%` }}
        />
      </div>

      {/* Interactive 2D Node-and-Track Journey Diagram */}
      <div className="space-y-2">
        <div className="text-[11px] text-slate-500 dark:text-slate-400">
          Klik tahap mana pun pada diagram di bawah untuk membuka kontrol operasional &amp; WhatsApp tahap tersebut.
        </div>

        {/* 8 Sequential Interactive Nodes: 2x4 / 4x2 grid on small screens, 8-across connected track on md+ */}
        <div
          data-testid="order-step-progress-track"
          className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 md:grid-cols-8 md:gap-0 pt-0.5"
        >
          {summary.steps.map((step, idx) => {
            const meta = ORDER_STATUS_META[step.status];
            const isDone = step.state === 'completed';
            const isCurrent = step.state === 'current';
            const isInspected = inspectedStage === step.status;
            const leftCompleted = idx > 0 && idx - 1 < summary.currentStepNumber - 1;
            const rightCompleted = idx < summary.currentStepNumber - 1;
            const owner = getOrderStageOwnerRole(step.status);

            return (
              <button
                key={step.status}
                type="button"
                onClick={() => setInspectedStage(step.status)}
                aria-pressed={isInspected}
                className={`relative min-w-0 w-full flex flex-col items-center text-center rounded-lg py-1.5 px-1.5 md:px-1 cursor-pointer transition-colors ${
                  isInspected
                    ? 'bg-blue-50/70 dark:bg-blue-950/30 ring-1 ring-blue-500/60'
                    : 'bg-slate-50/60 dark:bg-slate-900/40 md:bg-transparent md:dark:bg-transparent hover:bg-slate-50 dark:hover:bg-slate-800/40'
                }`}
              >
                {/* Split horizontal connector tracks on md+ so lines never overflow button bounds */}
                {idx > 0 && (
                  <div
                    aria-hidden="true"
                    className={`hidden md:block absolute top-5 left-0 w-1/2 h-0.5 z-0 ${
                      leftCompleted
                        ? 'bg-emerald-500'
                        : 'bg-slate-200 dark:bg-slate-800'
                    }`}
                  />
                )}
                {idx < summary.steps.length - 1 && (
                  <div
                    aria-hidden="true"
                    className={`hidden md:block absolute top-5 right-0 w-1/2 h-0.5 z-0 ${
                      rightCompleted
                        ? 'bg-emerald-500'
                        : 'bg-slate-200 dark:bg-slate-800'
                    }`}
                  />
                )}

                {/* Node Circle */}
                <div
                  className={`relative z-10 w-7 h-7 md:w-8 md:h-8 rounded-lg flex items-center justify-center border text-xs font-mono font-bold transition-colors ${
                    isDone
                      ? 'bg-emerald-600 border-emerald-500 text-white'
                      : isCurrent
                        ? summary.isException
                          ? 'bg-red-600 border-red-400 text-white ring-2 ring-red-500/30'
                          : 'bg-blue-600 border-blue-400 text-white ring-2 ring-blue-500/30'
                        : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-400'
                  }`}
                >
                  {isDone ? <Check className="w-3.5 h-3.5 md:w-4 md:h-4" /> : step.stepNumber}
                </div>

                {/* Stage Label & Metadata */}
                <div className="mt-1.5 w-full min-w-0 px-0.5 space-y-0.5">
                  <div
                    className={`text-[11px] font-semibold leading-tight break-words ${
                      isInspected || isCurrent
                        ? 'text-blue-600 dark:text-blue-400'
                        : isDone
                          ? 'text-slate-900 dark:text-slate-100'
                          : 'text-slate-400 dark:text-slate-500'
                    }`}
                  >
                    {meta.label}
                  </div>
                  {!compact && (
                    <div className="text-[10px] text-slate-400 truncate">{owner}</div>
                  )}
                  {step.historyEntry && (
                    <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400 truncate">
                      {formatDateID(step.historyEntry.timestamp)}
                    </div>
                  )}
                </div>
              </button>
            );
          })}
        </div>

          {/* Exception Branch Visual Connector if Order is in Exception State */}
          {summary.isException && summary.exceptionStatus && (
            <button
              type="button"
              onClick={() => setInspectedStage(summary.exceptionStatus!)}
              className={`w-full text-left mt-2 pt-2.5 border-t border-dashed border-red-500/40 flex flex-wrap items-center justify-between gap-3 px-3 py-2.5 rounded-lg bg-red-500/10 border cursor-pointer ${
                inspectedStage === summary.exceptionStatus
                  ? 'border-red-500 ring-1 ring-red-500/50'
                  : 'border-red-500/30'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <AlertTriangle className="w-4 h-4 text-red-500 shrink-0" />
                <div className="text-xs">
                  <span className="font-semibold text-red-600 dark:text-red-400">
                    Jalur Pengecualian Aktif: {ORDER_STATUS_META[summary.exceptionStatus].label}
                  </span>
                  <span className="text-slate-600 dark:text-slate-300 ml-2">
                    · Beralih setelah tahap {summary.currentStepNumber} (
                    {ORDER_STATUS_META[summary.steps[summary.currentStepNumber - 1].status].label})
                  </span>
                </div>
              </div>
              <span className="text-[11px] font-medium text-red-600 dark:text-red-400 shrink-0">
                Kelola Tahap
              </span>
            </button>
          )}
      </div>

      {/* Per-Stage Operational Control & Workflow Panel */}
      {!compact && (
        <OrderStageControlPanel
          order={order}
          inspectedStage={inspectedStage}
          allBusinessOrders={bizOrders}
          customer={customer}
          suppliers={suppliers}
          products={bizProducts}
          purchaseOrders={purchaseOrders}
          onAdvanceStatus={onAdvanceStatus}
          onGeneratePo={onGeneratePo}
          onLaunchWa={handleLaunchWa}
        />
      )}

      {!onLaunchWa && (
        <WhatsAppQuickModal
          open={Boolean(localWaContext)}
          onClose={() => setLocalWaContext(null)}
          context={localWaContext}
        />
      )}
    </div>
  );
}

interface OrderProgress2DProps {
  orders: Order[];
  suppliers: Supplier[];
  purchaseOrders: PurchaseOrder[];
  selectedOrderId: string | null;
  onSelectOrder: (orderId: string) => void;
  onAdvanceStatus: (
    orderId: string,
    nextStatus: OrderStatus,
    note?: string,
    trackingNumber?: string
  ) => boolean;
  onGeneratePo?: (supplierId: string, orderIds: string[]) => void;
  onOpenOrderDetail?: (orderId: string) => void;
  onOpenInvoice?: (order: Order) => void;
  onLaunchWa?: (ctx: WhatsAppQuickLaunchContext) => void;
}

export function OrderProgress2D({
  orders,
  suppliers,
  purchaseOrders,
  selectedOrderId,
  onSelectOrder,
  onAdvanceStatus,
  onGeneratePo,
  onOpenOrderDetail,
  onOpenInvoice,
  onLaunchWa,
}: OrderProgress2DProps) {
  const [focusedStage, setFocusedStage] = useState<'ALL_ACTIVE' | OrderStatus>('ALL_ACTIVE');
  const [orderSearch, setOrderSearch] = useState('');

  const pipeline = useMemo(() => calculateOverallOrderPipeline(orders), [orders]);

  // Default to selectedOrderId, or first active in-progress order, or first order
  const inspectedOrder = useMemo(() => {
    if (selectedOrderId) {
      const found = orders.find((o) => o.id === selectedOrderId);
      if (found) return found;
    }
    return (
      orders.find(
        (o) =>
          o.fulfillmentStatus !== 'COMPLETED' &&
          o.fulfillmentStatus !== 'CANCELLED' &&
          o.fulfillmentStatus !== 'REFUNDED'
      ) || orders[0] || null
    );
  }, [orders, selectedOrderId]);

  const stageOrders = useMemo(() => {
    const q = orderSearch.trim().toLowerCase();
    const base =
      focusedStage === 'ALL_ACTIVE'
        ? orders.filter(
            (o) =>
              o.fulfillmentStatus !== 'COMPLETED' &&
              o.fulfillmentStatus !== 'CANCELLED' &&
              o.fulfillmentStatus !== 'REFUNDED'
          )
        : orders.filter((o) => o.fulfillmentStatus === focusedStage);

    if (!q) return base;
    return base.filter(
      (o) =>
        o.orderNumber.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q) ||
        o.trackingNumber.toLowerCase().includes(q)
    );
  }, [orders, focusedStage, orderSearch]);

  const completedPct = pipeline.completionRatePercent;
  const activePct =
    pipeline.totalCount > 0 ? Math.round((pipeline.activeCount / pipeline.totalCount) * 100) : 0;
  const exceptionPct = Math.max(0, 100 - completedPct - activePct);

  return (
    <div className="space-y-4" data-testid="order-progress-2d-board">
      {/* 1. OVERALL ORDERS 2D PROGRESS */}
      <Surface className="p-4 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Progress 2D Keseluruhan Pesanan
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Pantau sebaran seluruh pesanan dari masuk hingga selesai, identifikasi titik antrean, dan klik tahap untuk memfilter.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-xs">
            <div>
              <span className="text-slate-500 dark:text-slate-400">Selesai: </span>
              <span className="font-mono font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                {pipeline.completedCount}/{pipeline.totalCount} ({completedPct}%)
              </span>
            </div>
            <div>
              <span className="text-slate-500 dark:text-slate-400">Aktif Berjalan: </span>
              <span className="font-mono font-bold tabular-nums text-blue-600 dark:text-blue-400">
                {pipeline.activeCount}
              </span>
            </div>
            <div>
              <span className="text-slate-500 dark:text-slate-400">Perlu Tindakan: </span>
              <span className="font-mono font-bold tabular-nums text-amber-600 dark:text-amber-400">
                {pipeline.attentionCount}
              </span>
            </div>
            {pipeline.bottleneckStage && (
              <div>
                <span className="text-slate-500 dark:text-slate-400">Antrean Terpadat: </span>
                <span className="font-semibold text-amber-600 dark:text-amber-400">
                  {ORDER_STATUS_META[pipeline.bottleneckStage].label}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Segmented Overall Progress Bar */}
        <div className="space-y-1.5">
          <div className="w-full h-3 rounded-sm bg-slate-100 dark:bg-slate-800 overflow-hidden flex">
            <div
              className="bg-emerald-500 h-full transition-all duration-300"
              style={{ width: `${completedPct}%` }}
              title={`Selesai/Terkirim: ${pipeline.completedCount}`}
            />
            <div
              className="bg-blue-600 h-full transition-all duration-300"
              style={{ width: `${activePct}%` }}
              title={`Aktif Diproses: ${pipeline.activeCount}`}
            />
            <div
              className="bg-rose-500/80 h-full transition-all duration-300"
              style={{ width: `${exceptionPct}%` }}
              title={`Batal/Retur/Kendala: ${pipeline.exceptionCount}`}
            />
          </div>
          <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500" />
              Selesai / Terkirim ({pipeline.completedCount})
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-blue-600" />
              Sedang Diproses ({pipeline.activeCount})
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-rose-500/80" />
              Kendala / Batal / Retur ({pipeline.exceptionCount})
            </span>
          </div>
        </div>

        {/* 2D Horizontal 8-Stage Pipeline Map */}
        <div className="overflow-x-auto pb-2">
          <div className="min-w-[900px] grid grid-cols-8 gap-2">
            {pipeline.stages.map((bucket, idx) => {
              const meta = ORDER_STATUS_META[bucket.status];
              const isSelected = focusedStage === bucket.status;
              const isBottleneck = pipeline.bottleneckStage === bucket.status;
              const owner = getOrderStageOwnerRole(bucket.status);

              return (
                <button
                  key={bucket.status}
                  type="button"
                  onClick={() => {
                    const nextStage = isSelected ? 'ALL_ACTIVE' : bucket.status;
                    setFocusedStage(nextStage);
                    if (nextStage !== 'ALL_ACTIVE') {
                      const firstInStage = orders.find((o) => o.fulfillmentStatus === nextStage);
                      if (firstInStage) onSelectOrder(firstInStage.id);
                    }
                  }}
                  className={`relative text-left p-2.5 rounded-lg border transition-colors cursor-pointer flex flex-col justify-between min-h-[112px] ${
                    isSelected
                      ? 'bg-blue-50/70 dark:bg-blue-950/40 border-blue-500'
                      : isBottleneck
                        ? 'bg-amber-50/40 dark:bg-amber-950/20 border-amber-500/60 hover:border-amber-400'
                        : 'bg-slate-50/70 dark:bg-slate-900/60 border-slate-200 dark:border-slate-800 hover:border-slate-400 dark:hover:border-slate-600'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-mono text-[10px] font-semibold text-slate-400">
                        {idx + 1}/8 · {owner}
                      </span>
                      {idx < pipeline.stages.length - 1 && (
                        <ArrowRight className="w-3 h-3 text-slate-400 shrink-0" />
                      )}
                    </div>
                    <div className={`text-xs font-semibold mt-1 leading-tight ${meta.textColor}`}>
                      {meta.label}
                    </div>
                  </div>

                  <div className="mt-2 pt-2 border-t border-slate-200/70 dark:border-slate-800">
                    <div className="flex items-baseline justify-between">
                      <span className="font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-white">
                        {bucket.count}
                      </span>
                      <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                        {bucket.sharePercent}%
                      </span>
                    </div>
                    <div className="font-mono text-[10px] text-slate-500 dark:text-slate-400 truncate tabular-nums">
                      {bucket.totalValue > 0 ? formatCompactIDR(bucket.totalValue) : 'Rp 0'}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Exceptions Row */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-slate-500 dark:text-slate-400 font-medium">
              Status Pengecualian:
            </span>
            {pipeline.exceptions.map((ex) => {
              const meta = ORDER_STATUS_META[ex.status];
              const isSelected = focusedStage === ex.status;
              return (
                <button
                  key={ex.status}
                  type="button"
                  onClick={() => {
                    const nextStage = isSelected ? 'ALL_ACTIVE' : ex.status;
                    setFocusedStage(nextStage);
                    if (nextStage !== 'ALL_ACTIVE') {
                      const firstInEx = orders.find((o) => o.fulfillmentStatus === nextStage);
                      if (firstInEx) onSelectOrder(firstInEx.id);
                    }
                  }}
                  className={`px-2.5 py-1 rounded-md border text-xs cursor-pointer transition-colors ${
                    isSelected
                      ? 'bg-red-500/15 border-red-500 text-red-600 dark:text-red-400 font-semibold'
                      : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-slate-400'
                  }`}
                >
                  {meta.label}: <span className="font-mono font-semibold tabular-nums">{ex.count}</span>
                </button>
              );
            })}
          </div>
          {focusedStage !== 'ALL_ACTIVE' && (
            <button
              type="button"
              onClick={() => setFocusedStage('ALL_ACTIVE')}
              className="text-xs text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
            >
              Tampilkan Semua Pesanan Aktif
            </button>
          )}
        </div>
      </Surface>

      {/* 2. PER-ORDER 2D PROGRESS + STAGE QUEUE */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* Left: Stage Order Queue Selector */}
        <Surface className="xl:col-span-4 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-700 dark:text-slate-200">
              {focusedStage === 'ALL_ACTIVE'
                ? `Antrean Aktif (${stageOrders.length})`
                : `${ORDER_STATUS_META[focusedStage].label} (${stageOrders.length})`}
            </h3>
            <span className="text-[11px] text-slate-400">Klik untuk inspeksi 2D</span>
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={orderSearch}
              onChange={(e) => setOrderSearch(e.target.value)}
              placeholder="Cari nomor order, nama, resi..."
              className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
            />
          </div>

          <div className="space-y-2 max-h-[540px] overflow-y-auto pr-1">
            {stageOrders.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                Tidak ada pesanan pada filter tahap ini.
              </div>
            ) : (
              stageOrders.map((ord) => {
                const prog = calculateOrderProgressSummary(ord);
                const isSelected = inspectedOrder?.id === ord.id;
                return (
                  <button
                    key={ord.id}
                    type="button"
                    onClick={() => onSelectOrder(ord.id)}
                    className={`w-full text-left p-2.5 rounded-lg border transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-blue-50/70 dark:bg-blue-950/40 border-blue-500'
                        : 'bg-slate-50/60 dark:bg-slate-900/50 border-slate-200 dark:border-slate-800 hover:border-slate-400 dark:hover:border-slate-600'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-bold text-slate-900 dark:text-white">
                        {ord.orderNumber}
                      </span>
                      <span className="font-mono text-[11px] font-semibold tabular-nums text-blue-600 dark:text-blue-400">
                        {prog.progressPercent}%
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                      <span className="truncate">{ord.customerName}</span>
                      <span className="font-mono tabular-nums shrink-0">
                        {formatCompactIDR(ord.totalOrderValue)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 mt-1.5">
                      <OrderStatusText status={ord.fulfillmentStatus} />
                      <span className="text-[10px] text-slate-400">{prog.ownerRole}</span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </Surface>

        {/* Right: Selected Individual Order 2D Diagram + Operational Stage Controls */}
        <Surface className="xl:col-span-8 p-4">
          {inspectedOrder ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-slate-700 dark:text-slate-200">
                  {inspectedOrder.fulfillmentStatus === 'SHIPPED' ? (
                    <Truck className="w-4 h-4 text-blue-500" />
                  ) : inspectedOrder.fulfillmentStatus === 'COMPLETED' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                  ) : inspectedOrder.fulfillmentStatus === 'VERIFICATION' ? (
                    <UserCheck className="w-4 h-4 text-blue-500" />
                  ) : (
                    <Package className="w-4 h-4 text-amber-500" />
                  )}
                  <span>Progress 2D & Kontrol Operasional Per Tahap</span>
                </div>
                <span className="text-[11px] text-slate-400">
                  {inspectedOrder.items[0]?.productName} ({inspectedOrder.items[0]?.quantity}x)
                </span>
              </div>

              <SingleOrderProgress2D
                order={inspectedOrder}
                suppliers={suppliers}
                purchaseOrders={purchaseOrders}
                onAdvanceStatus={onAdvanceStatus}
                onGeneratePo={onGeneratePo}
                onOpenDetail={onOpenOrderDetail}
                onOpenInvoice={onOpenInvoice}
                onLaunchWa={onLaunchWa}
              />
            </div>
          ) : (
            <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
              Pilih salah satu pesanan untuk melihat diagram progress 2D per pesanan.
            </div>
          )}
        </Surface>
      </div>
    </div>
  );
}
