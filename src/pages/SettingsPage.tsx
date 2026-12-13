import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Cloud,
  Download,
  Lock,
  LogIn,
  LogOut,
  MessageCircle,
  Plus,
  RefreshCw,
  Upload,
} from 'lucide-react';
import { useAppStore } from '../stores/useAppStore';
import { requestConfirm } from '../stores/useConfirmStore';
import { DropshipStateData, TeamRole } from '../types/domain';
import { DEFAULT_COMMUNICATION_CONFIG } from '../utils/communicationTemplates';
import { validateAndParseBackupJson } from '../utils/backupSchema';
import { getRolePermissions } from '../utils/rbac';
import { POSTGRES_SCHEMA_BLUEPRINT, repository } from '../services/repository';
import { signInWithGooglePopup, signOutFirebase } from '../lib/firebase';
import { Button, ConfirmDialog, SectionHeader, Surface } from '../components/ui/Primitives';

const SETTINGS_ROLE_OPTIONS: TeamRole[] = [
  'Owner',
  'Finance Officer',
  'Operations Lead',
  'CS & Order Admin',
  'Marketing Specialist',
];

export function SettingsPage() {
  const activeBusinessId = useAppStore((s) => s.activeBusinessId);
  const businesses = useAppStore((s) => s.businesses);
  const orders = useAppStore((s) => s.orders);
  const products = useAppStore((s) => s.products);
  const theme = useAppStore((s) => s.theme);
  const uxMode = useAppStore((s) => s.uxMode);
  const activeRole = useAppStore((s) => s.activeRole);
  const switchActiveRole = useAppStore((s) => s.switchActiveRole);
  const firebaseUserInfo = useAppStore((s) => s.firebaseUserInfo);
  const firebaseWorkspaceId = useAppStore((s) => s.firebaseWorkspaceId);
  const firebaseSyncStatus = useAppStore((s) => s.firebaseSyncStatus);
  const firebaseLastSyncedAt = useAppStore((s) => s.firebaseLastSyncedAt);
  const setTheme = useAppStore((s) => s.setTheme);
  const setUxMode = useAppStore((s) => s.setUxMode);
  const setActiveBusinessId = useAppStore((s) => s.setActiveBusinessId);
  const setCreateBusinessOpen = useAppStore((s) => s.setCreateBusinessOpen);
  const setActivePage = useAppStore((s) => s.setActivePage);
  const communicationConfig =
    useAppStore((s) => s.communicationConfig) || DEFAULT_COMMUNICATION_CONFIG;
  const updateBusinessSettings = useAppStore((s) => s.updateBusinessSettings);
  const restoreBackupData = useAppStore((s) => s.restoreBackupData);
  const resetDemoData = useAppStore((s) => s.resetDemoData);
  const pushToast = useAppStore((s) => s.pushToast);

  const perms = getRolePermissions(activeRole);
  const activeBiz = businesses.find((b) => b.id === activeBusinessId) || businesses[0];

  const [bizName, setBizName] = useState(activeBiz.name);
  const [bizCity, setBizCity] = useState(activeBiz.city);
  const [taxRate, setTaxRate] = useState(activeBiz.taxRatePercent);
  const [adAlloc, setAdAlloc] = useState(activeBiz.defaultAdAllocationPercent);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const [pendingBackup, setPendingBackup] = useState<{
    data: DropshipStateData;
    summary: string;
  } | null>(null);
  const [authLoading, setAuthLoading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setBizName(activeBiz.name);
    setBizCity(activeBiz.city);
    setTaxRate(activeBiz.taxRatePercent);
    setAdAlloc(activeBiz.defaultAdAllocationPercent);
  }, [activeBiz]);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const nextName = bizName.trim();
    const nextCity = bizCity.trim();
    const nextTax = Number(taxRate);
    const nextAd = Number(adAlloc);
    if (!nextName || !nextCity) return;
    requestConfirm({
      title: 'Simpan Profil Bisnis?',
      message: `Perubahan profil "${nextName}" (${nextCity}, pajak ${nextTax}%, alokasi iklan ${nextAd}%) akan langsung diperbarui.`,
      confirmLabel: 'Ya, Simpan Profil',
      onConfirm: () => {
        updateBusinessSettings({
          name: nextName,
          city: nextCity,
          taxRatePercent: nextTax,
          defaultAdAllocationPercent: nextAd,
        });
      },
    });
  };

  const handleExportBackup = () => {
    const data = repository.load();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `dropship-os-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSelectBackupFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = validateAndParseBackupJson(text);
      if (!parsed.ok) {
        pushToast({
          title: 'File Cadangan Tidak Valid',
          description: parsed.error,
          variant: 'error',
        });
        return;
      }
      setPendingBackup({
        data: parsed.data,
        summary: `${parsed.summary.businesses} bisnis · ${parsed.summary.products} produk · ${parsed.summary.orders} pesanan · ${parsed.summary.customers} pelanggan`,
      });
    } catch {
      pushToast({
        title: 'Gagal Membaca File JSON',
        description: 'Pastikan file berformat JSON UTF-8 yang valid.',
        variant: 'error',
      });
    }
  };

  const handleGoogleSignIn = async () => {
    setAuthLoading(true);
    try {
      await signInWithGooglePopup();
      pushToast({
        title: 'Login Google Berhasil',
        description: 'Menyinkronkan workspace toko Anda dengan Cloud Firestore...',
        variant: 'success',
      });
    } catch (err) {
      pushToast({
        title: 'Login Google Dibatalkan / Gagal',
        description: err instanceof Error ? err.message : 'Periksa popup browser Anda.',
        variant: 'warning',
      });
    } finally {
      setAuthLoading(false);
    }
  };

  const handleGoogleSignOut = () => {
    requestConfirm({
      title: 'Keluar dari Akun Cloud?',
      message: 'Sinkronisasi Cloud Firestore akan dihentikan sementara dan aplikasi kembali memakai penyimpanan lokal browser.',
      confirmLabel: 'Ya, Keluar Cloud',
      danger: true,
      onConfirm: async () => {
        await signOutFirebase();
        pushToast({
          title: 'Keluar dari Akun Cloud',
          description: 'Aplikasi kembali berjalan menggunakan penyimpanan lokal browser.',
          variant: 'info',
        });
      },
    });
  };

  return (
    <div className="space-y-5 max-w-4xl">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-white">
          Pengaturan Sistem &amp; Penyimpanan
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Kelola sinkronisasi Cloud Firestore multi-perangkat, cadangan &amp; pemulihan JSON, unit bisnis, dan tema aplikasi.
        </p>
      </div>

      {/* Cloud Database & Multi-Device Sync (Firebase Firestore + Google Auth) */}
      <Surface className="p-4 space-y-3 text-xs">
        <SectionHeader
          title="Database Cloud &amp; Sinkronisasi Multi-Perangkat"
          subtitle="Masuk dengan akun Google untuk menyimpan data operasional secara persisten ke Cloud Firestore dan berbagi akses antar perangkat/tim."
          action={
            firebaseUserInfo ? (
              <Button size="sm" variant="secondary" onClick={() => void handleGoogleSignOut()}>
                <LogOut className="w-3.5 h-3.5" />
                <span>Keluar Cloud</span>
              </Button>
            ) : (
              <Button size="sm" disabled={authLoading} onClick={() => void handleGoogleSignIn()}>
                <LogIn className="w-3.5 h-3.5" />
                <span>{authLoading ? 'Menghubungkan...' : 'Masuk dengan Google'}</span>
              </Button>
            )
          }
        />

        <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <Cloud
              className={`w-4 h-4 shrink-0 ${
                firebaseSyncStatus === 'SYNCED'
                  ? 'text-emerald-500'
                  : firebaseSyncStatus === 'SYNCING'
                    ? 'text-blue-500'
                    : firebaseSyncStatus === 'ERROR'
                      ? 'text-rose-500'
                      : 'text-slate-400'
              }`}
            />
            <div>
              <div className="font-semibold text-slate-900 dark:text-slate-100">
                {firebaseUserInfo
                  ? `${firebaseUserInfo.displayName} (${firebaseUserInfo.email})`
                  : 'Mode Lokal Browser (Belum Login Cloud)'}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                {firebaseUserInfo
                  ? `Workspace: ${firebaseWorkspaceId || '-'} · Status: ${firebaseSyncStatus}${
                      firebaseLastSyncedAt ? ` · Terakhir sinkron ${firebaseLastSyncedAt.slice(11, 19)}` : ''
                    }`
                  : 'Data tersimpan aman di perangkat ini; masuk dengan Google untuk sinkronisasi real-time antar perangkat.'}
              </div>
            </div>
          </div>
          <span className="font-mono text-[11px] px-2 py-1 rounded bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
            {firebaseSyncStatus}
          </span>
        </div>
      </Surface>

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
                      onClick={() =>
                        requestConfirm({
                          title: `Aktifkan Unit "${biz.name}"?`,
                          message: `Konteks aktif aplikasi akan dialihkan ke unit bisnis ${biz.name} (${biz.city}).`,
                          confirmLabel: 'Ya, Aktifkan Unit',
                          onConfirm: () => setActiveBusinessId(biz.id),
                        })
                      }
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
            title="Profil Bisnis &amp; Lokalisasi"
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

        {/* Appearance, UX Mode & Role */}
        <Surface className="p-4 space-y-4 text-xs">
          <SectionHeader title="Tampilan &amp; Peran Operator" />
          <div className="space-y-2">
            <div className="font-medium">Mode Tampilan Menu</div>
            <div className="flex gap-2">
              <Button
                size="sm"
                variant={uxMode === 'simple' ? 'primary' : 'secondary'}
                onClick={() => setUxMode('simple')}
              >
                Mode Simpel (Pemula)
              </Button>
              <Button
                size="sm"
                variant={uxMode === 'advanced' ? 'primary' : 'secondary'}
                onClick={() => setUxMode('advanced')}
              >
                Mode Lengkap (23 Modul)
              </Button>
            </div>
          </div>

          <div className="space-y-2 pt-3 border-t border-slate-100 dark:border-slate-800">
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

          <div className="space-y-1.5 pt-3 border-t border-slate-100 dark:border-slate-800">
            <label htmlFor="settings-role-select" className="block font-medium">
              Peran Operator Aktif
            </label>
            <select
              id="settings-role-select"
              value={activeRole}
              onChange={(e) => {
                const nextRole = e.target.value as TeamRole;
                if (nextRole === activeRole) return;
                requestConfirm({
                  title: `Ubah Peran ke ${nextRole}?`,
                  message: `Hak akses antarmuka dan otorisasi tindakan akan berubah mengikuti peran ${nextRole}.`,
                  confirmLabel: 'Ya, Ubah Peran',
                  onConfirm: () => switchActiveRole(nextRole),
                });
              }}
              className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs"
            >
              {SETTINGS_ROLE_OPTIONS.map((role) => (
                <option key={role} value={role}>
                  {role}
                </option>
              ))}
            </select>
            <p className="text-[11px] text-slate-400">
              Untuk dropshipper solo, gunakan peran Owner agar semua akses terbuka.
            </p>
          </div>
        </Surface>
      </div>

      {/* Centralized Communication Gateway Summary */}
      <Surface className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
        <div>
          <div className="font-semibold text-sm text-slate-900 dark:text-white flex items-center gap-2">
            <MessageCircle className="w-4 h-4 text-emerald-500" />
            <span>Gateway Komunikasi WhatsApp &amp; Multi-Channel</span>
          </div>
          <p className="text-slate-500 dark:text-slate-400 mt-0.5">
            Provider aktif:{' '}
            <strong className="text-slate-800 dark:text-slate-200">
              {communicationConfig.activeWhatsappProvider === 'fonnte'
                ? 'Fonnte WA Gateway'
                : 'WhatsApp Business Cloud API'}
            </strong>{' '}
            · Mendukung stream webhook real-time &amp; auto-parsing Agen AI.
          </p>
        </div>
        <Button size="sm" variant="secondary" onClick={() => setActivePage('inbox')}>
          Kelola Gateway &amp; Channel
        </Button>
      </Surface>

      {/* Persistence, JSON Backup/Restore & Reset Demo */}
      <Surface className="p-4 space-y-3 text-xs">
        <SectionHeader
          title="Cadangan JSON, Pemulihan &amp; Reset Data"
          subtitle="Unduh cadangan JSON, pulihkan dari file cadangan dengan validasi skema otomatis, atau reset ke data awal."
        />
        <details className="rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3">
          <summary className="cursor-pointer font-medium text-slate-700 dark:text-slate-300 select-none">
            Lihat Skema Teknis Database (Untuk Integrasi Developer)
          </summary>
          <pre className="mt-3 pt-3 border-t border-slate-200 dark:border-slate-800 font-mono text-[11px] text-slate-500 overflow-x-auto">
            {POSTGRES_SCHEMA_BLUEPRINT.trim()}
          </pre>
        </details>
        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          className="hidden"
          onChange={handleSelectBackupFile}
          data-testid="restore-backup-file-input"
        />
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="secondary" onClick={handleExportBackup}>
              <Download className="w-3.5 h-3.5" />
              <span>Unduh Cadangan JSON</span>
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={!perms.canRestoreBackup}
              onClick={() => fileInputRef.current?.click()}
              data-testid="btn-restore-backup"
            >
              {perms.canRestoreBackup ? (
                <Upload className="w-3.5 h-3.5" />
              ) : (
                <Lock className="w-3.5 h-3.5 text-amber-500" />
              )}
              <span>Pulihkan / Impor Cadangan JSON</span>
            </Button>
          </div>
          <Button size="sm" variant="danger" onClick={() => setResetConfirmOpen(true)}>
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Reset Data Demo Awal</span>
          </Button>
        </div>
        {!perms.canRestoreBackup && (
          <p className="text-[11px] text-amber-600 dark:text-amber-400">
            Pemulihan cadangan JSON dibatasi khusus peran Owner (peran aktif: {activeRole}).
          </p>
        )}
      </Surface>

      <ConfirmDialog
        open={Boolean(pendingBackup)}
        onClose={() => setPendingBackup(null)}
        onConfirm={() => {
          if (pendingBackup) {
            restoreBackupData(pendingBackup.data);
          }
        }}
        title="Pulihkan Data dari Cadangan JSON?"
        message={
          pendingBackup
            ? `File cadangan tervalidasi (${pendingBackup.summary}). Data lokal saat ini akan diganti dengan isi cadangan ini.`
            : ''
        }
        confirmLabel="Ya, Pulihkan Data"
      />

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
