import assert from 'node:assert/strict';
import test from 'node:test';
import {
  normalizeWhatsAppChatFormat,
  parseAiFormattedBlocks,
  parseAiInlineTokens,
} from './aiTextFormatter';

test('parseAiInlineTokens parses markdown bold, WhatsApp bold, and inline code accurately', () => {
  const tokens = parseAiInlineTokens(
    'Produk **Rak Bumbu** (`SKU-01`) harga *Rp 89.000* atau 2 * 3 pcs'
  );

  assert.deepEqual(tokens, [
    { type: 'text', value: 'Produk ' },
    { type: 'bold', value: 'Rak Bumbu' },
    { type: 'text', value: ' (' },
    { type: 'code', value: 'SKU-01' },
    { type: 'text', value: ') harga ' },
    { type: 'bold', value: 'Rp 89.000' },
    { type: 'text', value: ' atau 2 * 3 pcs' },
  ]);
});

test('parseAiFormattedBlocks separates headings, bullet lists, ordered lists, and paragraphs', () => {
  const blocks = parseAiFormattedBlocks(
    `### Ringkasan Profit

Berikut temuan utama:
- Omzet: **Rp 12.500.000**
- Margin bersih: **22.5%**

1. Naikkan harga SKU tipis
2. Pantau retur COD`
  );

  assert.equal(blocks.length, 4);
  assert.equal(blocks[0].type, 'heading');
  assert.equal(blocks[1].type, 'paragraph');
  assert.equal(blocks[2].type, 'bullet_list');
  assert.equal(blocks[3].type, 'ordered_list');
});

test('normalizeWhatsAppChatFormat converts markdown double asterisks and headings into WhatsApp single-star bold', () => {
  const normalized = normalizeWhatsAppChatFormat(
    `### Konfirmasi Pesanan\n\nHalo Kak, pesanan **Tas Kanvas** sudah kami catat.\n- Total: **Rp 149.000**`
  );

  assert.equal(
    normalized,
    `*Konfirmasi Pesanan*\n\nHalo Kak, pesanan *Tas Kanvas* sudah kami catat.\n- Total: *Rp 149.000*`
  );
});
