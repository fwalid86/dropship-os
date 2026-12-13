import { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Calendar,
  ExternalLink,
  GitBranch,
  Megaphone,
  Pencil,
  Plug,
  Plus,
  RefreshCw,
  Send,
  Sparkles,
} from 'lucide-react';
import { useAppStore } from '../stores/useAppStore';
import { requestConfirm } from '../stores/useConfirmStore';
import type { Campaign, ContentCalendarItem, SocialPublishPlatform } from '../types/domain';
import { formatDateID, formatIDR, formatPercent } from '../utils/formatters';
import {
  mapChannelToMarketingProvider,
  mapSocialPlatformToMarketingProvider,
} from '../utils/marketingApiClient';
import {
  formatCampaignStatusLabel,
  formatContentStatusLabel,
  formatContentTypeLabel,
} from '../utils/processFlow';
import { Button, Modal, SectionHeader, Surface } from '../components/ui/Primitives';

type CampaignChannelOption =
  | 'Shopee'
  | 'TikTok Ads'
  | 'Instagram Ads'
  | 'Tokopedia'
  | 'Google Ads';

const SOCIAL_PUBLISH_TARGETS: SocialPublishPlatform[] = [
  'TikTok',
  'Instagram',
  'Instagram Reels',
  'Facebook Page',
];

function isSocialPublishPlatform(p: ContentCalendarItem['platform']): p is SocialPublishPlatform {
  return SOCIAL_PUBLISH_TARGETS.includes(p as SocialPublishPlatform);
}

