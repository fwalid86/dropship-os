import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyInboundMessageDeterministic,
  DEFAULT_AI_CHAT_AGENT_CONFIG,
  extractTrackingNumberFromMessage,
  isConversationAiActive,
} from './aiChatAgent';
import type { Order } from '../types/domain';

function makeOrder(overrides: Partial<Order> = {}): Order {
  return {
    id: 'ord-test-1',
    businessId: 'biz-1',
    orderNumber: 'ORD-2612-9001',
    orderDate: '2026-12-12T08:00:00.000Z',
    channelId: 'ch-1',
    channelType: 'WhatsApp',
    customerId: 'cust-1',
    customerName: 'Rizky Ramadhan',
    shippingAddress: 'Jl. Kemang Selatan No. 8, Jakarta Selatan',
    items: [
      {
        id: 'oi-1',
        productId: 'prod-1',
        productName: 'Lampu Meja Minimalis',
        variantId: 'var-1',
        variantName: 'Putih',
        sku: 'LM-01',
        quantity: 2,
        sellingPrice: 150_000,
        purchaseCost: 80_000,
        supplierId: 'sup-1',
      },
    ],
    subtotal: 300_000,
    discount: 0,
    shippingFeeCharged: 15_000,
    marketplaceFee: 0,
    adCostAttributed: 10_000,
    totalOrderValue: 315_000,
    paymentStatus: 'PENDING',
    paymentMethod: 'TRANSFER_BANK',
    fulfillmentStatus: 'NEW',
    shippingProvider: 'JNE Reguler',
    trackingNumber: '',
    notes: '',
    internalNotes: '',
    statusHistory: [],
    isDemoData: false,
    ...overrides,
  };
}

test('isConversationAiActive respects global toggle and per-conversation opt-out', () => {
  assert.equal(isConversationAiActive(DEFAULT_AI_CHAT_AGENT_CONFIG, 'conv-1'), true);
  assert.equal(
    isConversationAiActive({ ...DEFAULT_AI_CHAT_AGENT_CONFIG, enabled: false }, 'conv-1'),
    false
  );
  assert.equal(
    isConversationAiActive(
      { ...DEFAULT_AI_CHAT_AGENT_CONFIG, disabledConversationIds: ['conv-1'] },
      'conv-1'
    ),
    false
  );
  assert.equal(
    isConversationAiActive(
      { ...DEFAULT_AI_CHAT_AGENT_CONFIG, disabledConversationIds: ['conv-1'] },
      'conv-2'
    ),
    true
  );
});

test('AI agent flags customer transfer confirmation as claimed pending admin (never auto-paid)', () => {
  const order = makeOrder();
  const res = classifyInboundMessageDeterministic({
    text: 'Kak saya sudah transfer Rp 315.000 ke rekening BCA barusan ya, mohon diproses',
    partyType: 'CUSTOMER',
    partyName: 'Rizky Ramadhan',
    order,
  });

  assert.equal(res.detectedIntent, 'CUSTOMER_PAYMENT_CONFIRMATION');
  assert.equal(res.markPaymentClaimPendingAdmin, true);
  assert.equal(res.requiresAdminConfirm, true);
  assert.ok(res.suggestedAutoReply.toLowerCase().includes('admin'));
});

test('AI agent detects customer COD readiness confirmation', () => {
  const order = makeOrder({ paymentMethod: 'COD', paymentStatus: 'UNPAID' });
  const res = classifyInboundMessageDeterministic({
    text: 'SIAP TERIMA kak, nanti kurir hubungi saja kalau sudah sampai pagar hitam.',
    partyType: 'CUSTOMER',
    partyName: 'Rizky Ramadhan',
    order,
  });

  assert.equal(res.detectedIntent, 'CUSTOMER_COD_READY');
  assert.equal(res.markCodReady, true);
  assert.equal(res.requiresAdminConfirm, false);
});

test('AI agent detects negated ready or empty supplier stock accurately', () => {
  const order = makeOrder();
  const negated = classifyInboundMessageDeterministic({
    text: 'Maaf kak, stok sedang tidak ready hari ini di gudang, lagi kosong habis.',
    partyType: 'SUPPLIER',
    partyName: 'Sentra Home Bandung',
    order,
  });

  assert.equal(negated.detectedIntent, 'SUPPLIER_STOCK_EMPTY');
  assert.equal(negated.supplierStockOutcome, 'EMPTY');
});

test('AI agent detects partial supplier stock when available qty is below order qty', () => {
  const order = makeOrder(); // quantity = 2
  const partial = classifyInboundMessageDeterministic({
    text: 'Stok cuma sisa 1 unit kak, belum cukup kalau 2 pcs.',
    partyType: 'SUPPLIER',
    partyName: 'Sentra Home Bandung',
    order,
  });

  assert.equal(partial.detectedIntent, 'SUPPLIER_STOCK_PARTIAL');
  assert.equal(partial.supplierStockOutcome, 'PARTIAL');
  assert.equal(partial.supplierAvailableQty, 1);
});

test('AI agent detects ready supplier stock and confirms readiness', () => {
  const order = makeOrder();
  const ready = classifyInboundMessageDeterministic({
    text: 'Stok READY aman 25 unit kak, siap dipacking hari ini.',
    partyType: 'SUPPLIER',
    partyName: 'Sentra Home Bandung',
    order,
  });

  assert.equal(ready.detectedIntent, 'SUPPLIER_STOCK_READY');
  assert.equal(ready.supplierStockOutcome, 'READY');
  assert.equal(ready.supplierAvailableQty, 25);
});

test('AI agent extracts courier tracking number from supplier reply', () => {
  const order = makeOrder();
  const tracking = extractTrackingNumberFromMessage(
    'Sudah di-pickup kurir, no resi JNE8829100234 ya kak'
  );
  assert.equal(tracking, 'JNE8829100234');

  const res = classifyInboundMessageDeterministic({
    text: 'Paket sudah dikirim, resi: JNE8829100234',
    partyType: 'SUPPLIER',
    partyName: 'Sentra Home Bandung',
    order,
  });
  assert.equal(res.detectedIntent, 'SUPPLIER_TRACKING_NUMBER');
  assert.equal(res.extractedTrackingNumber, 'JNE8829100234');
});
