import { ChannelType, OrderPaymentMethod, PaymentStatus } from '../types/domain';

export type CsvFormatPreset = 'AUTO' | 'SHOPEE' | 'TOKOPEDIA' | 'TIKTOK_SHOP' | 'STANDARD';

export interface ParsedCsvOrderRow {
  rowIndex: number;
  sourceFormat: Exclude<CsvFormatPreset, 'AUTO'>;
  externalOrderRef?: string;
  customerName: string;
  customerPhone: string;
  shippingAddress: string;
  city: string;
  skuHint: string;
  productNameHint: string;
  quantity: number;
  shippingFeeCharged: number;
  discount: number;
  customUnitPrice?: number;
  paymentMethod: OrderPaymentMethod;
  paymentStatus: PaymentStatus;
  channelType: ChannelType;
  shippingProvider: string;
  notes: string;
}

export interface CsvImportParseResult {
  detectedFormat: Exclude<CsvFormatPreset, 'AUTO'>;
  rows: ParsedCsvOrderRow[];
  skippedRows: Array<{ rowIndex: number; reason: string }>;
}

function splitCsvLine(line: string, delimiter: ',' | ';' | '\t'): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result.map((col) => col.replace(/^"|"$/g, '').trim());
}

function detectDelimiter(headerLine: string): ',' | ';' | '\t' {
  const commas = (headerLine.match(/,/g) || []).length;
  const semis = (headerLine.match(/;/g) || []).length;
  const tabs = (headerLine.match(/\t/g) || []).length;
  if (tabs >= commas && tabs >= semis && tabs > 0) return '\t';
  if (semis > commas) return ';';
  return ',';
}

function parseRupiahNumber(raw: string | undefined, fallback = 0): number {
  if (!raw) return fallback;
  const cleaned = raw.replace(/Rp\.?/gi, '').replace(/\s+/g, '').trim();
  if (!cleaned) return fallback;
  // Handle Indonesian thousand dot format like 150.000 or 150.000,00
  if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(cleaned)) {
    const normalized = cleaned.replace(/\./g, '').replace(',', '.');
    const n = Number(normalized);
    return Number.isFinite(n) ? Math.round(n) : fallback;
  }
  const stripped = cleaned.replace(/[^\d.-]/g, '');
  const n = Number(stripped);
  return Number.isFinite(n) ? Math.round(n) : fallback;
}

export function inferPaymentMethodFromCsv(
  rawMethod: string | undefined,
  channelType: ChannelType
): { paymentMethod: OrderPaymentMethod; paymentStatus: PaymentStatus } {
  const lower = (rawMethod || '').toLowerCase();
  if (lower.includes('cod') || lower.includes('bayar di tempat') || lower.includes('cash on delivery')) {
    return { paymentMethod: 'COD', paymentStatus: 'UNPAID' };
  }
  if (lower.includes('qris') || lower.includes('gopay') || lower.includes('ovo') || lower.includes('dana') || lower.includes('shopeepay')) {
    return { paymentMethod: 'QRIS_EWALLET', paymentStatus: 'PENDING' };
  }
  if (lower.includes('va') || lower.includes('virtual account')) {
    return { paymentMethod: 'VIRTUAL_ACCOUNT', paymentStatus: 'PENDING' };
  }
  if (lower.includes('transfer') || lower.includes('bca') || lower.includes('mandiri') || lower.includes('bri')) {
    return { paymentMethod: 'TRANSFER_BANK', paymentStatus: 'PENDING' };
  }
  if (
    channelType === 'Shopee' ||
    channelType === 'Tokopedia' ||
    channelType === 'TikTok Shop' ||
    channelType === 'Lazada' ||
    lower.includes('escrow') ||
    lower.includes('saldo') ||
    lower.includes('marketplace')
  ) {
    return { paymentMethod: 'MARKETPLACE_ESCROW', paymentStatus: 'PAID' };
  }
  return { paymentMethod: 'TRANSFER_BANK', paymentStatus: 'PENDING' };
}

function inferChannelFromFormat(
  format: Exclude<CsvFormatPreset, 'AUTO'>,
  rawChannel?: string
): ChannelType {
  const lower = (rawChannel || '').toLowerCase();
  if (lower.includes('shopee')) return 'Shopee';
  if (lower.includes('tokopedia')) return 'Tokopedia';
  if (lower.includes('tiktok')) return 'TikTok Shop';
  if (lower.includes('lazada')) return 'Lazada';
  if (lower.includes('whatsapp') || lower === 'wa') return 'WhatsApp';
  if (lower.includes('web')) return 'Website';
  if (format === 'SHOPEE') return 'Shopee';
  if (format === 'TOKOPEDIA') return 'Tokopedia';
  if (format === 'TIKTOK_SHOP') return 'TikTok Shop';
  return 'Shopee';
}

