import {
  ChannelProviderAdapter,
  HealthCheckResult,
  InboundWebhookMessage,
  normalizePhoneForGateway,
  SendChannelMessageInput,
  SendChannelMessageResult,
} from './types';
import { verifySharedSecretHeader } from '../security/authMiddleware';

export class FonnteGatewayAdapter implements ChannelProviderAdapter {
  readonly channelId = 'whatsapp' as const;
  readonly providerId = 'fonnte' as const;
  readonly displayName = 'Fonnte WA Gateway';
  readonly description =
    'Gateway WhatsApp utama untuk kirim pesan otomatis ke pembeli & supplier, status order, invoice, dan tanya stok.';
  readonly readiness = 'ACTIVE_PRIMARY' as const;

  private getToken(): string | null {
    const token = process.env.FONNTE_TOKEN;
    if (!token || token.trim() === '' || token === 'MY_FONNTE_TOKEN') {
      return null;
    }
    return token.trim();
  }

  isConfigured(): boolean {
    return Boolean(this.getToken());
  }

  async sendMessage(input: SendChannelMessageInput): Promise<SendChannelMessageResult> {
    const target = normalizePhoneForGateway(input.recipientPhone, input.countryCode || '62');
    if (!target) {
      return {
        ok: false,
        channel: 'whatsapp',
        provider: 'fonnte',
        mode: this.isConfigured() ? 'LIVE' : 'SANDBOX',
        gatewayMessageId: `FNT-ERR-${Date.now()}`,
        deliveryStatus: 'FAILED',
        detail: 'Nomor WhatsApp penerima tidak valid atau kosong.',
        normalizedRecipient: '',
      };
    }

    const token = this.getToken();
    if (!token) {
      const sandboxId = `FNT-SBX-${Date.now().toString(36).toUpperCase()}`;
      return {
        ok: true,
        channel: 'whatsapp',
        provider: 'fonnte',
        mode: 'SANDBOX',
        gatewayMessageId: sandboxId,
        deliveryStatus: 'SENT',
        detail:
          'Terkirim melalui Fonnte Sandbox (set FONNTE_TOKEN di server environment untuk pengiriman WhatsApp live).',
        normalizedRecipient: target,
        rawPreview: {
          endpoint: 'https://api.fonnte.com/send',
          target,
          countryCode: input.countryCode || '62',
          messageLength: input.message.length,
        },
      };
    }

    try {
      const formBody = new URLSearchParams({
        target,
        message: input.message,
        countryCode: input.countryCode || '62',
      });

      const response = await fetch('https://api.fonnte.com/send', {
        method: 'POST',
        headers: {
          Authorization: token,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: formBody.toString(),
      });

      const json = (await response.json()) as {
        status?: boolean;
        id?: string[];
        detail?: string;
        reason?: string;
      };

      if (!response.ok || json.status === false) {
        return {
          ok: false,
          channel: 'whatsapp',
          provider: 'fonnte',
          mode: 'LIVE',
          gatewayMessageId: `FNT-FAIL-${Date.now()}`,
          deliveryStatus: 'FAILED',
          detail: json.reason || json.detail || `Fonnte HTTP ${response.status}`,
          normalizedRecipient: target,
        };
      }

      return {
        ok: true,
        channel: 'whatsapp',
        provider: 'fonnte',
        mode: 'LIVE',
        gatewayMessageId: json.id?.[0] || `FNT-${Date.now()}`,
        deliveryStatus: 'SENT',
        detail: json.detail || 'Pesan berhasil dikirim melalui Fonnte WA Gateway.',
        normalizedRecipient: target,
      };
    } catch (err) {
      return {
        ok: false,
        channel: 'whatsapp',
        provider: 'fonnte',
        mode: 'LIVE',
        gatewayMessageId: `FNT-ERR-${Date.now()}`,
        deliveryStatus: 'FAILED',
        detail: err instanceof Error ? err.message : 'Gagal menghubungi server Fonnte.',
        normalizedRecipient: target,
      };
    }
  }

  async checkHealth(): Promise<HealthCheckResult> {
    const token = this.getToken();
    if (!token) {
      return {
        provider: 'fonnte',
        configured: false,
        connected: true,
        mode: 'SANDBOX',
        detail:
          'Fonnte berjalan dalam Mode Sandbox. Tambahkan FONNTE_TOKEN di environment server untuk mengaktifkan device WhatsApp live.',
        deviceLabel: 'Sandbox Simulator (62811-DROPSHIP-OS)',
      };
    }

    try {
      const response = await fetch('https://api.fonnte.com/device', {
        method: 'POST',
        headers: { Authorization: token },
      });
      const json = (await response.json()) as {
        status?: boolean;
        device?: string;
        device_status?: string;
        name?: string;
        reason?: string;
      };

      return {
        provider: 'fonnte',
        configured: true,
        connected: Boolean(json.status),
        mode: 'LIVE',
        detail: json.status
          ? `Perangkat Fonnte terhubung (${json.device_status || 'connect'}).`
          : json.reason || 'Perangkat Fonnte belum tersambung.',
        deviceLabel: json.device ? `${json.name || 'Device'} (${json.device})` : undefined,
      };
    } catch (err) {
      return {
        provider: 'fonnte',
        configured: true,
        connected: false,
        mode: 'LIVE',
        detail: err instanceof Error ? err.message : 'Gagal cek status device Fonnte.',
      };
    }
  }

  verifyWebhookSecret(
    headers: Record<string, string | string[] | undefined>,
    body?: unknown
  ): boolean {
    const expected = process.env.FONNTE_WEBHOOK_SECRET?.trim();
    if (!expected) return true;

    const getHeader = (key: string) => {
      const val = headers[key];
      return Array.isArray(val) ? val[0] : val;
    };
    const authHeader = getHeader('authorization');
    const bearer = authHeader?.toLowerCase().startsWith('bearer ')
      ? authHeader.slice(7).trim()
      : authHeader;
    const bodySecret =
      body && typeof body === 'object'
        ? String((body as Record<string, unknown>).secret ?? (body as Record<string, unknown>).token ?? '')
        : '';

    const candidate =
      getHeader('x-fonnte-secret') ||
      getHeader('x-webhook-secret') ||
      bearer ||
      bodySecret ||
      '';
    return verifySharedSecretHeader(candidate, expected);
  }

  parseInboundWebhook(payload: unknown): InboundWebhookMessage | null {
    if (!payload || typeof payload !== 'object') return null;
    const p = payload as Record<string, unknown>;
    const rawSender = String(p.sender ?? p.pengirim ?? '').trim();
    const text = String(p.message ?? p.pesan ?? '').trim();
    if (!rawSender || !text) return null;

    return {
      id: `in-fnt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      channel: 'whatsapp',
      provider: 'fonnte',
      senderPhone: normalizePhoneForGateway(rawSender),
      senderName: String(p.name ?? p.pushname ?? rawSender),
      text,
      timestamp: new Date().toISOString(),
      rawDevice: p.device ? String(p.device) : undefined,
    };
  }
}
