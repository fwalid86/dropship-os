import test from 'node:test';
import assert from 'node:assert/strict';
import {
  channelRegistry,
  fonnteAdapter,
  openWaAdapter,
  whatsappCloudAdapter,
} from './channelRegistry';

test('channelRegistry registers Fonnte, OpenWA, WA Business Cloud API, and extensible channels', () => {
  const list = channelRegistry.listAdapters();
  assert.ok(list.some((a) => a.providerId === 'fonnte' && a.readiness === 'ACTIVE_PRIMARY'));
  assert.ok(list.some((a) => a.providerId === 'openwa' && a.readiness === 'ACTIVE_PRIMARY'));
  assert.ok(
    list.some((a) => a.providerId === 'whatsapp_cloud_api' && a.readiness === 'READY_FOR_ACTIVATION')
  );
  assert.ok(list.some((a) => a.channelId === 'telegram'));
  assert.ok(list.some((a) => a.channelId === 'email'));
  assert.equal(openWaAdapter.providerId, 'openwa');
});

test('fonnteAdapter dispatches in sandbox mode and normalizes Indonesian numbers', async () => {
  const res = await fonnteAdapter.sendMessage({
    channel: 'whatsapp',
    provider: 'fonnte',
    recipientPhone: '0812-2100-4501',
    recipientName: 'Hendra Wijaya',
    message: 'Tanya stok Lampu Meja 5 unit',
  });
  assert.equal(res.ok, true);
  assert.equal(res.provider, 'fonnte');
  assert.equal(res.normalizedRecipient, '6281221004501');
  assert.ok(res.gatewayMessageId.startsWith('FNT-'));
});

test('fonnteAdapter and whatsappCloudAdapter parse inbound webhooks cleanly', () => {
  const fntMsg = fonnteAdapter.parseInboundWebhook({
    sender: '081221004501',
    name: 'Hendra Supplier',
    message: 'READY 25 unit siap kirim hari ini',
  });
  assert.ok(fntMsg);
  assert.equal(fntMsg.senderPhone, '6281221004501');
  assert.ok(fntMsg.text.includes('READY'));

  const wabaMsg = whatsappCloudAdapter.parseInboundWebhook({
    entry: [
      {
        changes: [
          {
            value: {
              contacts: [{ profile: { name: 'Rina' } }],
              messages: [{ id: 'wamid.123', from: '6281234567890', text: { body: 'SIAP TERIMA' } }],
            },
          },
        ],
      },
    ],
  });
  assert.ok(wabaMsg);
  assert.equal(wabaMsg.senderName, 'Rina');
  assert.equal(wabaMsg.text, 'SIAP TERIMA');
});
