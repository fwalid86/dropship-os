import { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  ArrowRight,
  Calendar,
  Map as MapIcon,
  TrendingUp,
} from 'lucide-react';
import { useAppStore } from '../stores/useAppStore';
import {
  calculateDashboardMetrics,
  calculateUnitEconomics,
} from '../utils/businessLogic';
import {
  filterOrdersByHub,
  filterProductsByHub,
  filterPurchaseOrdersByHub,
  filterTransactionsByHub,
} from '../utils/hubFilter';
import { HubSupplierFilter } from '../components/logistics/HubSupplierFilter';
import {
  formatCompactIDR,
  formatDateID,
  formatIDR,
  formatPercent,
} from '../utils/formatters';
import {
  buildDailyWorkflowStages,
  getOrderNextGuidance,
} from '../utils/processFlow';
import {
  addDaysToDateKey,
  getDateRangeBounds,
  getJakartaDateParts,
  getJakartaTodayKey,
  isIsoDateWithinRange,
  toJakartaDateKey,
} from '../utils/dateUtils';
import { getRolePermissions } from '../utils/rbac';
import {
  Button,
  DataOriginNote,
  OrderStatusText,
  SectionHeader,
  Surface,
} from '../components/ui/Primitives';

type DateRangeKey = 'today' | '7d' | '30d' | 'month' | 'custom';

