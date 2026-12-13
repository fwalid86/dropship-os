import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileText,
  GitBranch,
  Lock,
  MessageCircle,
  Printer,
  Radar,
  RefreshCw,
  RotateCcw,
  Send,
  Truck,
} from 'lucide-react';
import { useAppStore } from '../../stores/useAppStore';
import { requestConfirm } from '../../stores/useConfirmStore';
import {
  Order,
  OrderRajaOngkirCheck,
  RajaOngkirServiceRate,
  ReturnReasonCategory,
  WaybillTrackingResult,
} from '../../types/domain';
import { formatDateID, formatIDR, ORDER_STATUS_META } from '../../utils/formatters';
import { formatPaymentMethodLabel, formatPaymentStatusLabel } from '../../utils/processFlow';
import {
  formatReturnReasonCategoryLabel,
  formatSettlementStatusLabel,
  getStockExpiryRemainingMinutes,
  isSupplierStockConfirmationExpired,
} from '../../utils/settlementLifecycle';
import {
  calculateOrderWeightGrams,
  computeSandboxRajaOngkirRates,
  evaluateShippingFeeMarginGap,
  findRajaOngkirCity,
  inferCourierCodeFromProvider,
} from '../../utils/rajaongkir';
import { getRolePermissions } from '../../utils/rbac';
import { pushMarketplaceAwb } from '../../utils/marketplaceApiClient';
import {
  inferMarketplaceProviderFromOrder,
  MARKETPLACE_PROVIDER_META,
} from '../../utils/marketplaceSync';
import {
  WhatsAppQuickLaunchContext,
  WhatsAppQuickModal,
} from '../communication/WhatsAppQuickModal';
import { apiFetch } from '../../utils/apiAuthFetch';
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
  const setSelectedLabelOrderId = useAppStore((s) => s.setSelectedLabelOrderId);
  const updateOrderNotes = useAppStore((s) => s.updateOrderNotes);
  const confirmCustomerPaymentClaim = useAppStore((s) => s.confirmCustomerPaymentClaim);
  const updateOrderRajaOngkirCheck = useAppStore((s) => s.updateOrderRajaOngkirCheck);
  const syncWaybillTracking = useAppStore((s) => s.syncWaybillTracking);
  const recordOrderRtsReturn = useAppStore((s) => s.recordOrderRtsReturn);
  const settleOrderPayment = useAppStore((s) => s.settleOrderPayment);
  const markOrderMarketplaceAwbSynced = useAppStore((s) => s.markOrderMarketplaceAwbSynced);
  const activeRole = useAppStore((s) => s.activeRole);
  const pushToast = useAppStore((s) => s.pushToast);

  const perms = getRolePermissions(activeRole);

  const activeOrder = useMemo(
    () => orders.find((o) => o.id === selectedOrderId) || null,
    [orders, selectedOrderId]
  );

  const [noteDraft, setNoteDraft] = useState('');
  const [invoiceOpen, setInvoiceOpen] = useState(false);
  const [checkingOngkir, setCheckingOngkir] = useState(false);
  const [ongkirRates, setOngkirRates] = useState<RajaOngkirServiceRate[]>([]);
  const [ongkirMode, setOngkirMode] = useState<'LIVE' | 'SANDBOX'>('SANDBOX');
  const [trackingWaybill, setTrackingWaybill] = useState(false);
  const [waybillResult, setWaybillResult] = useState<WaybillTrackingResult | null>(null);
  const [rtsOpen, setRtsOpen] = useState(false);
  const [rtsOutcome, setRtsOutcome] = useState<'FAILED DELIVERY' | 'RETURNED' | 'REFUNDED'>('RETURNED');
  const [rtsReasonCategory, setRtsReasonCategory] = useState<ReturnReasonCategory>('BUYER_CANCEL_RTS');
  const [rtsReturnShippingFee, setRtsReturnShippingFee] = useState(18000);
  const [rtsDamagedCogsLoss, setRtsDamagedCogsLoss] = useState(0);
  const [rtsRefundAmount, setRtsRefundAmount] = useState(0);
  const [rtsClaimAmount, setRtsClaimAmount] = useState(0);
  const [rtsEvidenceNote, setRtsEvidenceNote] = useState('');
  const [rtsNote, setRtsNote] = useState('');
  const [awbPickupMethod, setAwbPickupMethod] = useState<'PICKUP' | 'DROPOFF'>('PICKUP');
  const [pushingAwb, setPushingAwb] = useState(false);

  useEffect(() => {
    setNoteDraft(activeOrder?.internalNotes || '');
    setOngkirRates([]);
    setWaybillResult(null);
    setRtsOpen(false);
    setRtsReasonCategory('BUYER_CANCEL_RTS');
    setRtsReturnShippingFee(activeOrder?.shippingFeeCharged || 15000);
    setRtsDamagedCogsLoss(0);
    setRtsRefundAmount(
      activeOrder && activeOrder.paymentMethod !== 'COD' ? activeOrder.totalOrderValue : 0
    );
    setRtsClaimAmount(0);
    setRtsEvidenceNote('');
    setRtsNote('');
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
      const resp = await apiFetch('/api/logistics/rajaongkir/cost', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          originCityId: originCity.cityId,
          destinationCityId: destinationCity.cityId,
          weightGrams: orderWeightGrams,
          courier: courierCode,
        }),
      });
      if (resp.ok) {
        const json = (await resp.json()) as {
          mode?: 'LIVE' | 'SANDBOX';
          rates?: RajaOngkirServiceRate[];
        };
        if (json.rates && json.rates.length > 0) {
          setOngkirRates(json.rates);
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

  const handleTrackWaybill = async () => {
    if (!activeOrder || !activeOrder.trackingNumber) return;
    setTrackingWaybill(true);
    const courierCode = inferCourierCodeFromProvider(activeOrder.shippingProvider);
    try {
      const resp = await apiFetch('/api/logistics/rajaongkir/waybill', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          waybill: activeOrder.trackingNumber,
          courier: courierCode,
          isCod: activeOrder.paymentMethod === 'COD',
        }),
      });
      if (resp.ok) {
        const res = (await resp.json()) as WaybillTrackingResult;
        setWaybillResult(res);
        syncWaybillTracking(activeOrder.id, res);
      } else {
        pushToast({ title: 'Gagal melacak resi ekspedisi', variant: 'error' });
      }
    } catch {
      pushToast({ title: 'Koneksi pelacakan resi gagal', variant: 'error' });
    } finally {
      setTrackingWaybill(false);
    }
  };

  const inferredMpProvider = activeOrder
    ? inferMarketplaceProviderFromOrder(activeOrder)
    : null;

  const handlePushAwbToMarketplace = async () => {
    if (!activeOrder || !activeOrder.trackingNumber || !inferredMpProvider) return;
    setPushingAwb(true);
    try {
      const res = await pushMarketplaceAwb({
        provider: inferredMpProvider,
        externalOrderId: activeOrder.externalOrderId || activeOrder.orderNumber,
        trackingNumber: activeOrder.trackingNumber,
        courier: activeOrder.shippingProvider,
        pickupMethod: awbPickupMethod,
      });
      markOrderMarketplaceAwbSynced(activeOrder.id, {
        provider: inferredMpProvider,
        mode: res.mode,
        ok: res.ok,
        trackingNumber: activeOrder.trackingNumber,
        detail: res.detail,
        pushedAt: res.pushedAt,
      });
      pushToast({
        title: `Resi Didorong ke ${MARKETPLACE_PROVIDER_META[inferredMpProvider].shortLabel}`,
        description: res.detail,
        variant: 'success',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal mendorong resi ke marketplace.';
      markOrderMarketplaceAwbSynced(activeOrder.id, {
        provider: inferredMpProvider,
        mode: 'SANDBOX',
        ok: false,
        trackingNumber: activeOrder.trackingNumber,
        detail: msg,
      });
      pushToast({
        title: 'Gagal Dorong Resi Marketplace',
        description: msg,
        variant: 'error',
      });
    } finally {
      setPushingAwb(false);
    }
  };

  const applyRajaOngkirRate = (rate: RajaOngkirServiceRate, applyToShipping: boolean) => {
    if (!activeOrder) return;
    const targetOrderId = activeOrder.id;
    const targetOrderNumber = activeOrder.orderNumber;
    requestConfirm({
      title: 'Terapkan Tarif Ongkir ke Pesanan',
      message: `Terapkan tarif ${rate.courierName} ${rate.service} sebesar ${formatIDR(rate.cost)} pada pesanan ${targetOrderNumber}?`,
      confirmLabel: 'Ya, Terapkan Tarif',
      onConfirm: () => {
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
        updateOrderRajaOngkirCheck(targetOrderId, check, applyToShipping);
      },
    });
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
                  {activeOrder.settlementStatus && (
                    <>
                      <span className="text-slate-400">·</span>
                      <span
                        data-testid="detail-settlement-status"
                        className={`font-semibold ${
                          activeOrder.settlementStatus === 'SETTLED'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-amber-600 dark:text-amber-400'
                        }`}
                      >
                        {formatSettlementStatusLabel(activeOrder.settlementStatus)}
                      </span>
                    </>
                  )}
                </div>
                <div className="text-[11px] text-slate-500">
                  Supplier: {primarySupplier?.name || '-'} ({primarySupplier?.city || '-'})
                  {activeOrder.returnReasonCategory && (
                    <span className="ml-2 text-rose-600 dark:text-rose-400 font-medium">
                      · Alasan Retur: {formatReturnReasonCategoryLabel(activeOrder.returnReasonCategory)}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {(activeOrder.settlementStatus === 'SETTLEMENT_PENDING' ||
                  activeOrder.settlementStatus === 'IN_TRANSIT') && (
                  <Button
                    size="sm"
                    variant="secondary"
                    data-testid="detail-settle-payout-btn"
                    onClick={() =>
                      requestConfirm({
                        title: 'Cairkan Settlement Dana Pesanan',
                        message: `Konfirmasi pencairan dana ${formatIDR(activeOrder.totalOrderValue)} untuk pesanan ${activeOrder.orderNumber} (${formatPaymentMethodLabel(activeOrder.paymentMethod)})?`,
                        confirmLabel: 'Ya, Cairkan Dana',
                        onConfirm: () =>
                          settleOrderPayment(
                            activeOrder.id,
                            `STL-${activeOrder.orderNumber.slice(-5)}`,
                            activeOrder.totalOrderValue,
                            'Pencairan settlement dikonfirmasi dari Detail Pesanan'
                          ),
                      })
                    }
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                    <span>Cairkan Settlement</span>
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="secondary"
                  data-testid="open-label-from-detail"
                  onClick={() => setSelectedLabelOrderId(activeOrder.id)}
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Cetak Label A6</span>
                </Button>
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
                {!perms.canConfirmPaymentClaim ? (
                  <div className="text-[11px] text-amber-700 dark:text-amber-300 flex items-center gap-1.5 font-medium">
                    <Lock className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      Akses dikunci untuk peran {activeRole}. Hanya Finance Officer atau Owner yang boleh mengesahkan pembayaran.
                    </span>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      onClick={() =>
                        requestConfirm({
                          title: 'Sahkan Pembayaran Lunas',
                          message: `Sahkan mutasi pembayaran pesanan ${activeOrder.orderNumber} (${formatIDR(activeOrder.totalOrderValue)}) sebagai LUNAS?`,
                          confirmLabel: 'Ya, Sahkan Lunas',
                          onConfirm: () =>
                            confirmCustomerPaymentClaim(
                              activeOrder.id,
                              true,
                              'Mutasi pembayaran pelanggan disahkan manual oleh Admin dari Detail Pesanan.'
                            ),
                        })
                      }
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Sahkan Pembayaran Lunas (Admin)</span>
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={() =>
                        requestConfirm({
                          title: 'Tolak Klaim Pembayaran',
                          message: `Tolak klaim pembayaran pelanggan untuk pesanan ${activeOrder.orderNumber}?`,
                          confirmLabel: 'Ya, Tolak Klaim',
                          danger: true,
                          onConfirm: () =>
                            confirmCustomerPaymentClaim(
                              activeOrder.id,
                              false,
                              'Mutasi tidak ditemukan oleh Admin.'
                            ),
                        })
                      }
                    >
                      <span>Tolak Klaim</span>
                    </Button>
                  </div>
                )}
              </div>
            )}

            {/* Supplier Stock Check Status Banner if active */}
            {activeOrder.stockCheckStatus && activeOrder.stockCheckStatus !== 'IDLE' && (() => {
              const stockExpired = isSupplierStockConfirmationExpired(activeOrder);
              const stockMins = getStockExpiryRemainingMinutes(activeOrder);
              return (
                <div
                  className={`p-3 rounded-lg border flex flex-wrap items-center justify-between gap-2 ${
                    stockExpired
                      ? 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300'
                      : activeOrder.stockCheckStatus === 'STOCK_READY'
                        ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                        : activeOrder.stockCheckStatus === 'WAITING_SUPPLIER'
                          ? 'bg-blue-500/10 border-blue-500/30 text-blue-700 dark:text-blue-300'
                          : 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300'
                  }`}
                >
                  <div>
                    <div className="font-semibold">
                      Status Cek Stok WhatsApp Supplier:{' '}
                      {stockExpired
                        ? 'Konfirmasi Stok Kedaluwarsa (> 4 Jam — Cek Ulang)'
                        : activeOrder.stockCheckStatus === 'WAITING_SUPPLIER'
                          ? 'Menunggu Balasan Supplier'
                          : activeOrder.stockCheckStatus === 'STOCK_READY'
                            ? `Stok Ready Terkonfirmasi${stockMins !== null ? ` (Sisa ${Math.floor(stockMins / 60)}j ${stockMins % 60}m)` : ''}`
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
              );
            })()}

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
                <div className="pt-1 font-mono text-slate-500 flex flex-wrap items-center justify-between gap-2">
                  <span>
                    Kurir: {activeOrder.shippingProvider} · Resi:{' '}
                    {activeOrder.trackingNumber || 'Belum ada'}
                  </span>
                  {activeOrder.trackingNumber && (
                    <button
                      type="button"
                      disabled={trackingWaybill}
                      onClick={() =>
                        requestConfirm({
                          title: 'Lacak & Sinkronkan Status Resi',
                          message: `Lacak resi ${activeOrder.trackingNumber} dan perbarui status pengiriman pesanan ${activeOrder.orderNumber} jika ada pembaruan kurir?`,
                          confirmLabel: 'Ya, Lacak Resi',
                          onConfirm: () => void handleTrackWaybill(),
                        })
                      }
                      data-testid="detail-track-waybill-btn"
                      className="text-blue-600 dark:text-blue-400 hover:underline font-sans font-medium inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Radar className={`w-3 h-3 ${trackingWaybill ? 'animate-spin' : ''}`} />
                      <span>{trackingWaybill ? 'Melacak...' : 'Lacak Resi Otomatis'}</span>
                    </button>
                  )}
                </div>

                {waybillResult && (
                  <div
                    data-testid="detail-waybill-result"
                    className={`p-2.5 rounded-lg border text-[11px] space-y-1.5 ${
                      waybillResult.codRiskAlert
                        ? 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300'
                        : waybillResult.status === 'DELIVERED'
                          ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                          : 'bg-blue-500/10 border-blue-500/30 text-blue-700 dark:text-blue-300'
                    }`}
                  >
                    <div className="font-semibold flex items-center justify-between gap-2">
                      <span>
                        [{waybillResult.mode}] Status Kurir: {waybillResult.status}
                      </span>
                      {waybillResult.codRiskAlert && (
                        <span className="font-bold">Peringatan Dini RTS / COD!</span>
                      )}
                    </div>
                    <div>{waybillResult.summary}</div>
                    {waybillResult.checkpoints.slice(0, 3).map((cp, idx) => (
                      <div key={`${cp.date}-${idx}`} className="font-mono text-[10px] opacity-90">
                        {cp.date} · {cp.city} — {cp.description}
                      </div>
                    ))}
                  </div>
                )}

                {/* Marketplace AWB Push & Arrange Shipment */}
                {inferredMpProvider && activeOrder.trackingNumber && (
                  <div
                    data-testid="detail-marketplace-awb-panel"
                    className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-700 dark:text-slate-200">
                        Sinkronisasi Resi {MARKETPLACE_PROVIDER_META[inferredMpProvider].shortLabel}
                      </span>
                      <span
                        className={`font-mono text-[10px] font-semibold ${
                          activeOrder.marketplaceAwbSyncStatus === 'SYNCED'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : activeOrder.marketplaceAwbSyncStatus === 'FAILED'
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-amber-600 dark:text-amber-400'
                        }`}
                      >
                        {activeOrder.marketplaceAwbSyncStatus === 'SYNCED'
                          ? 'TERKIRIM KE API'
                          : activeOrder.marketplaceAwbSyncStatus === 'FAILED'
                            ? 'GAGAL KIRIM'
                            : 'BELUM DIDORONG'}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={awbPickupMethod}
                        onChange={(e) =>
                          setAwbPickupMethod(e.target.value as 'PICKUP' | 'DROPOFF')
                        }
                        aria-label="Metode serah terima paket"
                        className="px-2 py-1 text-[11px] rounded-md bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700"
                      >
                        <option value="PICKUP">Pickup Kurir</option>
                        <option value="DROPOFF">Drop-off Gerai</option>
                      </select>
                      <Button
                        size="sm"
                        variant={
                          activeOrder.marketplaceAwbSyncStatus === 'SYNCED'
                            ? 'secondary'
                            : 'primary'
                        }
                        disabled={pushingAwb}
                        data-testid="btn-push-awb-marketplace"
                        onClick={() => void handlePushAwbToMarketplace()}
                      >
                        <Send className="w-3 h-3" />
                        <span>
                          {pushingAwb
                            ? 'Mendorong...'
                            : activeOrder.marketplaceAwbSyncStatus === 'SYNCED'
                              ? 'Dorong Ulang Resi'
                              : `Dorong Resi ke ${MARKETPLACE_PROVIDER_META[inferredMpProvider].shortLabel}`}
                        </span>
                      </Button>
                    </div>
                    {activeOrder.marketplaceAwbSyncDetail && (
                      <div className="text-[10px] font-mono text-slate-500">
                        {activeOrder.marketplaceAwbSyncDetail}
                      </div>
                    )}
                  </div>
                )}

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

            {/* Internal Notes, Label A6, RTS & Invoice */}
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
                    onClick={() => {
                      const nextNote = noteDraft;
                      requestConfirm({
                        title: 'Simpan Catatan Internal',
                        message: `Simpan pembaruan catatan internal untuk pesanan ${activeOrder.orderNumber}?`,
                        confirmLabel: 'Ya, Simpan Catatan',
                        onConfirm: () => updateOrderNotes(activeOrder.id, nextNote),
                      });
                    }}
                  >
                    Simpan
                  </Button>
                </div>
              </div>
              <div className="flex flex-wrap items-end justify-end gap-2">
                {['SHIPPED', 'DELIVERED', 'FAILED DELIVERY', 'RETURNED', 'DISPUTED'].includes(
                  activeOrder.fulfillmentStatus
                ) && (
                  <Button
                    variant="secondary"
                    size="sm"
                    data-testid="toggle-rts-panel-btn"
                    onClick={() => setRtsOpen((v) => !v)}
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-rose-500" />
                    <span>Catat Retur / RTS</span>
                  </Button>
                )}
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setSelectedLabelOrderId(activeOrder.id)}
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Label A6</span>
                </Button>
                <Button variant="secondary" size="sm" onClick={() => setInvoiceOpen(true)}>
                  <FileText className="w-3.5 h-3.5" />
                  <span>Lihat Invoice</span>
                </Button>
              </div>
            </div>

            {rtsOpen && (
              <div
                data-testid="detail-rts-panel"
                className="p-3.5 rounded-lg bg-rose-500/5 border border-rose-500/30 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold text-rose-700 dark:text-rose-300">
                      Alur Khusus Retur / Paket Gagal Kirim (RTS)
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      Catat beban ongkir retur COD, kerusakan barang, atau refund pembeli agar otomatis mengurangi Laba Bersih di Keuangan.
                    </div>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-medium mb-1">Status Akhir RTS</label>
                    <select
                      value={rtsOutcome}
                      onChange={(e) =>
                        setRtsOutcome(
                          e.target.value as 'FAILED DELIVERY' | 'RETURNED' | 'REFUNDED'
                        )
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700"
                    >
                      <option value="FAILED DELIVERY">Gagal Kirim (RTS)</option>
                      <option value="RETURNED">Paket Diretur</option>
                      <option value="REFUNDED">Refund Pembeli</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium mb-1">Jalur Penyebab Retur</label>
                    <select
                      value={rtsReasonCategory}
                      onChange={(e) =>
                        setRtsReasonCategory(e.target.value as ReturnReasonCategory)
                      }
                      data-testid="rts-reason-category-select"
                      className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700"
                    >
                      <option value="BUYER_CANCEL_RTS">Pembeli Tolak / Alamat Gagal (RTS)</option>
                      <option value="SUPPLIER_ERROR">Kesalahan Kirim / Varian Supplier</option>
                      <option value="COURIER_DAMAGE_LOST">Rusak / Hilang di Ekspedisi</option>
                      <option value="PRODUCT_DEFECT">Produk Cacat Produksi</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium mb-1">Ongkir Retur (IDR)</label>
                    <input
                      type="number"
                      min={0}
                      value={rtsReturnShippingFee}
                      onChange={(e) => setRtsReturnShippingFee(Math.max(0, Number(e.target.value) || 0))}
                      className="w-full px-2.5 py-1.5 rounded-lg font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium mb-1">Kerugian Rusak (IDR)</label>
                    <input
                      type="number"
                      min={0}
                      value={rtsDamagedCogsLoss}
                      onChange={(e) => setRtsDamagedCogsLoss(Math.max(0, Number(e.target.value) || 0))}
                      className="w-full px-2.5 py-1.5 rounded-lg font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium mb-1">Refund Dana (IDR)</label>
                    <input
                      type="number"
                      min={0}
                      value={rtsRefundAmount}
                      onChange={(e) => setRtsRefundAmount(Math.max(0, Number(e.target.value) || 0))}
                      className="w-full px-2.5 py-1.5 rounded-lg font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700"
                    />
                  </div>
                </div>
                {(rtsReasonCategory === 'SUPPLIER_ERROR' ||
                  rtsReasonCategory === 'COURIER_DAMAGE_LOST' ||
                  rtsReasonCategory === 'PRODUCT_DEFECT') && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-medium mb-1">
                        Nilai Klaim ke {rtsReasonCategory === 'COURIER_DAMAGE_LOST' ? 'Ekspedisi' : 'Supplier'} (IDR)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={rtsClaimAmount}
                        onChange={(e) => setRtsClaimAmount(Math.max(0, Number(e.target.value) || 0))}
                        className="w-full px-2.5 py-1.5 rounded-lg font-mono bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium mb-1">Bukti Unboxing / Resi Klaim</label>
                      <input
                        type="text"
                        value={rtsEvidenceNote}
                        onChange={(e) => setRtsEvidenceNote(e.target.value)}
                        placeholder="Link video unboxing / nomor tiket klaim kurir..."
                        className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700"
                      />
                    </div>
                  </div>
                )}
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={rtsNote}
                    onChange={(e) => setRtsNote(e.target.value)}
                    placeholder="Alasan RTS/retur (mis. Penerima menolak COD / alamat tidak ditemukan)..."
                    className="flex-1 px-3 py-1.5 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700"
                  />
                  <Button
                    size="sm"
                    variant="danger"
                    data-testid="submit-rts-loss-btn"
                    onClick={() => {
                      const payload = {
                        outcome: rtsOutcome,
                        reasonCategory: rtsReasonCategory,
                        returnShippingFee: rtsReturnShippingFee,
                        damagedCogsLoss: rtsDamagedCogsLoss,
                        refundAmount: rtsRefundAmount,
                        claimAmount: rtsClaimAmount,
                        evidenceRef: rtsEvidenceNote,
                        note: rtsNote,
                      };
                      const totalLoss =
                        payload.returnShippingFee + payload.damagedCogsLoss + payload.refundAmount;
                      requestConfirm({
                        title: 'Catat Beban RTS ke Laba Rugi',
                        message: `Catat beban RTS/retur (${formatReturnReasonCategoryLabel(payload.reasonCategory)}) sebesar ${formatIDR(totalLoss)} dan ubah status pesanan ${activeOrder.orderNumber} ke ${ORDER_STATUS_META[payload.outcome].label}?`,
                        confirmLabel: 'Ya, Catat Beban RTS',
                        danger: true,
                        onConfirm: () => {
                          const ok = recordOrderRtsReturn(activeOrder.id, payload);
                          if (ok) setRtsOpen(false);
                        },
                      });
                    }}
                  >
                    Catat Beban RTS ke Laba Rugi
                  </Button>
                </div>
              </div>
            )}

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
