import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
const draftPath = path.resolve(process.cwd(), 'DRAFT_firestore.rules');

function readActiveRules(): string {
  if (fs.existsSync(rulesPath)) return fs.readFileSync(rulesPath, 'utf8');
  return fs.readFileSync(draftPath, 'utf8');
}

test('Firestore rules enforce Eight Pillars static security invariants', () => {
  const rules = readActiveRules();

  // Pillar 1: Default deny catch-all at bottom
  assert.match(rules, /match\s+\/\{document=\*\*\}\s*\{\s*allow\s+read,\s*write:\s*if\s+false;/m);

  // Pillar 2: Verified email & strict auth check
  assert.match(rules, /request\.auth\s*!=\s*null/);
  assert.match(rules, /request\.auth\.token\.email_verified\s*==\s*true/);
  assert.match(rules, /isValidId\(/);

  // Pillar 3 & 4: Schema validation + affectedKeys immutability
  assert.match(rules, /affectedKeys\(\)\.hasOnly\(/);
  assert.match(rules, /request\.time/);

  // Pillar 6: Server-side RBAC enforcement for Finance & Owner actions
  assert.match(rules, /Finance Officer/);
  assert.match(rules, /Operations Lead/);
  assert.match(rules, /CS & Order Admin/);
  assert.match(rules, /canManageFinance\(/);
  assert.match(rules, /ownerId == request\.auth\.uid/);

  // Pillar 7: List queries inspect resource.data
  assert.match(rules, /allow\s+list:\s*if[^\n]*resource\.data\./);

  // Terminal state lock on Orders (no reverting COMPLETED/CANCELLED/REFUNDED back to NEW)
  assert.match(rules, /isTerminalOrderStatus/);

  // Blueprint V2: Immutable append-only auditLogs & approvalRequests RBAC
  assert.match(rules, /match\s+\/auditLogs\/\{logId\}[\s\S]*allow\s+update,\s*delete:\s*if\s+false;/);
  assert.match(rules, /match\s+\/approvalRequests\/\{reqId\}[\s\S]*canResolveApproval\(\)/);
  assert.match(rules, /productResearches/);
  assert.match(rules, /outboxQueue/);
});

test('Firestore rules reject Dirty Dozen anti-patterns', () => {
  const rules = readActiveRules();
  // No wildcard unauthenticated read/write
  assert.doesNotMatch(rules, /allow\s+read,\s*write:\s*if\s+true/);
  assert.doesNotMatch(rules, /allow\s+list:\s*if\s+isSignedIn\(\)\s*;/);
  // No unverified email bypass
  assert.doesNotMatch(rules, /request\.auth\s*!=\s*null\s*;/);
});
