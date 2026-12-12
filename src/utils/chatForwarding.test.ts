import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildForwardedMessageText,
  buildForwardTargetCandidates,
  getDefaultForwardTargetPartyType,
} from './chatForwarding';
import type { Conversation, Customer, Order, Supplier } from '../types/domain';

const sup1: Supplier = {
  id: 'sup-1',
  businessId: 'biz-1',
  code: 'SUP-01',
  name: 'Sentra Home Bandung',
  businessName: 'PT Sentra Home',
  contactPerson: 'Hendra',
  phone: '022123456',
  whatsapp: '6281200001111',
  email: 'sup1@example.com',
  address: 'Bandung',
  city: 'Bandung',
  categories: ['Rumah'],
  notes: '',
  status: 'ACTIVE',
  rating: 4.8,
  paymentTerms: 'Transfer',
  shippingTerms: 'Same day',
  avgProcessingHours: 12,
  lateShipmentsCount: 0,
  complaintsCount: 0,
  createdAt: '2026-01-01T00:00:00Z',
};

const sup2: Supplier = {
  ...sup1,
  id: 'sup-2',
  code: 'SUP-02',
  name: 'Gudang Elektronik Jakarta',
  contactPerson: 'Dina',
  whatsapp: '6281200002222',
  city: 'Jakarta',
};

const cust1: Customer = {
  id: 'cust-1',
  businessId: 'biz-1',
  name: 'Budi Santoso',
  phone: '08123456789',
  whatsapp: '628123456789',
  email: 'budi@example.com',
  city: 'Jakarta',
  segment: 'REPEAT',
  tags: [],
  addresses: [],
  notes: [],
  followUpDate: null,
  createdAt: '2026-01-01T00:00:00Z',
};

const order1: Order = {
  id: 'ord-1',
  businessId: 'biz-1',
  orderNumber: 'ORD-2612-1001',
  orderDate: '2026-12-12T09:00:00Z',
  channelId: 'ch-1',
  channelType: 'Shopee',
  customerId: 'cust-1',
  customerName: 'Budi Santoso',
  shippingAddress: 'Jl. Melati No 12, Jakarta',
  items: [
    {
      id: 'oi-1',
      productId: 'prod-1',
      productName: 'Lampu Meja',
      variantId: 'var-1',
      variantName: 'Putih',
      sku: 'LM-01',
      quantity: 1,
      sellingPrice: 150_000,
      purchaseCost: 80_000,
      supplierId: 'sup-2',
    },
  ],
  subtotal: 150_000,
  discount: 0,
  shippingFeeCharged: 15_000,
  marketplaceFee: 9_000,
  adCostAttributed: 0,
  totalOrderValue: 165_000,
  paymentStatus: 'PAID',
  fulfillmentStatus: 'VERIFICATION',
  shippingProvider: 'JNE',
  trackingNumber: '',
  notes: '',
  internalNotes: '',
  statusHistory: [],
  isDemoData: false,
};

test('getDefaultForwardTargetPartyType flips CUSTOMER <-> SUPPLIER bidirectionally', () => {
  assert.equal(getDefaultForwardTargetPartyType('CUSTOMER'), 'SUPPLIER');
  assert.equal(getDefaultForwardTargetPartyType('SUPPLIER'), 'CUSTOMER');
});

test('buildForwardedMessageText includes clean directional header, order reference, and operator note', () => {
  const fromBuyer = buildForwardedMessageText({
    sourcePartyType: 'CUSTOMER',
    sourcePartyName: 'Budi Santoso',
    originalText: 'Kak tolong pastikan warna putih ya',
    orderNumber: 'ORD-2612-1001',
    operatorNote: 'Mohon dicek sebelum packing:',
  });
  assert.match(fromBuyer, /^Mohon dicek sebelum packing:/);
  assert.match(fromBuyer, /\[Diteruskan dari Pembeli · Budi Santoso \| Ref: ORD-2612-1001\]/);
  assert.match(fromBuyer, /Kak tolong pastikan warna putih ya$/);

  const fromSupplier = buildForwardedMessageText({
    sourcePartyType: 'SUPPLIER',
    sourcePartyName: 'Sentra Home Bandung',
    originalText: 'Stok putih ready 15 unit, kirim hari ini.',
    includeOriginHeader: false,
  });
  assert.equal(fromSupplier, 'Stok putih ready 15 unit, kirim hari ini.');
});

test('buildForwardTargetCandidates prioritizes order-linked party and existing threads', () => {
  const conversations: Conversation[] = [
    {
      id: 'conv-sup-1',
      businessId: 'biz-1',
      partyType: 'SUPPLIER',
      customerId: '',
      supplierId: 'sup-1',
      customerName: 'Sentra Home Bandung',
      phone: '6281200001111',
      channel: 'WhatsApp',
      label: 'Supplier Stok',
      priority: 'HIGH',
      assignedTo: 'Owner',
      followUpStatus: 'OPEN',
      lastMessageAt: '2026-12-12T09:00:00Z',
      messages: [],
    },
  ];

  const supCandidates = buildForwardTargetCandidates({
    targetPartyType: 'SUPPLIER',
    suppliers: [sup1, sup2],
    customers: [cust1],
    conversations,
    activeOrder: order1,
  });

  // sup-2 matches activeOrder.items[0].supplierId so it comes first!
  assert.equal(supCandidates[0].partyId, 'sup-2');
  assert.equal(supCandidates[0].isOrderMatch, true);
  assert.equal(supCandidates[1].partyId, 'sup-1');
  assert.equal(supCandidates[1].existingConversationId, 'conv-sup-1');

  const custCandidates = buildForwardTargetCandidates({
    targetPartyType: 'CUSTOMER',
    suppliers: [sup1, sup2],
    customers: [cust1],
    conversations,
    activeOrder: order1,
  });
  assert.equal(custCandidates[0].partyId, 'cust-1');
  assert.equal(custCandidates[0].isOrderMatch, true);
});
