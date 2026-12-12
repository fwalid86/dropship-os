import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCopy,
  FileCheck,
  MessageCircle,
  Truck,
} from 'lucide-react';
import { useAppStore } from '../stores/useAppStore';
import { PurchaseOrder } from '../types/domain';
import {
  filterOrdersByHub,
  filterPurchaseOrdersByHub,
  filterShipmentsByHub,
  isAllHubsFilter,
} from '../utils/hubFilter';
import { formatDateID, formatIDR } from '../utils/formatters';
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
  const generatePurchaseOrder = useAppStore((s) => s.generatePurchaseOrder);
  const updatePurchaseOrderStatus = useAppStore((s) => s.updatePurchaseOrderStatus);
  const markPurchaseOrderPaid = useAppStore((s) => s.markPurchaseOrderPaid);
  const pushToast = useAppStore((s) => s.pushToast);

  const [tab, setTab] = useState<'queue' | 'pos' | 'shipments'>('queue');
  const [trackingDraft, setTrackingDraft] = useState('');
  const [courierDraft, setCourierDraft] = useState('SiCepat BEST');
  const [actualCostDraft, setActualCostDraft] = useState<number>(0);

  const bizSuppliers = useMemo(
    () => suppliers.filter((s) => s.businessId === activeBusinessId),
    [suppliers, activeBusinessId]
  );

  const bizOrders = useMemo(
    () => orders.filter((o) => o.businessId === activeBusinessId),
    [orders, activeBusinessId]
  );

  // Orders waiting for PO generation
  const unfulfilledGroupedBySupplier = useMemo(() => {
    const queueStatuses = new Set(['NEW', 'VERIFICATION', 'VERIFIED', 'WAITING FOR SUPPLIER']);
    const pendingOrders = filterOrdersByHub(
      bizOrders.filter((o) => queueStatuses.has(o.fulfillmentStatus)),
      selectedHubSupplierId
    );
    const groups = new Map<string, typeof pendingOrders>();
    for (const o of pendingOrders) {
      const supId = isAllHubsFilter(selectedHubSupplierId)
        ? o.items[0]?.supplierId || 'unknown'
        : selectedHubSupplierId;
      const arr = groups.get(supId) || [];
      arr.push(o);
      groups.set(supId, arr);
    }
    return Array.from(groups.entries()).map(([supplierId, list]) => ({
      supplier: bizSuppliers.find((s) => s.id === supplierId),
      supplierId,
      orders: list,
    }));
  }, [bizOrders, bizSuppliers, selectedHubSupplierId]);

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
          (po.status === 'SENT_TO_SUPPLIER' || po.status === 'PROCESSING') &&
          Date.now() - new Date(po.createdAt).getTime() > 24 * 3600_000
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
      description: 'Kirim manual via WhatsApp/Email (API WhatsApp Business belum terhubung).',
      variant: 'info',
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">
            Fulfillment & Purchase Order Supplier
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Kelompokkan pesanan berdasarkan supplier, terbitkan PO, catat biaya aktual, dan tautkan resi pengiriman.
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
                ['queue', `Antrean Supplier (${unfulfilledGroupedBySupplier.reduce((s, g) => s + g.orders.length, 0)})`],
                ['pos', `Purchase Order (${bizPos.length})`],
                ['shipments', `Pengiriman & Resi (${bizShipments.length})`],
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

      {/* Tab 1: Queue Grouped by Supplier */}
      {tab === 'queue' && (
        <div className="space-y-4">
          {unfulfilledGroupedBySupplier.length === 0 ? (
            <Surface className="p-8 text-center text-xs text-slate-400">
              Semua pesanan aktif sudah diterbitkan Purchase Order-nya.
            </Surface>
          ) : (
            unfulfilledGroupedBySupplier.map((group) => {
              const totalModal = group.orders.reduce(
                (s, o) => s + o.items.reduce((is, it) => is + it.purchaseCost * it.quantity, 0),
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
                        {group.orders.length} pesanan menunggu · Estimasi modal{' '}
                        <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                          {formatIDR(totalModal)}
                        </span>
                      </p>
                    </div>
                    <Button
                      size="sm"
                      onClick={() => {
                        const po = generatePurchaseOrder(
                          group.supplierId,
                          group.orders.map((o) => o.id)
                        );
                        if (po) {
                          setTab('pos');
                          setSelectedPoId(po.id);
                        }
                      }}
                    >
                      <FileCheck className="w-3.5 h-3.5" />
                      <span>Terbitkan Purchase Order ({group.orders.length})</span>
                    </Button>
                  </div>

                  <div className="border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                    {group.orders.map((o) => (
                      <div key={o.id} className="p-2.5 flex items-center justify-between gap-3">
                        <div>
                          <span className="font-mono font-semibold">{o.orderNumber}</span> ·{' '}
                          <span>{o.customerName}</span>
                          <div className="text-[11px] text-slate-400">
                            {o.items.map((i) => `${i.productName} (${i.quantity}x)`).join(', ')}
                          </div>
                        </div>
                        <div className="font-mono text-right">
                          <div>{o.fulfillmentStatus}</div>
                          <div className="text-[11px] text-slate-400">{o.shippingProvider}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </Surface>
              );
            })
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
                {bizPos.map((po) => (
                  <tr key={po.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 px-4 font-mono font-semibold">{po.poNumber}</td>
                    <td className="py-2.5 px-3">{po.supplierName}</td>
                    <td className="py-2.5 px-3">{po.items.length} baris order</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      {formatIDR(po.totalActualCost || po.totalExpectedCost)}
                    </td>
                    <td className="py-2.5 px-3">
                      <span className={po.isPaid ? 'text-emerald-500 font-medium' : 'text-amber-500'}>
                        {po.isPaid ? 'Lunas' : `Jatuh Tempo ${po.paymentDueDate}`}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 font-medium">{po.status}</td>
                    <td className="py-2.5 px-4 text-right">
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          setSelectedPoId(po.id);
                          setActualCostDraft(po.totalActualCost || po.totalExpectedCost);
                        }}
                      >
                        Buka Detail PO
                      </Button>
                    </td>
                  </tr>
                ))}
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
                  <th className="py-2.5 px-4">Tanggal Kirim</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {bizShipments.map((sh) => (
                  <tr key={sh.id}>
                    <td className="py-2.5 px-4 font-mono">{sh.shipmentNumber}</td>
                    <td className="py-2.5 px-3 font-mono font-semibold">{sh.orderNumber}</td>
                    <td className="py-2.5 px-3">{sh.courier}</td>
                    <td className="py-2.5 px-3 font-mono text-blue-600 dark:text-blue-400">
                      {sh.trackingNumber}
                    </td>
                    <td className="py-2.5 px-3">{sh.status}</td>
                    <td className="py-2.5 px-4 font-mono text-slate-400">
                      {formatDateID(sh.shippedAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Surface>
      )}

      {/* PO Detail Modal */}
      <Modal
        open={Boolean(activePo)}
        onClose={() => setSelectedPoId(null)}
        title={activePo ? `Detail Purchase Order ${activePo.poNumber}` : ''}
        subtitle={
          activePo ? `Supplier: ${activePo.supplierName} · Status: ${activePo.status}` : undefined
        }
        maxWidth="max-w-3xl"
      >
        {activePo && (
          <div className="space-y-4 text-xs">
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div>
                <div className="font-semibold">Konektor Komunikasi Supplier (Provider-Ready)</div>
                <div className="text-slate-500">
                  WhatsApp Gateway belum ditautkan secara live. Salin draf instruksi resmi untuk dikirim ke supplier.
                </div>
              </div>
              <Button size="sm" variant="secondary" onClick={() => copyInstructions(activePo)}>
                <ClipboardCopy className="w-3.5 h-3.5" />
                <span>Salin Instruksi & Pengingat</span>
              </Button>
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
                    onClick={() =>
                      updatePurchaseOrderStatus(
                        activePo.id,
                        'CONFIRMED',
                        actualCostDraft || activePo.totalActualCost
                      )
                    }
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Konfirmasi Supplier</span>
                  </Button>
                  {!activePo.isPaid && (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => markPurchaseOrderPaid(activePo.id)}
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
                    updatePurchaseOrderStatus(
                      activePo.id,
                      'SHIPPED',
                      actualCostDraft || activePo.totalActualCost,
                      trackingDraft.trim(),
                      courierDraft
                    );
                    setTrackingDraft('');
                  }}
                >
                  <Truck className="w-3.5 h-3.5" />
                  <span>Simpan Resi & Ubah Order ke SHIPPED</span>
                </Button>
              </div>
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
    </div>
  );
}
