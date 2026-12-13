import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  ClipboardCopy,
  Link2,
  Link2Off,
  Megaphone,
  RefreshCw,
  Send,
  ShieldCheck,
  Webhook,
} from 'lucide-react';
import { useAppStore } from '../../stores/useAppStore';
import { requestConfirm } from '../../stores/useConfirmStore';
import type {
  MarketingApiProviderId,
  MarketingConnectionSummary,
} from '../../types/domain';
import {
  disconnectMarketingProvider,
  requestMarketingAuthUrl,
} from '../../utils/marketingApiClient';
import { formatDateID } from '../../utils/formatters';
import { Button, SectionHeader, Surface } from '../ui/Primitives';

const MARKETING_PROVIDER_ORDER: MarketingApiProviderId[] = [
  'meta_ads',
  'tiktok_ads',
  'shopee_ads',
  'tokopedia_ads',
  'google_ads',
];

const PROVIDER_SHORT_LABEL: Record<MarketingApiProviderId, string> = {
  meta_ads: 'Meta Ads & IG/FB',
  tiktok_ads: 'TikTok Ads & Business',
  shopee_ads: 'Shopee Ads',
  tokopedia_ads: 'Tokopedia Ads',
  google_ads: 'Google & YouTube Ads',
};

const PROVIDER_ACCENT: Record<MarketingApiProviderId, string> = {
  meta_ads: 'text-blue-600 dark:text-blue-400',
  tiktok_ads: 'text-slate-900 dark:text-white',
  shopee_ads: 'text-orange-600 dark:text-orange-400',
  tokopedia_ads: 'text-emerald-600 dark:text-emerald-400',
  google_ads: 'text-amber-600 dark:text-amber-400',
};

