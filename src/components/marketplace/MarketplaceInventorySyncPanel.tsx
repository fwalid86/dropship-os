import { useMemo, useState } from 'react';
import { CheckCircle2, RefreshCw, Send, SlidersHorizontal } from 'lucide-react';
import { useAppStore } from '../../stores/useAppStore';
import type { MarketplaceProviderId, Product } from '../../types/domain';
import { syncMarketplaceInventory } from '../../utils/marketplaceApiClient';
import {
  calculateMarketplaceChannelPrice,
  MARKETPLACE_PROVIDER_LIST,
  MARKETPLACE_PROVIDER_META,
} from '../../utils/marketplaceSync';
import { formatIDR } from '../../utils/formatters';
import { Button, EmptyState, Surface } from '../ui/Primitives';

export function MarketplaceInventorySyncPanel() {
  const activeBusinessId = useAppStore((s) => s.activeBusinessId);
  const products = useAppStore((s) => s.products);
  const marketplaceSkuMappings = useAppStore((s) => s.marketplaceSkuMappings) || [];
  const marketplaceConnections = useAppStore((s) => s.marketplaceConnections);
  const appendMarketplaceSyncLog = useAppStore((s) => s.appendMarketplaceSyncLog);
  const pushToast = useAppStore((s) => s.pushToast);

  const [selectedProviders, setSelectedProviders] = useState<MarketplaceProviderId[]>([
    'shopee',
    'tiktok_shop',
    'tokopedia_shop',
    'lazada',
    'blibli',
  ]);
  const [defaultMarkupByProvider, setDefaultMarkupByProvider] = useState<
    Record<MarketplaceProviderId, number>
  >({
    shopee: 5,
    tiktok_shop: 4,
    tokopedia_shop: 4,
    tokopedia_legacy: 3,
    lazada: 5,
    blibli: 6,
  });
  const [syncingKey, setSyncingKey] = useState<string | null>(null);
  const [lastSyncByProduct, setLastSyncByProduct] = useState<Record<string, string>>({});

  const bizProducts = useMemo(
    () => products.filter((p) => p.businessId === activeBusinessId && p.status === 'ACTIVE'),
    [products, activeBusinessId]
  );

  const bizMappings = useMemo(
    () => marketplaceSkuMappings.filter((m) => m.businessId === activeBusinessId),
    [marketplaceSkuMappings, activeBusinessId]
  );

  const toggleProvider = (pid: MarketplaceProviderId) => {
    setSelectedProviders((prev) =>
      prev.includes(pid) ? prev.filter((x) => x !== pid) : [...prev, pid]
    );
  };

  const getChannelPriceAndSku = (prod: Product, provider: MarketplaceProviderId) => {
    const explicit = bizMappings.find(
      (m) => m.provider === provider && m.localProductId === prod.id
    );
    const channelPrice = calculateMarketplaceChannelPrice(
      prod.sellingPrice,
      explicit || { priceMarkupPercent: defaultMarkupByProvider[provider] || 0 }
    );
    return {
      externalSku: explicit?.externalSku || prod.sku,
      externalProductId: explicit?.externalProductId,
      externalVariantId: explicit?.externalVariantId,
      channelPrice,
      hasExplicitMapping: Boolean(explicit),
    };
  };

  const getProductTotalStock = (prod: Product) => {
    const variantSum = prod.variants.reduce((sum, v) => sum + (v.supplierStock || 0), 0);
    if (variantSum > 0) return variantSum;
    return prod.supplierLinks[0]?.stockAvailable ?? 0;
  };

  const pushProductsToSelectedMarketplaces = async (targetProducts: Product[], keyLabel: string) => {
    if (selectedProviders.length === 0) {
      pushToast({
        title: 'Pilih Minimal 1 Marketplace Tujuan',
        description: 'Centang marketplace yang ingin menerima pembaruan stok dan harga.',
        variant: 'warning',
      });
      return;
    }
    if (targetProducts.length === 0) return;

    setSyncingKey(keyLabel);
    let totalSynced = 0;
    let totalFailed = 0;
    const syncedProviders: string[] = [];

    try {
      for (const pid of selectedProviders) {
        const payload = targetProducts.map((prod) => {
          const info = getChannelPriceAndSku(prod, pid);
          return {
            localProductId: prod.id,
            localSku: prod.sku,
            externalSku: info.externalSku,
            sku: info.externalSku,
            productName: prod.name,
            externalProductId: info.externalProductId,
            externalVariantId: info.externalVariantId,
            stock: getProductTotalStock(prod),
            price: info.channelPrice,
          };
        });

        try {
          const res = await syncMarketplaceInventory(pid, payload);
          totalSynced += res.syncedCount;
          totalFailed += res.failedCount;
          syncedProviders.push(MARKETPLACE_PROVIDER_META[pid].shortLabel);
          appendMarketplaceSyncLog({
            provider: pid,
            action: 'SYNC_INVENTORY',
            mode: res.mode,
            ok: res.ok,
            summary: `${res.syncedCount} SKU disinkronkan (${res.detail})`,
          });
        } catch (err) {
          totalFailed += payload.length;
          appendMarketplaceSyncLog({
            provider: pid,
            action: 'SYNC_INVENTORY',
            mode: 'SANDBOX',
            ok: false,
            summary: err instanceof Error ? err.message : 'Gagal sinkronisasi stok/harga',
          });
        }
      }

      const nowStr = new Date().toLocaleTimeString('id-ID', {
        hour: '2-digit',
        minute: '2-digit',
      });
      setLastSyncByProduct((prev) => {
        const next = { ...prev };
        for (const p of targetProducts) {
          next[p.id] = `${syncedProviders.length} kanal · ${nowStr}`;
        }
        return next;
      });

      pushToast({
        title: `Sinkronisasi Stok & Harga Selesai`,
        description: `${totalSynced} pembaruan berhasil ke ${syncedProviders.join(', ')}${
          totalFailed > 0 ? ` (${totalFailed} gagal)` : ''
        }.`,
        variant: totalFailed > 0 ? 'warning' : 'success',
      });
    } finally {
      setSyncingKey(null);
    }
  };

  return (
    <div className="space-y-4" data-testid="marketplace-inventory-sync-panel">
      {/* Target Marketplaces & Markup Rule Strip */}
      <Surface className="p-4 space-y-3.5 text-xs">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div>
            <div className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <SlidersHorizontal className="w-4 h-4 text-blue-500" />
              <span>Matriks Sinkronisasi Stok &amp; Harga ke 5 Marketplace</span>
            </div>
            <p className="text-slate-500 dark:text-slate-400 mt-0.5">
              Dorong stok supplier dan harga jual (otomatis ditambah markup komisi kanal) ke seluruh marketplace terpilih dalam satu klik.
            </p>
          </div>
          <Button
            size="sm"
            data-testid="btn-sync-all-inventory"
            disabled={syncingKey !== null || bizProducts.length === 0}
            onClick={() => void pushProductsToSelectedMarketplaces(bizProducts, 'ALL')}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncingKey === 'ALL' ? 'animate-spin' : ''}`} />
            <span>
              {syncingKey === 'ALL'
                ? 'Menyinkronkan Semua...'
                : `Sinkronkan Semua (${bizProducts.length} SKU)`}
            </span>
          </Button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-2.5 pt-2 border-t border-slate-200/80 dark:border-slate-800">
          {MARKETPLACE_PROVIDER_LIST.map((pid) => {
            const meta = MARKETPLACE_PROVIDER_META[pid];
            const conn = marketplaceConnections.find((c) => c.providerId === pid);
            const checked = selectedProviders.includes(pid);
            return (
              <div
                key={pid}
                className={`p-2.5 rounded-lg border transition-colors space-y-2 ${
                  checked
                    ? 'bg-blue-50/70 dark:bg-blue-950/30 border-blue-500/60'
                    : 'bg-slate-50 dark:bg-slate-900/60 border-slate-200 dark:border-slate-800'
                }`}
              >
                <label className="flex items-center justify-between gap-1.5 cursor-pointer">
                  <span className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white truncate">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleProvider(pid)}
                      className="rounded border-slate-300 text-blue-600"
                    />
                    <span className="truncate">{meta.shortLabel}</span>
                  </span>
                  <span
                    className={`w-2 h-2 rounded-full shrink-0 ${
                      conn?.connected ? 'bg-emerald-500' : 'bg-slate-400'
                    }`}
                  />
                </label>
                <div className="flex items-center justify-between gap-1 text-[11px]">
                  <span className="text-slate-500">Markup %</span>
                  <input
                    type="number"
                    step="0.5"
                    value={defaultMarkupByProvider[pid]}
                    onChange={(e) =>
                      setDefaultMarkupByProvider((prev) => ({
                        ...prev,
                        [pid]: Number(e.target.value) || 0,
                      }))
                    }
                    className="w-16 px-1.5 py-0.5 text-right font-mono rounded bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700"
                  />
                </div>
              </div>
            );
          })}
        </div>
      </Surface>

      {/* SKU Matrix Table */}
      <Surface className="overflow-hidden">
        {bizProducts.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title="Belum Ada Produk Aktif"
              description="Aktifkan produk di katalog untuk mulai menyinkronkan stok dan harga ke marketplace."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 text-[11px] text-slate-500">
                  <th className="py-2.5 px-4">SKU &amp; Produk Master</th>
                  <th className="py-2.5 px-3 text-right">Stok Master</th>
                  <th className="py-2.5 px-3 text-right">Harga Dasar</th>
                  {selectedProviders.map((pid) => (
                    <th key={pid} className="py-2.5 px-3 text-right whitespace-nowrap">
                      Harga {MARKETPLACE_PROVIDER_META[pid].shortLabel}
                    </th>
                  ))}
                  <th className="py-2.5 px-4 text-right">Sinkron</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {bizProducts.map((prod) => {
                  const stock = getProductTotalStock(prod);
                  const syncedLabel = lastSyncByProduct[prod.id];
                  return (
                    <tr key={prod.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 px-4">
                        <div className="font-semibold text-slate-900 dark:text-white">
                          {prod.name}
                        </div>
                        <div className="font-mono text-[11px] text-slate-400">
                          {prod.sku} · {prod.variants.length} varian
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-semibold tabular-nums">
                        <span
                          className={
                            stock <= 15
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-slate-800 dark:text-slate-200'
                          }
                        >
                          {stock}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        {formatIDR(prod.sellingPrice)}
                      </td>
                      {selectedProviders.map((pid) => {
                        const info = getChannelPriceAndSku(prod, pid);
                        return (
                          <td
                            key={pid}
                            className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap"
                          >
                            <div className="font-semibold text-slate-900 dark:text-slate-100">
                              {formatIDR(info.channelPrice)}
                            </div>
                            {info.hasExplicitMapping && (
                              <div className="text-[10px] text-blue-600 dark:text-blue-400">
                                {info.externalSku}
                              </div>
                            )}
                          </td>
                        );
                      })}
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex flex-col items-end gap-1">
                          <Button
                            size="sm"
                            variant="secondary"
                            disabled={syncingKey !== null}
                            onClick={() => void pushProductsToSelectedMarketplaces([prod], prod.id)}
                          >
                            <Send className="w-3 h-3" />
                            <span>{syncingKey === prod.id ? 'Sync...' : 'Push API'}</span>
                          </Button>
                          {syncedLabel && (
                            <span className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1">
                              <CheckCircle2 className="w-3 h-3" />
                              <span>{syncedLabel}</span>
                            </span>
                          )}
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
    </div>
  );
}
