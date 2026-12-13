import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BEGINNER_GOLDEN_RULES,
  BEGINNER_PHASES_META,
  BEGINNER_START_TO_CLOSING_STEPS,
  calculateBeginnerChecklistProgress,
  calculateDailyScheduleProgress,
  DAILY_DROPSHIP_SCHEDULE_BLOCKS,
  EXTERNAL_DATA_ACQUISITION_GUIDES,
  getActiveDailyScheduleBlockId,
  PROVEN_RESEARCH_INSIGHTS,
} from './beginnerPlaybook';
import { NavPage } from '../types/domain';

const VALID_PAGES = new Set<NavPage>([
  'overview',
  'beginner-guide',
  'process-flowchart',
  'world',
  'orders',
  'payment-validation',
  'products',
  'suppliers',
  'research',
  'fulfillment',
  'customers',
  'channels',
  'marketing',
  'marketing-guide',
  'inbox',
  'integrations',
  'analytics',
  'finance',
  'team',
  'assistant',
  'achievements',
  'uat-checklist',
  'settings',
]);

test('beginner start-to-closing guide covers all 4 phases with unique IDs and valid NavPage targets', () => {
  const phaseIds = new Set(BEGINNER_PHASES_META.map((p) => p.id));
  const stepIds = new Set<string>();
  const checklistIds = new Set<string>();

  assert.equal(BEGINNER_START_TO_CLOSING_STEPS.length, 11);

  for (const step of BEGINNER_START_TO_CLOSING_STEPS) {
    assert.ok(phaseIds.has(step.phase), `Invalid phase ${step.phase}`);
    assert.ok(VALID_PAGES.has(step.targetPage), `Invalid targetPage ${step.targetPage}`);
    assert.ok(!stepIds.has(step.id), `Duplicate step id ${step.id}`);
    stepIds.add(step.id);

    assert.ok(step.howToExecute.length >= 2, `Missing instructions on ${step.id}`);
    assert.ok(step.completionChecklist.length >= 2, `Missing checklist on ${step.id}`);
    for (const chk of step.completionChecklist) {
      assert.ok(!checklistIds.has(chk.id), `Duplicate checklist id ${chk.id}`);
      checklistIds.add(chk.id);
    }
  }
});

test('daily dropshipping schedule blocks cover morning to night with valid targets and active hour lookup', () => {
  const taskIds = new Set<string>();
  assert.equal(DAILY_DROPSHIP_SCHEDULE_BLOCKS.length, 5);

  for (const block of DAILY_DROPSHIP_SCHEDULE_BLOCKS) {
    assert.ok(VALID_PAGES.has(block.targetPage), `Invalid targetPage ${block.targetPage}`);
    if (block.secondaryPage) {
      assert.ok(VALID_PAGES.has(block.secondaryPage), `Invalid secondaryPage ${block.secondaryPage}`);
    }
    assert.ok(block.tasks.length >= 3, `Expected >=3 tasks in ${block.id}`);
    for (const task of block.tasks) {
      assert.ok(!taskIds.has(task.id), `Duplicate task id ${task.id}`);
      taskIds.add(task.id);
    }
  }

  assert.equal(getActiveDailyScheduleBlockId(6), 'sched-pagi-1');
  assert.equal(getActiveDailyScheduleBlockId(9), 'sched-pagi-1');
  assert.equal(getActiveDailyScheduleBlockId(11), 'sched-pagi-2');
  assert.equal(getActiveDailyScheduleBlockId(14), 'sched-siang-cutoff');
  assert.equal(getActiveDailyScheduleBlockId(16), 'sched-sore-growth');
  assert.equal(getActiveDailyScheduleBlockId(20), 'sched-malam-closing');

  for (const rule of BEGINNER_GOLDEN_RULES) {
    assert.ok(VALID_PAGES.has(rule.relatedPage), `Invalid rule page ${rule.relatedPage}`);
  }
});

test('external data acquisition guides cover automated, semi-automated, and manual flows for both products and suppliers', () => {
  const ids = EXTERNAL_DATA_ACQUISITION_GUIDES.map((g) => g.id);
  assert.deepEqual(ids, ['PRODUK', 'SUPPLIER']);

  for (const group of EXTERNAL_DATA_ACQUISITION_GUIDES) {
    const modes = new Set(group.methods.map((m) => m.mode));
    assert.ok(modes.has('OTOMATIS'), `${group.id} missing OTOMATIS`);
    assert.ok(modes.has('SEMI_OTOMATIS'), `${group.id} missing SEMI_OTOMATIS`);
    assert.ok(modes.has('MANUAL'), `${group.id} missing MANUAL`);

    for (const method of group.methods) {
      assert.ok(VALID_PAGES.has(method.targetPage), `Invalid targetPage ${method.targetPage}`);
      assert.ok(method.steps.length >= 3, `Expected >=3 steps on ${method.id}`);
    }
  }
});

test('proven field research insights cover real-world product and supplier sourcing methods', () => {
  const ids = PROVEN_RESEARCH_INSIGHTS.map((g) => g.id);
  assert.deepEqual(ids, ['PRODUK', 'SUPPLIER']);

  const methodIds = new Set<string>();
  for (const group of PROVEN_RESEARCH_INSIGHTS) {
    assert.equal(group.methods.length, 4);
    for (const method of group.methods) {
      assert.ok(!methodIds.has(method.id), `Duplicate insight id ${method.id}`);
      methodIds.add(method.id);
      assert.ok(method.howToFind.length >= 3, `Missing howToFind on ${method.id}`);
      assert.ok(method.whatDataToCollect.length >= 3, `Missing whatDataToCollect on ${method.id}`);
      assert.ok(method.decisionRule.length > 10, `Missing decisionRule on ${method.id}`);
    }
  }
});

test('progress helpers compute completion counts and percentages accurately', () => {
  const stepProgress = calculateBeginnerChecklistProgress(BEGINNER_START_TO_CLOSING_STEPS, {
    'chk-01-a': true,
    'chk-01-b': true,
  });
  assert.equal(stepProgress.completedCount, 2);
  assert.equal(stepProgress.totalCount, 22);
  assert.equal(stepProgress.percent, 9);

  const dailyProgress = calculateDailyScheduleProgress(DAILY_DROPSHIP_SCHEDULE_BLOCKS, {
    'daily-01': true,
    'daily-02': true,
    'daily-03': true,
  });
  assert.equal(dailyProgress.completedCount, 3);
  assert.equal(dailyProgress.totalCount, 15);
  assert.equal(dailyProgress.percent, 20);
});
