import crypto from 'crypto';
import { io, type Socket } from 'socket.io-client';
import {
  ChannelProviderAdapter,
  HealthCheckResult,
  InboundWebhookMessage,
  normalizePhoneForGateway,
  RealtimeChatEvent,
  RealtimeMessageAckStatus,
  RealtimePresenceState,
  SendChannelMessageInput,
  SendChannelMessageResult,
} from './types';

export interface OpenWaActionResult {
  ok: boolean;
  mode: 'LIVE' | 'SANDBOX';
  detail: string;
  data?: Record<string, unknown>;
}

export interface OpenWaSessionInfo {
  ok: boolean;
  mode: 'LIVE' | 'SANDBOX';
  sessionId: string;
  status: string;
  connected: boolean;
  realtimeConnected: boolean;
  phoneNumber?: string;
  pushName?: string;
  engine?: string;
  detail: string;
}

export interface OpenWaQrResult {
  ok: boolean;
  mode: 'LIVE' | 'SANDBOX';
  sessionId: string;
  status: string;
  qrDataUrl?: string;
  qrRaw?: string;
  detail: string;
}

export const OPENWA_DEFAULT_WEBHOOK_EVENTS = [
  'message.received',
  'message.sent',
  'message.ack',
  'message.revoked',
  'message.deleted',
  'message.edited',
  'message.reaction',
  'presence.update',
  'session.status',
  'session.qr',
] as const;

export function toOpenWaChatId(phoneOrChatId: string, countryCode = '62'): string {
  const trimmed = String(phoneOrChatId || '').trim();
  if (!trimmed) return '';
  if (trimmed.includes('@')) return trimmed;
  const normalized = normalizePhoneForGateway(trimmed, countryCode);
  return normalized ? `${normalized}@c.us` : '';
}

export function fromOpenWaChatId(chatIdOrPhone: string, countryCode = '62'): string {
  const trimmed = String(chatIdOrPhone || '').trim();
  if (!trimmed) return '';
  const beforeAt = trimmed.includes('@') ? trimmed.split('@')[0] : trimmed;
  const beforeColon = beforeAt.includes(':') ? beforeAt.split(':')[0] : beforeAt;
  return normalizePhoneForGateway(beforeColon, countryCode);
}

export function mapOpenWaAckToStatus(rawAck: unknown): {
  status: RealtimeMessageAckStatus;
  ackCode?: number;
} {
  if (typeof rawAck === 'number') {
    if (rawAck < 0) return { status: 'FAILED', ackCode: rawAck };
    if (rawAck === 0) return { status: 'QUEUED', ackCode: 0 };
    if (rawAck === 1) return { status: 'SENT', ackCode: 1 };
    if (rawAck === 2) return { status: 'DELIVERED', ackCode: 2 };
    if (rawAck === 3) return { status: 'READ', ackCode: 3 };
    if (rawAck >= 4) return { status: 'PLAYED', ackCode: rawAck };
  }

  const normalized = String(rawAck ?? '')
    .trim()
    .toUpperCase();
  if (!normalized) return { status: 'SENT', ackCode: 1 };

  if (['-1', 'ERROR', 'FAILED', 'ACK_ERROR'].includes(normalized)) {
    return { status: 'FAILED', ackCode: -1 };
  }
  if (['0', 'PENDING', 'QUEUED', 'ACK_PENDING'].includes(normalized)) {
    return { status: 'QUEUED', ackCode: 0 };
  }
  if (['1', 'SERVER', 'SENT', 'ACK_SERVER'].includes(normalized)) {
    return { status: 'SENT', ackCode: 1 };
  }
  if (['2', 'DEVICE', 'DELIVERED', 'ACK_DEVICE'].includes(normalized)) {
    return { status: 'DELIVERED', ackCode: 2 };
  }
  if (['3', 'READ', 'SEEN', 'ACK_READ'].includes(normalized)) {
    return { status: 'READ', ackCode: 3 };
  }
  if (['4', 'PLAYED', 'ACK_PLAYED'].includes(normalized)) {
    return { status: 'PLAYED', ackCode: 4 };
  }

  const numeric = Number(normalized);
  if (!Number.isNaN(numeric)) {
    return mapOpenWaAckToStatus(numeric);
  }
  return { status: 'SENT', ackCode: 1 };
}

export function mapOpenWaPresence(rawState: unknown): RealtimePresenceState {
  const s = String(rawState ?? '')
    .trim()
    .toLowerCase();
  if (s === 'composing' || s === 'typing') return 'TYPING';
  if (s === 'recording' || s === 'audio') return 'RECORDING';
  if (s === 'available' || s === 'online' || s === 'paused' || s === 'active') return 'ONLINE';
  return 'OFFLINE';
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function extractString(obj: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === 'string' && val.trim()) return val.trim();
    if (typeof val === 'number') return String(val);
    if (val && typeof val === 'object' && '_serialized' in (val as Record<string, unknown>)) {
      const ser = (val as Record<string, unknown>)._serialized;
      if (typeof ser === 'string' && ser.trim()) return ser.trim();
    }
  }
  return '';
}

