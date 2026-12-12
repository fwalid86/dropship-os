import test from 'node:test';
import assert from 'node:assert/strict';
import { parseMarketplaceOrderCsv } from './csvOrderImport';

test('parseMarketplaceOrderCsv detects Shopee export with quoted commas, COD method, and shipping fee', () => {
  const csv = [
    'No. Pesanan,Nama Penerima,No. Telepon,Alamat Pengiriman,Kota/Kabupaten,Nomor Referensi SKU,Nama Produk,Jumlah,Perkiraan Ongkos Kirim,Metode Pembayaran,Opsi Pengiriman',
    '261212ABC,Rina Marlina,081299887766,"Jl. Melati No. 5, Kebayoran Baru",Jakarta Selatan,AERO-BLK,TWS Aero Earbuds Pro,2,"Rp 22.000",COD (Bayar di Tempat),J&T Express',
    '261212DEF,Dedi Kurniawan,085611223344,Jl. Asia Afrika No. 12,Bandung,AIR-WHT,Humidifier Aroma Zen,1,14000,ShopeePay / Escrow,SiCepat REG',
  ].join('\n');

  const res = parseMarketplaceOrderCsv(csv);
  assert.equal(res.detectedFormat, 'SHOPEE');
  assert.equal(res.rows.length, 2);
  assert.equal(res.rows[0].customerName, 'Rina Marlina');
  assert.equal(res.rows[0].paymentMethod, 'COD');
  assert.equal(res.rows[0].paymentStatus, 'UNPAID');
  assert.equal(res.rows[0].shippingFeeCharged, 22000);
  assert.equal(res.rows[0].quantity, 2);
  assert.equal(res.rows[0].channelType, 'Shopee');

  assert.equal(res.rows[1].paymentMethod, 'QRIS_EWALLET');
  assert.equal(res.rows[1].shippingFeeCharged, 14000);
});

test('parseMarketplaceOrderCsv supports Tokopedia semicolon format and fallback 4-column CSV', () => {
  const tokped = [
    'Nomor Invoice;Nama Pembeli;No. Telepon;Alamat Pengiriman;Nomor Referensi SKU;Jumlah;Biaya Pengiriman;Kurir',
    'INV/2026/001;Siti Aminah;081344556677;Jl. Pemuda No 10, Surabaya;LED-01;3;18500;JNE REG',
  ].join('\n');
  const res1 = parseMarketplaceOrderCsv(tokped);
  assert.equal(res1.detectedFormat, 'TOKOPEDIA');
  assert.equal(res1.rows[0].channelType, 'Tokopedia');
  assert.equal(res1.rows[0].paymentMethod, 'MARKETPLACE_ESCROW');
  assert.equal(res1.rows[0].paymentStatus, 'PAID');
  assert.equal(res1.rows[0].shippingFeeCharged, 18500);

  const legacy = 'Andi Wijaya,SKU-1,2,Bandung';
  const res2 = parseMarketplaceOrderCsv(legacy);
  assert.equal(res2.rows.length, 1);
  assert.equal(res2.rows[0].customerName, 'Andi Wijaya');
  assert.equal(res2.rows[0].quantity, 2);
});
