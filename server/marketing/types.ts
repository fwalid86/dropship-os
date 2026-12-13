export type MarketingApiProviderId =
  | 'meta_ads'
  | 'tiktok_ads'
  | 'shopee_ads'
  | 'tokopedia_ads'
  | 'google_ads';

export type MarketingPlatformCategory =
  | 'SOCIAL_AND_ADS'
  | 'MARKETPLACE_ADS'
  | 'SEARCH_AND_VIDEO_ADS';

export type MarketingCampaignChannel =
  | 'Instagram Ads'
  | 'TikTok Ads'
  | 'Shopee'
  | 'Tokopedia'
  | 'Google Ads';

export type SocialPublishPlatform =
  | 'Instagram'
  | 'Instagram Reels'
  | 'Facebook Page'
  | 'TikTok';

export interface MarketingAdapterInfo {
  providerId: MarketingApiProviderId;
  displayName: string;
  shortLabel: string;
  platformCategory: MarketingPlatformCategory;
  supportsOrganicPublish: boolean;
  configured: boolean;
  mode: 'LIVE' | 'SANDBOX';
  envVars: string[];
  callbackPath: string;
  scopes: string[];
  apiProtocolSummary: string;
  supportedChannels: MarketingCampaignChannel[];
}

export interface MarketingTokenRecord {
  providerId: MarketingApiProviderId;
  mode: 'LIVE' | 'SANDBOX';
  accessToken: string;
  refreshToken?: string;
  expiresAt: string;
  adAccountId: string;
  adAccountName: string;
  socialPageId?: string;
  socialPageName?: string;
  igBusinessId?: string;
  connectedAt: string;
  updatedAt: string;
}

export interface MarketingPublicConnection {
  providerId: MarketingApiProviderId;
  displayName: string;
  shortLabel: string;
  platformCategory: MarketingPlatformCategory;
  supportsOrganicPublish: boolean;
  configured: boolean;
  mode: 'LIVE' | 'SANDBOX';
  connected: boolean;
  adAccountId?: string;
  adAccountName?: string;
  socialPageName?: string;
  tokenExpiresAt?: string;
  connectedAt?: string;
  lastSyncAt?: string;
  callbackUrl: string;
  scopes: string[];
  apiProtocolSummary: string;
  envVars: string[];
  supportedChannels: MarketingCampaignChannel[];
  detail: string;
}

export interface SyncedAdCampaignMetric {
  externalCampaignId: string;
  providerId: MarketingApiProviderId;
  channelType: MarketingCampaignChannel;
  name: string;
  status: 'ACTIVE' | 'PAUSED' | 'ENDED';
  budget: number;
  spent: number;
  impressions: number;
  clicks: number;
  conversions: number;
  attributedRevenue: number;
  startDate: string;
  endDate: string;
  mode: 'LIVE' | 'SANDBOX';
  syncedAt: string;
}

export interface CreateRemoteCampaignInput {
  name: string;
  channelType: MarketingCampaignChannel;
  budget: number;
  productId?: string;
  productName?: string;
  startDate?: string;
  endDate?: string;
}

export interface MutateRemoteCampaignInput {
  externalCampaignId: string;
  status?: 'ACTIVE' | 'PAUSED' | 'ENDED';
  budget?: number;
  name?: string;
}

export interface MutateRemoteCampaignResult {
  ok: boolean;
  providerId: MarketingApiProviderId;
  mode: 'LIVE' | 'SANDBOX';
  externalCampaignId: string;
  status: 'ACTIVE' | 'PAUSED' | 'ENDED';
  budget: number;
  detail: string;
  updatedAt: string;
}

export interface PublishSocialContentInput {
  contentId?: string;
  platform: SocialPublishPlatform;
  title: string;
  copyText: string;
  scheduledDate?: string;
  mediaUrl?: string;
}

export interface PublishSocialContentResult {
  ok: boolean;
  providerId: MarketingApiProviderId;
  mode: 'LIVE' | 'SANDBOX';
  platform: SocialPublishPlatform;
  externalPostId: string;
  publishedAt: string;
  permalink?: string;
  detail: string;
}

export interface MarketingAdapter {
  readonly providerId: MarketingApiProviderId;
  getInfo(): MarketingAdapterInfo;
  isConfigured(): boolean;
  buildAuthUrl(params: {
    state: string;
    redirectUri: string;
    appOrigin: string;
  }): { url: string; mode: 'LIVE' | 'SANDBOX' };
  exchangeCodeForToken(params: {
    code: string;
    redirectUri: string;
  }): Promise<MarketingTokenRecord>;
  fetchCampaignMetrics(params: {
    token: MarketingTokenRecord;
    existingCampaigns?: Array<{
      externalCampaignId?: string;
      name: string;
      channelType: string;
      budget: number;
      spent: number;
      attributedRevenue: number;
      clicks: number;
      conversions: number;
      status: 'ACTIVE' | 'PAUSED' | 'ENDED';
    }>;
  }): Promise<{
    mode: 'LIVE' | 'SANDBOX';
    campaigns: SyncedAdCampaignMetric[];
    detail: string;
  }>;
  createCampaign(params: {
    token: MarketingTokenRecord;
    input: CreateRemoteCampaignInput;
  }): Promise<{
    ok: boolean;
    mode: 'LIVE' | 'SANDBOX';
    externalCampaignId: string;
    detail: string;
  }>;
  mutateCampaign(params: {
    token: MarketingTokenRecord;
    input: MutateRemoteCampaignInput;
  }): Promise<MutateRemoteCampaignResult>;
  publishSocialContent?(params: {
    token: MarketingTokenRecord;
    input: PublishSocialContentInput;
  }): Promise<PublishSocialContentResult>;
}