function normalizeIsoTimestamp(raw: unknown): string {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const ms = raw < 1e12 ? raw * 1000 : raw;
    const d = new Date(ms);
    if (!Number.isNaN(d.getTime())) return d.toISOString();
  }
  if (typeof raw === 'string' && raw.trim()) {
    const numeric = Number(raw);
    if (!Number.isNaN(numeric) && numeric > 1e8) {
      const ms = numeric < 1e12 ? numeric * 1000 : numeric;
      const d = new Date(ms);
      if (!Number.isNaN(d.getTime())) return d.toISOString();
    }
    const parsed = new Date(raw);
    if (!Number.isNaN(parsed.getTime())) return parsed.toISOString();
  }
  return new Date().toISOString();
}

export class OpenWaGatewayAdapter implements ChannelProviderAdapter {
  readonly channelId = 'whatsapp' as const;
  readonly providerId = 'openwa' as const;
  readonly displayName = 'OpenWA Gateway (Self-Hosted)';
  readonly description =
    'Gateway WhatsApp self-hosted open-source (rmyndharis/OpenWA) dengan dukungan real-time Socket.IO & webhook HMAC-SHA256 untuk status baca (read receipt), edit pesan, hapus pesan, reaksi emoji, dan indikator mengetik.';
  readonly readiness = 'ACTIVE_PRIMARY' as const;

  private socket: Socket | null = null;
  private socketConnected = false;
  private latestSessionStatus = 'sandbox';
  private latestQrDataUrl: string | undefined;

