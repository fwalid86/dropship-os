import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileText,
  GitBranch,
  MessageCircle,
  RefreshCw,
  Truck,
} from 'lucide-react';
import { useAppStore } from '../../stores/useAppStore';
import { Order, OrderRajaOngkirCheck, RajaOngkirServiceRate } from '../../types/domain';
import { formatDateID, formatIDR, ORDER_STATUS_META } from '../../utils/formatters';
import { formatPaymentMethodLabel, formatPaymentStatusLabel } from '../../utils/processFlow';
import {
  calculateOrderWeightGrams,
  computeSandboxRajaOngkirRates,
  evaluateShippingFeeMarginGap,
  findRajaOngkirCity,
  inferCourierCodeFromProvider,
} from '../../utils/rajaongkir';
import {
  WhatsAppQuickLaunchContext,
  WhatsAppQuickModal,
} from '../communication/WhatsAppQuickModal';
import { Button, Modal, OrderStatusText } from '../ui/Primitives';

export function OrderInvoicePreviewModal({
  order,
  onClose,
}: {
  order: Order | null;
  onClose: () => void;
}) {
  const customers = useAppStore((s) => s.customers);
  const businesses = useAppStore((s) => s.businesses);
  const activeBusinessId = useAppStore((s) => s.activeBusinessId);
  const [waModalCtx, setWaModalCtx] = useState<WhatsAppQuickLaunchContext | null>(null);

  const activeBiz = businesses.find((b) => b.id === activeBusinessId) || businesses[0];

  return (
    <>
      <Modal
        open={Boolean(order)}
        onClose={onClose}
        title="Pratinjau Invoice Pelanggan"
        maxWidth="max-w-lg"
      >
        {order && (
          <div className="space-y-4 text-xs">
            <div className="flex justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <div className="font-bold text-sm">{activeBiz?.name || 'Nusantara Living Co.'}</div>
                <div className="text-slate-400">{activeBiz?.city || 'Jakarta Selatan'} · Indonesia</div>
              </div>
              <div className="text-right font-mono">
                <div className="font-bold">{order.orderNumber}</div>
                <div className="text-slate-400">{formatDateID(order.orderDate)}</div>
              </div>
            </div>
            <div>
              <div className="text-slate-400">Ditagihkan Kepada:</div>
              <div className="font-semibold">{order.customerName}</div>
              <div>{order.shippingAddress}</div>
            </div>
            <div className="border-t border-b border-slate-200 dark:border-slate-800 py-2 space-y-1.5">
              {order.items.map((it) => (
                <div key={it.id} className="flex justify-between">
                  <span>
                    {it.productName} ({it.variantName}) x{it.quantity}
                  </span>
                  <span className="font-mono tabular-nums">
                    {formatIDR(it.sellingPrice * it.quantity)}
                  </span>
                </div>
              ))}
            </div>
            <div className="space-y-1 text-right font-mono tabular-nums">
              <div>Ongkir: {formatIDR(order.shippingFeeCharged)}</div>
              <div>Diskon: -{formatIDR(order.discount)}</div>
              <div className="text-sm font-bold pt-1">
                Total: {formatIDR(order.totalOrderValue)}
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  const cust = customers.find((c) => c.id === order.customerId);
                  setWaModalCtx({
                    partyType: 'CUSTOMER',
                    partyId: cust?.id || order.customerId,
                    partyName: cust?.name || order.customerName,
                    phone: cust?.whatsapp || cust?.phone || '',
                    intent: 'KIRIM_INVOICE',
                    orderId: order.id,
                  });
                }}
              >
                <MessageCircle className="w-3.5 h-3.5 text-emerald-500" />
                <span>Kirim Invoice via WhatsApp</span>
              </Button>
              <Button size="sm" onClick={() => window.print()}>
                Cetak / Simpan PDF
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
    </>
  );
}

