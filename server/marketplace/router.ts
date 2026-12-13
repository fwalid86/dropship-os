import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  getMarketplaceAdapter,
  makeSandboxOrder,
  MARKETPLACE_PROVIDER_IDS,
} from './adapters';
import {
  consumeOAuthStateChallenge,
  createOAuthStateChallenge,
  deleteMarketplaceToken,
  generateOpaqueId,
  getMarketplaceToken,
  listSessionTokens,
  saveMarketplaceToken,
} from './tokenStore';
import type {
  MarketplaceProviderId,
  MarketplacePublicConnection,
  MarketplaceWebhookEvent,
  PushAwbInput,
  SyncInventoryItemInput,
} from './types';
import {
  createFirebaseApiAuthMiddleware,
  isTrustedPreviewRequest,
  type AuthenticatedRequest,
} from '../security/authMiddleware';
import { createRateLimiter } from '../security/rateLimit';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

type RawBodyRequest = express.Request & { rawBody?: Buffer };

const EVENTS_DATA_DIR = path.resolve(__dirname, '..', 'data');
const MARKETPLACE_EVENTS_PATH = path.join(EVENTS_DATA_DIR, 'marketplace-events.json');

const SESSION_COOKIE_NAME = 'mp_session_id';
const OAUTH_NONCE_COOKIE_NAME = 'oauth_state_nonce';

