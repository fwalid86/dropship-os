import assert from 'node:assert/strict';
import test from 'node:test';
import { NAV_GROUPS } from '../components/layout/AppShell';
import {
  buildUatMarkdownReport,
  computeUatSummary,
  createInitialUatSession,
  UAT_CATEGORIES,
  UAT_TEST_CASES,
} from './uatChecklist';

test('UAT checklist defines unique IDs/codes, covers all core categories, and references valid NavPage targets', () => {
  const validPages = new Set(NAV_GROUPS.flatMap((g) => g.items.map((i) => i.id)));
  const categoryIds = new Set(UAT_CATEGORIES.map((c) => c.id));
  const seenIds = new Set<string>();
  const seenCodes = new Set<string>();

  assert.ok(UAT_CATEGORIES.length >= 14);
  assert.ok(UAT_TEST_CASES.length >= 30);

  for (const cat of UAT_CATEGORIES) {
    assert.ok(validPages.has(cat.targetPage), `Invalid category targetPage: ${cat.targetPage}`);
    const catCases = UAT_TEST_CASES.filter((tc) => tc.categoryId === cat.id);
    assert.ok(catCases.length >= 1, `Category ${cat.id} has no test cases`);
  }

  for (const tc of UAT_TEST_CASES) {
    assert.ok(!seenIds.has(tc.id), `Duplicate UAT id: ${tc.id}`);
    assert.ok(!seenCodes.has(tc.code), `Duplicate UAT code: ${tc.code}`);
    seenIds.add(tc.id);
    seenCodes.add(tc.code);

    assert.ok(categoryIds.has(tc.categoryId), `Unknown categoryId on ${tc.code}`);
    assert.ok(validPages.has(tc.targetPage), `Invalid targetPage on ${tc.code}: ${tc.targetPage}`);
    assert.ok(tc.steps.length >= 2, `Expected >= 2 steps on ${tc.code}`);
    assert.ok(tc.expectedResult.trim().length > 10, `Missing expectedResult on ${tc.code}`);
  }
});

test('UAT checklist covers updated Phase 1 sequence and margin remediation procedure', () => {
  const hasPhase1Order = UAT_TEST_CASES.some(
    (tc) =>
      tc.id === 'uat-d01' &&
      tc.steps.some((s) => /Duplikat.*Alamat.*Stok.*Margin/i.test(s))
  );
  const hasMarginRemediation = UAT_TEST_CASES.some(
    (tc) =>
      tc.id === 'uat-d06' &&
      /Penanggulangan Margin/i.test(tc.title) &&
      tc.steps.some((s) => /Terapkan Penyesuaian Margin/i.test(s))
  );
  assert.equal(hasPhase1Order, true);
  assert.equal(hasMarginRemediation, true);
});

test('computeUatSummary and buildUatMarkdownReport accurately aggregate status counts and release readiness', () => {
  const session = createInitialUatSession('Rina QA');

  const initialSummary = computeUatSummary(session.records);
  assert.equal(initialSummary.total, UAT_TEST_CASES.length);
  assert.equal(initialSummary.pending, UAT_TEST_CASES.length);
  assert.equal(initialSummary.readyForRelease, false);

  for (const tc of UAT_TEST_CASES) {
    session.records[tc.id] = {
      status: 'PASS',
      notes: 'Lolos uji',
      evidenceRef: 'SCR-01',
    };
  }
  const allPassSummary = computeUatSummary(session.records);
  assert.equal(allPassSummary.passed, UAT_TEST_CASES.length);
  assert.equal(allPassSummary.passRatePercent, 100);
  assert.equal(allPassSummary.readyForRelease, true);

  // One failure blocks release readiness and appears in failed bugs section
  session.records['uat-d06'] = {
    status: 'FAIL',
    notes: 'Simulasi diskon belum tersimpan',
    evidenceRef: 'BUG-101',
  };
  const failSummary = computeUatSummary(session.records);
  assert.equal(failSummary.failed, 1);
  assert.equal(failSummary.p0Failed, 1);
  assert.equal(failSummary.readyForRelease, false);

  const md = buildUatMarkdownReport(session);
  assert.match(md, /Rina QA/);
  assert.match(md, /Daftar Temuan Gagal \/ Bug/);
  assert.match(md, /BUG-101/);
  assert.match(md, /BELUM FINAL/);
});
