import 'dotenv/config';
import fs from 'fs';
import cookieParser from 'cookie-parser';
import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { Type } from '@google/genai';
import {
  DEFAULT_GEMINI_TEXT_MODEL,
  generateContentWithRetry,
  getGeminiClient,
  parseGeminiApiError,
} from './server/ai/geminiClient';
import { createMarketplaceRouter, getMarketplaceHealthSummary } from './server/marketplace/router';
import { createMarketingRouter } from './server/marketing/router';
import { getMarketingHealthSummary } from './server/marketing/adapters';
import { createResearchExtensionRouter } from './server/research/extensionRouter';
import {
  channelRegistry,
  fonnteAdapter,
  openWaAdapter,
  whatsappCloudAdapter,
} from './server/channels/channelRegistry';
import { fromOpenWaChatId, toOpenWaChatId } from './server/channels/openWaAdapter';
import type {
  BackendChannelId,
  BackendProviderId,
  InboundWebhookMessage,
  RealtimeChatEvent,
} from './server/channels/types';
import {
  getRajaOngkirStatus,
  isRajaOngkirConfigured,
  queryRajaOngkirCost,
  queryRajaOngkirWaybill,
} from './server/logistics/rajaongkir';
import { RAJAONGKIR_CITIES, SupportedCourierCode } from './src/utils/rajaongkir';
import { parseGosomMapsOutput } from './src/utils/gosomMapsImporter';
import { normalizeWhatsAppChatFormat } from './src/utils/aiTextFormatter';
import { createFirebaseApiAuthMiddleware } from './server/security/authMiddleware';
import { createRateLimiter } from './server/security/rateLimit';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

type RawBodyRequest = express.Request & { rawBody?: Buffer };

const PORT = 3000;
const app = express();
app.set('trust proxy', 1);
app.use(cookieParser());
app.use(
  express.json({
    limit: '1mb',
    verify: (req, _res, buf) => {
      (req as RawBodyRequest).rawBody = buf;
    },
  })
);
const apiAuthGuard = createFirebaseApiAuthMiddleware();
const aiRateLimiter = createRateLimiter({
  keyPrefix: 'ai',
  windowMs: 60_000,
  maxRequests: 25,
  message: 'Batas permintaan AI tercapai. Tunggu beberapa detik sebelum mencoba lagi.',
});
const commRateLimiter = createRateLimiter({
  keyPrefix: 'comm',
  windowMs: 60_000,
  maxRequests: 45,
});
const logisticsRateLimiter = createRateLimiter({
  keyPrefix: 'logistics',
  windowMs: 60_000,
  maxRequests: 60,
});
const sourcingRateLimiter = createRateLimiter({
  keyPrefix: 'sourcing',
  windowMs: 60_000,
  maxRequests: 40,
});
const webhookRateLimiter = createRateLimiter({
  keyPrefix: 'webhook',
  windowMs: 60_000,
  maxRequests: 120,
});

app.use('/api/ai', apiAuthGuard, aiRateLimiter);
app.use('/api/logistics', apiAuthGuard, logisticsRateLimiter);
app.use('/api/sourcing', apiAuthGuard, sourcingRateLimiter);
app.use('/api/communication/status', apiAuthGuard, commRateLimiter);
app.use('/api/communication/test-connection', apiAuthGuard, commRateLimiter);
app.use('/api/communication/send', apiAuthGuard, commRateLimiter);
app.use('/api/communication/inbound', apiAuthGuard, commRateLimiter);
app.use('/api/communication/events', apiAuthGuard, commRateLimiter);
app.use('/api/communication/openwa', apiAuthGuard, commRateLimiter);
app.use('/api/webhooks', webhookRateLimiter);

app.use(createMarketplaceRouter());
app.use(createMarketingRouter());
app.use(createResearchExtensionRouter());

const TREND_CACHE_TTL_MS = 10 * 60 * 1000;
const trendDiscoveryCache = new Map<
  string,
  {
    expiresAt: number;
    payload: {
      source: 'gemini';
      markdown: string;
      groundingSources: Array<{ uri: string; title: string }>;
      generatedAt: string;
    };
  }
>();
const trendDiscoveryInFlight = new Map<
  string,
  Promise<{
    source: 'gemini';
    markdown: string;
    groundingSources: Array<{ uri: string; title: string }>;
    generatedAt: string;
  }>
>();

function sendGeminiErrorResponse(
  res: express.Response,
  contextLabel: string,
  err: unknown,
  fallbackMessage: string
) {
  const parsed = parseGeminiApiError(err, fallbackMessage);
  if (parsed.httpStatus >= 500) {
    console.error(`[Gemini ${contextLabel}] (${parsed.httpStatus} ${parsed.error}): ${parsed.shortReason}`);
  } else {
    console.warn(`[Gemini ${contextLabel}] (${parsed.httpStatus} ${parsed.error}): ${parsed.shortReason}`);
  }
  if (parsed.retryAfterSeconds) {
    res.setHeader('Retry-After', String(parsed.retryAfterSeconds));
  }
  res.status(parsed.httpStatus).json({
    error: parsed.error,
    message: parsed.message,
    retryAfterSeconds: parsed.retryAfterSeconds,
  });
}

const WEBHOOK_DATA_DIR = path.resolve(__dirname, 'server', 'data');
const WEBHOOK_STORE_PATH = path.join(WEBHOOK_DATA_DIR, 'webhooks.json');
const REALTIME_EVENTS_STORE_PATH = path.join(WEBHOOK_DATA_DIR, 'realtime-events.json');

