import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildGosomQueryPackage,
  convertGosomLeadToCandidate,
  normalizeIndonesianPhone,
  parseGosomMapsOutput,
  sanitizeExternalHttpUrl,
} from './gosomMapsImporter';

test('normalizeIndonesianPhone converts +62 and 08 prefixes cleanly', () => {
  assert.deepEqual(normalizeIndonesianPhone('0812-3456-7890'), {
    whatsapp: '6281234567890',
    isMobileWhatsapp: true,
  });
  assert.deepEqual(normalizeIndonesianPhone('+62 857 1122 3344'), {
    whatsapp: '6285711223344',
    isMobileWhatsapp: true,
  });
  assert.deepEqual(normalizeIndonesianPhone('(022) 5401234'), {
    whatsapp: '62225401234',
    isMobileWhatsapp: false,
  });
});

test('sanitizeExternalHttpUrl blocks javascript and data schemes', () => {
  assert.equal(sanitizeExternalHttpUrl('https://pabriktas.co.id'), 'https://pabriktas.co.id/');
  assert.equal(sanitizeExternalHttpUrl('javascript:alert(1)'), undefined);
  assert.equal(sanitizeExternalHttpUrl('data:text/html,<script>'), undefined);
});

test('parseGosomMapsOutput parses JSONL from gosom -json and scores first-hand factory leads higher than retail', () => {
  const jsonl = [
    JSON.stringify({
      place_id: 'ChIJ-pabrik-1',
      title: 'Pabrik & Konveksi Tas Kanvas Mandiri',
      category: 'Garment manufacturer',
      address: 'Jl. Industri Cibaduyut No. 45, Bandung, Jawa Barat',
      phone: '0812-8899-0011',
      website: 'https://pabriktas.co.id',
      emails: ['sales@pabriktas.co.id'],
      review_rating: 4.8,
      review_count: 140,
      link: 'https://www.google.com/maps/place/1',
    }),
    JSON.stringify({
      place_id: 'ChIJ-retail-2',
      title: 'Toko Eceran Aksesoris',
      category: 'Retail store',
      address: 'Jl. Raya Malang',
      phone: '',
      review_rating: 3.2,
      review_count: 3,
    }),
  ].join('\n');

  const parsed = parseGosomMapsOutput(jsonl);
  assert.equal(parsed.format, 'JSONL');
  assert.equal(parsed.leads.length, 2);

  const top = parsed.leads[0];
  assert.equal(top.title, 'Pabrik & Konveksi Tas Kanvas Mandiri');
  assert.equal(top.city, 'Bandung');
  assert.equal(top.whatsapp, '6281288990011');
  assert.equal(top.isHubCity, true);
  assert.equal(top.inferredSource, 'Pabrik / Konveksi');
  assert.ok(top.firstHandFitScore >= 75);

  const candidate = convertGosomLeadToCandidate(top);
  assert.equal(candidate.checklist.locatedInProductionHub, true);
  assert.equal(candidate.whatsapp, '6281288990011');
  assert.equal(candidate.googleRating, 4.8);
});

test('parseGosomMapsOutput parses gosom CSV export and deduplicates identical business+city entries', () => {
  const csv = [
    'input_id,link,title,category,address,phone,website,emails,review_rating,review_count,place_id',
    'q1,https://maps.google.com/?cid=1,"Distributor Plastik Surya","Wholesaler","Kawasan Pergudangan Margomulyo, Surabaya","+62 813-3344-5566",https://suryaplastik.id,info@suryaplastik.id,4.6,64,pid-1',
    'q2,https://maps.google.com/?cid=1,"Distributor Plastik Surya","Wholesaler","Margomulyo, Surabaya","+62 813-3344-5566",https://suryaplastik.id,info@suryaplastik.id,4.6,64,pid-1',
  ].join('\n');

  const parsed = parseGosomMapsOutput(csv);
  assert.equal(parsed.format, 'CSV');
  assert.equal(parsed.leads.length, 1);
  assert.equal(parsed.skippedRows, 1);
  assert.equal(parsed.leads[0].city, 'Surabaya');
  assert.equal(parsed.leads[0].inferredSource, 'Distributor Utama');
});

test('buildGosomQueryPackage creates Indonesian factory/distributor queries and Docker CLI command', () => {
  const pkg = buildGosomQueryPackage({
    nicheKeyword: 'hijab voal',
    cities: ['Bandung', 'Solo'],
    extractEmails: true,
    depth: 5,
  });

  assert.equal(pkg.queries.length, 6);
  assert.ok(pkg.queries.includes('pabrik hijab voal Bandung'));
  assert.ok(pkg.queries.includes('konveksi hijab voal Solo'));
  assert.ok(pkg.dockerCommand.includes('gosom/google-maps-scraper'));
  assert.ok(pkg.dockerCommand.includes('-email'));
  assert.ok(pkg.dockerCommand.includes('-lang id'));
});