export function detectCsvFormat(headers: string[]): Exclude<CsvFormatPreset, 'AUTO'> {
  const joined = headers.map((h) => h.toLowerCase()).join('|');
  if (
    joined.includes('nomor invoice') ||
    (joined.includes('nama pembeli') && joined.includes('biaya pengiriman'))
  ) {
    return 'TOKOPEDIA';
  }
  if (
    joined.includes('no. pesanan') ||
    joined.includes('nama penerima') ||
    joined.includes('opsi pengiriman') ||
    joined.includes('perkiraan ongkos kirim') ||
    joined.includes('nomor referensi sku')
  ) {
    return 'SHOPEE';
  }
  if (
    joined.includes('order id') ||
    joined.includes('seller sku') ||
    joined.includes('recipient') ||
    joined.includes('shipping fee') ||
    joined.includes('payment method')
  ) {
    return 'TIKTOK_SHOP';
  }
  return 'STANDARD';
}

function findColumnIndex(headers: string[], candidates: string[]): number {
  const normalized = headers.map((h) => h.toLowerCase().replace(/\s+/g, ' ').trim());
  for (const cand of candidates) {
    const idx = normalized.findIndex((h) => h === cand || h.includes(cand));
    if (idx !== -1) return idx;
  }
  return -1;
}

