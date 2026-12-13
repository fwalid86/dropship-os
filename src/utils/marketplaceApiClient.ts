import type {
  MarketplaceConnectionSummary,
  MarketplaceInboundOrderPayload,
  MarketplaceProviderId,
  MarketplaceSettlementRecord,
} from '../types/domain';
import { apiFetch } from './apiAuthFetch';

export interface PullOrdersApiResponse {
  ok: boolean;
  provider: MarketplaceProviderId;
  mode: 'LIVE' | 'SANDBOX';
  orders: MarketplaceInboundOrderPayload[];
  detail: string;
}

export interface PushAwbApiResponse {
  ok: boolean;
  provider: MarketplaceProviderId;
  mode: 'LIVE' | 'SANDBOX';
  externalOrderId: string;
  trackingNumber: string;
  courier: string;
  pickupMethod: 'PICKUP' | 'DROPOFF';
  pushedAt: string;
  detail: string;
}

export interface SyncInventoryItemPayload {
  localProductId?: string;
  localSku?: string;
  externalSku?: string;
  sku: string;
  productName?: string;
  externalProductId?: string;
  externalVariantId?: string;
  stock: number;
  price: number;
}

export interface SyncInventoryApiResponse {
  ok: boolean;
  provider: MarketplaceProviderId;
  mode: 'LIVE' | 'SANDBOX';
  syncedCount: number;
  failedCount: number;
  results: Array<{ sku: string; ok: boolean; detail: string }>;
  detail: string;
}

export interface FetchSettlementsApiResponse {
  ok: boolean;
  provider: MarketplaceProviderId;
  mode: 'LIVE' | 'SANDBOX';
  settlements: MarketplaceSettlementRecord[];
  detail: string;
}

export async function fetchMarketplaceStatuses(): Promise<MarketplaceConnectionSummary[]> {
  const res = await apiFetch('/api/marketplace/status', { credentials: 'include' });
  if (!res.ok) throw new Error('Gagal memuat status integrasi marketplace');
  const json = (await res.json()) as { connections?: MarketplaceConnectionSummary[] };
  return json.connections || [];
}

export async function requestMarketplaceAuthUrl(
  provider: MarketplaceProviderId
): Promise<{ authUrl: string; mode: 'LIVE' | 'SANDBOX'; callbackUrl: string }> {
  const res = await apiFetch(`/api/marketplace/${provider}/auth-url`, {
    credentials: 'include',
  });
  const json = (await res.json()) as {
    ok?: boolean;
    error?: string;
    authUrl?: string;
    mode?: 'LIVE' | 'SANDBOX';
    callbackUrl?: string;
  };
  if (!res.ok || !json.authUrl) {
    throw new Error(json.error || 'Gagal membuat tautan OAuth marketplace');
  }
  return {
    authUrl: json.authUrl,
    mode: json.mode || 'SANDBOX',
    callbackUrl: json.callbackUrl || '',
  };
}

export async function connectMarketplaceDirect(
  provider: MarketplaceProviderId
): Promise<{ ok: boolean; detail: string; mode?: 'LIVE' | 'SANDBOX' }> {
  const res = await apiFetch(`/api/marketplace/${provider}/connect-direct`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
  });
  const json = (await res.json()) as {
    ok?: boolean;
    error?: string;
    detail?: string;
    mode?: 'LIVE' | 'SANDBOX';
  };
  if (!res.ok || !json.ok) {
    throw new Error(json.error || json.detail || 'Gagal menghubungkan API marketplace');
  }
  return { ok: true, detail: json.detail || 'Terhubung.', mode: json.mode };
}

export async function disconnectMarketplaceProvider(
  provider: MarketplaceProviderId
): Promise<{ ok: boolean; detail: string }> {
  const res = await apiFetch(`/api/marketplace/${provider}/disconnect`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
  });
  const json = (await res.json()) as { ok?: boolean; error?: string; detail?: string };
  if (!res.ok || !json.ok) {
    throw new Error(json.error || 'Gagal memutus koneksi marketplace');
  }
  return { ok: true, detail: json.detail || 'Koneksi diputus.' };
}

export async function pullMarketplaceOrders(
  provider: MarketplaceProviderId
): Promise<PullOrdersApiResponse> {
  const res = await apiFetch(`/api/marketplace/${provider}/orders/pull`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
  });
  const json = (await res.json()) as PullOrdersApiResponse & { error?: string };
  if (!res.ok) {
    throw new Error(json.error || json.detail || 'Gagal menarik pesanan marketplace');
  }
  return json;
}

export async function pushMarketplaceAwb(params: {
  provider: MarketplaceProviderId;
  externalOrderId: string;
  trackingNumber: string;
  courier: string;
  pickupMethod: 'PICKUP' | 'DROPOFF';
}): Promise<PushAwbApiResponse> {
  const res = await apiFetch(`/api/marketplace/${params.provider}/fulfillment/push-awb`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      externalOrderId: params.externalOrderId,
      trackingNumber: params.trackingNumber,
      courier: params.courier,
      pickupType: params.pickupMethod,
    }),
  });
  const json = (await res.json()) as PushAwbApiResponse & { error?: string };
  if (!res.ok) {
    throw new Error(json.error || json.detail || 'Gagal mendorong nomor resi ke marketplace');
  }
  return json;
}

export async function syncMarketplaceInventory(
  provider: MarketplaceProviderId,
  items: SyncInventoryItemPayload[]
): Promise<SyncInventoryApiResponse> {
  const res = await apiFetch(`/api/marketplace/${provider}/inventory/sync`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ items }),
  });
  const json = (await res.json()) as SyncInventoryApiResponse & { error?: string };
  if (!res.ok) {
    throw new Error(json.error || json.detail || 'Gagal menyinkronkan stok & harga marketplace');
  }
  return json;
}

export async function fetchMarketplaceSettlements(
  provider: MarketplaceProviderId
): Promise<FetchSettlementsApiResponse> {
  const res = await apiFetch(`/api/marketplace/${provider}/finance/settlements`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
  });
  const json = (await res.json()) as FetchSettlementsApiResponse & { error?: string };
  if (!res.ok) {
    throw new Error(json.error || json.detail || 'Gagal menarik rincian settlement marketplace');
  }
  return json;
}

export async function triggerSandboxMarketplaceWebhook(
  provider: MarketplaceProviderId,
  matchedSku: boolean
): Promise<{ ok: boolean; externalOrderId?: string; detail?: string }> {
  const res = await apiFetch(`/api/marketplace/${provider}/sandbox/trigger-webhook`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ matchedSku }),
  });
  const json = (await res.json()) as {
    ok?: boolean;
    error?: string;
    detail?: string;
    order?: { externalOrderId?: string };
  };
  if (!res.ok || !json.ok) {
    throw new Error(json.error || 'Gagal memicu simulasi webhook');
  }
  return {
    ok: true,
    externalOrderId: json.order?.externalOrderId,
    detail: json.detail,
  };
}
