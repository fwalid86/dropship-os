import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyInboundMessageDeterministic,
  DEFAULT_AI_CHAT_AGENT_CONFIG,
  extractPaymentMethodFromMessage,
  extractShippingDetailsFromMessage,
  extractTrackingNumberFromMessage,
  isConversationAiActive,
  matchProductFromMessage,
} from './aiChatAgent';
import type { Customer, Order, Product, Supplier } from '../types/domain';

function makeSuppliers(): Supplier[] {
  return [
    {
      id: 'sup-1',
      businessId: 'biz-1',
      code: 'SUP-BDG-01',
      name: 'Sentra Home Bandung',
      businessName: 'PT Sentra Home',
      contactPerson: 'Hendra Wijaya',
      phone: '022-7318490',
      whatsapp: '6281221004501',
      email: 'order@sentrahome.id',
      address: 'Jl. Soekarno Hatta No. 412',
      city: 'Bandung',
      categories: ['Dapur & Makan'],
      notes: '',
      status: 'ACTIVE',
      rating: 4.8,
      paymentTerms: 'Tempo 7 Hari',
      shippingTerms: 'JNE / SiCepat',
      avgProcessingHours: 14,
      lateShipmentsCount: 0,
      complaintsCount: 0,
      createdAt: '2026-01-01T00:00:00.000Z',
    },
    {
      id: 'sup-2',
      businessId: 'biz-1',
      code: 'SUP-JKT-02',
      name: 'Gudang Tech Glodok',
      businessName: 'CV Cahaya Elektronik',
      contactPerson: 'Kevin Pratama',
      phone: '021-6290112',
      whatsapp: '6281188223344',
      email: 'b2b@gudangtech.co.id',
      address: 'Mangga Dua',
      city: 'Jakarta Utara',
      categories: ['Elektronik Meja'],
      notes: '',
      status: 'ACTIVE',
      rating: 4.6,
      paymentTerms: 'Prepaid',
      shippingTerms: 'JNE / J&T',
      avgProcessingHours: 10,
      lateShipmentsCount: 0,
      complaintsCount: 0,
      createdAt: '2026-01-01T00:00:00.000Z',
    },
  ];
}

function makeProducts(): Product[] {
  return [
    {
      id: 'prod-1',
      businessId: 'biz-1',
      sku: 'NL-LMP-01',
      name: 'Lampu Meja Minimalis Rechargeable',
      description: 'Lampu belajar',
      category: 'Elektronik Meja',
      imageCode: 'lamp',
      variants: [
        {
          id: 'var-1',
          sku: 'NL-LMP-01-A',
          name: 'Putih Matte',
          attributes: 'Warna: Putih',
          sellingPrice: 189_000,
          supplierCost: 102_000,
          supplierStock: 40,
          minStockAlert: 5,
        },
      ],
      supplierLinks: [
        {
          supplierId: 'sup-2',
          supplierSku: 'SUP-LMP-01',
          purchasePrice: 102_000,
          stockAvailable: 40,
          leadTimeHours: 12,
          isPrimary: true,
          lastUpdated: '2026-12-01T00:00:00.000Z',
        },
      ],
      sellingPrice: 189_000,
      weightGrams: 420,
      dimensionsCm: '14x14x32',
      estimatedMarketplaceFeePercent: 0,
      estimatedShippingSubsidy: 0,
      estimatedAdCostPerUnit: 10_000,
      status: 'ACTIVE',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    },
    {
      id: 'prod-2',
      businessId: 'biz-1',
      sku: 'NL-TMB-02',
      name: 'Tumbler Vakum Stainless 750ml',
      description: 'Botol minum insulasi ganda',
      category: 'Dapur & Makan',
      imageCode: 'tumbler',
      variants: [
        {
          id: 'var-2',
          sku: 'NL-TMB-02-A',
          name: 'Sage Green',
          attributes: 'Warna: Hijau Sage',
          sellingPrice: 135_000,
          supplierCost: 68_000,
          supplierStock: 80,
          minStockAlert: 10,
        },
      ],
      supplierLinks: [
        {
          supplierId: 'sup-1',
          supplierSku: 'SUP-TMB-02',
          purchasePrice: 68_000,
          stockAvailable: 80,
          leadTimeHours: 14,
          isPrimary: true,
          lastUpdated: '2026-12-01T00:00:00.000Z',
        },
      ],
      sellingPrice: 135_000,
      weightGrams: 380,
      dimensionsCm: '8x8x26',
      estimatedMarketplaceFeePercent: 0,
      estimatedShippingSubsidy: 0,
      estimatedAdCostPerUnit: 8_000,
      status: 'ACTIVE',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    },
  ];
}

