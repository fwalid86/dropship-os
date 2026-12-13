import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Globe,
  Loader2,
  MapPin,
  Phone,
  Play,
  RefreshCw,
  Server,
  ShieldAlert,
  Star,
  Terminal,
  Upload,
} from 'lucide-react';
import {
  buildGosomQueryPackage,
  INDONESIAN_SCRAPER_HUBS,
  NormalizedGosomSupplierLead,
  parseGosomMapsOutput,
  sanitizeExternalHttpUrl,
} from '../../utils/gosomMapsImporter';
import { Button, Modal } from '../ui/Primitives';
import { apiFetch } from '../../utils/apiAuthFetch';

interface GosomMapsScraperModalProps {
  open: boolean;
  onClose: () => void;
  onImportLeads: (leads: NormalizedGosomSupplierLead[]) => void;
  defaultKeyword?: string;
}

interface ScraperServerStatus {
  configured: boolean;
  reachable: boolean;
  host?: string;
  hasApiKey: boolean;
  statusCode?: number;
  message: string;
}

interface ScraperRemoteJob {
  id?: string;
  job_id?: string;
  name?: string;
  status?: string;
  state?: string;
  created_at?: string;
}

export function GosomMapsScraperModal({
  open,
  onClose,
  onImportLeads,
  defaultKeyword = '',
}: GosomMapsScraperModalProps) {
  const [modalTab, setModalTab] = useState<'import' | 'query' | 'live'>('import');

  // Import state
  const [rawScraperOutput, setRawScraperOutput] = useState('');
  const [uploadedFileName, setUploadedFileName] = useState('');
  const [leadFilter, setLeadFilter] = useState<'ALL' | 'WITH_PHONE' | 'HIGH_SIGNAL'>('ALL');
  const [selectedKeys, setSelectedKeys] = useState<Record<string, boolean>>({});
  const [externalLeadsOverride, setExternalLeadsOverride] = useState<
    NormalizedGosomSupplierLead[] | null
  >(null);

  // Query generator state
  const [nicheKeyword, setNicheKeyword] = useState(defaultKeyword || 'tas kanvas & dompet');
  const [selectedCities, setSelectedCities] = useState<string[]>([
    'Bandung',
    'Jakarta Barat',
    'Surabaya',
  ]);
  const [extractEmails, setExtractEmails] = useState(true);
  const [scrapeDepth, setScrapeDepth] = useState(5);
  const [copiedId, setCopiedId] = useState<'docker' | 'queries' | 'api' | null>(null);

  // Live API Bridge state
  const [serverStatus, setServerStatus] = useState<ScraperServerStatus | null>(null);
  const [statusLoading, setStatusLoading] = useState(false);
  const [remoteJobs, setRemoteJobs] = useState<ScraperRemoteJob[]>([]);
  const [jobsLoading, setJobsLoading] = useState(false);
  const [submittingJob, setSubmittingJob] = useState(false);
  const [pollingJobId, setPollingJobId] = useState<string | null>(null);
  const [liveError, setLiveError] = useState<string | null>(null);
  const [liveSuccess, setLiveSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (defaultKeyword && open) {
      setNicheKeyword(defaultKeyword);
    }
  }, [defaultKeyword, open]);

  const parsedResult = useMemo(
    () => parseGosomMapsOutput(rawScraperOutput),
    [rawScraperOutput]
  );

  const activeLeads = externalLeadsOverride ?? parsedResult.leads;

  useEffect(() => {
    if (activeLeads.length === 0) {
      setSelectedKeys({});
      return;
    }
    const nextSel: Record<string, boolean> = {};
    for (const lead of activeLeads) {
      nextSel[lead.key] = lead.firstHandFitScore >= 40 || Boolean(lead.whatsapp);
    }
    setSelectedKeys(nextSel);
  }, [activeLeads]);

  const filteredLeads = useMemo(() => {
    return activeLeads.filter((lead) => {
      if (leadFilter === 'WITH_PHONE' && !lead.whatsapp && !lead.phoneRaw) return false;
      if (leadFilter === 'HIGH_SIGNAL' && lead.firstHandFitScore < 60) return false;
      return true;
    });
  }, [activeLeads, leadFilter]);

  const selectedLeads = useMemo(
    () => activeLeads.filter((l) => selectedKeys[l.key]),
    [activeLeads, selectedKeys]
  );

  const queryPackage = useMemo(
    () =>
      buildGosomQueryPackage({
        nicheKeyword,
        cities: selectedCities,
        extractEmails,
        depth: scrapeDepth,
      }),
    [nicheKeyword, selectedCities, extractEmails, scrapeDepth]
  );

  const fetchScraperStatus = async () => {
    setStatusLoading(true);
    setLiveError(null);
    try {
      const resp = await apiFetch('/api/sourcing/gmaps-scraper/status');
      const data = (await resp.json()) as ScraperServerStatus;
      setServerStatus(data);
      if (data.configured && data.reachable) {
        void fetchRemoteJobs();
      }
    } catch (err) {
      setLiveError(
        err instanceof Error ? err.message : 'Gagal memeriksa status bridge scraper.'
      );
    } finally {
      setStatusLoading(false);
    }
  };

  const fetchRemoteJobs = async () => {
    setJobsLoading(true);
    setLiveError(null);
    try {
      const resp = await apiFetch('/api/sourcing/gmaps-scraper/jobs');
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.message || 'Gagal memuat daftar job scraper.');
      }
      setRemoteJobs(Array.isArray(data.jobs) ? data.jobs : []);
    } catch (err) {
      setLiveError(err instanceof Error ? err.message : 'Gagal memuat daftar job.');
    } finally {
      setJobsLoading(false);
    }
  };

  useEffect(() => {
    if (open && modalTab === 'live' && !serverStatus && !statusLoading) {
      void fetchScraperStatus();
    }
  }, [open, modalTab]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) {
      setLiveError('Ukuran file maksimal 8 MB agar browser tetap responsif.');
      return;
    }
    const text = await file.text();
    setExternalLeadsOverride(null);
    setUploadedFileName(file.name);
    setRawScraperOutput(text);
    e.target.value = '';
  };

  const handleCopyText = async (
    text: string,
    which: 'docker' | 'queries' | 'api'
  ) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(which);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Clipboard fallback ignored if blocked by browser
    }
  };

  const handleDownloadQueriesTxt = () => {
    const blob = new Blob([queryPackage.queriesText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'queries.txt';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSubmitLiveJob = async () => {
    setSubmittingJob(true);
    setLiveError(null);
    setLiveSuccess(null);
    try {
      const resp = await apiFetch('/api/sourcing/gmaps-scraper/jobs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: `Sourcing ${nicheKeyword.trim() || 'Supplier'}`,
          keywords: queryPackage.queries,
          lang: 'id',
          depth: scrapeDepth,
          email: extractEmails,
          maxTime: 180,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.message || 'Gagal mengirim job ke server scraper.');
      }
      setLiveSuccess(
        `Job scraping untuk "${nicheKeyword}" (${queryPackage.queries.length} query) berhasil dikirim.`
      );
      await fetchRemoteJobs();
    } catch (err) {
      setLiveError(err instanceof Error ? err.message : 'Gagal membuat job scraping.');
    } finally {
      setSubmittingJob(false);
    }
  };

  const handleFetchJobResults = async (jobId: string) => {
    if (!jobId) return;
    setPollingJobId(jobId);
    setLiveError(null);
    setLiveSuccess(null);
    try {
      const resp = await apiFetch(
        `/api/sourcing/gmaps-scraper/jobs/${encodeURIComponent(jobId)}?download=1`
      );
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.message || 'Gagal mengambil hasil job.');
      }
      const leads = Array.isArray(data.leads)
        ? (data.leads as NormalizedGosomSupplierLead[])
        : [];
      if (leads.length === 0) {
        const status = data.job?.status || data.job?.state || 'diproses';
        setLiveSuccess(
          `Status job ${jobId}: ${String(status)}. Belum ada hasil yang siap diunduh—coba muat ulang beberapa detik lagi.`
        );
      } else {
        setExternalLeadsOverride(leads);
        setModalTab('import');
        setLiveSuccess(
          `${leads.length} kandidat supplier berhasil ditarik dari job ${jobId}.`
        );
      }
    } catch (err) {
      setLiveError(err instanceof Error ? err.message : 'Gagal menarik hasil job.');
    } finally {
      setPollingJobId(null);
    }
  };

  const toggleCity = (city: string) => {
    setSelectedCities((prev) =>
      prev.includes(city) ? prev.filter((c) => c !== city) : [...prev, city]
    );
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Integrasi gosom/google-maps-scraper · Pencarian Supplier"
      subtitle="Temukan pabrik, konveksi, distributor, & gudang grosir dari Google Maps lalu impor langsung ke daftar verifikasi Tangan Pertama."
      maxWidth="max-w-5xl"
    >
      <div className="space-y-4 text-xs">
        {/* Sub-Tabs */}
        <div className="flex flex-wrap items-center gap-1.5 pb-2 border-b border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setModalTab('import')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-medium cursor-pointer transition-colors ${
              modalTab === 'import'
                ? 'bg-blue-600 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Upload className="w-3.5 h-3.5" />
            1. Impor Output Scraper (CSV / JSON / JSONL)
          </button>
          <button
            type="button"
            onClick={() => setModalTab('query')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-medium cursor-pointer transition-colors ${
              modalTab === 'query'
                ? 'bg-blue-600 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Terminal className="w-3.5 h-3.5" />
            2. Generator Query & Docker CLI
          </button>
          <button
            type="button"
            onClick={() => setModalTab('live')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-medium cursor-pointer transition-colors ${
              modalTab === 'live'
                ? 'bg-blue-600 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Server className="w-3.5 h-3.5" />
            3. Live API Bridge (Web Server Mode)
          </button>
        </div>

        {/* TAB 1: IMPORT CSV / JSON / JSONL */}
        {modalTab === 'import' && (
          <div className="space-y-4">
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                  <FileSpreadsheet className="w-4 h-4 text-blue-500" />
                  Unggah atau Tempel Hasil Ekspor `gosom/google-maps-scraper`
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Mendukung file <code>.csv</code>, <code>.json</code>, dan <code>.jsonl</code> bawaan dari flags <code>-results</code> / <code>-json</code>. Nomor telepon Indonesia otomatis diformat ke <code>628...</code> dan disaring berdasarkan sinyal pabrik/distributor.
                </p>
              </div>
              <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-medium cursor-pointer shrink-0">
                <Upload className="w-3.5 h-3.5" />
                Pilih File Hasil Scraper
                <input
                  type="file"
                  accept=".csv,.json,.jsonl,.txt"
                  onChange={(e) => void handleFileUpload(e)}
                  className="hidden"
                />
              </label>
            </div>

            {uploadedFileName && (
              <div className="flex items-center justify-between px-3 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300">
                <span>
                  File dimuat: <strong>{uploadedFileName}</strong> ({parsedResult.format} ·{' '}
                  {activeLeads.length} kandidat unik ditemukan)
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setUploadedFileName('');
                    setRawScraperOutput('');
                    setExternalLeadsOverride(null);
                  }}
                  className="underline cursor-pointer"
                >
                  Reset
                </button>
              </div>
            )}

            {!externalLeadsOverride && (
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-medium text-slate-700 dark:text-slate-300">
                    Atau tempel isi CSV / JSONL / JSON langsung di bawah ini:
                  </label>
                  <button
                    type="button"
                    onClick={() => setModalTab('query')}
                    className="text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                  >
                    Belum punya file? Buat query scraper →
                  </button>
                </div>
                <textarea
                  rows={5}
                  value={rawScraperOutput}
                  onChange={(e) => {
                    setExternalLeadsOverride(null);
                    setRawScraperOutput(e.target.value);
                  }}
                  placeholder={`Tempel JSON Lines (.jsonl), JSON array, atau CSV dari gosom/google-maps-scraper...\nContoh kolom CSV: title,category,address,phone,website,emails,review_rating,review_count,link,place_id`}
                  className="w-full p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono text-[11px]"
                />
              </div>
            )}

            {/* Preview Parsed Leads */}
            {activeLeads.length > 0 && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setLeadFilter('ALL')}
                      className={`px-2.5 py-1 rounded-lg border cursor-pointer ${
                        leadFilter === 'ALL'
                          ? 'border-blue-500 bg-blue-500/10 text-blue-600 dark:text-blue-400 font-medium'
                          : 'border-slate-200 dark:border-slate-700 text-slate-500'
                      }`}
                    >
                      Semua ({activeLeads.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setLeadFilter('WITH_PHONE')}
                      className={`px-2.5 py-1 rounded-lg border cursor-pointer ${
                        leadFilter === 'WITH_PHONE'
                          ? 'border-blue-500 bg-blue-500/10 text-blue-600 dark:text-blue-400 font-medium'
                          : 'border-slate-200 dark:border-slate-700 text-slate-500'
                      }`}
                    >
                      Ada No. WA/Telp ({activeLeads.filter((l) => l.whatsapp || l.phoneRaw).length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setLeadFilter('HIGH_SIGNAL')}
                      className={`px-2.5 py-1 rounded-lg border cursor-pointer ${
                        leadFilter === 'HIGH_SIGNAL'
                          ? 'border-blue-500 bg-blue-500/10 text-blue-600 dark:text-blue-400 font-medium'
                          : 'border-slate-200 dark:border-slate-700 text-slate-500'
                      }`}
                    >
                      Sinyal Pabrik Kuat ≥60 ({activeLeads.filter((l) => l.firstHandFitScore >= 60).length})
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const next = { ...selectedKeys };
                        filteredLeads.forEach((l) => {
                          next[l.key] = true;
                        });
                        setSelectedKeys(next);
                      }}
                      className="text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                    >
                      Pilih Tampil
                    </button>
                    <span className="text-slate-400">·</span>
                    <button
                      type="button"
                      onClick={() => setSelectedKeys({})}
                      className="text-slate-500 hover:underline cursor-pointer"
                    >
                      Kosongkan
                    </button>
                  </div>
                </div>

                <div className="max-h-72 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-200 dark:divide-slate-800">
                  {filteredLeads.map((lead) => {
                    const checked = Boolean(selectedKeys[lead.key]);
                    const safeWebsite = sanitizeExternalHttpUrl(lead.website);
                    const safeMaps = sanitizeExternalHttpUrl(lead.googleMapsUrl);
                    const scoreClass =
                      lead.firstHandFitScore >= 65
                        ? 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border-emerald-500/30'
                        : lead.firstHandFitScore >= 45
                          ? 'text-amber-600 dark:text-amber-400 bg-amber-500/10 border-amber-500/30'
                          : 'text-slate-500 bg-slate-500/10 border-slate-500/30';

                    return (
                      <label
                        key={lead.key}
                        className={`flex items-start gap-3 p-3 cursor-pointer transition-colors ${
                          checked
                            ? 'bg-blue-500/5'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-900/60'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setSelectedKeys((prev) => ({
                              ...prev,
                              [lead.key]: !prev[lead.key],
                            }))
                          }
                          className="mt-1 rounded border-slate-300"
                        />
                        <div className="flex-1 min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2 min-w-0">
                              <span className="font-semibold text-slate-900 dark:text-white truncate">
                                {lead.title}
                              </span>
                              <span className="text-[11px] text-slate-500">
                                {lead.category} · <MapPin className="w-3 h-3 inline" /> {lead.city}
                              </span>
                            </div>
                            <span
                              className={`px-2 py-0.5 rounded border text-[11px] font-semibold tabular-nums shrink-0 ${scoreClass}`}
                            >
                              Sinyal Pabrik {lead.firstHandFitScore}/100
                            </span>
                          </div>

                          {lead.address && (
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                              {lead.address}
                            </p>
                          )}

                          <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600 dark:text-slate-300">
                            <span className="inline-flex items-center gap-1 font-mono">
                              <Phone className="w-3 h-3 text-emerald-500" />
                              {lead.whatsapp || lead.phoneRaw || 'Tanpa telepon'}
                            </span>
                            {lead.rating > 0 && (
                              <span className="inline-flex items-center gap-1">
                                <Star className="w-3 h-3 text-amber-500" />
                                {lead.rating.toFixed(1)} ({lead.reviewCount} ulasan)
                              </span>
                            )}
                            {safeWebsite && (
                              <a
                                href={safeWebsite}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={(e) => e.stopPropagation()}
                                className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline"
                              >
                                <Globe className="w-3 h-3" />
                                Website
                              </a>
                            )}
                            {safeMaps && (
                              <a
                                href={safeMaps}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={(e) => e.stopPropagation()}
                                className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline"
                              >
                                <ExternalLink className="w-3 h-3" />
                                Google Maps
                              </a>
                            )}
                          </div>

                          {lead.matchedSignals.length > 0 && (
                            <div className="text-[10px] text-emerald-700 dark:text-emerald-300">
                              ✓ {lead.matchedSignals.join(' · ')}
                            </div>
                          )}
                        </div>
                      </label>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                  <span className="text-slate-500">
                    <strong>{selectedLeads.length}</strong> kandidat dipilih untuk masuk ke tab Supplier Tangan Pertama.
                  </span>
                  <div className="flex items-center gap-2">
                    <Button variant="secondary" onClick={onClose}>
                      Tutup
                    </Button>
                    <Button
                      disabled={selectedLeads.length === 0}
                      onClick={() => {
                        onImportLeads(selectedLeads);
                        onClose();
                      }}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Impor {selectedLeads.length} Kandidat Supplier
                    </Button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 2: QUERY & DOCKER CLI GENERATOR */}
        {modalTab === 'query' && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="md:col-span-2">
                <label className="block font-medium mb-1">
                  Produk / Niche Supplier yang Dicari
                </label>
                <input
                  type="text"
                  value={nicheKeyword}
                  onChange={(e) => setNicheKeyword(e.target.value)}
                  placeholder="Contoh: tas kanvas, perabot plastik dapur, hijab voal, botol minum..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Kedalaman Crawl (`-depth`)</label>
                <select
                  value={scrapeDepth}
                  onChange={(e) => setScrapeDepth(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                >
                  <option value={3}>3 (Cepat · ~30–50 hasil/query)</option>
                  <option value={5}>5 (Standar · ~80–120 hasil/query)</option>
                  <option value={10}>10 (Mendalam · hingga 200+ hasil)</option>
                  <option value={15}>15 (Maksimal Sentra)</option>
                </select>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="font-medium">Pilih Kota Sentra Produksi / Gudang Target:</label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer text-slate-600 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={extractEmails}
                    onChange={(e) => setExtractEmails(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  Ekstrak Email dari Website (<code>-email</code>)
                </label>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {INDONESIAN_SCRAPER_HUBS.map((city) => {
                  const active = selectedCities.includes(city);
                  return (
                    <button
                      key={city}
                      type="button"
                      onClick={() => toggleCity(city)}
                      className={`px-2.5 py-1 rounded-lg border cursor-pointer transition-colors ${
                        active
                          ? 'border-blue-500 bg-blue-500/15 text-blue-600 dark:text-blue-400 font-medium'
                          : 'border-slate-200 dark:border-slate-700 text-slate-500 hover:bg-slate-50 dark:hover:bg-slate-900'
                      }`}
                    >
                      {city}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-semibold">
                    Isi <code>queries.txt</code> ({queryPackage.queries.length} kata kunci tangan pertama)
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleCopyText(queryPackage.queriesText, 'queries')}
                      className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                    >
                      <Copy className="w-3 h-3" />
                      {copiedId === 'queries' ? 'Tersalin!' : 'Salin'}
                    </button>
                    <button
                      type="button"
                      onClick={handleDownloadQueriesTxt}
                      className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                    >
                      <Download className="w-3 h-3" />
                      Unduh queries.txt
                    </button>
                  </div>
                </div>
                <textarea
                  readOnly
                  rows={8}
                  value={queryPackage.queriesText}
                  className="w-full p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-mono text-[11px]"
                />
              </div>

              <div className="space-y-3">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold">Perintah Docker CLI (`gosom/google-maps-scraper`)</span>
                    <button
                      type="button"
                      onClick={() => void handleCopyText(queryPackage.dockerCommand, 'docker')}
                      className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                    >
                      <Copy className="w-3 h-3" />
                      {copiedId === 'docker' ? 'Tersalin!' : 'Salin Docker'}
                    </button>
                  </div>
                  <pre className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-950 text-slate-100 font-mono text-[11px] whitespace-pre-wrap break-all">
                    {queryPackage.dockerCommand}
                  </pre>
                </div>

                <div className="p-3 rounded-lg bg-blue-500/5 border border-blue-500/20 text-[11px] text-slate-600 dark:text-slate-300 space-y-1">
                  <div className="font-semibold text-blue-600 dark:text-blue-400">
                    Alur Cepat Pencarian Supplier:
                  </div>
                  <p>
                    1. Unduh <code>queries.txt</code> ke folder <code>./gmapsdata/queries.txt</code> di komputer/VPS Anda.
                  </p>
                  <p>
                    2. Jalankan perintah Docker di atas (hasil tersimpan di <code>suppliers.json</code> / <code>.csv</code>).
                  </p>
                  <p>
                    3. Unggah file hasil tersebut di Tab 1 modal ini untuk otomatis difilter & dihubungi via WhatsApp.
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: LIVE API BRIDGE */}
        {modalTab === 'live' && (
          <div className="space-y-4">
            <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
                  <Server className="w-4 h-4 text-blue-500" />
                  Status Koneksi Server `gosom/google-maps-scraper`
                  {serverStatus && (
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                        serverStatus.reachable
                          ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                          : serverStatus.configured
                            ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                            : 'bg-slate-500/15 text-slate-500'
                      }`}
                    >
                      {serverStatus.reachable
                        ? 'TERHUBUNG'
                        : serverStatus.configured
                          ? 'TIDAK TERJANGKAU'
                          : 'BELUM DIKONFIGURASI'}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {statusLoading
                    ? 'Memeriksa koneksi ke GMAPS_SCRAPER_BASE_URL...'
                    : serverStatus?.message || 'Klik Cek Status untuk memeriksa server scraper.'}
                </p>
              </div>
              <Button
                variant="secondary"
                size="sm"
                disabled={statusLoading}
                onClick={() => void fetchScraperStatus()}
              >
                <RefreshCw className={`w-3.5 h-3.5 ${statusLoading ? 'animate-spin' : ''}`} />
                Cek Status
              </Button>
            </div>

            {liveError && (
              <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-300 flex items-start gap-2">
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{liveError}</span>
              </div>
            )}

            {liveSuccess && (
              <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300">
                {liveSuccess}
              </div>
            )}

            {serverStatus?.configured && serverStatus?.reachable ? (
              <div className="space-y-4">
                <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-semibold text-slate-900 dark:text-white">
                        Kirim Job Scraping Live ({queryPackage.queries.length} Query Sentra Indonesia)
                      </div>
                      <p className="text-[11px] text-slate-500">
                        Niche: <strong>{nicheKeyword}</strong> · Kota: {selectedCities.join(', ')} · Depth {scrapeDepth}
                      </p>
                    </div>
                    <Button
                      size="sm"
                      disabled={submittingJob || queryPackage.queries.length === 0}
                      onClick={() => void handleSubmitLiveJob()}
                    >
                      {submittingJob ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Play className="w-3.5 h-3.5" />
                      )}
                      {submittingJob ? 'Mengirim Job...' : 'Mulai Scrape Supplier'}
                    </Button>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h4 className="font-semibold text-slate-900 dark:text-white">
                      Riwayat Job di Server Scraper
                    </h4>
                    <button
                      type="button"
                      onClick={() => void fetchRemoteJobs()}
                      className="text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                    >
                      {jobsLoading ? 'Memuat...' : 'Segarkan Daftar Job'}
                    </button>
                  </div>

                  {remoteJobs.length === 0 ? (
                    <p className="text-slate-500 p-4 text-center border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
                      Belum ada job di server scraper atau daftar job kosong.
                    </p>
                  ) : (
                    <div className="border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-200 dark:divide-slate-800 max-h-56 overflow-y-auto">
                      {remoteJobs.map((job, idx) => {
                        const jId = String(job.id || job.job_id || '');
                        const jStatus = String(job.status || job.state || 'queued');
                        return (
                          <div
                            key={jId || idx}
                            className="p-3 flex flex-wrap items-center justify-between gap-2"
                          >
                            <div>
                              <div className="font-semibold text-slate-900 dark:text-slate-100">
                                {job.name || `Job ${jId || idx + 1}`}
                              </div>
                              <div className="text-[11px] text-slate-500 font-mono">
                                ID: {jId || '-'} · Status: {jStatus}
                              </div>
                            </div>
                            {jId && (
                              <Button
                                size="sm"
                                variant="secondary"
                                disabled={pollingJobId === jId}
                                onClick={() => void handleFetchJobResults(jId)}
                              >
                                {pollingJobId === jId ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Download className="w-3.5 h-3.5" />
                                )}
                                Tarik Hasil ke Pratinjau
                              </Button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3 text-slate-600 dark:text-slate-300">
                <div className="font-semibold text-slate-900 dark:text-white">
                  Cara Menghubungkan Server `gosom/google-maps-scraper` ke Dropship OS
                </div>
                <p>
                  Karena <code>gosom/google-maps-scraper</code> membutuhkan binary Go + browser headless Chromium, jalankan service tersebut di VPS/Docker Anda sendiri dalam mode Web/API Server, lalu hubungkan ke backend server Dropship OS:
                </p>
                <pre className="p-2.5 rounded-lg bg-slate-950 text-slate-100 font-mono text-[11px] whitespace-pre-wrap break-all">
                  {`docker run -d -p 8080:8080 -v "$(pwd)/gmapsdata:/gmapsdata" gosom/google-maps-scraper -data-folder /gmapsdata -addr :8080`}
                </pre>
                <p>
                  Setelah itu, tambahkan environment variable server berikut (tanpa prefix <code>VITE_</code> agar API Key tetap aman di server):
                </p>
                <ul className="list-disc pl-5 space-y-1 font-mono text-[11px]">
                  <li>GMAPS_SCRAPER_BASE_URL=https://domain-scraper-anda.com</li>
                  <li>GMAPS_SCRAPER_API_KEY=opsional_api_key_dari_admin_ui</li>
                </ul>
                <p className="text-[11px] text-slate-500">
                  Tip: Jika belum menjalankan server 24 jam, gunakan Tab 1 & Tab 2 untuk menjalankan Docker CLI sekali jalan dan mengunggah file CSV/JSON hasilnya langsung di sini.
                </p>
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
