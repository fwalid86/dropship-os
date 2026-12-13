import { FonnteGatewayAdapter } from './fonnteAdapter';
import { OpenWaGatewayAdapter } from './openWaAdapter';
import {
  BackendChannelId,
  BackendProviderId,
  ChannelProviderAdapter,
  HealthCheckResult,
  normalizePhoneForGateway,
  SendChannelMessageInput,
  SendChannelMessageResult,
} from './types';
import { WhatsAppCloudApiAdapter } from './whatsappCloudAdapter';

class ExtensibleChannelSlotAdapter implements ChannelProviderAdapter {
  readonly channelId: BackendChannelId;
  readonly providerId: BackendProviderId;
  readonly displayName: string;
  readonly description: string;
  readonly readiness = 'EXTENSIBLE_SLOT' as const;

  constructor(params: {
    channelId: BackendChannelId;
    providerId: BackendProviderId;
    displayName: string;
    description: string;
  }) {
    this.channelId = params.channelId;
    this.providerId = params.providerId;
    this.displayName = params.displayName;
    this.description = params.description;
  }

  isConfigured(): boolean {
    return false;
  }

  async sendMessage(input: SendChannelMessageInput): Promise<SendChannelMessageResult> {
    const normalized = normalizePhoneForGateway(input.recipientPhone, input.countryCode || '62');
    return {
      ok: true,
      channel: this.channelId,
      provider: this.providerId,
      mode: 'SANDBOX',
      gatewayMessageId: `${this.providerId.toUpperCase()}-SBX-${Date.now().toString(36)}`,
      deliveryStatus: 'SENT',
      detail: `Disalurkan via slot adapter ${this.displayName} (Sandbox siap dihubungkan ke webhook/API channel).`,
      normalizedRecipient: normalized || input.recipientName,
    };
  }

  async checkHealth(): Promise<HealthCheckResult> {
    return {
      provider: this.providerId,
      configured: false,
      connected: true,
      mode: 'SANDBOX',
      detail: `Channel ${this.displayName} terdaftar di registry dan siap diintegrasikan tanpa mengubah alur pesanan.`,
    };
  }
}

export class ChannelRegistry {
  private adapters = new Map<BackendProviderId, ChannelProviderAdapter>();

  constructor() {
    this.register(new FonnteGatewayAdapter());
    this.register(new OpenWaGatewayAdapter());
    this.register(new WhatsAppCloudApiAdapter());
    this.register(
      new ExtensibleChannelSlotAdapter({
        channelId: 'telegram',
        providerId: 'telegram_bot',
        displayName: 'Telegram Bot Ops',
        description: 'Slot ekstensi notifikasi grup gudang/supplier & bot cek stok Telegram.',
      })
    );
    this.register(
      new ExtensibleChannelSlotAdapter({
        channelId: 'email',
        providerId: 'smtp_email',
        displayName: 'Email Invoice SMTP',
        description: 'Slot ekstensi pengiriman salinan PDF invoice & PO ke email.',
      })
    );
    this.register(
      new ExtensibleChannelSlotAdapter({
        channelId: 'instagram',
        providerId: 'meta_social',
        displayName: 'Instagram & Messenger',
        description: 'Slot ekstensi balasan DM Instagram & Facebook Messenger.',
      })
    );
    this.register(
      new ExtensibleChannelSlotAdapter({
        channelId: 'website_chat',
        providerId: 'web_widget',
        displayName: 'Website Live Chat',
        description: 'Slot ekstensi widget chat toko online.',
      })
    );
  }

  register(adapter: ChannelProviderAdapter): void {
    this.adapters.set(adapter.providerId, adapter);
  }

  getAdapter(providerId: BackendProviderId): ChannelProviderAdapter | undefined {
    return this.adapters.get(providerId);
  }

  listAdapters() {
    return Array.from(this.adapters.values()).map((a) => ({
      channelId: a.channelId,
      providerId: a.providerId,
      displayName: a.displayName,
      description: a.description,
      readiness: a.readiness,
      configured: a.isConfigured(),
    }));
  }
}

export const channelRegistry = new ChannelRegistry();
export const fonnteAdapter = channelRegistry.getAdapter('fonnte') as FonnteGatewayAdapter;
export const openWaAdapter = channelRegistry.getAdapter('openwa') as OpenWaGatewayAdapter;
export const whatsappCloudAdapter = channelRegistry.getAdapter(
  'whatsapp_cloud_api'
) as WhatsAppCloudApiAdapter;
