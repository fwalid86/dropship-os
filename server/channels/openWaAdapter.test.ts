import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'crypto';
import {
  fromOpenWaChatId,
  mapOpenWaAckToStatus,
  mapOpenWaPresence,
  OpenWaGatewayAdapter,
  toOpenWaChatId,
} from './openWaAdapter';

test('OpenWA JID helpers normalize Indonesian phone numbers to @c.us and back', () => {
  assert.equal(toOpenWaChatId('0812-3456-7890'), '6281234567890@c.us');
  assert.equal(toOpenWaChatId('6281234567890@c.us'), '6281234567890@c.us');
  assert.equal(fromOpenWaChatId('6281234567890@c.us'), '6281234567890');
  assert.equal(fromOpenWaChatId('6281234567890:12@s.whatsapp.net'), '6281234567890');
});

test('OpenWA ACK and presence mappers handle numeric and string codes', () => {
  assert.deepEqual(mapOpenWaAckToStatus(-1), { status: 'FAILED', ackCode: -1 });
  assert.deepEqual(mapOpenWaAckToStatus(0), { status: 'QUEUED', ackCode: 0 });
  assert.deepEqual(mapOpenWaAckToStatus(1), { status: 'SENT', ackCode: 1 });
  assert.deepEqual(mapOpenWaAckToStatus(2), { status: 'DELIVERED', ackCode: 2 });
  assert.deepEqual(mapOpenWaAckToStatus(3), { status: 'READ', ackCode: 3 });
  assert.deepEqual(mapOpenWaAckToStatus(4), { status: 'PLAYED', ackCode: 4 });
  assert.deepEqual(mapOpenWaAckToStatus('READ'), { status: 'READ', ackCode: 3 });
  assert.deepEqual(mapOpenWaAckToStatus('DEVICE'), { status: 'DELIVERED', ackCode: 2 });

  assert.equal(mapOpenWaPresence('composing'), 'TYPING');
  assert.equal(mapOpenWaPresence('recording'), 'RECORDING');
  assert.equal(mapOpenWaPresence('paused'), 'ONLINE');
  assert.equal(mapOpenWaPresence('unavailable'), 'OFFLINE');
});

test('OpenWaGatewayAdapter verifies HMAC-SHA256 webhook signatures securely', () => {
  const adapter = new OpenWaGatewayAdapter();
  const prevSecret = process.env.OPENWA_WEBHOOK_SECRET;
  process.env.OPENWA_WEBHOOK_SECRET = 'super-secret-openwa-key';

  try {
    const rawBody = JSON.stringify({ event: 'message.ack', data: { messageId: 'm1', ack: 3 } });
    const validSig =
      'sha256=' +
      crypto.createHmac('sha256', 'super-secret-openwa-key').update(rawBody, 'utf8').digest('hex');

    assert.equal(adapter.verifyWebhookSignature(rawBody, validSig), true);
    assert.equal(adapter.verifyWebhookSignature(rawBody, 'sha256=' + 'a'.repeat(64)), false);
    assert.equal(adapter.verifyWebhookSignature(rawBody, undefined), false);
    assert.equal(adapter.verifyWebhookSignature(rawBody, 'invalid-format'), false);
  } finally {
    if (prevSecret === undefined) {
      delete process.env.OPENWA_WEBHOOK_SECRET;
    } else {
      process.env.OPENWA_WEBHOOK_SECRET = prevSecret;
    }
  }
});