function makeCustomer(overrides: Partial<Customer> = {}): Customer {
  return {
    id: 'cust-1',
    businessId: 'biz-1',
    name: 'Rizky Ramadhan',
    phone: '081234567890',
    whatsapp: '6281234567890',
    email: 'rizky@mail.id',
    city: 'Jakarta Selatan',
    segment: 'REPEAT',
    tags: [],
    addresses: [
      {
        id: 'addr-1',
        label: 'Rumah',
        recipient: 'Rizky Ramadhan',
        phone: '6281234567890',
        street: 'Jl. Kemang Selatan No. 8',
        city: 'Jakarta Selatan',
        province: 'DKI Jakarta',
        postalCode: '12730',
        isDefault: true,
      },
    ],
    notes: [],
    followUpDate: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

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

test('Scenario A: buyer explicit confirmation creates order and invoice directly', () => {
  const products = makeProducts();
  const suppliers = makeSuppliers();
  const customer = makeCustomer();

  const res = classifyInboundMessageDeterministic({
    text: 'iya kak saya mau beli Lampu Meja Minimalis',
    partyType: 'CUSTOMER',
    partyName: customer.name,
    products,
    suppliers,
    customer,
  });

  assert.equal(res.detectedIntent, 'CUSTOMER_ORDER_CONFIRMATION');
  assert.equal(res.shouldCreateOrderAndInvoice, true);
  assert.ok(res.extractedOrderDraft);
  assert.equal(res.extractedOrderDraft?.productId, 'prod-1');
  assert.equal(res.extractedOrderDraft?.supplierId, 'sup-2');
  assert.equal(res.nextAgentSession?.stage, 'ORDER_CREATED');
  assert.ok(res.suggestedAutoReply.toLowerCase().includes('invoice'));
});

test('Scenario B: first-time buyer inquiry triggers supplier stock check then collects data & creates order', () => {
  const products = makeProducts();
  const suppliers = makeSuppliers();

  // Turn 1: Buyer asks to buy product B -> AI checks supplier stock first
  const turn1 = classifyInboundMessageDeterministic({
    text: 'kak saya mau beli Tumbler Vakum Stainless 750ml 2 pcs',
    partyType: 'CUSTOMER',
    partyName: 'Siti Rahma',
    products,
    suppliers,
  });

  assert.equal(turn1.detectedIntent, 'CUSTOMER_PRODUCT_INQUIRY');
  assert.equal(turn1.shouldCheckSupplierStockFirst, true);
  assert.equal(turn1.shouldCreateOrderAndInvoice, undefined);
  assert.equal(turn1.matchedProductId, 'prod-2');
  assert.equal(turn1.matchedSupplierId, 'sup-1');
  assert.equal(turn1.requestedQuantity, 2);
  assert.equal(turn1.nextAgentSession?.stage, 'WAITING_SUPPLIER_STOCK');
  assert.ok(turn1.supplierStockCheckPrompt?.includes('Tumbler Vakum Stainless'));

  // Turn 2 (Supplier side): Supplier replies READY for linked inquiry
  const supplierTurn = classifyInboundMessageDeterministic({
    text: 'Stok READY aman 20 pcs kak, siap kirim hari ini.',
    partyType: 'SUPPLIER',
    partyName: 'Sentra Home Bandung',
    conversationSession: {
      stage: 'WAITING_SUPPLIER_STOCK',
      linkedCustomerConversationId: 'conv-buyer-b',
      productId: 'prod-2',
      productName: 'Tumbler Vakum Stainless 750ml',
      quantity: 2,
      updatedAt: '2026-12-12T10:00:00.000Z',
    },
  });

  assert.equal(supplierTurn.detectedIntent, 'SUPPLIER_STOCK_READY');
  assert.equal(supplierTurn.supplierStockOutcome, 'READY');
  assert.equal(supplierTurn.supplierAvailableQty, 20);

  // Turn 3: Buyer sends incomplete shipping details while awaiting data & payment
  const awaitingSession = {
    ...turn1.nextAgentSession!,
    stage: 'AWAITING_CUSTOMER_DATA_AND_PAYMENT' as const,
    stockVerifiedReady: true,
    stockCheckOutcome: 'READY' as const,
  };

  const incompleteTurn = classifyInboundMessageDeterministic({
    text: 'Oke proses kak, saya pakai JNE Reguler ya',
    partyType: 'CUSTOMER',
    partyName: 'Siti Rahma',
    products,
    suppliers,
    conversationSession: awaitingSession,
  });

  assert.equal(incompleteTurn.shouldCreateOrderAndInvoice, undefined);
  assert.equal(incompleteTurn.nextAgentSession?.stage, 'AWAITING_CUSTOMER_DATA_AND_PAYMENT');
  assert.ok(incompleteTurn.nextAgentSession?.missingFields?.includes('shippingAddress'));
  assert.ok(incompleteTurn.nextAgentSession?.missingFields?.includes('paymentMethod'));

  // Turn 4: Buyer provides full address & payment method -> AI immediately creates Order & Invoice
  const finalTurn = classifyInboundMessageDeterministic({
    text: 'Atas nama Siti Rahma, Jl. Sudirman No. 25 Jakarta Selatan, kurir JNE Reguler, bayar Transfer Bank BCA',
    partyType: 'CUSTOMER',
    partyName: 'Siti Rahma',
    products,
    suppliers,
    conversationSession: incompleteTurn.nextAgentSession,
  });

  assert.equal(finalTurn.detectedIntent, 'CUSTOMER_ORDER_DETAILS_PROVIDED');
  assert.equal(finalTurn.shouldCreateOrderAndInvoice, true);
  assert.equal(finalTurn.extractedOrderDraft?.productId, 'prod-2');
  assert.equal(finalTurn.extractedOrderDraft?.quantity, 2);
  assert.equal(finalTurn.extractedOrderDraft?.paymentMethod, 'TRANSFER_BANK');
  assert.equal(finalTurn.extractedOrderDraft?.shippingProvider, 'JNE Reguler');
  assert.ok(finalTurn.extractedOrderDraft?.shippingAddress?.includes('Jl. Sudirman'));
  assert.equal(finalTurn.nextAgentSession?.stage, 'ORDER_CREATED');
});

test('Extraction helpers match catalog aliases, payment methods, and shipping details accurately', () => {
  const products = makeProducts();
  const suppliers = makeSuppliers();

  const aliasA = matchProductFromMessage({
    text: 'iya kak saya mau beli barang A',
    products,
    suppliers,
  });
  assert.equal(aliasA?.product.id, 'prod-1');

  const aliasB = matchProductFromMessage({
    text: 'kak saya mau beli barang B',
    products,
    suppliers,
  });
  assert.equal(aliasB?.product.id, 'prod-2');

  assert.equal(extractPaymentMethodFromMessage('Bayar pakai QRIS saja kak'), 'QRIS_EWALLET');
  assert.equal(extractPaymentMethodFromMessage('Saya COD bayar di tempat'), 'COD');
  assert.equal(extractPaymentMethodFromMessage('Transfer BCA ya'), 'TRANSFER_BANK');

  const ship = extractShippingDetailsFromMessage(
    'Atas nama Budi Santoso, Jl. Merdeka Barat No. 12 Jakarta Pusat, SiCepat, QRIS'
  );
  assert.equal(ship.recipientName, 'Budi Santoso');
  assert.ok(ship.shippingAddress?.includes('Jl. Merdeka Barat No. 12 Jakarta Pusat'));
  assert.equal(ship.shippingProvider, 'SiCepat REG');
});
