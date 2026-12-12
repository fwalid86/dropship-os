import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildBuyerInvoiceMessage,
  buildBuyerOrderStatusMessage,
  buildSupplierPoDispatchMessage,
  buildSupplierStockInquiryMessage,
  buildWhatsAppCloudTemplatePayload,
  DEFAULT_COMMUNICATION_CONFIG,
  normalizeIndonesianPhone,
} from './communicationTemplates';
import type { Order, PurchaseOrder, Supplier } from '../types/domain';

const sampleOrder: Order = {
  id: 'ord-1',
  businessId: 'biz-1',
  orderNumber: 'ORD-2612-1099',
  orderDate: '2026-12-12T09:00:00.000Z',
  channelId: 'ch-1',
  channelType: 'WhatsApp',
  customerId: 'cust-1',
  customerName: 'Rina Marlina',
  shippingAddress: 'Jl. Kemang Selatan No. 14, Jakarta Selatan',
  items: [
    {
      id: 'oi-1',
      productId: 'prod-1',
      productName: 'Lampu Meja Minimalis',
      variantId: 'var-1',
      variantName: 'Putih',
      sku: 'NL-LMP-01',
      quantity: 2,
      sellingPrice: 189_000,
      purchaseCost: 102_000,
      supplierId: 'sup-1',
    },
  ],
  subtotal: 378_000,
  discount: 10_000,
  shippingFeeCharged: 15_000,
  marketplaceFee: 0,
  adCostAttributed: 20_000,
  totalOrderValue: 383_000,
  paymentStatus: 'PAID',
  paymentMethod: 'QRIS_EWALLET',
  paymentReference: 'QRIS-1099',
  fulfillmentStatus: 'SHIPPED',
  shippingProvider: 'SiCepat BEST',
  trackingNumber: 'SC99100283',
  notes: '',
  internalNotes: '',
  statusHistory: [],
  isDemoData: false,
};

const sampleSupplier: Supplier = {
  id: 'sup-1',
  businessId: 'biz-1',
  code: 'SUP-BDG-01',
  name: 'Sentra Home Bandung',
  businessName: 'PT Sinar Rumah Bandung',
  contactPerson: 'Hendra Wijaya',
  phone: '022-7318490',
  whatsapp: '6281221004501',
  email: 'order@sentrahome.id',
  address: 'Jl. Soekarno Hatta No. 412',
  city: 'Bandung',
  categories: ['Perlengkapan Rumah'],
  notes: '',
  status: 'ACTIVE',
  rating: 4.8,
  paymentTerms: 'Tempo 7 Hari',
  shippingTerms: 'SiCepat',
  avgProcessingHours: 14,
  lateShipmentsCount: 0,
  complaintsCount: 0,
  createdAt: '2026-01-01T00:00:00.000Z',
};

test('normalizeIndonesianPhone converts 08xx and +628xx to 628xx', () => {
  assert.equal(normalizeIndonesianPhone('0812-3456-7890'), '6281234567890');
  assert.equal(normalizeIndonesianPhone('+62 813 3055 8899'), '6281330558899');
  assert.equal(normalizeIndonesianPhone('81221004501'), '6281221004501');
});

test('buildBuyerInvoiceMessage & buildBuyerOrderStatusMessage contain order number, items, and tracking', () => {
  const invoice = buildBuyerInvoiceMessage({
    businessName: 'Nusantara Living Co.',
    order: sampleOrder,
  });
  assert.ok(invoice.includes('INVOICE RESMI'));
  assert.ok(invoice.includes('ORD-2612-1099'));
  assert.ok(invoice.includes('Lampu Meja Minimalis'));
  assert.ok(invoice.includes('LUNAS'));

  const statusMsg = buildBuyerOrderStatusMessage({
    businessName: 'Nusantara Living Co.',
    order: sampleOrder,
  });
  assert.ok(statusMsg.includes('SC99100283'));
  assert.ok(statusMsg.includes('SiCepat BEST'));
});

test('buildSupplierStockInquiryMessage and buildSupplierPoDispatchMessage format supplier requests', () => {
  const stockAsk = buildSupplierStockInquiryMessage({
    businessName: 'Nusantara Living Co.',
    supplier: sampleSupplier,
    order: sampleOrder,
  });
  assert.ok(stockAsk.includes('Hendra Wijaya'));
  assert.ok(stockAsk.includes('NL-LMP-01'));
  assert.ok(stockAsk.includes('2 pcs'));

  const po: PurchaseOrder = {
    id: 'po-1',
    businessId: 'biz-1',
    poNumber: 'PO-2612-0199',
    supplierId: 'sup-1',
    supplierName: 'Sentra Home Bandung',
    status: 'SENT_TO_SUPPLIER',
    items: [
      {
        id: 'poi-1',
        orderId: 'ord-1',
        orderNumber: 'ORD-2612-1099',
        productId: 'prod-1',
        productName: 'Lampu Meja Minimalis',
        variantName: 'Putih',
        quantity: 2,
        expectedCost: 204_000,
        actualCost: 204_000,
        fulfilledQty: 0,
      },
    ],
    totalExpectedCost: 204_000,
    totalActualCost: 204_000,
    supplierConfirmedAt: null,
    instructions: 'Label pengirim Nusantara Living Co.',
    paymentDueDate: '2026-12-19',
    isPaid: false,
    createdAt: '2026-12-12T09:30:00.000Z',
  };

  const poMsg = buildSupplierPoDispatchMessage({
    businessName: 'Nusantara Living Co.',
    supplier: sampleSupplier,
    po,
    orders: [sampleOrder],
  });
  assert.ok(poMsg.includes('PO-2612-0199'));
  assert.ok(poMsg.includes('Rina Marlina'));
});

test('buildWhatsAppCloudTemplatePayload produces valid Meta Cloud API template body', () => {
  const payload = buildWhatsAppCloudTemplatePayload({
    recipientPhone: '081234567890',
    intent: 'KIRIM_INVOICE',
    config: DEFAULT_COMMUNICATION_CONFIG,
    parameters: ['Rina Marlina', 'ORD-2612-1099', 'Rp 383.000', 'PAID'],
  });
  assert.equal(payload.messaging_product, 'whatsapp');
  assert.equal(payload.to, '6281234567890');
  assert.equal(payload.type, 'template');
});
