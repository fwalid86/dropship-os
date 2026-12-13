import crypto from 'crypto';

/**
 * Constant-time hex/string signature comparison to mitigate timing attacks.
 */
export function safeSignatureEqual(expected: string, received: string): boolean {
  if (!expected || !received) return false;
  const cleanExpected = expected.trim().replace(/^sha256=/i, '').toLowerCase();
  const cleanReceived = received.trim().replace(/^sha256=/i, '').toLowerCase();
  const a = Buffer.from(cleanExpected, 'utf8');
  const b = Buffer.from(cleanReceived, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * Shopee Open Platform API v2 Request Signature
 * Public/Auth API base string: partner_id + path + timestamp
 * Shop API base string: partner_id + path + timestamp + access_token + shop_id
 * HMAC-SHA256 lowercase hex using partner_key.
 */
export function signShopeeRequest(params: {
  partnerId: string | number;
  partnerKey: string;
  path: string;
  timestamp: number;
  accessToken?: string;
  shopId?: string | number;
}): string {
  const baseString = [
    String(params.partnerId),
    params.path,
    String(params.timestamp),
    params.accessToken ?? '',
    params.shopId !== undefined && params.shopId !== '' ? String(params.shopId) : '',
  ].join('');

  return crypto
    .createHmac('sha256', params.partnerKey)
    .update(baseString, 'utf8')
    .digest('hex');
}

/**
 * Shopee Push Webhook Verification
 * Base string: `${webhookUrl}|${rawBody}` signed with HMAC-SHA256 using partnerKey.
 */
export function verifyShopeeWebhookSignature(params: {
  webhookUrl: string;
  rawBody: Buffer;
  authorizationHeader?: string;
  partnerKey: string;
}): boolean {
  if (!params.authorizationHeader || !params.partnerKey) return false;
  const baseWithUrl = `${params.webhookUrl}|${params.rawBody.toString('utf8')}`;
  const expectedWithUrl = crypto
    .createHmac('sha256', params.partnerKey)
    .update(baseWithUrl, 'utf8')
    .digest('hex');
  if (safeSignatureEqual(expectedWithUrl, params.authorizationHeader)) return true;

  // Fallback for raw-body-only signing configurations
  const expectedRaw = crypto
    .createHmac('sha256', params.partnerKey)
    .update(params.rawBody)
    .digest('hex');
  return safeSignatureEqual(expectedRaw, params.authorizationHeader);
}

/**
 * TikTok Shop Partner API v2 & Shop | Tokopedia Indonesia Signature
 * Base string: app_secret + path + sorted_query_kv + raw_body + app_secret
 * Excludes `sign` and `access_token` query keys.
 */
export function signTikTokShopRequest(params: {
  appSecret: string;
  path: string;
  queryParams: Record<string, string | number | boolean | undefined>;
  rawBody?: string;
}): string {
  const sortedKeys = Object.keys(params.queryParams)
    .filter((k) => k !== 'sign' && k !== 'access_token' && params.queryParams[k] !== undefined)
    .sort();

  const paramString = sortedKeys.map((k) => `${k}${String(params.queryParams[k])}`).join('');
  const baseString = `${params.appSecret}${params.path}${paramString}${params.rawBody || ''}${params.appSecret}`;

  return crypto
    .createHmac('sha256', params.appSecret)
    .update(baseString, 'utf8')
    .digest('hex');
}

/**
 * TikTok Shop / Shop | Tokopedia Webhook Verification
 * HMAC-SHA256 of `${appKey}${rawBody}` or rawBody using appSecret.
 */
export function verifyTikTokWebhookSignature(params: {
  appKey?: string;
  appSecret: string;
  rawBody: Buffer;
  signatureHeader?: string;
}): boolean {
  if (!params.signatureHeader || !params.appSecret) return false;
  if (params.appKey) {
    const withAppKey = crypto
      .createHmac('sha256', params.appSecret)
      .update(`${params.appKey}${params.rawBody.toString('utf8')}`, 'utf8')
      .digest('hex');
    if (safeSignatureEqual(withAppKey, params.signatureHeader)) return true;
  }
  const rawOnly = crypto
    .createHmac('sha256', params.appSecret)
    .update(params.rawBody)
    .digest('hex');
  return safeSignatureEqual(rawOnly, params.signatureHeader);
}

/**
 * Lazada Open Platform API Request Signature
 * Base string: api_path + sorted(key + value)
 * HMAC-SHA256 uppercase hex using app_secret.
 */
export function signLazadaRequest(params: {
  appSecret: string;
  apiPath: string;
  params: Record<string, string | number | boolean | undefined>;
}): string {
  const sortedKeys = Object.keys(params.params)
    .filter((k) => k !== 'sign' && params.params[k] !== undefined)
    .sort();

  const concatenated =
    params.apiPath + sortedKeys.map((k) => `${k}${String(params.params[k])}`).join('');

  return crypto
    .createHmac('sha256', params.appSecret)
    .update(concatenated, 'utf8')
    .digest('hex')
    .toUpperCase();
}

/**
 * Lazada Webhook Signature Verification
 * Authorization header = HMAC-SHA256(`${appKey}${rawBody}`, appSecret).
 */
export function verifyLazadaWebhookSignature(params: {
  appKey?: string;
  appSecret: string;
  rawBody: Buffer;
  signatureHeader?: string;
}): boolean {
  if (!params.signatureHeader || !params.appSecret) return false;
  if (params.appKey) {
    const expected = crypto
      .createHmac('sha256', params.appSecret)
      .update(`${params.appKey}${params.rawBody.toString('utf8')}`, 'utf8')
      .digest('hex');
    if (safeSignatureEqual(expected, params.signatureHeader)) return true;
  }
  const rawOnly = crypto
    .createHmac('sha256', params.appSecret)
    .update(params.rawBody)
    .digest('hex');
  return safeSignatureEqual(rawOnly, params.signatureHeader);
}

/**
 * Generic HMAC-SHA256 Webhook Verifier (Tokopedia Legacy FS & Blibli Seller Webhooks).
 */
export function verifyGenericHmacWebhook(params: {
  rawBody: Buffer;
  signatureHeader?: string;
  secret: string;
}): boolean {
  if (!params.signatureHeader || !params.secret) return false;
  const expected = crypto
    .createHmac('sha256', params.secret)
    .update(params.rawBody)
    .digest('hex');
  return safeSignatureEqual(expected, params.signatureHeader);
}
