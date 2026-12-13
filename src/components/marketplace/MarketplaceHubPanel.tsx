import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  ClipboardCopy,
  DownloadCloud,
  ExternalLink,
  KeyRound,
  Link2,
  Link2Off,
  Radio,
  RefreshCw,
  ShieldCheck,
  Store,
  Webhook,
} from 'lucide-react';
import { useAppStore } from '../../stores/useAppStore';
import { requestConfirm } from '../../stores/useConfirmStore';
import type { MarketplaceConnectionSummary, MarketplaceProviderId } from '../../types/domain';
import {
  connectMarketplaceDirect,
  disconnectMarketplaceProvider,
  pullMarketplaceOrders,
  requestMarketplaceAuthUrl,
  triggerSandboxMarketplaceWebhook,
} from '../../utils/marketplaceApiClient';
import { MARKETPLACE_PROVIDER_LIST, MARKETPLACE_PROVIDER_META } from '../../utils/marketplaceSync';
import { formatDateID } from '../../utils/formatters';
import { Button, SectionHeader, Surface } from '../ui/Primitives';

interface MarketplaceHubPanelProps {
  onOpenQueueTab?: () => void;
}

export function MarketplaceHubPanel({ onOpenQueueTab }: MarketplaceHubPanelProps) {
  const activeBusinessId = useAppStore((s) => s.activeBusinessId);
  const marketplaceConnections = useAppStore((s) => s.marketplaceConnections);
  const refreshMarketplaceStatus = useAppStore((s) => s.refreshMarketplaceStatus);
  const ingestMarketplaceOrder = useAppStore((s) => s.ingestMarketplaceOrder);
  const marketplaceOrderQueue = useAppStore((s) => s.marketplaceOrderQueue) || [];
  const marketplaceSyncLogs = useAppStore((s) => s.marketplaceSyncLogs) || [];
  const pushToast = useAppStore((s) => s.pushToast);

  const [busyProvider, setBusyProvider] = useState<string | null>(null);
  const [refreshingAll, setRefreshingAll] = useState(false);
  const [expandedEndpoints, setExpandedEndpoints] = useState<MarketplaceProviderId | null>(null);
  const popupIntervalRef = useRef<number | null>(null);

  useEffect(() => {
    void refreshMarketplaceStatus();
    return () => {
      if (popupIntervalRef.current !== null) {
        window.clearInterval(popupIntervalRef.current);
      }
    };
  }, [refreshMarketplaceStatus]);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const data = event.data as {
        type?: string;
        provider?: MarketplaceProviderId;
        shopName?: string;
        mode?: string;
      } | null;
      if (data?.type === 'MARKETPLACE_OAUTH_SUCCESS' && data.provider) {
        const meta = MARKETPLACE_PROVIDER_META[data.provider];
        void refreshMarketplaceStatus();
        setBusyProvider(null);
        pushToast({
          title: `${meta?.shortLabel || data.provider} Terhubung (${data.mode || 'SANDBOX'})`,
          description: data.shopName
            ? `Toko "${data.shopName}" berhasil diotorisasi via OAuth 2.0.`
            : 'Token OAuth tersimpan aman di server.',
          variant: 'success',
        });
      }
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [pushToast, refreshMarketplaceStatus]);

  const connectionsById = useMemo(() => {
    const map = new Map<MarketplaceProviderId, MarketplaceConnectionSummary>();
    for (const c of marketplaceConnections) {
      map.set(c.providerId, c);
    }
    return map;
  }, [marketplaceConnections]);

  const pendingQueueCount = useMemo(
    () =>
      marketplaceOrderQueue.filter(
        (q) => q.businessId === activeBusinessId && q.status === 'PENDING_REVIEW'
      ).length,
    [marketplaceOrderQueue, activeBusinessId]
  );

  const recentLogs = useMemo(
    () => marketplaceSyncLogs.filter((l) => l.businessId === activeBusinessId).slice(0, 6),
    [marketplaceSyncLogs, activeBusinessId]
  );

  const connectedCount = marketplaceConnections.filter((c) => c.connected).length;
  const liveConfiguredCount = marketplaceConnections.filter((c) => c.configured).length;

  const copyValue = async (val: string, label: string) => {
    try {
      await navigator.clipboard.writeText(val);
      pushToast({ title: `${label} Disalin`, description: val, variant: 'success' });
    } catch {
      pushToast({ title: label, description: val, variant: 'info' });
    }
  };

  const handleOAuthConnect = async (provider: MarketplaceProviderId) => {
    setBusyProvider(`connect:${provider}`);
    try {
      const { authUrl } = await requestMarketplaceAuthUrl(provider);
      const popup = window.open(
        authUrl,
        `mp_oauth_${provider}`,
        'width=560,height=680,noopener=no,noreferrer=no'
      );
      if (!popup) {
        setBusyProvider(null);
        pushToast({
          title: 'Popup OAuth Diblokir Browser',
          description: 'Izinkan popup untuk situs ini agar proses otorisasi marketplace dapat berjalan.',
          variant: 'warning',
        });
        return;
      }

      if (popupIntervalRef.current !== null) {
        window.clearInterval(popupIntervalRef.current);
      }
      // Fallback polling when popup closes without postMessage
      popupIntervalRef.current = window.setInterval(() => {
        if (popup.closed) {
          if (popupIntervalRef.current !== null) {
            window.clearInterval(popupIntervalRef.current);
            popupIntervalRef.current = null;
          }
          setBusyProvider(null);
          void refreshMarketplaceStatus();
        }
      }, 650);
    } catch (err) {
      setBusyProvider(null);
      pushToast({
        title: 'Gagal Memulai OAuth',
        description: err instanceof Error ? err.message : 'Terjadi kesalahan server.',
        variant: 'error',
      });
    }
  };

  const handleDirectConnect = async (provider: MarketplaceProviderId) => {
    setBusyProvider(`connect:${provider}`);
    try {
      const result = await connectMarketplaceDirect(provider);
      await refreshMarketplaceStatus();
      pushToast({
        title: `${MARKETPLACE_PROVIDER_META[provider].shortLabel} Terhubung (${result.mode || 'SANDBOX'})`,
        description: result.detail,
        variant: 'success',
      });
    } catch (err) {
      pushToast({
        title: 'Gagal Menghubungkan API',
        description: err instanceof Error ? err.message : 'Periksa konfigurasi server.',
        variant: 'error',
      });
    } finally {
      setBusyProvider(null);
    }
  };

  const handleDisconnect = (provider: MarketplaceProviderId) => {
    const label = MARKETPLACE_PROVIDER_META[provider].shortLabel;
    requestConfirm({
      title: `Putuskan Koneksi ${label}?`,
      message: `Token akses server untuk ${label} akan dihapus. Pesanan lama tetap tersimpan aman di Dropship OS.`,
      confirmLabel: 'Ya, Putuskan Koneksi',
      danger: true,
      onConfirm: async () => {
        setBusyProvider(`disconnect:${provider}`);
        try {
          await disconnectMarketplaceProvider(provider);
          await refreshMarketplaceStatus();
          pushToast({
            title: `${label} Diputuskan`,
            description: 'Koneksi token server telah dibersihkan.',
            variant: 'info',
          });
        } catch (err) {
          pushToast({
            title: 'Gagal Memutuskan Koneksi',
            description: err instanceof Error ? err.message : 'Kesalahan jaringan.',
            variant: 'error',
          });
        } finally {
          setBusyProvider(null);
        }
      },
    });
  };

  const handlePullOrders = async (provider: MarketplaceProviderId) => {
    setBusyProvider(`pull:${provider}`);
    try {
      const res = await pullMarketplaceOrders(provider);
      let autoCreated = 0;
      let queued = 0;
      let duplicate = 0;
      for (const order of res.orders) {
        const outcome = ingestMarketplaceOrder(order, {
          source: 'PULL_ORDERS',
          silentToast: true,
        });
        if (outcome.outcome === 'AUTO_CREATED') autoCreated++;
        else if (outcome.outcome === 'QUEUED_FOR_REVIEW') queued++;
        else duplicate++;
      }

      await refreshMarketplaceStatus();
      pushToast({
        title: `Tarik Pesanan ${MARKETPLACE_PROVIDER_META[provider].shortLabel} (${res.mode})`,
        description: `${autoCreated} auto-dibuat (SKU cocok) · ${queued} masuk Antrean Review SKU${
          duplicate > 0 ? ` · ${duplicate} sudah ada` : ''
        }.`,
        variant: queued > 0 ? 'warning' : 'success',
      });
    } catch (err) {
      pushToast({
        title: 'Gagal Menarik Pesanan',
        description: err instanceof Error ? err.message : 'Kesalahan server.',
        variant: 'error',
      });
    } finally {
      setBusyProvider(null);
    }
  };

  const handleTriggerWebhook = async (provider: MarketplaceProviderId, matchedSku: boolean) => {
    setBusyProvider(`webhook:${provider}:${matchedSku ? 'match' : 'unmatch'}`);
    try {
      const res = await triggerSandboxMarketplaceWebhook(provider, matchedSku);
      pushToast({
        title: `Simulasi Webhook ${MARKETPLACE_PROVIDER_META[provider].shortLabel}`,
        description:
          res.detail ||
          `Event webhook (${res.externalOrderId || 'baru'}) dikirim ke stream SSE real-time.`,
        variant: 'info',
      });
    } catch (err) {
      pushToast({
        title: 'Simulasi Webhook Gagal',
        description: err instanceof Error ? err.message : 'Kesalahan server.',
        variant: 'error',
      });
    } finally {
      setBusyProvider(null);
    }
  };

  return (
    <div className="space-y-4" data-testid="marketplace-hub-panel">
      {/* Top Metric Summary Strip */}
      <Surface className="p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex flex-wrap items-center gap-6">
          <div>
            <div className="text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Adapter Terhubung
            </div>
            <div className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white">
              {connectedCount} / {MARKETPLACE_PROVIDER_LIST.length}
            </div>
          </div>
          <div className="h-8 w-px bg-slate-200 dark:bg-slate-800 hidden sm:block" />
          <div>
            <div className="text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Mode Operasional Server
            </div>
            <div className="text-sm font-semibold font-mono text-slate-900 dark:text-white">
              {liveConfiguredCount > 0 ? `${liveConfiguredCount} LIVE · ` : ''}
              {MARKETPLACE_PROVIDER_LIST.length - liveConfiguredCount} SANDBOX SIAP UJI
            </div>
          </div>
          <div className="h-8 w-px bg-slate-200 dark:bg-slate-800 hidden sm:block" />
          <div>
            <div className="text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Antrean Review SKU
            </div>
            <div
              className={`text-lg font-bold font-mono tabular-nums ${
                pendingQueueCount > 0
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-emerald-600 dark:text-emerald-400'
              }`}
            >
              {pendingQueueCount} pesanan
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onOpenQueueTab && pendingQueueCount > 0 && (
            <Button size="sm" variant="secondary" onClick={onOpenQueueTab}>
              <span>Buka Antrean Review SKU ({pendingQueueCount})</span>
            </Button>
          )}
          <Button
            size="sm"
            variant="secondary"
            disabled={refreshingAll}
            onClick={async () => {
              setRefreshingAll(true);
              await refreshMarketplaceStatus();
              setRefreshingAll(false);
            }}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshingAll ? 'animate-spin' : ''}`} />
            <span>Segarkan Koneksi</span>
          </Button>
        </div>
      </Surface>

      {/* 6 Marketplace Adapter Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {MARKETPLACE_PROVIDER_LIST.map((providerId) => {
          const meta = MARKETPLACE_PROVIDER_META[providerId];
          const conn = connectionsById.get(providerId);
          const isConnected = Boolean(conn?.connected);
          const isOAuth = conn
            ? conn.authType === 'oauth_popup'
            : providerId !== 'tokopedia_legacy' && providerId !== 'blibli';
          const mode = conn?.mode || 'SANDBOX';
          const isExpanded = expandedEndpoints === providerId;

          return (
            <Surface
              key={providerId}
              data-testid={`marketplace-card-${providerId}`}
              className="p-4 flex flex-col justify-between gap-3.5"
            >
              <div className="space-y-3">
                {/* Header */}
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 flex items-center justify-center shrink-0">
                      <Store className={`w-4 h-4 ${meta.badgeColor}`} />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-slate-900 dark:text-white truncate">
                        {meta.shortLabel}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {meta.protocolNote}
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
                    <span className="text-[11px] font-mono font-semibold text-slate-700 dark:text-slate-300">
                      {isConnected ? `AKTIF · ${mode}` : mode}
                    </span>
                  </div>
                </div>

                {/* Shop Info / Status Line */}
                <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800 space-y-1 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500">Toko Terhubung</span>
                    <span className="font-semibold text-slate-900 dark:text-white truncate max-w-[180px]">
                      {isConnected ? conn?.shopName || 'Terhubung' : 'Belum diotorisasi'}
                    </span>
                  </div>
                  {isConnected && conn?.shopId && (
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="text-slate-500">Shop / Merchant ID</span>
                      <span className="font-mono text-slate-700 dark:text-slate-300">
                        {conn.shopId}
                      </span>
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="text-slate-500">Sinkronisasi Terakhir</span>
                    <span className="font-mono text-slate-600 dark:text-slate-400">
                      {conn?.lastSyncAt ? formatDateID(conn.lastSyncAt) : 'Belum pernah'}
                    </span>
                  </div>
                </div>

                {/* Endpoints collapsible */}
                <div className="text-[11px]">
                  <button
                    type="button"
                    onClick={() => setExpandedEndpoints(isExpanded ? null : providerId)}
                    className="text-blue-600 dark:text-blue-400 hover:underline font-medium flex items-center gap-1 cursor-pointer"
                  >
                    <Webhook className="w-3 h-3" />
                    <span>
                      {isExpanded
                        ? 'Sembunyikan URL Callback & Webhook'
                        : 'Lihat URL Callback & Webhook'}
                    </span>
                  </button>
                  {isExpanded && conn && (
                    <div className="mt-2 space-y-1.5 p-2.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                      {conn.callbackUrl && (
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-[10px] uppercase text-slate-400">OAuth Redirect</div>
                            <div className="font-mono text-[10px] text-slate-700 dark:text-slate-300 truncate">
                              {conn.callbackUrl}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => void copyValue(conn.callbackUrl!, 'Callback URL')}
                            className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer shrink-0"
                            aria-label={`Salin callback ${providerId}`}
                          >
                            <ClipboardCopy className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-[10px] uppercase text-slate-400">Webhook Endpoint</div>
                          <div className="font-mono text-[10px] text-slate-700 dark:text-slate-300 truncate">
                            {conn.webhookUrl}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => void copyValue(conn.webhookUrl, 'Webhook URL')}
                          className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer shrink-0"
                          aria-label={`Salin webhook ${providerId}`}
                        >
                          <ClipboardCopy className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Action Controls */}
              <div className="pt-3 border-t border-slate-200/80 dark:border-slate-800 space-y-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {!isConnected ? (
                    isOAuth ? (
                      <Button
                        size="sm"
                        data-testid={`btn-connect-${providerId}`}
                        disabled={busyProvider === `connect:${providerId}`}
                        onClick={() => void handleOAuthConnect(providerId)}
                      >
                        <Link2 className="w-3.5 h-3.5" />
                        <span>
                          {busyProvider === `connect:${providerId}`
                            ? 'Menunggu OAuth...'
                            : 'Hubungkan OAuth'}
                        </span>
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        data-testid={`btn-connect-${providerId}`}
                        disabled={busyProvider === `connect:${providerId}`}
                        onClick={() => void handleDirectConnect(providerId)}
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                        <span>
                          {busyProvider === `connect:${providerId}`
                            ? 'Menghubungkan...'
                            : 'Hubungkan API Server'}
                        </span>
                      </Button>
                    )
                  ) : (
                    <>
                      <Button
                        size="sm"
                        data-testid={`btn-pull-orders-${providerId}`}
                        disabled={busyProvider === `pull:${providerId}`}
                        onClick={() => void handlePullOrders(providerId)}
                      >
                        <DownloadCloud className="w-3.5 h-3.5" />
                        <span>
                          {busyProvider === `pull:${providerId}`
                            ? 'Menarik...'
                            : 'Tarik Pesanan'}
                        </span>
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={busyProvider === `disconnect:${providerId}`}
                        onClick={() => handleDisconnect(providerId)}
                      >
                        <Link2Off className="w-3.5 h-3.5 text-rose-500" />
                        <span>Putus</span>
                      </Button>
                    </>
                  )}
                </div>

                {/* Sandbox Webhook Simulator Row (tests real-time SSE pipeline) */}
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <button
                    type="button"
                    data-testid={`btn-sim-webhook-match-${providerId}`}
                    disabled={busyProvider !== null}
                    onClick={() => void handleTriggerWebhook(providerId, true)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <Radio className="w-3 h-3 text-emerald-500" />
                    <span>Simulasi Webhook (SKU Cocok)</span>
                  </button>
                  <button
                    type="button"
                    data-testid={`btn-sim-webhook-unmatch-${providerId}`}
                    disabled={busyProvider !== null}
                    onClick={() => void handleTriggerWebhook(providerId, false)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <Radio className="w-3 h-3 text-amber-500" />
                    <span>Simulasi SKU Baru</span>
                  </button>
                </div>
              </div>
            </Surface>
          );
        })}
      </div>

      {/* Compact Recent Sync Activity Log */}
      {recentLogs.length > 0 && (
        <Surface className="p-4 space-y-2.5">
          <SectionHeader
            title="Riwayat Aktivitas API Marketplace Terbaru"
            subtitle="Catatan otomatis tarik pesanan, webhook SSE real-time, dorong resi AWB, sinkronisasi stok, dan settlement."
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
                    {MARKETPLACE_PROVIDER_META[log.provider]?.shortLabel || log.provider}
                  </span>
                  <span className="font-mono text-[10px] text-slate-400 shrink-0">
                    {log.action}
                  </span>
                  <span className="text-slate-600 dark:text-slate-300 truncate">{log.summary}</span>
                </div>
                <span className="font-mono text-[11px] text-slate-400 shrink-0">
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