export function OverviewPage() {
  const activeBusinessId = useAppStore((s) => s.activeBusinessId);
  const orders = useAppStore((s) => s.orders);
  const products = useAppStore((s) => s.products);
  const suppliers = useAppStore((s) => s.suppliers);
  const purchaseOrders = useAppStore((s) => s.purchaseOrders);
  const transactions = useAppStore((s) => s.transactions);
  const events = useAppStore((s) => s.events);
  const selectedHubSupplierId = useAppStore((s) => s.selectedHubSupplierId);
  const setSelectedHubSupplierId = useAppStore((s) => s.setSelectedHubSupplierId);
  const setActivePage = useAppStore((s) => s.setActivePage);
  const setSelectedOrderId = useAppStore((s) => s.setSelectedOrderId);
  const setQuickCreateOrderOpen = useAppStore((s) => s.setQuickCreateOrderOpen);

  const activeRole = useAppStore((s) => s.activeRole);
  const perms = getRolePermissions(activeRole);

  const [range, setRange] = useState<DateRangeKey>('30d');
  const [customStart, setCustomStart] = useState(() => addDaysToDateKey(getJakartaTodayKey(), -30));
  const [customEnd, setCustomEnd] = useState(() => getJakartaTodayKey());

  const bizOrders = useMemo(
    () => orders.filter((o) => o.businessId === activeBusinessId),
    [orders, activeBusinessId]
  );
  const bizProducts = useMemo(
    () => products.filter((p) => p.businessId === activeBusinessId),
    [products, activeBusinessId]
  );
  const bizSuppliers = useMemo(
    () => suppliers.filter((s) => s.businessId === activeBusinessId),
    [suppliers, activeBusinessId]
  );
  const bizPos = useMemo(
    () => purchaseOrders.filter((po) => po.businessId === activeBusinessId),
    [purchaseOrders, activeBusinessId]
  );
  const bizTx = useMemo(
    () => transactions.filter((t) => t.businessId === activeBusinessId),
    [transactions, activeBusinessId]
  );

  const hubOrders = useMemo(
    () => filterOrdersByHub(bizOrders, selectedHubSupplierId),
    [bizOrders, selectedHubSupplierId]
  );
  const hubProducts = useMemo(
    () => filterProductsByHub(bizProducts, selectedHubSupplierId),
    [bizProducts, selectedHubSupplierId]
  );
  const hubPos = useMemo(
    () => filterPurchaseOrdersByHub(bizPos, selectedHubSupplierId),
    [bizPos, selectedHubSupplierId]
  );
  const hubTx = useMemo(
    () => filterTransactionsByHub(bizTx, bizOrders, bizPos, selectedHubSupplierId),
    [bizTx, bizOrders, bizPos, selectedHubSupplierId]
  );

  const filteredData = useMemo(() => {
    const todayParts = getJakartaDateParts();
    const bounds =
      range === 'today'
        ? getDateRangeBounds('TODAY')
        : range === '7d'
          ? getDateRangeBounds('7D')
          : range === 'month'
            ? getDateRangeBounds('MONTH')
            : range === 'custom'
              ? getDateRangeBounds('CUSTOM', customStart, customEnd)
              : { startKey: addDaysToDateKey(todayParts.dateKey, -29), endKey: todayParts.dateKey };

    const fOrders = hubOrders.filter((o) => isIsoDateWithinRange(o.orderDate, bounds));
    const fTx = hubTx.filter((tx) => isIsoDateWithinRange(tx.date, bounds));

    return { orders: fOrders, transactions: fTx };
  }, [hubOrders, hubTx, range, customStart, customEnd]);

  const metrics = useMemo(
    () => calculateDashboardMetrics(filteredData.orders, filteredData.transactions, hubPos),
    [filteredData, hubPos]
  );

  // Daily trend chart data
  const chartSeries = useMemo(() => {
    const dayMap = new Map<
      string,
      { day: string; revenue: number; grossProfit: number; ordersCount: number }
    >();

    for (const o of filteredData.orders) {
      if (o.fulfillmentStatus === 'CANCELLED' || o.fulfillmentStatus === 'REFUNDED') continue;
      const key = toJakartaDateKey(o.orderDate);
      const existing = dayMap.get(key) || {
        day: key.slice(5),
        revenue: 0,
        grossProfit: 0,
        ordersCount: 0,
      };
      const cogs = o.items.reduce((s, i) => s + i.purchaseCost * i.quantity, 0);
      const netRev = o.subtotal - o.discount;
      existing.revenue += netRev;
      existing.grossProfit += netRev - cogs;
      existing.ordersCount += 1;
      dayMap.set(key, existing);
    }

    return Array.from(dayMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([, v]) => v);
  }, [filteredData.orders]);

  // Sales by channel
  const channelStats = useMemo(() => {
    const map = new Map<string, { channel: string; revenue: number; orders: number }>();
    for (const o of filteredData.orders) {
      if (o.fulfillmentStatus === 'CANCELLED') continue;
      const curr = map.get(o.channelType) || { channel: o.channelType, revenue: 0, orders: 0 };
      curr.revenue += o.subtotal - o.discount;
      curr.orders += 1;
      map.set(o.channelType, curr);
    }
    return Array.from(map.values()).sort((a, b) => b.revenue - a.revenue);
  }, [filteredData.orders]);

  // Top-selling & most profitable products
  const productPerf = useMemo(() => {
    const unitsMap = new Map<string, { name: string; units: number; revenue: number }>();
    for (const o of filteredData.orders) {
      if (o.fulfillmentStatus === 'CANCELLED' || o.fulfillmentStatus === 'REFUNDED') continue;
      for (const item of o.items) {
        const curr = unitsMap.get(item.productId) || {
          name: item.productName,
          units: 0,
          revenue: 0,
        };
        curr.units += item.quantity;
        curr.revenue += item.sellingPrice * item.quantity;
        unitsMap.set(item.productId, curr);
      }
    }
    const topSelling = Array.from(unitsMap.values())
      .sort((a, b) => b.units - a.units)
      .slice(0, 5);

    const mostProfitable = hubProducts
      .map((p) => {
        const cost = p.supplierLinks[0]?.purchasePrice ?? p.variants[0]?.supplierCost ?? 0;
        const econ = calculateUnitEconomics({
          sellingPrice: p.sellingPrice,
          purchaseCost: cost,
          marketplaceFeePercent: p.estimatedMarketplaceFeePercent,
          shippingSubsidy: p.estimatedShippingSubsidy,
          adCostPerUnit: p.estimatedAdCostPerUnit,
        });
        return {
          id: p.id,
          name: p.name,
          grossPerUnit: econ.grossProfitPerUnit,
          netPerUnit: econ.estimatedNetProfitPerUnit,
          marginPct: econ.estimatedNetMarginPercent,
        };
      })
      .sort((a, b) => b.netPerUnit - a.netPerUnit)
      .slice(0, 5);

    return { topSelling, mostProfitable };
  }, [filteredData.orders, hubProducts]);

  // Low stock alerts
  const lowStockVariants = useMemo(() => {
    const list: Array<{ productName: string; variantName: string; sku: string; stock: number }> =
      [];
    for (const p of hubProducts) {
      for (const v of p.variants) {
        if (v.supplierStock <= v.minStockAlert) {
          list.push({
            productName: p.name,
            variantName: v.name,
            sku: v.sku,
            stock: v.supplierStock,
          });
        }
      }
    }
    return list.sort((a, b) => a.stock - b.stock).slice(0, 5);
  }, [hubProducts]);

  const workflowStages = useMemo(
    () => buildDailyWorkflowStages(hubOrders, hubPos),
    [hubOrders, hubPos]
  );

  const poOrderIds = useMemo(
    () => new Set(hubPos.flatMap((po) => po.items.map((i) => i.orderId))),
    [hubPos]
  );

  const pendingActionOrders = useMemo(
    () =>
      hubOrders
        .filter((o) =>
          [
            'NEW',
            'VERIFICATION',
            'VERIFIED',
            'WAITING FOR SUPPLIER',
            'SUPPLIER PROCESSING',
            'READY TO SHIP',
            'FAILED DELIVERY',
            'RETURNED',
            'DISPUTED',
          ].includes(o.fulfillmentStatus)
        )
        .slice(0, 6),
    [hubOrders]
  );

  const primaryNextStage = useMemo(() => {
    const priorityOrder = workflowStages.find(
      (s) => s.stepNumber <= 3 && s.count > 0
    );
    return priorityOrder || workflowStages[0];
  }, [workflowStages]);

  const kpiCards = [
    {
      label: 'Pendapatan Diakui',
      value: formatIDR(metrics.recognizedRevenue),
      sub: `${metrics.totalOrders} pesanan · Rata-rata ${formatCompactIDR(metrics.averageOrderValue)}`,
    },
    {
      label: perms.canViewNetProfit ? 'Laba Bersih (Aktual)' : 'Laba Kotor (Gross)',
      value: perms.canViewNetProfit ? formatIDR(metrics.netProfit) : formatIDR(metrics.grossProfit),
      sub: perms.canViewNetProfit
        ? `Margin bersih ${formatPercent(metrics.profitMarginPercent)} setelah biaya`
        : `Terkunci untuk peran ${activeRole} (khusus Finance/Owner)`,
      highlight:
        (perms.canViewNetProfit ? metrics.netProfit : metrics.grossProfit) >= 0
          ? 'text-emerald-600 dark:text-emerald-400'
          : 'text-red-500',
    },
    {
      label: 'Perlu Tindakan Hari Ini',
      value: String(metrics.pendingOrders),
      sub: `Butuh cek bayar, PO supplier, atau input resi`,
      highlight: metrics.pendingOrders > 0 ? 'text-amber-600 dark:text-amber-400' : undefined,
    },
    {
      label: 'Pesanan Selesai',
      value: String(metrics.completedOrders),
      sub: `Terkirim & tuntas · HPP ${formatCompactIDR(metrics.totalCogs)}`,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header & Date Filter Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h1 className="text-xl font-bold text-slate-900 dark:text-white">
              Ringkasan Operasional Bisnis
            </h1>
            <DataOriginNote label="Data Demo Indonesia · Terkalkulasi Otomatis" />
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Seluruh angka pendapatan, HPP, dan laba dihitung langsung dari buku besar pesanan dan transaksi.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <HubSupplierFilter
            suppliers={bizSuppliers}
            orders={bizOrders}
            value={selectedHubSupplierId}
            onChange={setSelectedHubSupplierId}
            compact
          />
          <div className="inline-flex items-center p-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 max-w-full overflow-x-auto">
            {(
              [
                ['today', 'Hari Ini'],
                ['7d', '7 Hari'],
                ['30d', '30 Hari'],
                ['month', 'Bulan Ini'],
                ['custom', 'Kustom'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setRange(key)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  range === key
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {range === 'custom' && (
            <div className="flex items-center gap-1.5 text-xs">
              <Calendar className="w-3.5 h-3.5 text-slate-400" />
              <input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                aria-label="Tanggal mulai"
                className="px-2 py-1 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono text-xs"
              />
              <span>–</span>
              <input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                aria-label="Tanggal selesai"
                className="px-2 py-1 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono text-xs"
              />
            </div>
          )}

          <Button variant="secondary" size="sm" onClick={() => setActivePage('world')}>
            <MapIcon className="w-3.5 h-3.5" />
            <span>Lacak Pengiriman</span>
          </Button>
        </div>
      </div>

      {/* Guided 5-Step Daily Operational Workflow */}
      <Surface className="p-4 sm:p-5 space-y-4" data-testid="guided-daily-workflow">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Alur Kerja Harian Toko (Ikuti Berurutan dari Kiri ke Kanan)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Setiap pesanan berjalan bertahap agar pembayaran aman dan PO ke supplier tidak salah kirim.
            </p>
          </div>
          {primaryNextStage && primaryNextStage.count > 0 && (
            <Button
              size="sm"
              onClick={() => setActivePage(primaryNextStage.targetPage)}
              className="shrink-0"
            >
              <span>
                Kerjakan Tahap {primaryNextStage.stepNumber}: {primaryNextStage.title} ({primaryNextStage.count})
              </span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {workflowStages.map((stage) => {
            const isPriority = primaryNextStage?.key === stage.key && stage.count > 0;
            return (
              <button
                key={stage.key}
                type="button"
                onClick={() => setActivePage(stage.targetPage)}
                className={`text-left p-3.5 rounded-xl border transition-colors cursor-pointer flex flex-col justify-between gap-2.5 ${
                  isPriority
                    ? 'bg-blue-50/70 dark:bg-blue-950/30 border-blue-500/50 hover:border-blue-500'
                    : 'bg-slate-50 dark:bg-slate-900/70 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-mono font-semibold text-blue-600 dark:text-blue-400">
                      Tahap {stage.stepNumber}
                    </span>
                    <span
                      className={`font-mono text-sm font-bold tabular-nums ${
                        stage.count > 0 && stage.urgency === 'attention'
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-slate-900 dark:text-white'
                      }`}
                    >
                      {stage.count} order
                    </span>
                  </div>
                  <div className="text-xs font-bold text-slate-900 dark:text-white mt-1">
                    {stage.title}
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                    {stage.subtitle}
                  </p>
                </div>

                <div className="pt-2 border-t border-slate-200/80 dark:border-slate-800 flex items-center justify-between text-[11px]">
                  <span className="font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                    {formatCompactIDR(stage.valueTotal)}
                  </span>
                  <span className="inline-flex items-center gap-1 font-semibold text-blue-600 dark:text-blue-400">
                    <span>Buka</span>
                    <ArrowRight className="w-3 h-3" />
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </Surface>

      {/* 4 High-Signal KPI Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        {kpiCards.map((kpi) => (
          <Surface key={kpi.label} className="p-4">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {kpi.label}
            </div>
            <div
              className={`mt-1.5 text-xl font-bold font-mono tabular-nums ${
                kpi.highlight || 'text-slate-900 dark:text-white'
              }`}
            >
              {kpi.value}
            </div>
            <div className="mt-1 text-[11px] text-slate-400 dark:text-slate-500 truncate">
              {kpi.sub}
            </div>
          </Surface>
        ))}
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <Surface className="xl:col-span-2 p-5">
          <SectionHeader
            title="Tren Pendapatan & Laba Kotor"
            subtitle="Akumulasi nilai order valid harian (IDR)"
          />
          <div className="h-64 mt-4">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartSeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" />
                <XAxis dataKey="day" tick={{ fontSize: 11, fill: '#94A3B8' }} />
                <YAxis
                  tick={{ fontSize: 11, fill: '#94A3B8' }}
                  tickFormatter={(v) => `${Math.round(Number(v) / 1000)}rb`}
                />
                <Tooltip
                  formatter={(value) => formatIDR(Number(value ?? 0))}
                  contentStyle={{
                    backgroundColor: '#0F172A',
                    borderColor: '#1E293B',
                    borderRadius: '8px',
                    fontSize: '12px',
                    color: '#F8FAFC',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="revenue"
                  name="Pendapatan"
                  stroke="#3B82F6"
                  fill="#3B82F6"
                  fillOpacity={0.18}
                  strokeWidth={2}
                />
                <Area
                  type="monotone"
                  dataKey="grossProfit"
                  name="Laba Kotor"
                  stroke="#10B981"
                  fill="#10B981"
                  fillOpacity={0.15}
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Surface>

        <Surface className="p-5">
          <SectionHeader
            title="Volume Pesanan Harian"
            subtitle="Jumlah order masuk per hari"
          />
          <div className="h-64 mt-4">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartSeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" />
                <XAxis dataKey="day" tick={{ fontSize: 11, fill: '#94A3B8' }} />
                <YAxis tick={{ fontSize: 11, fill: '#94A3B8' }} allowDecimals={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0F172A',
                    borderColor: '#1E293B',
                    borderRadius: '8px',
                    fontSize: '12px',
                    color: '#F8FAFC',
                  }}
                />
                <Bar dataKey="ordersCount" name="Pesanan" fill="#3B82F6" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Surface>
      </div>

      {/* Middle Insights: Channels, Top Products, Most Profitable, Supplier Performance */}
      <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* Sales by Channel */}
        <Surface className="p-4">
          <SectionHeader
            title="Penjualan per Kanal"
            action={
              <button
                type="button"
                onClick={() => setActivePage('channels')}
                className="text-xs text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
              >
                Detail
              </button>
            }
          />
          <div className="mt-3 space-y-2.5">
            {channelStats.map((ch) => (
              <div key={ch.channel} className="flex items-center justify-between text-xs">
                <div>
                  <div className="font-medium text-slate-800 dark:text-slate-200">
                    {ch.channel}
                  </div>
                  <div className="text-[11px] text-slate-400">{ch.orders} pesanan</div>
                </div>
                <div className="font-mono font-semibold tabular-nums">
                  {formatCompactIDR(ch.revenue)}
                </div>
              </div>
            ))}
          </div>
        </Surface>

        {/* Top-Selling Products */}
        <Surface className="p-4">
          <SectionHeader
            title="Produk Terlaris"
            action={
              <button
                type="button"
                onClick={() => setActivePage('products')}
                className="text-xs text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
              >
                Katalog
              </button>
            }
          />
          <div className="mt-3 space-y-2.5">
            {productPerf.topSelling.map((p) => (
              <div key={p.name} className="flex items-center justify-between gap-2 text-xs">
                <div className="truncate font-medium text-slate-800 dark:text-slate-200">
                  {p.name}
                </div>
                <div className="font-mono text-slate-500 dark:text-slate-400 shrink-0 tabular-nums">
                  {p.units} unit
                </div>
              </div>
            ))}
          </div>
        </Surface>

        {/* Most Profitable Products */}
        <Surface className="p-4">
          <SectionHeader title="Estimasi Laba Bersih Tertinggi" />
          <div className="mt-3 space-y-2.5">
            {productPerf.mostProfitable.map((p) => (
              <div key={p.id} className="flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <div className="truncate font-medium text-slate-800 dark:text-slate-200">
                    {p.name}
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Estimasi bersih · {formatPercent(p.marginPct)}
                  </div>
                </div>
                <div className="font-mono font-semibold text-emerald-600 dark:text-emerald-400 shrink-0 tabular-nums">
                  {formatIDR(p.netPerUnit)}
                </div>
              </div>
            ))}
          </div>
        </Surface>

        {/* Supplier Performance */}
        <Surface className="p-4">
          <SectionHeader
            title="Performa Supplier"
            action={
              <button
                type="button"
                onClick={() => setActivePage('suppliers')}
                className="text-xs text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
              >
                Semua
              </button>
            }
          />
          <div className="mt-3 space-y-2.5">
            {bizSuppliers.slice(0, 5).map((sup) => (
              <div key={sup.id} className="flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <div className="truncate font-medium text-slate-800 dark:text-slate-200">
                    {sup.name}
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Proses {sup.avgProcessingHours} jam · {sup.city}
                  </div>
                </div>
                <div className="font-mono text-xs font-semibold tabular-nums">
                  {sup.rating.toFixed(1)}/5
                </div>
              </div>
            ))}
          </div>
        </Surface>
      </div>

      {/* Bottom Operational Lists */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        {/* Guided Pending Action Queue */}
        <Surface className="p-4">
          <SectionHeader
            title="Prioritas Pesanan Perlu Tindakan"
            subtitle="Klik pesanan untuk langsung mengerjakan langkah berikutnya"
            action={
              <Button size="sm" variant="ghost" onClick={() => setActivePage('orders')}>
                <span>Semua</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Button>
            }
          />
          <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
            {pendingActionOrders.length === 0 ? (
              <p className="text-xs text-slate-400 py-4">Semua pesanan sudah tertangani.</p>
            ) : (
              pendingActionOrders.map((o) => {
                const guidance = getOrderNextGuidance(o, poOrderIds.has(o.id));
                return (
                  <button
                    key={o.id}
                    type="button"
                    onClick={() => {
                      setSelectedOrderId(o.id);
                      setActivePage(guidance.targetPage);
                    }}
                    className="w-full py-2.5 flex items-center justify-between gap-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 px-1 rounded transition-colors cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-xs">
                        <span className="font-mono font-semibold">{o.orderNumber}</span>
                        <OrderStatusText status={o.fulfillmentStatus} />
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">
                        {o.customerName} · {guidance.actionLabel}
                      </div>
                    </div>
                    <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  </button>
                );
              })
            )}
          </div>
        </Surface>

        {/* Recent Transactions + Low Stock */}
        <Surface className="p-4 space-y-5">
          <div>
            <SectionHeader
              title="Transaksi Terakhir"
              action={
                <button
                  type="button"
                  onClick={() => setActivePage('finance')}
                  className="text-xs text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                >
                  Buku Kas
                </button>
              }
            />
            <div className="mt-2.5 divide-y divide-slate-100 dark:divide-slate-800">
              {filteredData.transactions.slice(0, 4).map((t) => (
                <div key={t.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <div className="truncate font-medium">{t.description}</div>
                    <div className="text-[11px] text-slate-400 font-mono">
                      {formatDateID(t.date)}
                    </div>
                  </div>
                  <div
                    className={`font-mono font-semibold tabular-nums shrink-0 ${
                      t.type === 'INFLOW'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {t.type === 'INFLOW' ? '+' : '-'}
                    {formatIDR(t.amount)}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="pt-3 border-t border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-600 dark:text-amber-400 mb-2">
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>Peringatan Stok Supplier Menipis</span>
            </div>
            <div className="space-y-1.5">
              {lowStockVariants.map((v) => (
                <div key={v.sku} className="flex items-center justify-between text-xs">
                  <span className="truncate text-slate-600 dark:text-slate-300">
                    {v.productName} ({v.variantName})
                  </span>
                  <span className="font-mono font-semibold text-amber-600 dark:text-amber-400 shrink-0">
                    Sisa {v.stock}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </Surface>

        {/* Business Activity Timeline */}
        <Surface className="p-4">
          <SectionHeader
            title="Aktivitas Operasional Terbaru"
            subtitle="Riwayat pembaruan pesanan, PO supplier, dan pembayaran"
            action={
              <Button size="sm" variant="ghost" onClick={() => setQuickCreateOrderOpen(true)}>
                <TrendingUp className="w-3.5 h-3.5" />
                <span>Order Baru</span>
              </Button>
            }
          />
          <div className="mt-3 space-y-3">
            {events.slice(0, 6).map((ev) => (
              <div key={ev.id} className="flex items-start justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <div className="font-medium text-slate-900 dark:text-slate-100">{ev.title}</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {ev.description}
                  </div>
                  <div className="text-[10px] font-mono text-slate-400 mt-0.5">
                    {formatDateID(ev.timestamp, true)}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </Surface>
      </div>
    </div>
  );
}
