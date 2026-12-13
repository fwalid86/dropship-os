import assert from 'node:assert/strict';
import test from 'node:test';
import { GoogleGenAI } from '@google/genai';
import { generateContentWithRetry, parseGeminiApiError } from './geminiClient';

test('parseGeminiApiError classifies exact 429 hard quota RESOURCE_EXHAUSTED error cleanly', () => {
  const rawApiError = new Error(
    '{"error":{"code":429,"message":"You exceeded your current quota, please check your plan and billing details. For more information on this error, head to: https://aistudio.google.com/docs/rate-limits.","status":"RESOURCE_EXHAUSTED","details":[{"@type":"type.googleapis.com/google.rpc.Help","links":[{"description":"Learn more about Gemini API quotas","url":"https://aistudio.google.com/docs/rate-limits"}]}]}}'
  );

  const parsed = parseGeminiApiError(rawApiError);
  assert.equal(parsed.httpStatus, 429);
  assert.equal(parsed.error, 'GEMINI_QUOTA_EXCEEDED');
  assert.equal(parsed.isHardQuotaExhausted, true);
  assert.equal(parsed.isTransient, false);
  assert.ok(parsed.message.includes('Settings > Secrets'));
  assert.ok(!parsed.message.startsWith('{'));
});

test('parseGeminiApiError classifies transient 429 rate limit with retryDelay', () => {
  const rateErr = new Error(
    JSON.stringify({
      error: {
        code: 429,
        message: 'Resource has been exhausted (e.g. check quota).',
        status: 'RESOURCE_EXHAUSTED',
        details: [
          {
            '@type': 'type.googleapis.com/google.rpc.RetryInfo',
            retryDelay: '3s',
          },
        ],
      },
    })
  );

  const parsed = parseGeminiApiError(rateErr);
  assert.equal(parsed.httpStatus, 429);
  assert.equal(parsed.error, 'GEMINI_RATE_LIMITED');
  assert.equal(parsed.retryAfterSeconds, 3);
  assert.equal(parsed.isTransient, true);
});

test('parseGeminiApiError classifies 403 PERMISSION_DENIED and 400 API_KEY_INVALID with Settings > Secrets guidance', () => {
  const err403 = parseGeminiApiError(
    new Error('{"error":{"code":403,"message":"Permission denied","status":"PERMISSION_DENIED"}}')
  );
  assert.equal(err403.httpStatus, 403);
  assert.equal(err403.error, 'GEMINI_AUTH_ERROR');
  assert.ok(err403.message.includes('Settings > Secrets'));

  const err400 = parseGeminiApiError(
    new Error('{"error":{"code":400,"message":"API_KEY_INVALID: API key not valid.","status":"INVALID_ARGUMENT"}}')
  );
  assert.equal(err400.httpStatus, 400);
  assert.equal(err400.error, 'GEMINI_AUTH_ERROR');
  assert.ok(err400.message.includes('Settings > Secrets'));
});

test('generateContentWithRetry retries transient 503/429 errors and succeeds, but does not retry hard quota 429', async () => {
  let transientAttempts = 0;
  const mockTransientAi = {
    models: {
      generateContent: async () => {
        transientAttempts += 1;
        if (transientAttempts < 2) {
          throw new Error(
            '{"error":{"code":503,"message":"Service unavailable","status":"UNAVAILABLE"}}'
          );
        }
        return { text: 'OK' };
      },
    },
  } as unknown as GoogleGenAI;

  const res = await generateContentWithRetry(
    mockTransientAi,
    { model: 'gemini-4-hydrogen', contents: 'hi' },
    { maxRetries: 2, baseDelayMs: 1, maxDelayMs: 5, sleepFn: async () => {} }
  );
  assert.equal(transientAttempts, 2);
  assert.equal(res.text, 'OK');

  let hardQuotaAttempts = 0;
  const mockHardQuotaAi = {
    models: {
      generateContent: async () => {
        hardQuotaAttempts += 1;
        throw new Error(
          '{"error":{"code":429,"message":"You exceeded your current quota, please check your plan and billing details.","status":"RESOURCE_EXHAUSTED"}}'
        );
      },
    },
  } as unknown as GoogleGenAI;

  await assert.rejects(() =>
    generateContentWithRetry(
      mockHardQuotaAi,
      { model: 'gemini-4-hydrogen', contents: 'hi' },
      { maxRetries: 2, baseDelayMs: 1, maxDelayMs: 5, sleepFn: async () => {} }
    )
  );
  assert.equal(hardQuotaAttempts, 1);
});
