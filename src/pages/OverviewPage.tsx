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
  CheckCircle2,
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
  buildGuidedHomePriority,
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
import { ExceptionCenterPanel } from '../components/operations/ExceptionCenterPanel';
import {
  Accordion,
  Button,
  OrderStatusText,
  SectionHeader,
  Surface,
} from '../components/ui/Primitives';

type DateRangeKey = 'today' | '7d' | '30d' | 'month' | 'custom';

export function OverviewPage() {
  const activeBusinessId = useAppStore((s) => s.activeBusinessId);
  const uxMode = useAppStore((s) => s.uxMode);
  const orders = useAppStore((s) => s.orders);
  const products = useAppStore((s) => s.products);
  const suppliers = useAppStore((s) => s.suppliers);
  const purchaseOrders = useAppStore((s) => s.purchaseOrders);
  const transactions = useAppStore((s) => s.transactions);
  const conversations = useAppStore((s) => s.conversations);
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
  const openChatsCount = useMemo(
    () =>
      conversations.filter(
        (c) => c.businessId === activeBusinessId && c.followUpStatus !== 'RESOLVED'
      ).length,
    [conversations, activeBusinessId]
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

  // Compact 4-step daily flow aligned with sidebar numbering
  const fourDailySteps = useMemo(() => {
    const s1 = workflowStages[0];
    const s2 = workflowStages[1];
    const s3a = workflowStages[2];
    const s3b = workflowStages[3];
    const s4 = workflowStages[4];
    return [
      {
        step: 1,
        title: 'Pesanan Masuk',
        count: s1?.count || 0,
        targetPage: 'orders' as const,
        attention: (s1?.count || 0) > 0,
      },
      {
        step: 2,
        title: 'Cek Bayar & COD',
        count: s2?.count || 0,
        targetPage: 'payment-validation' as const,
        attention: (s2?.count || 0) > 0,
      },
      {
        step: 3,
        title: 'Pesan ke Supplier',
        count: (s3a?.count || 0) + (s3b?.count || 0),
        targetPage: 'fulfillment' as const,
        attention: (s3a?.count || 0) > 0,
      },
      {
        step: 4,
        title: 'Lacak Pengiriman',
        count: s4?.count || 0,
        targetPage: 'world' as const,
        attention: false,
      },
    ];
  }, [workflowStages]);

  const guidedPriority = useMemo(
    () =>
      buildGuidedHomePriority({
        stages: workflowStages,
        openChatsCount,
        productsCount: bizProducts.length,
      }),
    [workflowStages, openChatsCount, bizProducts.length]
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

  const coreKpiCards = [
    {
      label: 'Pendapatan (30 Hari)',
      value: formatIDR(metrics.recognizedRevenue),
      sub: `${metrics.totalOrders} pesanan · Rata-rata ${formatCompactIDR(metrics.averageOrderValue)}`,
    },
    {
      label: perms.canViewNetProfit ? 'Laba Bersih' : 'Laba Kotor',
      value: perms.canViewNetProfit ? formatIDR(metrics.netProfit) : formatIDR(metrics.grossProfit),
      sub: perms.canViewNetProfit
        ? `Margin ${formatPercent(metrics.profitMarginPercent)} setelah biaya`
        : `Terkunci untuk peran ${activeRole}`,
      highlight:
        (perms.canViewNetProfit ? metrics.netProfit : metrics.grossProfit) >= 0
          ? 'text-emerald-600 dark:text-emerald-400'
          : 'text-red-500',
    },
    {
      label: 'Perlu Tindakan',
      value: `${metrics.pendingOrders} order`,
      sub: `${metrics.completedOrders} pesanan sudah selesai`,
      highlight: metrics.pendingOrders > 0 ? 'text-amber-600 dark:text-amber-400' : undefined,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Calm Page Title */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">
            Beranda Toko
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Fokus pada satu langkah prioritas hari ini, lalu pantau progres pesanan Anda.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setActivePage('beginner-guide')}
          className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline self-start sm:self-auto cursor-pointer whitespace-nowrap"
        >
          Baru mulai? Buka Panduan Pemula →
        </button>
      </div>

      {/* 1. Primary Focus Hero Card (ONE Dominant Action) */}
      <Surface
        className="p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5"
        data-testid="guided-focus-hero"
      >
        <div className="space-y-1.5 max-w-2xl">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
            {guidedPriority.tone === 'clear' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
            ) : (
              <span
                className={`w-2 h-2 rounded-xs shrink-0 ${
                  guidedPriority.tone === 'attention' ? 'bg-amber-500' : 'bg-blue-500'
                }`}
                aria-hidden="true"
              />
            )}
            <span>{guidedPriority.stepLabel}</span>
          </div>
          <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white">
            {guidedPriority.title}
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            {guidedPriority.description}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <Button
            type="button"
            size="md"
            onClick={() => setActivePage(guidedPriority.targetPage)}
            data-testid="guided-primary-cta"
          >
            <span>{guidedPriority.ctaLabel}</span>
            <ArrowRight className="w-4 h-4" />
          </Button>
        </div>
      </Surface>

      {/* 1b. Operational Exception & Action Center */}
      <ExceptionCenterPanel />

      {/* 2. Compact 4-Step Daily Workflow Strip */}
      <Surface className="p-4 sm:p-5 space-y-3" data-testid="guided-daily-workflow">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            Alur Harian 4 Langkah
          </h2>
          <span className="text-[11px] text-slate-400">Klik tahap untuk langsung bekerja</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {fourDailySteps.map((st) => (
            <button
              key={st.step}
              type="button"
              onClick={() => setActivePage(st.targetPage)}
              className={`text-left p-3.5 rounded-xl border transition-colors cursor-pointer flex items-center justify-between gap-3 ${
                st.attention
                  ? 'bg-blue-50/60 dark:bg-blue-950/25 border-blue-500/40 hover:border-blue-500'
                  : 'bg-slate-50 dark:bg-slate-900/60 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              <div className="min-w-0">
                <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  Langkah {st.step}
                </div>
                <div className="text-xs font-semibold text-slate-900 dark:text-white truncate mt-0.5">
                  {st.title}
                </div>
              </div>
              <div className="text-right shrink-0">
                <div
                  className={`font-mono text-sm font-bold tabular-nums ${
                    st.attention
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-slate-900 dark:text-white'
                  }`}
                >
                  {st.count}
                </div>
                <div className="text-[10px] text-slate-400">order</div>
              </div>
            </button>
          ))}
        </div>
      </Surface>

      {/* 3. Core 3 Metrics Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        {coreKpiCards.map((kpi) => (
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

      {/* 4. Expandable Analytics, Queue & Detailed Breakdown */}
      <Accordion
        key={uxMode}
        defaultOpen={uxMode === 'advanced'}
        title="Grafik, Antrean Pesanan & Rincian Bisnis"
        meta={
          <>
            <span>{pendingActionOrders.length} pesanan aktif</span>
            <span aria-hidden="true">·</span>
            <span>{lowStockVariants.length} stok menipis</span>
          </>
        }
        subtitle="Buka bagian ini untuk melihat grafik tren, filter periode, daftar transaksi, dan performa produk."
      >
        <div className="space-y-6">
          {/* Filter Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-100 dark:border-slate-800">
            <HubSupplierFilter
              suppliers={bizSuppliers}
              orders={bizOrders}
              value={selectedHubSupplierId}
              onChange={setSelectedHubSupplierId}
              compact
            />

            <div className="flex flex-wrap items-center gap-2">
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
            </div>
          </div>

          {/* Charts Row */}
          <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
            <div className="xl:col-span-2 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
              <SectionHeader
                title="Tren Pendapatan & Laba Kotor"
                subtitle="Akumulasi nilai order valid harian (IDR)"
              />
              <div className="h-60 mt-4">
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
            </div>

            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800">
              <SectionHeader
                title="Volume Pesanan Harian"
                subtitle="Jumlah order masuk per hari"
              />
              <div className="h-60 mt-4">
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
            </div>
          </div>

          {/* 4 Breakdown Lists */}
          <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-4 gap-4">
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800">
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
            </div>

            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800">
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
            </div>

            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800">
              <SectionHeader title="Estimasi Laba Tertinggi" />
              <div className="mt-3 space-y-2.5">
                {productPerf.mostProfitable.map((p) => (
                  <div key={p.id} className="flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="truncate font-medium text-slate-800 dark:text-slate-200">
                        {p.name}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        Margin {formatPercent(p.marginPct)}
                      </div>
                    </div>
                    <div className="font-mono font-semibold text-emerald-600 dark:text-emerald-400 shrink-0 tabular-nums">
                      {formatIDR(p.netPerUnit)}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800">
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
            </div>
          </div>

          {/* Bottom Operational Lists */}
          <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800">
              <SectionHeader
                title="Antrean Pesanan Perlu Aksi"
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
            </div>

            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-5">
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
                  <span>Stok Supplier Menipis</span>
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
            </div>

            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800">
              <SectionHeader
                title="Aktivitas Terbaru"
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
            </div>
          </div>
        </div>
      </Accordion>
    </div>
  );
}
