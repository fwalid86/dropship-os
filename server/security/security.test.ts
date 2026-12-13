import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import {
  verifyFirebaseIdToken,
  verifyHmacSha256Signature,
  verifySharedSecretHeader,
} from './authMiddleware';
import { SlidingWindowRateLimiter } from './rateLimit';

function base64Url(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function createSignedRs256Jwt(params: {
  privateKey: crypto.KeyObject;
  kid: string;
  payload: Record<string, unknown>;
}): string {
  const header = base64Url(JSON.stringify({ alg: 'RS256', kid: params.kid, typ: 'JWT' }));
  const payload = base64Url(JSON.stringify(params.payload));
  const signingInput = `${header}.${payload}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(signingInput);
  signer.end();
  const signature = base64Url(signer.sign(params.privateKey));
  return `${signingInput}.${signature}`;
}

test('verifyFirebaseIdToken verifies valid RS256 token and rejects expired or wrong audience', async () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
  });
  const publicPem = publicKey.export({ type: 'spki', format: 'pem' }).toString();
  const nowSec = 1_800_000_000;
  const projectId = 'gen-lang-client-test';

  const validToken = createSignedRs256Jwt({
    privateKey,
    kid: 'key-1',
    payload: {
      aud: projectId,
      iss: `https://securetoken.google.com/${projectId}`,
      sub: 'user-abc-123',
      email: 'owner@dropshipos.id',
      email_verified: true,
      name: 'Owner Dropship',
      iat: nowSec - 60,
      exp: nowSec + 3600,
    },
  });

  const verified = await verifyFirebaseIdToken(validToken, {
    projectId,
    nowSeconds: nowSec,
    getCerts: async () => ({ 'key-1': publicPem }),
  });
  assert.equal(verified.uid, 'user-abc-123');
  assert.equal(verified.email, 'owner@dropshipos.id');
  assert.equal(verified.emailVerified, true);
  assert.equal(verified.authMode, 'FIREBASE_ID_TOKEN');

  const expiredToken = createSignedRs256Jwt({
    privateKey,
    kid: 'key-1',
    payload: {
      aud: projectId,
      iss: `https://securetoken.google.com/${projectId}`,
      sub: 'user-abc-123',
      iat: nowSec - 4000,
      exp: nowSec - 10,
    },
  });
  await assert.rejects(
    () =>
      verifyFirebaseIdToken(expiredToken, {
        projectId,
        nowSeconds: nowSec,
        getCerts: async () => ({ 'key-1': publicPem }),
      }),
    /kedaluwarsa/i
  );

  const wrongAudienceToken = createSignedRs256Jwt({
    privateKey,
    kid: 'key-1',
    payload: {
      aud: 'other-project',
      iss: `https://securetoken.google.com/${projectId}`,
      sub: 'user-abc-123',
      iat: nowSec - 60,
      exp: nowSec + 3600,
    },
  });
  await assert.rejects(
    () =>
      verifyFirebaseIdToken(wrongAudienceToken, {
        projectId,
        nowSeconds: nowSec,
        getCerts: async () => ({ 'key-1': publicPem }),
      }),
    /Audience/i
  );
});

test('SlidingWindowRateLimiter enforces limit and resets after window', () => {
  const limiter = new SlidingWindowRateLimiter({
    keyPrefix: 'ai',
    windowMs: 60_000,
    maxRequests: 2,
  });

  const r1 = limiter.check('uid:u1', 100_000);
  const r2 = limiter.check('uid:u1', 105_000);
  const r3 = limiter.check('uid:u1', 110_000);
  assert.equal(r1.allowed, true);
  assert.equal(r1.remaining, 1);
  assert.equal(r2.allowed, true);
  assert.equal(r2.remaining, 0);
  assert.equal(r3.allowed, false);
  assert.ok(r3.retryAfterSeconds >= 45);

  const r4 = limiter.check('uid:u1', 165_000);
  assert.equal(r4.allowed, true);
});

test('verifyHmacSha256Signature and verifySharedSecretHeader use constant-time comparison', () => {
  const rawBody = Buffer.from('{"event":"message"}', 'utf8');
  const secret = 'super-webhook-secret';
  const expectedHex = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');

  assert.equal(
    verifyHmacSha256Signature({
      rawBody,
      signatureHeader: `sha256=${expectedHex}`,
      secret,
    }),
    true
  );
  assert.equal(
    verifyHmacSha256Signature({
      rawBody,
      signatureHeader: 'sha256=deadbeef',
      secret,
    }),
    false
  );
  assert.equal(verifySharedSecretHeader('token-123', 'token-123'), true);
  assert.equal(verifySharedSecretHeader('token-999', 'token-123'), false);
});
