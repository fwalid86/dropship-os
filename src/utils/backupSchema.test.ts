import test from 'node:test';
import assert from 'node:assert/strict';
import { validateAndParseBackupJson } from './backupSchema';

function buildMinimalBackup() {
  return {
    activeBusinessId: 'biz-1',
    businesses: [
      {
        id: 'biz-1',
        name: 'Toko Jaya',
        legalName: 'PT Toko Jaya',
        city: 'Jakarta Selatan',
        currency: 'IDR',
        timezone: 'Asia/Jakarta',
        locale: 'id-ID',
        taxRatePercent: 1,
        defaultAdAllocationPercent: 10,
        createdAt: '2026-12-01T00:00:00.000Z',
      },
    ],
    suppliers: [{ id: 'sup-1', name: 'Supplier 1' }],
    priceHistory: [],
    products: [{ id: 'prod-1', name: 'Produk 1' }],
    channels: [],
    customers: [{ id: 'cust-1', name: 'Pembeli 1' }],
    orders: [
      {
        id: 'ord-1',
        businessId: 'biz-1',
        orderNumber: 'ORD-001',
        items: [{ id: 'item-1', productId: 'prod-1', quantity: 1 }],
        totalOrderValue: 150000,
        fulfillmentStatus: 'NEW',
      },
    ],
    purchaseOrders: [],
    shipments: [],
    transactions: [],
    campaigns: [],
    contents: [],
    conversations: [],
    teamMembers: [],
    tasks: [],
    events: [],
    player: {
      ownerName: 'Owner',
      xp: 100,
      level: 1,
      xpLedger: [],
      achievements: [],
      quests: [],
    },
    world: { buildings: [] },
    aiMessages: [],
    notifications: [],
  };
}

test('validateAndParseBackupJson accepts valid serialized Dropship OS backup', () => {
  const json = JSON.stringify(buildMinimalBackup());
  const res = validateAndParseBackupJson(json);
  assert.equal(res.ok, true);
  if (res.ok) {
    assert.equal(res.summary.businesses, 1);
    assert.equal(res.summary.orders, 1);
  }
});

test('validateAndParseBackupJson rejects malformed JSON and invalid schemas cleanly', () => {
  const badSyntax = validateAndParseBackupJson('{ broken json');
  assert.equal(badSyntax.ok, false);

  const missingFields = validateAndParseBackupJson(JSON.stringify({ businesses: [] }));
  assert.equal(missingFields.ok, false);
});
