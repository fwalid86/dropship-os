import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildNewBusinessUnit,
  buildStarterChannelsForBusiness,
  generateBusinessSlugId,
  validateBusinessUnitInput,
} from './businessUnit';
import type { Business } from '../types/domain';

const existing: Business[] = [
  {
    id: 'biz-nusantara',
    name: 'Nusantara Living Co.',
    legalName: 'PT Nusantara Niaga Digital',
    city: 'Jakarta Selatan',
    currency: 'IDR',
    timezone: 'Asia/Jakarta',
    locale: 'id-ID',
    taxRatePercent: 0.5,
    defaultAdAllocationPercent: 8,
    createdAt: '2026-01-01T00:00:00.000Z',
  },
];

test('validateBusinessUnitInput catches empty fields, out-of-range numbers, and duplicate names', () => {
  const emptyErrs = validateBusinessUnitInput(
    { name: ' ', city: '', taxRatePercent: 0.5, defaultAdAllocationPercent: 8 },
    existing
  );
  assert.ok(emptyErrs.name);
  assert.ok(emptyErrs.city);

  const dupErrs = validateBusinessUnitInput(
    { name: 'nusantara living co.', city: 'Surabaya', taxRatePercent: 150, defaultAdAllocationPercent: -1 },
    existing
  );
  assert.equal(dupErrs.name, 'Nama unit bisnis sudah terdaftar.');
  assert.ok(dupErrs.taxRatePercent);
  assert.ok(dupErrs.defaultAdAllocationPercent);

  const validErrs = validateBusinessUnitInput(
    { name: 'Surya Elektro ID', city: 'Surabaya', taxRatePercent: 0.5, defaultAdAllocationPercent: 10 },
    existing
  );
  assert.deepEqual(validErrs, {});
});

test('generateBusinessSlugId creates unique slug IDs and avoids collisions', () => {
  assert.equal(generateBusinessSlugId('Surya Elektro ID', existing), 'biz-surya-elektro-id');
  const collision: Business[] = [
    ...existing,
    { ...existing[0], id: 'biz-surya-elektro-id', name: 'Surya Elektro ID' },
  ];
  assert.equal(generateBusinessSlugId('Surya Elektro ID', collision), 'biz-surya-elektro-id-2');
});

test('buildNewBusinessUnit and buildStarterChannelsForBusiness create ready-to-use business and channels', () => {
  const now = '2026-12-12T10:00:00.000Z';
  const biz = buildNewBusinessUnit(
    {
      name: '  Surya Elektro ID  ',
      legalName: '',
      city: '  Surabaya ',
      taxRatePercent: 0.5,
      defaultAdAllocationPercent: 12,
    },
    existing,
    now
  );

  assert.equal(biz.id, 'biz-surya-elektro-id');
  assert.equal(biz.name, 'Surya Elektro ID');
  assert.equal(biz.legalName, 'Surya Elektro ID');
  assert.equal(biz.city, 'Surabaya');
  assert.equal(biz.currency, 'IDR');
  assert.equal(biz.timezone, 'Asia/Jakarta');
  assert.equal(biz.createdAt, now);

  const channels = buildStarterChannelsForBusiness(biz, now);
  assert.equal(channels.length, 6);
  assert.ok(channels.every((ch) => ch.businessId === biz.id));
  assert.ok(channels.some((ch) => ch.type === 'Manual Sales' && ch.connectionStatus === 'DEMO_CONNECTED'));
});
