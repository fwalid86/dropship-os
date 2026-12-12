import { useEffect, useState } from 'react';
import { Check, Download, MessageCircle, Plus, RefreshCw } from 'lucide-react';
import { useAppStore } from '../stores/useAppStore';
import { DEFAULT_COMMUNICATION_CONFIG } from '../utils/communicationTemplates';
import { POSTGRES_SCHEMA_BLUEPRINT, repository } from '../services/repository';
import { Button, ConfirmDialog, SectionHeader, Surface } from '../components/ui/Primitives';

export function SettingsPage() {
  const activeBusinessId = useAppStore((s) => s.activeBusinessId);
  const businesses = useAppStore((s) => s.businesses);
  const orders = useAppStore((s) => s.orders);
  const products = useAppStore((s) => s.products);
  const theme = useAppStore((s) => s.theme);
  const setTheme = useAppStore((s) => s.setTheme);
  const setActiveBusinessId = useAppStore((s) => s.setActiveBusinessId);
  const setCreateBusinessOpen = useAppStore((s) => s.setCreateBusinessOpen);
  const setActivePage = useAppStore((s) => s.setActivePage);
  const communicationConfig =
    useAppStore((s) => s.communicationConfig) || DEFAULT_COMMUNICATION_CONFIG;
  const updateBusinessSettings = useAppStore((s) => s.updateBusinessSettings);
  const resetDemoData = useAppStore((s) => s.resetDemoData);

  const activeBiz = businesses.find((b) => b.id === activeBusinessId) || businesses[0];

  const [bizName, setBizName] = useState(activeBiz.name);
  const [bizCity, setBizCity] = useState(activeBiz.city);
  const [taxRate, setTaxRate] = useState(activeBiz.taxRatePercent);
  const [adAlloc, setAdAlloc] = useState(activeBiz.defaultAdAllocationPercent);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);

  useEffect(() => {
    setBizName(activeBiz.name);
    setBizCity(activeBiz.city);
    setTaxRate(activeBiz.taxRatePercent);
    setAdAlloc(activeBiz.defaultAdAllocationPercent);
  }, [activeBiz]);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    updateBusinessSettings({
      name: bizName.trim(),
      city: bizCity.trim(),
      taxRatePercent: Number(taxRate),
      defaultAdAllocationPercent: Number(adAlloc),
    });
  };

  const handleExportBackup = () => {
    const data = repository.load();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'dropship-os-backup.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5 max-w-4xl">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">
          Pengaturan Sistem & Penyimpanan
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Kelola daftar unit bisnis, konfigurasi profil usaha aktif, tema tampilan, serta manajemen data demo lokal.
        </p>
      </div>

      {/* Registered Business Units */}
      <Surface className="p-4 space-y-3">
        <SectionHeader
          title="Unit Bisnis Terdaftar"
          subtitle={`${businesses.length} unit bisnis aktif di workspace Anda.`}
          action={
            <Button size="sm" onClick={() => setCreateBusinessOpen(true)}>
              <Plus className="w-3.5 h-3.5" />
              <span>Tambah Unit Bisnis</span>
            </Button>
          }
        />
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {businesses.map((biz) => {
            const isActive = biz.id === activeBiz.id;
            const bizOrderCount = orders.filter((o) => o.businessId === biz.id).length;
            const bizProductCount = products.filter((p) => p.businessId === biz.id).length;
            return (
              <div
                key={biz.id}
                className="py-3 first:pt-1 last:pb-1 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {biz.name}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {biz.legalName} · {biz.city} · {bizProductCount} produk · {bizOrderCount} pesanan
                  </div>
                </div>
                <div className="shrink-0">
                  {isActive ? (
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 dark:text-blue-400 px-2.5 py-1.5">
                      <Check className="w-3.5 h-3.5" />
                      <span>Sedang Aktif</span>
                    </span>
                  ) : (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => setActiveBusinessId(biz.id)}
                      aria-label={`Aktifkan unit ${biz.name}`}
                    >
                      Aktifkan Unit
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </Surface>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Business Profile */}
        <Surface className="p-4 space-y-3">
          <SectionHeader
            title="Profil Bisnis & Lokalisasi"
            subtitle={`Mengedit: ${activeBiz.name}`}
          />
          <form onSubmit={handleSave} className="space-y-3 text-xs">
            <div>
              <label htmlFor="settings-biz-name" className="block font-medium mb-1">
                Nama Toko / Usaha
              </label>
              <input
                id="settings-biz-name"
                type="text"
                value={bizName}
                onChange={(e) => setBizName(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
              />
            </div>
            <div>
              <label htmlFor="settings-biz-city" className="block font-medium mb-1">
                Kota Operasional
              </label>
              <input
                id="settings-biz-city"
                type="text"
                value={bizCity}
                onChange={(e) => setBizCity(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="settings-tax-rate" className="block font-medium mb-1">
                  Tarif Pajak UMKM (%)
                </label>
                <input
                  id="settings-tax-rate"
                  type="number"
                  step="0.1"
                  value={taxRate}
                  onChange={(e) => setTaxRate(Number(e.target.value))}
                  className="w-full px-3 py-2 font-mono rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                />
              </div>
              <div>
                <label htmlFor="settings-ad-alloc" className="block font-medium mb-1">
                  Alokasi Iklan Default (%)
                </label>
                <input
                  id="settings-ad-alloc"
                  type="number"
                  step="0.5"
                  value={adAlloc}
                  onChange={(e) => setAdAlloc(Number(e.target.value))}
                  className="w-full px-3 py-2 font-mono rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                />
              </div>
            </div>
            <div className="text-[11px] text-slate-400">
              Mata uang: IDR (Rupiah) · Zona Waktu: Asia/Jakarta (WIB) · Bahasa: Indonesia
            </div>
            <Button type="submit" size="sm">
              Simpan Profil Bisnis
            </Button>
          </form>
        </Surface>

        {/* Appearance */}
        <Surface className="p-4 space-y-4 text-xs">
          <SectionHeader title="Tampilan Antarmuka" />
          <div className="space-y-2">
            <div className="font-medium">Tema Antarmuka</div>
            <div className="flex gap-2">
              <Button
                size="sm"
                variant={theme === 'dark' ? 'primary' : 'secondary'}
                onClick={() => setTheme('dark')}
              >
                Gelap (Navy Slate)
              </Button>
              <Button
                size="sm"
                variant={theme === 'light' ? 'primary' : 'secondary'}
                onClick={() => setTheme('light')}
              >
                Terang (Clean Light)
              </Button>
            </div>
          </div>

          <div className="space-y-1.5 pt-3 border-t border-slate-100 dark:border-slate-800 text-slate-500 dark:text-slate-400">
            <div className="font-medium text-slate-700 dark:text-slate-200">
              Urutan Operasional Harian Toko
            </div>
            <p className="leading-relaxed">
              1. Pesanan Masuk → 2. Cek Bayar &amp; COD → 3. Pesan ke Supplier (PO) &amp; Input Resi → 4. Lacak Pengiriman hingga selesai.
            </p>
          </div>
        </Surface>
      </div>

      {/* Centralized Communication Gateway Summary */}
      <Surface className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
        <div>
          <div className="font-semibold text-sm text-slate-900 dark:text-white flex items-center gap-2">
            <MessageCircle className="w-4 h-4 text-emerald-500" />
            <span>Gateway Komunikasi WhatsApp & Multi-Channel</span>
          </div>
          <p className="text-slate-500 dark:text-slate-400 mt-0.5">
            Provider aktif:{' '}
            <strong className="text-slate-800 dark:text-slate-200">
              {communicationConfig.activeWhatsappProvider === 'fonnte'
                ? 'Fonnte WA Gateway'
                : 'WhatsApp Business Cloud API'}
            </strong>{' '}
            · Mendukung komunikasi 2 arah Pembeli & Supplier serta kesiapan ekspansi channel lain.
          </p>
        </div>
        <Button size="sm" variant="secondary" onClick={() => setActivePage('inbox')}>
          Kelola Gateway & Channel
        </Button>
      </Surface>

      {/* Persistence & Reset Demo */}
      <Surface className="p-4 space-y-3 text-xs">
        <SectionHeader
          title="Penyimpanan Data &amp; Reset Data Contoh"
          subtitle="Simpan cadangan data operasional toko dalam format JSON atau kembalikan data contoh awal."
        />
        <details className="rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3">
          <summary className="cursor-pointer font-medium text-slate-700 dark:text-slate-300 select-none">
            Lihat Skema Teknis Database (Untuk Integrasi Developer)
          </summary>
          <pre className="mt-3 pt-3 border-t border-slate-200 dark:border-slate-800 font-mono text-[11px] text-slate-500 overflow-x-auto">
            {POSTGRES_SCHEMA_BLUEPRINT.trim()}
          </pre>
        </details>
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <Button size="sm" variant="secondary" onClick={handleExportBackup}>
            <Download className="w-3.5 h-3.5" />
            <span>Unduh Cadangan JSON</span>
          </Button>
          <Button size="sm" variant="danger" onClick={() => setResetConfirmOpen(true)}>
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Reset Data Demo Awal</span>
          </Button>
        </div>
      </Surface>

      <ConfirmDialog
        open={resetConfirmOpen}
        onClose={() => setResetConfirmOpen(false)}
        onConfirm={resetDemoData}
        title="Reset Seluruh Data Demo?"
        message="Tindakan ini akan menghapus perubahan lokal Anda dan mengembalikan 16 produk, 6 supplier, 32 pelanggan, 45 pesanan, dan progres XP ke kondisi demo awal."
        confirmLabel="Ya, Reset Data Demo"
        danger
      />
    </div>
  );
}
