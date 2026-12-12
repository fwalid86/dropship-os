import { useState } from 'react';
import { Download, RefreshCw } from 'lucide-react';
import { useAppStore } from '../stores/useAppStore';
import { POSTGRES_SCHEMA_BLUEPRINT, repository } from '../services/repository';
import { Button, ConfirmDialog, SectionHeader, Surface } from '../components/ui/Primitives';

export function SettingsPage() {
  const activeBusinessId = useAppStore((s) => s.activeBusinessId);
  const businesses = useAppStore((s) => s.businesses);
  const theme = useAppStore((s) => s.theme);
  const setTheme = useAppStore((s) => s.setTheme);
  const updateBusinessSettings = useAppStore((s) => s.updateBusinessSettings);
  const resetDemoData = useAppStore((s) => s.resetDemoData);

  const activeBiz = businesses.find((b) => b.id === activeBusinessId) || businesses[0];

  const [bizName, setBizName] = useState(activeBiz.name);
  const [bizCity, setBizCity] = useState(activeBiz.city);
  const [taxRate, setTaxRate] = useState(activeBiz.taxRatePercent);
  const [adAlloc, setAdAlloc] = useState(activeBiz.defaultAdAllocationPercent);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);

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
          Konfigurasi profil bisnis Indonesia, tema tampilan, serta manajemen data demo lokal.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Business Profile */}
        <Surface className="p-4 space-y-3">
          <SectionHeader title="Profil Bisnis & Lokalisasi" />
          <form onSubmit={handleSave} className="space-y-3 text-xs">
            <div>
              <label className="block font-medium mb-1">Nama Toko / Usaha</label>
              <input
                type="text"
                value={bizName}
                onChange={(e) => setBizName(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Kota Operasional</label>
              <input
                type="text"
                value={bizCity}
                onChange={(e) => setBizCity(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-medium mb-1">Tarif Pajak UMKM (%)</label>
                <input
                  type="number"
                  step="0.1"
                  value={taxRate}
                  onChange={(e) => setTaxRate(Number(e.target.value))}
                  className="w-full px-3 py-2 font-mono rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Alokasi Iklan Default (%)</label>
                <input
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
              Mode Operasional Control Tower
            </div>
            <p className="leading-relaxed">
              Visualisasi 3D telah digantikan oleh Control Tower 2D dan Peta Pengiriman Indonesia yang ringan tanpa beban GPU.
            </p>
          </div>
        </Surface>
      </div>

      {/* Persistence & Reset Demo */}
      <Surface className="p-4 space-y-3 text-xs">
        <SectionHeader
          title="Arsitektur Penyimpanan & Reset Data Demo"
          subtitle={`Mode penyimpanan aktif: ${repository.mode} (Siap dimigrasi ke Supabase / PostgreSQL)`}
        />
        <pre className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 font-mono text-[11px] text-slate-500 overflow-x-auto">
          {POSTGRES_SCHEMA_BLUEPRINT.trim()}
        </pre>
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
