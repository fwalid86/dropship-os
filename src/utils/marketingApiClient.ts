import type {
  Campaign,
  MarketingApiProviderId,
  MarketingConnectionSummary,
  SocialPublishPlatform,
  SyncedAdCampaignMetric,
} from '../types/domain';
import { apiFetch } from './apiAuthFetch';

export async function fetchMarketingStatuses(): Promise<MarketingConnectionSummary[]> {
  const res = await apiFetch('/api/marketing/status', { credentials: 'include' });
  if (!res.ok) throw new Error('Gagal memuat status integrasi Ads & Sosmed API');
  const json = (await res.json()) as { connections?: MarketingConnectionSummary[] };
  return json.connections || [];
}

export async function requestMarketingAuthUrl(
  provider: MarketingApiProviderId
): Promise<{ authUrl: string; mode: 'LIVE' | 'SANDBOX'; redirectUri: string }> {
  const res = await apiFetch(`/api/marketing/${provider}/auth-url`, {
    credentials: 'include',
  });
  const json = (await res.json()) as {
    ok?: boolean;
    error?: string;
    url?: string;
    authUrl?: string;
    mode?: 'LIVE' | 'SANDBOX';
    redirectUri?: string;
  };
  const resolvedUrl = json.url || json.authUrl;
  if (!res.ok || !resolvedUrl) {
    throw new Error(json.error || 'Gagal membuat URL otorisasi OAuth Ads & Sosmed');
  }
  return {
    authUrl: resolvedUrl,
    mode: json.mode || 'SANDBOX',
    redirectUri: json.redirectUri || '',
  };
}

export async function disconnectMarketingProvider(
  provider: MarketingApiProviderId
): Promise<{ ok: boolean; detail: string }> {
  const res = await apiFetch(`/api/marketing/${provider}/disconnect`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
  });
  const json = (await res.json()) as { ok?: boolean; error?: string; detail?: string };
  if (!res.ok || !json.ok) {
    throw new Error(json.error || 'Gagal memutus koneksi akun Ads & Sosmed');
  }
  return { ok: true, detail: json.detail || 'Koneksi diputuskan.' };
}

export async function syncMarketingMetricsApi(
  providerId?: MarketingApiProviderId
): Promise<{
  ok: boolean;
  campaigns: SyncedAdCampaignMetric[];
  detail: string;
  syncedAt: string;
}> {
  const res = await apiFetch('/api/marketing/metrics/sync', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(providerId ? { providerId } : {}),
  });
  const json = (await res.json()) as {
    ok?: boolean;
    message?: string;
    campaigns?: SyncedAdCampaignMetric[];
    detail?: string;
    syncedAt?: string;
  };
  if (!res.ok || !json.ok) {
    throw new Error(json.message || 'Gagal menyinkronkan metrik kampanye dari API.');
  }
  return {
    ok: true,
    campaigns: json.campaigns || [],
    detail: json.detail || 'Metrik iklan berhasil disinkronkan.',
    syncedAt: json.syncedAt || new Date().toISOString(),
  };
}

export async function createRemoteMarketingCampaignApi(params: {
  provider: MarketingApiProviderId;
  name: string;
  channelType: Campaign['channelType'];
  budget: number;
  productId?: string;
  productName?: string;
}): Promise<{
  ok: boolean;
  mode: 'LIVE' | 'SANDBOX';
  externalCampaignId: string;
  detail: string;
}> {
  const res = await apiFetch(`/api/marketing/${params.provider}/campaigns`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const json = (await res.json()) as {
    ok?: boolean;
    mode?: 'LIVE' | 'SANDBOX';
    externalCampaignId?: string;
    detail?: string;
    message?: string;
  };
  if (!res.ok || !json.ok || !json.externalCampaignId) {
    throw new Error(json.message || 'Gagal membuat kampanye via API.');
  }
  return {
    ok: true,
    mode: json.mode || 'SANDBOX',
    externalCampaignId: json.externalCampaignId,
    detail: json.detail || 'Kampanye dibuat.',
  };
}

export async function mutateRemoteMarketingCampaignApi(params: {
  provider: MarketingApiProviderId;
  externalCampaignId: string;
  status?: 'ACTIVE' | 'PAUSED' | 'ENDED';
  budget?: number;
}): Promise<{
  ok: boolean;
  mode: 'LIVE' | 'SANDBOX';
  status: 'ACTIVE' | 'PAUSED' | 'ENDED';
  budget: number;
  detail: string;
}> {
  const res = await apiFetch(
    `/api/marketing/${params.provider}/campaigns/${encodeURIComponent(params.externalCampaignId)}`,
    {
      method: 'PATCH',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        status: params.status,
        budget: params.budget,
      }),
    }
  );
  const json = (await res.json()) as {
    ok?: boolean;
    mode?: 'LIVE' | 'SANDBOX';
    status?: 'ACTIVE' | 'PAUSED' | 'ENDED';
    budget?: number;
    detail?: string;
    message?: string;
  };
  if (!res.ok || !json.ok) {
    throw new Error(json.message || 'Gagal memperbarui kampanye via API.');
  }
  return {
    ok: true,
    mode: json.mode || 'SANDBOX',
    status: json.status || params.status || 'ACTIVE',
    budget: json.budget ?? params.budget ?? 1_000_000,
    detail: json.detail || 'Kampanye diperbarui.',
  };
}

export async function publishSocialContentViaApi(params: {
  provider: MarketingApiProviderId;
  contentId?: string;
  platform: SocialPublishPlatform;
  title: string;
  copyText: string;
  mediaUrl?: string;
}): Promise<{
  ok: boolean;
  mode: 'LIVE' | 'SANDBOX';
  externalPostId: string;
  publishedAt: string;
  permalink?: string;
  detail: string;
}> {
  const res = await apiFetch(`/api/marketing/${params.provider}/content/publish`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const json = (await res.json()) as {
    ok?: boolean;
    mode?: 'LIVE' | 'SANDBOX';
    externalPostId?: string;
    publishedAt?: string;
    permalink?: string;
    detail?: string;
    message?: string;
  };
  if (!res.ok || !json.ok || !json.externalPostId) {
    throw new Error(json.message || 'Gagal menerbitkan konten ke sosial media.');
  }
  return {
    ok: true,
    mode: json.mode || 'SANDBOX',
    externalPostId: json.externalPostId,
    publishedAt: json.publishedAt || new Date().toISOString(),
    permalink: json.permalink,
    detail: json.detail || 'Konten berhasil diterbitkan.',
  };
}

export function mapChannelToMarketingProvider(
  channelType: string
): MarketingApiProviderId | null {
  switch (channelType) {
    case 'Instagram Ads':
      return 'meta_ads';
    case 'TikTok Ads':
      return 'tiktok_ads';
    case 'Shopee':
      return 'shopee_ads';
    case 'Tokopedia':
      return 'tokopedia_ads';
    case 'Google Ads':
      return 'google_ads';
    default:
      return null;
  }
}

export function mapSocialPlatformToMarketingProvider(
  platform: string
): MarketingApiProviderId | null {
  if (platform === 'TikTok') return 'tiktok_ads';
  if (
    platform === 'Instagram' ||
    platform === 'Instagram Reels' ||
    platform === 'Facebook Page'
  ) {
    return 'meta_ads';
  }
  return null;
}
