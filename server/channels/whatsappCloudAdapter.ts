import {
  ChannelProviderAdapter,
  HealthCheckResult,
  InboundWebhookMessage,
  normalizePhoneForGateway,
  SendChannelMessageInput,
  SendChannelMessageResult,
} from './types';
import { verifyHmacSha256Signature } from '../security/authMiddleware';

export class WhatsAppCloudApiAdapter implements ChannelProviderAdapter {
  readonly channelId = 'whatsapp' as const;
  readonly providerId = 'whatsapp_cloud_api' as const;
  readonly displayName = 'WhatsApp Business Cloud API (Meta)';
  readonly description =
    'Adapter resmi Meta Graph API v21.0 siap aktivasi untuk skala besar, template utility terverifikasi, dan webhook resmi.';
  readonly readiness = 'READY_FOR_ACTIVATION' as const;

  private getCredentials(): { accessToken: string; phoneNumberId: string } | null {
    const accessToken = process.env.WA_CLOUD_ACCESS_TOKEN?.trim();
    const phoneNumberId = process.env.WA_CLOUD_PHONE_NUMBER_ID?.trim();
    if (!accessToken || !phoneNumberId) return null;
    return { accessToken, phoneNumberId };
  }

  isConfigured(): boolean {
    return Boolean(this.getCredentials());
  }

