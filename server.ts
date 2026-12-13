import 'dotenv/config';
import fs from 'fs';
import cookieParser from 'cookie-parser';
import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';
import {
  createMarketplaceRouter,
  getMarketplaceHealthSummary,
} from './server/marketplace/router';
import { createMarketingRouter } from './server/marketing/router';
import { getMarketingHealthSummary } from './server/marketing/adapters';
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
app.use(createMarketplaceRouter());
app.use(createMarketingRouter());

function getGeminiClient(): GoogleGenAI | null {
  const key = process.env.GEMINI_API_KEY;
  if (!key || key === 'MY_GEMINI_API_KEY' || key.trim() === '') {
    return null;
  }
  return new GoogleGenAI({
    apiKey: key,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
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
Jawab dalam Bahasa Indonesia yang ringkas, profesional, berbasis data aktual yang diberikan pada konteks bisnis berikut.
Jangan mengarang angka di luar konteks. Bedakan antara laba kotor (gross profit) dan estimasi laba bersih (net profit).
Analisis juga metrik lanjutan jika tersedia di konteks: ROAS kampanye iklan per kanal (campaignRoasByChannel & adPausedRecommendations), tingkat retur/RTS COD per kota & ekspedisi (codRtsByCity & codRtsByCourier), varian stok menipis (lowStockVariants), dan produk bermargin tipis/minus (thinOrNegativeMarginProducts) untuk memberikan rekomendasi praktis kapan menaikkan harga, mengganti supplier, atau menjeda iklan boncos.
Jika user meminta aksi sensitif (transaksi keuangan, ubah harga massal, kirim pesan ke supplier, refund, atau batalkan pesanan), usulkan aksi melalui field suggestedAction agar user mengkonfirmasi secara eksplisit sebelum dieksekusi.

KONTEKS BISNIS AKTUAL:
${JSON.stringify(businessContext, null, 2)}`;

    const conversationText = (history || [])
      .slice(-6)
      .map((h) => `${h.role === 'user' ? 'Pengguna' : 'Asisten'}: ${h.content}`)
      .join('\n');

    const prompt = conversationText
      ? `${conversationText}\nPengguna: ${message}`
      : message;

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        systemInstruction,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            reply: {
              type: Type.STRING,
              description: 'Jawaban analisis bisnis yang ringkas, jelas, dan akurat.',
            },
            highlights: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'Maksimal 3 poin temuan utama dari data.',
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
    console.error('Gemini chat error:', err);
    res.status(502).json({
      error: 'GEMINI_UPSTREAM_ERROR',
      message: err instanceof Error ? err.message : 'Gagal menghubungi layanan Gemini AI.',
    });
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

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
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
    console.error('Gemini marketing error:', err);
    res.status(502).json({
      error: 'GEMINI_UPSTREAM_ERROR',
      message: err instanceof Error ? err.message : 'Gagal menghasilkan konten AI.',
    });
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

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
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

    const parsed = JSON.parse((response.text ?? '{}').trim());
    res.json({
      source: 'GEMINI_AI',
      ...parsed,
    });
  } catch (err) {
    console.error('Gemini agent-process error:', err);
    res.status(502).json({
      error: 'GEMINI_UPSTREAM_ERROR',
      message: err instanceof Error ? err.message : 'Gagal memproses pesan dengan Gemini AI.',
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
