import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import {
  signLazadaRequest,
  signShopeeRequest,
  signTikTokShopRequest,
  verifyGenericHmacWebhook,
  verifyLazadaWebhookSignature,
  verifyShopeeWebhookSignature,
  verifyTikTokWebhookSignature,
} from './signing';
import {
  consumeOAuthStateChallenge,
  createOAuthStateChallenge,
} from './tokenStore';

test('signShopeeRequest produces deterministic HMAC-SHA256 hex for public and shop endpoints', () => {
  const sigPublic = signShopeeRequest({
    partnerId: '10001',
    partnerKey: 'secret_partner_key',
    path: '/api/v2/shop/auth_partner',
    timestamp: 1700000000,
  });
  const expectedPublic = crypto
    .createHmac('sha256', 'secret_partner_key')
    .update('10001/api/v2/shop/auth_partner1700000000', 'utf8')
    .digest('hex');
  assert.equal(sigPublic, expectedPublic);

  const sigShop = signShopeeRequest({
    partnerId: '10001',
    partnerKey: 'secret_partner_key',
    path: '/api/v2/order/get_order_list',
    timestamp: 1700000000,
    accessToken: 'tok_abc',
    shopId: '998877',
  });
  const expectedShop = crypto
    .createHmac('sha256', 'secret_partner_key')
    .update('10001/api/v2/order/get_order_list1700000000tok_abc998877', 'utf8')
    .digest('hex');
  assert.equal(sigShop, expectedShop);
});

test('signTikTokShopRequest sorts query keys and excludes sign & access_token', () => {
  const sig = signTikTokShopRequest({
    appSecret: 'tt_secret',
    path: '/order/202309/orders/search',
    queryParams: {
      timestamp: 1700000100,
      app_key: 'tt_key',
      access_token: 'should_be_ignored',
      sign: 'ignored_sign',
      shop_cipher: 'ROW_123',
    },
    rawBody: '{"page_size":20}',
  });
  const expectedBase =
    'tt_secret/order/202309/orders/searchapp_keytt_keyshop_cipherROW_123timestamp1700000100{"page_size":20}tt_secret';
  const expected = crypto
    .createHmac('sha256', 'tt_secret')
    .update(expectedBase, 'utf8')
    .digest('hex');
  assert.equal(sig, expected);
});

test('signLazadaRequest produces uppercase HMAC-SHA256 hex with sorted params', () => {
  const sig = signLazadaRequest({
    appSecret: 'lzd_secret',
    apiPath: '/orders/get',
    params: {
      timestamp: '1700000000000',
      app_key: 'lzd_key',
      sign_method: 'sha256',
    },
  });
  const expected = crypto
    .createHmac('sha256', 'lzd_secret')
    .update('/orders/getapp_keylzd_keysign_methodsha256timestamp1700000000000', 'utf8')
    .digest('hex')
    .toUpperCase();
  assert.equal(sig, expected);
  assert.equal(sig, sig.toUpperCase());
});

test('webhook signature verifiers accept valid HMACs and reject tampered payloads', () => {
  const rawBody = Buffer.from('{"order_sn":"SHP-998811"}', 'utf8');
  const webhookUrl = 'https://example.com/api/marketplace/webhooks/shopee';
  const shopeeSig = crypto
    .createHmac('sha256', 'shp_key')
    .update(`${webhookUrl}|${rawBody.toString('utf8')}`, 'utf8')
    .digest('hex');

  assert.equal(
    verifyShopeeWebhookSignature({
      webhookUrl,
      rawBody,
      authorizationHeader: shopeeSig,
      partnerKey: 'shp_key',
    }),
    true
  );
  assert.equal(
    verifyShopeeWebhookSignature({
      webhookUrl,
      rawBody: Buffer.from('{"order_sn":"TAMPERED"}', 'utf8'),
      authorizationHeader: shopeeSig,
      partnerKey: 'shp_key',
    }),
    false
  );

  const ttSig = crypto
    .createHmac('sha256', 'tt_sec')
    .update(`tt_key${rawBody.toString('utf8')}`, 'utf8')
    .digest('hex');
  assert.equal(
    verifyTikTokWebhookSignature({
      appKey: 'tt_key',
      appSecret: 'tt_sec',
      rawBody,
      signatureHeader: ttSig,
    }),
    true
  );

  const lzdSig = crypto
    .createHmac('sha256', 'lzd_sec')
    .update(`lzd_key${rawBody.toString('utf8')}`, 'utf8')
    .digest('hex');
  assert.equal(
    verifyLazadaWebhookSignature({
      appKey: 'lzd_key',
      appSecret: 'lzd_sec',
      rawBody,
      signatureHeader: lzdSig,
    }),
    true
  );

  const genSig = crypto.createHmac('sha256', 'blibli_sec').update(rawBody).digest('hex');
  assert.equal(
    verifyGenericHmacWebhook({
      rawBody,
      signatureHeader: `sha256=${genSig}`,
      secret: 'blibli_sec',
    }),
    true
  );
  assert.equal(
    verifyGenericHmacWebhook({
      rawBody,
      signatureHeader: 'sha256=deadbeef',
      secret: 'blibli_sec',
    }),
    false
  );
});

test('OAuth state challenge is single-use and strictly bound to browser cookie nonce & provider', () => {
  const { state, nonce } = createOAuthStateChallenge({
    providerId: 'shopee',
    sessionId: 'sess-123',
  });

  // Wrong nonce fails and consumes state (preventing brute-force retries)
  const wrongNonce = consumeOAuthStateChallenge({
    state,
    cookieNonce: 'wrong-nonce',
    providerId: 'shopee',
  });
  assert.equal(wrongNonce.ok, false);

  // Replay fails
  const replay = consumeOAuthStateChallenge({
    state,
    cookieNonce: nonce,
    providerId: 'shopee',
  });
  assert.equal(replay.ok, false);

  // Valid fresh challenge succeeds once and returns sessionId
  const fresh = createOAuthStateChallenge({
    providerId: 'tokopedia_shop',
    sessionId: 'sess-456',
  });
  const okRes = consumeOAuthStateChallenge({
    state: fresh.state,
    cookieNonce: fresh.nonce,
    providerId: 'tokopedia_shop',
  });
  assert.equal(okRes.ok, true);
  assert.equal(okRes.sessionId, 'sess-456');

  // Second consumption rejected
  const second = consumeOAuthStateChallenge({
    state: fresh.state,
    cookieNonce: fresh.nonce,
    providerId: 'tokopedia_shop',
  });
  assert.equal(second.ok, false);
});
