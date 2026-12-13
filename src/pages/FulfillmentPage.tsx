import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ClipboardCopy,
  FileCheck,
  Map as MapIcon,
  MessageCircle,
  Printer,
  Radar,
  Send,
  ShieldAlert,
  Truck,
} from 'lucide-react';
import { useAppStore } from '../stores/useAppStore';
import { requestConfirm } from '../stores/useConfirmStore';
import { PurchaseOrder, WaybillTrackingResult } from '../types/domain';
import {
  filterOrdersByHub,
  filterPurchaseOrdersByHub,
  filterShipmentsByHub,
  isAllHubsFilter,
} from '../utils/hubFilter';
import { formatDateID, formatIDR, ORDER_STATUS_META } from '../utils/formatters';
import { getOrderPendingSupplierIdsForPo } from '../utils/multiSkuOrder';
import { apiFetch } from '../utils/apiAuthFetch';
import { inferCourierCodeFromProvider } from '../utils/rajaongkir';
import { pushMarketplaceAwb } from '../utils/marketplaceApiClient';
import {
  inferMarketplaceProviderFromOrder,
  MARKETPLACE_PROVIDER_META,
} from '../utils/marketplaceSync';
import {
  formatPaymentMethodLabel,
  formatPoStatusLabel,
  formatShipmentStatusLabel,
  partitionFulfillmentQueue,
} from '../utils/processFlow';
import { isPurchaseOrderSlaOverdue } from '../utils/settlementLifecycle';
import {
  WhatsAppQuickLaunchContext,
  WhatsAppQuickModal,
} from '../components/communication/WhatsAppQuickModal';
import { HubSupplierFilter } from '../components/logistics/HubSupplierFilter';
import { Button, Modal, SectionHeader, Surface } from '../components/ui/Primitives';