function loadMarketplaceEvents(): MarketplaceWebhookEvent[] {
  try {
    if (!fs.existsSync(MARKETPLACE_EVENTS_PATH)) return [];
    const raw = fs.readFileSync(MARKETPLACE_EVENTS_PATH, 'utf-8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 150) : [];
  } catch {
    return [];
  }
}

function saveMarketplaceEvents(events: MarketplaceWebhookEvent[]) {
  try {
    fs.mkdirSync(EVENTS_DATA_DIR, { recursive: true });
    fs.writeFileSync(
      MARKETPLACE_EVENTS_PATH,
      JSON.stringify(events.slice(0, 150), null, 2),
      'utf-8'
    );
  } catch (err) {
    console.warn('Gagal menulis marketplace-events.json:', err);
  }
}

const marketplaceEventBuffer: MarketplaceWebhookEvent[] = loadMarketplaceEvents();
const marketplaceSseClients = new Set<express.Response>();

function broadcastMarketplaceSse(eventName: string, data: unknown) {
  const payload = `event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const client of marketplaceSseClients) {
    try {
      client.write(payload);
    } catch {
      marketplaceSseClients.delete(client);
    }
  }
}

function recordAndBroadcastMarketplaceEvent(ev: MarketplaceWebhookEvent) {
  if (!marketplaceEventBuffer.some((x) => x.eventId === ev.eventId)) {
    marketplaceEventBuffer.unshift(ev);
    if (marketplaceEventBuffer.length > 150) marketplaceEventBuffer.length = 150;
    saveMarketplaceEvents(marketplaceEventBuffer);
  }
  broadcastMarketplaceSse('marketplace_webhook', ev);
}

/**
 * Resolves the canonical App Origin strictly from APP_URL when configured,
 * falling back to localhost:3000 in purely local development.
 */
function resolveAppOrigin(req: express.Request): string {
  const envUrl = process.env.APP_URL?.trim();
  if (envUrl) {
    try {
      return new URL(envUrl).origin;
    } catch {
      // fall through
    }
  }
  const proto = req.protocol || 'http';
  const host = req.get('host') || 'localhost:3000';
  return `${proto}://${host}`;
}

function isSecureCookieRequest(req: express.Request): boolean {
  const envUrl = process.env.APP_URL?.trim() || '';
  return req.secure || req.get('x-forwarded-proto') === 'https' || envUrl.startsWith('https://');
}

function setCrossSiteCookie(
  req: express.Request,
  res: express.Response,
  name: string,
  value: string,
  maxAgeMs: number
) {
  const secure = isSecureCookieRequest(req);
  res.cookie(name, value, {
    httpOnly: true,
    secure,
    sameSite: secure ? 'none' : 'lax',
    maxAge: maxAgeMs,
    path: '/',
  });
}

function getOrCreateSessionId(req: express.Request, res: express.Response): string {
  const existing = req.cookies?.[SESSION_COOKIE_NAME];
  if (typeof existing === 'string' && /^[a-f0-9]{24,64}$/i.test(existing)) {
    return existing;
  }
  const fresh = generateOpaqueId(20);
  setCrossSiteCookie(req, res, SESSION_COOKIE_NAME, fresh, 30 * 24 * 3600_000);
  return fresh;
}

/**
 * CSRF Origin enforcement for cookie-authenticated mutation routes.
 */
function requireTrustedOrigin(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
) {
  const originHeader = req.get('origin');
  const authMode = (req as AuthenticatedRequest).authUser?.authMode;
  if (!originHeader) {
    if (authMode === 'FIREBASE_ID_TOKEN' || isTrustedPreviewRequest(req)) {
      next();
      return;
    }
    res.status(403).json({
      ok: false,
      error: 'MISSING_ORIGIN',
      message: 'Header Origin atau token terautentikasi wajib disertakan untuk mutasi marketplace.',
    });
    return;
  }
  const allowedOrigins = new Set<string>([
    resolveAppOrigin(req),
    'http://localhost:3000',
    'http://127.0.0.1:3000',
  ]);
  const reqHostOrigin = `${req.protocol}://${req.get('host')}`;
  allowedOrigins.add(reqHostOrigin);

  try {
    const normalizedOrigin = new URL(originHeader).origin;
    if (!allowedOrigins.has(normalizedOrigin)) {
      res.status(403).json({
        ok: false,
        error: 'INVALID_ORIGIN',
        message: 'Permintaan ditolak: Origin tidak diizinkan.',
      });
      return;
    }
  } catch {
    res.status(403).json({ ok: false, error: 'INVALID_ORIGIN' });
    return;
  }
  next();
}

function buildPublicConnections(
  sessionId: string,
  appOrigin: string
): MarketplacePublicConnection[] {
  const tokens = listSessionTokens(sessionId);
  return MARKETPLACE_PROVIDER_IDS.map((providerId) => {
    const adapter = getMarketplaceAdapter(providerId)!;
    const info = adapter.getInfo();
    const token = tokens[providerId] ?? null;
    return {
      providerId: info.providerId,
      displayName: info.displayName,
      shortLabel: info.shortLabel,
      channelType: info.channelType,
      authType: info.authType,
      configured: info.configured,
      mode: token?.mode || info.mode,
      connected: Boolean(token),
      shopId: token?.shopId,
      shopName: token?.shopName,
      merchantCode: token?.merchantCode,
      fsId: token?.fsId,
      tokenExpiresAt: token?.expiresAt,
      connectedAt: token?.connectedAt,
      lastSyncAt: token?.updatedAt,
      callbackUrl: `${appOrigin}${info.callbackPath}`,
      webhookUrl: `${appOrigin}${info.webhookPath}`,
      apiProtocolSummary: info.apiProtocolSummary,
      envVars: info.envVars,
      detail: token
        ? `Terhubung ke ${token.shopName} (${token.mode})`
        : info.configured
          ? 'Kredensial server siap. Klik Hubungkan untuk otorisasi toko.'
          : 'Mode Sandbox siap uji. Isi variabel .env untuk beralih otomatis ke LIVE API.',
    };
  });
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderOAuthCallbackHtml(params: {
  ok: boolean;
  provider: string;
  message: string;
  appOrigin: string;
}): string {
  const safeMsg = escapeHtml(params.message);
  const payloadJson = JSON.stringify({
    type: params.ok ? 'MARKETPLACE_OAUTH_SUCCESS' : 'MARKETPLACE_OAUTH_ERROR',
    provider: params.provider,
    message: params.message,
  });
  return `<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <title>Otorisasi Marketplace — Dropship OS</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; background: #0B1120; color: #F8FAFC; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; padding: 24px; }
    .card { max-width: 420px; width: 100%; background: #0F172A; border: 1px solid #1E293B; border-radius: 12px; padding: 24px; text-align: center; }
    h1 { font-size: 16px; margin: 0 0 8px; color: ${params.ok ? '#34D399' : '#F87171'}; }
    p { font-size: 13px; color: #CBD5E1; line-height: 1.5; margin: 0 0 16px; }
    button { background: #2563EB; color: #fff; border: none; border-radius: 8px; padding: 8px 16px; font-size: 13px; font-weight: 600; cursor: pointer; }
  </style>
</head>
<body>
  <div class="card">
    <h1>${params.ok ? 'Koneksi Marketplace Berhasil' : 'Otorisasi Gagal'}</h1>
    <p>${safeMsg}</p>
    <button type="button" onclick="window.close()">Tutup Jendela</button>
  </div>
  <script>
    (function() {
      try {
        if (window.opener && !window.opener.closed) {
          window.opener.postMessage(${payloadJson}, window.location.origin);
        }
      } catch (e) {}
      setTimeout(function() { window.close(); }, 600);
    })();
  </script>
</body>
</html>`;
}

export function createMarketplaceRouter(): express.Router {
  const router = express.Router();
  const apiAuth = createFirebaseApiAuthMiddleware();
  const apiLimiter = createRateLimiter({
    keyPrefix: 'marketplace',
    windowMs: 60_000,
    maxRequests: 60,
  });
  const webhookLimiter = createRateLimiter({
    keyPrefix: 'marketplace-webhook',
    windowMs: 60_000,
    maxRequests: 120,
  });

  router.use('/api/marketplace/webhooks', webhookLimiter);
  router.use('/api/marketplace', (req, res, next) => {
    if (req.path === '/stream' || req.path.startsWith('/webhooks/')) {
      next();
      return;
    }
    apiAuth(req, res, () => apiLimiter(req, res, next));
  });

  // 1. Public Status Projection (NEVER returns tokens or secrets)
  router.get('/api/marketplace/status', (req, res) => {
    const sessionId = getOrCreateSessionId(req, res);
    const appOrigin = resolveAppOrigin(req);
    res.json({
      ok: true,
      appOrigin,
      connections: buildPublicConnections(sessionId, appOrigin),
      recentWebhookCount: marketplaceEventBuffer.length,
      realtimeStreamEndpoint: '/api/marketplace/stream',
    });
  });

  // 2. OAuth Authorization URL Generator (sets browser-bound CSRF nonce cookie)
  router.get('/api/marketplace/:provider/auth-url', (req, res) => {
    const adapter = getMarketplaceAdapter(req.params.provider);
    if (!adapter) {
      res.status(404).json({ ok: false, error: 'UNKNOWN_PROVIDER' });
      return;
    }
    const sessionId = getOrCreateSessionId(req, res);
    const appOrigin = resolveAppOrigin(req);
    const redirectUri = `${appOrigin}${adapter.getInfo().callbackPath}`;
    const { state, nonce } = createOAuthStateChallenge({
      providerId: adapter.providerId,
      sessionId,
    });
    setCrossSiteCookie(req, res, OAUTH_NONCE_COOKIE_NAME, nonce, 10 * 60 * 1000);

    const { url, mode } = adapter.buildAuthUrl({ state, redirectUri, appOrigin });
    res.json({
      ok: true,
      provider: adapter.providerId,
      mode,
      authUrl: url,
      redirectUri,
    });
  });

  // 3. Sandbox OAuth Consent Simulator (executes real popup redirect -> callback flow when env vars are unset)
  router.get('/auth/marketplace/:provider/sandbox-authorize', (req, res) => {
    const adapter = getMarketplaceAdapter(req.params.provider);
    if (!adapter) {
      res.status(404).send('Provider tidak ditemukan.');
      return;
    }
    const state = String(req.query.state || '');
    const appOrigin = resolveAppOrigin(req);
    const callbackUrl = new URL(adapter.getInfo().callbackPath, appOrigin);
    callbackUrl.searchParams.set('code', `sbx_code_${generateOpaqueId(8)}`);
    callbackUrl.searchParams.set('state', state);
    callbackUrl.searchParams.set('shop_id', `${adapter.providerId.toUpperCase()}-8821`);

    res.redirect(302, callbackUrl.toString());
  });

  // 4. OAuth Callback Handler (registers both with and without trailing slash; never returns 502/503/504)
  const handleOAuthCallback = async (req: express.Request, res: express.Response) => {
    const adapter = getMarketplaceAdapter(req.params.provider);
    const appOrigin = resolveAppOrigin(req);
    if (!adapter) {
      res
        .status(400)
        .send(
          renderOAuthCallbackHtml({
            ok: false,
            provider: req.params.provider,
            message: 'Provider marketplace tidak dikenali.',
            appOrigin,
          })
        );
      return;
    }

    const errorParam = req.query.error ? String(req.query.error) : '';
    if (errorParam) {
      res
        .status(400)
        .send(
          renderOAuthCallbackHtml({
            ok: false,
            provider: adapter.providerId,
            message: `Otorisasi dibatalkan oleh pengguna (${errorParam}).`,
            appOrigin,
          })
        );
      return;
    }

    const code = String(req.query.code || '');
    const state = String(req.query.state || '');
    const shopId = req.query.shop_id ? String(req.query.shop_id) : undefined;
    const cookieNonce = req.cookies?.[OAUTH_NONCE_COOKIE_NAME];

    // Clear one-time nonce cookie immediately
    res.clearCookie(OAUTH_NONCE_COOKIE_NAME, { path: '/' });

    const stateCheck = consumeOAuthStateChallenge({
      state,
      cookieNonce,
      providerId: adapter.providerId,
    });
    if (!stateCheck.ok || !stateCheck.sessionId) {
      res
        .status(400)
        .send(
          renderOAuthCallbackHtml({
            ok: false,
            provider: adapter.providerId,
            message: stateCheck.reason || 'Validasi state OAuth gagal.',
            appOrigin,
          })
        );
      return;
    }

    if (!code) {
      res
        .status(400)
        .send(
          renderOAuthCallbackHtml({
            ok: false,
            provider: adapter.providerId,
            message: 'Kode otorisasi (code) tidak diterima dari marketplace.',
            appOrigin,
          })
        );
      return;
    }

    try {
      const redirectUri = `${appOrigin}${adapter.getInfo().callbackPath}`;
      const tokenRecord = await adapter.exchangeCodeForToken({
        code,
        shopId,
        redirectUri,
      });
      saveMarketplaceToken(stateCheck.sessionId, tokenRecord);
      broadcastMarketplaceSse('marketplace_connection', {
        providerId: adapter.providerId,
        connected: true,
        mode: tokenRecord.mode,
        shopId: tokenRecord.shopId,
        shopName: tokenRecord.shopName,
        updatedAt: tokenRecord.updatedAt,
      });
      res
        .status(200)
        .send(
          renderOAuthCallbackHtml({
            ok: true,
            provider: adapter.providerId,
            message: `${adapter.getInfo().displayName} berhasil terhubung (${tokenRecord.shopName}).`,
            appOrigin,
          })
        );
    } catch (err) {
      res
        .status(400)
        .send(
          renderOAuthCallbackHtml({
            ok: false,
            provider: adapter.providerId,
            message: err instanceof Error ? err.message : 'Gagal menukar token otorisasi.',
            appOrigin,
          })
        );
    }
  };

  router.get('/auth/marketplace/:provider/callback', (req, res) => {
    void handleOAuthCallback(req, res);
  });
  router.get('/auth/marketplace/:provider/callback/', (req, res) => {
    void handleOAuthCallback(req, res);
  });

  // 5. Direct Server-Credential Connect (Tokopedia Legacy Client Credentials & Blibli Basic Auth, plus Sandbox fallback)
  router.post('/api/marketplace/:provider/connect-direct', requireTrustedOrigin, async (req, res) => {
    const adapter = getMarketplaceAdapter(req.params.provider);
    if (!adapter) {
      res.status(404).json({ ok: false, error: 'UNKNOWN_PROVIDER' });
      return;
    }
    const sessionId = getOrCreateSessionId(req, res);
    const appOrigin = resolveAppOrigin(req);
    try {
      const tokenRecord = adapter.connectWithServerCredentials
        ? await adapter.connectWithServerCredentials()
        : await adapter.exchangeCodeForToken({
            code: `direct_${generateOpaqueId(6)}`,
            redirectUri: `${appOrigin}${adapter.getInfo().callbackPath}`,
          });
      saveMarketplaceToken(sessionId, tokenRecord);
      broadcastMarketplaceSse('marketplace_connection', {
        providerId: adapter.providerId,
        connected: true,
        mode: tokenRecord.mode,
        shopId: tokenRecord.shopId,
        shopName: tokenRecord.shopName,
        updatedAt: tokenRecord.updatedAt,
      });
      res.json({
        ok: true,
        provider: adapter.providerId,
        mode: tokenRecord.mode,
        shopId: tokenRecord.shopId,
        shopName: tokenRecord.shopName,
        connections: buildPublicConnections(sessionId, appOrigin),
      });
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: 'DIRECT_CONNECT_FAILED',
        message: err instanceof Error ? err.message : 'Gagal menghubungkan kredensial marketplace.',
      });
    }
  });

  // 6. Disconnect Marketplace Shop
  router.post('/api/marketplace/:provider/disconnect', requireTrustedOrigin, (req, res) => {
    const adapter = getMarketplaceAdapter(req.params.provider);
    if (!adapter) {
      res.status(404).json({ ok: false, error: 'UNKNOWN_PROVIDER' });
      return;
    }
    const sessionId = getOrCreateSessionId(req, res);
    const appOrigin = resolveAppOrigin(req);
    deleteMarketplaceToken(sessionId, adapter.providerId);
    broadcastMarketplaceSse('marketplace_connection', {
      providerId: adapter.providerId,
      connected: false,
      updatedAt: new Date().toISOString(),
    });
    res.json({
      ok: true,
      provider: adapter.providerId,
      connections: buildPublicConnections(sessionId, appOrigin),
    });
  });

  // 7. Pillar 1: Pull Incoming Orders from Marketplace
  router.post('/api/marketplace/:provider/orders/pull', requireTrustedOrigin, async (req, res) => {
    const adapter = getMarketplaceAdapter(req.params.provider);
    if (!adapter) {
      res.status(404).json({ ok: false, error: 'UNKNOWN_PROVIDER' });
      return;
    }
    const sessionId = getOrCreateSessionId(req, res);
    const token = getMarketplaceToken(sessionId, adapter.providerId);
    const { includeUnmatchedSample = true } = (req.body || {}) as {
      includeUnmatchedSample?: boolean;
    };

    try {
      const result = await adapter.fetchOrders({ token, includeUnmatchedSample });
      res.json({
        ok: true,
        provider: adapter.providerId,
        ...result,
      });
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: 'PULL_ORDERS_FAILED',
        message: err instanceof Error ? err.message : 'Gagal menarik pesanan marketplace.',
      });
    }
  });

  // 8. Pillar 2: Push Tracking Number (AWB) & Arrange Shipment
  router.post('/api/marketplace/:provider/fulfillment/push-awb', requireTrustedOrigin, async (req, res) => {
    const adapter = getMarketplaceAdapter(req.params.provider);
    if (!adapter) {
      res.status(404).json({ ok: false, error: 'UNKNOWN_PROVIDER' });
      return;
    }
    const body = (req.body || {}) as Partial<PushAwbInput> & {
      pickupMethod?: 'PICKUP' | 'DROPOFF';
    };
    if (!body.externalOrderId?.trim() || !body.trackingNumber?.trim()) {
      res.status(400).json({
        ok: false,
        error: 'INVALID_AWB_PAYLOAD',
        message: 'Nomor pesanan marketplace dan nomor resi (AWB) wajib diisi.',
      });
      return;
    }
    const sessionId = getOrCreateSessionId(req, res);
    const token = getMarketplaceToken(sessionId, adapter.providerId);
    const resolvedPickup =
      (body.pickupType || body.pickupMethod) === 'PICKUP' ? 'PICKUP' : 'DROPOFF';
    try {
      const result = await adapter.pushTrackingNumber({
        token,
        input: {
          externalOrderId: body.externalOrderId.trim(),
          trackingNumber: body.trackingNumber.trim(),
          courier: (body.courier || 'SiCepat REG').trim(),
          pickupType: resolvedPickup,
        },
      });
      res.status(result.ok ? 200 : 400).json(result);
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: 'PUSH_AWB_FAILED',
        message: err instanceof Error ? err.message : 'Gagal mendorong resi ke marketplace.',
      });
    }
  });

  // 9. Pillar 3: Sync Product Stock & Price to Marketplace
  router.post('/api/marketplace/:provider/inventory/sync', requireTrustedOrigin, async (req, res) => {
    const adapter = getMarketplaceAdapter(req.params.provider);
    if (!adapter) {
      res.status(404).json({ ok: false, error: 'UNKNOWN_PROVIDER' });
      return;
    }
    const { items } = (req.body || {}) as {
      items?: Array<Partial<SyncInventoryItemInput> & { sku?: string }>;
    };
    if (!Array.isArray(items) || items.length === 0) {
      res.status(400).json({
        ok: false,
        error: 'EMPTY_INVENTORY_ITEMS',
        message: 'Minimal satu SKU produk wajib dipilih untuk sinkronisasi.',
      });
      return;
    }
    const normalizedItems: SyncInventoryItemInput[] = items.slice(0, 100).map((it, idx) => {
      const fallbackSku = String(it.externalSku || it.localSku || it.sku || `SKU-${idx + 1}`).trim();
      return {
        localProductId: String(it.localProductId || `prod-${idx + 1}`),
        localSku: String(it.localSku || fallbackSku).trim(),
        externalSku: fallbackSku,
        externalProductId: it.externalProductId,
        externalVariantId: it.externalVariantId,
        productName: String(it.productName || fallbackSku),
        stock: Math.max(0, Math.round(Number(it.stock) || 0)),
        price: Math.max(0, Math.round(Number(it.price) || 0)),
        pickupPointCode: it.pickupPointCode,
      };
    });
    const sessionId = getOrCreateSessionId(req, res);
    const token = getMarketplaceToken(sessionId, adapter.providerId);
    try {
      const result = await adapter.syncInventoryAndPrice({
        token,
        items: normalizedItems,
      });
      res.status(result.ok ? 200 : 400).json(result);
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: 'SYNC_INVENTORY_FAILED',
        message: err instanceof Error ? err.message : 'Gagal sinkronisasi stok & harga.',
      });
    }
  });

  // 10. Pillar 4: Fetch Admin Fee & Settlement / Escrow Payout Statements
  router.post('/api/marketplace/:provider/finance/settlements', requireTrustedOrigin, async (req, res) => {
    const adapter = getMarketplaceAdapter(req.params.provider);
    if (!adapter) {
      res.status(404).json({ ok: false, error: 'UNKNOWN_PROVIDER' });
      return;
    }
    const { recentOrderRefs } = (req.body || {}) as {
      recentOrderRefs?: Array<{
        externalOrderId: string;
        orderNumber?: string;
        totalOrderValue: number;
      }>;
    };
    const sessionId = getOrCreateSessionId(req, res);
    const token = getMarketplaceToken(sessionId, adapter.providerId);
    try {
      const result = await adapter.fetchSettlements({ token, recentOrderRefs });
      res.json({
        ok: true,
        provider: adapter.providerId,
        ...result,
      });
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: 'FETCH_SETTLEMENTS_FAILED',
        message: err instanceof Error ? err.message : 'Gagal menarik laporan settlement.',
      });
    }
  });

  // 11. Public Webhook Receiver (Verifies HMAC-SHA256 using rawBody & broadcasts via SSE)
  router.post('/api/marketplace/webhooks/:provider', (req, res) => {
    const adapter = getMarketplaceAdapter(req.params.provider);
    if (!adapter) {
      res.status(404).json({ ok: false, error: 'UNKNOWN_PROVIDER' });
      return;
    }
    const rawReq = req as RawBodyRequest;
    const rawBody = rawReq.rawBody ?? Buffer.from(JSON.stringify(req.body || {}), 'utf8');
    const appOrigin = resolveAppOrigin(req);
    const fullUrl = `${appOrigin}${adapter.getInfo().webhookPath}`;

    const signatureVerified = adapter.verifyWebhookSignature({
      rawBody,
      headers: req.headers,
      fullUrl,
    });
    if (!signatureVerified) {
      res.status(401).json({
        ok: false,
        error: 'INVALID_WEBHOOK_SIGNATURE',
        message: `Tanda tangan HMAC-SHA256 webhook ${adapter.getInfo().shortLabel} tidak valid.`,
      });
      return;
    }

    const parsedEvent = adapter.parseWebhookPayload(req.body, signatureVerified);
    if (!parsedEvent) {
      // Acknowledge quickly with 200 to prevent marketplace retry storms on ping events
      res.status(200).json({ ok: true, ignored: true, message: 'Ping/event non-order diterima.' });
      return;
    }

    recordAndBroadcastMarketplaceEvent(parsedEvent);
    res.status(200).json({ ok: true, event: parsedEvent });
  });

  // 12. Sandbox Real-Time Webhook Simulator (emits real SSE event to test Auto-Order & SKU Queue)
  router.post(
    '/api/marketplace/:provider/sandbox/trigger-webhook',
    requireTrustedOrigin,
    (req, res) => {
      const adapter = getMarketplaceAdapter(req.params.provider);
      if (!adapter) {
        res.status(404).json({ ok: false, error: 'UNKNOWN_PROVIDER' });
        return;
      }
      const { matchedSku = true } = (req.body || {}) as { matchedSku?: boolean };
      const sessionId = getOrCreateSessionId(req, res);
      const token = getMarketplaceToken(sessionId, adapter.providerId);
      const info = adapter.getInfo();
      const order = makeSandboxOrder({
        provider: adapter.providerId,
        channelType: info.channelType,
        shopId: token?.shopId || `${adapter.providerId.toUpperCase()}-SBX`,
        shopName: token?.shopName || `${info.shortLabel} Official (Sandbox)`,
        matched: Boolean(matchedSku),
      });
      const event: MarketplaceWebhookEvent = {
        eventId: `mpwh-sbx-${adapter.providerId}-${order.externalOrderId}`,
        provider: adapter.providerId,
        channelType: info.channelType,
        eventType: 'ORDER_CREATED',
        receivedAt: new Date().toISOString(),
        signatureVerified: true,
        mode: 'SANDBOX',
        order,
        summary: matchedSku
          ? `Webhook Real-Time ${info.shortLabel}: Order ${order.externalOrderId} (SKU cocok -> auto-order)`
          : `Webhook Real-Time ${info.shortLabel}: Order ${order.externalOrderId} (SKU belum cocok -> antrean review)`,
      };
      recordAndBroadcastMarketplaceEvent(event);
      res.json({ ok: true, event });
    }
  );

  // 13. Recent Marketplace Webhook Events (Reconnect Catch-Up)
  router.get('/api/marketplace/events', (_req, res) => {
    res.json({ items: marketplaceEventBuffer });
  });

  // 14. Dedicated Real-Time SSE Stream for Marketplace Events
  router.get('/api/marketplace/stream', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    res.write(
      `event: connected\ndata: ${JSON.stringify({
        ok: true,
        buffered: marketplaceEventBuffer.length,
        providers: MARKETPLACE_PROVIDER_IDS,
      })}\n\n`
    );
    marketplaceSseClients.add(res);

    const heartbeat = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(heartbeat);
        marketplaceSseClients.delete(res);
      }
    }, 25000);

    req.on('close', () => {
      clearInterval(heartbeat);
      marketplaceSseClients.delete(res);
    });
  });

  return router;
}

export function getMarketplaceHealthSummary(): Record<
  MarketplaceProviderId,
  { configured: boolean; mode: 'LIVE' | 'SANDBOX' }
> {
  const summary = {} as Record<
    MarketplaceProviderId,
    { configured: boolean; mode: 'LIVE' | 'SANDBOX' }
  >;
  for (const id of MARKETPLACE_PROVIDER_IDS) {
    const adapter = getMarketplaceAdapter(id)!;
    const configured = adapter.isConfigured();
    summary[id] = { configured, mode: configured ? 'LIVE' : 'SANDBOX' };
  }
  return summary;
}