function loadPersistedWebhooks(): InboundWebhookMessage[] {
  try {
    if (!fs.existsSync(WEBHOOK_STORE_PATH)) return [];
    const raw = fs.readFileSync(WEBHOOK_STORE_PATH, 'utf-8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 200) : [];
  } catch {
    return [];
  }
}

function savePersistedWebhooks(items: InboundWebhookMessage[]) {
  try {
    fs.mkdirSync(WEBHOOK_DATA_DIR, { recursive: true });
    fs.writeFileSync(WEBHOOK_STORE_PATH, JSON.stringify(items.slice(0, 200), null, 2), 'utf-8');
  } catch (err) {
    console.warn('Gagal menulis webhooks.json:', err);
  }
}

function loadPersistedRealtimeEvents(): RealtimeChatEvent[] {
  try {
    if (!fs.existsSync(REALTIME_EVENTS_STORE_PATH)) return [];
    const raw = fs.readFileSync(REALTIME_EVENTS_STORE_PATH, 'utf-8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 250) : [];
  } catch {
    return [];
  }
}

function savePersistedRealtimeEvents(items: RealtimeChatEvent[]) {
  try {
    fs.mkdirSync(WEBHOOK_DATA_DIR, { recursive: true });
    fs.writeFileSync(
      REALTIME_EVENTS_STORE_PATH,
      JSON.stringify(items.slice(0, 250), null, 2),
      'utf-8'
    );
  } catch (err) {
    console.warn('Gagal menulis realtime-events.json:', err);
  }
}

const inboundWebhookBuffer: InboundWebhookMessage[] = loadPersistedWebhooks();
const realtimeEventBuffer: RealtimeChatEvent[] = loadPersistedRealtimeEvents();
const sseClients = new Set<express.Response>();

function broadcastSseEvent(eventName: string, data: unknown) {
  const payload = `event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const client of sseClients) {
    try {
      client.write(payload);
    } catch {
      sseClients.delete(client);
    }
  }
}

function recordAndBroadcastWebhook(msg: InboundWebhookMessage) {
  if (!inboundWebhookBuffer.some((item) => item.id === msg.id)) {
    inboundWebhookBuffer.unshift(msg);
    if (inboundWebhookBuffer.length > 200) inboundWebhookBuffer.length = 200;
    savePersistedWebhooks(inboundWebhookBuffer);
  }
  broadcastSseEvent('inbound', msg);
}

function recordAndBroadcastRealtimeEvent(ev: RealtimeChatEvent) {
  if (ev.type === 'inbound') {
    recordAndBroadcastWebhook(ev.message);
    return;
  }

  // Persist durable chat mutations (ack, delete, edit, reaction, session status) for reconnect sync
  if (ev.type !== 'presence') {
    if (!realtimeEventBuffer.some((item) => item.eventId === ev.eventId)) {
      realtimeEventBuffer.unshift(ev);
      if (realtimeEventBuffer.length > 250) realtimeEventBuffer.length = 250;
      savePersistedRealtimeEvents(realtimeEventBuffer);
    }
  }

  broadcastSseEvent(ev.type, ev);
}

app.get('/api/health', (_req, res) => {
  const ai = getGeminiClient();
  res.json({
    ok: true,
    aiConfigured: Boolean(ai),
    gmapsScraperConfigured: Boolean(getGosomScraperConfig()),
    fonnteConfigured: fonnteAdapter.isConfigured(),
    openwaConfigured: openWaAdapter.isConfigured(),
    openwaRealtimeConnected: openWaAdapter.isRealtimeBridgeConnected(),
    whatsappCloudConfigured: whatsappCloudAdapter.isConfigured(),
    rajaongkirConfigured: isRajaOngkirConfigured(),
    marketplaces: getMarketplaceHealthSummary(),
    marketingAds: getMarketingHealthSummary(),
    timezone: 'Asia/Jakarta',
  });
});

app.get('/api/logistics/rajaongkir/status', (_req, res) => {
  res.json(getRajaOngkirStatus());
});

app.get('/api/logistics/rajaongkir/cities', (req, res) => {
  const q = String(req.query.q || '').trim().toLowerCase();
  const items = q
    ? RAJAONGKIR_CITIES.filter(
        (c) =>
          c.cityName.toLowerCase().includes(q) ||
          c.province.toLowerCase().includes(q)
      )
    : RAJAONGKIR_CITIES;
  res.json({ items, mode: isRajaOngkirConfigured() ? 'LIVE' : 'SANDBOX' });
});

app.post('/api/logistics/rajaongkir/cost', async (req, res) => {
  const body = (req.body || {}) as {
    originCityId?: string;
    destinationCityId?: string;
    weightGrams?: number;
    courier?: SupportedCourierCode | 'ALL';
    courierCode?: SupportedCourierCode | 'ALL';
  };
  const { originCityId, destinationCityId, weightGrams = 500 } = body;
  const resolvedCourier = body.courier || body.courierCode || 'ALL';

  if (!originCityId || !destinationCityId) {
    res.status(400).json({
      error: 'MISSING_CITIES',
      message: 'Kota asal supplier dan kota tujuan pembeli wajib dipilih.',
    });
    return;
  }

  const result = await queryRajaOngkirCost({
    originCityId,
    destinationCityId,
    weightGrams: Number(weightGrams) || 500,
    courier: resolvedCourier,
  });
  res.json(result);
});

app.post('/api/logistics/rajaongkir/waybill', async (req, res) => {
  const { waybill, courier } = (req.body || {}) as {
    waybill?: string;
    courier?: string;
  };
  if (!waybill || typeof waybill !== 'string' || !waybill.trim()) {
    res.status(400).json({
      error: 'MISSING_WAYBILL',
      message: 'Nomor resi pengiriman wajib diisi.',
    });
    return;
  }
  const result = await queryRajaOngkirWaybill({
    waybill: waybill.trim(),
    courier,
  });
  res.json(result);
});

app.get('/api/communication/status', async (_req, res) => {
  const [fonnteHealth, openwaHealth, wabaHealth] = await Promise.all([
    fonnteAdapter.checkHealth(),
    openWaAdapter.checkHealth(),
    whatsappCloudAdapter.checkHealth(),
  ]);
  res.json({
    adapters: channelRegistry.listAdapters(),
    health: {
      fonnte: fonnteHealth,
      openwa: openwaHealth,
      whatsapp_cloud_api: wabaHealth,
    },
    webhookEndpoints: {
      fonnte: '/api/webhooks/fonnte',
      openwa: '/api/webhooks/openwa',
      whatsappCloud: '/api/webhooks/whatsapp-cloud',
    },
    realtimeStreamEndpoint: '/api/communication/stream',
    openwaSession: {
      sessionId: openWaAdapter.getSessionId(),
      configured: openWaAdapter.isConfigured(),
      realtimeConnected: openWaAdapter.isRealtimeBridgeConnected(),
      ...openWaAdapter.getCachedSessionStatus(),
    },
    recentInboundCount: inboundWebhookBuffer.length,
    recentRealtimeEventCount: realtimeEventBuffer.length,
  });
});

app.post('/api/communication/test-connection', async (req, res) => {
  const { provider } = (req.body || {}) as { provider?: BackendProviderId };
  const target = provider || 'fonnte';
  const adapter = channelRegistry.getAdapter(target);
  if (!adapter) {
    res.status(404).json({ error: 'ADAPTER_NOT_FOUND', message: 'Adapter channel tidak ditemukan.' });
    return;
  }
  const health = await adapter.checkHealth();
  res.json(health);
});

app.post('/api/communication/send', async (req, res) => {
  const {
    channel = 'whatsapp',
    provider = 'fonnte',
    recipientPhone,
    recipientName,
    to,
    partyName,
    message,
    countryCode = '62',
    intent,
    relatedOrderNumber,
    orderNumber,
    templatePayload,
    templateName,
    templateVariables,
  } = (req.body || {}) as {
    channel?: BackendChannelId;
    provider?: BackendProviderId;
    recipientPhone?: string;
    recipientName?: string;
    to?: string;
    partyName?: string;
    message?: string;
    countryCode?: string;
    intent?: string;
    relatedOrderNumber?: string;
    orderNumber?: string;
    templatePayload?: Record<string, unknown>;
    templateName?: string;
    templateVariables?: Record<string, string>;
  };

  if (!message || typeof message !== 'string' || !message.trim()) {
    res.status(400).json({ error: 'INVALID_MESSAGE', message: 'Isi pesan tidak boleh kosong.' });
    return;
  }

  const adapter =
    channelRegistry.getAdapter(provider) || channelRegistry.getAdapter('fonnte');
  if (!adapter) {
    res.status(500).json({ error: 'NO_ADAPTER', message: 'Adapter komunikasi belum tersedia.' });
    return;
  }

  const resolvedTemplatePayload =
    templatePayload ||
    (templateName ? { name: templateName, variables: templateVariables || {} } : undefined);

  const result = await adapter.sendMessage({
    channel,
    provider: adapter.providerId,
    recipientPhone: recipientPhone || to || '',
    recipientName: recipientName || partyName || 'Kontak',
    message: message.trim(),
    countryCode,
    intent,
    relatedOrderNumber: relatedOrderNumber || orderNumber,
    templatePayload: resolvedTemplatePayload,
  });

  res.status(result.ok ? 200 : 400).json(result);
});

app.post('/api/webhooks/fonnte', (req, res) => {
  if (!fonnteAdapter.verifyWebhookSecret(req.headers, req.body)) {
    res.status(401).json({
      ok: false,
      error: 'INVALID_FONNTE_WEBHOOK_SECRET',
      message: 'Secret webhook Fonnte tidak valid.',
    });
    return;
  }
  const parsed = fonnteAdapter.parseInboundWebhook(req.body);
  if (!parsed) {
    res.status(400).json({ ok: false, message: 'Payload webhook Fonnte tidak lengkap.' });
    return;
  }
  recordAndBroadcastWebhook(parsed);
  res.json({ ok: true, received: parsed });
});

app.post('/api/webhooks/openwa', (req, res) => {
  const rawReq = req as RawBodyRequest;
  const rawBody = rawReq.rawBody ?? Buffer.from(JSON.stringify(req.body || {}), 'utf8');
  const signature = req.header('x-openwa-signature') || req.header('X-OpenWA-Signature');

  if (!openWaAdapter.verifyWebhookSignature(rawBody, signature)) {
    res.status(401).json({
      ok: false,
      error: 'INVALID_OPENWA_SIGNATURE',
      message: 'Tanda tangan HMAC-SHA256 webhook OpenWA tidak valid.',
    });
    return;
  }

  const parsedEvent = openWaAdapter.parseWebhookEvent(req.body);
  if (!parsedEvent) {
    res.status(400).json({
      ok: false,
      error: 'UNSUPPORTED_OPENWA_EVENT',
      message: 'Payload webhook OpenWA tidak dikenali atau data tidak lengkap.',
    });
    return;
  }

  recordAndBroadcastRealtimeEvent(parsedEvent);
  res.json({ ok: true, event: parsedEvent });
});

app.get('/api/communication/openwa/session', async (_req, res) => {
  const info = await openWaAdapter.getSessionStatus();
  res.json(info);
});

app.get('/api/communication/openwa/qr', async (_req, res) => {
  const qr = await openWaAdapter.getSessionQr();
  res.status(qr.ok ? 200 : 200).json(qr);
});

app.post('/api/communication/openwa/webhook/register', async (req, res) => {
  const { webhookUrl, events } = (req.body || {}) as {
    webhookUrl?: string;
    events?: string[];
  };
  if (!webhookUrl || typeof webhookUrl !== 'string') {
    res.status(400).json({ ok: false, message: 'URL webhook wajib diisi.' });
    return;
  }
  const result = await openWaAdapter.registerWebhook(
    webhookUrl.trim(),
    Array.isArray(events) ? events.filter((e): e is string => typeof e === 'string') : undefined
  );
  res.status(result.ok ? 200 : 400).json(result);
});

app.post('/api/communication/openwa/read', async (req, res) => {
  const { phone, chatId, messageIds } = (req.body || {}) as {
    phone?: string;
    chatId?: string;
    messageIds?: string[];
  };
  const resolvedChatId = chatId || toOpenWaChatId(phone || '');
  if (!resolvedChatId) {
    res.status(400).json({ ok: false, message: 'Nomor telepon atau chatId wajib diisi.' });
    return;
  }
  const cleanIds = Array.isArray(messageIds)
    ? messageIds.filter((id): id is string => typeof id === 'string' && id.trim().length > 0).slice(0, 50)
    : [];

  const result = await openWaAdapter.markChatRead({
    phone,
    chatId: resolvedChatId,
    messageIds: cleanIds,
  });

  if (result.ok) {
    const now = new Date().toISOString();
    const resolvedPhone = fromOpenWaChatId(resolvedChatId);
    for (const msgId of cleanIds) {
      recordAndBroadcastRealtimeEvent({
        type: 'message_ack',
        eventId: `owa-read-${msgId}-${Date.now()}`,
        provider: 'openwa',
        sessionId: openWaAdapter.getSessionId(),
        gatewayMessageId: msgId,
        chatId: resolvedChatId,
        phone: resolvedPhone,
        status: 'READ',
        ackCode: 3,
        timestamp: now,
      });
    }
  }
  res.status(result.ok ? 200 : 400).json(result);
});

app.post('/api/communication/openwa/edit', async (req, res) => {
  const { phone, chatId, messageId, text } = (req.body || {}) as {
    phone?: string;
    chatId?: string;
    messageId?: string;
    text?: string;
  };
  if (!messageId || typeof messageId !== 'string' || !text || typeof text !== 'string' || !text.trim()) {
    res.status(400).json({ ok: false, message: 'messageId dan teks baru wajib diisi.' });
    return;
  }
  const resolvedChatId = chatId || toOpenWaChatId(phone || '');
  const result = await openWaAdapter.editMessage({
    phone,
    chatId: resolvedChatId,
    messageId: messageId.trim(),
    text: text.trim(),
  });

  if (result.ok) {
    recordAndBroadcastRealtimeEvent({
      type: 'message_edited',
      eventId: `owa-edit-${messageId}-${Date.now()}`,
      provider: 'openwa',
      sessionId: openWaAdapter.getSessionId(),
      gatewayMessageId: messageId.trim(),
      chatId: resolvedChatId || undefined,
      phone: fromOpenWaChatId(resolvedChatId || phone || ''),
      newText: text.trim(),
      timestamp: new Date().toISOString(),
    });
  }
  res.status(result.ok ? 200 : 400).json(result);
});

app.post('/api/communication/openwa/delete', async (req, res) => {
  const { phone, chatId, messageId, forEveryone = true } = (req.body || {}) as {
    phone?: string;
    chatId?: string;
    messageId?: string;
    forEveryone?: boolean;
  };
  if (!messageId || typeof messageId !== 'string') {
    res.status(400).json({ ok: false, message: 'messageId wajib diisi.' });
    return;
  }
  const resolvedChatId = chatId || toOpenWaChatId(phone || '');
  const result = await openWaAdapter.deleteMessage({
    phone,
    chatId: resolvedChatId,
    messageId: messageId.trim(),
    forEveryone: Boolean(forEveryone),
  });

  if (result.ok) {
    recordAndBroadcastRealtimeEvent({
      type: 'message_deleted',
      eventId: `owa-del-${messageId}-${Date.now()}`,
      provider: 'openwa',
      sessionId: openWaAdapter.getSessionId(),
      gatewayMessageId: messageId.trim(),
      chatId: resolvedChatId || undefined,
      phone: fromOpenWaChatId(resolvedChatId || phone || ''),
      deletedBy: 'AGENT',
      forEveryone: Boolean(forEveryone),
      timestamp: new Date().toISOString(),
    });
  }
  res.status(result.ok ? 200 : 400).json(result);
});

app.post('/api/communication/openwa/react', async (req, res) => {
  const { phone, chatId, messageId, reaction } = (req.body || {}) as {
    phone?: string;
    chatId?: string;
    messageId?: string;
    reaction?: string;
  };
  if (!messageId || typeof messageId !== 'string' || typeof reaction !== 'string') {
    res.status(400).json({ ok: false, message: 'messageId dan reaction wajib diisi.' });
    return;
  }
  const resolvedChatId = chatId || toOpenWaChatId(phone || '');
  const cleanReaction = reaction.trim().slice(0, 8);
  const result = await openWaAdapter.reactMessage({
    phone,
    chatId: resolvedChatId,
    messageId: messageId.trim(),
    reaction: cleanReaction,
  });

  if (result.ok) {
    recordAndBroadcastRealtimeEvent({
      type: 'message_reaction',
      eventId: `owa-react-${messageId}-${Date.now()}`,
      provider: 'openwa',
      sessionId: openWaAdapter.getSessionId(),
      gatewayMessageId: messageId.trim(),
      chatId: resolvedChatId || undefined,
      phone: fromOpenWaChatId(resolvedChatId || phone || ''),
      emoji: cleanReaction,
      sender: 'AGENT',
      timestamp: new Date().toISOString(),
    });
  }
  res.status(result.ok ? 200 : 400).json(result);
});

app.post('/api/communication/openwa/typing', async (req, res) => {
  const { phone, chatId, state = 'composing' } = (req.body || {}) as {
    phone?: string;
    chatId?: string;
    state?: 'composing' | 'paused' | 'recording';
  };
  const allowedStates = ['composing', 'paused', 'recording'] as const;
  const safeState = allowedStates.includes(state) ? state : 'composing';
  const resolvedChatId = chatId || toOpenWaChatId(phone || '');
  if (!resolvedChatId) {
    res.status(400).json({ ok: false, message: 'Nomor telepon atau chatId wajib diisi.' });
    return;
  }
  const result = await openWaAdapter.sendTyping({
    phone,
    chatId: resolvedChatId,
    state: safeState,
  });
  res.status(result.ok ? 200 : 400).json(result);
});

app.get('/api/webhooks/whatsapp-cloud', (req, res) => {
  const check = whatsappCloudAdapter.verifyWebhookChallenge(
    req.query as Record<string, unknown>
  );
  if (check.ok && check.challenge) {
    res.status(200).send(check.challenge);
    return;
  }
  res.status(403).send('Webhook verification failed');
});

app.post('/api/webhooks/whatsapp-cloud', (req, res) => {
  const rawReq = req as RawBodyRequest;
  const rawBody = rawReq.rawBody ?? Buffer.from(JSON.stringify(req.body || {}), 'utf8');
  const signature = req.header('x-hub-signature-256') || req.header('X-Hub-Signature-256');
  if (!whatsappCloudAdapter.verifyWebhookSignature(rawBody, signature)) {
    res.status(401).json({
      ok: false,
      error: 'INVALID_WABA_SIGNATURE',
      message: 'Tanda tangan X-Hub-Signature-256 webhook Meta WhatsApp Cloud tidak valid.',
    });
    return;
  }
  const parsed = whatsappCloudAdapter.parseInboundWebhook(req.body);
  if (parsed) {
    recordAndBroadcastWebhook(parsed);
  }
  res.json({ ok: true, received: parsed });
});

app.get('/api/communication/inbound', (_req, res) => {
  res.json({ items: inboundWebhookBuffer });
});

app.get('/api/communication/events', (_req, res) => {
  res.json({ items: realtimeEventBuffer });
});

app.get('/api/communication/stream', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  res.write(
    `event: connected\ndata: ${JSON.stringify({
      ok: true,
      buffered: inboundWebhookBuffer.length,
      realtimeBuffered: realtimeEventBuffer.length,
      openwaRealtimeConnected: openWaAdapter.isRealtimeBridgeConnected(),
    })}\n\n`
  );
  sseClients.add(res);

  const heartbeat = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      clearInterval(heartbeat);
      sseClients.delete(res);
    }
  }, 25000);

  req.on('close', () => {
    clearInterval(heartbeat);
    sseClients.delete(res);
  });
});

app.post('/api/ai/chat', async (req, res) => {
  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      error: 'GEMINI_API_KEY_UNCONFIGURED',
      message: 'GEMINI_API_KEY belum dikonfigurasi di server.',
    });
    return;
  }

  try {
    const { message, businessContext, history } = req.body as {
      message: string;
      businessContext: Record<string, unknown>;
      history?: Array<{ role: 'user' | 'assistant'; content: string }>;
    };

    if (!message || typeof message !== 'string') {
      res.status(400).json({ error: 'INVALID_REQUEST', message: 'Pesan tidak boleh kosong.' });
      return;
    }

    const systemInstruction = `Kamu adalah Asisten Bisnis AI untuk Dropship OS (fokus pasar Indonesia, mata uang IDR / Rupiah).
Jawab dalam Bahasa Indonesia yang ringkas, profesional, dan berbasis data aktual pada konteks bisnis berikut.
Jangan mengarang angka di luar konteks. Selalu bedakan antara laba kotor (gross profit) dan estimasi laba bersih (net profit).
Analisis juga metrik lanjutan jika tersedia di konteks: ROAS kampanye iklan per kanal (campaignRoasByChannel & adPausedRecommendations), tingkat retur/RTS COD per kota & ekspedisi (codRtsByCity & codRtsByCourier), varian stok menipis (lowStockVariants), dan produk bermargin tipis/minus (thinOrNegativeMarginProducts) untuk memberikan rekomendasi praktis kapan menaikkan harga, mengganti supplier, atau menjeda iklan boncos.
Jika user meminta aksi sensitif (transaksi keuangan, ubah harga massal, kirim pesan ke supplier, refund, atau batalkan pesanan), usulkan aksi melalui field suggestedAction agar user mengkonfirmasi secara eksplisit sebelum dieksekusi.

ATURAN FORMAT JAWABAN (WAJIB DIPATUHI):
1. Field \`reply\`:
   - Buka dengan 1 kalimat ringkasan inti (1-2 baris).
   - Susun rincian data menggunakan baris poin (\`- \`) atau daftar bernomor (\`1. \`) agar mudah dipindai, jangan mengirim satu paragraf panjang tanpa jeda baris.
   - Tebalkan angka nominal Rupiah, persentase, kode SKU, dan nama produk/kota menggunakan \`**teks**\` (contoh: **Rp 145.000**, **ROAS 3.8x**).
2. Field \`highlights\`: Maksimal 4 ringkasan metrik singkat format \`Label: Nilai\` (contoh: \`ROAS Terbaik: Shopee (4.2x)\`).
3. Field \`nextSteps\`: 1-3 langkah tindakan praktis berikutnya yang bisa dikerjakan admin hari ini.

KONTEKS BISNIS AKTUAL:
${JSON.stringify(businessContext, null, 2)}`;

    const conversationText = (history || [])
      .slice(-6)
      .map((h) => `${h.role === 'user' ? 'Pengguna' : 'Asisten'}: ${h.content}`)
      .join('\n');

    const prompt = conversationText
      ? `${conversationText}\nPengguna: ${message}`
      : message;

    const response = await generateContentWithRetry(ai, {
      model: DEFAULT_GEMINI_TEXT_MODEL,
      contents: prompt,
      config: {
        systemInstruction,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            reply: {
              type: Type.STRING,
              description: 'Jawaban analisis bisnis terstruktur dengan paragraf singkat, poin bullet/bernomor, dan penebalan angka kunci (**Rp ...**).',
            },
            highlights: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'Maksimal 4 poin metrik ringkas format "Label: Nilai".',
            },
            nextSteps: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: '1 hingga 3 langkah tindak lanjut praktis untuk admin.',
            },
            suggestedAction: {
              type: Type.OBJECT,
              properties: {
                type: {
                  type: Type.STRING,
                  description:
                    'Salah satu dari: NONE, ADJUST_PRICE, CANCEL_ORDER, REFUND_ORDER, SEND_SUPPLIER_REMINDER, RECORD_EXPENSE',
                },
                title: { type: Type.STRING },
                description: { type: Type.STRING },
                requiresConfirmation: { type: Type.BOOLEAN },
                targetId: { type: Type.STRING },
                payloadValue: { type: Type.NUMBER },
              },
            },
          },
          required: ['reply', 'highlights'],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim());
    res.json({
      source: 'gemini',
      ...parsed,
    });
  } catch (err) {
    sendGeminiErrorResponse(res, 'chat', err, 'Gagal menghubungi layanan Gemini AI.');
  }
});

