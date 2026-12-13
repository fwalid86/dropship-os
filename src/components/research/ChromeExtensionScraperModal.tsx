import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  ExternalLink,
  KeyRound,
  Puzzle,
  RefreshCw,
  Upload,
  Wifi,
} from 'lucide-react';
import { Button, Modal } from '../ui/Primitives';
import { apiFetch } from '../../utils/apiAuthFetch';
import { EXTENSION_SUPPORTED_MARKETPLACES } from '../../utils/extensionScraper';

interface ChromeExtensionScraperModalProps {
  open: boolean;
  onClose: () => void;
  onImportJson: (jsonText: string) => {
    createdCount: number;
    updatedCount: number;
    skippedCount: number;
  };
}

interface ExtensionPairingMeta {
  configured: boolean;
  source: 'ENV' | 'GENERATED' | 'NONE';
  tokenPreview: string | null;
  updatedAt: string | null;
  ingestEndpoint: string;
}

const MARKETPLACE_DIRECTORY = [
  { name: 'Shopee', url: 'https://shopee.co.id', scope: 'Pencarian & Detail Produk' },
  { name: 'Tokopedia', url: 'https://www.tokopedia.com', scope: 'Pencarian & Detail Produk' },
  { name: 'TikTok Shop', url: 'https://shop-id.tokopedia.com', scope: 'Pencarian & Detail Produk' },
  { name: 'Lazada', url: 'https://www.lazada.co.id', scope: 'Pencarian & Detail Produk' },
  { name: 'Blibli', url: 'https://www.blibli.com', scope: 'Pencarian & Detail Produk' },
] as const;