test('OpenWaGatewayAdapter parses all real-time OpenWA events (inbound, ack, revoked, edited, reaction, presence, session)', () => {
  const adapter = new OpenWaGatewayAdapter();

  // 1. Inbound message (including Socket.IO envelope)
  const inboundEv = adapter.parseWebhookEvent({
    type: 'event',
    payload: {
      event: 'message.received',
      sessionId: 'toko-utama',
      data: {
        id: 'true_6281200011122@c.us_ABC123',
        from: '6281200011122@c.us',
        pushName: 'Rina Kusuma',
        body: 'Kak stok ready?',
        fromMe: false,
      },
    },
  });
  assert.ok(inboundEv && inboundEv.type === 'inbound');
  assert.equal(inboundEv.message.provider, 'openwa');
  assert.equal(inboundEv.message.senderPhone, '6281200011122');
  assert.equal(inboundEv.message.senderName, 'Rina Kusuma');
  assert.equal(inboundEv.message.text, 'Kak stok ready?');

  // 2. Read receipt ACK
  const ackEv = adapter.parseWebhookEvent({
    event: 'message.ack',
    sessionId: 'toko-utama',
    data: {
      messageId: 'OWA-MSG-1',
      chatId: '6281200011122@c.us',
      ack: 3,
    },
  });
  assert.ok(ackEv && ackEv.type === 'message_ack');
  assert.equal(ackEv.gatewayMessageId, 'OWA-MSG-1');
  assert.equal(ackEv.status, 'READ');
  assert.equal(ackEv.ackCode, 3);

  // 3. Deleted / revoked message
  const delEv = adapter.parseWebhookEvent({
    event: 'message.revoked',
    data: {
      messageId: 'OWA-MSG-2',
      chatId: '6281200011122@c.us',
      fromMe: false,
      forEveryone: true,
    },
  });
  assert.ok(delEv && delEv.type === 'message_deleted');
  assert.equal(delEv.gatewayMessageId, 'OWA-MSG-2');
  assert.equal(delEv.deletedBy, 'CUSTOMER');
  assert.equal(delEv.forEveryone, true);

  // 4. Edited message
  const editEv = adapter.parseWebhookEvent({
    event: 'message.edited',
    data: {
      messageId: 'OWA-MSG-3',
      chatId: '6281200011122@c.us',
      newBody: 'Jadi pesan 3 pcs ya kak',
    },
  });
  assert.ok(editEv && editEv.type === 'message_edited');
  assert.equal(editEv.newText, 'Jadi pesan 3 pcs ya kak');

  // 5. Reaction
  const reactEv = adapter.parseWebhookEvent({
    event: 'message.reaction',
    data: {
      messageId: 'OWA-MSG-1',
      chatId: '6281200011122@c.us',
      reaction: '👍',
      fromMe: false,
    },
  });
  assert.ok(reactEv && reactEv.type === 'message_reaction');
  assert.equal(reactEv.emoji, '👍');
  assert.equal(reactEv.sender, 'CUSTOMER');

  // 6. Presence / typing
  const presEv = adapter.parseWebhookEvent({
    event: 'presence.update',
    data: {
      chatId: '6281200011122@c.us',
      state: 'composing',
    },
  });
  assert.ok(presEv && presEv.type === 'presence');
  assert.equal(presEv.phone, '6281200011122');
  assert.equal(presEv.status, 'TYPING');

  // 7. Session QR / status
  const qrEv = adapter.parseWebhookEvent({
    event: 'session.qr',
    sessionId: 'toko-utama',
    data: {
      qrDataUrl: 'data:image/png;base64,iVBORw0KGgo=',
    },
  });
  assert.ok(qrEv && qrEv.type === 'session_status');
  assert.equal(qrEv.status, 'qr_ready');
  assert.equal(qrEv.qrDataUrl, 'data:image/png;base64,iVBORw0KGgo=');
});

test('OpenWaGatewayAdapter executes send, read, edit, delete, react, and typing cleanly in sandbox mode', async () => {
  const adapter = new OpenWaGatewayAdapter();
  const prevUrl = process.env.OPENWA_BASE_URL;
  const prevKey = process.env.OPENWA_API_KEY;
  delete process.env.OPENWA_BASE_URL;
  delete process.env.OPENWA_API_KEY;

  try {
    const sent = await adapter.sendMessage({
      channel: 'whatsapp',
      provider: 'openwa',
      recipientPhone: '0813-9900-1122',
      recipientName: 'Budi Santoso',
      message: 'Invoice pesanan #ORD-101 telah dikirim',
    });
    assert.equal(sent.ok, true);
    assert.equal(sent.mode, 'SANDBOX');
    assert.equal(sent.provider, 'openwa');
    assert.equal(sent.normalizedRecipient, '6281399001122');
    assert.ok(sent.gatewayMessageId.startsWith('OWA-SBX-'));

    const readRes = await adapter.markChatRead({
      phone: '081399001122',
      messageIds: [sent.gatewayMessageId],
    });
    assert.equal(readRes.ok, true);

    const editRes = await adapter.editMessage({
      phone: '081399001122',
      messageId: sent.gatewayMessageId,
      text: 'Invoice pesanan #ORD-101 (revisi ongkir)',
    });
    assert.equal(editRes.ok, true);

    const reactRes = await adapter.reactMessage({
      phone: '081399001122',
      messageId: sent.gatewayMessageId,
      reaction: '✅',
    });
    assert.equal(reactRes.ok, true);

    const delRes = await adapter.deleteMessage({
      phone: '081399001122',
      messageId: sent.gatewayMessageId,
      forEveryone: true,
    });
    assert.equal(delRes.ok, true);

    const typingRes = await adapter.sendTyping({
      phone: '081399001122',
      state: 'composing',
    });
    assert.equal(typingRes.ok, true);
  } finally {
    if (prevUrl !== undefined) process.env.OPENWA_BASE_URL = prevUrl;
    if (prevKey !== undefined) process.env.OPENWA_API_KEY = prevKey;
  }
});