export function OrderDetailModal() {
  const activeBusinessId = useAppStore((s) => s.activeBusinessId);
  const orders = useAppStore((s) => s.orders);
  const customers = useAppStore((s) => s.customers);
  const suppliers = useAppStore((s) => s.suppliers);
  const products = useAppStore((s) => s.products);
  const selectedOrderId = useAppStore((s) => s.selectedOrderId);
  const setSelectedOrderId = useAppStore((s) => s.setSelectedOrderId);
  const setSelectedProgressOrderId = useAppStore((s) => s.setSelectedProgressOrderId);
  const updateOrderNotes = useAppStore((s) => s.updateOrderNotes);
  const confirmCustomerPaymentClaim = useAppStore((s) => s.confirmCustomerPaymentClaim);
  const updateOrderRajaOngkirCheck = useAppStore((s) => s.updateOrderRajaOngkirCheck);

  const activeOrder = useMemo(
    () => orders.find((o) => o.id === selectedOrderId) || null,
    [orders, selectedOrderId]
  );

  const [noteDraft, setNoteDraft] = useState('');
  const [invoiceOpen, setInvoiceOpen] = useState(false);
  const [checkingOngkir, setCheckingOngkir] = useState(false);
  const [ongkirRates, setOngkirRates] = useState<RajaOngkirServiceRate[]>([]);
  const [ongkirMode, setOngkirMode] = useState<'LIVE' | 'SANDBOX'>('SANDBOX');

  useEffect(() => {
    setNoteDraft(activeOrder?.internalNotes || '');
    setOngkirRates([]);
  }, [activeOrder?.id, activeOrder?.internalNotes]);

  const bizSuppliers = useMemo(
    () => suppliers.filter((s) => s.businessId === activeBusinessId),
    [suppliers, activeBusinessId]
  );
  const bizProducts = useMemo(
    () => products.filter((p) => p.businessId === activeBusinessId),
    [products, activeBusinessId]
  );

  const primarySupplier = activeOrder
    ? bizSuppliers.find((s) => s.id === activeOrder.items[0]?.supplierId)
    : undefined;
  const customer = activeOrder
    ? customers.find((c) => c.id === activeOrder.customerId)
    : undefined;

  const originCity = useMemo(
    () => findRajaOngkirCity(primarySupplier?.city || 'Bandung'),
    [primarySupplier?.city]
  );
  const destinationCity = useMemo(
    () =>
      findRajaOngkirCity(
        customer?.city || activeOrder?.shippingAddress || 'Jakarta Selatan'
      ),
    [customer?.city, activeOrder?.shippingAddress]
  );
  const orderWeightGrams = useMemo(
    () =>
      activeOrder ? calculateOrderWeightGrams(activeOrder.items, bizProducts) : 500,
    [activeOrder, bizProducts]
  );

  const handleCheckRajaOngkir = async () => {
    if (!activeOrder) return;
    setCheckingOngkir(true);
    const courierCode = inferCourierCodeFromProvider(activeOrder.shippingProvider);
    try {
      const resp = await fetch('/api/logistics/rajaongkir/cost', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          originCityId: originCity.cityId,
          destinationCityId: destinationCity.cityId,
          weightGrams: orderWeightGrams,
          courierCode,
        }),
      });
      if (resp.ok) {
        const json = (await resp.json()) as {
          mode?: 'LIVE' | 'SANDBOX';
          results?: RajaOngkirServiceRate[];
        };
        if (json.results && json.results.length > 0) {
          setOngkirRates(json.results);
          setOngkirMode(json.mode || 'SANDBOX');
          return;
        }
      }
    } catch {
      // fallback
    } finally {
      setCheckingOngkir(false);
    }
    setOngkirRates(
      computeSandboxRajaOngkirRates({
        originCityId: originCity.cityId,
        destinationCityId: destinationCity.cityId,
        weightGrams: orderWeightGrams,
        courierCode,
      })
    );
    setOngkirMode('SANDBOX');
  };

  const applyRajaOngkirRate = (rate: RajaOngkirServiceRate, applyToShipping: boolean) => {
    if (!activeOrder) return;
    const check: OrderRajaOngkirCheck = {
      originCityId: originCity.cityId,
      originCityName: originCity.cityName,
      destinationCityId: destinationCity.cityId,
      destinationCityName: destinationCity.cityName,
      weightGrams: orderWeightGrams,
      courierCode: rate.courierCode,
      serviceName: rate.service,
      estimatedCost: rate.cost,
      etd: rate.etd,
      mode: ongkirMode,
      checkedAt: new Date().toISOString(),
    };
    updateOrderRajaOngkirCheck(activeOrder.id, check, applyToShipping);
  };

  const totalCogs = activeOrder
    ? activeOrder.items.reduce((sum, i) => sum + i.purchaseCost * i.quantity, 0)
    : 0;
  const estNetProfit = activeOrder
    ? activeOrder.subtotal -
      activeOrder.discount -
      totalCogs -
      activeOrder.marketplaceFee -
      activeOrder.adCostAttributed
    : 0;

  const isClaimPendingAdmin =
    activeOrder?.paymentClaimStatus === 'CLAIMED_PENDING_ADMIN' &&
    activeOrder.paymentStatus !== 'PAID';

  const feeGap = activeOrder?.rajaongkirCheck
    ? evaluateShippingFeeMarginGap(
        activeOrder.shippingFeeCharged,
        activeOrder.rajaongkirCheck.estimatedCost
      )
    : null;

  return (
    <>
      <Modal
        open={Boolean(activeOrder)}
        onClose={() => setSelectedOrderId(null)}
        title={activeOrder ? `Detail Pesanan ${activeOrder.orderNumber}` : ''}
        subtitle={
          activeOrder
            ? `${activeOrder.channelType} · ${formatDateID(activeOrder.orderDate, true)}`
            : undefined
        }
        maxWidth="max-w-3xl"
      >
        {activeOrder && (
          <div className="space-y-4 text-xs" data-testid="order-detail-modal">
            {/* Top Status & Cross-link to Progress Wizard Modal */}
            <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <OrderStatusText status={activeOrder.fulfillmentStatus} />
                  <span className="text-slate-400">·</span>
                  <span className="font-mono text-slate-600 dark:text-slate-300">
                    {formatPaymentMethodLabel(activeOrder.paymentMethod)} ·{' '}
                    {formatPaymentStatusLabel(activeOrder.paymentStatus)}
                  </span>
                </div>
                <div className="text-[11px] text-slate-500">
                  Supplier: {primarySupplier?.name || '-'} ({primarySupplier?.city || '-'})
                </div>
              </div>

              <Button
                size="sm"
                data-testid="open-progress-from-detail"
                onClick={() => {
                  const id = activeOrder.id;
                  setSelectedOrderId(null);
                  setSelectedProgressOrderId(id);
                }}
              >
                <GitBranch className="w-3.5 h-3.5" />
                <span>Buka Progress &amp; Wizard</span>
              </Button>
            </div>

            {/* Admin Manual Confirmation Alert for AI-Detected Payment Claim */}
            {isClaimPendingAdmin && (
              <div className="p-3.5 rounded-lg bg-amber-500/10 border border-amber-500/30 space-y-2">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold text-amber-800 dark:text-amber-300">
                      Pelanggan Mengklaim Sudah Bayar — Butuh Konfirmasi Manual Admin
                    </div>
                    <div className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                      {activeOrder.paymentClaimNote || 'Klaim konfirmasi transfer dideteksi oleh Agen AI Chat.'}
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    size="sm"
                    onClick={() =>
                      confirmCustomerPaymentClaim(
                        activeOrder.id,
                        true,
                        'Mutasi pembayaran pelanggan disahkan manual oleh Admin dari Detail Pesanan.'
                      )
                    }
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Sahkan Pembayaran Lunas (Admin)</span>
                  </Button>
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={() =>
                      confirmCustomerPaymentClaim(
                        activeOrder.id,
                        false,
                        'Mutasi tidak ditemukan oleh Admin.'
                      )
                    }
                  >
                    <span>Tolak Klaim</span>
                  </Button>
                </div>
              </div>
            )}

            {/* Supplier Stock Check Status Banner if active */}
            {activeOrder.stockCheckStatus && activeOrder.stockCheckStatus !== 'IDLE' && (
              <div
                className={`p-3 rounded-lg border flex flex-wrap items-center justify-between gap-2 ${
                  activeOrder.stockCheckStatus === 'STOCK_READY'
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                    : activeOrder.stockCheckStatus === 'WAITING_SUPPLIER'
                      ? 'bg-blue-500/10 border-blue-500/30 text-blue-700 dark:text-blue-300'
                      : 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300'
                }`}
              >
                <div>
                  <div className="font-semibold">
                    Status Cek Stok WhatsApp Supplier:{' '}
                    {activeOrder.stockCheckStatus === 'WAITING_SUPPLIER'
                      ? 'Menunggu Balasan Supplier'
                      : activeOrder.stockCheckStatus === 'STOCK_READY'
                        ? 'Stok Ready Terkonfirmasi'
                        : activeOrder.stockCheckStatus === 'STOCK_EMPTY'
                          ? 'Stok Kosong (PO Ditahan)'
                          : 'Stok Kurang / Parsial'}
                  </div>
                  {activeOrder.stockCheckSummary && (
                    <div className="text-[11px] opacity-90 mt-0.5">
                      {activeOrder.stockCheckSummary}
                    </div>
                  )}
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    const id = activeOrder.id;
                    setSelectedOrderId(null);
                    setSelectedProgressOrderId(id);
                  }}
                >
                  <span>Kelola di Wizard</span>
                </Button>
              </div>
            )}

            {/* Customer & Financial Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2">
                <div className="font-semibold text-slate-800 dark:text-slate-200">
                  Informasi Pelanggan &amp; Pengiriman
                </div>
                <div className="font-medium text-slate-900 dark:text-white">
                  {activeOrder.customerName}
                </div>
                <div className="text-slate-500 dark:text-slate-400">
                  {activeOrder.shippingAddress}
                </div>
                <div className="pt-1 font-mono text-slate-500">
                  Kurir: {activeOrder.shippingProvider} · Resi:{' '}
                  {activeOrder.trackingNumber || 'Belum ada'}
                </div>

                {/* RajaOngkir Snapshot & Live Check */}
                <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1">
                      <Truck className="w-3.5 h-3.5 text-blue-500" />
                      <span>RajaOngkir ({originCity.cityName} &rarr; {destinationCity.cityName})</span>
                    </span>
                    <button
                      type="button"
                      disabled={checkingOngkir}
                      onClick={handleCheckRajaOngkir}
                      className="text-blue-600 dark:text-blue-400 hover:underline font-medium inline-flex items-center gap-1 cursor-pointer"
                    >
                      <RefreshCw className={`w-3 h-3 ${checkingOngkir ? 'animate-spin' : ''}`} />
                      <span>{checkingOngkir ? 'Mengecek...' : 'Cek Ongkir'}</span>
                    </button>
                  </div>
                  <div className="text-[11px] font-mono text-slate-500">
                    Berat {orderWeightGrams}g · Ongkir Order: {formatIDR(activeOrder.shippingFeeCharged)}
                  </div>
                  {activeOrder.rajaongkirCheck && (
                    <div className="text-[11px] font-mono text-slate-600 dark:text-slate-300">
                      Tarif {activeOrder.rajaongkirCheck.courierCode.toUpperCase()}{' '}
                      {activeOrder.rajaongkirCheck.serviceName}:{' '}
                      {formatIDR(activeOrder.rajaongkirCheck.estimatedCost)} ({activeOrder.rajaongkirCheck.etd})
                      {feeGap ? ` · ${feeGap.statusLabel}` : ''}
                    </div>
                  )}
                  {ongkirRates.length > 0 && (
                    <div className="space-y-1 pt-1">
                      {ongkirRates.slice(0, 3).map((r) => (
                        <div
                          key={`${r.courierCode}-${r.service}`}
                          className="flex items-center justify-between gap-2 p-1.5 rounded bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
                        >
                          <span className="font-mono text-[11px]">
                            {r.courierName} {r.service}: {formatIDR(r.cost)} ({r.etd})
                          </span>
                          <button
                            type="button"
                            onClick={() => applyRajaOngkirRate(r, true)}
                            className="text-[11px] text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                          >
                            Terapkan
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-1.5">
                <div className="font-semibold text-slate-800 dark:text-slate-200">
                  Ringkasan Finansial Pesanan
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Subtotal Produk</span>
                  <span className="font-mono tabular-nums">{formatIDR(activeOrder.subtotal)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Diskon</span>
                  <span className="font-mono tabular-nums">-{formatIDR(activeOrder.discount)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Ongkos Kirim</span>
                  <span className="font-mono tabular-nums">
                    {formatIDR(activeOrder.shippingFeeCharged)}
                  </span>
                </div>
                <div className="flex justify-between font-semibold pt-1 border-t border-slate-200 dark:border-slate-800">
                  <span>Total Nilai Order</span>
                  <span className="font-mono tabular-nums">
                    {formatIDR(activeOrder.totalOrderValue)}
                  </span>
                </div>
                <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-1 text-[11px]">
                  <div className="flex justify-between text-slate-500">
                    <span>Modal Supplier (HPP)</span>
                    <span className="font-mono tabular-nums">{formatIDR(totalCogs)}</span>
                  </div>
                  <div className="flex justify-between text-slate-500">
                    <span>Komisi Kanal + Biaya Iklan</span>
                    <span className="font-mono tabular-nums">
                      {formatIDR(activeOrder.marketplaceFee + activeOrder.adCostAttributed)}
                    </span>
                  </div>
                  <div className="flex justify-between font-semibold">
                    <span>Estimasi Laba Bersih</span>
                    <span
                      className={`font-mono tabular-nums ${
                        estNetProfit >= 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {formatIDR(estNetProfit)}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Items */}
            <div>
              <h4 className="font-semibold mb-2">Daftar Item</h4>
              <div className="border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-100 dark:divide-slate-800">
                {activeOrder.items.map((item) => {
                  const itemSup = bizSuppliers.find((s) => s.id === item.supplierId);
                  return (
                    <div key={item.id} className="p-3 flex items-center justify-between gap-3">
                      <div>
                        <div className="font-medium text-slate-900 dark:text-white">
                          {item.productName}
                        </div>
                        <div className="text-slate-400 font-mono text-[11px]">
                          {item.sku} · {item.variantName} · {item.quantity} unit · Supplier:{' '}
                          {itemSup?.name || item.supplierId}
                        </div>
                      </div>
                      <div className="text-right font-mono tabular-nums">
                        <div className="font-semibold">
                          {formatIDR(item.sellingPrice * item.quantity)}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          Modal: {formatIDR(item.purchaseCost * item.quantity)}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Internal Notes & Invoice */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="block font-semibold">Catatan Internal Tim</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={noteDraft}
                    onChange={(e) => setNoteDraft(e.target.value)}
                    placeholder="Tambahkan catatan operasional..."
                    className="flex-1 px-3 py-1.5 text-xs rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                  />
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => updateOrderNotes(activeOrder.id, noteDraft)}
                  >
                    Simpan
                  </Button>
                </div>
              </div>
              <div className="flex items-end justify-end">
                <Button variant="secondary" size="sm" onClick={() => setInvoiceOpen(true)}>
                  <FileText className="w-3.5 h-3.5" />
                  <span>Lihat Invoice</span>
                </Button>
              </div>
            </div>

            {/* History Timeline */}
            <div>
              <h4 className="font-semibold mb-2">Riwayat Perubahan Status</h4>
              <div className="space-y-2 max-h-40 overflow-y-auto">
                {activeOrder.statusHistory.map((h) => (
                  <div
                    key={h.id}
                    className="flex items-center justify-between py-1.5 border-b border-slate-100 dark:border-slate-800/70"
                  >
                    <div>
                      <span className="font-semibold">
                        {ORDER_STATUS_META[h.toStatus]?.label || h.toStatus}
                      </span>{' '}
                      · <span className="text-slate-500">{h.note}</span>
                      <div className="text-[11px] text-slate-400">Oleh {h.changedBy}</div>
                    </div>
                    <span className="font-mono text-[11px] text-slate-400">
                      {formatDateID(h.timestamp, true)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </Modal>

      <OrderInvoicePreviewModal
        order={invoiceOpen ? activeOrder : null}
        onClose={() => setInvoiceOpen(false)}
      />
    </>
  );
}