app.post('/api/ai/marketing', async (req, res) => {
  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      error: 'GEMINI_API_KEY_UNCONFIGURED',
      message: 'GEMINI_API_KEY belum dikonfigurasi di server.',
    });
    return;
  }

  try {
    const { mode, productName, category, sellingPrice, channel, tone } = req.body as {
      mode: 'caption' | 'description' | 'script';
      productName: string;
      category: string;
      sellingPrice: number;
      channel: string;
      tone: string;
    };

    const modeLabel =
      mode === 'caption'
        ? 'Caption media sosial yang menarik & CTA jelas'
        : mode === 'description'
          ? 'Deskripsi produk marketplace SEO-friendly dengan poin keunggulan'
          : 'Naskah video pendek (TikTok/Reels 30 detik dengan hook, isi, CTA)';

    const response = await generateContentWithRetry(ai, {
      model: DEFAULT_GEMINI_TEXT_MODEL,
      contents: `Buatkan ${modeLabel} dalam Bahasa Indonesia untuk produk dropship berikut:
Nama Produk: ${productName}
Kategori: ${category}
Harga Jual: Rp ${sellingPrice.toLocaleString('id-ID')}
Kanal Target: ${channel}
Gaya Bahasa: ${tone}
Jangan gunakan klaim palsu atau berlebihan.`,
    });

    res.json({
      source: 'gemini',
      content: response.text ?? '',
    });
  } catch (err) {
    sendGeminiErrorResponse(res, 'marketing', err, 'Gagal menghasilkan konten AI.');
  }
});

