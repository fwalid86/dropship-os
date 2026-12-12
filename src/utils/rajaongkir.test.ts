import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateOrderWeightGrams,
  computeSandboxRajaOngkirRates,
  evaluateShippingFeeMarginGap,
  findRajaOngkirCity,
  getBillingWeightKg,
  inferCourierCodeFromProvider,
} from './rajaongkir';
import type { Product } from '../types/domain';

test('findRajaOngkirCity resolves Indonesian cities and aliases accurately', () => {
  assert.equal(findRajaOngkirCity('Jl. Kemang, Jakarta Selatan').cityName, 'Jakarta Selatan');
  assert.equal(findRajaOngkirCity('Bandung, Jawa Barat').cityName, 'Bandung');
  assert.equal(findRajaOngkirCity('Sleman Jogja').cityName, 'Yogyakarta');
  assert.equal(findRajaOngkirCity('Surabaya').cityName, 'Surabaya');
});

test('getBillingWeightKg rounds fractional kilograms up with 1kg minimum', () => {
  assert.equal(getBillingWeightKg(350), 1);
  assert.equal(getBillingWeightKg(1000), 1);
  assert.equal(getBillingWeightKg(1200), 2);
  assert.equal(getBillingWeightKg(2500), 3);
});

test('calculateOrderWeightGrams sums catalog product weights', () => {
  const products = [
    { id: 'p1', weightGrams: 650 },
    { id: 'p2', weightGrams: 400 },
  ] as unknown as Product[];
  const total = calculateOrderWeightGrams(
    [
      { productId: 'p1', quantity: 2 },
      { productId: 'p2', quantity: 1 },
    ],
    products
  );
  assert.equal(total, 1700);
});

test('computeSandboxRajaOngkirRates scales by weight and distance and filters courier', () => {
  const jneLight = computeSandboxRajaOngkirRates({
    originCityId: '23', // Bandung
    destinationCityId: '153', // Jakarta Selatan
    weightGrams: 800,
    courierCode: 'jne',
  });
  assert.ok(jneLight.length >= 2);
  assert.ok(jneLight.every((r) => r.courierCode === 'jne'));

  const jneHeavy = computeSandboxRajaOngkirRates({
    originCityId: '23',
    destinationCityId: '254', // Makassar
    weightGrams: 2400,
    courierCode: 'jne',
  });
  const regLight = jneLight.find((r) => r.service === 'REG')!;
  const regHeavy = jneHeavy.find((r) => r.service === 'REG')!;
  assert.ok(regHeavy.cost > regLight.cost);
});

test('inferCourierCodeFromProvider maps Indonesian courier labels', () => {
  assert.equal(inferCourierCodeFromProvider('SiCepat BEST'), 'sicepat');
  assert.equal(inferCourierCodeFromProvider('J&T Express EZ'), 'jnt');
  assert.equal(inferCourierCodeFromProvider('Anteraja REG'), 'anteraja');
  assert.equal(inferCourierCodeFromProvider('JNE Reguler'), 'jne');
});

test('evaluateShippingFeeMarginGap flags undercharged shipping', () => {
  const under = evaluateShippingFeeMarginGap(10_000, 18_000);
  assert.equal(under.isUndercharged, true);
  assert.equal(under.shortfallAmount, 8_000);

  const exact = evaluateShippingFeeMarginGap(18_000, 18_000);
  assert.equal(exact.isUndercharged, false);
  assert.equal(exact.shortfallAmount, 0);
});
