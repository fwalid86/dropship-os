export type BackendChannelId =
  | 'whatsapp'
  | 'instagram'
  | 'facebook_messenger'
  | 'email'
  | 'website_chat'
  | 'telegram';

export type BackendProviderId =
  | 'fonnte'
  | 'openwa'
  | 'whatsapp_cloud_api'
  | 'telegram_bot'
  | 'smtp_email'
  | 'meta_social'
  | 'web_widget';

export interface SendChannelMessageInput {
  channel: BackendChannelId;
  provider: BackendProviderId;
  recipientPhone: string;
  recipientName: string;
  message: string;
  countryCode?: string;
  intent?: string;
  relatedOrderNumber?: string;
  templatePayload?: Record<string, unknown>;
}

export interface SendChannelMessageResult {
  ok: boolean;
  channel: BackendChannelId;
  provider: BackendProviderId;
  mode: 'LIVE' | 'SANDBOX';
  gatewayMessageId: string;
  deliveryStatus: 'SENT' | 'DELIVERED' | 'FAILED';
  detail: string;
  normalizedRecipient: string;
  rawPreview?: Record<string, unknown>;
}

export interface HealthCheckResult {
  provider: BackendProviderId;
  configured: boolean;
  connected: boolean;
  mode: 'LIVE' | 'SANDBOX';
  detail: string;
  deviceLabel?: string;
  sessionStatus?: string;
  realtimeConnected?: boolean;
}

export interface InboundWebhookMessage {
  id: string;
  channel: BackendChannelId;
  provider: BackendProviderId;
  senderPhone: string;
  senderName: string;
  text: string;
  timestamp: string;
  rawDevice?: string;
  chatId?: string;
}

export type RealtimeMessageAckStatus =
  | 'QUEUED'
  | 'SENT'
  | 'DELIVERED'
  | 'READ'
  | 'PLAYED'
  | 'FAILED';

export type RealtimePresenceState = 'ONLINE' | 'TYPING' | 'RECORDING' | 'OFFLINE';

export interface RealtimeMessageAckEvent {
  type: 'message_ack';
  eventId: string;
  provider: BackendProviderId;
  sessionId?: string;
  gatewayMessageId: string;
  chatId?: string;
  phone: string;
  status: RealtimeMessageAckStatus;
  ackCode?: number;
  timestamp: string;
}

export interface RealtimeMessageDeletedEvent {
  type: 'message_deleted';
  eventId: string;
  provider: BackendProviderId;
  sessionId?: string;
  gatewayMessageId: string;
  chatId?: string;
  phone: string;
  deletedBy: 'AGENT' | 'CUSTOMER' | 'SUPPLIER';
  forEveryone?: boolean;
  timestamp: string;
}

export interface RealtimeMessageEditedEvent {
  type: 'message_edited';
  eventId: string;
  provider: BackendProviderId;
  sessionId?: string;
  gatewayMessageId: string;
  chatId?: string;
  phone: string;
  newText: string;
  timestamp: string;
}

export interface RealtimeMessageReactionEvent {
  type: 'message_reaction';
  eventId: string;
  provider: BackendProviderId;
  sessionId?: string;
  gatewayMessageId: string;
  chatId?: string;
  phone: string;
  emoji: string;
  sender: 'AGENT' | 'CUSTOMER' | 'SUPPLIER';
  senderName?: string;
  timestamp: string;
}

export interface RealtimePresenceEvent {
  type: 'presence';
  eventId: string;
  provider: BackendProviderId;
  sessionId?: string;
  chatId?: string;
  phone: string;
  status: RealtimePresenceState;
  timestamp: string;
}

export interface RealtimeSessionStatusEvent {
  type: 'session_status';
  eventId: string;
  provider: BackendProviderId;
  sessionId: string;
  status: string;
  qrDataUrl?: string;
  detail?: string;
  timestamp: string;
}

export interface RealtimeInboundEvent {
  type: 'inbound';
  eventId: string;
  message: InboundWebhookMessage;
}

export type RealtimeChatEvent =
  | RealtimeInboundEvent
  | RealtimeMessageAckEvent
  | RealtimeMessageDeletedEvent
  | RealtimeMessageEditedEvent
  | RealtimeMessageReactionEvent
  | RealtimePresenceEvent
  | RealtimeSessionStatusEvent;

export interface ChannelProviderAdapter {
  readonly channelId: BackendChannelId;
  readonly providerId: BackendProviderId;
  readonly displayName: string;
  readonly description: string;
  readonly readiness: 'ACTIVE_PRIMARY' | 'READY_FOR_ACTIVATION' | 'EXTENSIBLE_SLOT';
  isConfigured(): boolean;
  sendMessage(input: SendChannelMessageInput): Promise<SendChannelMessageResult>;
  checkHealth(): Promise<HealthCheckResult>;
  parseInboundWebhook?(payload: unknown): InboundWebhookMessage | null;
}

export function normalizePhoneForGateway(raw: string, countryCode = '62'): string {
  const digits = raw.replace(/[^0-9]/g, '');
  if (!digits) return '';
  if (digits.startsWith(countryCode)) return digits;
  if (digits.startsWith('0')) return `${countryCode}${digits.slice(1)}`;
  if (digits.startsWith('8')) return `${countryCode}${digits}`;
  return digits;
}
