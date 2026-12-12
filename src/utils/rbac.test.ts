import test from 'node:test';
import assert from 'node:assert/strict';
import { getRolePermissions } from './rbac';

test('getRolePermissions restricts payment confirmation, net profit, and backup restore to authorized roles', () => {
  const owner = getRolePermissions('Owner');
  assert.equal(owner.canConfirmPaymentClaim, true);
  assert.equal(owner.canViewNetProfit, true);
  assert.equal(owner.canRestoreBackup, true);

  const finance = getRolePermissions('Finance Officer');
  assert.equal(finance.canConfirmPaymentClaim, true);
  assert.equal(finance.canViewNetProfit, true);
  assert.equal(finance.canRestoreBackup, false);

  const cs = getRolePermissions('CS & Order Admin');
  assert.equal(cs.canConfirmPaymentClaim, false);
  assert.equal(cs.canViewNetProfit, false);
  assert.equal(cs.canManageFulfillment, true);

  const mkt = getRolePermissions('Marketing Specialist');
  assert.equal(mkt.canConfirmPaymentClaim, false);
  assert.equal(mkt.canManageMarketing, true);
});