export function MarketingApiHubPanel() {
  const activeBusinessId = useAppStore((s) => s.activeBusinessId);
  const marketingConnections = useAppStore((s) => s.marketingConnections);
  const marketingApiLogs = useAppStore((s) => s.marketingApiLogs) || [];
  const refreshMarketingStatus = useAppStore((s) => s.refreshMarketingStatus);
  const syncMarketingCampaignMetrics = useAppStore((s) => s.syncMarketingCampaignMetrics);
  const appendMarketingApiLog = useAppStore((s) => s.appendMarketingApiLog);
  const setActivePage = useAppStore((s) => s.setActivePage);
  const pushToast = useAppStore((s) => s.pushToast);

  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [refreshingAll, setRefreshingAll] = useState(false);
  const [syncingAll, setSyncingAll] = useState(false);
  const [expandedCallbacks, setExpandedCallbacks] =
    useState<MarketingApiProviderId | null>(null);

  const popupRef = useRef<Window | null>(null);
  const popupIntervalRef = useRef<number | null>(null);

  useEffect(() => {
    void refreshMarketingStatus();
    return () => {
      if (popupIntervalRef.current !== null) {
        window.clearInterval(popupIntervalRef.current);
      }
    };
  }, [refreshMarketingStatus]);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (popupRef.current && event.source !== popupRef.current) return;

      const data = event.data as {
        type?: string;
        scope?: string;
        provider?: MarketingApiProviderId;
        adAccountName?: string;
        mode?: 'LIVE' | 'SANDBOX';
        error?: string;
      } | null;

      if (!data || data.scope !== 'marketing' || !data.provider) return;

      if (popupIntervalRef.current !== null) {
        window.clearInterval(popupIntervalRef.current);
        popupIntervalRef.current = null;
      }
      popupRef.current = null;
      setBusyAction(null);

      const label = PROVIDER_SHORT_LABEL[data.provider] || data.provider;
      if (data.type === 'OAUTH_AUTH_SUCCESS') {
        void refreshMarketingStatus();
        appendMarketingApiLog({
          provider: data.provider,
          action: 'CONNECT',
          mode: data.mode || 'SANDBOX',
          ok: true,
          summary: data.adAccountName
            ? `Akun ${data.adAccountName} berhasil dihubungkan via OAuth 2.0.`
            : 'Koneksi OAuth 2.0 berhasil.',
        });
        pushToast({
          title: `${label} Terhubung (${data.mode || 'SANDBOX'})`,
          description: data.adAccountName
            ? `Akun "${data.adAccountName}" siap untuk sinkronisasi metrik & kontrol kampanye.`
            : 'Token OAuth tersimpan aman di server.',
          variant: 'success',
        });
      } else if (data.type === 'OAUTH_AUTH_ERROR') {
        appendMarketingApiLog({
          provider: data.provider,
          action: 'CONNECT',
          mode: 'SANDBOX',
          ok: false,
          summary: data.error || 'Otorisasi OAuth dibatalkan atau gagal.',
        });
        pushToast({
          title: `Otorisasi ${label} Gagal`,
          description: data.error || 'Silakan periksa konfigurasi OAuth Anda.',
          variant: 'error',
        });
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [appendMarketingApiLog, pushToast, refreshMarketingStatus]);

  const connectionsById = useMemo(() => {
    const map = new Map<MarketingApiProviderId, MarketingConnectionSummary>();
    for (const c of marketingConnections) {
      map.set(c.providerId, c);
    }
    return map;
  }, [marketingConnections]);

  const connectedCount = marketingConnections.filter((c) => c.connected).length;
  const liveConfiguredCount = marketingConnections.filter((c) => c.configured).length;
  const recentLogs = useMemo(
    () => marketingApiLogs.filter((l) => l.businessId === activeBusinessId).slice(0, 8),
    [marketingApiLogs, activeBusinessId]
  );

  const copyText = async (val: string, label: string) => {
    try {
      await navigator.clipboard.writeText(val);
      pushToast({ title: `${label} Disalin`, description: val, variant: 'success' });
    } catch {
      pushToast({ title: label, description: val, variant: 'info' });
    }
  };

  const handleConnectOAuth = async (providerId: MarketingApiProviderId) => {
    setBusyAction(`connect:${providerId}`);
    try {
      const { authUrl } = await requestMarketingAuthUrl(providerId);
      const popup = window.open(
        authUrl,
        `mkt_oauth_${providerId}`,
        'width=580,height=700'
      );
      if (!popup) {
        setBusyAction(null);
        pushToast({
          title: 'Popup OAuth Diblokir Browser',
          description:
            'Izinkan jendela popup pada browser ini agar proses otorisasi Ads & Sosmed dapat berjalan.',
          variant: 'warning',
        });
        return;
      }
      popupRef.current = popup;
      if (popupIntervalRef.current !== null) {
        window.clearInterval(popupIntervalRef.current);
      }
      popupIntervalRef.current = window.setInterval(() => {
        if (popup.closed) {
          if (popupIntervalRef.current !== null) {
            window.clearInterval(popupIntervalRef.current);
            popupIntervalRef.current = null;
          }
          popupRef.current = null;
          setBusyAction(null);
          void refreshMarketingStatus();
        }
      }, 650);
    } catch (err) {
      setBusyAction(null);
      pushToast({
        title: 'Gagal Memulai OAuth',
        description: err instanceof Error ? err.message : 'Kesalahan server.',
        variant: 'error',
      });
    }
  };

  const handleDisconnect = (providerId: MarketingApiProviderId) => {
    const label = PROVIDER_SHORT_LABEL[providerId];
    requestConfirm({
      title: `Putuskan Koneksi ${label}?`,
      message: `Token OAuth server untuk ${label} akan dihapus. Data kampanye yang sudah tersinkronisasi tetap tersimpan di halaman Pemasaran.`,
      confirmLabel: 'Ya, Putuskan Koneksi',
      danger: true,
      onConfirm: async () => {
        setBusyAction(`disconnect:${providerId}`);
        try {
          await disconnectMarketingProvider(providerId);
          appendMarketingApiLog({
            provider: providerId,
            action: 'DISCONNECT',
            mode: connectionsById.get(providerId)?.mode || 'SANDBOX',
            ok: true,
            summary: `Koneksi ${label} diputuskan oleh operator.`,
          });
          await refreshMarketingStatus();
          pushToast({
            title: `${label} Diputuskan`,
            description: 'Token server telah dibersihkan.',
            variant: 'info',
          });
        } catch (err) {
          pushToast({
            title: 'Gagal Memutuskan Koneksi',
            description: err instanceof Error ? err.message : 'Kesalahan jaringan.',
            variant: 'error',
          });
        } finally {
          setBusyAction(null);
        }
      },
    });
  };

  const handleSyncSingle = async (providerId: MarketingApiProviderId) => {
    setBusyAction(`sync:${providerId}`);
    try {
      await syncMarketingCampaignMetrics(providerId);
    } finally {
      setBusyAction(null);
    }
  };

  const handleSyncAll = async () => {
    setSyncingAll(true);
    try {
      await syncMarketingCampaignMetrics();
    } finally {
      setSyncingAll(false);
    }
  };

  return (
    <div className="space-y-4" data-testid="marketing-api-hub-panel">
      {/* Top Status & Quick Action Strip */}
      <Surface className="p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex flex-wrap items-center gap-6">
          <div>
            <div className="text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Kanal Ads &amp; Sosmed Terhubung
            </div>
            <div className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white">
              {connectedCount} / {MARKETING_PROVIDER_ORDER.length}
            </div>
          </div>
          <div className="h-8 w-px bg-slate-200 dark:bg-slate-800 hidden sm:block" />
          <div>
            <div className="text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Mode Operasional Server
            </div>
            <div className="text-sm font-semibold font-mono tabular-nums text-slate-900 dark:text-white">
              {liveConfiguredCount > 0 ? `${liveConfiguredCount} LIVE · ` : ''}
              {MARKETING_PROVIDER_ORDER.length - liveConfiguredCount} SANDBOX SIAP UJI
            </div>
          </div>
          <div className="h-8 w-px bg-slate-200 dark:bg-slate-800 hidden sm:block" />
          <div>
            <div className="text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Publish Organik Aktif
            </div>
            <div className="text-sm font-semibold font-mono text-slate-900 dark:text-white">
              Meta (IG &amp; FB) · TikTok
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Button
            size="sm"
            variant="secondary"
            disabled={syncingAll || connectedCount === 0}
            onClick={() => void handleSyncAll()}
            data-testid="btn-sync-all-marketing"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncingAll ? 'animate-spin' : ''}`} />
            <span className="whitespace-nowrap">Sinkronkan Metrik ({connectedCount})</span>
          </Button>
          <Button
            size="sm"
            variant="secondary"
            disabled={refreshingAll}
            onClick={async () => {
              setRefreshingAll(true);
              await refreshMarketingStatus();
              setRefreshingAll(false);
            }}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshingAll ? 'animate-spin' : ''}`} />
            <span className="whitespace-nowrap">Segarkan Status</span>
          </Button>
          <Button size="sm" onClick={() => setActivePage('marketing')}>
            <Megaphone className="w-3.5 h-3.5" />
            <span className="whitespace-nowrap">Kelola di Pemasaran</span>
          </Button>
        </div>
      </Surface>

      {/* 5 Provider Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {MARKETING_PROVIDER_ORDER.map((providerId) => {
          const conn = connectionsById.get(providerId);
          const isConnected = Boolean(conn?.connected);
          const mode = conn?.mode || 'SANDBOX';
          const isExpanded = expandedCallbacks === providerId;
          const label = conn?.displayName || PROVIDER_SHORT_LABEL[providerId];

          return (
            <Surface
              key={providerId}
              data-testid={`marketing-card-${providerId}`}
              className="p-4 flex flex-col justify-between gap-3.5"
            >
              <div className="space-y-3">
                {/* Header */}
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 flex items-center justify-center shrink-0">
                      <Megaphone className={`w-4 h-4 ${PROVIDER_ACCENT[providerId]}`} />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-slate-900 dark:text-white truncate">
                        {label}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {conn?.apiProtocolSummary || 'OAuth 2.0 + Server Token Vault'}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0 pt-0.5">
                    <span
                      className={`w-2 h-2 rounded-full ${
                        isConnected
                          ? 'bg-emerald-500'
                          : conn?.configured
                            ? 'bg-amber-500'
                            : 'bg-slate-400'
                      }`}
                    />
                    <span className="text-[11px] font-mono font-semibold text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {isConnected ? `AKTIF · ${mode}` : mode}
                    </span>
                  </div>
                </div>

                {/* Account Connection Info */}
                <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800 space-y-1 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500">Akun Iklan</span>
                    <span className="font-semibold text-slate-900 dark:text-white truncate max-w-[190px]">
                      {isConnected ? conn?.adAccountName || 'Terhubung' : 'Belum diotorisasi'}
                    </span>
                  </div>
                  {isConnected && conn?.adAccountId && (
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="text-slate-500">Account ID</span>
                      <span className="font-mono text-slate-700 dark:text-slate-300 tabular-nums">
                        {conn.adAccountId}
                      </span>
                    </div>
                  )}
                  {conn?.supportsOrganicPublish && (
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="text-slate-500">Halaman / Profil</span>
                      <span className="text-slate-700 dark:text-slate-300 truncate max-w-[180px]">
                        {isConnected
                          ? conn.socialPageName || 'Siap Publish Konten'
                          : 'Dukung Publish Organik'}
                      </span>
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="text-slate-500">Sinkronisasi Terakhir</span>
                    <span className="font-mono tabular-nums text-slate-600 dark:text-slate-400">
                      {conn?.lastSyncAt ? formatDateID(conn.lastSyncAt) : 'Belum pernah'}
                    </span>
                  </div>
                </div>

                {/* Collapsible OAuth Callback & Scopes */}
                <div className="text-[11px]">
                  <button
                    type="button"
                    onClick={() => setExpandedCallbacks(isExpanded ? null : providerId)}
                    className="text-blue-600 dark:text-blue-400 hover:underline font-medium flex items-center gap-1 cursor-pointer"
                  >
                    <Webhook className="w-3 h-3" />
                    <span>
                      {isExpanded
                        ? 'Sembunyikan URL Callback & Scope'
                        : 'Lihat URL Callback OAuth & Variabel Server'}
                    </span>
                  </button>
                  {isExpanded && conn && (
                    <div className="mt-2 space-y-2 p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-[10px] uppercase text-slate-400">
                            OAuth Redirect URI
                          </div>
                          <div className="font-mono text-[10px] text-slate-700 dark:text-slate-300 truncate">
                            {conn.callbackUrl}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => void copyText(conn.callbackUrl, 'OAuth Callback URL')}
                          className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer shrink-0"
                          aria-label={`Salin callback ${providerId}`}
                        >
                          <ClipboardCopy className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <div>
                        <div className="text-[10px] uppercase text-slate-400">
                          Env Server (.env)
                        </div>
                        <div className="font-mono text-[10px] text-slate-600 dark:text-slate-400">
                          {conn.envVars.join(' · ')}
                        </div>
                      </div>
                      {conn.scopes.length > 0 && (
                        <div>
                          <div className="text-[10px] uppercase text-slate-400">OAuth Scopes</div>
                          <div className="font-mono text-[10px] text-slate-600 dark:text-slate-400 break-all">
                            {conn.scopes.join(', ')}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Action Footer */}
              <div className="pt-3 border-t border-slate-200/80 dark:border-slate-800 flex flex-wrap items-center gap-1.5">
                {!isConnected ? (
                  <Button
                    size="sm"
                    data-testid={`btn-connect-marketing-${providerId}`}
                    disabled={busyAction === `connect:${providerId}`}
                    onClick={() => void handleConnectOAuth(providerId)}
                  >
                    <Link2 className="w-3.5 h-3.5" />
                    <span className="whitespace-nowrap">
                      {busyAction === `connect:${providerId}`
                        ? 'Menunggu OAuth...'
                        : 'Hubungkan via OAuth'}
                    </span>
                  </Button>
                ) : (
                  <>
                    <Button
                      size="sm"
                      data-testid={`btn-sync-marketing-${providerId}`}
                      disabled={busyAction === `sync:${providerId}`}
                      onClick={() => void handleSyncSingle(providerId)}
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${
                          busyAction === `sync:${providerId}` ? 'animate-spin' : ''
                        }`}
                      />
                      <span className="whitespace-nowrap">
                        {busyAction === `sync:${providerId}`
                          ? 'Menyinkronkan...'
                          : 'Sinkronkan Metrik'}
                      </span>
                    </Button>
                    {conn?.supportsOrganicPublish && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => setActivePage('marketing')}
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span className="whitespace-nowrap">Terbitkan Konten</span>
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={busyAction === `disconnect:${providerId}`}
                      onClick={() => handleDisconnect(providerId)}
                    >
                      <Link2Off className="w-3.5 h-3.5 text-rose-500" />
                      <span className="whitespace-nowrap">Putus</span>
                    </Button>
                  </>
                )}
              </div>
            </Surface>
          );
        })}
      </div>

      {/* Recent Marketing API Activity Logs */}
      {recentLogs.length > 0 && (
        <Surface className="p-4 space-y-2.5">
          <SectionHeader
            title="Riwayat Aktivitas Ads &amp; Sosmed API Terbaru"
            subtitle="Catatan otorisasi OAuth 2.0, sinkronisasi metrik kampanye, kontrol budget/status, dan publikasi konten organik."
          />
          <div className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
            {recentLogs.map((log) => (
              <div
                key={log.id}
                className="py-2 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1"
              >
                <div className="flex items-center gap-2 min-w-0">
                  {log.ok ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                  ) : (
                    <ShieldCheck className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                  )}
                  <span className="font-semibold text-slate-900 dark:text-white shrink-0">
                    {PROVIDER_SHORT_LABEL[log.provider] || log.provider}
                  </span>
                  <span className="font-mono text-[10px] text-slate-400 shrink-0">
                    {log.action} · {log.mode}
                  </span>
                  <span className="text-slate-600 dark:text-slate-300 truncate">
                    {log.summary}
                  </span>
                </div>
                <span className="font-mono tabular-nums text-[11px] text-slate-400 shrink-0">
                  {formatDateID(log.timestamp)}
                </span>
              </div>
            ))}
          </div>
        </Surface>
      )}
    </div>
  );
}
