import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildLogisticsCorridors,
  classifyOrderCorridorCategory,
  getIndonesiaCityCoords,
  MAP_VIEWBOX,
  projectIndonesiaCoord,
} from './logisticsMap';
import { createSeedData } from '../data/seedData';

test('projectIndonesiaCoord keeps Sumatra and Papua ordered west-to-east inside viewport', () => {
  const medan = getIndonesiaCityCoords('Medan');
  const jakarta = getIndonesiaCityCoords('Jakarta Selatan');
  const makassar = getIndonesiaCityCoords('Makassar');
  const jayapura = getIndonesiaCityCoords('Jayapura');

  const pMedan = projectIndonesiaCoord(medan.lat, medan.lon);
  const pJakarta = projectIndonesiaCoord(jakarta.lat, jakarta.lon);
  const pMakassar = projectIndonesiaCoord(makassar.lat, makassar.lon);
  const pJayapura = projectIndonesiaCoord(jayapura.lat, jayapura.lon);

  assert.ok(pMedan.x < pJakarta.x && pJakarta.x < pMakassar.x && pMakassar.x < pJayapura.x);
  assert.ok(pMedan.y < pJakarta.y); // Medan is north of Jakarta
  assert.ok(pMedan.x >= 0 && pJayapura.x <= MAP_VIEWBOX.width);
  assert.ok(pMedan.y >= 0 && pJakarta.y <= MAP_VIEWBOX.height);
});

test('classifyOrderCorridorCategory maps statuses into actionable route categories', () => {
  assert.equal(classifyOrderCorridorCategory('SHIPPED'), 'SHIPPED');
  assert.equal(classifyOrderCorridorCategory('FAILED DELIVERY'), 'ISSUE');
  assert.equal(classifyOrderCorridorCategory('RETURNED'), 'ISSUE');
  assert.equal(classifyOrderCorridorCategory('NEW'), 'QUEUE');
  assert.equal(classifyOrderCorridorCategory('READY TO SHIP'), 'QUEUE');
  assert.equal(classifyOrderCorridorCategory('COMPLETED'), 'COMPLETED');
});

test('buildLogisticsCorridors aggregates seed orders into corridors, destination nodes, and courier stats', () => {
  const seed = createSeedData();
  const bizOrders = seed.orders.filter((o) => o.businessId === seed.activeBusinessId);
  const bizSuppliers = seed.suppliers.filter((s) => s.businessId === seed.activeBusinessId);
  const bizCustomers = seed.customers.filter((c) => c.businessId === seed.activeBusinessId);

  const all = buildLogisticsCorridors(bizOrders, bizSuppliers, 'ALL', bizCustomers);
  assert.ok(all.corridors.length > 0);
  assert.ok(all.destinationNodes.length > 5);
  assert.equal(all.supplierHubs.length, bizSuppliers.length);
  assert.ok(all.courierStats.length > 0);

  const shippedOnly = buildLogisticsCorridors(bizOrders, bizSuppliers, 'SHIPPED', bizCustomers);
  assert.ok(shippedOnly.corridors.every((c) => c.shippedCount > 0));

  const singleHub = buildLogisticsCorridors(bizOrders, bizSuppliers, 'ALL', bizCustomers, 'sup-3');
  assert.ok(singleHub.corridors.length > 0);
  assert.ok(singleHub.corridors.every((c) => c.supplierId === 'sup-3'));
  assert.ok(singleHub.corridors.length < all.corridors.length);
});