app.post('/api/ai/agent-process', async (req, res) => {
  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      error: 'GEMINI_API_KEY_UNCONFIGURED',
      message: 'GEMINI_API_KEY belum dikonfigurasi di server.',
    });
    return;
  }

  try {
    const {
      text,
      partyType,
      partyName,
      orderContext,
      productsCatalog,
      customerContext,
      agentSession,
      recentMessages,
    } = req.body as {
      text: string;
      partyType: 'CUSTOMER' | 'SUPPLIER';
      partyName: string;
      orderContext?: Record<string, unknown>;
      productsCatalog?: Array<Record<string, unknown>>;
      customerContext?: Record<string, unknown>;
      agentSession?: Record<string, unknown>;
      recentMessages?: Array<{ sender: string; text: string }>;
    };

    if (!text || typeof text !== 'string') {
      res.status(400).json({ error: 'INVALID_REQUEST', message: 'Teks pesan wajib diisi.' });
      return;
    }

    const systemInstruction = `Kamu adalah Agen AI Operasional Chat untuk Dropship OS Indonesia.
Tugasmu menganalisis pesan masuk dari ${partyType === 'SUPPLIER' ? 'SUPPLIER' : 'PELANGGAN'} dan menentukan intent serta balasan otomatis dalam Bahasa Indonesia yang sopan, singkat, dan akurat.

ATURAN WAJIB:
1. Jika PELANGGAN mengirim konfirmasi/bukti pembayaran atau mengaku sudah transfer, pilih intent "CUSTOMER_PAYMENT_CONFIRMATION", set markPaymentClaimPendingAdmin=true, requiresAdminConfirm=true. JANGAN pernah menganggap pembayaran langsung lunas tanpa verifikasi mutasi manual admin.
2. Jika PELANGGAN pertama kali bertanya / ingin membeli produk dari katalog (misal "kak saya mau beli barang b") dan stok belum dicek di sesi ini -> pilih intent "CUSTOMER_PRODUCT_INQUIRY", set shouldCheckSupplierStockFirst=true, isi matchedProductId, requestedQuantity, dan balas bahwa kita akan cek stok dulu ke supplier/gudang.
3. Jika PELANGGAN mengonfirmasi pesanan ("iya kak saya mau beli barang A" setelah diskusi / data lengkap tersedia, atau saat stage AWAITING_CUSTOMER_DATA_AND_PAYMENT pembeli mengirim alamat lengkap + kurir + metode pembayaran):
   - Jika alamat pengiriman & metode pembayaran lengkap -> pilih "CUSTOMER_ORDER_CONFIRMATION" atau "CUSTOMER_ORDER_DETAILS_PROVIDED", set shouldCreateOrderAndInvoice=true, isi extractedShippingAddress, extractedShippingProvider, extractedPaymentMethod, dan konfirmasi akan dibuatkan pesanan & invoice.
   - Jika data belum lengkap -> minta kelengkapan alamat pengiriman, kurir, dan metode bayar (TRANSFER_BANK / QRIS_EWALLET / VIRTUAL_ACCOUNT / COD).
4. Jika SUPPLIER membalas tentang stok:
   - Jika stok siap/tersedia -> "SUPPLIER_STOCK_READY", supplierStockOutcome="READY"
   - Jika stok habis/kosong/tidak ready -> "SUPPLIER_STOCK_EMPTY", supplierStockOutcome="EMPTY", requiresAdminConfirm=true
   - Jika stok kurang / hanya sebagian -> "SUPPLIER_STOCK_PARTIAL", supplierStockOutcome="PARTIAL", requiresAdminConfirm=true
5. Jika SUPPLIER mengirim nomor resi -> "SUPPLIER_TRACKING_NUMBER" dan isi extractedTrackingNumber.
6. Jika PELANGGAN menyatakan siap COD ("siap terima") -> "CUSTOMER_COD_READY" dan markCodReady=true.

ATURAN FORMAT BALASAN CHAT (\`suggestedAutoReply\`):
- Gunakan format WhatsApp yang rapi, ramah, dan mudah dibaca di layar HP:
  1) Sapaan singkat + inti jawaban (maksimal 2 kalimat per paragraf).
  2) Jika menanyakan kelengkapan data atau merinci item/resi, pisahkan dengan baris baru dan poin \`- \` atau angka \`1. \`.
  3) Gunakan tanda bintang tunggal \`*teks*\` untuk menebalkan nama produk, nominal, atau status penting (jangan gunakan \`**ganda**\` atau heading \`#\`).
- Field \`summary\`: ringkas dalam 1 kalimat jelas untuk log admin.

KONTEKS SESI SAAT INI:
${JSON.stringify(agentSession || {}, null, 2)}

KONTEKS PESANAN:
${JSON.stringify(orderContext || {}, null, 2)}

KONTEKS PELANGGAN:
${JSON.stringify(customerContext || {}, null, 2)}

KATALOG PRODUK AKTIF (Ringkas):
${JSON.stringify((productsCatalog || []).slice(0, 15), null, 2)}

RIWAYAT CHAT TERAKHIR:
${JSON.stringify((recentMessages || []).slice(-6), null, 2)}`;

    const response = await generateContentWithRetry(ai, {
      model: DEFAULT_GEMINI_TEXT_MODEL,
      contents: `Pengirim (${partyType} - ${partyName}): "${text}"`,
      config: {
        systemInstruction,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            detectedIntent: { type: Type.STRING },
            confidence: { type: Type.NUMBER },
            summary: { type: Type.STRING },
            markPaymentClaimPendingAdmin: { type: Type.BOOLEAN },
            markCodReady: { type: Type.BOOLEAN },
            supplierStockOutcome: { type: Type.STRING },
            supplierAvailableQty: { type: Type.NUMBER },
            extractedTrackingNumber: { type: Type.STRING },
            markPoConfirmed: { type: Type.BOOLEAN },
            requiresAdminConfirm: { type: Type.BOOLEAN },
            shouldCheckSupplierStockFirst: { type: Type.BOOLEAN },
            shouldCreateOrderAndInvoice: { type: Type.BOOLEAN },
            matchedProductId: { type: Type.STRING },
            requestedQuantity: { type: Type.NUMBER },
            extractedRecipientName: { type: Type.STRING },
            extractedShippingAddress: { type: Type.STRING },
            extractedShippingProvider: { type: Type.STRING },
            extractedPaymentMethod: { type: Type.STRING },
            suggestedAutoReply: { type: Type.STRING },
          },
          required: [
            'detectedIntent',
            'confidence',
            'summary',
            'markPaymentClaimPendingAdmin',
            'markCodReady',
            'supplierStockOutcome',
            'requiresAdminConfirm',
            'suggestedAutoReply',
          ],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim()) as Record<string, unknown>;
    if (typeof parsed.suggestedAutoReply === 'string') {
      parsed.suggestedAutoReply = normalizeWhatsAppChatFormat(parsed.suggestedAutoReply);
    }
    res.json({
      source: 'GEMINI_AI',
      ...parsed,
    });
  } catch (err) {
    sendGeminiErrorResponse(
      res,
      'agent-process',
      err,
      'Gagal memproses pesan dengan Gemini AI.'
    );
  }
});

