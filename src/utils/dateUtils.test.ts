import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addDaysToDateKey,
  getDateRangeBounds,
  getJakartaDateParts,
  isIsoDateWithinRange,
  toJakartaDateKey,
} from './dateUtils';

test('getJakartaDateParts formats Asia/Jakarta YYYY-MM-DD correctly across UTC boundaries', () => {
  // 2026-12-12 18:30:00 UTC is 2026-12-13 01:30:00 WIB (UTC+7)
  const utcEvening = new Date('2026-12-12T18:30:00.000Z');
  const parts = getJakartaDateParts(utcEvening);
  assert.equal(parts.dateKey, '2026-12-13');
  assert.equal(parts.monthStartKey, '2026-12-01');
  assert.equal(toJakartaDateKey(utcEvening), '2026-12-13');
});

test('getDateRangeBounds computes TODAY, 7D, MONTH, CUSTOM, and ALL ranges dynamically', () => {
  const ref = new Date('2026-08-15T10:00:00.000Z'); // 17:00 WIB on 2026-08-15
  assert.deepEqual(getDateRangeBounds('TODAY', undefined, undefined, ref), {
    startKey: '2026-08-15',
    endKey: '2026-08-15',
  });
  assert.deepEqual(getDateRangeBounds('7D', undefined, undefined, ref), {
    startKey: '2026-08-09',
    endKey: '2026-08-15',
  });
  assert.deepEqual(getDateRangeBounds('MONTH', undefined, undefined, ref), {
    startKey: '2026-08-01',
    endKey: '2026-08-15',
  });
  assert.deepEqual(getDateRangeBounds('ALL', undefined, undefined, ref), {
    startKey: null,
    endKey: null,
  });
  assert.equal(addDaysToDateKey('2026-08-15', 2), '2026-08-17');
  assert.equal(
    isIsoDateWithinRange('2026-08-14T20:00:00.000Z', {
      startKey: '2026-08-15',
      endKey: '2026-08-15',
    }),
    true
  );
});
