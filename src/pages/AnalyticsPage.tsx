import { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Lock } from 'lucide-react';
import { useAppStore } from '../stores/useAppStore';
import { calculateUnitEconomics } from '../utils/businessLogic';
import {
  filterOrdersByHub,
  filterProductsByHub,
  isAllHubsFilter,
} from '../utils/hubFilter';
import { formatCompactIDR, formatIDR, formatPercent } from '../utils/formatters';
import { getRolePermissions } from '../utils/rbac';
import { HubSupplierFilter } from '../components/logistics/HubSupplierFilter';
import { SectionHeader, Surface } from '../components/ui/Primitives';

const PIE_COLORS = ['#3B82F6', '#10B981', '#F59E0B', '#6366F1', '#EC4899', '#14B8A6'];

export function AnalyticsPage() {
  const activeBusinessId = useAppStore((s) => s.activeBusinessId);
  const activeRole = useAppStore((s) => s.activeRole);
  const orders = useAppStore((s) => s.orders);
  const products = useAppStore((s) => s.products);
  const suppliers = useAppStore((s) => s.suppliers);
  const selectedHubSupplierId = useAppStore((s) => s.selectedHubSupplierId);
  const setSelectedHubSupplierId = useAppStore((s) => s.setSelectedHubSupplierId);

  const perms = getRolePermissions(activeRole);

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

  const hubOrders = useMemo(
    () => filterOrdersByHub(bizOrders, selectedHubSupplierId),
    [bizOrders, selectedHubSupplierId]
  );
  const hubProducts = useMemo(
    () => filterProductsByHub(bizProducts, selectedHubSupplierId),
    [bizProducts, selectedHubSupplierId]
  );
  const hubSuppliers = useMemo(
    () =>
      isAllHubsFilter(selectedHubSupplierId)
        ? bizSuppliers
        : bizSuppliers.filter((s) => s.id === selectedHubSupplierId),
    [bizSuppliers, selectedHubSupplierId]
  );

  const channelBreakdown = useMemo(() => {
    const map = new Map<string, { name: string; revenue: number; orders: number }>();
    for (const o of hubOrders) {
      if (o.fulfillmentStatus === 'CANCELLED' || o.fulfillmentStatus === 'REFUNDED') continue;
      const cur = map.get(o.channelType) || { name: o.channelType, revenue: 0, orders: 0 };
      cur.revenue += o.subtotal - o.discount;
      cur.orders += 1;
      map.set(o.channelType, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.revenue - a.revenue);
  }, [hubOrders]);

  const productMarginData = useMemo(
    () =>
      hubProducts
        .map((p) => {
          const cost = p.supplierLinks[0]?.purchasePrice ?? 0;
          const econ = calculateUnitEconomics({
            sellingPrice: p.sellingPrice,
            purchaseCost: cost,
            marketplaceFeePercent: p.estimatedMarketplaceFeePercent,
            shippingSubsidy: p.estimatedShippingSubsidy,
            adCostPerUnit: p.estimatedAdCostPerUnit,
          });
          return {
            name: p.sku,
            fullName: p.name,
            gross: econ.grossProfitPerUnit,
            net: econ.estimatedNetProfitPerUnit,
            marginPct: econ.estimatedNetMarginPercent,
          };
        })
        .sort((a, b) => b.net - a.net)
        .slice(0, 8),
    [hubProducts]
  );

  const supplierSpeedData = useMemo(
    () =>
      hubSuppliers.map((s) => ({
        name: s.name.split(' ').slice(0, 2).join(' '),
        hours: s.avgProcessingHours,
        rating: s.rating,
      })),
    [hubSuppliers]
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">
            Analitik Bisnis & Profitabilitas
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Evaluasi komposisi kanal penjualan, perbandingan margin kotor vs bersih, serta SLA supplier.
          </p>
        </div>

        <HubSupplierFilter
          suppliers={bizSuppliers}
          orders={bizOrders}
          value={selectedHubSupplierId}
          onChange={setSelectedHubSupplierId}
          compact
        />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <Surface className="p-5">
          <SectionHeader title="Kontribusi Pendapatan per Kanal" />
          <div className="h-72 mt-4 flex items-center">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={channelBreakdown}
                  dataKey="revenue"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={55}
                  outerRadius={95}
                  paddingAngle={2}
                >
                  {channelBreakdown.map((_, index) => (
                    <Cell key={index} fill={PIE_COLORS[index % PIE_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip formatter={(val) => formatIDR(Number(val ?? 0))} />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-2 text-xs">
            {channelBreakdown.map((c, idx) => (
              <div key={c.name} className="flex items-center gap-2">
                <svg className="w-2.5 h-2.5 shrink-0" viewBox="0 0 10 10" aria-hidden="true">
                  <rect width="10" height="10" rx="2" fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                </svg>
                <span className="truncate">{c.name}</span>
                <span className="font-mono text-slate-400 ml-auto">
                  {formatCompactIDR(c.revenue)}
                </span>
              </div>
            ))}
          </div>
        </Surface>

        <Surface className="p-5">
          <SectionHeader
            title="Laba Kotor vs Estimasi Laba Bersih per SKU"
            subtitle="8 produk dengan estimasi laba bersih per unit tertinggi"
          />
          {!perms.canViewNetProfit ? (
            <div className="h-72 mt-4 flex flex-col items-center justify-center text-center px-4 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2">
              <Lock className="w-5 h-5 text-amber-500" />
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                Data Margin &amp; Laba Bersih SKU Terbatas ({activeRole})
              </div>
              <p className="text-[11px] text-slate-500 max-w-xs">
                Gunakan peran Owner atau Finance Officer untuk melihat rincian laba bersih per SKU.
              </p>
            </div>
          ) : (
            <div className="h-72 mt-4">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={productMarginData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" />
                  <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#94A3B8' }} />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#94A3B8' }}
                    tickFormatter={(v) => `${Math.round(Number(v) / 1000)}rb`}
                  />
                  <Tooltip formatter={(val) => formatIDR(Number(val ?? 0))} />
                  <Bar dataKey="gross" name="Laba Kotor" fill="#10B981" radius={[3, 3, 0, 0]} />
                  <Bar dataKey="net" name="Est. Laba Bersih" fill="#3B82F6" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Surface>
      </div>

      <Surface className="p-5">
        <SectionHeader
          title="Waktu Pemrosesan Supplier (Jam)"
          subtitle="Semakin rendah semakin cepat pengiriman ke pelanggan"
        />
        <div className="h-64 mt-4">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={supplierSpeedData}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" />
              <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#94A3B8' }} />
              <YAxis tick={{ fontSize: 11, fill: '#94A3B8' }} />
              <Tooltip />
              <Bar dataKey="hours" name="Rata-rata Jam Proses" fill="#F59E0B" radius={[4, 4, 0, 0]} maxBarSize={64} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        {perms.canViewNetProfit && (
          <div className="mt-4 grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            {productMarginData.slice(0, 3).map((pm) => (
              <div
                key={pm.name}
                className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-between"
              >
                <span className="truncate font-medium">{pm.fullName}</span>
                <span className="font-mono text-blue-600 dark:text-blue-400 shrink-0 ml-2">
                  {formatPercent(pm.marginPct)}
                </span>
              </div>
            ))}
          </div>
        )}
      </Surface>
    </div>
  );
}
