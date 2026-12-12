import { useMemo, useState } from 'react';
import {
  CheckSquare,
  Download,
  GitBranch,
  Plus,
  Search,
  ShieldAlert,
  Table2,
  Upload,
} from 'lucide-react';
import { useAppStore } from '../stores/useAppStore';
import { Order, OrderStatus } from '../types/domain';
import { getNextAllowedStatuses } from '../utils/businessLogic';
import { filterOrdersByHub, filterPurchaseOrdersByHub } from '../utils/hubFilter';
import { formatDateID, formatIDR, ORDER_STATUS_META } from '../utils/formatters';
import {
  WhatsAppQuickLaunchContext,
  WhatsAppQuickModal,
} from '../components/communication/WhatsAppQuickModal';
import { HubSupplierFilter } from '../components/logistics/HubSupplierFilter';
import { OrderInvoicePreviewModal } from '../components/orders/OrderDetailModal';
import { OrderProgress2D } from '../components/orders/OrderProgress2D';
import {
  Button,
  EmptyState,
  Modal,
  OrderStatusText,
  Surface,
} from '../components/ui/Primitives';

import {
  formatPaymentMethodLabel,
  formatPaymentStatusLabel,
  ORDER_CORE_FILTER_GROUPS,
} from '../utils/processFlow';

type OrderGroupFilterId = (typeof ORDER_CORE_FILTER_GROUPS)[number]['id'];