export function MarketingPage() {
  const activeBusinessId = useAppStore((s) => s.activeBusinessId);
  const campaigns = useAppStore((s) => s.campaigns);
  const contents = useAppStore((s) => s.contents);
  const products = useAppStore((s) => s.products);
  const marketingConnections = useAppStore((s) => s.marketingConnections);
  const refreshMarketingStatus = useAppStore((s) => s.refreshMarketingStatus);
  const syncMarketingCampaignMetrics = useAppStore((s) => s.syncMarketingCampaignMetrics);
  const createMarketingCampaignViaApi = useAppStore((s) => s.createMarketingCampaignViaApi);
  const mutateMarketingCampaignViaApi = useAppStore((s) => s.mutateMarketingCampaignViaApi);
  const addContentItem = useAppStore((s) => s.addContentItem);
  const publishContentItemViaApi = useAppStore((s) => s.publishContentItemViaApi);
  const setActivePage = useAppStore((s) => s.setActivePage);
  const setFlowchartMode = useAppStore((s) => s.setFlowchartMode);
  const pushToast = useAppStore((s) => s.pushToast);

  useEffect(() => {
    void refreshMarketingStatus();
  }, [refreshMarketingStatus]);

  const [syncingMetrics, setSyncingMetrics] = useState(false);
  const [mutatingId, setMutatingId] = useState<string | null>(null);
  const [publishingId, setPublishingId] = useState<string | null>(null);

  // Create campaign modal state
  const [cmpModalOpen, setCmpModalOpen] = useState(false);
  const [cmpName, setCmpName] = useState('');
  const [cmpChannel, setCmpChannel] = useState<CampaignChannelOption>('Instagram Ads');
  const [cmpProductId, setCmpProductId] = useState('prod-1');
  const [cmpBudget, setCmpBudget] = useState(1000000);

  // Edit budget modal state
  const [budgetTarget, setBudgetTarget] = useState<Campaign | null>(null);
  const [budgetInput, setBudgetInput] = useState(1000000);

  // AI Copy Generator state
  const [genMode, setGenMode] = useState<'caption' | 'description' | 'script'>('caption');
  const [genProductId, setGenProductId] = useState('prod-1');
  const [genPlatform, setGenPlatform] = useState<ContentCalendarItem['platform']>('Instagram');
  const [genTone, setGenTone] = useState('Informatif & Persuasif');
  const [genMediaUrl, setGenMediaUrl] = useState('');
  const [genOutput, setGenOutput] = useState('');
  const [genSource, setGenSource] = useState<'gemini' | 'demo' | null>(null);
  const [genLoading, setGenLoading] = useState(false);

  const bizCampaigns = useMemo(
    () => campaigns.filter((c) => c.businessId === activeBusinessId),
    [campaigns, activeBusinessId]
  );
  const bizContents = useMemo(
    () => contents.filter((c) => c.businessId === activeBusinessId),
    [contents, activeBusinessId]
  );
  const bizProducts = useMemo(
    () => products.filter((p) => p.businessId === activeBusinessId),
    [products, activeBusinessId]
  );

  const connectedMarketingProviders = useMemo(
    () => marketingConnections.filter((c) => c.connected),
    [marketingConnections]
  );

  const totalSpent = bizCampaigns.reduce((s, c) => s + c.spent, 0);
  const totalAttributed = bizCampaigns.reduce((s, c) => s + c.attributedRevenue, 0);
  const totalImpressions = bizCampaigns.reduce((s, c) => s + (c.impressions || 0), 0);
  const totalConversions = bizCampaigns.reduce((s, c) => s + c.conversions, 0);
  const blendedRoas = totalSpent > 0 ? totalAttributed / totalSpent : 0;

  const selectedModalProvider = mapChannelToMarketingProvider(cmpChannel);
  const selectedModalConnection = selectedModalProvider
    ? marketingConnections.find((c) => c.providerId === selectedModalProvider && c.connected)
    : undefined;

  const genTargetProvider = mapSocialPlatformToMarketingProvider(genPlatform);
  const genTargetConnection = genTargetProvider
    ? marketingConnections.find((c) => c.providerId === genTargetProvider && c.connected)
    : undefined;

  const handleSyncMetrics = async () => {
    if (connectedMarketingProviders.length === 0) {
      pushToast({
        title: 'Belum Ada Akun Ads & Sosmed Terhubung',
        description:
          'Buka menu Integrasi -> Ads & Sosmed API untuk menghubungkan Meta, TikTok, Shopee, Tokopedia, atau Google Ads.',
        variant: 'warning',
      });
      return;
    }
    setSyncingMetrics(true);
    try {
      await syncMarketingCampaignMetrics();
    } finally {
      setSyncingMetrics(false);
    }
  };

  const handleGenerateCopy = async () => {
    const product = bizProducts.find((p) => p.id === genProductId) || bizProducts[0];
    if (!product) return;
    setGenLoading(true);
    try {
      const res = await fetch('/api/ai/marketing', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: genMode,
          productName: product.name,
          category: product.category,
          sellingPrice: product.sellingPrice,
          channel: genPlatform,
          tone: genTone,
        }),
      });
      if (!res.ok) {
        throw new Error('SERVER_DEMO_FALLBACK');
      }
      const data = (await res.json()) as { source: 'gemini'; content: string };
      setGenOutput(data.content);
      setGenSource('gemini');
    } catch {
      const demoTemplates = {
        caption: `[MODE DEMO AI] Bikin aktivitas harian makin rapi dengan ${product.name}! Dirancang khusus untuk kebutuhan kategori ${product.category} dengan harga spesial ${formatIDR(product.sellingPrice)}. Stok terbatas—klik keranjang atau chat kami sekarang untuk pengiriman hari ini.`,
        description: `[MODE DEMO AI]\n${product.name}\n\nKeunggulan Produk:\n• Kategori: ${product.category}\n• Material pilihan & pengemasan aman dari supplier terverifikasi\n• Berat ringan (${product.weightGrams}g), hemat ongkos kirim\n\nHarga Promo: ${formatIDR(product.sellingPrice)}. Garansi tukar baru jika produk diterima cacat.`,
        script: `[MODE DEMO AI — Naskah Video 30 Detik]\n00-03s (Hook): "Masih sering ribet sama perlengkapan kerja yang berantakan?"\n03-18s (Solusi): Tunjukkan detail ${product.name} saat digunakan sehari-hari.\n18-25s (Penawaran): "Harganya cuma ${formatIDR(product.sellingPrice)} dan bisa kirim ke seluruh Indonesia."\n25-30s (CTA): "Cek keranjang sekarang sebelum stok batch ini habis!"`,
      };
      setGenOutput(demoTemplates[genMode]);
      setGenSource('demo');
    } finally {
      setGenLoading(false);
    }
  };

  const handleSaveToCalendar = () => {
    if (!genOutput.trim()) return;
    const prod = bizProducts.find((p) => p.id === genProductId);
    const title = `Materi ${genMode.toUpperCase()} — ${prod?.name || 'Produk'}`;
    const itemPayload = {
      title,
      platform: genPlatform,
      productId: genProductId,
      contentType:
        genMode === 'caption'
          ? ('CAPTION' as const)
          : genMode === 'description'
            ? ('DESCRIPTION' as const)
            : ('VIDEO_SCRIPT' as const),
      scheduledDate: new Date(Date.now() + 86400_000).toISOString().slice(0, 10),
      status: 'DRAFTED' as const,
      copyText: genOutput,
    };
    requestConfirm({
      title: 'Simpan Materi ke Kalender Konten',
      message: `Tambahkan "${title}" (${genPlatform}) ke jadwal kalender konten?`,
      confirmLabel: 'Ya, Simpan ke Kalender',
      onConfirm: () => addContentItem(itemPayload),
    });
  };

  const handlePublishGeneratedContent = () => {
    if (!genOutput.trim()) return;
    if (!isSocialPublishPlatform(genPlatform)) {
      pushToast({
        title: 'Gunakan Platform Sosial Media',
        description:
          'Publish langsung API tersedia untuk Instagram, Instagram Reels, Facebook Page, dan TikTok.',
        variant: 'info',
      });
      return;
    }
    const prod = bizProducts.find((p) => p.id === genProductId);
    const title = `Promo ${prod?.name || 'Produk'} (${genPlatform})`;
    const modeNote = genTargetConnection ? genTargetConnection.mode : 'Belum Terhubung';

    requestConfirm({
      title: `Terbitkan Konten ke ${genPlatform}?`,
      message: `Publikasikan materi promosi "${title}" via API (${modeNote}) dan simpan statusnya ke Kalender Konten?`,
      confirmLabel: 'Ya, Terbitkan via API',
      onConfirm: async () => {
        setPublishingId('ai-studio');
        try {
          await publishContentItemViaApi({
            platform: genPlatform,
            title,
            copyText: genOutput,
            productId: genProductId,
            contentType:
              genMode === 'caption'
                ? 'CAPTION'
                : genMode === 'description'
                  ? 'DESCRIPTION'
                  : 'VIDEO_SCRIPT',
            mediaUrl: genMediaUrl.trim() || undefined,
          });
        } finally {
          setPublishingId(null);
        }
      },
    });
  };

  const handleCreateCampaign = (e: React.FormEvent) => {
    e.preventDefault();
    if (!cmpName.trim()) return;
    const campaignPayload = {
      name: cmpName.trim(),
      channelType: cmpChannel,
      productId: cmpProductId,
      budget: Number(cmpBudget),
      spent: 0,
      attributedRevenue: 0,
      clicks: 0,
      conversions: 0,
      status: 'ACTIVE' as const,
      startDate: new Date().toISOString().slice(0, 10),
      endDate: new Date(Date.now() + 14 * 86400_000).toISOString().slice(0, 10),
      syncWithApi: Boolean(selectedModalConnection),
    };
    const apiTargetLabel = selectedModalConnection
      ? `${selectedModalConnection.adAccountName || selectedModalConnection.shortLabel} (${selectedModalConnection.mode})`
      : 'penyimpanan lokal Dropship OS';

    requestConfirm({
      title: 'Luncurkan Kampanye Iklan Baru',
      message: `Buat dan aktifkan kampanye "${campaignPayload.name}" di ${campaignPayload.channelType} dengan anggaran ${formatIDR(campaignPayload.budget)} melalui ${apiTargetLabel}?`,
      confirmLabel: 'Ya, Luncurkan Kampanye',
      onConfirm: async () => {
        await createMarketingCampaignViaApi(campaignPayload);
        setCmpModalOpen(false);
        setCmpName('');
      },
    });
  };

  const handleOpenBudgetModal = (campaign: Campaign) => {
    setBudgetTarget(campaign);
    setBudgetInput(campaign.budget);
  };

  const handleSubmitBudgetUpdate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!budgetTarget || budgetInput < 50000) return;
    const target = budgetTarget;
    const nextBudget = Number(budgetInput);
    requestConfirm({
      title: 'Perbarui Anggaran Kampanye?',
      message: `Ubah anggaran "${target.name}" dari ${formatIDR(target.budget)} menjadi ${formatIDR(nextBudget)}?`,
      confirmLabel: 'Ya, Simpan Anggaran',
      onConfirm: async () => {
        setMutatingId(target.id);
        try {
          await mutateMarketingCampaignViaApi(target.id, { budget: nextBudget });
          setBudgetTarget(null);
        } finally {
          setMutatingId(null);
        }
      },
    });
  };

  return (
    <div className="space-y-5" data-testid="marketing-page">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">
            Pemasaran, Kampanye &amp; Studio Konten
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Pantau metrik ROAS real-time, kendalikan kampanye iklan via API, dan terbitkan konten AI langsung ke media sosial.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Button
            variant="secondary"
            size="sm"
            disabled={syncingMetrics}
            onClick={() => void handleSyncMetrics()}
            data-testid="btn-marketing-sync-metrics"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncingMetrics ? 'animate-spin' : ''}`} />
            <span className="whitespace-nowrap">
              {syncingMetrics ? 'Menyinkronkan...' : 'Sinkronkan Metrik API'}
            </span>
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setActivePage('integrations')}
            data-testid="btn-marketing-open-integrations"
          >
            <Plug className="w-3.5 h-3.5" />
            <span className="whitespace-nowrap">Koneksi Ads &amp; Sosmed</span>
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              setFlowchartMode('growth');
              setActivePage('process-flowchart');
            }}
          >
            <GitBranch className="w-3.5 h-3.5 text-blue-500" />
            <span className="whitespace-nowrap">Diagram Alir</span>
          </Button>
          <Button variant="secondary" size="sm" onClick={() => setActivePage('marketing-guide')}>
            <BookOpen className="w-3.5 h-3.5" />
            <span className="whitespace-nowrap">Panduan Pemasaran</span>
          </Button>
          <Button size="sm" onClick={() => setCmpModalOpen(true)}>
            <Plus className="w-3.5 h-3.5" />
            <span className="whitespace-nowrap">Buat Kampanye</span>
          </Button>
        </div>
      </div>

      {/* Connected Ads & Social API Strip */}
      <Surface className="p-3.5 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div className="flex flex-wrap items-center gap-4 text-xs">
          <div className="flex items-center gap-2">
            <span
              className={`w-2 h-2 rounded-full ${
                connectedMarketingProviders.length > 0 ? 'bg-emerald-500' : 'bg-slate-400'
              }`}
            />
            <span className="font-semibold text-slate-900 dark:text-white whitespace-nowrap">
              Kanal API Terhubung: {connectedMarketingProviders.length} /{' '}
              {marketingConnections.length || 5}
            </span>
          </div>
          {connectedMarketingProviders.length > 0 ? (
            <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono text-slate-600 dark:text-slate-300">
              {connectedMarketingProviders.map((c) => (
                <span key={c.providerId} className="whitespace-nowrap">
                  {c.shortLabel} ({c.mode})
                </span>
              ))}
            </div>
          ) : (
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              Belum ada akun Meta, TikTok, Shopee, Tokopedia, atau Google Ads yang diotorisasi via OAuth.
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => setActivePage('integrations')}
          className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer self-start md:self-auto"
        >
          Kelola OAuth &amp; Sandbox di Integrasi &rarr;
        </button>
      </Surface>

      {/* Marketing KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <Surface className="p-4">
          <div className="text-xs text-slate-400">Total Belanja Iklan</div>
          <div className="text-xl font-bold font-mono tabular-nums mt-1">
            {formatIDR(totalSpent)}
          </div>
          <div className="text-[11px] text-slate-500 font-mono tabular-nums mt-1">
            {totalImpressions.toLocaleString('id-ID')} impresi tercatat
          </div>
        </Surface>
        <Surface className="p-4">
          <div className="text-xs text-slate-400">Omzet Teratribusi</div>
          <div className="text-xl font-bold font-mono tabular-nums mt-1 text-emerald-600 dark:text-emerald-400">
            {formatIDR(totalAttributed)}
          </div>
          <div className="text-[11px] text-slate-500 font-mono tabular-nums mt-1">
            {totalConversions.toLocaleString('id-ID')} konversi pesanan
          </div>
        </Surface>
        <Surface className="p-4">
          <div className="text-xs text-slate-400">Rata-rata ROAS</div>
          <div className="text-xl font-bold font-mono tabular-nums mt-1 text-blue-600 dark:text-blue-400">
            {blendedRoas.toFixed(2)}x
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            {bizCampaigns.filter((c) => c.status === 'ACTIVE').length} kampanye aktif
          </div>
        </Surface>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        {/* Campaigns Table */}
        <Surface className="xl:col-span-2 p-4 space-y-3">
          <SectionHeader
            title="Manajer Kampanye & ROI"
            subtitle="Kampanye bertanda API LIVE/SANDBOX disinkronkan dua arah (status & anggaran)."
          />
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-400">
                  <th className="py-2 pr-3">Kampanye</th>
                  <th className="py-2 px-3">Kanal &amp; Sumber</th>
                  <th className="py-2 px-3 text-right">Terpakai / Budget</th>
                  <th className="py-2 px-3 text-right">ROI</th>
                  <th className="py-2 pl-3 text-right">Kontrol</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {bizCampaigns.map((c) => {
                  const roi = c.spent > 0 ? ((c.attributedRevenue - c.spent) / c.spent) * 100 : 0;
                  const ctr =
                    c.impressions && c.impressions > 0
                      ? (c.clicks / c.impressions) * 100
                      : null;
                  const syncLabel =
                    c.syncSource === 'API_LIVE'
                      ? 'API LIVE'
                      : c.syncSource === 'API_SANDBOX'
                        ? 'API SANDBOX'
                        : 'Lokal';

                  return (
                    <tr key={c.id}>
                      <td className="py-2.5 pr-3">
                        <div className="font-semibold text-slate-900 dark:text-white">
                          {c.name}
                        </div>
                        <div className="text-[11px] text-slate-400 font-mono tabular-nums">
                          {c.impressions ? `${c.impressions.toLocaleString('id-ID')} impr · ` : ''}
                          {c.clicks.toLocaleString('id-ID')} klik
                          {ctr !== null ? ` (${ctr.toFixed(1)}% CTR)` : ''} · {c.conversions}{' '}
                          konversi
                        </div>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-medium text-slate-800 dark:text-slate-200">
                          {c.channelType}
                        </div>
                        <div
                          className={`text-[10px] font-mono ${
                            c.syncSource === 'API_LIVE'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : c.syncSource === 'API_SANDBOX'
                                ? 'text-blue-600 dark:text-blue-400'
                                : 'text-slate-400'
                          }`}
                        >
                          {syncLabel}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                        <div>
                          {formatIDR(c.spent)} / {formatIDR(c.budget)}
                        </div>
                        {c.lastSyncedAt && (
                          <div className="text-[10px] text-slate-400">
                            Sync {formatDateID(c.lastSyncedAt)}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-emerald-600 dark:text-emerald-400">
                        {formatPercent(roi)}
                      </td>
                      <td className="py-2.5 pl-3 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={mutatingId === c.id}
                            onClick={() => handleOpenBudgetModal(c)}
                            aria-label={`Ubah anggaran ${c.name}`}
                          >
                            <Pencil className="w-3 h-3" />
                            <span className="whitespace-nowrap">Budget</span>
                          </Button>
                          <Button
                            size="sm"
                            variant="secondary"
                            disabled={mutatingId === c.id}
                            onClick={() => {
                              const nextStatus = c.status === 'ACTIVE' ? 'PAUSED' : 'ACTIVE';
                              requestConfirm({
                                title: 'Ubah Status Kampanye',
                                message: `Ubah status kampanye "${c.name}" dari ${formatCampaignStatusLabel(c.status)} menjadi ${formatCampaignStatusLabel(nextStatus)}?`,
                                confirmLabel: 'Ya, Ubah Status',
                                onConfirm: async () => {
                                  setMutatingId(c.id);
                                  try {
                                    await mutateMarketingCampaignViaApi(c.id, {
                                      status: nextStatus,
                                    });
                                  } finally {
                                    setMutatingId(null);
                                  }
                                },
                              });
                            }}
                          >
                            <span className="whitespace-nowrap">
                              {formatCampaignStatusLabel(c.status)}
                            </span>
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Surface>

        {/* AI Content Generator + Direct Social Publish */}
        <Surface className="p-4 space-y-3">
          <SectionHeader
            title="Generator Konten AI"
            subtitle={
              genSource === 'gemini'
                ? 'Terhubung ke Gemini AI Server'
                : genSource === 'demo'
                  ? 'Mode Demo (GEMINI_API_KEY belum aktif)'
                  : 'Caption, Deskripsi & Publish Langsung'
            }
          />
          <div className="space-y-2.5 text-xs">
            <div className="flex gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-900">
              {(
                [
                  ['caption', 'Caption'],
                  ['description', 'Deskripsi'],
                  ['script', 'Skrip Video'],
                ] as const
              ).map(([m, lbl]) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setGenMode(m)}
                  className={`flex-1 py-1.5 rounded-md font-medium cursor-pointer ${
                    genMode === m ? 'bg-white dark:bg-slate-800 shadow-sm' : 'text-slate-500'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
            <select
              value={genProductId}
              onChange={(e) => setGenProductId(e.target.value)}
              aria-label="Pilih produk konten"
              className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
            >
              {bizProducts.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <div className="grid grid-cols-2 gap-2">
              <select
                value={genPlatform}
                onChange={(e) =>
                  setGenPlatform(e.target.value as ContentCalendarItem['platform'])
                }
                aria-label="Platform target konten"
                className="px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
              >
                <option value="Instagram">Instagram (API)</option>
                <option value="Instagram Reels">Instagram Reels (API)</option>
                <option value="Facebook Page">Facebook Page (API)</option>
                <option value="TikTok">TikTok (API)</option>
                <option value="Shopee Video">Shopee Video</option>
                <option value="WhatsApp Broadcast">WhatsApp Broadcast</option>
              </select>
              <input
                type="text"
                value={genTone}
                onChange={(e) => setGenTone(e.target.value)}
                placeholder="Gaya bahasa"
                className="px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
              />
            </div>

            {isSocialPublishPlatform(genPlatform) && (
              <div className="space-y-1">
                <input
                  type="url"
                  value={genMediaUrl}
                  onChange={(e) => setGenMediaUrl(e.target.value)}
                  placeholder="URL Gambar / Video publik (wajib untuk IG Graph API Live)"
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                />
                <div className="text-[11px] font-mono text-slate-500">
                  Status Publish {genPlatform}:{' '}
                  {genTargetConnection
                    ? `TERHUBUNG (${genTargetConnection.mode})`
                    : 'BELUM TERHUBUNG OAUTH'}
                </div>
              </div>
            )}

            <Button
              size="sm"
              className="w-full"
              disabled={genLoading}
              onClick={handleGenerateCopy}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{genLoading ? 'Menyusun Materi...' : 'Buat Materi Promosi'}</span>
            </Button>

            {genOutput && (
              <div className="space-y-2 pt-1">
                <textarea
                  rows={5}
                  value={genOutput}
                  onChange={(e) => setGenOutput(e.target.value)}
                  className="w-full p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs leading-relaxed"
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      navigator.clipboard?.writeText(genOutput);
                      pushToast({ title: 'Teks Disalin', variant: 'info' });
                    }}
                  >
                    Salin Teks
                  </Button>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Button size="sm" variant="secondary" onClick={handleSaveToCalendar}>
                      Simpan ke Kalender
                    </Button>
                    {isSocialPublishPlatform(genPlatform) && (
                      <Button
                        size="sm"
                        disabled={publishingId === 'ai-studio'}
                        onClick={handlePublishGeneratedContent}
                        data-testid="btn-publish-ai-content"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span className="whitespace-nowrap">
                          {publishingId === 'ai-studio'
                            ? 'Menerbitkan...'
                            : 'Terbitkan via API'}
                        </span>
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        </Surface>
      </div>

      {/* Content Calendar */}
      <Surface className="p-4 space-y-3">
        <SectionHeader
          title="Kalender Konten & Publikasi Sosial Media"
          subtitle="Terbitkan draf konten langsung ke Instagram, Facebook Page, atau TikTok melalui koneksi API."
        />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {bizContents.map((item) => {
            const canPublish = isSocialPublishPlatform(item.platform);
            const itemStatusColor =
              item.status === 'PUBLISHED'
                ? 'text-emerald-600 dark:text-emerald-400'
                : item.status === 'FAILED'
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-slate-500 dark:text-slate-400';

            return (
              <div
                key={item.id}
                className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-2 text-xs"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                      <Calendar className="w-3 h-3" />
                      {item.scheduledDate}
                    </span>
                    <span className={`font-semibold ${itemStatusColor}`}>
                      {formatContentStatusLabel(item.status)}
                    </span>
                  </div>
                  <div className="font-semibold text-slate-900 dark:text-white">{item.title}</div>
                  <div className="text-[11px] text-slate-500">
                    {item.platform} · {formatContentTypeLabel(item.contentType)}
                  </div>
                  <p className="text-slate-600 dark:text-slate-300 line-clamp-3">
                    {item.copyText}
                  </p>
                  {item.externalPostId && (
                    <div className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400 flex items-center justify-between gap-2 pt-1">
                      <span className="truncate">Post ID: {item.externalPostId}</span>
                      {item.permalink && (
                        <a
                          href={item.permalink}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-0.5 hover:underline shrink-0"
                        >
                          <span>Lihat</span>
                          <ExternalLink className="w-2.5 h-2.5" />
                        </a>
                      )}
                    </div>
                  )}
                  {item.publishError && (
                    <div className="text-[11px] text-rose-600 dark:text-rose-400">
                      {item.publishError}
                    </div>
                  )}
                </div>

                {canPublish && item.status !== 'PUBLISHED' && (
                  <div className="pt-2 border-t border-slate-200/70 dark:border-slate-800 flex justify-end">
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={publishingId === item.id}
                      onClick={() => {
                        const targetPlatform = item.platform as SocialPublishPlatform;
                        requestConfirm({
                          title: `Terbitkan "${item.title}"?`,
                          message: `Kirim materi ini ke ${targetPlatform} via API sekarang?`,
                          confirmLabel: 'Ya, Terbitkan Sekarang',
                          onConfirm: async () => {
                            setPublishingId(item.id);
                            try {
                              await publishContentItemViaApi({
                                contentId: item.id,
                                platform: targetPlatform,
                                title: item.title,
                                copyText: item.copyText,
                                productId: item.productId,
                                contentType: item.contentType,
                              });
                            } finally {
                              setPublishingId(null);
                            }
                          },
                        });
                      }}
                    >
                      <Send className="w-3 h-3" />
                      <span className="whitespace-nowrap">
                        {publishingId === item.id
                          ? 'Menerbitkan...'
                          : item.status === 'FAILED'
                            ? 'Coba Terbitkan Ulang'
                            : 'Terbitkan via API'}
                      </span>
                    </Button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </Surface>

      {/* Create Campaign Modal */}
      <Modal
        open={cmpModalOpen}
        onClose={() => setCmpModalOpen(false)}
        title="Buat Kampanye Iklan Baru"
        maxWidth="max-w-md"
      >
        <form onSubmit={handleCreateCampaign} className="space-y-3.5">
          <div>
            <label className="block text-xs font-medium mb-1">Nama Kampanye</label>
            <input
              type="text"
              required
              value={cmpName}
              onChange={(e) => setCmpName(e.target.value)}
              placeholder="Misal: Promo Payday Skincare Flash Sale"
              className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Kanal Iklan</label>
              <select
                value={cmpChannel}
                onChange={(e) => setCmpChannel(e.target.value as CampaignChannelOption)}
                className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
              >
                <option value="Instagram Ads">Meta / Instagram Ads</option>
                <option value="TikTok Ads">TikTok Ads</option>
                <option value="Shopee">Shopee Ads</option>
                <option value="Tokopedia">Tokopedia Ads</option>
                <option value="Google Ads">Google &amp; YouTube Ads</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Anggaran (IDR)</label>
              <input
                type="number"
                min={50000}
                step={50000}
                value={cmpBudget}
                onChange={(e) => setCmpBudget(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
              />
            </div>
          </div>

          <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-300">
            {selectedModalConnection ? (
              <span>
                Terhubung ke{' '}
                <strong className="text-emerald-600 dark:text-emerald-400">
                  {selectedModalConnection.adAccountName || selectedModalConnection.shortLabel} (
                  {selectedModalConnection.mode})
                </strong>{' '}
                — kampanye akan dikirim langsung ke API platform iklan.
              </span>
            ) : (
              <span>
                Akun API untuk kanal ini belum terhubung via OAuth. Kampanye akan disimpan lokal
                (hubungkan di Integrasi &rarr; Ads &amp; Sosmed API untuk sinkronisasi otomatis).
              </span>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium mb-1">Produk Fokus</label>
            <select
              value={cmpProductId}
              onChange={(e) => setCmpProductId(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
            >
              {bizProducts.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setCmpModalOpen(false)}>
              Batal
            </Button>
            <Button type="submit">
              <Megaphone className="w-3.5 h-3.5" />
              <span>Luncurkan Kampanye</span>
            </Button>
          </div>
        </form>
      </Modal>

      {/* Edit Campaign Budget Modal */}
      <Modal
        open={Boolean(budgetTarget)}
        onClose={() => setBudgetTarget(null)}
        title="Atur Ulang Anggaran Kampanye"
        maxWidth="max-w-sm"
      >
        {budgetTarget && (
          <form onSubmit={handleSubmitBudgetUpdate} className="space-y-3.5">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Kampanye:{' '}
              <span className="font-semibold text-slate-900 dark:text-white">
                {budgetTarget.name}
              </span>{' '}
              ({budgetTarget.channelType})
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Anggaran Baru (IDR)</label>
              <input
                type="number"
                min={50000}
                step={50000}
                required
                value={budgetInput}
                onChange={(e) => setBudgetInput(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
              />
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <Button
                type="button"
                variant="secondary"
                onClick={() => setBudgetTarget(null)}
              >
                Batal
              </Button>
              <Button type="submit" disabled={mutatingId === budgetTarget.id}>
                <span>Simpan Anggaran</span>
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
