import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckSquare,
  Download,
  FileUp,
  GitBranch,
  Plus,
  Printer,
  RotateCcw,
  Search,
  ShieldAlert,
  Table2,
  Upload,
} from 'lucide-react';
import { useAppStore } from '../stores/useAppStore';
import { requestConfirm } from '../stores/useConfirmStore';
import { Order, OrderStatus, ReturnReasonCategory } from '../types/domain';
import { getNextAllowedStatuses } from '../utils/businessLogic';
import { CsvFormatPreset, parseMarketplaceOrderCsv } from '../utils/csvOrderImport';
import { filterOrdersByHub, filterPurchaseOrdersByHub } from '../utils/hubFilter';
import { formatDateID, formatIDR, ORDER_STATUS_META } from '../utils/formatters';
import { formatReturnReasonCategoryLabel } from '../utils/settlementLifecycle';
import {
  WhatsAppQuickLaunchContext,
  WhatsAppQuickModal,
} from '../components/communication/WhatsAppQuickModal';
import { HubSupplierFilter } from '../components/logistics/HubSupplierFilter';
import { OrderInvoicePreviewModal } from '../components/orders/OrderDetailModal';
import { OrderProgress2D } from '../components/orders/OrderProgress2D';
import { MarketplaceSkuQueuePanel } from '../components/marketplace/MarketplaceSkuQueuePanel';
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
  const setSelectedLabelOrderId = useAppStore((s) => s.setSelectedLabelOrderId);
  const advanceOrderStatus = useAppStore((s) => s.advanceOrderStatus);
  const setQuickCreateOrderOpen = useAppStore((s) => s.setQuickCreateOrderOpen);
  const createOrder = useAppStore((s) => s.createOrder);
  const addCustomer = useAppStore((s) => s.addCustomer);
  const recordOrderRtsReturn = useAppStore((s) => s.recordOrderRtsReturn);
  const customers = useAppStore((s) => s.customers);
  const channels = useAppStore((s) => s.channels);
  const products = useAppStore((s) => s.products);
  const suppliers = useAppStore((s) => s.suppliers);
  const purchaseOrders = useAppStore((s) => s.purchaseOrders);
  const selectedHubSupplierId = useAppStore((s) => s.selectedHubSupplierId);
  const setSelectedHubSupplierId = useAppStore((s) => s.setSelectedHubSupplierId);
  const generatePurchaseOrder = useAppStore((s) => s.generatePurchaseOrder);
  const marketplaceOrderQueue = useAppStore((s) => s.marketplaceOrderQueue) || [];
  const setActivePage = useAppStore((s) => s.setActivePage);
  const pushToast = useAppStore((s) => s.pushToast);

  const [viewMode, setViewMode] = useState<'progress2d' | 'table' | 'sku_queue'>('table');
  const [progressSelectedId, setProgressSelectedId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<OrderGroupFilterId>('ALL');
  const [channelFilter, setChannelFilter] = useState<string>('ALL');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [invoiceOrder, setInvoiceOrder] = useState<Order | null>(null);
  const [waModalCtx, setWaModalCtx] = useState<WhatsAppQuickLaunchContext | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [csvPreset, setCsvPreset] = useState<CsvFormatPreset>('AUTO');
  const [csvImportText, setCsvImportText] = useState(
    'No. Pesanan,Nama Penerima,No. Telepon,Alamat Pengiriman,Kota/Kabupaten,Nomor Referensi SKU,Jumlah,Perkiraan Ongkos Kirim,Metode Pembayaran,Opsi Pengiriman\n261212SHP991,Bima Sakti,081299008811,"Jl. Kaliurang KM 6, Sleman",Yogyakarta,NL-LMP-01,2,18000,COD (Bayar di Tempat),SiCepat REG\n261212SHP992,Clara Wijaya,081355667788,"Jl. Dago Atas No. 14",Bandung,NL-TMB-02,1,15000,ShopeePay / Saldo Marketplace,J&T Express'
  );
  const [rtsOrder, setRtsOrder] = useState<Order | null>(null);
  const [rtsOutcome, setRtsOutcome] = useState<'FAILED DELIVERY' | 'RETURNED' | 'REFUNDED'>('RETURNED');
  const [rtsReasonCategory, setRtsReasonCategory] = useState<ReturnReasonCategory>('BUYER_CANCEL_RTS');
  const [rtsShippingLoss, setRtsShippingLoss] = useState(18000);
  const [rtsDamagedLoss, setRtsDamagedLoss] = useState(0);
  const [rtsRefundLoss, setRtsRefundLoss] = useState(0);
  const [rtsClaimAmount, setRtsClaimAmount] = useState(0);
  const [rtsEvidenceNote, setRtsEvidenceNote] = useState('');
  const [rtsNote, setRtsNote] = useState('');

  const bizOrders = useMemo(
    () => orders.filter((o) => o.businessId === activeBusinessId),
    [orders, activeBusinessId]
  );
  const pendingSkuQueueCount = useMemo(
    () =>
      marketplaceOrderQueue.filter(
        (q) => q.businessId === activeBusinessId && q.status === 'PENDING_REVIEW'
      ).length,
    [marketplaceOrderQueue, activeBusinessId]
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
    if (selectedIds.length === 0) return;
    const idsToAdvance = [...selectedIds];
    const label = ORDER_STATUS_META[targetStatus].label;
    requestConfirm({
      title: `Ubah Status ${idsToAdvance.length} Pesanan`,
      message: `Ubah status ${idsToAdvance.length} pesanan terpilih ke "${label}"?`,
      confirmLabel: `Ya, Ubah ke ${label}`,
      onConfirm: () => {
        let count = 0;
        for (const id of idsToAdvance) {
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
      },
    });
  };

  const parsedCsvPreview = useMemo(
    () => parseMarketplaceOrderCsv(csvImportText, csvPreset),
    [csvImportText, csvPreset]
  );

  const bizCustomers = useMemo(
    () => customers.filter((c) => c.businessId === activeBusinessId),
    [customers, activeBusinessId]
  );
  const bizChannels = useMemo(
    () => channels.filter((c) => c.businessId === activeBusinessId),
    [channels, activeBusinessId]
  );
  const bizProducts = useMemo(
    () => products.filter((p) => p.businessId === activeBusinessId),
    [products, activeBusinessId]
  );

  const newCsvCustomersCount = useMemo(() => {
    const names = new Set<string>();
    for (const row of parsedCsvPreview.rows) {
      const exists = bizCustomers.some(
        (c) => c.name.trim().toLowerCase() === row.customerName.trim().toLowerCase()
      );
      if (!exists) names.add(row.customerName.trim().toLowerCase());
    }
    return names.size;
  }, [parsedCsvPreview.rows, bizCustomers]);

  const handleCsvFileUpload = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCsvImportText(reader.result);
      }
    };
    reader.readAsText(file);
  };

  const handleCsvImport = () => {
    if (parsedCsvPreview.rows.length === 0) {
      pushToast({
        title: 'Tidak ada baris CSV valid',
        description: 'Periksa header atau format kolom CSV Seller Center Anda.',
        variant: 'warning',
      });
      return;
    }

    const rowsToImport = [...parsedCsvPreview.rows];
    const detectedFormat = parsedCsvPreview.detectedFormat;
    const newCustomersMsg =
      newCsvCustomersCount > 0
        ? ` dan menambahkan ${newCsvCustomersCount} pelanggan baru`
        : '';

    requestConfirm({
      title: `Impor ${rowsToImport.length} Pesanan CSV`,
      message: `Impor ${rowsToImport.length} pesanan (${detectedFormat})${newCustomersMsg} ke daftar pesanan aktif?`,
      confirmLabel: `Ya, Impor ${rowsToImport.length} Pesanan`,
      onConfirm: () => {
        const workingCustomers = [...bizCustomers];
        let createdCustomers = 0;
        let imported = 0;

        for (const row of rowsToImport) {
          const ch =
            bizChannels.find((c) => c.type.toLowerCase() === row.channelType.toLowerCase()) ||
            bizChannels[0] ||
            channels[0];

          let cust = workingCustomers.find(
            (c) =>
              c.name.trim().toLowerCase() === row.customerName.trim().toLowerCase() ||
              (row.customerPhone && (c.whatsapp === row.customerPhone || c.phone === row.customerPhone))
          );

          if (!cust) {
            const phone = row.customerPhone || '6281200000000';
            cust = addCustomer({
              name: row.customerName,
              phone,
              whatsapp: phone,
              email: `${row.customerName.toLowerCase().replace(/[^a-z0-9]+/g, '.')}@pelanggan.id`,
              city: row.city || 'Jakarta Selatan',
              segment: 'NEW',
              tags: ['CSV Import', row.sourceFormat],
              addresses: [
                {
                  id: `addr-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
                  label: 'Alamat Utama',
                  recipient: row.customerName,
                  phone,
                  street: row.shippingAddress,
                  city: row.city || 'Jakarta Selatan',
                  province: 'Indonesia',
                  postalCode: '12000',
                  isDefault: true,
                },
              ],
              notes: [],
              followUpDate: null,
            });
            workingCustomers.push(cust);
            createdCustomers++;
          }

          const skuLower = row.skuHint.toLowerCase();
          const nameLower = row.productNameHint.toLowerCase();
          const prod =
            bizProducts.find(
              (p) =>
                (skuLower && p.sku.toLowerCase() === skuLower) ||
                (skuLower && p.variants.some((v) => v.sku.toLowerCase() === skuLower))
            ) ||
            bizProducts.find(
              (p) =>
                (nameLower && p.name.toLowerCase().includes(nameLower)) ||
                (skuLower && p.name.toLowerCase().includes(skuLower))
            ) ||
            bizProducts[0] ||
            products[0];

          if (ch && cust && prod) {
            const matchedVariant =
              prod.variants.find((v) => skuLower && v.sku.toLowerCase() === skuLower) ||
              prod.variants[0];
            const created = createOrder({
              customerId: cust.id,
              channelId: ch.id,
              items: [
                {
                  productId: prod.id,
                  variantId: matchedVariant?.id || prod.variants[0]?.id || '',
                  supplierId: prod.supplierLinks[0]?.supplierId || 'sup-1',
                  quantity: row.quantity,
                  customSellingPrice: row.customUnitPrice,
                },
              ],
              discount: row.discount,
              shippingFeeCharged: row.shippingFeeCharged,
              shippingProvider: row.shippingProvider,
              shippingAddressOverride: row.shippingAddress,
              paymentMethod: row.paymentMethod,
              paymentStatus: row.paymentStatus,
              notes: row.externalOrderRef ? `[${row.externalOrderRef}] ${row.notes}` : row.notes,
            });
            if (created) imported++;
          }
        }

        setImportOpen(false);
        pushToast({
          title: `${imported} Pesanan ${detectedFormat} Diimpor`,
          description:
            createdCustomers > 0
              ? `${createdCustomers} pelanggan baru otomatis ditambahkan ke database.`
              : 'Semua pembeli dicocokkan dengan pelanggan terdaftar.',
          variant: 'success',
        });
      },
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
            Kelola pesanan masuk dari semua kanal, lalu lanjutkan ke Cek Bayar &amp; COD.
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
              onClick={() => setViewMode('sku_queue')}
              data-testid="orders-tab-sku-queue"
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer transition-colors ${
                viewMode === 'sku_queue'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <AlertTriangle
                className={`w-3.5 h-3.5 ${
                  viewMode === 'sku_queue'
                    ? 'text-white'
                    : pendingSkuQueueCount > 0
                      ? 'text-amber-500'
                      : 'text-slate-400'
                }`}
              />
              <span>Review SKU ({pendingSkuQueueCount})</span>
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

      {viewMode === 'sku_queue' ? (
        <MarketplaceSkuQueuePanel />
      ) : viewMode === 'progress2d' ? (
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
                <option value="Blibli">Blibli</option>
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
                        {o.externalOrderId && (
                          <div className="text-[10px] font-mono text-slate-500 truncate max-w-[130px]">
                            API #{o.externalOrderId}
                          </div>
                        )}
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
                      <td className="py-2.5 px-2 max-w-[165px]">
                        <div className="truncate font-medium">{firstItem?.productName}</div>
                        <div className="text-[11px] text-slate-400 truncate">
                          {firstItem?.variantName} · {firstItem?.quantity}x
                          {o.items.length > 1 && (
                            <span className="ml-1 font-semibold text-blue-600 dark:text-blue-400">
                              +{o.items.length - 1} SKU
                            </span>
                          )}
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
                        {o.marketplaceAwbSyncStatus === 'SYNCED' && (
                          <div className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400 truncate">
                            AWB API OK
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-2 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {primaryNext && (
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() =>
                                requestConfirm({
                                  title: `Ubah Status Pesanan ${o.orderNumber}`,
                                  message: `Lanjutkan status pesanan ${o.orderNumber} (${o.customerName}) ke "${ORDER_STATUS_META[primaryNext].label}"?`,
                                  confirmLabel: `Ya, ${ORDER_STATUS_META[primaryNext].label}`,
                                  onConfirm: () => advanceOrderStatus(o.id, primaryNext),
                                })
                              }
                            >
                              <CheckSquare className="w-3 h-3" />
                              <span>{ORDER_STATUS_META[primaryNext].label}</span>
                            </Button>
                          )}
                          <Button
                            size="sm"
                            variant="secondary"
                            data-testid={`btn-label-${o.orderNumber}`}
                            onClick={() => setSelectedLabelOrderId(o.id)}
                          >
                            <Printer className="w-3 h-3" />
                            <span>Label A6</span>
                          </Button>
                          {['SHIPPED', 'DELIVERED', 'FAILED DELIVERY', 'RETURNED', 'DISPUTED'].includes(
                            o.fulfillmentStatus
                          ) && (
                            <Button
                              size="sm"
                              variant="ghost"
                              data-testid={`btn-rts-${o.orderNumber}`}
                              onClick={() => {
                                setRtsOrder(o);
                                setRtsOutcome('RETURNED');
                                setRtsReasonCategory('BUYER_CANCEL_RTS');
                                setRtsShippingLoss(o.shippingFeeCharged || 15000);
                                setRtsDamagedLoss(0);
                                setRtsRefundLoss(
                                  o.paymentMethod !== 'COD' ? o.totalOrderValue : 0
                                );
                                setRtsClaimAmount(0);
                                setRtsEvidenceNote('');
                                setRtsNote('');
                              }}
                            >
                              <RotateCcw className="w-3 h-3 text-rose-500" />
                              <span>RTS</span>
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

      {/* CSV Import Modal (Marketplace Seller Center & Standard) */}
      <Modal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        title="Impor Pesanan CSV (Shopee / Tokopedia / TikTok Shop)"
        subtitle="Deteksi otomatis kolom Seller Center: metode bayar (COD/Escrow), ongkir aktual, & buat pelanggan baru otomatis."
        maxWidth="max-w-2xl"
      >
        <div className="space-y-3.5 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                Preset Format Kolom CSV
              </label>
              <select
                value={csvPreset}
                onChange={(e) => setCsvPreset(e.target.value as CsvFormatPreset)}
                data-testid="csv-preset-select"
                className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
              >
                <option value="AUTO">Deteksi Otomatis (Rekomendasi)</option>
                <option value="SHOPEE">Shopee Seller Center Export</option>
                <option value="TOKOPEDIA">Tokopedia Seller Export</option>
                <option value="TIKTOK_SHOP">TikTok Shop Export</option>
                <option value="STANDARD">Format Standar (Nama, SKU, Qty, Alamat)</option>
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                Unggah File CSV Ekspor
              </label>
              <label className="flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 cursor-pointer hover:border-blue-500">
                <FileUp className="w-4 h-4 text-blue-500" />
                <span>Pilih File .CSV / .TXT</span>
                <input
                  type="file"
                  accept=".csv,.txt"
                  className="hidden"
                  onChange={(e) => handleCsvFileUpload(e.target.files?.[0])}
                />
              </label>
            </div>
          </div>

          <textarea
            rows={5}
            value={csvImportText}
            onChange={(e) => setCsvImportText(e.target.value)}
            data-testid="csv-import-textarea"
            className="w-full p-3 text-xs font-mono rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
          />

          <div
            data-testid="csv-import-preview"
            className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 font-semibold">
              <span>
                Format Terdeteksi: <span className="text-blue-600 dark:text-blue-400">{parsedCsvPreview.detectedFormat}</span> ·{' '}
                {parsedCsvPreview.rows.length} pesanan siap diimpor
              </span>
              {newCsvCustomersCount > 0 && (
                <span className="text-emerald-600 dark:text-emerald-400">
                  +{newCsvCustomersCount} pelanggan baru akan dibuat otomatis
                </span>
              )}
            </div>
            {parsedCsvPreview.rows.slice(0, 3).map((r) => (
              <div
                key={r.rowIndex}
                className="flex flex-wrap items-center justify-between gap-2 text-[11px] py-1 border-t border-slate-200 dark:border-slate-800"
              >
                <span className="font-medium">
                  {r.customerName} ({r.city}) · {r.skuHint || r.productNameHint} x{r.quantity}
                </span>
                <span className="font-mono text-slate-500">
                  {r.channelType} · {r.paymentMethod} · Ongkir {formatIDR(r.shippingFeeCharged)}
                </span>
              </div>
            ))}
          </div>

          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setImportOpen(false)}>
              Batal
            </Button>
            <Button onClick={handleCsvImport} data-testid="csv-import-submit-btn">
              Impor {parsedCsvPreview.rows.length} Pesanan
            </Button>
          </div>
        </div>
      </Modal>

      {/* Quick RTS / Return Modal */}
      <Modal
        open={Boolean(rtsOrder)}
        onClose={() => setRtsOrder(null)}
        title={rtsOrder ? `Catat Retur / Paket RTS · ${rtsOrder.orderNumber}` : ''}
        subtitle="Beban ongkir retur COD, barang rusak, dan refund otomatis tercatat sebagai outflow di Laporan Keuangan."
        maxWidth="max-w-lg"
      >
        {rtsOrder && (
          <div className="space-y-3.5 text-xs">
            <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <div className="font-semibold">{rtsOrder.customerName}</div>
              <div className="text-slate-500">
                {rtsOrder.shippingProvider} · Nilai Order {formatIDR(rtsOrder.totalOrderValue)} ({formatPaymentMethodLabel(rtsOrder.paymentMethod)})
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-medium mb-1">Status Penyelesaian RTS</label>
                <select
                  value={rtsOutcome}
                  onChange={(e) =>
                    setRtsOutcome(e.target.value as 'FAILED DELIVERY' | 'RETURNED' | 'REFUNDED')
                  }
                  className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                >
                  <option value="FAILED DELIVERY">Gagal Kirim (RTS)</option>
                  <option value="RETURNED">Barang Retur Diterima</option>
                  <option value="REFUNDED">Refund Penuh Pembeli</option>
                </select>
              </div>
              <div>
                <label className="block font-medium mb-1">Jalur Penyebab Retur</label>
                <select
                  value={rtsReasonCategory}
                  onChange={(e) => setRtsReasonCategory(e.target.value as ReturnReasonCategory)}
                  className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                >
                  <option value="BUYER_CANCEL_RTS">Pembeli Tolak / Alamat Gagal (RTS)</option>
                  <option value="SUPPLIER_ERROR">Kesalahan Kirim / Varian Supplier</option>
                  <option value="COURIER_DAMAGE_LOST">Rusak / Hilang di Ekspedisi</option>
                  <option value="PRODUCT_DEFECT">Produk Cacat Produksi</option>
                </select>
              </div>
              <div>
                <label className="block font-medium mb-1">Beban Ongkir Retur (IDR)</label>
                <input
                  type="number"
                  min={0}
                  value={rtsShippingLoss}
                  onChange={(e) => setRtsShippingLoss(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full px-3 py-2 rounded-lg font-mono bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Kerugian HPP Rusak (IDR)</label>
                <input
                  type="number"
                  min={0}
                  value={rtsDamagedLoss}
                  onChange={(e) => setRtsDamagedLoss(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full px-3 py-2 rounded-lg font-mono bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Refund ke Pembeli (IDR)</label>
                <input
                  type="number"
                  min={0}
                  value={rtsRefundLoss}
                  onChange={(e) => setRtsRefundLoss(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full px-3 py-2 rounded-lg font-mono bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                />
              </div>
              {(rtsReasonCategory === 'SUPPLIER_ERROR' ||
                rtsReasonCategory === 'COURIER_DAMAGE_LOST' ||
                rtsReasonCategory === 'PRODUCT_DEFECT') && (
                <div>
                  <label className="block font-medium mb-1">Nilai Klaim Penggantian (IDR)</label>
                  <input
                    type="number"
                    min={0}
                    value={rtsClaimAmount}
                    onChange={(e) => setRtsClaimAmount(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full px-3 py-2 rounded-lg font-mono bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                  />
                </div>
              )}
            </div>
            {(rtsReasonCategory === 'SUPPLIER_ERROR' ||
              rtsReasonCategory === 'COURIER_DAMAGE_LOST' ||
              rtsReasonCategory === 'PRODUCT_DEFECT') && (
              <div>
                <label className="block font-medium mb-1">Bukti Unboxing / Resi Klaim</label>
                <input
                  type="text"
                  value={rtsEvidenceNote}
                  onChange={(e) => setRtsEvidenceNote(e.target.value)}
                  placeholder="Link video unboxing atau nomor tiket klaim kurir/supplier"
                  className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                />
              </div>
            )}
            <div>
              <label className="block font-medium mb-1">Catatan Retur / Alasan Kurir</label>
              <input
                type="text"
                value={rtsNote}
                onChange={(e) => setRtsNote(e.target.value)}
                placeholder="Contoh: Pembeli menolak bayar COD saat kurir tiba"
                className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
              />
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <Button variant="secondary" onClick={() => setRtsOrder(null)}>
                Batal
              </Button>
              <Button
                variant="danger"
                onClick={() => {
                  const targetOrder = rtsOrder;
                  const payload = {
                    outcome: rtsOutcome,
                    reasonCategory: rtsReasonCategory,
                    returnShippingFee: rtsShippingLoss,
                    damagedCogsLoss: rtsDamagedLoss,
                    refundAmount: rtsRefundLoss,
                    claimAmount: rtsClaimAmount,
                    evidenceRef: rtsEvidenceNote,
                    note: rtsNote,
                  };
                  requestConfirm({
                    title: 'Catat Retur / Beban RTS',
                    message: `Catat status ${payload.outcome} (${formatReturnReasonCategoryLabel(payload.reasonCategory)}) dan beban kerugian ke Laporan Keuangan untuk pesanan ${targetOrder.orderNumber}?`,
                    confirmLabel: 'Ya, Catat Beban RTS',
                    danger: true,
                    onConfirm: () => {
                      const ok = recordOrderRtsReturn(targetOrder.id, payload);
                      if (ok) setRtsOrder(null);
                    },
                  });
                }}
              >
                Simpan Beban RTS ke Keuangan
              </Button>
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
