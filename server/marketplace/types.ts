export type MarketplaceProviderId =
  | 'shopee'
  | 'tiktok_shop'
  | 'tokopedia_shop'
  | 'tokopedia_legacy'
  | 'lazada'
  | 'blibli';

export type MarketplaceAuthType = 'oauth_popup' | 'client_credentials' | 'api_key';

export type MarketplaceChannelName =
  | 'Shopee'
  | 'TikTok Shop'
  | 'Tokopedia'
  | 'Lazada'
  | 'Blibli';

export interface MarketplaceAdapterInfo {
  providerId: MarketplaceProviderId;
  displayName: string;
  shortLabel: string;
  channelType: MarketplaceChannelName;
  authType: MarketplaceAuthType;
  configured: boolean;
  mode: 'LIVE' | 'SANDBOX';
  envVars: string[];
  callbackPath: string;
  webhookPath: string;
  apiProtocolSummary: string;
  defaultCommissionPercent: number;
  defaultAdminFeeFlat: number;
}

export interface MarketplaceTokenRecord {
  providerId: MarketplaceProviderId;
  mode: 'LIVE' | 'SANDBOX';
  accessToken: string;
  refreshToken?: string;
  expiresAt: string;
  shopId: string;
  shopName: string;
  shopCipher?: string;
  merchantCode?: string;
  fsId?: string;
  connectedAt: string;
  updatedAt: string;
}

export interface MarketplacePublicConnection {
  providerId: MarketplaceProviderId;
  displayName: string;
  shortLabel: string;
  channelType: MarketplaceChannelName;
  authType: MarketplaceAuthType;
  configured: boolean;
  mode: 'LIVE' | 'SANDBOX';
  connected: boolean;
  shopId?: string;
  shopName?: string;
  merchantCode?: string;
  fsId?: string;
  tokenExpiresAt?: string;
  connectedAt?: string;
  lastSyncAt?: string;
  callbackUrl: string;
  webhookUrl: string;
  apiProtocolSummary: string;
  envVars: string[];
  detail: string;
}

export interface NormalizedMarketplaceOrderItem {
  externalSku: string;
  externalProductId?: string;
  externalVariantId?: string;
  productName: string;
  variantName: string;
  quantity: number;
  unitPrice: number;
}

export interface NormalizedMarketplaceOrder {
  provider: MarketplaceProviderId;
  channelType: MarketplaceChannelName;
  externalOrderId: string;
  shopId: string;
  shopName: string;
  createdAt: string;
  customerName: string;
  customerPhone: string;
  shippingAddress: string;
  city: string;
  shippingProvider: string;
  shippingFeeCharged: number;
  discount: number;
  marketplaceFee: number;
  totalOrderValue: number;
  paymentMethod: 'COD' | 'MARKETPLACE_ESCROW';
  paymentStatus: 'PAID' | 'PENDING';
  externalStatus: string;
  items: NormalizedMarketplaceOrderItem[];
  notes?: string;
}

export interface PushAwbInput {
  externalOrderId: string;
  trackingNumber: string;
  courier: string;
  pickupType?: 'PICKUP' | 'DROPOFF';
}

export interface PushAwbResult {
  ok: boolean;
  provider: MarketplaceProviderId;
  mode: 'LIVE' | 'SANDBOX';
  externalOrderId: string;
  trackingNumber: string;
  courier: string;
  pickupType: 'PICKUP' | 'DROPOFF';
  marketplacePackageId?: string;
  pushedAt: string;
  detail: string;
}

export interface SyncInventoryItemInput {
  localProductId: string;
  localSku: string;
  externalSku: string;
  externalProductId?: string;
  externalVariantId?: string;
  productName: string;
  stock: number;
  price: number;
  pickupPointCode?: string;
}

export interface SyncInventoryItemOutcome {
  localProductId: string;
  localSku: string;
  externalSku: string;
  stock: number;
  price: number;
  ok: boolean;
  detail: string;
}

export interface SyncInventoryResult {
  ok: boolean;
  provider: MarketplaceProviderId;
  mode: 'LIVE' | 'SANDBOX';
  syncedCount: number;
  failedCount: number;
  results: SyncInventoryItemOutcome[];
  syncedAt: string;
  detail: string;
}

export interface NormalizedSettlementRecord {
  id: string;
  provider: MarketplaceProviderId;
  channelType: MarketplaceChannelName;
  externalOrderId: string;
  orderNumberHint?: string;
  settledAt: string;
  status: 'ESCROW_HELD' | 'SETTLED';
  grossAmount: number;
  adminFee: number;
  serviceFee: number;
  shippingSubsidy: number;
  voucherDiscount: number;
  netPayout: number;
  currency: 'IDR';
  note: string;
}

export interface MarketplaceWebhookEvent {
  eventId: string;
  provider: MarketplaceProviderId;
  channelType: MarketplaceChannelName;
  eventType:
    | 'ORDER_CREATED'
    | 'ORDER_STATUS_UPDATED'
    | 'ORDER_CANCELLED'
    | 'INVENTORY_UPDATED'
    | 'SETTLEMENT_RELEASED';
  receivedAt: string;
  signatureVerified: boolean;
  mode: 'LIVE' | 'SANDBOX';
  order?: NormalizedMarketplaceOrder;
  statusUpdate?: {
    externalOrderId: string;
    externalStatus: string;
    trackingNumber?: string;
  };
  settlement?: NormalizedSettlementRecord;
  summary: string;
}

export interface MarketplaceAdapter {
  readonly providerId: MarketplaceProviderId;
  getInfo(): MarketplaceAdapterInfo;
  isConfigured(): boolean;
  buildAuthUrl(params: {
    state: string;
    redirectUri: string;
    appOrigin: string;
  }): { url: string; mode: 'LIVE' | 'SANDBOX' };
  exchangeCodeForToken(params: {
    code: string;
    shopId?: string;
    redirectUri: string;
  }): Promise<MarketplaceTokenRecord>;
  refreshAccessToken?(token: MarketplaceTokenRecord): Promise<MarketplaceTokenRecord>;
  connectWithServerCredentials?(): Promise<MarketplaceTokenRecord>;
  verifyWebhookSignature(params: {
    rawBody: Buffer;
    headers: Record<string, string | string[] | undefined>;
    fullUrl?: string;
  }): boolean;
  parseWebhookPayload(
    payload: unknown,
    signatureVerified: boolean
  ): MarketplaceWebhookEvent | null;
  fetchOrders(params: {
    token: MarketplaceTokenRecord | null;
    sinceIso?: string;
    includeUnmatchedSample?: boolean;
  }): Promise<{ mode: 'LIVE' | 'SANDBOX'; orders: NormalizedMarketplaceOrder[]; detail: string }>;
  pushTrackingNumber(params: {
    token: MarketplaceTokenRecord | null;
    input: PushAwbInput;
  }): Promise<PushAwbResult>;
  syncInventoryAndPrice(params: {
    token: MarketplaceTokenRecord | null;
    items: SyncInventoryItemInput[];
  }): Promise<SyncInventoryResult>;
  fetchSettlements(params: {
    token: MarketplaceTokenRecord | null;
    recentOrderRefs?: Array<{
      externalOrderId: string;
      orderNumber?: string;
      totalOrderValue: number;
    }>;
  }): Promise<{
    mode: 'LIVE' | 'SANDBOX';
    settlements: NormalizedSettlementRecord[];
    detail: string;
  }>;
}