app.post('/api/ai/research', async (req, res) => {
  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      error: 'GEMINI_API_KEY_UNCONFIGURED',
      message: 'GEMINI_API_KEY belum dikonfigurasi di server.',
    });
    return;
  }

  try {
    const {
      productName,
      category,
      targetChannel,
      competitorMinPrice,
      competitorMaxPrice,
      targetSellingPrice,
      wholesaleCost,
      weightGrams,
      competitorReviewNotes,
    } = (req.body || {}) as {
      productName?: string;
      category?: string;
      targetChannel?: string;
      competitorMinPrice?: number;
      competitorMaxPrice?: number;
      targetSellingPrice?: number;
      wholesaleCost?: number;
      weightGrams?: number;
      competitorReviewNotes?: string;
    };

    if (!productName || typeof productName !== 'string' || !productName.trim()) {
      res.status(400).json({ error: 'INVALID_REQUEST', message: 'Nama produk wajib diisi.' });
      return;
    }

    const systemInstruction = `Kamu adalah Analis Riset Produk E-Commerce & Sourcing Indonesia untuk Dropship OS.
Berikan analisis objektif berbasis pasar Indonesia (Shopee, Tokopedia, TikTok Shop) dalam Bahasa Indonesia.
Fokus pada kelayakan dropship: pain point dari ulasan pembeli, angle iklan/konten yang menjual, risiko retur/ongkir/kompetisi, harga jual psikologis, serta ide bundling/upsell untuk menaikkan AOV.
Jangan mengarang klaim medis/palsu.`;

    const prompt = `Analisis kandidat produk riset berikut:
Nama Produk: ${productName.trim()}
Kategori: ${category || 'Umum'}
Kanal Target: ${targetChannel || 'Shopee'}
Rentang Harga Kompetitor: Rp ${Number(competitorMinPrice || 0).toLocaleString('id-ID')} - Rp ${Number(competitorMaxPrice || 0).toLocaleString('id-ID')}
Harga Jual Target: Rp ${Number(targetSellingPrice || 0).toLocaleString('id-ID')}
Estimasi Harga Modal Supplier: Rp ${Number(wholesaleCost || 0).toLocaleString('id-ID')}
Berat Estimasi: ${Number(weightGrams || 400)} gram
Catatan / Keluhan Ulasan Kompetitor: ${competitorReviewNotes || 'Belum ada catatan ulasan khusus.'}`;

    const response = await generateContentWithRetry(ai, {
      model: DEFAULT_GEMINI_TEXT_MODEL,
      contents: prompt,
      config: {
        systemInstruction,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            marketDemandSummary: {
              type: Type.STRING,
              description: 'Ringkasan potensi permintaan & daya tarik produk di Indonesia.',
            },
            targetAudience: {
              type: Type.STRING,
              description: 'Segmen pembeli paling potensial di Indonesia.',
            },
            painPoints: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'Maksimal 4 masalah pembeli atau kelemahan produk kompetitor.',
            },
            winningAngles: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'Maksimal 4 angle hook konten/iklan untuk TikTok/Reels/Shopee.',
            },
            riskWarnings: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'Maksimal 3 risiko operasional/ongkir/COD yang perlu diantisipasi.',
            },
            suggestedSellingPrice: {
              type: Type.NUMBER,
              description: 'Rekomendasi harga jual IDR yang kompetitif namun tetap menjaga margin.',
            },
            suggestedBundlingIdea: {
              type: Type.STRING,
              description: 'Ide paket bundling atau bonus kecil untuk menaikkan konversi.',
            },
          },
          required: [
            'marketDemandSummary',
            'targetAudience',
            'painPoints',
            'winningAngles',
            'riskWarnings',
            'suggestedSellingPrice',
            'suggestedBundlingIdea',
          ],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim());
    res.json({
      source: 'gemini',
      analyzedAt: new Date().toISOString(),
      ...parsed,
    });
  } catch (err) {
    sendGeminiErrorResponse(
      res,
      'research',
      err,
      'Gagal menganalisis produk dengan Gemini AI.'
    );
  }
});

