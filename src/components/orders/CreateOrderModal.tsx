import { useEffect, useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { AlertTriangle, RefreshCw, ShieldAlert, Truck } from 'lucide-react';
import { useAppStore } from '../../stores/useAppStore';
import { OrderRajaOngkirCheck, RajaOngkirServiceRate } from '../../types/domain';
import { detectDuplicateOrder, calculateUnitEconomics } from '../../utils/businessLogic';
import { formatIDR } from '../../utils/formatters';
import {
  COD_RISK_LEVEL_META,
  evaluatePaymentAndCodRisk,
  PAYMENT_METHOD_LIST,
  PAYMENT_METHOD_META,
} from '../../utils/paymentCodRisk';
import {
  calculateOrderWeightGrams,
  computeSandboxRajaOngkirRates,
  findRajaOngkirCity,
  findRajaOngkirCityById,
  inferCourierCodeFromProvider,
  RAJAONGKIR_CITIES,
} from '../../utils/rajaongkir';
import { Button, Modal } from '../ui/Primitives';

const orderSchema = z.object({
  customerId: z.string().min(1, 'Pilih pelanggan'),
  channelId: z.string().min(1, 'Pilih kanal penjualan'),
  productId: z.string().min(1, 'Pilih produk'),
  variantId: z.string().min(1, 'Pilih varian'),
  supplierId: z.string().min(1, 'Pilih supplier'),
  quantity: z.number().int().min(1, 'Minimal 1 unit').max(500),
  discount: z.number().min(0),
  shippingFeeCharged: z.number().min(0),
  shippingProvider: z.string().min(1, 'Pilih ekspedisi'),
  paymentMethod: z.enum([
    'COD',
    'TRANSFER_BANK',
    'VIRTUAL_ACCOUNT',
    'QRIS_EWALLET',
    'MARKETPLACE_ESCROW',
  ]),
  paymentStatus: z.enum(['PAID', 'PENDING', 'UNPAID']),
  notes: z.string().optional(),
});

type OrderFormValues = z.infer<typeof orderSchema>;

export function CreateOrderModal() {
  const open = useAppStore((s) => s.quickCreateOrderOpen);
  const setOpen = useAppStore((s) => s.setQuickCreateOrderOpen);
  const activeBusinessId = useAppStore((s) => s.activeBusinessId);
  const customers = useAppStore((s) => s.customers);
  const channels = useAppStore((s) => s.channels);
  const products = useAppStore((s) => s.products);
  const suppliers = useAppStore((s) => s.suppliers);
  const orders = useAppStore((s) => s.orders);
  const createOrder = useAppStore((s) => s.createOrder);
  const setActivePage = useAppStore((s) => s.setActivePage);

  const bizCustomers = customers.filter((c) => c.businessId === activeBusinessId);
  const bizChannels = channels.filter((c) => c.businessId === activeBusinessId);
  const bizProducts = products.filter(
    (p) => p.businessId === activeBusinessId && p.status === 'ACTIVE'
  );

  const defaultProduct = bizProducts[0] || products[0];
  const defaultVariant = defaultProduct?.variants[0];
  const defaultSupplierId = defaultProduct?.supplierLinks[0]?.supplierId || suppliers[0]?.id || '';

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    reset,
    formState: { errors },
  } = useForm<OrderFormValues>({
    resolver: zodResolver(orderSchema),
    defaultValues: {
      customerId: bizCustomers[0]?.id || '',
      channelId: bizChannels[0]?.id || '',
      productId: defaultProduct?.id || '',
      variantId: defaultVariant?.id || '',
      supplierId: defaultSupplierId,
      quantity: 1,
      discount: 0,
      shippingFeeCharged: 15000,
      shippingProvider: 'JNE Reguler',
      paymentMethod: 'MARKETPLACE_ESCROW',
      paymentStatus: 'PAID',
      notes: '',
    },
  });

  const watchedCustomerId = watch('customerId');
  const watchedProductId = watch('productId');
  const watchedVariantId = watch('variantId');
  const watchedSupplierId = watch('supplierId');
  const watchedChannelId = watch('channelId');
  const watchedQty = Number(watch('quantity') || 1);
  const watchedDiscount = Number(watch('discount') || 0);
  const watchedShipping = Number(watch('shippingFeeCharged') || 0);
  const watchedPaymentMethod = watch('paymentMethod');
  const watchedPaymentStatus = watch('paymentStatus');
  const watchedProvider = watch('shippingProvider');

  const selectedProduct = bizProducts.find((p) => p.id === watchedProductId) || defaultProduct;
  const selectedVariant =
    selectedProduct?.variants.find((v) => v.id === watchedVariantId) ||
    selectedProduct?.variants[0];
  const selectedChannel = bizChannels.find((c) => c.id === watchedChannelId) || bizChannels[0];
  const supplierLink =
    selectedProduct?.supplierLinks.find((l) => l.supplierId === watchedSupplierId) ||
    selectedProduct?.supplierLinks[0];

  const duplicateOrder = useMemo(() => {
    if (!watchedCustomerId || !watchedProductId) return null;
    return detectDuplicateOrder(
      orders.filter((o) => o.businessId === activeBusinessId),
      watchedCustomerId,
      [watchedProductId],
      new Date().toISOString()
    );
  }, [orders, activeBusinessId, watchedCustomerId, watchedProductId]);

  const preview = useMemo(() => {
    if (!selectedProduct || !selectedVariant || !selectedChannel) return null;
    const cost = supplierLink?.purchasePrice ?? selectedVariant.supplierCost;
    const unit = calculateUnitEconomics({
      sellingPrice: selectedVariant.sellingPrice,
      purchaseCost: cost,
      marketplaceFeePercent: selectedChannel.commissionPercent,
      adCostPerUnit: selectedProduct.estimatedAdCostPerUnit,
      discountPerUnit: watchedQty > 0 ? Math.round(watchedDiscount / watchedQty) : 0,
    });
    const subtotal = selectedVariant.sellingPrice * watchedQty;
    const total = Math.max(0, subtotal - watchedDiscount + watchedShipping);
    return {
      total,
      grossTotal: unit.grossProfitPerUnit * watchedQty,
      netEstTotal: unit.estimatedNetProfitPerUnit * watchedQty - selectedChannel.adminFeeFlat,
    };
  }, [selectedProduct, selectedVariant, selectedChannel, supplierLink, watchedQty, watchedDiscount, watchedShipping]);

  const selectedCustomer = bizCustomers.find((c) => c.id === watchedCustomerId);
  const selectedSupplier = suppliers.find((s) => s.id === watchedSupplierId);

  const [destCityId, setDestCityId] = useState<string>('153');
  const [checkingOngkir, setCheckingOngkir] = useState(false);
  const [ongkirRates, setOngkirRates] = useState<RajaOngkirServiceRate[]>([]);
  const [ongkirMode, setOngkirMode] = useState<'LIVE' | 'SANDBOX'>('SANDBOX');
  const [selectedRajaOngkirCheck, setSelectedRajaOngkirCheck] = useState<
    OrderRajaOngkirCheck | undefined
  >(undefined);

  useEffect(() => {
    if (selectedCustomer?.city) {
      setDestCityId(findRajaOngkirCity(selectedCustomer.city).cityId);
    }
    setOngkirRates([]);
    setSelectedRajaOngkirCheck(undefined);
  }, [selectedCustomer?.city, selectedCustomer?.id]);

  const originCity = useMemo(
    () => findRajaOngkirCity(selectedSupplier?.city || 'Bandung'),
    [selectedSupplier?.city]
  );
  const destCity = useMemo(
    () => findRajaOngkirCityById(destCityId) || RAJAONGKIR_CITIES[0],
    [destCityId]
  );
  const estimatedWeightGrams = useMemo(
    () =>
      calculateOrderWeightGrams(
        [{ productId: selectedProduct?.id || '', quantity: watchedQty }],
        bizProducts
      ),
    [selectedProduct?.id, watchedQty, bizProducts]
  );

  const handleCheckRajaOngkir = async () => {
    setCheckingOngkir(true);
    const courierCode = inferCourierCodeFromProvider(watchedProvider || 'JNE Reguler');
    try {
      const resp = await fetch('/api/logistics/rajaongkir/cost', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          originCityId: originCity.cityId,
          destinationCityId: destCity.cityId,
          weightGrams: estimatedWeightGrams,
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
        destinationCityId: destCity.cityId,
        weightGrams: estimatedWeightGrams,
        courierCode,
      })
    );
    setOngkirMode('SANDBOX');
  };

  const applyRajaOngkirOption = (rate: RajaOngkirServiceRate) => {
    const label = `${rate.courierName} ${rate.service}`;
    setValue('shippingProvider', label);
    setValue('shippingFeeCharged', rate.cost);
    setSelectedRajaOngkirCheck({
      originCityId: originCity.cityId,
      originCityName: originCity.cityName,
      destinationCityId: destCity.cityId,
      destinationCityName: destCity.cityName,
      weightGrams: estimatedWeightGrams,
      courierCode: rate.courierCode,
      serviceName: rate.service,
      estimatedCost: rate.cost,
      etd: rate.etd,
      mode: ongkirMode,
      checkedAt: new Date().toISOString(),
    });
  };

  const liveCodRisk = useMemo(() => {
    if (!preview || !selectedCustomer || !selectedChannel) return null;
    const addr = selectedCustomer.addresses[0];
    const shippingAddress = addr
      ? `${addr.street}, ${addr.city}, ${addr.province}`
      : selectedCustomer.city;
    const pastReturns = orders.filter(
      (o) =>
        o.businessId === activeBusinessId &&
        o.customerId === selectedCustomer.id &&
        (o.fulfillmentStatus === 'RETURNED' || o.fulfillmentStatus === 'FAILED DELIVERY')
    ).length;
    return evaluatePaymentAndCodRisk({
      paymentMethod: watchedPaymentMethod,
      paymentStatus: watchedPaymentStatus,
      totalOrderValue: preview.total,
      shippingFeeCharged: watchedShipping,
      adCostAttributed: (selectedProduct?.estimatedAdCostPerUnit || 0) * watchedQty,
      channelType: selectedChannel.type,
      customerSegment: selectedCustomer.segment,
      unresolvedComplaintsCount: selectedCustomer.notes.filter(
        (n) => n.type === 'COMPLAINT' && !n.resolved
      ).length,
      pastReturnedOrdersCount: pastReturns,
      shippingAddress,
      shippingProvider: watchedProvider || 'JNE Reguler',
      isDuplicate24h: Boolean(duplicateOrder),
      customerName: selectedCustomer.name,
    });
  }, [
    preview,
    selectedCustomer,
    selectedChannel,
    orders,
    activeBusinessId,
    watchedPaymentMethod,
    watchedPaymentStatus,
    watchedShipping,
    selectedProduct,
    watchedQty,
    watchedProvider,
    duplicateOrder,
  ]);

  const onSubmit = (data: OrderFormValues) => {
    const created = createOrder({
      customerId: data.customerId,
      channelId: data.channelId,
      productId: data.productId,
      variantId: data.variantId,
      supplierId: data.supplierId,
      quantity: data.quantity,
      discount: data.discount,
      shippingFeeCharged: data.shippingFeeCharged,
      shippingProvider: data.shippingProvider,
      paymentStatus: data.paymentStatus,
      paymentMethod: data.paymentMethod,
      notes: data.notes,
      rajaongkirCheck: selectedRajaOngkirCheck,
    });
    if (created) {
      reset();
      setOngkirRates([]);
      setSelectedRajaOngkirCheck(undefined);
      setOpen(false);
      setActivePage('orders');
    }
  };

  return (
    <Modal
      open={open}
      onClose={() => setOpen(false)}
      title="Buat Pesanan Manual Baru"
      subtitle="Pesanan baru akan masuk ke daftar pesanan dan dicek pembayaran/COD-nya sebelum PO supplier dibuat."
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        {duplicateOrder && (
          <div className="flex items-start gap-2.5 p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 text-xs text-amber-700 dark:text-amber-300">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <span className="font-semibold">Deteksi Potensi Duplikat:</span> Pelanggan ini sudah
              memiliki pesanan {duplicateOrder.orderNumber} untuk produk yang sama dalam 24 jam
              terakhir.
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Pelanggan
            </label>
            <select
              {...register('customerId')}
              className="w-full px-3 py-2 rounded-lg text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
            >
              {bizCustomers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.city})
                </option>
              ))}
            </select>
            {errors.customerId && (
              <p className="text-xs text-red-500 mt-1">{errors.customerId.message}</p>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Kanal Penjualan
            </label>
            <select
              {...register('channelId')}
              className="w-full px-3 py-2 rounded-lg text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
            >
              {bizChannels.map((ch) => (
                <option key={ch.id} value={ch.id}>
                  {ch.channelName} (Komisi {ch.commissionPercent}%)
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Produk
            </label>
            <select
              {...register('productId')}
              onChange={(e) => {
                const nextId = e.target.value;
                setValue('productId', nextId);
                const prod = bizProducts.find((p) => p.id === nextId);
                if (prod) {
                  setValue('variantId', prod.variants[0]?.id || '');
                  setValue('supplierId', prod.supplierLinks[0]?.supplierId || '');
                }
              }}
              className="w-full px-3 py-2 rounded-lg text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
            >
              {bizProducts.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({formatIDR(p.sellingPrice)})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Varian & SKU
            </label>
            <select
              {...register('variantId')}
              className="w-full px-3 py-2 rounded-lg text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
            >
              {(selectedProduct?.variants || []).map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name} · {formatIDR(v.sellingPrice)} (Stok: {v.supplierStock})
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Supplier Pemenuhan
            </label>
            <select
              {...register('supplierId')}
              className="w-full px-3 py-2 rounded-lg text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
            >
              {(selectedProduct?.supplierLinks || []).map((link) => {
                const sup = suppliers.find((s) => s.id === link.supplierId);
                return (
                  <option key={link.supplierId} value={link.supplierId}>
                    {sup?.name || link.supplierId} ({formatIDR(link.purchasePrice)})
                  </option>
                );
              })}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Jumlah (Unit)
            </label>
            <input
              type="number"
              min={1}
              {...register('quantity', { valueAsNumber: true })}
              className="w-full px-3 py-2 rounded-lg text-sm font-mono bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Metode Pembayaran
            </label>
            <select
              {...register('paymentMethod')}
              onChange={(e) => {
                const nextMethod = e.target.value as OrderFormValues['paymentMethod'];
                setValue('paymentMethod', nextMethod);
                if (nextMethod === 'COD') {
                  setValue('paymentStatus', 'UNPAID');
                } else if (nextMethod === 'TRANSFER_BANK') {
                  setValue('paymentStatus', 'PENDING');
                } else {
                  setValue('paymentStatus', 'PAID');
                }
              }}
              className="w-full px-3 py-2 rounded-lg text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
            >
              {PAYMENT_METHOD_LIST.map((m) => (
                <option key={m} value={m}>
                  {PAYMENT_METHOD_META[m].label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Status Pembayaran
            </label>
            <select
              {...register('paymentStatus')}
              className="w-full px-3 py-2 rounded-lg text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
            >
              <option value="PAID">Sudah Lunas</option>
              <option value="PENDING">Menunggu Cek Mutasi</option>
              <option value="UNPAID">Belum Dibayar (COD / Tempo)</option>
            </select>
          </div>

          <div className="flex items-end">
            {liveCodRisk && liveCodRisk.paymentPath === 'COD' ? (
              <div
                className={`w-full px-3 py-2 rounded-lg border text-xs flex items-center gap-2 ${
                  COD_RISK_LEVEL_META[liveCodRisk.riskLevel].bgClass
                } ${COD_RISK_LEVEL_META[liveCodRisk.riskLevel].borderClass} ${
                  COD_RISK_LEVEL_META[liveCodRisk.riskLevel].textClass
                }`}
              >
                <ShieldAlert className="w-4 h-4 shrink-0" />
                <span className="truncate font-medium">
                  Skor COD: {liveCodRisk.riskScore}/100 ({COD_RISK_LEVEL_META[liveCodRisk.riskLevel].label}) · {liveCodRisk.recommendedActionLabel}
                </span>
              </div>
            ) : (
              <div className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-xs text-slate-500 dark:text-slate-400">
                {PAYMENT_METHOD_META[watchedPaymentMethod].verificationType}
              </div>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Diskon (IDR)
            </label>
            <input
              type="number"
              min={0}
              step={1000}
              {...register('discount', { setValueAs: (v) => (v === '' ? 0 : Number(v)) })}
              className="w-full px-3 py-2 rounded-lg text-sm font-mono bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Ongkir Dibebankan (IDR)
            </label>
            <input
              type="number"
              min={0}
              step={1000}
              {...register('shippingFeeCharged', { setValueAs: (v) => (v === '' ? 0 : Number(v)) })}
              className="w-full px-3 py-2 rounded-lg text-sm font-mono bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Ekspedisi
            </label>
            <select
              {...register('shippingProvider')}
              className="w-full px-3 py-2 rounded-lg text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
            >
              <option value="JNE Reguler">JNE Reguler</option>
              <option value="JNE REG">JNE REG</option>
              <option value="JNE YES">JNE YES</option>
              <option value="JNE OKE">JNE OKE</option>
              <option value="SiCepat REG">SiCepat REG</option>
              <option value="SiCepat BEST">SiCepat BEST</option>
              <option value="J&T Express">J&amp;T Express</option>
              <option value="J&T Express EZ">J&amp;T Express EZ</option>
              <option value="Anteraja">Anteraja</option>
              <option value="Anteraja REG">Anteraja REG</option>
              <option value="SPX Standard">SPX Standard</option>
            </select>
          </div>
        </div>

        {/* RajaOngkir Calculator inside Create Order */}
        <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
              <Truck className="w-3.5 h-3.5 text-blue-500" />
              <span>
                Cek Ongkir RajaOngkir ({originCity.cityName} &rarr; {destCity.cityName} ·{' '}
                {estimatedWeightGrams}g)
              </span>
            </div>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              data-testid="create-order-cek-ongkir"
              disabled={checkingOngkir}
              onClick={() => void handleCheckRajaOngkir()}
            >
              <RefreshCw className={`w-3 h-3 ${checkingOngkir ? 'animate-spin' : ''}`} />
              <span>{checkingOngkir ? 'Mengecek...' : 'Cek Ongkir'}</span>
            </Button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 items-center">
            <div>
              <label htmlFor="create-order-dest-city" className="block text-[11px] text-slate-500 mb-1">
                Kota Tujuan RajaOngkir
              </label>
              <select
                id="create-order-dest-city"
                value={destCityId}
                onChange={(e) => setDestCityId(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700"
              >
                {RAJAONGKIR_CITIES.map((c) => (
                  <option key={c.cityId} value={c.cityId}>
                    {c.cityName} ({c.province})
                  </option>
                ))}
              </select>
            </div>
            {selectedRajaOngkirCheck && (
              <div className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400">
                Tarif terpilih: {selectedRajaOngkirCheck.courierCode.toUpperCase()}{' '}
                {selectedRajaOngkirCheck.serviceName} ·{' '}
                {formatIDR(selectedRajaOngkirCheck.estimatedCost)} ({selectedRajaOngkirCheck.etd})
              </div>
            )}
          </div>

          {ongkirRates.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5" data-testid="create-order-ongkir-rates">
              {ongkirRates.map((rate) => (
                <button
                  key={`${rate.courierCode}-${rate.service}`}
                  type="button"
                  onClick={() => applyRajaOngkirOption(rate)}
                  className="text-left p-2 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 hover:border-blue-500 cursor-pointer flex items-center justify-between gap-2"
                >
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-white">
                      {rate.courierName} {rate.service}
                    </div>
                    <div className="text-[11px] text-slate-400">ETD {rate.etd}</div>
                  </div>
                  <span className="font-mono font-bold text-blue-600 dark:text-blue-400 tabular-nums">
                    {formatIDR(rate.cost)}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
            Catatan Pembeli
          </label>
          <input
            type="text"
            placeholder="Contoh: Packing kayu atau kirim sore hari..."
            {...register('notes')}
            className="w-full px-3 py-2 rounded-lg text-sm bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
          />
        </div>

        {preview && (
          <div className="grid grid-cols-3 gap-3 p-3 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <div>
              <div className="text-[11px] text-slate-500">Total Tagihan</div>
              <div className="text-sm font-mono font-semibold tabular-nums">
                {formatIDR(preview.total)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500">Laba Kotor (Gross)</div>
              <div className="text-sm font-mono font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                {formatIDR(preview.grossTotal)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-500">Estimasi Laba Bersih</div>
              <div className="text-sm font-mono font-semibold text-blue-600 dark:text-blue-400 tabular-nums">
                {formatIDR(preview.netEstTotal)}
              </div>
            </div>
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
            Batal
          </Button>
          <Button type="submit">Simpan Pesanan</Button>
        </div>
      </form>
    </Modal>
  );
}
