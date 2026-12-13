import assert from 'node:assert/strict';
import test from 'node:test';
import { parseAiJsonResponse } from './aiApiClient';

test('parseAiJsonResponse returns parsed payload on HTTP 200 JSON', async () => {
  const resp = new Response(JSON.stringify({ source: 'gemini', markdown: '# Hasil' }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
  const data = await parseAiJsonResponse<{ source: string; markdown: string }>(resp);
  assert.equal(data.source, 'gemini');
  assert.equal(data.markdown, '# Hasil');
});

test('parseAiJsonResponse surfaces clean Indonesian server message on 429', async () => {
  const resp = new Response(
    JSON.stringify({
      error: 'GEMINI_QUOTA_EXCEEDED',
      message: 'Kuota Gemini API saat ini telah habis (429 RESOURCE_EXHAUSTED).',
    }),
    {
      status: 429,
      headers: { 'Content-Type': 'application/json' },
    }
  );
  await assert.rejects(() => parseAiJsonResponse(resp), {
    message: 'Kuota Gemini API saat ini telah habis (429 RESOURCE_EXHAUSTED).',
  });
});

test('parseAiJsonResponse falls back cleanly when upstream returns non-JSON HTML error page', async () => {
  const resp = new Response('<html><body>502 Bad Gateway</body></html>', {
    status: 502,
    headers: { 'Content-Type': 'text/html' },
  });
  await assert.rejects(
    () => parseAiJsonResponse(resp, 'Gagal mengambil riset tren AI.'),
    { message: 'Gagal mengambil riset tren AI.' }
  );
});
