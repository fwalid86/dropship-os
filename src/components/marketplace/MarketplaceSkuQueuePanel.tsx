import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Link2,
  Plus,
  Trash2,
  XCircle,
} from 'lucide-react';
import { useAppStore } from '../../stores/useAppStore';
import { requestConfirm } from '../../stores/useConfirmStore';
import type { MarketplaceProviderId } from '../../types/domain';
import { formatDateID, formatIDR } from '../../utils/formatters';
import { MARKETPLACE_PROVIDER_LIST, MARKETPLACE_PROVIDER_META } from '../../utils/marketplaceSync';
import { Button, EmptyState, Surface } from '../ui/Primitives';

interface LineSelectionState {
  localProductId: string;
  localVariantId: string;
  savePermanentMapping: boolean;
}

export function MarketplaceSkuQueuePanel() {
  const activeBusinessId = useAppStore((s) => s.activeBusinessId);
  const products = useAppStore((s) => s.products);
  const marketplaceOrderQueue = useAppStore((s) => s.marketplaceOrderQueue) || [];
  const marketplaceSkuMappings = useAppStore((s) => s.marketplaceSkuMappings) || [];
  const approveMarketplaceQueueOrder = useAppStore((s) => s.approveMarketplaceQueueOrder);
  const ignoreMarketplaceQueueOrder = useAppStore((s) => s.ignoreMarketplaceQueueOrder);
  const upsertMarketplaceSkuMapping = useAppStore((s) => s.upsertMarketplaceSkuMapping);
  const deleteMarketplaceSkuMapping = useAppStore((s) => s.deleteMarketplaceSkuMapping);
  const setSelectedOrderId = useAppStore((s) => s.setSelectedOrderId);
  const pushToast = useAppStore((s) => s.pushToast);

  const [subTab, setSubTab] = useState<'queue' | 'mappings'>('queue');
  const [selections, setSelections] = useState<Record<string, LineSelectionState>>({});

  // Manual SKU mapping form state
  const [newProvider, setNewProvider] = useState<MarketplaceProviderId>('shopee');
  const [newExternalSku, setNewExternalSku] = useState('');
  const [newProductId, setNewProductId] = useState('');
  const [newMarkupPct, setNewMarkupPct] = useState<number>(0);

  const bizProducts = useMemo(
    () => products.filter((p) => p.businessId === activeBusinessId),
    [products, activeBusinessId]
  );

  const bizQueue = useMemo(
    () => marketplaceOrderQueue.filter((q) => q.businessId === activeBusinessId),
    [marketplaceOrderQueue, activeBusinessId]
  );

  const pendingQueue = useMemo(
    () => bizQueue.filter((q) => q.status === 'PENDING_REVIEW'),
    [bizQueue]
  );

  const processedQueue = useMemo(
    () => bizQueue.filter((q) => q.status !== 'PENDING_REVIEW').slice(0, 15),
    [bizQueue]
  );

  const bizMappings = useMemo(
    () => marketplaceSkuMappings.filter((m) => m.businessId === activeBusinessId),
    [marketplaceSkuMappings, activeBusinessId]
  );

  const getLineKey = (queueId: string, externalSku: string) => `${queueId}::${externalSku}`;

  const getSelection = (
    queueId: string,
    externalSku: string,
    defaultProductId?: string,
    defaultVariantId?: string
  ): LineSelectionState => {
    const key = getLineKey(queueId, externalSku);
    const existing = selections[key];
    if (existing) return existing;
    const fallbackProd = bizProducts.find((p) => p.id === defaultProductId) || bizProducts[0];
    const fallbackVar =
      fallbackProd?.variants.find((v) => v.id === defaultVariantId) || fallbackProd?.variants[0];
    return {
      localProductId: fallbackProd?.id || '',
      localVariantId: fallbackVar?.id || '',
      savePermanentMapping: true,
    };
  };

  const updateSelection = (queueId: string, externalSku: string, patch: Partial<LineSelectionState>) => {
    const key = getLineKey(queueId, externalSku);
    setSelections((prev) => {
      const current = prev[key] || {
        localProductId: bizProducts[0]?.id || '',
        localVariantId: bizProducts[0]?.variants[0]?.id || '',
        savePermanentMapping: true,
      };
      return {
        ...prev,
        [key]: { ...current, ...patch },
      };
    });
  };

  const handleApproveQueue = (queueItemId: string) => {
    const item = pendingQueue.find((q) => q.id === queueItemId);
    if (!item) return;

    const lineInputs = item.items.map((line) => {
      const sel = getSelection(
        item.id,
        line.externalSku,
        line.matchedProductId,
        line.matchedVariantId
      );
      return {
        externalSku: line.externalSku,
        localProductId: sel.localProductId,
        localVariantId: sel.localVariantId,
        savePermanentMapping: sel.savePermanentMapping,
      };
    });

    if (lineInputs.some((l) => !l.localProductId)) {
      pushToast({
        title: 'Pilih Produk Master Terlebih Dahulu',
        description: 'Semua item SKU marketplace harus dipetakan ke produk Dropship OS.',
        variant: 'warning',
      });
      return;
    }

    const created = approveMarketplaceQueueOrder(queueItemId, lineInputs);
    if (created) {
      pushToast({
        title: `Pesanan ${created.orderNumber} Dibuat`,
        description: `SKU dari ${MARKETPLACE_PROVIDER_META[item.provider].shortLabel} berhasil dipetakan & dipromosikan ke Pesanan Masuk.`,
        variant: 'success',
      });
    }
  };

  const handleAddMapping = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedSku = newExternalSku.trim();
    const targetProd = bizProducts.find((p) => p.id === (newProductId || bizProducts[0]?.id));
    if (!trimmedSku || !targetProd) return;

    upsertMarketplaceSkuMapping({
      provider: newProvider,
      externalSku: trimmedSku,
      localProductId: targetProd.id,
      localVariantId: targetProd.variants[0]?.id || '',
      priceMarkupPercent: Number(newMarkupPct) || 0,
    });
    setNewExternalSku('');
    setNewMarkupPct(0);
    pushToast({
      title: 'Pemetaan SKU Tersimpan',
      description: `${trimmedSku} (${MARKETPLACE_PROVIDER_META[newProvider].shortLabel}) -> ${targetProd.sku}`,
      variant: 'success',
    });
  };

  return (
    <div className="space-y-4" data-testid="marketplace-sku-queue-panel">
      {/* Sub-tab Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-900 p-0.5">
          <button
            type="button"
            onClick={() => setSubTab('queue')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer transition-colors ${
              subTab === 'queue'
                ? 'bg-blue-600 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Antrean Review SKU ({pendingQueue.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('mappings')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer transition-colors ${
              subTab === 'mappings'
                ? 'bg-blue-600 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Kamus Pemetaan SKU Permanen ({bizMappings.length})
          </button>
        </div>
        <div className="text-xs text-slate-500 dark:text-slate-400">
          Pesanan dengan SKU cocok otomatis masuk ke Daftar Pesanan; SKU baru atau promo menunggu pemetaan di sini.
        </div>
      </div>

      {subTab === 'queue' ? (
        <div className="space-y-4">
          {pendingQueue.length === 0 ? (
            <Surface className="p-6">
              <EmptyState
                title="Antrean Review SKU Kosong"
                description="Semua pesanan API marketplace yang masuk memiliki SKU cocok atau sudah dipetakan. Gunakan tombol Tarik Pesanan atau Simulasi SKU Baru di Hub Integrasi untuk menguji alur ini."
              />
            </Surface>
          ) : (
            <div className="space-y-3">
              {pendingQueue.map((q) => {
                const meta = MARKETPLACE_PROVIDER_META[q.provider];
                return (
                  <Surface
                    key={q.id}
                    data-testid={`sku-queue-card-${q.externalOrderId}`}
                    className="p-4 space-y-3.5"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-2.5 border-b border-slate-200/80 dark:border-slate-800">
                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className={`text-xs font-bold ${meta.badgeColor}`}>
                            {meta.shortLabel}
                          </span>
                          <span className="font-mono text-xs font-semibold text-slate-900 dark:text-white">
                            #{q.externalOrderId}
                          </span>
                          <span className="text-[11px] font-mono text-amber-600 dark:text-amber-400 flex items-center gap-1">
                            <AlertTriangle className="w-3 h-3" />
                            <span>Butuh Pemetaan SKU</span>
                          </span>
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          Pembeli: <strong className="text-slate-800 dark:text-slate-200">{q.customerName}</strong> ({q.city}) · {q.shippingProvider} · {q.paymentMethod}
                        </div>
                      </div>
                      <div className="text-right font-mono text-xs">
                        <div className="font-bold text-slate-900 dark:text-white tabular-nums">
                          {formatIDR(
                            q.items.reduce((sum, i) => sum + i.unitPrice * i.quantity, 0) +
                              q.shippingFeeCharged -
                              q.discount
                          )}
                        </div>
                        <div className="text-[11px] text-slate-400">{formatDateID(q.receivedAt)}</div>
                      </div>
                    </div>

                    {/* Line Items Mapping Table */}
                    <div className="space-y-2.5">
                      {q.items.map((line) => {
                        const sel = getSelection(
                          q.id,
                          line.externalSku,
                          line.matchedProductId,
                          line.matchedVariantId
                        );
                        const chosenProduct = bizProducts.find((p) => p.id === sel.localProductId);

                        return (
                          <div
                            key={`${q.id}-${line.externalSku}`}
                            className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 grid grid-cols-1 lg:grid-cols-12 gap-3 items-center text-xs"
                          >
                            <div className="lg:col-span-5 space-y-0.5">
                              <div className="flex items-center gap-1.5">
                                {line.isMatched ? (
                                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                                ) : (
                                  <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                                )}
                                <span className="font-mono font-semibold text-slate-900 dark:text-white">
                                  {line.externalSku}
                                </span>
                                <span className="text-slate-400">· {line.quantity}x</span>
                              </div>
                              <div className="text-slate-600 dark:text-slate-300 truncate">
                                {line.productName} ({line.variantName})
                              </div>
                              <div className="font-mono text-[11px] text-slate-500">
                                Harga jual marketplace: {formatIDR(line.unitPrice)}
                              </div>
                            </div>

                            <div className="lg:col-span-5 space-y-1.5">
                              <label className="block text-[11px] text-slate-500">
                                Petakan ke Produk Master Dropship OS
                              </label>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                                <select
                                  value={sel.localProductId}
                                  onChange={(e) => {
                                    const nextProd = bizProducts.find(
                                      (p) => p.id === e.target.value
                                    );
                                    updateSelection(q.id, line.externalSku, {
                                      localProductId: e.target.value,
                                      localVariantId: nextProd?.variants[0]?.id || '',
                                    });
                                  }}
                                  className="px-2.5 py-1.5 text-xs rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700"
                                >
                                  {bizProducts.map((p) => (
                                    <option key={p.id} value={p.id}>
                                      [{p.sku}] {p.name}
                                    </option>
                                  ))}
                                </select>
                                {chosenProduct && chosenProduct.variants.length > 0 && (
                                  <select
                                    value={sel.localVariantId}
                                    onChange={(e) =>
                                      updateSelection(q.id, line.externalSku, {
                                        localVariantId: e.target.value,
                                      })
                                    }
                                    className="px-2.5 py-1.5 text-xs rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700"
                                  >
                                    {chosenProduct.variants.map((v) => (
                                      <option key={v.id} value={v.id}>
                                        {v.name} ({v.sku})
                                      </option>
                                    ))}
                                  </select>
                                )}
                              </div>
                            </div>

                            <div className="lg:col-span-2 flex items-center lg:justify-end">
                              <label className="inline-flex items-center gap-1.5 cursor-pointer text-[11px] text-slate-600 dark:text-slate-300">
                                <input
                                  type="checkbox"
                                  checked={sel.savePermanentMapping}
                                  onChange={(e) =>
                                    updateSelection(q.id, line.externalSku, {
                                      savePermanentMapping: e.target.checked,
                                    })
                                  }
                                  className="rounded border-slate-300 text-blue-600"
                                />
                                <span>Simpan SKU permanen</span>
                              </label>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          requestConfirm({
                            title: `Abaikan Pesanan #${q.externalOrderId}?`,
                            message:
                              'Pesanan ini akan ditandai diabaikan dan tidak dibuatkan pesanan di Dropship OS.',
                            confirmLabel: 'Ya, Abaikan',
                            danger: true,
                            onConfirm: () => ignoreMarketplaceQueueOrder(q.id),
                          })
                        }
                      >
                        <XCircle className="w-3.5 h-3.5 text-rose-500" />
                        <span>Abaikan</span>
                      </Button>
                      <Button
                        size="sm"
                        data-testid={`btn-approve-queue-${q.externalOrderId}`}
                        onClick={() => handleApproveQueue(q.id)}
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Setujui &amp; Buat Pesanan</span>
                      </Button>
                    </div>
                  </Surface>
                );
              })}
            </div>
          )}

          {processedQueue.length > 0 && (
            <Surface className="p-4 space-y-2">
              <div className="text-xs font-bold text-slate-900 dark:text-white">
                Riwayat Antrean Diproses
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                {processedQueue.map((q) => (
                  <div
                    key={q.id}
                    className="py-2 flex items-center justify-between gap-2 text-slate-600 dark:text-slate-300"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-semibold">
                        {MARKETPLACE_PROVIDER_META[q.provider].shortLabel}
                      </span>
                      <span className="font-mono text-[11px]">#{q.externalOrderId}</span>
                      <span className="truncate">{q.customerName}</span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {q.status === 'APPROVED' && q.promotedOrderId ? (
                        <button
                          type="button"
                          onClick={() => setSelectedOrderId(q.promotedOrderId!)}
                          className="font-mono font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                        >
                          {q.promotedOrderNumber || 'Lihat Order'}
                        </button>
                      ) : (
                        <span className="font-mono text-[11px] text-slate-400">DIABAIKAN</span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </Surface>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {/* Add New Mapping Form */}
          <Surface className="p-4">
            <form
              onSubmit={handleAddMapping}
              className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end text-xs"
            >
              <div className="md:col-span-3">
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Marketplace
                </label>
                <select
                  value={newProvider}
                  onChange={(e) => setNewProvider(e.target.value as MarketplaceProviderId)}
                  className="w-full px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                >
                  {MARKETPLACE_PROVIDER_LIST.map((pid) => (
                    <option key={pid} value={pid}>
                      {MARKETPLACE_PROVIDER_META[pid].shortLabel}
                    </option>
                  ))}
                </select>
              </div>
              <div className="md:col-span-3">
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  SKU Eksternal Marketplace
                </label>
                <input
                  type="text"
                  required
                  value={newExternalSku}
                  onChange={(e) => setNewExternalSku(e.target.value)}
                  placeholder="Contoh: SHP-PROMO-LMP01"
                  className="w-full px-2.5 py-2 font-mono rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                />
              </div>
              <div className="md:col-span-3">
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Produk Master Dropship OS
                </label>
                <select
                  value={newProductId || bizProducts[0]?.id || ''}
                  onChange={(e) => setNewProductId(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                >
                  {bizProducts.map((p) => (
                    <option key={p.id} value={p.id}>
                      [{p.sku}] {p.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="md:col-span-1">
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Markup %
                </label>
                <input
                  type="number"
                  step="0.5"
                  value={newMarkupPct}
                  onChange={(e) => setNewMarkupPct(Number(e.target.value) || 0)}
                  className="w-full px-2 py-2 font-mono rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                />
              </div>
              <div className="md:col-span-2">
                <Button type="submit" size="sm" className="w-full">
                  <Plus className="w-3.5 h-3.5" />
                  <span>Simpan SKU</span>
                </Button>
              </div>
            </form>
          </Surface>

          {/* Saved Mappings Table */}
          <Surface className="overflow-hidden">
            {bizMappings.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  title="Belum Ada Pemetaan SKU Khusus"
                  description="SKU yang identik dengan SKU master otomatis cocok. Tambahkan pemetaan di atas jika toko marketplace memakai kode SKU promo atau bundling berbeda."
                />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 text-[11px] text-slate-500">
                      <th className="py-2.5 px-3">Marketplace</th>
                      <th className="py-2.5 px-3">SKU Marketplace</th>
                      <th className="py-2.5 px-3">Produk Master</th>
                      <th className="py-2.5 px-3 text-right">Markup Harga</th>
                      <th className="py-2.5 px-3 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {bizMappings.map((m) => {
                      const prod = bizProducts.find((p) => p.id === m.localProductId);
                      return (
                        <tr key={m.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                          <td className="py-2.5 px-3 font-semibold">
                            {MARKETPLACE_PROVIDER_META[m.provider].shortLabel}
                          </td>
                          <td className="py-2.5 px-3 font-mono font-semibold text-blue-600 dark:text-blue-400">
                            {m.externalSku}
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="font-medium text-slate-900 dark:text-white flex items-center gap-1.5">
                              <Link2 className="w-3 h-3 text-emerald-500" />
                              <span>{prod ? `[${prod.sku}] ${prod.name}` : m.localProductId}</span>
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                            {m.fixedPriceOverride
                              ? formatIDR(m.fixedPriceOverride)
                              : `${m.priceMarkupPercent >= 0 ? '+' : ''}${m.priceMarkupPercent}%`}
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => deleteMarketplaceSkuMapping(m.id)}
                            >
                              <Trash2 className="w-3.5 h-3.5 text-rose-500" />
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Surface>
        </div>
      )}
    </div>
  );
}