  private getValidatedBaseUrl(): string | null {
    const raw = (process.env.OPENWA_BASE_URL || '').trim();
    if (!raw) return null;
    try {
      const parsed = new URL(raw);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        return null;
      }
      return parsed.origin + parsed.pathname.replace(/\/+$/, '');
    } catch {
      return null;
    }
  }

  private getApiKey(): string {
    return (process.env.OPENWA_API_KEY || '').trim();
  }

  getSessionId(): string {
    const raw = (process.env.OPENWA_SESSION_ID || 'default').trim();
    return raw.replace(/[^a-zA-Z0-9._-]/g, '') || 'default';
  }

  private getWebhookSecret(): string {
    return (process.env.OPENWA_WEBHOOK_SECRET || '').trim();
  }

  isConfigured(): boolean {
    return Boolean(this.getValidatedBaseUrl() && this.getApiKey());
  }

  isRealtimeBridgeConnected(): boolean {
    return this.socketConnected;
  }

  getCachedSessionStatus(): { status: string; qrDataUrl?: string } {
    return {
      status: this.latestSessionStatus,
      qrDataUrl: this.latestQrDataUrl,
    };
  }

  private async requestOpenWa(
    endpointPath: string,
    options: { method?: 'GET' | 'POST' | 'DELETE' | 'PATCH'; body?: Record<string, unknown> } = {}
  ): Promise<{ ok: boolean; status: number; json: Record<string, unknown>; text: string }> {
    const baseUrl = this.getValidatedBaseUrl();
    const apiKey = this.getApiKey();
    if (!baseUrl || !apiKey) {
      throw new Error('OPENWA_UNCONFIGURED');
    }

    const cleanPath = endpointPath.startsWith('/') ? endpointPath : `/${endpointPath}`;
    const url = `${baseUrl}${cleanPath}`;
    const resp = await fetch(url, {
      method: options.method || 'GET',
      headers: {
        'X-API-Key': apiKey,
        Accept: 'application/json',
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: options.body ? JSON.stringify(options.body) : undefined,
      signal: AbortSignal.timeout(15000),
    });

    const text = await resp.text();
    let json: Record<string, unknown> = {};
    try {
      json = asRecord(JSON.parse(text));
    } catch {
      json = { raw: text };
    }
    return { ok: resp.ok, status: resp.status, json, text };
  }

  async sendMessage(input: SendChannelMessageInput): Promise<SendChannelMessageResult> {
    const normalized = normalizePhoneForGateway(input.recipientPhone, input.countryCode || '62');
    const chatId = toOpenWaChatId(normalized || input.recipientPhone, input.countryCode || '62');
    if (!normalized || !chatId) {
      return {
        ok: false,
        channel: 'whatsapp',
        provider: 'openwa',
        mode: this.isConfigured() ? 'LIVE' : 'SANDBOX',
        gatewayMessageId: `OWA-ERR-${Date.now()}`,
        deliveryStatus: 'FAILED',
        detail: 'Nomor WhatsApp penerima tidak valid atau kosong.',
        normalizedRecipient: '',
      };
    }

    const sessionId = this.getSessionId();
    if (!this.isConfigured()) {
      return {
        ok: true,
        channel: 'whatsapp',
        provider: 'openwa',
        mode: 'SANDBOX',
        gatewayMessageId: `OWA-SBX-${Date.now().toString(36).toUpperCase()}`,
        deliveryStatus: 'SENT',
        detail: `Terkirim dalam mode Sandbox OpenWA ke ${chatId} (sesi "${sessionId}"). Set OPENWA_BASE_URL & OPENWA_API_KEY di server untuk pengiriman live.`,
        normalizedRecipient: normalized,
        rawPreview: {
          endpoint: `/api/sessions/${sessionId}/messages/send-text`,
          chatId,
          text: input.message,
          intent: input.intent,
          relatedOrderNumber: input.relatedOrderNumber,
        },
      };
    }

    try {
      const payload: Record<string, unknown> = {
        chatId,
        text: input.message,
      };
      const quotedId = input.templatePayload?.quotedMessageId;
      if (typeof quotedId === 'string' && quotedId.trim()) {
        payload.quotedMessageId = quotedId.trim();
      }

      const res = await this.requestOpenWa(
        `/api/sessions/${encodeURIComponent(sessionId)}/messages/send-text`,
        { method: 'POST', body: payload }
      );

      const dataObj = asRecord(res.json.data || res.json);
      const messageId =
        extractString(dataObj, ['messageId', 'id', 'keyId']) ||
        extractString(res.json, ['messageId', 'id']) ||
        `OWA-${Date.now()}`;

      const ok = res.ok && res.json.success !== false;
      return {
        ok,
        channel: 'whatsapp',
        provider: 'openwa',
        mode: 'LIVE',
        gatewayMessageId: messageId,
        deliveryStatus: ok ? 'SENT' : 'FAILED',
        detail: ok
          ? `Pesan terkirim live via OpenWA (sesi ${sessionId}) ke ${chatId}.`
          : extractString(res.json, ['message', 'error']) ||
            `OpenWA menolak pengiriman (HTTP ${res.status}).`,
        normalizedRecipient: normalized,
        rawPreview: res.json,
      };
    } catch (err) {
      return {
        ok: false,
        channel: 'whatsapp',
        provider: 'openwa',
        mode: 'LIVE',
        gatewayMessageId: `OWA-ERR-${Date.now()}`,
        deliveryStatus: 'FAILED',
        detail:
          err instanceof Error
            ? `Gagal menghubungi server OpenWA: ${err.message}`
            : 'Gagal menghubungi server OpenWA.',
        normalizedRecipient: normalized,
      };
    }
  }

  async markChatRead(params: {
    phone?: string;
    chatId?: string;
    messageIds?: string[];
  }): Promise<OpenWaActionResult> {
    const chatId = params.chatId || toOpenWaChatId(params.phone || '');
    if (!chatId) {
      return { ok: false, mode: this.isConfigured() ? 'LIVE' : 'SANDBOX', detail: 'chatId/nomor tujuan wajib diisi.' };
    }
    const sessionId = this.getSessionId();
    if (!this.isConfigured()) {
      return {
        ok: true,
        mode: 'SANDBOX',
        detail: `Read receipt ditandai terbaca (Sandbox OpenWA) untuk ${chatId}.`,
        data: { chatId, messageIds: params.messageIds || [] },
      };
    }
    try {
      const body: Record<string, unknown> = { chatId };
      if (params.messageIds && params.messageIds.length > 0) {
        body.messageIds = params.messageIds;
      }
      const res = await this.requestOpenWa(
        `/api/sessions/${encodeURIComponent(sessionId)}/chats/read`,
        { method: 'POST', body }
      );
      return {
        ok: res.ok && res.json.success !== false,
        mode: 'LIVE',
        detail: res.ok
          ? `Status dibaca (read receipt) terkirim ke ${chatId}.`
          : extractString(res.json, ['message', 'error']) || `Gagal mengirim read receipt (HTTP ${res.status}).`,
        data: res.json,
      };
    } catch (err) {
      return {
        ok: false,
        mode: 'LIVE',
        detail: err instanceof Error ? err.message : 'Gagal menghubungi endpoint read receipt OpenWA.',
      };
    }
  }

  async editMessage(params: {
    phone?: string;
    chatId?: string;
    messageId: string;
    text: string;
  }): Promise<OpenWaActionResult> {
    const chatId = params.chatId || toOpenWaChatId(params.phone || '');
    if (!chatId || !params.messageId || !params.text.trim()) {
      return {
        ok: false,
        mode: this.isConfigured() ? 'LIVE' : 'SANDBOX',
        detail: 'chatId, messageId, dan teks baru wajib diisi.',
      };
    }
    const sessionId = this.getSessionId();
    if (!this.isConfigured()) {
      return {
        ok: true,
        mode: 'SANDBOX',
        detail: `Pesan ${params.messageId} berhasil diedit (Sandbox OpenWA).`,
        data: { chatId, messageId: params.messageId, text: params.text.trim() },
      };
    }
    try {
      const res = await this.requestOpenWa(
        `/api/sessions/${encodeURIComponent(sessionId)}/messages/edit`,
        {
          method: 'POST',
          body: {
            chatId,
            messageId: params.messageId,
            text: params.text.trim(),
          },
        }
      );
      return {
        ok: res.ok && res.json.success !== false,
        mode: 'LIVE',
        detail: res.ok
          ? `Pesan berhasil diedit di WhatsApp (${chatId}).`
          : extractString(res.json, ['message', 'error']) || `Gagal mengedit pesan (HTTP ${res.status}).`,
        data: res.json,
      };
    } catch (err) {
      return {
        ok: false,
        mode: 'LIVE',
        detail: err instanceof Error ? err.message : 'Gagal mengedit pesan via OpenWA.',
      };
    }
  }

  async deleteMessage(params: {
    phone?: string;
    chatId?: string;
    messageId: string;
    forEveryone?: boolean;
  }): Promise<OpenWaActionResult> {
    const chatId = params.chatId || toOpenWaChatId(params.phone || '');
    const forEveryone = params.forEveryone !== false;
    if (!chatId || !params.messageId) {
      return {
        ok: false,
        mode: this.isConfigured() ? 'LIVE' : 'SANDBOX',
        detail: 'chatId dan messageId wajib diisi.',
      };
    }
    const sessionId = this.getSessionId();
    if (!this.isConfigured()) {
      return {
        ok: true,
        mode: 'SANDBOX',
        detail: `Pesan ${params.messageId} dihapus ${forEveryone ? 'untuk semua orang' : 'di sisi agen'} (Sandbox OpenWA).`,
        data: { chatId, messageId: params.messageId, forEveryone },
      };
    }
    try {
      const res = await this.requestOpenWa(
        `/api/sessions/${encodeURIComponent(sessionId)}/messages/delete`,
        {
          method: 'POST',
          body: {
            chatId,
            messageId: params.messageId,
            forEveryone,
          },
        }
      );
      return {
        ok: res.ok && res.json.success !== false,
        mode: 'LIVE',
        detail: res.ok
          ? `Pesan berhasil dihapus (${forEveryone ? 'untuk semua' : 'lokal'}) via OpenWA.`
          : extractString(res.json, ['message', 'error']) || `Gagal menghapus pesan (HTTP ${res.status}).`,
        data: res.json,
      };
    } catch (err) {
      return {
        ok: false,
        mode: 'LIVE',
        detail: err instanceof Error ? err.message : 'Gagal menghapus pesan via OpenWA.',
      };
    }
  }

  async reactMessage(params: {
    phone?: string;
    chatId?: string;
    messageId: string;
    reaction: string;
  }): Promise<OpenWaActionResult> {
    const chatId = params.chatId || toOpenWaChatId(params.phone || '');
    if (!chatId || !params.messageId) {
      return {
        ok: false,
        mode: this.isConfigured() ? 'LIVE' : 'SANDBOX',
        detail: 'chatId dan messageId wajib diisi.',
      };
    }
    const sessionId = this.getSessionId();
    if (!this.isConfigured()) {
      return {
        ok: true,
        mode: 'SANDBOX',
        detail: params.reaction
          ? `Reaksi ${params.reaction} dikirim (Sandbox OpenWA).`
          : 'Reaksi dihapus (Sandbox OpenWA).',
        data: { chatId, messageId: params.messageId, reaction: params.reaction },
      };
    }
    try {
      const res = await this.requestOpenWa(
        `/api/sessions/${encodeURIComponent(sessionId)}/messages/react`,
        {
          method: 'POST',
          body: {
            chatId,
            messageId: params.messageId,
            reaction: params.reaction,
          },
        }
      );
      return {
        ok: res.ok && res.json.success !== false,
        mode: 'LIVE',
        detail: res.ok
          ? 'Reaksi emoji tersinkronisasi ke WhatsApp via OpenWA.'
          : extractString(res.json, ['message', 'error']) || `Gagal mengirim reaksi (HTTP ${res.status}).`,
        data: res.json,
      };
    } catch (err) {
      return {
        ok: false,
        mode: 'LIVE',
        detail: err instanceof Error ? err.message : 'Gagal mengirim reaksi via OpenWA.',
      };
    }
  }

  async sendTyping(params: {
    phone?: string;
    chatId?: string;
    state: 'composing' | 'paused' | 'recording';
  }): Promise<OpenWaActionResult> {
    const chatId = params.chatId || toOpenWaChatId(params.phone || '');
    if (!chatId) {
      return { ok: false, mode: this.isConfigured() ? 'LIVE' : 'SANDBOX', detail: 'chatId wajib diisi.' };
    }
    const sessionId = this.getSessionId();
    if (!this.isConfigured()) {
      return {
        ok: true,
        mode: 'SANDBOX',
        detail: `Status presence "${params.state}" dikirim (Sandbox OpenWA).`,
        data: { chatId, state: params.state },
      };
    }
    try {
      const res = await this.requestOpenWa(
        `/api/sessions/${encodeURIComponent(sessionId)}/chats/typing`,
        {
          method: 'POST',
          body: { chatId, state: params.state },
        }
      );
      return {
        ok: res.ok && res.json.success !== false,
        mode: 'LIVE',
        detail: res.ok
          ? `Indikator mengetik (${params.state}) terkirim.`
          : extractString(res.json, ['message', 'error']) || `Gagal mengirim status mengetik (HTTP ${res.status}).`,
        data: res.json,
      };
    } catch (err) {
      return {
        ok: false,
        mode: 'LIVE',
        detail: err instanceof Error ? err.message : 'Gagal mengirim status mengetik via OpenWA.',
      };
    }
  }

  async getSessionStatus(): Promise<OpenWaSessionInfo> {
    const sessionId = this.getSessionId();
    if (!this.isConfigured()) {
      return {
        ok: true,
        mode: 'SANDBOX',
        sessionId,
        status: 'sandbox_ready',
        connected: true,
        realtimeConnected: false,
        detail:
          'Mode Sandbox OpenWA aktif. Tambahkan OPENWA_BASE_URL & OPENWA_API_KEY di environment server untuk menghubungkan instance OpenWA self-hosted.',
      };
    }
    try {
      const res = await this.requestOpenWa(`/api/sessions/${encodeURIComponent(sessionId)}`, {
        method: 'GET',
      });
      const data = asRecord(res.json.data || res.json);
      const status =
        extractString(data, ['status', 'state', 'connectionState']) ||
        (res.ok ? 'ready' : 'disconnected');
      this.latestSessionStatus = status;
      const connected = res.ok && ['ready', 'connected', 'authenticated', 'open'].includes(status.toLowerCase());
      return {
        ok: res.ok,
        mode: 'LIVE',
        sessionId,
        status,
        connected,
        realtimeConnected: this.socketConnected,
        phoneNumber: extractString(data, ['phoneNumber', 'phone', 'me', 'wid']) || undefined,
        pushName: extractString(data, ['pushName', 'name']) || undefined,
        engine: extractString(data, ['engine', 'backend']) || undefined,
        detail: res.ok
          ? `Sesi OpenWA "${sessionId}" berstatus "${status}"${this.socketConnected ? ' · Socket.IO /events realtime aktif.' : '.'}`
          : extractString(res.json, ['message', 'error']) ||
            `Sesi "${sessionId}" belum aktif (HTTP ${res.status}).`,
      };
    } catch (err) {
      return {
        ok: false,
        mode: 'LIVE',
        sessionId,
        status: 'unreachable',
        connected: false,
        realtimeConnected: this.socketConnected,
        detail:
          err instanceof Error
            ? `Gagal terhubung ke server OpenWA: ${err.message}`
            : 'Gagal terhubung ke server OpenWA.',
      };
    }
  }

  async getSessionQr(): Promise<OpenWaQrResult> {
    const sessionId = this.getSessionId();
    if (!this.isConfigured()) {
      return {
        ok: false,
        mode: 'SANDBOX',
        sessionId,
        status: 'sandbox',
        detail:
          'QR Code pairing hanya tersedia saat OPENWA_BASE_URL & OPENWA_API_KEY sudah dikonfigurasi di server.',
      };
    }
    try {
      const res = await this.requestOpenWa(`/api/sessions/${encodeURIComponent(sessionId)}/qr`, {
        method: 'GET',
      });
      const data = asRecord(res.json.data || res.json);
      const qrDataUrl =
        extractString(data, ['qrDataUrl', 'qrImage', 'dataUrl', 'image', 'base64']) ||
        (extractString(data, ['qr']).startsWith('data:image/') ? extractString(data, ['qr']) : '');
      const qrRaw = extractString(data, ['qr', 'qrCode', 'code']);
      if (qrDataUrl) {
        this.latestQrDataUrl = qrDataUrl;
      }
      return {
        ok: res.ok,
        mode: 'LIVE',
        sessionId,
        status: extractString(data, ['status']) || (qrDataUrl || qrRaw ? 'qr_ready' : this.latestSessionStatus),
        qrDataUrl: qrDataUrl || this.latestQrDataUrl,
        qrRaw: qrRaw || undefined,
        detail: res.ok
          ? qrDataUrl || qrRaw
            ? 'Scan QR Code ini menggunakan WhatsApp → Perangkat Tertaut.'
            : 'Sesi sudah terhubung atau QR belum tersedia.'
          : extractString(res.json, ['message', 'error']) || `Gagal mengambil QR OpenWA (HTTP ${res.status}).`,
      };
    } catch (err) {
      return {
        ok: false,
        mode: 'LIVE',
        sessionId,
        status: 'error',
        detail: err instanceof Error ? err.message : 'Gagal mengambil QR OpenWA.',
      };
    }
  }

  async registerWebhook(webhookUrl: string, events?: string[]): Promise<OpenWaActionResult> {
    const sessionId = this.getSessionId();
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(webhookUrl);
      if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
        throw new Error('INVALID_PROTOCOL');
      }
    } catch {
      return {
        ok: false,
        mode: this.isConfigured() ? 'LIVE' : 'SANDBOX',
        detail: 'URL webhook harus diawali http:// atau https://.',
      };
    }

    const eventList = events && events.length > 0 ? events : [...OPENWA_DEFAULT_WEBHOOK_EVENTS];
    if (!this.isConfigured()) {
      return {
        ok: true,
        mode: 'SANDBOX',
        detail: `Registrasi webhook Sandbox siap untuk ${parsedUrl.toString()} (${eventList.length} event).`,
        data: { url: parsedUrl.toString(), events: eventList },
      };
    }

    try {
      const secret = this.getWebhookSecret();
      const body: Record<string, unknown> = {
        url: parsedUrl.toString(),
        events: eventList,
        ...(secret ? { secret } : {}),
      };
      const res = await this.requestOpenWa(
        `/api/sessions/${encodeURIComponent(sessionId)}/webhooks`,
        { method: 'POST', body }
      );
      return {
        ok: res.ok && res.json.success !== false,
        mode: 'LIVE',
        detail: res.ok
          ? `Webhook OpenWA terdaftar untuk sesi "${sessionId}" (${eventList.length} event real-time).`
          : extractString(res.json, ['message', 'error']) || `Gagal mendaftarkan webhook (HTTP ${res.status}).`,
        data: res.json,
      };
    } catch (err) {
      return {
        ok: false,
        mode: 'LIVE',
        detail: err instanceof Error ? err.message : 'Gagal mendaftarkan webhook OpenWA.',
      };
    }
  }

  async checkHealth(): Promise<HealthCheckResult> {
    const session = await this.getSessionStatus();
    return {
      provider: 'openwa',
      configured: this.isConfigured(),
      connected: session.connected,
      mode: session.mode,
      detail: session.detail,
      deviceLabel: session.phoneNumber
        ? `${session.sessionId} (${session.phoneNumber})`
        : `OpenWA Session: ${session.sessionId}`,
      sessionStatus: session.status,
      realtimeConnected: session.realtimeConnected,
    };
  }

  verifyWebhookSignature(rawBody: Buffer | string, signatureHeader?: string): boolean {
    const secret = this.getWebhookSecret();
    if (!secret) {
      // No webhook secret configured on server -> allow local/sandbox or unsigned dev testing
      return true;
    }
    if (!signatureHeader || typeof signatureHeader !== 'string') {
      return false;
    }
    const provided = signatureHeader.trim().replace(/^sha256=/i, '').toLowerCase();
    if (!/^[a-f0-9]{64}$/.test(provided)) {
      return false;
    }
    const expected = crypto
      .createHmac('sha256', secret)
      .update(typeof rawBody === 'string' ? Buffer.from(rawBody, 'utf8') : rawBody)
      .digest('hex');

    const providedBuf = Buffer.from(provided, 'hex');
    const expectedBuf = Buffer.from(expected, 'hex');
    if (providedBuf.length !== expectedBuf.length) return false;
    return crypto.timingSafeEqual(providedBuf, expectedBuf);
  }

  parseWebhookEvent(payload: unknown): RealtimeChatEvent | null {
    const root = asRecord(payload);
    // Support OpenWA Socket.IO envelope: { type: 'event', payload: { event, sessionId, data, timestamp } }
    const unwrapped =
      root.type === 'event' && root.payload && typeof root.payload === 'object'
        ? asRecord(root.payload)
        : root;

    const eventName = extractString(unwrapped, ['event', 'type', 'eventType']).toLowerCase();
    const sessionId =
      extractString(unwrapped, ['sessionId', 'session']) || this.getSessionId();
    const data = asRecord(unwrapped.data || unwrapped.payload || unwrapped);
    const timestamp = normalizeIsoTimestamp(
      unwrapped.timestamp || data.timestamp || data.t || data.updatedAt
    );
    const eventId =
      extractString(unwrapped, ['eventId', 'id']) ||
      `owa-ev-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

    // 1. Session status & QR events
    if (
      eventName === 'session.status' ||
      eventName === 'session.qr' ||
      eventName === 'session.ready' ||
      eventName === 'session.disconnected' ||
      eventName === 'qr'
    ) {
      const status =
        extractString(data, ['status', 'state']) ||
        (eventName === 'session.qr' || eventName === 'qr'
          ? 'qr_ready'
          : eventName === 'session.ready'
            ? 'ready'
            : eventName === 'session.disconnected'
              ? 'disconnected'
              : 'updated');
      const qrDataUrl = extractString(data, ['qrDataUrl', 'qrImage', 'dataUrl', 'qr']) || undefined;
      this.latestSessionStatus = status;
      if (qrDataUrl && qrDataUrl.startsWith('data:image/')) {
        this.latestQrDataUrl = qrDataUrl;
      }
      return {
        type: 'session_status',
        eventId,
        provider: 'openwa',
        sessionId,
        status,
        qrDataUrl,
        detail: extractString(data, ['reason', 'detail', 'message']) || undefined,
        timestamp,
      };
    }

    // 2. Message ACK (sent / delivered / read / played / failed)
    if (
      eventName === 'message.ack' ||
      eventName === 'message_ack' ||
      eventName === 'message.status' ||
      eventName === 'message.read'
    ) {
      const msgObj = asRecord(data.message || data);
      const gatewayMessageId =
        extractString(data, ['messageId', 'id', 'keyId']) ||
        extractString(msgObj, ['id', 'messageId']);
      if (!gatewayMessageId) return null;
      const chatId =
        extractString(data, ['chatId', 'to', 'from', 'remoteJid']) ||
        extractString(msgObj, ['chatId', 'to', 'from']);
      const phone = fromOpenWaChatId(chatId);
      const rawAck =
        eventName === 'message.read'
          ? 'READ'
          : data.ack ?? data.status ?? msgObj.ack ?? msgObj.status ?? 1;
      const mapped = mapOpenWaAckToStatus(rawAck);
      return {
        type: 'message_ack',
        eventId,
        provider: 'openwa',
        sessionId,
        gatewayMessageId,
        chatId: chatId || undefined,
        phone,
        status: mapped.status,
        ackCode: mapped.ackCode,
        timestamp,
      };
    }

    // 3. Message deleted / revoked
    if (
      eventName === 'message.revoked' ||
      eventName === 'message.deleted' ||
      eventName === 'message.revoke' ||
      eventName === 'message_revoke_everyone' ||
      eventName === 'message_revoke_me'
    ) {
      const msgObj = asRecord(data.message || data.revokedMessage || data);
      const gatewayMessageId =
        extractString(data, ['messageId', 'revokedMessageId', 'id', 'keyId']) ||
        extractString(msgObj, ['id', 'messageId']);
      if (!gatewayMessageId) return null;
      const chatId =
        extractString(data, ['chatId', 'from', 'to', 'remoteJid']) ||
        extractString(msgObj, ['chatId', 'from', 'to']);
      const phone = fromOpenWaChatId(chatId);
      const fromMe = Boolean(data.fromMe ?? msgObj.fromMe ?? data.deletedBy === 'AGENT');
      return {
        type: 'message_deleted',
        eventId,
        provider: 'openwa',
        sessionId,
        gatewayMessageId,
        chatId: chatId || undefined,
        phone,
        deletedBy: fromMe ? 'AGENT' : 'CUSTOMER',
        forEveryone: data.forEveryone !== false && eventName !== 'message_revoke_me',
        timestamp,
      };
    }

    // 4. Message edited
    if (eventName === 'message.edited' || eventName === 'message.edit' || eventName === 'message_edit') {
      const msgObj = asRecord(data.message || data);
      const gatewayMessageId =
        extractString(data, ['messageId', 'id', 'keyId']) ||
        extractString(msgObj, ['id', 'messageId']);
      const newText =
        extractString(data, ['newBody', 'newText', 'text', 'body']) ||
        extractString(msgObj, ['body', 'text']);
      if (!gatewayMessageId || !newText) return null;
      const chatId =
        extractString(data, ['chatId', 'from', 'to', 'remoteJid']) ||
        extractString(msgObj, ['chatId', 'from', 'to']);
      return {
        type: 'message_edited',
        eventId,
        provider: 'openwa',
        sessionId,
        gatewayMessageId,
        chatId: chatId || undefined,
        phone: fromOpenWaChatId(chatId),
        newText,
        timestamp,
      };
    }

    // 5. Message reaction
    if (eventName === 'message.reaction' || eventName === 'message_reaction') {
      const gatewayMessageId = extractString(data, [
        'messageId',
        'targetMessageId',
        'msgId',
        'id',
      ]);
      if (!gatewayMessageId) return null;
      const chatId = extractString(data, ['chatId', 'from', 'to', 'remoteJid', 'senderId']);
      const emoji =
        typeof data.reaction === 'string'
          ? data.reaction
          : typeof data.emoji === 'string'
            ? data.emoji
            : '';
      const fromMe = Boolean(data.fromMe ?? data.sender === 'AGENT');
      return {
        type: 'message_reaction',
        eventId,
        provider: 'openwa',
        sessionId,
        gatewayMessageId,
        chatId: chatId || undefined,
        phone: fromOpenWaChatId(chatId),
        emoji,
        sender: fromMe ? 'AGENT' : 'CUSTOMER',
        senderName: extractString(data, ['senderName', 'pushName']) || undefined,
        timestamp,
      };
    }

    // 6. Presence / typing update
    if (
      eventName === 'presence.update' ||
      eventName === 'chat.typing' ||
      eventName === 'typing' ||
      eventName === 'presence'
    ) {
      const chatId = extractString(data, ['chatId', 'from', 'id', 'remoteJid', 'phone']);
      const phone = fromOpenWaChatId(chatId);
      if (!phone && !chatId) return null;
      const rawState = data.state ?? data.presence ?? data.status ?? 'online';
      return {
        type: 'presence',
        eventId,
        provider: 'openwa',
        sessionId,
        chatId: chatId || undefined,
        phone,
        status: mapOpenWaPresence(rawState),
        timestamp,
      };
    }

    // 7. Outbound message.sent confirmation (maps cleanly to message_ack SENT)
    if (eventName === 'message.sent') {
      const msgObj = asRecord(data.message || data);
      const gatewayMessageId =
        extractString(data, ['messageId', 'id']) || extractString(msgObj, ['id', 'messageId']);
      if (!gatewayMessageId) return null;
      const chatId =
        extractString(data, ['chatId', 'to', 'remoteJid']) ||
        extractString(msgObj, ['chatId', 'to']);
      return {
        type: 'message_ack',
        eventId,
        provider: 'openwa',
        sessionId,
        gatewayMessageId,
        chatId: chatId || undefined,
        phone: fromOpenWaChatId(chatId),
        status: 'SENT',
        ackCode: 1,
        timestamp,
      };
    }

    // 8. Inbound message (message.received / message.create / generic OpenWA message payload)
    if (
      eventName === 'message.received' ||
      eventName === 'message.create' ||
      eventName === 'message' ||
      (!eventName && (data.body || data.text || data.message))
    ) {
      const msgObj = asRecord(data.message && typeof data.message === 'object' ? data.message : data);
      if (Boolean(data.fromMe ?? msgObj.fromMe)) {
        const outId =
          extractString(data, ['messageId', 'id']) || extractString(msgObj, ['id', 'messageId']);
        if (!outId) return null;
        const outChat = extractString(data, ['chatId', 'to']) || extractString(msgObj, ['to', 'chatId']);
        return {
          type: 'message_ack',
          eventId,
          provider: 'openwa',
          sessionId,
          gatewayMessageId: outId,
          chatId: outChat || undefined,
          phone: fromOpenWaChatId(outChat),
          status: 'SENT',
          ackCode: 1,
          timestamp,
        };
      }

      const rawFrom =
        extractString(data, ['from', 'chatId', 'sender', 'author', 'phone']) ||
        extractString(msgObj, ['from', 'chatId', 'sender', 'author']);
      const text =
        extractString(data, ['body', 'text', 'caption']) ||
        (typeof data.message === 'string' ? data.message.trim() : '') ||
        extractString(msgObj, ['body', 'text', 'caption']);
      const phone = fromOpenWaChatId(rawFrom);
      if (!phone || !text) return null;

      const msgId =
        extractString(data, ['messageId', 'id']) ||
        extractString(msgObj, ['id', 'messageId']) ||
        `OWA-IN-${Date.now()}`;
      const senderName =
        extractString(data, ['senderName', 'pushName', 'notifyName', 'name']) ||
        extractString(msgObj, ['senderName', 'pushName', 'notifyName', 'name']) ||
        phone;

      return {
        type: 'inbound',
        eventId,
        message: {
          id: msgId,
          channel: 'whatsapp',
          provider: 'openwa',
          senderPhone: phone,
          senderName,
          text,
          timestamp,
          rawDevice: sessionId,
          chatId: rawFrom || toOpenWaChatId(phone),
        },
      };
    }

    return null;
  }

  parseInboundWebhook(payload: unknown): InboundWebhookMessage | null {
    const ev = this.parseWebhookEvent(payload);
    if (ev && ev.type === 'inbound') {
      return ev.message;
    }
    return null;
  }

  startRealtimeSocketBridge(onEvent: (event: RealtimeChatEvent) => void): void {
    const baseUrl = this.getValidatedBaseUrl();
    const apiKey = this.getApiKey();
    if (!baseUrl || !apiKey) {
      return;
    }
    if (this.socket) {
      return;
    }

    const eventsUrl = `${baseUrl}/events`;
    const socket = io(eventsUrl, {
      auth: { apiKey },
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionDelay: 2000,
      reconnectionDelayMax: 15000,
    });

    socket.on('connect', () => {
      this.socketConnected = true;
      onEvent({
        type: 'session_status',
        eventId: `owa-sock-conn-${Date.now()}`,
        provider: 'openwa',
        sessionId: this.getSessionId(),
        status: this.latestSessionStatus === 'sandbox' ? 'connected' : this.latestSessionStatus,
        detail: 'Jembatan real-time OpenWA Socket.IO (/events) terhubung.',
        timestamp: new Date().toISOString(),
      });
    });

    socket.on('disconnect', () => {
      this.socketConnected = false;
    });

    socket.on('connect_error', (err) => {
      this.socketConnected = false;
      console.warn('OpenWA Socket.IO bridge warning:', err.message);
    });

    const handlePayload = (payload: unknown) => {
      const parsed = this.parseWebhookEvent(payload);
      if (parsed) {
        onEvent(parsed);
      }
    };

    // Official OpenWA Socket.IO /events channel emits 'message' envelopes
    socket.on('message', handlePayload);

    // Also bind direct event names in case an OpenWA version emits named events
    for (const evName of OPENWA_DEFAULT_WEBHOOK_EVENTS) {
      socket.on(evName, (data: unknown) => {
        handlePayload({ event: evName, sessionId: this.getSessionId(), data });
      });
    }

    this.socket = socket;
  }

  stopRealtimeSocketBridge(): void {
    if (this.socket) {
      this.socket.disconnect();
      this.socket = null;
    }
    this.socketConnected = false;
  }
}
