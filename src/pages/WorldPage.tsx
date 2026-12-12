import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  GitBranch,
  Map as MapIcon,
  Truck,
} from 'lucide-react';
import { useAppStore } from '../stores/useAppStore';
import { buildLogisticsCorridors } from '../utils/logisticsMap';
import {
  filterOrdersByHub,
  filterPurchaseOrdersByHub,
  isAllHubsFilter,
} from '../utils/hubFilter';
import { formatCompactIDR } from '../utils/formatters';
import { HubSupplierFilter } from '../components/logistics/HubSupplierFilter';
import { IndonesiaLogisticsMap } from '../components/logistics/IndonesiaLogisticsMap';
import { OrderProgress2D } from '../components/orders/OrderProgress2D';
import { Button, Surface } from '../components/ui/Primitives';

type ControlTowerTab = 'logistics_map' | 'progress_2d';

export function WorldPage() {
  const activeBusinessId = useAppStore((s) => s.activeBusinessId);
  const suppliers = useAppStore((s) => s.suppliers);
  const customers = useAppStore((s) => s.customers);
  const orders = useAppStore((s) => s.orders);
  const purchaseOrders = useAppStore((s) => s.purchaseOrders);
  const selectedHubSupplierId = useAppStore((s) => s.selectedHubSupplierId);

  const setActivePage = useAppStore((s) => s.setActivePage);
  const setSelectedOrderId = useAppStore((s) => s.setSelectedOrderId);
  const setSelectedHubSupplierId = useAppStore((s) => s.setSelectedHubSupplierId);
  const advanceOrderStatus = useAppStore((s) => s.advanceOrderStatus);
  const generatePurchaseOrder = useAppStore((s) => s.generatePurchaseOrder);

  const [activeTab, setActiveTab] = useState<ControlTowerTab>('logistics_map');
  const [progressSelectedOrderId, setProgressSelectedOrderId] = useState<string | null>(null);

  const bizSuppliers = useMemo(
    () => suppliers.filter((s) => s.businessId === activeBusinessId),
    [suppliers, activeBusinessId]
  );
  const bizCustomers = useMemo(
    () => customers.filter((c) => c.businessId === activeBusinessId),
    [customers, activeBusinessId]
  );
  const bizOrders = useMemo(
    () => orders.filter((o) => o.businessId === activeBusinessId),
    [orders, activeBusinessId]
  );
  const bizPos = useMemo(
    () => purchaseOrders.filter((p) => p.businessId === activeBusinessId),
    [purchaseOrders, activeBusinessId]
  );

  const hubOrders = useMemo(
    () => filterOrdersByHub(bizOrders, selectedHubSupplierId),
    [bizOrders, selectedHubSupplierId]
  );
  const hubPos = useMemo(
    () => filterPurchaseOrdersByHub(bizPos, selectedHubSupplierId),
    [bizPos, selectedHubSupplierId]
  );

  const summary = useMemo(() => {
    const shipped = hubOrders.filter((o) => o.fulfillmentStatus === 'SHIPPED');
    const queue = hubOrders.filter(
      (o) =>
        o.fulfillmentStatus === 'NEW' ||
        o.fulfillmentStatus === 'VERIFICATION' ||
        o.fulfillmentStatus === 'VERIFIED' ||
        o.fulfillmentStatus === 'WAITING FOR SUPPLIER' ||
        o.fulfillmentStatus === 'SUPPLIER PROCESSING' ||
        o.fulfillmentStatus === 'READY TO SHIP'
    );
    const issues = hubOrders.filter(
      (o) =>
        o.fulfillmentStatus === 'FAILED DELIVERY' ||
        o.fulfillmentStatus === 'DISPUTED' ||
        o.fulfillmentStatus === 'RETURNED'
    );
    const { destinationNodes, corridors } = buildLogisticsCorridors(
      bizOrders,
      bizSuppliers,
      'ALL',
      bizCustomers,
      selectedHubSupplierId
    );
    const activeHubsCount = isAllHubsFilter(selectedHubSupplierId)
      ? bizSuppliers.filter((s) => s.status === 'ACTIVE').length
      : bizSuppliers.some((s) => s.id === selectedHubSupplierId)
        ? 1
        : 0;

    return {
      shippedCount: shipped.length,
      shippedValue: shipped.reduce((acc, o) => acc + o.totalOrderValue, 0),
      queueCount: queue.length,
      queueValue: queue.reduce((acc, o) => acc + o.totalOrderValue, 0),
      issueCount: issues.length,
      issueValue: issues.reduce((acc, o) => acc + o.totalOrderValue, 0),
      citiesCount: destinationNodes.length,
      corridorsCount: corridors.length,
      activeHubsCount,
    };
  }, [hubOrders, bizOrders, bizSuppliers, bizCustomers, selectedHubSupplierId]);

  const openOrderDetail = (orderId: string) => {
    setSelectedOrderId(orderId);
    setActivePage('orders');
  };

  return (
    <div className="space-y-5" data-testid="control-tower-page" data-state="ready">
      {/* Header + View Tabs */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">
            4. Lacak Pengiriman &amp; Peta Ekspedisi
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Pantau paket yang sedang dikirim dari kota supplier ke kota pembeli dan tangani kendala pengiriman.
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

          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setActiveTab('logistics_map')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                activeTab === 'logistics_map'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <MapIcon className="w-3.5 h-3.5" />
              <span>Peta Pengiriman</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('progress_2d')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                activeTab === 'progress_2d'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <GitBranch className="w-3.5 h-3.5" />
              <span>Diagram Alur Pesanan</span>
            </button>
          </div>

          <Button size="sm" variant="secondary" onClick={() => setActivePage('fulfillment')}>
            <span>3. Pesan ke Supplier (PO)</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Button>
        </div>
      </div>

      {/* 4-KPI Control Tower Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        <Surface className="p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Paket Dalam Perjalanan</span>
            <Truck className="w-4 h-4 text-blue-500" />
          </div>
          <div className="mt-1.5 text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {summary.shippedCount} Resi Aktif
          </div>
          <div className="mt-1 text-[11px] text-slate-400 font-mono tabular-nums">
            Nilai barang: {formatCompactIDR(summary.shippedValue)}
          </div>
        </Surface>

        <Surface className="p-4">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Antrean Proses & PO
          </div>
          <div className="mt-1.5 text-xl font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400">
            {summary.queueCount} Pesanan
          </div>
          <div className="mt-1 text-[11px] text-slate-400 font-mono tabular-nums">
            Masih diproses / tunggu PO · {formatCompactIDR(summary.queueValue)}
          </div>
        </Surface>

        <Surface className="p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Rute Terkendala / Retur</span>
            {summary.issueCount > 0 && <AlertTriangle className="w-4 h-4 text-red-500" />}
          </div>
          <div
            className={`mt-1.5 text-xl font-bold font-mono tabular-nums ${
              summary.issueCount > 0 ? 'text-red-500' : 'text-emerald-500'
            }`}
          >
            {summary.issueCount} Kasus
          </div>
          <div className="mt-1 text-[11px] text-slate-400 font-mono tabular-nums">
            Potensi tertahan: {formatCompactIDR(summary.issueValue)}
          </div>
        </Surface>

        <Surface className="p-4">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Jangkauan Logistik Aktif
          </div>
          <div className="mt-1.5 text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {summary.citiesCount} Kota Tujuan
          </div>
          <div className="mt-1 text-[11px] text-slate-400 font-mono tabular-nums">
            {summary.corridorsCount} koridor · {summary.activeHubsCount} hub supplier
          </div>
        </Surface>
      </div>

      {/* Active Control Tower Workspace */}
      {activeTab === 'logistics_map' ? (
        <IndonesiaLogisticsMap
          orders={bizOrders}
          suppliers={bizSuppliers}
          customers={bizCustomers}
          purchaseOrders={hubPos}
          selectedHubSupplierId={selectedHubSupplierId}
          onSelectHubSupplier={setSelectedHubSupplierId}
          onAdvanceStatus={advanceOrderStatus}
          onGeneratePo={(supplierId, orderIds) => generatePurchaseOrder(supplierId, orderIds)}
          onOpenOrderDetail={openOrderDetail}
        />
      ) : (
        <OrderProgress2D
          orders={hubOrders}
          suppliers={bizSuppliers}
          purchaseOrders={hubPos}
          selectedOrderId={progressSelectedOrderId}
          onSelectOrder={setProgressSelectedOrderId}
          onAdvanceStatus={advanceOrderStatus}
          onGeneratePo={(supplierId, orderIds) => generatePurchaseOrder(supplierId, orderIds)}
          onOpenOrderDetail={openOrderDetail}
        />
      )}
    </div>
  );
}