app.post('/api/ai/research-trends', async (req, res) => {
  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      error: 'GEMINI_API_KEY_UNCONFIGURED',
      message: 'GEMINI_API_KEY belum dikonfigurasi di server.',
    });
    return;
  }

  try {
    const { niche, targetMarketplace, maxModalIdr, focusMode } = (req.body || {}) as {
      niche?: string;
      targetMarketplace?: string;
      maxModalIdr?: number;
      focusMode?: 'PRODUCT_TRENDS' | 'SUPPLIER_HUBS';
    };

    if (!niche || typeof niche !== 'string' || !niche.trim()) {
      res.status(400).json({ error: 'INVALID_REQUEST', message: 'Niche atau kata kunci wajib diisi.' });
      return;
    }

    const normalizedNiche = niche.trim().toLowerCase();
    const normalizedMarketplace = (targetMarketplace || 'Shopee & TikTok Shop').trim();
    const normalizedModal = Number(maxModalIdr || 100000);
    const normalizedMode = focusMode === 'SUPPLIER_HUBS' ? 'SUPPLIER_HUBS' : 'PRODUCT_TRENDS';
    const cacheKey = `${normalizedMode}::${normalizedNiche}::${normalizedMarketplace.toLowerCase()}::${normalizedModal}`;

    const cached = trendDiscoveryCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      res.json({
        ...cached.payload,
        cached: true,
      });
      return;
    }

    const modeText =
      normalizedMode === 'SUPPLIER_HUBS'
        ? 'fokus pencarian sentra produksi lokal, pabrik/konveksi, distributor utama, dan kata kunci pencarian supplier tangan pertama di Indonesia'
        : 'fokus riset ide winning product yang sedang dicari pembeli Indonesia, estimasi harga modal vs jual, dan potensi repeat order';

    const prompt = `Lakukan riset pasar e-commerce Indonesia (${modeText}) untuk:
- Niche / Kategori: ${niche.trim()}
- Target Kanal: ${normalizedMarketplace}
- Batas Maksimal Modal per Unit: Rp ${normalizedModal.toLocaleString('id-ID')}

Berikan jawaban terstruktur dalam Bahasa Indonesia mencakup:
1. 4-5 rekomendasi ide produk spesifik atau sentra supplier tangan pertama di Indonesia (sebutkan kota sentra seperti Bandung, Jakarta Barat/Tanah Abang, Solo, Surabaya, Tangerang jika relevan).
2. Estimasi kisaran harga modal vs harga jual pasar IDR.
3. Kata kunci pencarian supplier tangan pertama yang efektif (di Google Maps, direktori pabrik, atau grosir).
4. Kriteria verifikasi agar tidak tertipu reseller/makelar.`;

    let task = trendDiscoveryInFlight.get(cacheKey);
    if (!task) {
      task = (async () => {
        const response = await generateContentWithRetry(ai, {
          model: DEFAULT_GEMINI_TEXT_MODEL,
          contents: prompt,
          config: {
            tools: [{ googleSearch: {} }],
          },
        });

        const rawChunks =
          response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
        const groundingSources = rawChunks
          .map((c: { web?: { uri?: string; title?: string } }) =>
            c?.web?.uri
              ? {
                  uri: c.web.uri,
                  title: c.web.title || c.web.uri,
                }
              : null
          )
          .filter((x): x is { uri: string; title: string } => Boolean(x))
          .slice(0, 8);

        const payload = {
          source: 'gemini' as const,
          markdown: response.text ?? '',
          groundingSources,
          generatedAt: new Date().toISOString(),
        };
        trendDiscoveryCache.set(cacheKey, {
          expiresAt: Date.now() + TREND_CACHE_TTL_MS,
          payload,
        });
        return payload;
      })().finally(() => {
        trendDiscoveryInFlight.delete(cacheKey);
      });
      trendDiscoveryInFlight.set(cacheKey, task);
    }

    const resultPayload = await task;
    res.json(resultPayload);
  } catch (err) {
    sendGeminiErrorResponse(
      res,
      'research-trends',
      err,
      'Gagal mencari tren pasar & referensi supplier dengan Gemini AI.'
    );
  }
});