  async sendMessage(input: SendChannelMessageInput): Promise<SendChannelMessageResult> {
    const to = normalizePhoneForGateway(input.recipientPhone, input.countryCode || '62');
    if (!to) {
      return {
        ok: false,
        channel: 'whatsapp',
        provider: 'whatsapp_cloud_api',
        mode: this.isConfigured() ? 'LIVE' : 'SANDBOX',
        gatewayMessageId: `WABA-ERR-${Date.now()}`,
        deliveryStatus: 'FAILED',
        detail: 'Nomor tujuan WhatsApp Business API tidak valid.',
        normalizedRecipient: '',
      };
    }

    const bodyPayload = input.templatePayload ?? {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to,
      type: 'text',
      text: {
        preview_url: false,
        body: input.message,
      },
    };

    const creds = this.getCredentials();
    if (!creds) {
      return {
        ok: true,
        channel: 'whatsapp',
        provider: 'whatsapp_cloud_api',
        mode: 'SANDBOX',
        gatewayMessageId: `WABA-SBX-${Date.now().toString(36).toUpperCase()}`,
        deliveryStatus: 'SENT',
        detail:
          'Simulasi WhatsApp Business Cloud API berhasil. Tambahkan WA_CLOUD_ACCESS_TOKEN & WA_CLOUD_PHONE_NUMBER_ID di server untuk aktivasi Meta Graph API live.',
        normalizedRecipient: to,
        rawPreview: bodyPayload,
      };
    }

    try {
      const endpoint = `https://graph.facebook.com/v21.0/${creds.phoneNumberId}/messages`;
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${creds.accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(bodyPayload),
      });

      const json = (await response.json()) as {
        messages?: Array<{ id: string }>;
        error?: { message?: string };
      };

      if (!response.ok || json.error) {
        return {
          ok: false,
          channel: 'whatsapp',
          provider: 'whatsapp_cloud_api',
          mode: 'LIVE',
          gatewayMessageId: `WABA-FAIL-${Date.now()}`,
          deliveryStatus: 'FAILED',
          detail: json.error?.message || `Meta Cloud API HTTP ${response.status}`,
          normalizedRecipient: to,
        };
      }

      return {
        ok: true,
        channel: 'whatsapp',
        provider: 'whatsapp_cloud_api',
        mode: 'LIVE',
        gatewayMessageId: json.messages?.[0]?.id || `WABA-${Date.now()}`,
        deliveryStatus: 'SENT',
        detail: 'Pesan dikirim via Meta WhatsApp Business Cloud API v21.0.',
        normalizedRecipient: to,
        rawPreview: bodyPayload,
      };
    } catch (err) {
      return {
        ok: false,
        channel: 'whatsapp',
        provider: 'whatsapp_cloud_api',
        mode: 'LIVE',
        gatewayMessageId: `WABA-ERR-${Date.now()}`,
        deliveryStatus: 'FAILED',
        detail: err instanceof Error ? err.message : 'Gagal menghubungi Meta Graph API.',
        normalizedRecipient: to,
      };
    }
  }

  async checkHealth(): Promise<HealthCheckResult> {
    const creds = this.getCredentials();
    if (!creds) {
      return {
        provider: 'whatsapp_cloud_api',
        configured: false,
        connected: true,
        mode: 'SANDBOX',
        detail:
          'Adapter WhatsApp Business Cloud API siap diaktifkan (butuh WA_CLOUD_ACCESS_TOKEN & WA_CLOUD_PHONE_NUMBER_ID).',
        deviceLabel: 'WABA Cloud Adapter (Siap Migrasi)',
      };
    }

    try {
      const response = await fetch(
        `https://graph.facebook.com/v21.0/${creds.phoneNumberId}?fields=display_phone_number,verified_name`,
        {
          headers: { Authorization: `Bearer ${creds.accessToken}` },
        }
      );
      const json = (await response.json()) as {
        display_phone_number?: string;
        verified_name?: string;
        error?: { message?: string };
      };
      return {
        provider: 'whatsapp_cloud_api',
        configured: true,
        connected: response.ok && !json.error,
        mode: 'LIVE',
        detail: response.ok
          ? `WABA terhubung: ${json.verified_name || 'Verified Business'}`
          : json.error?.message || 'Gagal verifikasi Phone Number ID.',
        deviceLabel: json.display_phone_number,
      };
    } catch (err) {
      return {
        provider: 'whatsapp_cloud_api',
        configured: true,
        connected: false,
        mode: 'LIVE',
        detail: err instanceof Error ? err.message : 'Gagal menghubungi Meta Cloud API.',
      };
    }
  }

  verifyWebhookChallenge(query: Record<string, unknown>): { ok: boolean; challenge?: string } {
    const mode = String(query['hub.mode'] ?? '');
    const token = String(query['hub.verify_token'] ?? '');
    const challenge = String(query['hub.challenge'] ?? '');
    const expected = process.env.WA_CLOUD_VERIFY_TOKEN?.trim() || 'dropship_os_waba_verify';
    if (mode === 'subscribe' && token === expected && challenge) {
      return { ok: true, challenge };
    }
    return { ok: false };
  }

  verifyWebhookSignature(rawBody: Buffer, signatureHeader?: string): boolean {
    const secret =
      process.env.WA_CLOUD_APP_SECRET?.trim() || process.env.META_APP_SECRET?.trim();
    return verifyHmacSha256Signature({
      rawBody,
      signatureHeader,
      secret,
      prefix: 'sha256=',
    });
  }

  parseInboundWebhook(payload: unknown): InboundWebhookMessage | null {
    if (!payload || typeof payload !== 'object') return null;
    const root = payload as Record<string, unknown>;
    const entries = Array.isArray(root.entry) ? root.entry : [];
    const firstEntry = entries[0] as Record<string, unknown> | undefined;
    const changes = Array.isArray(firstEntry?.changes) ? firstEntry.changes : [];
    const firstChange = changes[0] as Record<string, unknown> | undefined;
    const value = firstChange?.value as Record<string, unknown> | undefined;
    const messages = Array.isArray(value?.messages) ? value.messages : [];
    const msg = messages[0] as Record<string, unknown> | undefined;
    if (!msg) return null;

    const from = String(msg.from ?? '').trim();
    const textObj = msg.text as Record<string, unknown> | undefined;
    const text = String(textObj?.body ?? '').trim();
    if (!from || !text) return null;

    const contacts = Array.isArray(value?.contacts) ? value.contacts : [];
    const contact = contacts[0] as Record<string, unknown> | undefined;
    const profile = contact?.profile as Record<string, unknown> | undefined;

    return {
      id: `in-waba-${String(msg.id ?? Date.now())}`,
      channel: 'whatsapp',
      provider: 'whatsapp_cloud_api',
      senderPhone: normalizePhoneForGateway(from),
      senderName: String(profile?.name ?? from),
      text,
      timestamp: new Date().toISOString(),
    };
  }
}