export function OrdersPage() {
  const activeBusinessId = useAppStore((s) => s.activeBusinessId);
  const orders = useAppStore((s) => s.orders);
  const setSelectedOrderId = useAppStore((s) => s.setSelectedOrderId);
  const setSelectedProgressOrderId = useAppStore((s) => s.setSelectedProgressOrderId);
  const advanceOrderStatus = useAppStore((s) => s.advanceOrderStatus);
  const setQuickCreateOrderOpen = useAppStore((s) => s.setQuickCreateOrderOpen);
  const createOrder = useAppStore((s) => s.createOrder);
  const customers = useAppStore((s) => s.customers);
  const channels = useAppStore((s) => s.channels);
  const products = useAppStore((s) => s.products);
  const suppliers = useAppStore((s) => s.suppliers);
  const purchaseOrders = useAppStore((s) => s.purchaseOrders);
  const selectedHubSupplierId = useAppStore((s) => s.selectedHubSupplierId);
  const setSelectedHubSupplierId = useAppStore((s) => s.setSelectedHubSupplierId);
  const generatePurchaseOrder = useAppStore((s) => s.generatePurchaseOrder);
  const setActivePage = useAppStore((s) => s.setActivePage);
  const pushToast = useAppStore((s) => s.pushToast);

  const [viewMode, setViewMode] = useState<'progress2d' | 'table'>('table');
  const [progressSelectedId, setProgressSelectedId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<OrderGroupFilterId>('ALL');
  const [channelFilter, setChannelFilter] = useState<string>('ALL');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [invoiceOrder, setInvoiceOrder] = useState<Order | null>(null);
  const [waModalCtx, setWaModalCtx] = useState<WhatsAppQuickLaunchContext | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [csvImportText, setCsvImportText] = useState(
    'Shopee,Rizky Ramadhan,NL-LMP-01,1\nTokopedia,Putri Ayu Lestari,NL-TMB-02,2'
  );

  const bizOrders = useMemo(
    () => orders.filter((o) => o.businessId === activeBusinessId),
    [orders, activeBusinessId]
  );
  const bizSuppliers = useMemo(
    () => suppliers.filter((s) => s.businessId === activeBusinessId),
    [suppliers, activeBusinessId]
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

  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    const activeGroup = ORDER_CORE_FILTER_GROUPS.find((g) => g.id === statusFilter);
    return hubOrders.filter((o) => {
      if (activeGroup?.statuses && !activeGroup.statuses.includes(o.fulfillmentStatus)) {
        return false;
      }
      if (channelFilter !== 'ALL' && o.channelType !== channelFilter) return false;
      if (!q) return true;
      return (
        o.orderNumber.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q) ||
        o.trackingNumber.toLowerCase().includes(q) ||
        o.items.some((i) => i.productName.toLowerCase().includes(q))
      );
    });
  }, [hubOrders, search, statusFilter, channelFilter]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleBulkAdvance = (targetStatus: OrderStatus) => {
    let count = 0;
    const label = ORDER_STATUS_META[targetStatus].label;
    for (const id of selectedIds) {
      if (advanceOrderStatus(id, targetStatus, `Pembaruan massal ke ${label}`)) {
        count++;
      }
    }
    setSelectedIds([]);
    if (count > 0) {
      pushToast({
        title: `${count} Pesanan Diperbarui`,
        description: `Status berhasil diubah ke ${label}`,
        variant: 'success',
      });
    }
  };

  const handleCsvImport = () => {
    const lines = csvImportText
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    let imported = 0;
    for (const line of lines) {
      const [chName, custName, sku, qtyStr] = line.split(',').map((s) => s.trim());
      const ch = channels.find((c) => c.type.toLowerCase() === (chName || '').toLowerCase()) || channels[0];
      const cust =
        customers.find((c) => c.name.toLowerCase().includes((custName || '').toLowerCase())) ||
        customers[0];
      const prod =
        products.find((p) => p.sku.toLowerCase() === (sku || '').toLowerCase()) || products[0];
      if (ch && cust && prod) {
        createOrder({
          customerId: cust.id,
          channelId: ch.id,
          productId: prod.id,
          variantId: prod.variants[0].id,
          supplierId: prod.supplierLinks[0]?.supplierId || 'sup-1',
          quantity: Math.max(1, Number(qtyStr) || 1),
          shippingFeeCharged: 15000,
          shippingProvider: 'JNE Reguler',
          paymentStatus: 'PAID',
          notes: 'Impor CSV',
        });
        imported++;
      }
    }
    setImportOpen(false);
    pushToast({
      title: `${imported} Pesanan Diimpor`,
      variant: 'success',
    });
  };

  const handleExportCsv = () => {
    const headers = 'OrderNumber,Tanggal,Kanal,Pelanggan,TotalIDR,Status,Resi\n';
    const rows = filteredOrders
      .map(
        (o) =>
          `${o.orderNumber},${o.orderDate},${o.channelType},"${o.customerName}",${o.totalOrderValue},${o.fulfillmentStatus},${o.trackingNumber}`
      )
      .join('\n');
    const blob = new Blob([headers + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'pesanan-dropship-os.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">1. Pesanan Masuk</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Pantau pesanan dari semua kanal, lalu lanjutkan ke tahap Cek Bayar &amp; COD sebelum membuat PO supplier.
          </p>
        </div>
        <div className="flex flex-wrap lg:flex-nowrap items-center gap-2 shrink-0">
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-900 p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer transition-colors ${
                viewMode === 'table'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Table2 className="w-3.5 h-3.5" />
              <span>Daftar Pesanan</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('progress2d')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer transition-colors ${
                viewMode === 'progress2d'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <GitBranch className="w-3.5 h-3.5" />
              <span>Diagram Alur</span>
            </button>
          </div>
          <Button variant="secondary" size="sm" onClick={() => setActivePage('payment-validation')}>
            <ShieldAlert className="w-3.5 h-3.5" />
            <span>Cek Bayar &amp; COD</span>
          </Button>
          <Button variant="secondary" size="sm" onClick={() => setImportOpen(true)}>
            <Upload className="w-3.5 h-3.5" />
            <span>Impor CSV</span>
          </Button>
          <Button variant="secondary" size="sm" onClick={handleExportCsv}>
            <Download className="w-3.5 h-3.5" />
            <span>Ekspor CSV</span>
          </Button>
          <Button size="sm" onClick={() => setQuickCreateOrderOpen(true)}>
            <Plus className="w-3.5 h-3.5" />
            <span>Buat Pesanan</span>
          </Button>
        </div>
      </div>

      {viewMode === 'progress2d' ? (
        <div className="space-y-3">
          <Surface className="p-3 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Cakupan Hub Gudang / Supplier ({hubOrders.length} dari {bizOrders.length} pesanan)
            </span>
            <HubSupplierFilter
              suppliers={bizSuppliers}
              orders={bizOrders}
              value={selectedHubSupplierId}
              onChange={setSelectedHubSupplierId}
              compact
            />
          </Surface>
          <OrderProgress2D
            orders={hubOrders}
            suppliers={bizSuppliers}
            purchaseOrders={hubPos}
            selectedOrderId={progressSelectedId}
            onSelectOrder={(id) => setProgressSelectedId(id)}
            onAdvanceStatus={advanceOrderStatus}
            onGeneratePo={(supplierId, ordIds) => generatePurchaseOrder(supplierId, ordIds)}
            onOpenOrderDetail={(ordId) => {
              setSelectedOrderId(ordId);
            }}
            onOpenInvoice={(ord) => setInvoiceOrder(ord)}
            onLaunchWa={(ctx) => setWaModalCtx(ctx)}
          />
        </div>
      ) : (
        <>
          {/* Filters */}
          <Surface className="p-3.5 space-y-3">
            <div className="flex flex-col md:flex-row md:items-center gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Cari nomor pesanan, nama pelanggan, resi, atau produk..."
                  className="w-full pl-9 pr-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                />
              </div>
              <HubSupplierFilter
                suppliers={bizSuppliers}
                orders={bizOrders}
                value={selectedHubSupplierId}
                onChange={setSelectedHubSupplierId}
              />
              <select
                value={channelFilter}
                onChange={(e) => setChannelFilter(e.target.value)}
                aria-label="Filter kanal penjualan"
                className="px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
              >
                <option value="ALL">Semua Kanal</option>
                <option value="Shopee">Shopee</option>
                <option value="Tokopedia">Tokopedia</option>
                <option value="TikTok Shop">TikTok Shop</option>
                <option value="Lazada">Lazada</option>
                <option value="Website">Website</option>
                <option value="WhatsApp">WhatsApp</option>
                <option value="Manual Sales">Manual Sales</option>
              </select>
            </div>

            <div className="flex items-center gap-1 overflow-x-auto pb-1">
              {ORDER_CORE_FILTER_GROUPS.map((grp) => {
                const count = grp.statuses
                  ? hubOrders.filter((o) => grp.statuses!.includes(o.fulfillmentStatus)).length
                  : hubOrders.length;
                return (
                  <button
                    key={grp.id}
                    type="button"
                    onClick={() => setStatusFilter(grp.id)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                      statusFilter === grp.id
                        ? 'bg-blue-600 text-white'
                        : 'bg-slate-100 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800'
                    }`}
                  >
                    {grp.label} ({count})
                  </button>
                );
              })}
            </div>

            {selectedIds.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <span className="text-xs font-medium text-blue-600 dark:text-blue-400">
                  {selectedIds.length} pesanan dipilih
                </span>
                <div className="flex items-center gap-2">
                  <Button size="sm" variant="secondary" onClick={() => handleBulkAdvance('VERIFICATION')}>
                    Verifikasi Terpilih
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => handleBulkAdvance('VERIFIED')}>
                    Tandai Terverifikasi
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setSelectedIds([])}>
                    Batal Pilih
                  </Button>
                </div>
              </div>
            )}
          </Surface>

          {/* Orders Table */}
          <Surface className="overflow-hidden">
        {filteredOrders.length === 0 ? (
          <EmptyState
            title="Belum ada pesanan yang sesuai"
            description="Ubah filter pencarian atau buat pesanan manual baru."
            action={
              <Button size="sm" onClick={() => setQuickCreateOrderOpen(true)}>
                Buat Pesanan Pertama
              </Button>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-900/50">
                  <th className="py-2.5 px-2 w-8">
                    <span className="sr-only">Pilih</span>
                  </th>
                  <th className="py-2.5 px-2">No. Pesanan</th>
                  <th className="py-2.5 px-2">Pelanggan</th>
                  <th className="py-2.5 px-2">Produk</th>
                  <th className="py-2.5 px-2 hidden 2xl:table-cell">Kanal</th>
                  <th className="py-2.5 px-2 text-right">Total</th>
                  <th className="py-2.5 px-2">Status</th>
                  <th className="py-2.5 px-2">Kurir</th>
                  <th className="py-2.5 px-2 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                {filteredOrders.map((o) => {
                  const firstItem = o.items[0];
                  const nextStates = getNextAllowedStatuses(o.fulfillmentStatus);
                  const primaryNext = nextStates[0];
                  return (
                    <tr
                      key={o.id}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-2.5 px-2">
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(o.id)}
                          onChange={() => toggleSelect(o.id)}
                          aria-label={`Pilih ${o.orderNumber}`}
                        />
                      </td>
                      <td className="py-2.5 px-2 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setSelectedOrderId(o.id)}
                          className="font-mono font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                        >
                          {o.orderNumber}
                        </button>
                        <div className="text-[11px] text-slate-400 font-mono">
                          {formatDateID(o.orderDate)} <span className="2xl:hidden">· {o.channelType}</span>
                        </div>
                      </td>
                      <td className="py-2.5 px-2 max-w-[140px]">
                        <div className="font-medium text-slate-900 dark:text-slate-100 truncate">
                          {o.customerName}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {formatPaymentMethodLabel(o.paymentMethod)} · {formatPaymentStatusLabel(o.paymentStatus)}
                        </div>
                        {o.paymentClaimStatus === 'CLAIMED_PENDING_ADMIN' &&
                          o.paymentStatus !== 'PAID' && (
                            <div className="text-[10px] font-medium text-amber-600 dark:text-amber-400 truncate">
                              Klaim transfer via AI · Cek Admin
                            </div>
                          )}
                      </td>
                      <td className="py-2.5 px-2 max-w-[150px]">
                        <div className="truncate font-medium">{firstItem?.productName}</div>
                        <div className="text-[11px] text-slate-400 truncate">
                          {firstItem?.variantName} · {firstItem?.quantity}x
                        </div>
                      </td>
                      <td className="py-2.5 px-2 text-slate-600 dark:text-slate-300 whitespace-nowrap hidden 2xl:table-cell">
                        {o.channelType}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono font-semibold tabular-nums whitespace-nowrap">
                        {formatIDR(o.totalOrderValue)}
                      </td>
                      <td className="py-2.5 px-2 whitespace-nowrap">
                        <OrderStatusText status={o.fulfillmentStatus} />
                        {o.stockCheckStatus === 'WAITING_SUPPLIER' && (
                          <div className="text-[10px] font-medium text-blue-600 dark:text-blue-400">
                            Menunggu WA Stok
                          </div>
                        )}
                        {(o.stockCheckStatus === 'STOCK_EMPTY' ||
                          o.stockCheckStatus === 'STOCK_PARTIAL') && (
                          <div className="text-[10px] font-medium text-rose-600 dark:text-rose-400">
                            {o.stockCheckStatus === 'STOCK_EMPTY' ? 'Stok Supplier Habis' : 'Stok Kurang'}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-2 max-w-[115px]">
                        <div className="text-[11px] truncate">{o.shippingProvider}</div>
                        <div className="font-mono text-[11px] text-slate-400 truncate">
                          {o.trackingNumber || '-'}
                        </div>
                      </td>
                      <td className="py-2.5 px-2 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {primaryNext && (
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => advanceOrderStatus(o.id, primaryNext)}
                            >
                              <CheckSquare className="w-3 h-3" />
                              <span>{ORDER_STATUS_META[primaryNext].label}</span>
                            </Button>
                          )}
                          <Button
                            size="sm"
                            variant="secondary"
                            data-testid={`btn-progress-${o.orderNumber}`}
                            onClick={() => setSelectedProgressOrderId(o.id)}
                          >
                            <GitBranch className="w-3 h-3" />
                            <span>Progress</span>
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            data-testid={`btn-detail-${o.orderNumber}`}
                            onClick={() => setSelectedOrderId(o.id)}
                          >
                            Detail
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
        </>
      )}

      <OrderInvoicePreviewModal
        order={invoiceOrder}
        onClose={() => setInvoiceOrder(null)}
      />

      {/* CSV Import Modal */}
      <Modal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        title="Impor Pesanan dari CSV"
        subtitle="Format baris: Kanal,NamaPelanggan,SKU,Qty"
        maxWidth="max-w-lg"
      >
        <div className="space-y-3">
          <textarea
            rows={5}
            value={csvImportText}
            onChange={(e) => setCsvImportText(e.target.value)}
            className="w-full p-3 text-xs font-mono rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
          />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setImportOpen(false)}>
              Batal
            </Button>
            <Button onClick={handleCsvImport}>Impor Pesanan</Button>
          </div>
        </div>
      </Modal>

      <WhatsAppQuickModal
        open={Boolean(waModalCtx)}
        onClose={() => setWaModalCtx(null)}
        context={waModalCtx}
      />
    </div>
  );
}