export function FulfillmentPage() {
  const activeBusinessId = useAppStore((s) => s.activeBusinessId);
  const orders = useAppStore((s) => s.orders);
  const suppliers = useAppStore((s) => s.suppliers);
  const purchaseOrders = useAppStore((s) => s.purchaseOrders);
  const shipments = useAppStore((s) => s.shipments);
  const selectedPoId = useAppStore((s) => s.selectedPoId);
  const selectedHubSupplierId = useAppStore((s) => s.selectedHubSupplierId);
  const setSelectedPoId = useAppStore((s) => s.setSelectedPoId);
  const setSelectedHubSupplierId = useAppStore((s) => s.setSelectedHubSupplierId);
  const setActivePage = useAppStore((s) => s.setActivePage);
  const setSelectedOrderId = useAppStore((s) => s.setSelectedOrderId);
  const setSelectedLabelOrderId = useAppStore((s) => s.setSelectedLabelOrderId);
  const generatePurchaseOrder = useAppStore((s) => s.generatePurchaseOrder);
  const updatePurchaseOrderStatus = useAppStore((s) => s.updatePurchaseOrderStatus);
  const reportPurchaseOrderException = useAppStore((s) => s.reportPurchaseOrderException);
  const resolvePurchaseOrderException = useAppStore((s) => s.resolvePurchaseOrderException);
  const markPurchaseOrderPaid = useAppStore((s) => s.markPurchaseOrderPaid);
  const syncWaybillTracking = useAppStore((s) => s.syncWaybillTracking);
  const markOrderMarketplaceAwbSynced = useAppStore((s) => s.markOrderMarketplaceAwbSynced);
  const pushToast = useAppStore((s) => s.pushToast);

  const [tab, setTab] = useState<'queue' | 'pos' | 'shipments'>('queue');
  const [trackingDraft, setTrackingDraft] = useState('');
  const [courierDraft, setCourierDraft] = useState('SiCepat BEST');
  const [actualCostDraft, setActualCostDraft] = useState<number>(0);
  const [poExceptionKind, setPoExceptionKind] = useState<
    'REJECTED_BY_SUPPLIER' | 'PRICE_CHANGED' | 'DELAYED'
  >('DELAYED');
  const [poExceptionReason, setPoExceptionReason] = useState('');
  const [waModalCtx, setWaModalCtx] = useState<WhatsAppQuickLaunchContext | null>(null);
  const [trackingLoadingId, setTrackingLoadingId] = useState<string | null>(null);
  const [pushingAwbShipmentId, setPushingAwbShipmentId] = useState<string | null>(null);
  const [waybillResultsByShipment, setWaybillResultsByShipment] = useState<
    Record<string, WaybillTrackingResult>
  >({});

  const bizSuppliers = useMemo(
    () => suppliers.filter((s) => s.businessId === activeBusinessId),
    [suppliers, activeBusinessId]
  );

  const bizOrders = useMemo(
    () => orders.filter((o) => o.businessId === activeBusinessId),
    [orders, activeBusinessId]
  );

  const allBizPos = useMemo(
    () => purchaseOrders.filter((po) => po.businessId === activeBusinessId),
    [purchaseOrders, activeBusinessId]
  );

  // Partition orders into PO-ready (verified) vs blocked by payment/COD validation
  const { readyForPo, blockedByValidation } = useMemo(
    () => partitionFulfillmentQueue(filterOrdersByHub(bizOrders, selectedHubSupplierId), allBizPos),
    [bizOrders, selectedHubSupplierId, allBizPos]
  );

  const unfulfilledGroupedBySupplier = useMemo(() => {
    const groups = new Map<string, typeof readyForPo>();
    for (const o of readyForPo) {
      const pendingSupplierIds = getOrderPendingSupplierIdsForPo(o, allBizPos);
      const scopedSupplierIds = isAllHubsFilter(selectedHubSupplierId)
        ? pendingSupplierIds
        : pendingSupplierIds.filter((id) => id === selectedHubSupplierId);

      for (const supId of scopedSupplierIds) {
        const arr = groups.get(supId) || [];
        arr.push(o);
        groups.set(supId, arr);
      }
    }
    return Array.from(groups.entries()).map(([supplierId, list]) => ({
      supplier: bizSuppliers.find((s) => s.id === supplierId),
      supplierId,
      orders: list,
    }));
  }, [readyForPo, allBizPos, bizSuppliers, selectedHubSupplierId]);

  const bizPos = useMemo(
    () =>
      filterPurchaseOrdersByHub(
        purchaseOrders.filter((po) => po.businessId === activeBusinessId),
        selectedHubSupplierId
      ),
    [purchaseOrders, activeBusinessId, selectedHubSupplierId]
  );

  const bizShipments = useMemo(
    () =>
      filterShipmentsByHub(
        shipments.filter((sh) => sh.businessId === activeBusinessId),
        selectedHubSupplierId
      ),
    [shipments, activeBusinessId, selectedHubSupplierId]
  );

  const activePo = useMemo(
    () => purchaseOrders.find((po) => po.id === selectedPoId) || null,
    [purchaseOrders, selectedPoId]
  );

  const delayedPos = useMemo(
    () =>
      bizPos.filter(
        (po) =>
          isPurchaseOrderSlaOverdue(po) ||
          po.status === 'REJECTED_BY_SUPPLIER' ||
          po.status === 'PRICE_CHANGED' ||
          po.status === 'DELAYED' ||
          ((po.status === 'SENT_TO_SUPPLIER' || po.status === 'PROCESSING') &&
            Date.now() - new Date(po.createdAt).getTime() > 24 * 3600_000)
      ),
    [bizPos]
  );

  const copyInstructions = (po: PurchaseOrder) => {
    const lines = [
      `PURCHASE ORDER: ${po.poNumber}`,
      `Kepada: ${po.supplierName}`,
      `Instruksi: ${po.instructions}`,
      'Item:',
      ...po.items.map(
        (i) => `- ${i.orderNumber}: ${i.productName} (${i.variantName}) x${i.quantity}`
      ),
    ].join('\n');
    navigator.clipboard?.writeText(lines);
    pushToast({
      title: 'Instruksi PO Disalin',
      description: 'Siap ditempel manual ke WhatsApp/Email, atau klik "Kirim PO via WA" untuk kirim langsung.',
      variant: 'info',
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">
            3. Pesan ke Supplier (PO) &amp; Input Resi
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Pesanan yang lolos cek bayar siap dibuatkan PO supplier dan dicatat nomor resinya.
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

          <div className="inline-flex p-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            {(
              [
                ['queue', `1. Siap Buat PO (${readyForPo.length})`],
                ['pos', `2. Pantau PO & Follow-up (${bizPos.length})`],
                ['shipments', `3. Resi & Pengiriman (${bizShipments.length})`],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setTab(k)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                  tab === k
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Delayed PO Warning */}
      {delayedPos.length > 0 && (
        <Surface className="p-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-amber-500/40 bg-amber-500/5">
          <div className="flex items-start gap-2.5 text-xs">
            <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
            <div>
              <span className="font-semibold text-amber-600 dark:text-amber-400">
                {delayedPos.length} Purchase Order melewati 24 jam tanpa resi.
              </span>{' '}
              Gunakan pengingat WhatsApp siap-kirim di detail PO untuk follow-up supplier.
            </div>
          </div>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              setTab('pos');
              setSelectedPoId(delayedPos[0].id);
            }}
          >
            Tinjau PO Tertunda
          </Button>
        </Surface>
      )}

      {/* Tab 1: Queue Grouped by Supplier (Verified Gate Enforced) */}
      {tab === 'queue' && (
        <div className="space-y-4">
          {unfulfilledGroupedBySupplier.length === 0 ? (
            <Surface className="p-6 text-center space-y-2">
              <div className="text-sm font-semibold text-slate-900 dark:text-white">
                Belum ada pesanan terverifikasi yang menunggu PO baru
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {blockedByValidation.length > 0
                  ? `Ada ${blockedByValidation.length} pesanan yang masih tertahan di tahap Cek Bayar & COD.`
                  : 'Semua pesanan terverifikasi sudah dibuatkan Purchase Order.'}
              </p>
              {blockedByValidation.length > 0 && (
                <div className="pt-1">
                  <Button size="sm" onClick={() => setActivePage('payment-validation')}>
                    <span>Buka 2. Cek Bayar &amp; COD</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Button>
                </div>
              )}
            </Surface>
          ) : (
            unfulfilledGroupedBySupplier.map((group) => {
              const totalModal = group.orders.reduce(
                (s, o) =>
                  s +
                  o.items
                    .filter((it) => it.supplierId === group.supplierId)
                    .reduce((is, it) => is + it.purchaseCost * it.quantity, 0),
                0
              );
              return (
                <Surface key={group.supplierId} className="p-4 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-bold">
                        {group.supplier?.name || 'Supplier Tidak Diketahui'}
                      </h3>
                      <p className="text-xs text-slate-500">
                        {group.orders.length} pesanan siap dibuatkan PO · Estimasi modal{' '}
                        <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                          {formatIDR(totalModal)}
                        </span>
                      </p>
                    </div>
                    <Button
                      size="sm"
                      data-testid={`generate-po-${group.supplierId}`}
                      onClick={() => {
                        const supId = group.supplierId;
                        const supName = group.supplier?.name || 'Supplier';
                        const ordIds = group.orders.map((o) => o.id);
                        requestConfirm({
                          title: 'Terbitkan Purchase Order Supplier',
                          message: `Terbitkan Purchase Order ke ${supName} untuk ${ordIds.length} pesanan (estimasi modal ${formatIDR(totalModal)})?`,
                          confirmLabel: `Ya, Terbitkan PO (${ordIds.length})`,
                          onConfirm: () => {
                            const po = generatePurchaseOrder(supId, ordIds);
                            if (po) {
                              setTab('pos');
                              setSelectedPoId(po.id);
                            }
                          },
                        });
                      }}
                    >
                      <FileCheck className="w-3.5 h-3.5" />
                      <span>Terbitkan Purchase Order ({group.orders.length})</span>
                    </Button>
                  </div>

                  <div className="border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                    {group.orders.map((o) => {
                      const supplierScopedItems = o.items.filter(
                        (it) => it.supplierId === group.supplierId
                      );
                      return (
                        <div key={o.id} className="p-2.5 flex items-center justify-between gap-3">
                          <div>
                            <span className="font-mono font-semibold">{o.orderNumber}</span> ·{' '}
                            <span>{o.customerName}</span>
                            {o.items.length > supplierScopedItems.length && (
                              <span className="ml-1.5 text-[11px] font-medium text-blue-600 dark:text-blue-400">
                                (Auto-Split Multi-Supplier)
                              </span>
                            )}
                            <div className="text-[11px] text-slate-400">
                              {supplierScopedItems
                                .map((i) => `${i.productName} (${i.quantity}x)`)
                                .join(', ')}
                            </div>
                          </div>
                          <div className="font-mono text-right">
                            <div className="text-emerald-600 dark:text-emerald-400 font-medium">
                              {ORDER_STATUS_META[o.fulfillmentStatus].label}
                            </div>
                            <div className="text-[11px] text-slate-400">{o.shippingProvider}</div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </Surface>
              );
            })
          )}

          {/* Blocked Orders Waiting for Payment / COD Validation */}
          {blockedByValidation.length > 0 && (
            <Surface className="p-4 space-y-3" data-testid="fulfillment-blocked-orders">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-start gap-2.5">
                  <ShieldAlert className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                  <div>
                    <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                      Tertahan Sebelum PO: Menunggu Cek Bayar &amp; COD ({blockedByValidation.length})
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Pesanan berikut belum bisa dibuatkan PO ke supplier sebelum pembayaran atau risiko COD-nya disetujui.
                    </p>
                  </div>
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => setActivePage('payment-validation')}
                  className="shrink-0"
                >
                  <span>Validasi di Cek Bayar &amp; COD</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Button>
              </div>

              <div className="border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {blockedByValidation.map(({ order: o, reason }) => (
                  <div
                    key={o.id}
                    className="p-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                          {o.orderNumber}
                        </span>
                        <span>{o.customerName}</span>
                        <span className="text-slate-400">·</span>
                        <span className="text-slate-500 dark:text-slate-400">
                          {formatPaymentMethodLabel(o.paymentMethod)}
                        </span>
                      </div>
                      <div className="text-[11px] text-amber-600 dark:text-amber-400 mt-0.5">
                        {reason}
                      </div>
                    </div>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        setSelectedOrderId(o.id);
                        setActivePage('payment-validation');
                      }}
                      className="shrink-0"
                    >
                      <span>Cek Pembayaran</span>
                    </Button>
                  </div>
                ))}
              </div>
            </Surface>
          )}
        </div>
      )}

      {/* Tab 2: Purchase Orders */}
      {tab === 'pos' && (
        <Surface className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 bg-slate-50/70 dark:bg-slate-900/50">
                  <th className="py-2.5 px-4">Nomor PO</th>
                  <th className="py-2.5 px-3">Supplier</th>
                  <th className="py-2.5 px-3">Item</th>
                  <th className="py-2.5 px-3 text-right">Biaya Aktual</th>
                  <th className="py-2.5 px-3">Pembayaran</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {bizPos.map((po) => {
                  const slaOverdue = isPurchaseOrderSlaOverdue(po);
                  const isPoException =
                    po.status === 'REJECTED_BY_SUPPLIER' ||
                    po.status === 'PRICE_CHANGED' ||
                    po.status === 'DELAYED';
                  return (
                    <tr key={po.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 px-4 font-mono font-semibold">
                        <div>{po.poNumber}</div>
                        {(slaOverdue || po.slaDueAt) && (
                          <div
                            className={`text-[10px] font-sans ${
                              slaOverdue ? 'text-rose-500 font-semibold' : 'text-slate-400'
                            }`}
                          >
                            {slaOverdue
                              ? 'SLA Terlewati!'
                              : `SLA s/d ${formatDateID(po.slaDueAt!, true)}`}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3">{po.supplierName}</td>
                      <td className="py-2.5 px-3">{po.items.length} baris order</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        {formatIDR(po.totalActualCost || po.totalExpectedCost)}
                      </td>
                      <td className="py-2.5 px-3">
                        <span className={po.isPaid ? 'text-emerald-500 font-medium' : 'text-amber-500'}>
                          {po.isPaid ? 'Lunas' : `Jatuh Tempo ${formatDateID(po.paymentDueDate)}`}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 font-medium">
                        <span
                          className={
                            isPoException
                              ? 'text-rose-600 dark:text-rose-400'
                              : po.status === 'SHIPPED'
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : undefined
                          }
                        >
                          {formatPoStatusLabel(po.status)}
                        </span>
                        {(po.rejectionReason || po.priceAdjustmentNote) && (
                          <div className="text-[10px] text-slate-400 truncate max-w-[180px]">
                            {po.rejectionReason || po.priceAdjustmentNote}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            setSelectedPoId(po.id);
                            setActualCostDraft(po.totalActualCost || po.totalExpectedCost);
                            setPoExceptionReason(po.rejectionReason || po.priceAdjustmentNote || '');
                          }}
                        >
                          Buka Detail PO
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Surface>
      )}

      {/* Tab 3: Shipments */}
      {tab === 'shipments' && (
        <Surface className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 bg-slate-50/70 dark:bg-slate-900/50">
                  <th className="py-2.5 px-4">No. Pengiriman</th>
                  <th className="py-2.5 px-3">No. Pesanan</th>
                  <th className="py-2.5 px-3">Ekspedisi</th>
                  <th className="py-2.5 px-3">No. Resi</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3">Tanggal Kirim</th>
                  <th className="py-2.5 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {bizShipments.map((sh) => {
                  const relatedOrder = bizOrders.find((o) => o.id === sh.orderId);
                  const tracked = waybillResultsByShipment[sh.id];
                  return (
                    <tr key={sh.id} className="align-top">
                      <td className="py-2.5 px-4 font-mono">{sh.shipmentNumber}</td>
                      <td className="py-2.5 px-3 font-mono font-semibold">{sh.orderNumber}</td>
                      <td className="py-2.5 px-3">{sh.courier}</td>
                      <td className="py-2.5 px-3 font-mono text-blue-600 dark:text-blue-400">
                        <div>{sh.trackingNumber}</div>
                        {tracked && (
                          <div
                            className={`mt-1 text-[11px] font-sans ${
                              tracked.codRiskAlert
                                ? 'text-rose-600 dark:text-rose-400 font-semibold'
                                : 'text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            [{tracked.mode}] {tracked.summary}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3">{formatShipmentStatusLabel(sh.status)}</td>
                      <td className="py-2.5 px-3 font-mono text-slate-400">
                        {formatDateID(sh.shippedAt)}
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <Button
                            size="sm"
                            variant="secondary"
                            data-testid={`track-shipment-${sh.orderNumber}`}
                            disabled={trackingLoadingId === sh.id}
                            onClick={() => {
                              requestConfirm({
                                title: 'Lacak & Sinkronkan Resi',
                                message: `Lacak resi ${sh.trackingNumber} (${sh.courier}) dan perbarui status pengiriman pesanan ${sh.orderNumber}?`,
                                confirmLabel: 'Ya, Lacak & Sinkronkan',
                                onConfirm: async () => {
                                  setTrackingLoadingId(sh.id);
                                  try {
                                    const resp = await apiFetch('/api/logistics/rajaongkir/waybill', {
                                      method: 'POST',
                                      headers: { 'Content-Type': 'application/json' },
                                      body: JSON.stringify({
                                        waybill: sh.trackingNumber,
                                        courier: inferCourierCodeFromProvider(sh.courier),
                                        isCod: relatedOrder?.paymentMethod === 'COD',
                                      }),
                                    });
                                    if (resp.ok) {
                                      const res = (await resp.json()) as WaybillTrackingResult;
                                      setWaybillResultsByShipment((prev) => ({ ...prev, [sh.id]: res }));
                                      syncWaybillTracking(sh.orderId, res);
                                    }
                                  } catch {
                                    pushToast({ title: 'Gagal melacak resi', variant: 'error' });
                                  } finally {
                                    setTrackingLoadingId(null);
                                  }
                                },
                              });
                            }}
                          >
                            <Radar className="w-3 h-3" />
                            <span>{trackingLoadingId === sh.id ? 'Melacak...' : 'Lacak Resi'}</span>
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => setSelectedLabelOrderId(sh.orderId)}
                          >
                            <Printer className="w-3 h-3" />
                            <span>Label A6</span>
                          </Button>
                          {(() => {
                            const mpProvider = relatedOrder
                              ? inferMarketplaceProviderFromOrder(relatedOrder)
                              : null;
                            if (!mpProvider || !relatedOrder) return null;
                            const isSynced = relatedOrder.marketplaceAwbSyncStatus === 'SYNCED';
                            return (
                              <Button
                                size="sm"
                                variant={isSynced ? 'ghost' : 'secondary'}
                                disabled={pushingAwbShipmentId === sh.id}
                                data-testid={`push-awb-shipment-${sh.orderNumber}`}
                                onClick={async () => {
                                  setPushingAwbShipmentId(sh.id);
                                  try {
                                    const res = await pushMarketplaceAwb({
                                      provider: mpProvider,
                                      externalOrderId:
                                        relatedOrder.externalOrderId || relatedOrder.orderNumber,
                                      trackingNumber: sh.trackingNumber,
                                      courier: sh.courier,
                                      pickupMethod: 'PICKUP',
                                    });
                                    markOrderMarketplaceAwbSynced(relatedOrder.id, {
                                      provider: mpProvider,
                                      mode: res.mode,
                                      ok: res.ok,
                                      trackingNumber: sh.trackingNumber,
                                      detail: res.detail,
                                      pushedAt: res.pushedAt,
                                    });
                                    pushToast({
                                      title: `Resi Didorong ke ${MARKETPLACE_PROVIDER_META[mpProvider].shortLabel}`,
                                      description: res.detail,
                                      variant: 'success',
                                    });
                                  } catch (err) {
                                    pushToast({
                                      title: 'Gagal Dorong Resi',
                                      description:
                                        err instanceof Error ? err.message : 'Kesalahan API',
                                      variant: 'error',
                                    });
                                  } finally {
                                    setPushingAwbShipmentId(null);
                                  }
                                }}
                              >
                                {isSynced ? (
                                  <CheckCircle2 className="w-3 h-3 text-emerald-500" />
                                ) : (
                                  <Send className="w-3 h-3" />
                                )}
                                <span>
                                  {pushingAwbShipmentId === sh.id
                                    ? 'Mendorong...'
                                    : isSynced
                                      ? 'AWB API OK'
                                      : `Dorong ${MARKETPLACE_PROVIDER_META[mpProvider].shortLabel}`}
                                </span>
                              </Button>
                            );
                          })()}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="p-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs">
            <span className="text-slate-500 dark:text-slate-400">
              Ingin melihat rute perjalanan dan paket terlambat?
            </span>
            <Button size="sm" variant="secondary" onClick={() => setActivePage('world')}>
              <MapIcon className="w-3.5 h-3.5" />
              <span>Buka 4. Lacak Pengiriman</span>
            </Button>
          </div>
        </Surface>
      )}

      {/* PO Detail Modal */}
      <Modal
        open={Boolean(activePo)}
        onClose={() => setSelectedPoId(null)}
        title={activePo ? `Detail Purchase Order ${activePo.poNumber}` : ''}
        subtitle={
          activePo
            ? `Supplier: ${activePo.supplierName} · Status: ${formatPoStatusLabel(activePo.status)}`
            : undefined
        }
        maxWidth="max-w-3xl"
      >
        {activePo && (
          <div className="space-y-4 text-xs">
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div>
                <div className="font-semibold">Komunikasi Supplier Terpusat (Fonnte / WA Cloud)</div>
                <div className="text-slate-500">
                  Kirim instruksi PO resmi atau follow-up proses & nomor resi langsung ke WhatsApp {activePo.supplierName}.
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                <Button
                  size="sm"
                  variant="primary"
                  onClick={() => {
                    const sup = bizSuppliers.find((s) => s.id === activePo.supplierId);
                    setWaModalCtx({
                      partyType: 'SUPPLIER',
                      partyId: activePo.supplierId,
                      partyName: sup?.name || activePo.supplierName,
                      phone: sup?.whatsapp || sup?.phone || '',
                      intent: 'KIRIM_PO',
                      poId: activePo.id,
                      orderId: activePo.items[0]?.orderId,
                    });
                  }}
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  <span>Kirim PO via WA</span>
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    const sup = bizSuppliers.find((s) => s.id === activePo.supplierId);
                    setWaModalCtx({
                      partyType: 'SUPPLIER',
                      partyId: activePo.supplierId,
                      partyName: sup?.name || activePo.supplierName,
                      phone: sup?.whatsapp || sup?.phone || '',
                      intent: 'TANYA_STATUS_PROSES',
                      poId: activePo.id,
                      orderId: activePo.items[0]?.orderId,
                    });
                  }}
                >
                  <span>Tanya Proses / Resi</span>
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    if (activePo.items[0]?.orderId) {
                      setSelectedLabelOrderId(activePo.items[0].orderId);
                    }
                  }}
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Label A6</span>
                </Button>
                <Button size="sm" variant="ghost" onClick={() => copyInstructions(activePo)}>
                  <ClipboardCopy className="w-3.5 h-3.5" />
                  <span>Salin</span>
                </Button>
              </div>
            </div>

            <div>
              <SectionHeader title="Daftar Item PO" />
              <div className="mt-2 border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-100 dark:divide-slate-800">
                {activePo.items.map((item) => (
                  <div key={item.id} className="p-2.5 flex items-center justify-between">
                    <div>
                      <span className="font-mono font-semibold">{item.orderNumber}</span> ·{' '}
                      {item.productName} ({item.variantName})
                    </div>
                    <div className="font-mono">
                      Qty {item.quantity} · {formatIDR(item.expectedCost)}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-3.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <div className="space-y-2">
                <label className="block font-semibold">Biaya Pembelian Aktual (IDR)</label>
                <input
                  type="number"
                  value={actualCostDraft || activePo.totalActualCost}
                  onChange={(e) => setActualCostDraft(Number(e.target.value))}
                  className="w-full px-3 py-1.5 rounded-lg font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700"
                />
                <div className="flex flex-wrap gap-2 pt-1">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      const cost = actualCostDraft || activePo.totalActualCost;
                      const poId = activePo.id;
                      const poNumber = activePo.poNumber;
                      requestConfirm({
                        title: 'Konfirmasi Status PO Supplier',
                        message: `Simpan biaya aktual ${formatIDR(cost)} dan tandai PO ${poNumber} sudah dikonfirmasi supplier?`,
                        confirmLabel: 'Ya, Konfirmasi PO',
                        onConfirm: () => updatePurchaseOrderStatus(poId, 'CONFIRMED', cost),
                      });
                    }}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Konfirmasi Supplier</span>
                  </Button>
                  {!activePo.isPaid && (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        const poId = activePo.id;
                        const poNumber = activePo.poNumber;
                        requestConfirm({
                          title: 'Tandai PO Lunas',
                          message: `Tandai pembayaran Purchase Order ${poNumber} ke ${activePo.supplierName} sebagai lunas dan catat ke keuangan?`,
                          confirmLabel: 'Ya, Tandai Lunas',
                          onConfirm: () => markPurchaseOrderPaid(poId),
                        });
                      }}
                    >
                      Tandai Lunas
                    </Button>
                  )}
                </div>
              </div>

              <div className="space-y-2">
                <label className="block font-semibold">Input Resi & Kirim Pesanan</label>
                <div className="flex gap-2">
                  <select
                    value={courierDraft}
                    onChange={(e) => setCourierDraft(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700"
                  >
                    <option value="SiCepat BEST">SiCepat BEST</option>
                    <option value="JNE Reguler">JNE Reguler</option>
                    <option value="J&T Express">J&T Express</option>
                    <option value="Anteraja">Anteraja</option>
                  </select>
                  <input
                    type="text"
                    value={trackingDraft}
                    onChange={(e) => setTrackingDraft(e.target.value)}
                    placeholder="Contoh: SC882910023"
                    className="flex-1 px-3 py-1.5 rounded-lg font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700"
                  />
                </div>
                <Button
                  size="sm"
                  onClick={() => {
                    if (!trackingDraft.trim()) {
                      pushToast({ title: 'Masukkan Nomor Resi', variant: 'warning' });
                      return;
                    }
                    const poId = activePo.id;
                    const poNumber = activePo.poNumber;
                    const cost = actualCostDraft || activePo.totalActualCost;
                    const tracking = trackingDraft.trim();
                    const courier = courierDraft;
                    requestConfirm({
                      title: 'Simpan Resi & Tandai Dikirim',
                      message: `Simpan nomor resi ${tracking} (${courier}) untuk PO ${poNumber} dan ubah status pesanan terkait menjadi Dikirim?`,
                      confirmLabel: 'Ya, Simpan & Kirim',
                      onConfirm: () => {
                        updatePurchaseOrderStatus(poId, 'SHIPPED', cost, tracking, courier);
                        setTrackingDraft('');
                      },
                    });
                  }}
                >
                  <Truck className="w-3.5 h-3.5" />
                  <span>Simpan Resi &amp; Tandai Dikirim</span>
                </Button>
              </div>
            </div>

            {/* PO Exception Handling (Rejected, Price Changed, Delayed) */}
            <div className="p-3.5 rounded-lg bg-amber-500/5 border border-amber-500/30 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-semibold text-amber-700 dark:text-amber-300">
                    Penanganan Eksepsi Supplier &amp; SLA PO
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    {activePo.slaDueAt
                      ? `Target SLA Supplier: ${formatDateID(activePo.slaDueAt, true)}${isPurchaseOrderSlaOverdue(activePo) ? ' (TERLEWATI)' : ''}`
                      : 'Catat kendala PO jika supplier menolak, menaikkan harga modal, atau terlambat mengirim.'}
                  </div>
                </div>
                {(activePo.status === 'REJECTED_BY_SUPPLIER' ||
                  activePo.status === 'PRICE_CHANGED' ||
                  activePo.status === 'DELAYED') && (
                  <Button
                    size="sm"
                    variant="secondary"
                    data-testid="resolve-po-exception-btn"
                    onClick={() =>
                      requestConfirm({
                        title: 'Selesaikan Eksepsi PO',
                        message: `Tandai eksepsi pada PO ${activePo.poNumber} sudah diselesaikan dengan biaya ${formatIDR(actualCostDraft || activePo.totalActualCost)}?`,
                        confirmLabel: 'Ya, Selesaikan Eksepsi',
                        onConfirm: () =>
                          resolvePurchaseOrderException(
                            activePo.id,
                            `Eksepsi PO diselesaikan melalui koordinasi supplier (${formatIDR(actualCostDraft || activePo.totalActualCost)})`
                          ),
                      })
                    }
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                    <span>Selesaikan Eksepsi &rarr; Dikonfirmasi</span>
                  </Button>
                )}
              </div>

              {(activePo.rejectionReason || activePo.priceAdjustmentNote) && (
                <div className="p-2 rounded bg-rose-500/10 border border-rose-500/30 text-[11px] text-rose-700 dark:text-rose-300">
                  Status Eksepsi Aktif: <strong>{formatPoStatusLabel(activePo.status)}</strong> —{' '}
                  {activePo.rejectionReason || activePo.priceAdjustmentNote}
                </div>
              )}

              {activePo.status !== 'SHIPPED' && activePo.status !== 'COMPLETED' && (
                <div className="flex flex-col sm:flex-row gap-2">
                  <select
                    value={poExceptionKind}
                    onChange={(e) =>
                      setPoExceptionKind(
                        e.target.value as 'REJECTED_BY_SUPPLIER' | 'PRICE_CHANGED' | 'DELAYED'
                      )
                    }
                    className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700"
                  >
                    <option value="DELAYED">Terlambat Diproses Supplier</option>
                    <option value="PRICE_CHANGED">Perubahan Harga Modal Supplier</option>
                    <option value="REJECTED_BY_SUPPLIER">Ditolak / Stok Habis Mendadak</option>
                  </select>
                  <input
                    type="text"
                    value={poExceptionReason}
                    onChange={(e) => setPoExceptionReason(e.target.value)}
                    placeholder="Alasan kendala (mis. Harga modal naik Rp 12.000 / kirim mundur besok)..."
                    className="flex-1 px-3 py-1.5 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700"
                  />
                  <Button
                    size="sm"
                    variant="danger"
                    data-testid="report-po-exception-btn"
                    onClick={() => {
                      const reason =
                        poExceptionReason.trim() ||
                        (poExceptionKind === 'PRICE_CHANGED'
                          ? 'Harga modal supplier berubah'
                          : poExceptionKind === 'REJECTED_BY_SUPPLIER'
                            ? 'PO ditolak oleh supplier'
                            : 'Pengiriman supplier terlambat melewati SLA');
                      const updatedCost =
                        poExceptionKind === 'PRICE_CHANGED'
                          ? actualCostDraft || activePo.totalActualCost
                          : undefined;
                      requestConfirm({
                        title: 'Catat Eksepsi PO Supplier',
                        message: `Laporkan status "${formatPoStatusLabel(poExceptionKind)}" untuk PO ${activePo.poNumber}?`,
                        confirmLabel: 'Ya, Catat Eksepsi',
                        danger: true,
                        onConfirm: () => {
                          reportPurchaseOrderException(activePo.id, poExceptionKind, {
                            reason,
                            adjustedTotalCost: updatedCost,
                          });
                        },
                      });
                    }}
                  >
                    Laporkan Eksepsi
                  </Button>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <MessageCircle className="w-3.5 h-3.5" />
                <span>Instruksi: {activePo.instructions}</span>
              </span>
              <span>Dibuat {formatDateID(activePo.createdAt, true)}</span>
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
