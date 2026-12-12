import { useMemo, useState } from 'react';
import { Settings2, Store } from 'lucide-react';
import { useAppStore } from '../stores/useAppStore';
import { SalesChannel } from '../types/domain';
import { formatDateID, formatIDR } from '../utils/formatters';
import { Button, Modal, Surface } from '../components/ui/Primitives';

export function ChannelsPage() {
  const activeBusinessId = useAppStore((s) => s.activeBusinessId);
  const channels = useAppStore((s) => s.channels);
  const orders = useAppStore((s) => s.orders);
  const products = useAppStore((s) => s.products);
  const updateChannel = useAppStore((s) => s.updateChannel);
  const pushToast = useAppStore((s) => s.pushToast);

  const [editing, setEditing] = useState<SalesChannel | null>(null);
  const [storeName, setStoreName] = useState('');
  const [commissionPct, setCommissionPct] = useState(0);
  const [adminFee, setAdminFee] = useState(0);

  const bizChannels = useMemo(
    () => channels.filter((c) => c.businessId === activeBusinessId),
    [channels, activeBusinessId]
  );

  const bizOrders = useMemo(
    () => orders.filter((o) => o.businessId === activeBusinessId),
    [orders, activeBusinessId]
  );

  const activeProductsCount = useMemo(
    () => products.filter((p) => p.businessId === activeBusinessId && p.status === 'ACTIVE').length,
    [products, activeBusinessId]
  );

  const openEdit = (ch: SalesChannel) => {
    setEditing(ch);
    setStoreName(ch.storeName);
    setCommissionPct(ch.commissionPercent);
    setAdminFee(ch.adminFeeFlat);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    updateChannel(editing.id, {
      storeName: storeName.trim(),
      commissionPercent: Number(commissionPct),
      adminFeeFlat: Number(adminFee),
    });
    setEditing(null);
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">
          Kanal Penjualan & Adapter Integrasi
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Kelola toko marketplace, komisi platform, dan status adapter integrasi. Tidak ada sinkronisasi API palsu saat kredensial resmi belum ditautkan.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {bizChannels.map((ch) => {
          const chOrders = bizOrders.filter((o) => o.channelId === ch.id);
          const chRevenue = chOrders
            .filter((o) => o.fulfillmentStatus !== 'CANCELLED')
            .reduce((s, o) => s + o.subtotal - o.discount, 0);

          const statusText =
            ch.connectionStatus === 'DEMO_CONNECTED'
              ? 'Adapter Demo Lokal'
              : ch.connectionStatus === 'NEEDS_CREDENTIALS'
                ? 'Menunggu Kredensial API'
                : 'Terputus';
          const statusColor =
            ch.connectionStatus === 'DEMO_CONNECTED'
              ? 'text-blue-600 dark:text-blue-400'
              : 'text-amber-600 dark:text-amber-400';

          return (
            <Surface key={ch.id} className="p-4 flex flex-col justify-between gap-4">
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center">
                      <Store className="w-4 h-4 text-slate-600 dark:text-slate-300" />
                    </div>
                    <div>
                      <div className="text-sm font-bold">{ch.channelName}</div>
                      <div className="text-xs text-slate-500">{ch.storeName}</div>
                    </div>
                  </div>
                  <span className={`text-[11px] font-medium ${statusColor}`}>{statusText}</span>
                </div>

                <div className="grid grid-cols-3 gap-2 pt-2 text-xs border-t border-slate-100 dark:border-slate-800">
                  <div>
                    <div className="text-[11px] text-slate-400">Pesanan</div>
                    <div className="font-mono font-semibold">{chOrders.length}</div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-400">Omzet</div>
                    <div className="font-mono font-semibold">{formatIDR(chRevenue)}</div>
                  </div>
                  <div>
                    <div className="text-[11px] text-slate-400">Komisi</div>
                    <div className="font-mono font-semibold">{ch.commissionPercent}%</div>
                  </div>
                </div>

                <div className="text-[11px] text-slate-400">
                  Produk tertaut: {activeProductsCount} SKU · Biaya admin flat:{' '}
                  {formatIDR(ch.adminFeeFlat)}
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">{ch.notes}</p>
              </div>

              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
                <span className="text-[11px] text-slate-400 font-mono">
                  {ch.lastSyncAt ? `Demo: ${formatDateID(ch.lastSyncAt)}` : 'Belum terhubung'}
                </span>
                <div className="flex items-center gap-1.5">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() =>
                      pushToast({
                        title: `Integrasi ${ch.type} (Provider-Ready)`,
                        description:
                          'Menunggu kredensial Official Partner API. Tidak melakukan sinkronisasi palsu.',
                        variant: 'info',
                      })
                    }
                  >
                    Cek Koneksi
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => openEdit(ch)}>
                    <Settings2 className="w-3.5 h-3.5" />
                    <span>Atur Biaya</span>
                  </Button>
                </div>
              </div>
            </Surface>
          );
        })}
      </div>

      <Modal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={editing ? `Konfigurasi ${editing.channelName}` : ''}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleSave} className="space-y-3.5">
          <div>
            <label className="block text-xs font-medium mb-1">Nama Toko</label>
            <input
              type="text"
              required
              value={storeName}
              onChange={(e) => setStoreName(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Komisi Platform (%)</label>
              <input
                type="number"
                step="0.5"
                min={0}
                value={commissionPct}
                onChange={(e) => setCommissionPct(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Biaya Admin Flat (IDR)</label>
              <input
                type="number"
                min={0}
                value={adminFee}
                onChange={(e) => setAdminFee(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setEditing(null)}>
              Batal
            </Button>
            <Button type="submit">Simpan Pengaturan</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