function getGosomScraperConfig(): {
  baseUrl: string;
  host: string;
  apiKey?: string;
} | null {
  const rawBase = (process.env.GMAPS_SCRAPER_BASE_URL || '').trim();
  if (!rawBase) return null;
  try {
    const parsed = new URL(rawBase);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    const hostname = parsed.hostname.toLowerCase();
    if (
      hostname === '169.254.169.254' ||
      hostname === 'metadata.google.internal' ||
      hostname.endsWith('.internal')
    ) {
      return null;
    }
    const cleanBase = parsed.toString().replace(/\/+$/, '');
    const apiKey = (process.env.GMAPS_SCRAPER_API_KEY || '').trim() || undefined;
    return { baseUrl: cleanBase, host: parsed.host, apiKey };
  } catch {
    return null;
  }
}

function buildGosomHeaders(apiKey?: string, includeJson = true): Record<string, string> {
  const headers: Record<string, string> = {};
  if (includeJson) headers['Content-Type'] = 'application/json';
  if (apiKey) {
    headers['X-API-Key'] = apiKey;
    headers['Authorization'] = `Bearer ${apiKey}`;
  }
  return headers;
}

app.get('/api/sourcing/gmaps-scraper/status', async (_req, res) => {
  const cfg = getGosomScraperConfig();
  if (!cfg) {
    res.json({
      configured: false,
      reachable: false,
      hasApiKey: false,
      message:
        'GMAPS_SCRAPER_BASE_URL belum dikonfigurasi. Anda tetap bisa memakai Impor CSV/JSON hasil CLI gosom/google-maps-scraper.',
    });
    return;
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    const resp = await fetch(`${cfg.baseUrl}/api/v1/jobs`, {
      method: 'GET',
      headers: buildGosomHeaders(cfg.apiKey, false),
      signal: controller.signal,
    });
    clearTimeout(timeout);

    res.json({
      configured: true,
      reachable: resp.ok,
      host: cfg.host,
      hasApiKey: Boolean(cfg.apiKey),
      statusCode: resp.status,
      message: resp.ok
        ? `Terhubung ke instance gosom/google-maps-scraper (${cfg.host}).`
        : `Server scraper merespons HTTP ${resp.status}. Periksa endpoint /api/v1/jobs atau GMAPS_SCRAPER_API_KEY.`,
    });
  } catch (err) {
    res.json({
      configured: true,
      reachable: false,
      host: cfg.host,
      hasApiKey: Boolean(cfg.apiKey),
      message:
        err instanceof Error
          ? `Tidak dapat menghubungi ${cfg.host}: ${err.message}`
          : `Tidak dapat menghubungi ${cfg.host}.`,
    });
  }
});

app.get('/api/sourcing/gmaps-scraper/jobs', async (_req, res) => {
  const cfg = getGosomScraperConfig();
  if (!cfg) {
    res.status(503).json({
      error: 'GMAPS_SCRAPER_UNCONFIGURED',
      message: 'GMAPS_SCRAPER_BASE_URL belum diset di environment server.',
    });
    return;
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    const resp = await fetch(`${cfg.baseUrl}/api/v1/jobs`, {
      method: 'GET',
      headers: buildGosomHeaders(cfg.apiKey, false),
      signal: controller.signal,
    });
    clearTimeout(timeout);
    const text = await resp.text();
    const data = text ? JSON.parse(text) : [];
    if (!resp.ok) {
      res.status(resp.status).json({
        error: 'GMAPS_SCRAPER_UPSTREAM_ERROR',
        message: `Gagal memuat daftar job scraper (HTTP ${resp.status}).`,
        upstream: data,
      });
      return;
    }
    res.json({ ok: true, jobs: Array.isArray(data) ? data : data?.jobs || data?.data || [] });
  } catch (err) {
    res.status(502).json({
      error: 'GMAPS_SCRAPER_UNREACHABLE',
      message: err instanceof Error ? err.message : 'Gagal terhubung ke gosom/google-maps-scraper.',
    });
  }
});

