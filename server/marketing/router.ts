import express from 'express';
import {
  getMarketingAdapter,
  MARKETING_PROVIDER_IDS,
} from './adapters';
import {
  consumeMarketingOAuthState,
  createMarketingOAuthState,
  deleteMarketingToken,
  generateMarketingOpaqueId,
  getMarketingToken,
  listMarketingSessionTokens,
  saveMarketingToken,
} from './tokenStore';
import type {
  CreateRemoteCampaignInput,
  MarketingApiProviderId,
  MarketingPublicConnection,
  MutateRemoteCampaignInput,
  PublishSocialContentInput,
  SyncedAdCampaignMetric,
} from './types';
import {
  createFirebaseApiAuthMiddleware,
  isTrustedPreviewRequest,
  type AuthenticatedRequest,
} from '../security/authMiddleware';
import { createRateLimiter } from '../security/rateLimit';

const SESSION_COOKIE_NAME = 'mkt_session_id';
const OAUTH_NONCE_COOKIE_NAME = 'marketing_oauth_state_nonce';

const marketingSseClients = new Set<express.Response>();

function broadcastMarketingSse(eventName: string, data: unknown) {
  const payload = `event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const client of marketingSseClients) {
    try {
      client.write(payload);
    } catch {
      marketingSseClients.delete(client);
    }
  }
}

function resolveAppOrigin(req: express.Request): string {
  const envUrl = process.env['APP_URL']?.trim();
  if (envUrl) {
    try {
      return new URL(envUrl.replace(/\/+$/, '')).origin;
    } catch {
      // fall through
    }
  }
  const proto = req.protocol || 'http';
  const host = req.get('host') || 'localhost:3000';
  return `${proto}://${host}`;
}

function isSecureCookieRequest(req: express.Request): boolean {
  const envUrl = process.env['APP_URL']?.trim() || '';
  return (
    req.secure ||
    req.get('x-forwarded-proto') === 'https' ||
    envUrl.startsWith('https://')
  );
}

function setSessionCookie(
  req: express.Request,
  res: express.Response,
  name: string,
  value: string,
  maxAgeMs: number,
  cookiePath = '/'
) {
  const secure = isSecureCookieRequest(req);
  res.cookie(name, value, {
    httpOnly: true,
    secure,
    sameSite: secure ? 'none' : 'lax',
    maxAge: maxAgeMs,
    path: cookiePath,
  });
}

