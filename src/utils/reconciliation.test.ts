import test from 'node:test';
import assert from 'node:assert/strict';
import { Order } from '../types/domain';
import {
  calculateRtsLossSummary,
  matchBankMutationsToOrders,
  parseBankAndEscrowStatement,
} from './reconciliation';

test('parseBankAndEscrowStatement & matchBankMutationsToOrders matches exact ref and marketplace escrow deductions', () => {
  const csv = [
    'Tanggal,Keterangan,Nominal,Biaya Admin',
    '2026-12-12,TRSF E-BANKING ORD-2026-001 Budi,165000,0',
    '2026-12-12,Pencairan Dana Shopee Escrow Siti,188000,12000',
  ].join('\n');

  const lines = parseBankAndEscrowStatement(csv, 'GENERIC_CSV');
  assert.equal(lines.length, 2);
  assert.equal(lines[0].orderNumberHint, 'ORD-2026-001');
  assert.equal(lines[1].source, 'SHOPEE_ESCROW');

  const orders = [
    {
      id: 'o-1',
      orderNumber: 'ORD-2026-001',
      customerName: 'Budi',
      totalOrderValue: 165000,
      paymentStatus: 'PENDING',
      paymentClaimStatus: 'CLAIMED_PENDING_ADMIN',
      fulfillmentStatus: 'VERIFICATION',
    },
    {
      id: 'o-2',
      orderNumber: 'ORD-2026-002',
      customerName: 'Siti',
      totalOrderValue: 200000,
      paymentStatus: 'UNPAID',
      fulfillmentStatus: 'DELIVERED',
    },
  ] as unknown as Order[];

  const matches = matchBankMutationsToOrders(lines, orders);
  assert.equal(matches.length, 2);
  assert.equal(matches[0].confidence, 'EXACT_REF');
  assert.equal(matches[0].orderId, 'o-1');
  assert.equal(matches[1].orderId, 'o-2');
  assert.equal(matches[1].marketplaceFeeVariance, 12000);
});

test('calculateRtsLossSummary totals return shipping, damaged goods, and refund amounts', () => {
  const loss = calculateRtsLossSummary({
    returnShippingFee: 18000,
    damagedCogsLoss: 45000,
    refundAmount: 100000,
  });
  assert.equal(loss.totalCashLoss, 163000);
});