export function ChromeExtensionScraperModal({
  open,
  onClose,
  onImportJson,
}: ChromeExtensionScraperModalProps) {
  const [tab, setTab] = useState<'setup' | 'import'>('setup');
  const [pairing, setPairing] = useState<ExtensionPairingMeta | null>(null);
  const [freshToken, setFreshToken] = useState<string | null>(null);
  const [loadingPairing, setLoadingPairing] = useState(false);
  const [rotatingToken, setRotatingToken] = useState(false);
  const [extensionDetected, setExtensionDetected] = useState(false);
  const [copiedKey, setCopiedKey] = useState<'url' | 'token' | null>(null);
  const [jsonInput, setJsonInput] = useState('');
  const [importFeedback, setImportFeedback] = useState<string | null>(null);

  const serverOrigin =
    typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';

  const fetchPairingStatus = async () => {
    setLoadingPairing(true);
    try {
      const resp = await apiFetch('/api/research/extension-pairing');
      if (resp.ok) {
        const data = (await resp.json()) as ExtensionPairingMeta;
        setPairing(data);
      }
    } catch {
      // ignore offline
    } finally {
      setLoadingPairing(false);
    }
  };

  const pingExtension = () => {
    if (typeof window === 'undefined') return;
    window.postMessage(
      { source: 'DROPSHIP_OS_WEB', type: 'PING_EXTENSION' },
      window.location.origin
    );
  };

  useEffect(() => {
    if (!open) return;
    void fetchPairingStatus();
    pingExtension();

    const onMsg = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const d = event.data as { source?: string; type?: string } | undefined;
      if (d?.source === 'DROPSHIP_OS_EXTENSION' && d.type === 'PONG_EXTENSION') {
        setExtensionDetected(true);
      }
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, [open]);

  const handleRotateToken = async () => {
    setRotatingToken(true);
    try {
      const resp = await apiFetch('/api/research/extension-pairing/rotate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      const data = (await resp.json()) as {
        ok?: boolean;
        token?: string;
        tokenPreview?: string;
        updatedAt?: string;
      };
      if (resp.ok && data.token) {
        setFreshToken(data.token);
        setPairing((prev) => ({
          configured: true,
          source: 'GENERATED',
          tokenPreview: data.tokenPreview || null,
          updatedAt: data.updatedAt || new Date().toISOString(),
          ingestEndpoint: prev?.ingestEndpoint || `${serverOrigin}/api/research/extension-ingest`,
        }));
      }
    } finally {
      setRotatingToken(false);
    }
  };

  const handleCopy = (key: 'url' | 'token', text: string) => {
    if (!text) return;
    void navigator.clipboard?.writeText(text).then(() => {
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    });
  };

  const handleProcessJsonImport = () => {
    const res = onImportJson(jsonInput);
    if (res.createdCount > 0 || res.updatedCount > 0) {
      setImportFeedback(
        `Berhasil masuk ke Inbox Scrape: ${res.createdCount} baru, ${res.updatedCount} diperbarui${res.skippedCount ? `, ${res.skippedCount} dilewati` : ''}.`
      );
      setJsonInput('');
    } else {
      setImportFeedback(
        'Belum ada item valid yang terbaca. Pastikan Anda menyalin JSON langsung dari popup ekstensi.'
      );
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Chrome Extension Scraper Marketplace Indonesia"
      subtitle="Scrape produk dari halaman pencarian maupun halaman detail di 5 marketplace Indonesia langsung ke Inbox Riset Produk."
      maxWidth="max-w-3xl"
    >
      <div className="space-y-4 text-xs">
        {/* Tabs */}
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-2.5">
          <button
            type="button"
            onClick={() => setTab('setup')}
            className={`px-3 py-1.5 rounded-lg font-medium transition-colors cursor-pointer ${
              tab === 'setup'
                ? 'bg-blue-600 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            1. Pasang & Pairing Ekstensi
          </button>
          <button
            type="button"
            onClick={() => setTab('import')}
            className={`px-3 py-1.5 rounded-lg font-medium transition-colors cursor-pointer ${
              tab === 'import'
                ? 'bg-blue-600 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            2. Impor JSON Cadangan
          </button>

          <div className="ml-auto flex items-center gap-1.5 text-[11px]">
            <Wifi
              className={`w-3.5 h-3.5 ${
                extensionDetected ? 'text-emerald-500' : 'text-slate-400'
              }`}
            />
            <span
              className={
                extensionDetected
                  ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                  : 'text-slate-500 dark:text-slate-400'
              }
            >
              {extensionDetected ? 'Ekstensi Terdeteksi di Tab Ini' : 'Tab Bridge Standby'}
            </span>
          </div>
        </div>

        {tab === 'setup' ? (
          <div className="space-y-4">
            {/* Step-by-step load unpacked guide */}
            <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Puzzle className="w-4 h-4 text-blue-500" />
                  Cara Memasang Ekstensi Chrome (Mode Pengembang / Load Unpacked)
                </h4>
                <button
                  type="button"
                  onClick={pingExtension}
                  className="text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                >
                  Cek Deteksi Tab Bridge
                </button>
              </div>
              <ol className="list-decimal list-inside space-y-1 text-slate-600 dark:text-slate-300 leading-relaxed">
                <li>
                  Buka halaman <strong>chrome://extensions</strong> di browser Google Chrome.
                </li>
                <li>
                  Aktifkan sakelar <strong>Developer mode</strong> di pojok kanan atas.
                </li>
                <li>
                  Klik <strong>Load unpacked</strong> lalu pilih folder ekstensi{' '}
                  <code className="px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-800 font-mono text-[11px]">
                    chrome-extension
                  </code>{' '}
                  di dalam proyek ini (jika sudah pernah pasang, klik ikon <strong>Reload / Perbarui</strong> di kartu ekstensi).
                </li>
                <li>
                  Buka salah satu marketplace di bawah, klik tombol{' '}
                  <strong>+ Dropship OS</strong> di kartu pencarian atau klik ikon ekstensi pada
                  halaman detail produk untuk menarik nama toko asli, varian lengkap, SKU, stok, berat, spesifikasi, dan ulasan secara otomatis.
                </li>
              </ol>
            </div>

            {/* 5 Supported Marketplaces */}
            <div className="space-y-2">
              <h4 className="text-xs font-semibold text-slate-900 dark:text-white">
                {EXTENSION_SUPPORTED_MARKETPLACES.length} Marketplace Indonesia yang Didukung
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {MARKETPLACE_DIRECTORY.map((mp) => (
                  <a
                    key={mp.name}
                    href={mp.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-blue-500/50 transition-colors flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 dark:text-white">{mp.name}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {mp.scope}
                      </div>
                    </div>
                    <ExternalLink className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  </a>
                ))}
              </div>
            </div>

            {/* Server API + Pairing Token */}
            <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <KeyRound className="w-4 h-4 text-emerald-500" />
                    Konfigurasi Koneksi Server API & Token Pairing
                  </h4>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    Opsional jika Anda memakai mode Tab Terbuka (Tab Bridge), wajib jika ingin kirim langsung di latar belakang.
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={rotatingToken || loadingPairing}
                  onClick={handleRotateToken}
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${rotatingToken ? 'animate-spin' : ''}`} />
                  {pairing?.configured ? 'Buat Ulang Token' : 'Buat Token Pairing'}
                </Button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    URL Server Dropship OS
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      readOnly
                      value={serverOrigin}
                      className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono text-[11px] text-slate-800 dark:text-slate-200"
                    />
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => handleCopy('url', serverOrigin)}
                    >
                      {copiedKey === 'url' ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      Salin
                    </Button>
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Token Pairing Aktif
                  </label>
                  {freshToken ? (
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        readOnly
                        value={freshToken}
                        className="flex-1 px-2.5 py-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/5 font-mono text-[11px] text-emerald-700 dark:text-emerald-300"
                      />
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => handleCopy('token', freshToken)}
                      >
                        {copiedKey === 'token' ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        Salin
                      </Button>
                    </div>
                  ) : (
                    <div className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                      {pairing?.configured
                        ? `Aktif (${pairing.tokenPreview || 'Tersimpan di server'}) — klik Buat Ulang jika butuh salin ulang`
                        : 'Belum dibuat. Klik "Buat Token Pairing" di kanan atas.'}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
              Jika server preview sedang membatasi koneksi langsung dari ekstensi, klik tombol{' '}
              <strong>Salin JSON Antrean</strong> di popup ekstensi Chrome lalu tempel hasilnya di
              kotak bawah ini:
            </p>
            <textarea
              rows={8}
              value={jsonInput}
              onChange={(e) => setJsonInput(e.target.value)}
              placeholder='[{"channel":"Shopee","pageType":"detail","title":"...","productUrl":"https://shopee.co.id/...","price":"Rp 99.000"}]'
              className="w-full p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono text-[11px] text-slate-900 dark:text-slate-100"
            />
            {importFeedback && (
              <p className="text-xs font-medium text-blue-600 dark:text-blue-400">
                {importFeedback}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={onClose}>
                Tutup
              </Button>
              <Button onClick={handleProcessJsonImport} disabled={!jsonInput.trim()}>
                <Upload className="w-3.5 h-3.5" />
                Proses ke Inbox Scrape
              </Button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