function getOrCreateSessionId(req: express.Request, res: express.Response): string {
  const existing = req.cookies?.[SESSION_COOKIE_NAME];
  if (typeof existing === 'string' && /^[a-f0-9]{24,64}$/i.test(existing)) {
    return existing;
  }
  const fresh = generateMarketingOpaqueId(20);
  setSessionCookie(req, res, SESSION_COOKIE_NAME, fresh, 30 * 24 * 3600_000, '/');
  return fresh;
}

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
      message: 'Header Origin wajib disertakan untuk mutasi sesi terautentikasi.',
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
    const normalized = new URL(originHeader).origin;
    if (!allowedOrigins.has(normalized)) {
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
): MarketingPublicConnection[] {
  const tokens = listMarketingSessionTokens(sessionId);
  return MARKETING_PROVIDER_IDS.map((providerId) => {
    const adapter = getMarketingAdapter(providerId)!;
    const info = adapter.getInfo();
    const token = tokens[providerId] ?? null;
    return {
      providerId: info.providerId,
      displayName: info.displayName,
      shortLabel: info.shortLabel,
      platformCategory: info.platformCategory,
      supportsOrganicPublish: info.supportsOrganicPublish,
      configured: info.configured,
      mode: token?.mode || info.mode,
      connected: Boolean(token),
      adAccountId: token?.adAccountId,
      adAccountName: token?.adAccountName,
      socialPageName: token?.socialPageName,
      tokenExpiresAt: token?.expiresAt,
      connectedAt: token?.connectedAt,
      lastSyncAt: token?.updatedAt,
      callbackUrl: `${appOrigin}${info.callbackPath}`,
      scopes: info.scopes,
      apiProtocolSummary: info.apiProtocolSummary,
      envVars: info.envVars,
      supportedChannels: info.supportedChannels,
      detail: token
        ? `Terhubung ke ${token.adAccountName} (${token.mode})`
        : info.configured
          ? 'Kredensial server aktif. Klik Hubungkan via OAuth untuk menautkan akun.'
          : 'Mode Sandbox siap uji. Tambahkan variabel .env untuk beralih ke LIVE API.',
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
  adAccountName?: string;
  mode?: string;
}): string {
  const safeMsg = escapeHtml(params.message);
  const payload = params.ok
    ? {
        type: 'OAUTH_AUTH_SUCCESS',
        scope: 'marketing',
        provider: params.provider,
        adAccountName: params.adAccountName,
        mode: params.mode,
      }
    : {
        type: 'OAUTH_AUTH_ERROR',
        scope: 'marketing',
        provider: params.provider,
        error: params.message,
      };
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');

  return `<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <title>Otorisasi Ads & Sosmed — Dropship OS</title>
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
    <h1>${params.ok ? 'Akun Ads & Sosmed Terhubung' : 'Otorisasi Gagal'}</h1>
    <p>${safeMsg}</p>
    <button type="button" onclick="window.close()">Tutup Jendela</button>
  </div>
  <script>
    (function () {
      var msg = ${safeJson};
      if (window.opener && !window.opener.closed) {
        window.opener.postMessage(msg, window.location.origin);
        setTimeout(function () { window.close(); }, 350);
      } else {
        window.location.href = '/';
      }
    })();
  </script>
</body>
</html>`;
}

export function createMarketingRouter(): express.Router {
  const router = express.Router();
  const apiAuth = createFirebaseApiAuthMiddleware();
  const apiLimiter = createRateLimiter({
    keyPrefix: 'marketing',
    windowMs: 60_000,
    maxRequests: 60,
  });

  router.use('/api/marketing', (req, res, next) => {
    if (req.path === '/stream') {
      next();
      return;
    }
    apiAuth(req, res, () => apiLimiter(req, res, next));
  });

  // 1. Public Status Projection (NEVER exposes tokens or secrets)
  router.get('/api/marketing/status', (req, res) => {
    const sessionId = getOrCreateSessionId(req, res);
    const appOrigin = resolveAppOrigin(req);
    res.json({
      ok: true,
      appOrigin,
      connections: buildPublicConnections(sessionId, appOrigin),
      realtimeStreamEndpoint: '/api/marketing/stream',
    });
  });

  // 2. Real-time SSE Stream for Marketing OAuth & Metrics Sync
  router.get('/api/marketing/stream', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    res.write(
      `event: connected\ndata: ${JSON.stringify({ ok: true, timestamp: new Date().toISOString() })}\n\n`
    );
    marketingSseClients.add(res);

    const heartbeat = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(heartbeat);
        marketingSseClients.delete(res);
      }
    }, 25000);

    req.on('close', () => {
      clearInterval(heartbeat);
      marketingSseClients.delete(res);
    });
  });

  // 3. OAuth Authorization URL Endpoint (sets browser-bound CSRF state nonce cookie)
  router.get('/api/marketing/:provider/auth-url', (req, res) => {
    const adapter = getMarketingAdapter(req.params.provider);
    if (!adapter) {
      res.status(404).json({ ok: false, error: 'UNKNOWN_PROVIDER' });
      return;
    }

    const sessionId = getOrCreateSessionId(req, res);
    const appOrigin = resolveAppOrigin(req);
    const redirectUri = `${appOrigin}${adapter.getInfo().callbackPath}`;
    const { state, nonce } = createMarketingOAuthState({
      providerId: adapter.providerId,
      sessionId,
    });

    setSessionCookie(
      req,
      res,
      OAUTH_NONCE_COOKIE_NAME,
      nonce,
      10 * 60 * 1000,
      '/auth/marketing'
    );

    const { url, mode } = adapter.buildAuthUrl({ state, redirectUri, appOrigin });
    res.json({
      ok: true,
      provider: adapter.providerId,
      mode,
      url,
      authUrl: url,
      redirectUri,
    });
  });

  // 4. Sandbox OAuth Consent Simulator (used only when provider env vars are unset)
  router.get('/auth/marketing/:provider/sandbox-authorize', (req, res) => {
    const adapter = getMarketingAdapter(req.params.provider);
    if (!adapter) {
      res.status(404).send('Provider tidak ditemukan.');
      return;
    }
    const state = String(req.query['state'] || '');
    const appOrigin = resolveAppOrigin(req);
    const callbackUrl = new URL(adapter.getInfo().callbackPath, appOrigin);
    callbackUrl.searchParams.set('code', `sbx_mkt_${generateMarketingOpaqueId(8)}`);
    callbackUrl.searchParams.set('state', state);
    res.redirect(302, callbackUrl.toString());
  });

  // 5. OAuth Callback Handler (registers BOTH with and without trailing slash; avoids 502/503/504)
  const handleOAuthCallback = async (req: express.Request, res: express.Response) => {
    const providerParam = req.params.provider;
    const adapter = getMarketingAdapter(providerParam);
    if (!adapter) {
      res
        .status(400)
        .type('html')
        .send(
          renderOAuthCallbackHtml({
            ok: false,
            provider: providerParam,
            message: 'Penyedia API Ads & Sosmed tidak dikenali.',
          })
        );
      return;
    }

    const errorParam = typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
    const code = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
    const state = typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
    const cookieNonce = req.cookies?.[OAUTH_NONCE_COOKIE_NAME] as string | undefined;

    const secure = isSecureCookieRequest(req);
    res.clearCookie(OAUTH_NONCE_COOKIE_NAME, {
      httpOnly: true,
      secure,
      sameSite: secure ? 'none' : 'lax',
      path: '/auth/marketing',
    });

    if (errorParam) {
      res
        .status(400)
        .type('html')
        .send(
          renderOAuthCallbackHtml({
            ok: false,
            provider: adapter.providerId,
            message: `Otorisasi dibatalkan (${errorParam}).`,
          })
        );
      return;
    }

    const stateCheck = consumeMarketingOAuthState({
      state,
      cookieNonce,
      providerId: adapter.providerId,
    });
    if (!stateCheck.ok || !stateCheck.sessionId || !code) {
      res
        .status(400)
        .type('html')
        .send(
          renderOAuthCallbackHtml({
            ok: false,
            provider: adapter.providerId,
            message: stateCheck.reason || 'Validasi state OAuth gagal atau kode kosong.',
          })
        );
      return;
    }

    try {
      const appOrigin = resolveAppOrigin(req);
      const redirectUri = `${appOrigin}${adapter.getInfo().callbackPath}`;
      const tokenRecord = await adapter.exchangeCodeForToken({ code, redirectUri });
      saveMarketingToken(stateCheck.sessionId, tokenRecord);

      broadcastMarketingSse('marketing_connection', {
        providerId: adapter.providerId,
        connected: true,
        mode: tokenRecord.mode,
        adAccountName: tokenRecord.adAccountName,
        updatedAt: tokenRecord.updatedAt,
      });

      res
        .status(200)
        .type('html')
        .send(
          renderOAuthCallbackHtml({
            ok: true,
            provider: adapter.providerId,
            message: `${adapter.getInfo().displayName} berhasil terhubung ke ${tokenRecord.adAccountName} (${tokenRecord.mode}).`,
            adAccountName: tokenRecord.adAccountName,
            mode: tokenRecord.mode,
          })
        );
    } catch (err) {
      console.error('Marketing OAuth callback error:', err);
      res
        .status(500)
        .type('html')
        .send(
          renderOAuthCallbackHtml({
            ok: false,
            provider: adapter.providerId,
            message: err instanceof Error ? err.message : 'Pertukaran token OAuth gagal.',
          })
        );
    }
  };

  router.get(
    [
      '/auth/marketing/:provider/callback',
      '/auth/marketing/:provider/callback/',
    ],
    handleOAuthCallback
  );

  // 6. Disconnect Account
  router.post('/api/marketing/:provider/disconnect', requireTrustedOrigin, (req, res) => {
    const adapter = getMarketingAdapter(req.params.provider);
    if (!adapter) {
      res.status(404).json({ ok: false, error: 'UNKNOWN_PROVIDER' });
      return;
    }
    const sessionId = getOrCreateSessionId(req, res);
    deleteMarketingToken(sessionId, adapter.providerId);
    broadcastMarketingSse('marketing_connection', {
      providerId: adapter.providerId,
      connected: false,
      updatedAt: new Date().toISOString(),
    });
    res.json({
      ok: true,
      provider: adapter.providerId,
      detail: `Koneksi ${adapter.getInfo().shortLabel} berhasil diputuskan.`,
    });
  });

  // 7. Sync Real-Time Campaign Metrics across connected providers
  router.post('/api/marketing/metrics/sync', requireTrustedOrigin, async (req, res) => {
    const sessionId = getOrCreateSessionId(req, res);
    const tokens = listMarketingSessionTokens(sessionId);
    const body = (req.body || {}) as { providerId?: MarketingApiProviderId };

    const targetProviders: MarketingApiProviderId[] = body.providerId
      ? [body.providerId]
      : MARKETING_PROVIDER_IDS.filter((id) => Boolean(tokens[id]));

    if (targetProviders.length === 0) {
      res.status(400).json({
        ok: false,
        error: 'NO_CONNECTED_ACCOUNTS',
        message:
          'Belum ada akun Ads & Sosmed yang terhubung. Hubungkan minimal 1 akun di tab Ads & Sosmed API.',
      });
      return;
    }

    const syncedCampaigns: SyncedAdCampaignMetric[] = [];
    const details: string[] = [];

    for (const providerId of targetProviders) {
      const adapter = getMarketingAdapter(providerId);
      const token = tokens[providerId];
      if (!adapter || !token) continue;
      try {
        const result = await adapter.fetchCampaignMetrics({ token });
        syncedCampaigns.push(...result.campaigns);
        details.push(result.detail);
        token.updatedAt = new Date().toISOString();
        saveMarketingToken(sessionId, token);
      } catch (err) {
        details.push(
          `${adapter.getInfo().shortLabel}: ${err instanceof Error ? err.message : 'Gagal sinkronisasi'}`
        );
      }
    }

    broadcastMarketingSse('marketing_sync', {
      count: syncedCampaigns.length,
      syncedAt: new Date().toISOString(),
    });

    res.json({
      ok: true,
      campaigns: syncedCampaigns,
      detail: details.join(' · '),
      syncedAt: new Date().toISOString(),
    });
  });

  // 8. Create Campaign via API
  router.post('/api/marketing/:provider/campaigns', requireTrustedOrigin, async (req, res) => {
    const adapter = getMarketingAdapter(req.params.provider);
    if (!adapter) {
      res.status(404).json({ ok: false, error: 'UNKNOWN_PROVIDER' });
      return;
    }
    const sessionId = getOrCreateSessionId(req, res);
    const token = getMarketingToken(sessionId, adapter.providerId);
    if (!token) {
      res.status(400).json({
        ok: false,
        error: 'NOT_CONNECTED',
        message: `Akun ${adapter.getInfo().shortLabel} belum terhubung. Silakan hubungkan via OAuth terlebih dahulu.`,
      });
      return;
    }

    const input = (req.body || {}) as Partial<CreateRemoteCampaignInput>;
    if (!input.name || typeof input.budget !== 'number' || input.budget < 50000) {
      res.status(400).json({
        ok: false,
        error: 'INVALID_CAMPAIGN',
        message: 'Nama kampanye dan anggaran minimal Rp 50.000 wajib diisi.',
      });
      return;
    }

    try {
      const result = await adapter.createCampaign({
        token,
        input: {
          name: input.name.trim(),
          channelType: input.channelType || adapter.getInfo().supportedChannels[0],
          budget: input.budget,
          productId: input.productId,
          productName: input.productName,
          startDate: input.startDate,
          endDate: input.endDate,
        },
      });
      res.json(result);
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: 'CREATE_CAMPAIGN_FAILED',
        message: err instanceof Error ? err.message : 'Gagal membuat kampanye di API eksternal.',
      });
    }
  });

  // 9. Mutate Campaign (Pause / Activate / Adjust Budget)
  router.patch(
    '/api/marketing/:provider/campaigns/:campaignId',
    requireTrustedOrigin,
    async (req, res) => {
      const adapter = getMarketingAdapter(req.params.provider);
      if (!adapter) {
        res.status(404).json({ ok: false, error: 'UNKNOWN_PROVIDER' });
        return;
      }
      const sessionId = getOrCreateSessionId(req, res);
      const token = getMarketingToken(sessionId, adapter.providerId);
      if (!token) {
        res.status(400).json({
          ok: false,
          error: 'NOT_CONNECTED',
          message: `Akun ${adapter.getInfo().shortLabel} belum terhubung.`,
        });
        return;
      }

      const body = (req.body || {}) as Partial<MutateRemoteCampaignInput>;
      try {
        const result = await adapter.mutateCampaign({
          token,
          input: {
            externalCampaignId: req.params.campaignId,
            status: body.status,
            budget: typeof body.budget === 'number' ? body.budget : undefined,
            name: body.name,
          },
        });
        res.json(result);
      } catch (err) {
        res.status(400).json({
          ok: false,
          error: 'MUTATE_CAMPAIGN_FAILED',
          message: err instanceof Error ? err.message : 'Gagal memperbarui kampanye.',
        });
      }
    }
  );

  // 10. Publish Organic Social Content (Instagram, Facebook Page, TikTok)
  router.post(
    '/api/marketing/:provider/content/publish',
    requireTrustedOrigin,
    async (req, res) => {
      const adapter = getMarketingAdapter(req.params.provider);
      if (!adapter || !adapter.publishSocialContent) {
        res.status(404).json({
          ok: false,
          error: 'PUBLISH_NOT_SUPPORTED',
          message: 'Penyedia ini tidak mendukung publikasi konten sosial media organik.',
        });
        return;
      }
      const sessionId = getOrCreateSessionId(req, res);
      const token = getMarketingToken(sessionId, adapter.providerId);
      if (!token) {
        res.status(400).json({
          ok: false,
          error: 'NOT_CONNECTED',
          message: `Akun ${adapter.getInfo().shortLabel} belum terhubung. Hubungkan via OAuth di Integrasi.`,
        });
        return;
      }

      const body = (req.body || {}) as Partial<PublishSocialContentInput>;
      if (!body.copyText || !body.copyText.trim() || !body.platform) {
        res.status(400).json({
          ok: false,
          error: 'INVALID_CONTENT_PAYLOAD',
          message: 'Platform target dan teks konten wajib diisi.',
        });
        return;
      }

      try {
        const result = await adapter.publishSocialContent({
          token,
          input: {
            contentId: body.contentId,
            platform: body.platform,
            title: body.title || 'Konten Promosi',
            copyText: body.copyText.trim(),
            scheduledDate: body.scheduledDate,
            mediaUrl: body.mediaUrl,
          },
        });
        res.json(result);
      } catch (err) {
        res.status(400).json({
          ok: false,
          error: 'SOCIAL_PUBLISH_FAILED',
          message: err instanceof Error ? err.message : 'Gagal menerbitkan konten ke sosial media.',
        });
      }
    }
  );

  return router;
}