export function parseMarketplaceOrderCsv(
  rawText: string,
  preset: CsvFormatPreset = 'AUTO'
): CsvImportParseResult {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) {
    return { detectedFormat: 'STANDARD', rows: [], skippedRows: [] };
  }

  const delimiter = detectDelimiter(lines[0]);
  const firstCols = splitCsvLine(lines[0], delimiter);
  const firstLower = firstCols.join('|').toLowerCase();
  const hasHeader =
    firstLower.includes('nama pembeli') ||
    firstLower.includes('nama penerima') ||
    firstLower.includes('no. pesanan') ||
    firstLower.includes('nomor invoice') ||
    firstLower.includes('nomor referensi sku') ||
    firstLower.includes('seller sku') ||
    firstLower.includes('alamat pengiriman') ||
    firstLower.includes('recipient') ||
    firstLower.includes('customer') ||
    firstLower.includes('order id') ||
    firstLower.includes('jumlah') ||
    firstLower.includes('quantity') ||
    firstLower.includes('metode pembayaran') ||
    (firstCols.some((c) => c.trim().toLowerCase() === 'sku') &&
      firstCols.some((c) => c.trim().toLowerCase().includes('nama')));

  const detectedFormat: Exclude<CsvFormatPreset, 'AUTO'> =
    preset !== 'AUTO' ? preset : hasHeader ? detectCsvFormat(firstCols) : 'STANDARD';

  const dataLines = hasHeader ? lines.slice(1) : lines;
  const rows: ParsedCsvOrderRow[] = [];
  const skippedRows: Array<{ rowIndex: number; reason: string }> = [];

  if (!hasHeader) {
    // Backward-compatible positional format: Nama, SKU, Qty, Alamat, [MetodeBayar], [Ongkir], [NoHP], [Kurir]
    dataLines.forEach((line, idx) => {
      const cols = splitCsvLine(line, delimiter);
      const customerName = cols[0] || '';
      if (!customerName) {
        skippedRows.push({ rowIndex: idx + 1, reason: 'Nama pembeli kosong' });
        return;
      }
      const skuHint = cols[1] || '';
      const qty = Math.max(1, parseRupiahNumber(cols[2], 1));
      const shippingAddress = cols[3] || 'Alamat Indonesia';
      const channelType = inferChannelFromFormat('STANDARD', cols[8]);
      const { paymentMethod, paymentStatus } = inferPaymentMethodFromCsv(cols[4], channelType);
      const shippingFeeCharged = parseRupiahNumber(cols[5], 15000);
      const customerPhone = cols[6] || '';
      const shippingProvider = cols[7] || 'JNE Reguler';

      rows.push({
        rowIndex: idx + 1,
        sourceFormat: 'STANDARD',
        customerName,
        customerPhone,
        shippingAddress,
        city: extractCityHintFromAddress(shippingAddress),
        skuHint,
        productNameHint: skuHint,
        quantity: qty,
        shippingFeeCharged,
        discount: 0,
        paymentMethod,
        paymentStatus,
        channelType,
        shippingProvider,
        notes: 'Impor CSV',
      });
    });

    return { detectedFormat, rows, skippedRows };
  }

  const colMap = {
    orderRef: findColumnIndex(firstCols, ['no. pesanan', 'nomor invoice', 'order id', 'order number']),
    customerName: findColumnIndex(firstCols, ['nama penerima', 'nama pembeli', 'recipient', 'customer name', 'nama']),
    customerPhone: findColumnIndex(firstCols, ['no. telepon', 'telepon', 'phone', 'no hp', 'whatsapp']),
    address: findColumnIndex(firstCols, ['alamat pengiriman', 'alamat', 'detail address', 'shipping address']),
    city: findColumnIndex(firstCols, ['kota/kabupaten', 'kota', 'city']),
    sku: findColumnIndex(firstCols, ['nomor referensi sku', 'seller sku', 'sku induk', 'sku']),
    productName: findColumnIndex(firstCols, ['nama produk', 'product name', 'produk']),
    qty: findColumnIndex(firstCols, ['jumlah', 'quantity', 'qty']),
    shippingFee: findColumnIndex(firstCols, [
      'perkiraan ongkos kirim',
      'ongkos kirim dibayar oleh pembeli',
      'biaya pengiriman',
      'shipping fee',
      'ongkir',
    ]),
    discount: findColumnIndex(firstCols, ['diskon', 'voucher', 'discount']),
    unitPrice: findColumnIndex(firstCols, ['harga setelah diskon', 'harga produk', 'unit price', 'harga']),
    paymentMethod: findColumnIndex(firstCols, ['metode pembayaran', 'payment method', 'metode bayar']),
    channel: findColumnIndex(firstCols, ['kanal', 'channel', 'sumber', 'marketplace']),
    courier: findColumnIndex(firstCols, ['opsi pengiriman', 'kurir', 'shipping provider', 'ekspedisi']),
    notes: findColumnIndex(firstCols, ['catatan dari pembeli', 'catatan', 'buyer note', 'notes']),
  };

  dataLines.forEach((line, idx) => {
    const cols = splitCsvLine(line, delimiter);
    const rowNumber = idx + 2;
    const customerName = colMap.customerName >= 0 ? cols[colMap.customerName] || '' : cols[0] || '';
    const skuHint = colMap.sku >= 0 ? cols[colMap.sku] || '' : '';
    const productNameHint = colMap.productName >= 0 ? cols[colMap.productName] || '' : '';

    if (!customerName && !skuHint && !productNameHint) {
      skippedRows.push({ rowIndex: rowNumber, reason: 'Baris tidak memiliki nama pembeli ataupun SKU/produk' });
      return;
    }

    const rawChannel = colMap.channel >= 0 ? cols[colMap.channel] : undefined;
    const channelType = inferChannelFromFormat(detectedFormat, rawChannel);
    const rawPay = colMap.paymentMethod >= 0 ? cols[colMap.paymentMethod] : undefined;
    const { paymentMethod, paymentStatus } = inferPaymentMethodFromCsv(rawPay, channelType);

    const shippingAddress =
      (colMap.address >= 0 ? cols[colMap.address] : '') ||
      (colMap.city >= 0 ? cols[colMap.city] : '') ||
      'Alamat Indonesia';
    const city =
      (colMap.city >= 0 ? cols[colMap.city] : '') ||
      extractCityHintFromAddress(shippingAddress);

    const qty = Math.max(1, parseRupiahNumber(colMap.qty >= 0 ? cols[colMap.qty] : '1', 1));
    const shippingFeeCharged = parseRupiahNumber(
      colMap.shippingFee >= 0 ? cols[colMap.shippingFee] : '15000',
      15000
    );
    const discount = parseRupiahNumber(colMap.discount >= 0 ? cols[colMap.discount] : '0', 0);
    const unitPriceRaw = colMap.unitPrice >= 0 ? parseRupiahNumber(cols[colMap.unitPrice], 0) : 0;

    rows.push({
      rowIndex: rowNumber,
      sourceFormat: detectedFormat,
      externalOrderRef: colMap.orderRef >= 0 ? cols[colMap.orderRef] : undefined,
      customerName: customerName || `Pembeli #${rowNumber}`,
      customerPhone: colMap.customerPhone >= 0 ? cols[colMap.customerPhone] || '' : '',
      shippingAddress,
      city,
      skuHint,
      productNameHint,
      quantity: qty,
      shippingFeeCharged,
      discount,
      customUnitPrice: unitPriceRaw > 0 ? unitPriceRaw : undefined,
      paymentMethod,
      paymentStatus,
      channelType,
      shippingProvider:
        (colMap.courier >= 0 ? cols[colMap.courier] : '') || 'JNE Reguler',
      notes:
        (colMap.notes >= 0 ? cols[colMap.notes] : '') ||
        `Impor CSV ${detectedFormat}`,
    });
  });

  return { detectedFormat, rows, skippedRows };
}

function extractCityHintFromAddress(address: string): string {
  const knownCities = [
    'Jakarta Selatan',
    'Jakarta Timur',
    'Jakarta Barat',
    'Jakarta Pusat',
    'Jakarta Utara',
    'Jakarta',
    'Bandung',
    'Bekasi',
    'Bogor',
    'Depok',
    'Tangerang Selatan',
    'Tangerang',
    'Semarang',
    'Surabaya',
    'Yogyakarta',
    'Solo',
    'Malang',
    'Denpasar',
    'Medan',
    'Palembang',
    'Makassar',
    'Balikpapan',
  ];
  const lower = address.toLowerCase();
  const hit = knownCities.find((c) => lower.includes(c.toLowerCase()));
  return hit || 'Jakarta Selatan';
}