app.post('/api/sourcing/gmaps-scraper/jobs', async (req, res) => {
  const cfg = getGosomScraperConfig();
  if (!cfg) {
    res.status(503).json({
      error: 'GMAPS_SCRAPER_UNCONFIGURED',
      message: 'GMAPS_SCRAPER_BASE_URL belum diset di environment server.',
    });
    return;
  }

  const body = (req.body || {}) as {
    name?: string;
    keywords?: unknown;
    lang?: string;
    depth?: number;
    email?: boolean;
    maxTime?: number;
    zoom?: number;
    lat?: string | number;
    lon?: string | number;
  };

  const keywords = Array.isArray(body.keywords)
    ? body.keywords
        .filter((k): k is string => typeof k === 'string' && k.trim().length > 0)
        .map((k) => k.trim())
        .slice(0, 25)
    : [];

  if (keywords.length === 0) {
    res.status(400).json({
      error: 'INVALID_KEYWORDS',
      message: 'Minimal 1 kata kunci pencarian supplier wajib diisi.',
    });
    return;
  }

  const payload = {
    name: typeof body.name === 'string' && body.name.trim() ? body.name.trim().slice(0, 100) : `Dropship Sourcing ${new Date().toISOString().slice(0, 10)}`,
    keywords,
    lang: typeof body.lang === 'string' && body.lang.trim() ? body.lang.trim().slice(0, 10) : 'id',
    depth: Math.max(1, Math.min(20, Number(body.depth) || 5)),
    email: Boolean(body.email),
    max_time: Math.max(30, Math.min(900, Number(body.maxTime) || 180)),
    ...(body.zoom ? { zoom: Number(body.zoom) } : {}),
    ...(body.lat !== undefined && body.lon !== undefined
      ? { lat: String(body.lat), lon: String(body.lon) }
      : {}),
  };

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    let resp = await fetch(`${cfg.baseUrl}/api/v1/jobs`, {
      method: 'POST',
      headers: buildGosomHeaders(cfg.apiKey, true),
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    if (resp.status === 404) {
      resp = await fetch(`${cfg.baseUrl}/api/v1/scrape`, {
        method: 'POST',
        headers: buildGosomHeaders(cfg.apiKey, true),
        body: JSON.stringify({
          keyword: keywords[0],
          keywords,
          lang: payload.lang,
          max_depth: payload.depth,
          email: payload.email,
        }),
        signal: controller.signal,
      });
    }
    clearTimeout(timeout);
    const rawText = await resp.text();
    let parsed: unknown = rawText;
    try {
      parsed = rawText ? JSON.parse(rawText) : {};
    } catch {
      parsed = { rawText };
    }
    if (!resp.ok) {
      res.status(resp.status).json({
        error: 'GMAPS_SCRAPER_JOB_CREATE_FAILED',
        message: `Server scraper menolak job (HTTP ${resp.status}).`,
        upstream: parsed,
      });
      return;
    }
    res.json({ ok: true, job: parsed });
  } catch (err) {
    res.status(502).json({
      error: 'GMAPS_SCRAPER_UNREACHABLE',
      message: err instanceof Error ? err.message : 'Gagal mengirim job ke gosom/google-maps-scraper.',
    });
  }
});

app.get('/api/sourcing/gmaps-scraper/jobs/:jobId', async (req, res) => {
  const cfg = getGosomScraperConfig();
  if (!cfg) {
    res.status(503).json({
      error: 'GMAPS_SCRAPER_UNCONFIGURED',
      message: 'GMAPS_SCRAPER_BASE_URL belum diset di environment server.',
    });
    return;
  }

  const jobId = (req.params.jobId || '').trim();
  if (!/^[a-zA-Z0-9_-]{1,120}$/.test(jobId)) {
    res.status(400).json({
      error: 'INVALID_JOB_ID',
      message: 'Format ID job tidak valid.',
    });
    return;
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    const jobResp = await fetch(`${cfg.baseUrl}/api/v1/jobs/${encodeURIComponent(jobId)}`, {
      method: 'GET',
      headers: buildGosomHeaders(cfg.apiKey, false),
      signal: controller.signal,
    });
    const jobText = await jobResp.text();
    let jobData: Record<string, unknown> = {};
    try {
      jobData = jobText ? (JSON.parse(jobText) as Record<string, unknown>) : {};
    } catch {
      jobData = { raw: jobText };
    }

    if (!jobResp.ok) {
      clearTimeout(timeout);
      res.status(jobResp.status).json({
        error: 'GMAPS_SCRAPER_JOB_FETCH_FAILED',
        message: `Gagal membaca status job ${jobId} (HTTP ${jobResp.status}).`,
      });
      return;
    }

    let parsedLeads = [] as ReturnType<typeof parseGosomMapsOutput>['leads'];
    const downloadRequested = req.query.download === '1' || req.query.download === 'true';
    const statusLower = String(jobData.status || jobData.state || '').toLowerCase();

    if (Array.isArray(jobData.results) || Array.isArray(jobData.data)) {
      parsedLeads = parseGosomMapsOutput(JSON.stringify(jobData)).leads;
    } else if (downloadRequested || statusLower === 'ok' || statusLower === 'completed') {
      const dlResp = await fetch(
        `${cfg.baseUrl}/api/v1/jobs/${encodeURIComponent(jobId)}/download`,
        {
          method: 'GET',
          headers: buildGosomHeaders(cfg.apiKey, false),
          signal: controller.signal,
        }
      );
      if (dlResp.ok) {
        const dlText = await dlResp.text();
        parsedLeads = parseGosomMapsOutput(dlText).leads;
      }
    }

    clearTimeout(timeout);
    res.json({
      ok: true,
      job: jobData,
      leads: parsedLeads,
    });
  } catch (err) {
    res.status(502).json({
      error: 'GMAPS_SCRAPER_UNREACHABLE',
      message: err instanceof Error ? err.message : 'Gagal mengambil hasil job gosom/google-maps-scraper.',
    });
  }
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';
  const httpServer = http.createServer(app);

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const disableHmr = process.env.DISABLE_HMR !== 'false';
    const vite = await createViteServer({
      plugins: disableHmr
        ? [
            {
              name: 'disable-hmr-client-websocket',
              enforce: 'post',
              transform(code: string, id: string) {
                if (id.replace(/\\/g, '/').endsWith('/vite/dist/client/client.mjs')) {
                  return {
                    code: code.replace(
                      'transport.connect(createHMRHandler(handleMessage));',
                      '/* HMR disabled: WebSocket transport connect skipped */'
                    ),
                    map: null,
                  };
                }
              },
            },
          ]
        : [],
      server: {
        middlewareMode: true,
        hmr: disableHmr ? false : { server: httpServer },
        ws: disableHmr ? false : { server: httpServer },
        watch: disableHmr ? null : undefined,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Dropship OS server listening on http://0.0.0.0:${PORT}`);
    if (openWaAdapter.isConfigured()) {
      openWaAdapter.startRealtimeSocketBridge((ev) => {
        recordAndBroadcastRealtimeEvent(ev);
      });
    }
  });
}

startServer();
