import {
  AiAgentDetectedIntent,
  AiChatAgentConfig,
  CommunicationPartyType,
  ConversationAgentSession,
  ConversationMessage,
  Customer,
  Order,
  OrderPaymentMethod,
  Product,
  ProductVariant,
  Supplier,
} from '../types/domain';
import { formatIDR, ORDER_STATUS_META } from './formatters';

export const DEFAULT_AI_CHAT_AGENT_CONFIG: AiChatAgentConfig = {
  enabled: true,
  autoReplyCustomer: true,
  autoReplySupplier: true,
  autoProcessPaymentClaim: true,
  autoParseSupplierStock: true,
  autoApplyCodConfirm: true,
  autoExtractTrackingNumber: true,
  autoCheckSupplierStockOnInquiry: true,
  autoCreateOrderOnConfirm: true,
  preferredEngine: 'AUTO',
  disabledConversationIds: [],
};

export type SupplierStockParseOutcome = 'NONE' | 'READY' | 'EMPTY' | 'PARTIAL';

export interface ExtractedOrderDraft {
  productId: string;
  productName: string;
  variantId: string;
  variantName: string;
  supplierId: string;
  supplierName: string;
  quantity: number;
  recipientName?: string;
  shippingAddress?: string;
  shippingProvider?: string;
  paymentMethod?: OrderPaymentMethod;
}

export interface AiChatClassificationResult {
  detectedIntent: AiAgentDetectedIntent;
  confidence: number;
  summary: string;
  markPaymentClaimPendingAdmin: boolean;
  paymentClaimNote?: string;
  markCodReady: boolean;
  supplierStockOutcome: SupplierStockParseOutcome;
  supplierAvailableQty?: number;
  extractedTrackingNumber?: string;
  markPoConfirmed: boolean;
  requiresAdminConfirm: boolean;
  suggestedAutoReply: string;
  plannedActions: string[];
  shouldCheckSupplierStockFirst?: boolean;
  matchedProductId?: string;
  matchedProductName?: string;
  matchedVariantId?: string;
  matchedVariantName?: string;
  matchedSupplierId?: string;
  matchedSupplierName?: string;
  requestedQuantity?: number;
  supplierStockCheckPrompt?: string;
  shouldCreateOrderAndInvoice?: boolean;
  extractedOrderDraft?: ExtractedOrderDraft;
  nextAgentSession?: ConversationAgentSession;
  extractedRecipientName?: string;
  extractedShippingAddress?: string;
  extractedShippingProvider?: string;
  extractedPaymentMethod?: OrderPaymentMethod;
}

export function isConversationAiActive(
  config: AiChatAgentConfig | undefined,
  conversationId: string
): boolean {
  const effective = config || DEFAULT_AI_CHAT_AGENT_CONFIG;
  if (!effective.enabled) return false;
  return !effective.disabledConversationIds.includes(conversationId);
}

export function extractTrackingNumberFromMessage(text: string): string | undefined {
  const upper = text.toUpperCase();
  const prefixed = upper.match(
    /(?:RESI|NO\.?\s*RESI|AWB|TRACKING)\s*[:=\-#]?\s*([A-Z]{2,5}[-\s]?[A-Z0-9]{5,18}|[0-9]{10,18})/
  );
  if (prefixed && prefixed[1]) {
    return prefixed[1].replace(/\s+/g, '');
  }
  const courierToken = upper.match(
    /\b((?:JNE|JP|JT|SC|ID|SPX|ANT|TIKI|POS|JX|LX)[A-Z0-9]{6,15})\b/
  );
  if (courierToken && /\d{4,}/.test(courierToken[1])) {
    return courierToken[1];
  }
  return undefined;
}

export function extractIntegerNearStock(text: string): number | undefined {
  const lower = text.toLowerCase();
  const match = lower.match(
    /(?:sisa|tinggal|ready|tersedia|stok|ada|cuma|hanya)\s*(?:sekitar|kurang lebih)?\s*(\d{1,5})\s*(?:pcs|unit|buah|set|paket|bh)?/
  );
  if (match && match[1]) {
    const parsed = Number(match[1]);
    if (Number.isFinite(parsed)) return parsed;
  }
  const unitFirst = lower.match(/(\d{1,5})\s*(?:pcs|unit|buah|set|paket)\b/);
  if (unitFirst && unitFirst[1]) {
    const parsed = Number(unitFirst[1]);
    if (Number.isFinite(parsed)) return parsed;
  }
  return undefined;
}

export function extractExplicitOrderQuantity(text: string): number | undefined {
  const lower = text.toLowerCase();
  const explicitUnit = lower.match(
    /(?:beli|pesan|order|mau|ambil|cek|butuh|qty|jumlah)?\s*\b(\d{1,3})\s*(?:pcs|unit|buah|bh|pack|paket|set|box)\b/
  );
  if (explicitUnit && explicitUnit[1]) {
    const n = Number(explicitUnit[1]);
    if (Number.isFinite(n) && n >= 1 && n <= 200) return n;
  }
  const verbQty = lower.match(/\b(?:beli|pesan|order|ambil)\s+(\d{1,2})\b(?!\s*(?:rb|ribu|jt|juta|k|ml|gr|gram|kg|cm|mm|inch))/);
  if (verbQty && verbQty[1]) {
    const n = Number(verbQty[1]);
    if (Number.isFinite(n) && n >= 1 && n <= 99) return n;
  }
  return undefined;
}

export function extractOrderQuantity(text: string): number {
  return extractExplicitOrderQuantity(text) ?? 1;
}

export function extractPaymentMethodFromMessage(text: string): OrderPaymentMethod | undefined {
  const lower = text.toLowerCase();
  if (/\b(cod|bayar di tempat|cash on delivery|tunai kurir)\b/.test(lower)) {
    return 'COD';
  }
  if (/\b(qris|gopay|ovo|dana|shopeepay|e-wallet|ewallet)\b/.test(lower)) {
    return 'QRIS_EWALLET';
  }
  if (/\b(virtual account|va\b|briva|bni va|mandiri va)\b/.test(lower)) {
    return 'VIRTUAL_ACCOUNT';
  }
  if (/\b(transfer|tf|trf|bank|bca|mandiri|bri|bni|bsi|seabank|cimb)\b/.test(lower)) {
    return 'TRANSFER_BANK';
  }
  return undefined;
}

export function extractShippingProviderFromMessage(text: string): string | undefined {
  const lower = text.toLowerCase();
  if (/\bjne\s*yes\b/.test(lower)) return 'JNE YES';
  if (/\bjne\b/.test(lower)) return 'JNE Reguler';
  if (/\bj\s*&?\s*t\b/.test(lower) || /\bjnt\b/.test(lower)) return 'J&T Express';
  if (/\bsicepat\b/.test(lower)) return 'SiCepat REG';
  if (/\banteraja\b/.test(lower)) return 'AnterAja Reguler';
  if (/\btiki\b/.test(lower)) return 'TIKI Reguler';
  if (/\bpos\s*(indonesia|kilat)?\b/.test(lower)) return 'POS Kilat Khusus';
  if (/\binstant|gosend|grab\b/.test(lower)) return 'GoSend / Grab Instant';
  return undefined;
}

export function extractShippingDetailsFromMessage(text: string): {
  recipientName?: string;
  shippingAddress?: string;
  shippingProvider?: string;
} {
  const trimmed = text.trim();
  const shippingProvider = extractShippingProviderFromMessage(trimmed);

  // Extract recipient name if explicitly written ("atas nama Budi", "nama: Siti Rahma", "penerima Budi")
  let recipientName: string | undefined;
  const nameMatch = trimmed.match(
    /(?:atas\s+nama|a\.?n\.?|penerima|nama\s*[:=])\s*([A-Za-z][A-Za-z\s.'-]{1,40}?)(?=\s*(?:,|;|\n|jl\.|jalan|alamat|no\.|hp|wa|telp|jne|jnt|j&t|sicepat|transfer|qris|cod|$))/i
  );
  if (nameMatch && nameMatch[1]) {
    recipientName = nameMatch[1].trim();
  }

  // Extract explicit address ("alamat: ..." or "Jl. ..." / "Jalan ...")
  let shippingAddress: string | undefined;
  const labeledAddress = trimmed.match(
    /(?:alamat(?:\s+lengkap|\s+kirim|\s+pengiriman)?\s*[:=])\s*([^;\n]+?)(?=\s*(?:,\s*(?:kurir|ekspedisi|metode|pembayaran|bayar|transfer|qris|cod|jne|j&t|jnt|sicepat|anteraja)\b|$))/i
  );
  if (labeledAddress && labeledAddress[1] && labeledAddress[1].trim().length >= 10) {
    shippingAddress = labeledAddress[1].trim();
  } else {
    const streetMatch = trimmed.match(
      /((?:jl\.?|jalan|komplek|perum(?:ahan)?|apartemen|kp\.?|kampung|gg\.?|gang|blok|dusun|desa|kel\.?|kec\.?)\s+[^;\n]+)/i
    );
    if (streetMatch && streetMatch[1]) {
      let cleaned = streetMatch[1].trim();
      cleaned = cleaned
        .replace(
          /,?\s*(?:kurir|ekspedisi|metode\s*bayar|pembayaran|pakai\s*(?:jne|j&t|jnt|sicepat|transfer|qris|cod)|(?:via|lewat)?\s*(?:jne(?:\s*reguler|\s*yes)?|j&t(?:\s*express)?|jnt|sicepat(?:\s*reg)?|anteraja|tiki)|transfer\s*(?:bank|bca|mandiri|bri|bni)?|qris|virtual\s*account|\bcod\b).*$/i,
          ''
        )
        .replace(/,\s*$/, '')
        .trim();
      if (cleaned.length >= 12) {
        shippingAddress = cleaned;
      }
    }
  }

  return {
    recipientName,
    shippingAddress,
    shippingProvider,
  };
}

export interface ProductMatchResolution {
  product: Product;
  variant: ProductVariant;
  supplier?: Supplier;
}

const PRODUCT_STOPWORDS = new Set([
  'kak',
  'admin',
  'min',
  'gan',
  'sis',
  'mau',
  'beli',
  'pesan',
  'order',
  'iya',
  'oke',
  'ok',
  'saya',
  'aku',
  'kami',
  'yang',
  'ini',
  'itu',
  'untuk',
  'buat',
  'barang',
  'produk',
  'unit',
  'pcs',
  'buah',
  'cek',
  'stok',
  'ready',
  'ada',
  'dong',
  'tolong',
  'bisa',
  'atau',
  'dan',
  'dengan',
]);

export function matchProductFromMessage(params: {
  text: string;
  products: Product[];
  suppliers?: Supplier[];
  preferredProductId?: string;
  recentMessages?: ConversationMessage[];
}): ProductMatchResolution | undefined {
  const { text, products, suppliers = [], preferredProductId, recentMessages = [] } = params;
  const activeProducts = products.filter((p) => p.status !== 'ARCHIVED');
  const pool = activeProducts.length > 0 ? activeProducts : products;
  if (pool.length === 0) return undefined;

  const findResolution = (product: Product, sourceText: string): ProductMatchResolution => {
    const lowerSource = sourceText.toLowerCase();
    const matchedVariant =
      product.variants.find((v) => {
        const vLower = v.name.toLowerCase();
        const words = vLower.split(/\s+/).filter((w) => w.length >= 3);
        return (
          lowerSource.includes(vLower) ||
          lowerSource.includes(v.sku.toLowerCase()) ||
          words.some((w) => lowerSource.includes(w))
        );
      }) || product.variants[0];

    const primaryLink =
      product.supplierLinks.find((l) => l.isPrimary) || product.supplierLinks[0];
    const supplier = primaryLink
      ? suppliers.find((s) => s.id === primaryLink.supplierId)
      : undefined;

    return {
      product,
      variant: matchedVariant,
      supplier,
    };
  };

  const scoreProductInText = (candidateText: string): Product | undefined => {
    const lower = candidateText.toLowerCase();
    // 1. Direct SKU or full name match
    const exactSku = pool.find((p) => lower.includes(p.sku.toLowerCase()));
    if (exactSku) return exactSku;
    const exactName = pool.find((p) => lower.includes(p.name.toLowerCase()));
    if (exactName) return exactName;

    // 2. Token overlap scoring
    const inputTokens = lower
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length >= 3 && !PRODUCT_STOPWORDS.has(t));

    let bestProd: Product | undefined;
    let bestScore = 0;

    for (const prod of pool) {
      const prodWords = prod.name
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 3);
      let score = 0;
      for (const tok of inputTokens) {
        if (prodWords.includes(tok)) {
          score += 3;
        } else if (prodWords.some((pw) => pw.includes(tok) || tok.includes(pw))) {
          score += 1;
        }
      }
      if (score > bestScore) {
        bestScore = score;
        bestProd = prod;
      }
    }

    if (bestProd && bestScore >= 2) {
      return bestProd;
    }

    // 3. Literal alias support e.g. "barang A" / "barang B" / "barang C"
    const aliasMatch = lower.match(/\b(?:barang|produk|item)\s+([a-d])\b/);
    if (aliasMatch && aliasMatch[1]) {
      const idx = aliasMatch[1].charCodeAt(0) - 'a'.charCodeAt(0);
      if (pool[idx]) {
        return pool[idx];
      }
    }

    return undefined;
  };

  const direct = scoreProductInText(text);
  if (direct) return findResolution(direct, text);

  if (preferredProductId) {
    const preferred = pool.find((p) => p.id === preferredProductId);
    if (preferred) return findResolution(preferred, text);
  }

  for (let i = recentMessages.length - 1; i >= 0; i--) {
    const histMatch = scoreProductInText(recentMessages[i].text);
    if (histMatch) return findResolution(histMatch, `${recentMessages[i].text} ${text}`);
  }

  return undefined;
}

function formatPaymentMethodLabel(method: OrderPaymentMethod): string {
  switch (method) {
    case 'TRANSFER_BANK':
      return 'Transfer Bank (BCA)';
    case 'QRIS_EWALLET':
      return 'QRIS / E-Wallet';
    case 'VIRTUAL_ACCOUNT':
      return 'Virtual Account';
    case 'COD':
      return 'COD (Bayar di Tempat)';
    default:
      return 'Escrow Marketplace';
  }
}

export function buildCustomerDataPromptReply(params: {
  partyName: string;
  productName: string;
  quantity: number;
  knownAddress?: string;
  knownProvider?: string;
  knownPayment?: OrderPaymentMethod;
  confirmedStockReady?: boolean;
}): string {
  const {
    partyName,
    productName,
    quantity,
    knownAddress,
    knownProvider,
    knownPayment,
    confirmedStockReady,
  } = params;

  const missingList: string[] = [];
  if (!knownAddress || knownAddress.length < 12) {
    missingList.push('Alamat pengiriman lengkap (nama penerima, jalan, kelurahan/kecamatan, kota)');
  }
  if (!knownProvider) {
    missingList.push('Pilihan kurir ekspedisi (JNE / J&T / SiCepat)');
  }
  if (!knownPayment) {
    missingList.push('Metode pembayaran (Transfer Bank / QRIS / Virtual Account / COD)');
  }

  const header = confirmedStockReady
    ? `Kabar baik Kak ${partyName}! Stok *${productName}* (${quantity}x) sudah kami konfirmasi *READY* di gudang. Ok ini kita akan proses orderannya ya!`
    : `Ok Kak ${partyName}, ini kita akan proses orderannya untuk *${productName}* (${quantity}x) ya!`;

  if (missingList.length === 0) {
    return `${header} Semua data pengiriman & pembayaran sudah lengkap, kami buatkan invoicenya sekarang ya kak.`;
  }

  return `${header}\nUntuk langsung kami buatkan pesanan & invoice resminya, mohon lengkapi data berikut ya kak:\n${missingList
    .map((m, idx) => `${idx + 1}. ${m}`)
    .join('\n')}`;
}

export function classifyInboundMessageDeterministic(params: {
  text: string;
  partyType: CommunicationPartyType;
  partyName: string;
  order?: Order;
  productName?: string;
  products?: Product[];
  suppliers?: Supplier[];
  customer?: Customer;
  conversationSession?: ConversationAgentSession;
  recentMessages?: ConversationMessage[];
}): AiChatClassificationResult {
  const {
    text,
    partyType,
    partyName,
    order,
    productName,
    products = [],
    suppliers = [],
    customer,
    conversationSession,
    recentMessages = [],
  } = params;
  const trimmed = text.trim();
  const lower = trimmed.toLowerCase();
  const nowIso = new Date().toISOString();

  const sessionProdLabel = conversationSession?.productName;
  const requiredQty = order
    ? order.items.reduce((sum, item) => sum + item.quantity, 0)
    : conversationSession?.quantity || 1;
  const itemLabel =
    productName ||
    sessionProdLabel ||
    order?.items[0]?.productName ||
    'produk pesanan';
  const orderRef =
    order?.orderNumber ||
    (sessionProdLabel ? `permintaan ${sessionProdLabel} (${requiredQty}x)` : 'pesanan terkait');

  if (partyType === 'SUPPLIER') {
    const tracking = extractTrackingNumberFromMessage(trimmed);
    if (
      tracking &&
      (lower.includes('resi') ||
        lower.includes('awb') ||
        lower.includes('kirim') ||
        lower.includes('pickup'))
    ) {
      return {
        detectedIntent: 'SUPPLIER_TRACKING_NUMBER',
        confidence: 0.94,
        summary: `Nomor resi pengiriman terdeteksi (${tracking}).`,
        markPaymentClaimPendingAdmin: false,
        markCodReady: false,
        supplierStockOutcome: 'NONE',
        extractedTrackingNumber: tracking,
        markPoConfirmed: true,
        requiresAdminConfirm: false,
        suggestedAutoReply: `Terima kasih ${partyName}, nomor resi ${tracking} untuk ${orderRef} sudah kami catat ke sistem & diteruskan ke pembeli.`,
        plannedActions: [
          `Simpan nomor resi ${tracking} pada ${orderRef}`,
          'Sinkronkan status pengiriman ke modul Fulfillment',
        ],
      };
    }

    const qtyHint = extractIntegerNearStock(trimmed);
    const hasPositivePartialHint =
      typeof qtyHint === 'number' && qtyHint > 0 && qtyHint < requiredQty;

    // Check negative stock patterns BEFORE positive ready words (e.g., "tidak ready", "belum ready", "kosong")
    const hasExplicitEmptyWord =
      /(stok|stock|barang|unit|varian|warna)?\s*(kosong|habis|sold out|out of stock|stock out|nihil|abis)/.test(
        lower
      ) ||
      lower.includes('kosong') ||
      lower.includes('habis');

    const hasEmptySignal =
      hasExplicitEmptyWord ||
      (!hasPositivePartialHint &&
        /(tidak|gak|ga|nggak|ndak|blm|belum)\s*(ready|ada|tersedia|aman)/.test(lower));

    if (hasEmptySignal) {
      return {
        detectedIntent: 'SUPPLIER_STOCK_EMPTY',
        confidence: 0.95,
        summary: `Supplier menyatakan stok ${itemLabel} KOSONG / TIDAK READY.`,
        markPaymentClaimPendingAdmin: false,
        markCodReady: false,
        supplierStockOutcome: 'EMPTY',
        supplierAvailableQty: 0,
        markPoConfirmed: false,
        requiresAdminConfirm: true,
        suggestedAutoReply: `Baik ${partyName}, terima kasih konfirmasinya. Untuk ${orderRef} sementara kami tahan dulu dan tim kami akan konfirmasi ke pembeli / cek supplier cadangan.`,
        plannedActions: [
          `Tandai cek stok ${orderRef} = STOK KOSONG (PO ditahan otomatis)`,
          conversationSession?.linkedCustomerConversationId
            ? 'Kabari pembeli otomatis bahwa stok sedang kosong'
            : 'Buka rekomendasi alih supplier cadangan atau hubungi pembeli di Wizard',
        ],
      };
    }

    const hasPartialSignal =
      /(sisa|cuma ada|hanya ada|kurang|belum cukup|parsial|sebagian)/.test(lower) ||
      hasPositivePartialHint;

    if (hasPartialSignal) {
      const avail = typeof qtyHint === 'number' ? qtyHint : Math.max(0, requiredQty - 1);
      return {
        detectedIntent: 'SUPPLIER_STOCK_PARTIAL',
        confidence: 0.9,
        summary: `Stok supplier hanya tersedia sebagian (${avail} dari butuh ${requiredQty} unit).`,
        markPaymentClaimPendingAdmin: false,
        markCodReady: false,
        supplierStockOutcome: 'PARTIAL',
        supplierAvailableQty: avail,
        markPoConfirmed: false,
        requiresAdminConfirm: true,
        suggestedAutoReply: `Baik ${partyName}, stok tersedia ${avail} unit tercatat untuk ${orderRef}. Kami konfirmasikan ke pembeli atau alihkan ke supplier cadangan.`,
        plannedActions: [
          `Tandai cek stok ${orderRef} = STOK PARSIAL (${avail} unit, butuh ${requiredQty})`,
          conversationSession?.linkedCustomerConversationId
            ? 'Kabari pembeli mengenai keterbatasan stok parsial'
            : 'Tahan terbit PO sampai admin memilih pengalihan supplier atau konfirmasi pembeli',
        ],
      };
    }

    const hasReadySignal =
      /(ready|aman|tersedia|cukup|bisa kirim|siap kirim|ada stok|stok ada)/.test(lower);

    if (hasReadySignal) {
      const avail = typeof qtyHint === 'number' ? qtyHint : Math.max(requiredQty, 5);
      const isPreOrderCheck = Boolean(conversationSession?.linkedCustomerConversationId && !order);
      return {
        detectedIntent: 'SUPPLIER_STOCK_READY',
        confidence: 0.95,
        summary: `Supplier mengonfirmasi stok ${itemLabel} READY (${avail}+ unit).`,
        markPaymentClaimPendingAdmin: false,
        markCodReady: false,
        supplierStockOutcome: 'READY',
        supplierAvailableQty: avail,
        markPoConfirmed: false,
        requiresAdminConfirm: false,
        suggestedAutoReply: isPreOrderCheck
          ? `Siap, terima kasih ${partyName}! Info stok ${itemLabel} READY (${avail} unit) langsung kami teruskan ke pembeli untuk diproses pesanannya.`
          : `Siap, terima kasih ${partyName}! Stok ${itemLabel} untuk ${orderRef} kami tandai READY. Purchase Order (PO) akan segera kami kirimkan.`,
        plannedActions: isPreOrderCheck
          ? [
              `Tandai stok ${itemLabel} READY (${avail} unit)`,
              'Teruskan otomatis hasil READY ke chat pembeli & minta kelengkapan data order',
            ]
          : [
              `Tandai cek stok ${orderRef} = STOK READY & centang verifikasi supplier_stock`,
              'Buka akses penerbitan Purchase Order di Wizard & Fulfillment',
            ],
      };
    }

    const hasPoConfirmSignal =
      /(po diterima|siap proses|sedang dikemas|dipacking|masuk antrean|oke proses|siap packing)/.test(
        lower
      );
    if (hasPoConfirmSignal) {
      return {
        detectedIntent: 'SUPPLIER_PO_CONFIRMED',
        confidence: 0.89,
        summary: 'Supplier mengonfirmasi antrean pengemasan / penerimaan PO.',
        markPaymentClaimPendingAdmin: false,
        markCodReady: false,
        supplierStockOutcome: 'NONE',
        markPoConfirmed: true,
        requiresAdminConfirm: false,
        suggestedAutoReply: `Baik ${partyName}, terima kasih konfirmasi proses pengemasan ${orderRef}. Ditunggu nomor resinya sebelum cut-off sore ya.`,
        plannedActions: [`Catat konfirmasi packing supplier pada ${orderRef}`],
      };
    }

    return {
      detectedIntent: 'GENERAL',
      confidence: 0.6,
      summary: 'Pesan umum dari supplier dicatat.',
      markPaymentClaimPendingAdmin: false,
      markCodReady: false,
      supplierStockOutcome: 'NONE',
      markPoConfirmed: false,
      requiresAdminConfirm: false,
      suggestedAutoReply: `Terima kasih pesannya ${partyName}. Tim operasional kami sedang menindaklanjuti info untuk ${orderRef}.`,
      plannedActions: ['Catat pesan supplier di inbox operasional'],
    };
  }

  // ===================== CUSTOMER MESSAGES =====================

  // 1. Payment Claim -> Always Flag Pending Admin Verification
  const hasPaymentConfirmation =
    /(sudah|sdh|udah|udh|baru saja|barusan|telah)\s*(transfer|tf|bayar|trf|lunas|kirim dana)/.test(
      lower
    ) ||
    /(bukti\s*(transfer|bayar|tf|pembayaran)|struk\s*transfer|sudah\s*lunas|lunas\s*ya|ini\s*buktinya|qris\s*sudah)/.test(
      lower
    );

  if (hasPaymentConfirmation) {
    const totalNote = order ? ` (Tagihan ${formatIDR(order.totalOrderValue)})` : '';
    return {
      detectedIntent: 'CUSTOMER_PAYMENT_CONFIRMATION',
      confidence: 0.96,
      summary: `Pelanggan mengirim konfirmasi pembayaran untuk ${orderRef}. Status ditandai Sudah Diklaim Dibayar — butuh konfirmasi manual Admin.`,
      markPaymentClaimPendingAdmin: true,
      paymentClaimNote: `Klaim transfer via chat: "${trimmed.slice(0, 140)}"`,
      markCodReady: false,
      supplierStockOutcome: 'NONE',
      markPoConfirmed: false,
      requiresAdminConfirm: true,
      suggestedAutoReply: `Terima kasih Kak ${partyName}! Konfirmasi pembayaran untuk ${orderRef}${totalNote} sudah kami terima dan dicatat sebagai sudah dibayar oleh pelanggan. Saat ini admin finance kami sedang melakukan verifikasi mutasi manual sebelum pesanan diteruskan ke gudang ya kak.`,
      plannedActions: [
        `Tandai ${orderRef} sebagai KLAIM SUDAH DIBAYAR (Menunggu Konfirmasi Manual Admin)`,
        'Kirim pengingat ke panel Validasi Pembayaran & Wizard Pesanan agar Admin cek mutasi',
      ],
    };
  }

  // 2. COD Ready Confirmation
  const hasCodReady =
    /(siap terima|siap cod|siap bayar|oke cod|dirumah|di rumah|patokan|pagar|warna rumah)/.test(
      lower
    );

  if (hasCodReady && order) {
    return {
      detectedIntent: 'CUSTOMER_COD_READY',
      confidence: 0.92,
      summary: `Pelanggan mengonfirmasi kesiapan menerima & membayar paket COD untuk ${orderRef}.`,
      markPaymentClaimPendingAdmin: false,
      markCodReady: true,
      supplierStockOutcome: 'NONE',
      markPoConfirmed: false,
      requiresAdminConfirm: false,
      suggestedAutoReply: `Terima kasih Kak ${partyName}! Konfirmasi kesiapan COD untuk ${orderRef} sudah kami catat. Pesanan segera kami proses ke tahap persiapan gudang.`,
      plannedActions: [`Catat verifikasi COD pembeli (SIAP TERIMA) pada ${orderRef}`],
    };
  }

  // 3. Cancel or Complaint Escalation
  const hasCancelOrComplaint =
    /(batal|cancel|refund|kembalikan uang|komplain|rusak|pecah|salah kirim|cacat|retu?r)/.test(
      lower
    );

  if (hasCancelOrComplaint) {
    return {
      detectedIntent: 'CUSTOMER_CANCEL_OR_COMPLAINT',
      confidence: 0.9,
      summary: 'Pelanggan mengajukan komplain / permintaan pembatalan — butuh tinjauan Admin.',
      markPaymentClaimPendingAdmin: false,
      markCodReady: false,
      supplierStockOutcome: 'NONE',
      markPoConfirmed: false,
      requiresAdminConfirm: true,
      suggestedAutoReply: `Mohon maaf atas ketidaknyamanannya Kak ${partyName}. Pesan terkait ${orderRef} sudah kami eskalasikan ke tim admin CS kami untuk ditindaklanjuti segera.`,
      plannedActions: ['Tandai percakapan prioritas HIGH untuk eskalasi Admin CS'],
    };
  }

  // 4. Order Status / Tracking Inquiry
  const hasStatusInquiry =
    /(resi|sampai mana|kapan kirim|sudah dikirim|lacak|tracking|status pesanan|paket saya)/.test(
      lower
    );

  if (hasStatusInquiry) {
    const statusLabel = order
      ? ORDER_STATUS_META[order.fulfillmentStatus].label
      : 'Sedang Diproses';
    const resiInfo = order?.trackingNumber
      ? ` dengan nomor resi ${order.trackingNumber} (${order.shippingProvider})`
      : ` (${order?.shippingProvider || 'ekspedisi terpilih'})`;
    return {
      detectedIntent: 'CUSTOMER_ORDER_STATUS',
      confidence: 0.91,
      summary: `Pelanggan menanyakan status pengiriman ${orderRef}.`,
      markPaymentClaimPendingAdmin: false,
      markCodReady: false,
      supplierStockOutcome: 'NONE',
      markPoConfirmed: false,
      requiresAdminConfirm: false,
      suggestedAutoReply: `Halo Kak ${partyName}, pesanan ${orderRef} saat ini berstatus "${statusLabel}"${resiInfo}. Update pengiriman akan kami kabari otomatis melalui chat ini ya kak.`,
      plannedActions: [`Kirim jawaban otomatis status aktual (${statusLabel}) ke pelanggan`],
    };
  }

  // 5. Conversational Sales, Supplier Stock Loop, Data Collection, & Auto Order/Invoice Creation
  const parsedShipping = extractShippingDetailsFromMessage(trimmed);
  const parsedPayment = extractPaymentMethodFromMessage(trimmed);
  const explicitQty = extractExplicitOrderQuantity(trimmed);

  const productMatch = matchProductFromMessage({
    text: trimmed,
    products,
    suppliers,
    preferredProductId: conversationSession?.productId,
    recentMessages,
  });

  const savedCustomerAddr = customer?.addresses?.[0]
    ? `${customer.addresses[0].street}, ${customer.addresses[0].city}, ${customer.addresses[0].province}`
    : undefined;

  const mergedAddress =
    parsedShipping.shippingAddress ||
    conversationSession?.shippingAddress ||
    undefined;
  const mergedProvider =
    parsedShipping.shippingProvider ||
    conversationSession?.shippingProvider ||
    undefined;
  const mergedPayment =
    parsedPayment || conversationSession?.paymentMethod || undefined;
  const mergedRecipient =
    parsedShipping.recipientName || conversationSession?.recipientName || partyName;

  const resolvedProduct = productMatch?.product;
  const resolvedVariant = productMatch?.variant;
  const resolvedSupplier = productMatch?.supplier;
  const effectiveQty = explicitQty ?? conversationSession?.quantity ?? 1;

  const isWaitingForCustomerData =
    conversationSession?.stage === 'AWAITING_CUSTOMER_DATA_AND_PAYMENT' ||
    conversationSession?.stage === 'AWAITING_ORDER_CONFIRMATION';

  const hasAnyOrderDetailInMsg = Boolean(
    parsedShipping.shippingAddress ||
      parsedShipping.shippingProvider ||
      parsedPayment ||
      parsedShipping.recipientName ||
      /(alamat sama|pakai alamat|data sama|sesuai data|kirim ke alamat)/.test(lower)
  );

  // Follow-up turn when AI already asked customer for shipping data + payment method (or order confirmation)
  if (isWaitingForCustomerData && resolvedProduct && (hasAnyOrderDetailInMsg || /(iya|oke|ok|jadi|proses|lanjut|setuju|deal)/.test(lower))) {
    const usesSavedProfile =
      /(alamat sama|pakai alamat|data sama|sesuai data|kirim ke alamat|data lama)/.test(lower) ||
      Boolean(savedCustomerAddr && !parsedShipping.shippingAddress && mergedPayment);

    const finalAddress =
      parsedShipping.shippingAddress ||
      conversationSession?.shippingAddress ||
      (usesSavedProfile ? savedCustomerAddr : undefined);
    const finalProvider =
      mergedProvider || (finalAddress ? 'JNE Reguler' : undefined);
    const finalPayment = mergedPayment;

    if (finalAddress && finalAddress.length >= 12 && finalPayment) {
      const draft: ExtractedOrderDraft = {
        productId: resolvedProduct.id,
        productName: resolvedProduct.name,
        variantId: resolvedVariant?.id || resolvedProduct.variants[0]?.id || '',
        variantName: resolvedVariant?.name || resolvedProduct.variants[0]?.name || 'Standar',
        supplierId: resolvedSupplier?.id || resolvedProduct.supplierLinks[0]?.supplierId || '',
        supplierName: resolvedSupplier?.name || 'Supplier Utama',
        quantity: effectiveQty,
        recipientName: mergedRecipient,
        shippingAddress: finalAddress,
        shippingProvider: finalProvider || 'JNE Reguler',
        paymentMethod: finalPayment,
      };

      const nextSession: ConversationAgentSession = {
        ...conversationSession,
        stage: 'ORDER_CREATED',
        productId: draft.productId,
        productName: draft.productName,
        variantId: draft.variantId,
        variantName: draft.variantName,
        supplierId: draft.supplierId,
        supplierName: draft.supplierName,
        quantity: draft.quantity,
        stockVerifiedReady: conversationSession?.stockVerifiedReady ?? true,
        stockCheckOutcome: conversationSession?.stockCheckOutcome ?? 'READY',
        customerAgreedToOrder: true,
        recipientName: draft.recipientName,
        shippingAddress: draft.shippingAddress,
        shippingProvider: draft.shippingProvider,
        paymentMethod: draft.paymentMethod,
        missingFields: [],
        updatedAt: nowIso,
      };

      return {
        detectedIntent: 'CUSTOMER_ORDER_DETAILS_PROVIDED',
        confidence: 0.96,
        summary: `Data pengiriman & metode bayar (${formatPaymentMethodLabel(
          finalPayment
        )}) lengkap. Pesanan baru & invoice resmi untuk ${draft.productName} otomatis dibuat.`,
        markPaymentClaimPendingAdmin: false,
        markCodReady: false,
        supplierStockOutcome: 'NONE',
        markPoConfirmed: false,
        requiresAdminConfirm: false,
        shouldCreateOrderAndInvoice: true,
        extractedOrderDraft: draft,
        extractedRecipientName: draft.recipientName,
        extractedShippingAddress: draft.shippingAddress,
        extractedShippingProvider: draft.shippingProvider,
        extractedPaymentMethod: draft.paymentMethod,
        matchedProductId: draft.productId,
        matchedProductName: draft.productName,
        matchedVariantId: draft.variantId,
        matchedVariantName: draft.variantName,
        matchedSupplierId: draft.supplierId,
        matchedSupplierName: draft.supplierName,
        requestedQuantity: draft.quantity,
        nextAgentSession: nextSession,
        suggestedAutoReply: `Ok Kak ${partyName}, data lengkap sudah kami terima! Kita proses orderannya dan kita buatkan invoicenya dulu ya kak untuk *${draft.productName}* (${draft.quantity}x) via ${draft.shippingProvider} (${formatPaymentMethodLabel(finalPayment)}).`,
        plannedActions: [
          `Buat pesanan baru (${draft.productName} x${draft.quantity})`,
          `Terbitkan & kirim invoice resmi (${formatPaymentMethodLabel(finalPayment)}) ke pembeli`,
        ],
      };
    }

    // Still missing address or payment method -> keep stage and politely ask only missing fields
    const missingFields: string[] = [];
    if (!finalAddress || finalAddress.length < 12) missingFields.push('shippingAddress');
    if (!finalProvider) missingFields.push('shippingProvider');
    if (!finalPayment) missingFields.push('paymentMethod');

    return {
      detectedIntent: 'CUSTOMER_ORDER_DETAILS_PROVIDED',
      confidence: 0.88,
      summary: `Pelanggan merespons proses order ${resolvedProduct.name}, masih butuh kelengkapan: ${missingFields.join(', ')}.`,
      markPaymentClaimPendingAdmin: false,
      markCodReady: false,
      supplierStockOutcome: 'NONE',
      markPoConfirmed: false,
      requiresAdminConfirm: false,
      extractedRecipientName: mergedRecipient,
      extractedShippingAddress: finalAddress,
      extractedShippingProvider: finalProvider,
      extractedPaymentMethod: finalPayment,
      matchedProductId: resolvedProduct.id,
      matchedProductName: resolvedProduct.name,
      matchedVariantId: resolvedVariant?.id,
      matchedVariantName: resolvedVariant?.name,
      matchedSupplierId: resolvedSupplier?.id,
      matchedSupplierName: resolvedSupplier?.name,
      requestedQuantity: effectiveQty,
      nextAgentSession: {
        ...conversationSession,
        stage: 'AWAITING_CUSTOMER_DATA_AND_PAYMENT',
        productId: resolvedProduct.id,
        productName: resolvedProduct.name,
        variantId: resolvedVariant?.id,
        variantName: resolvedVariant?.name,
        supplierId: resolvedSupplier?.id,
        supplierName: resolvedSupplier?.name,
        quantity: effectiveQty,
        customerAgreedToOrder: true,
        recipientName: mergedRecipient,
        shippingAddress: finalAddress,
        shippingProvider: finalProvider,
        paymentMethod: finalPayment,
        missingFields,
        updatedAt: nowIso,
      },
      suggestedAutoReply: buildCustomerDataPromptReply({
        partyName,
        productName: resolvedProduct.name,
        quantity: effectiveQty,
        knownAddress: finalAddress,
        knownProvider: finalProvider,
        knownPayment: finalPayment,
        confirmedStockReady: Boolean(conversationSession?.stockVerifiedReady),
      }),
      plannedActions: [
        `Simpan progres data order ${resolvedProduct.name} & minta kelengkapan data tersisa`,
      ],
    };
  }

  // Distinguish Scenario A (explicit confirmation after/with discussion or ready stock -> direct order+invoice)
  // vs Scenario B (first-time buyer inquiry -> auto check stock with supplier first)
  const hasRecentReadyAgentContext = recentMessages.some(
    (m) =>
      m.sender === 'AGENT' &&
      /(ready|tersedia|stok aman|silakan|mau pesan|lanjut order|buatkan invoice)/i.test(m.text)
  );

  const isExplicitConfirmationPhrase =
    /^(iya|ya|ok|oke|siap|betul|benar)\b/.test(lower) ||
    /(iya\s*kak|oke\s*kak|ok\s*kak|jadi\s*beli|lanjut\s*order|proses\s*order|buatkan\s*invoice|bikin\s*invoice|pesan\s*sekarang|checkout\s*sekarang)/.test(
      lower
    );

  const hasBuyingIntent =
    /(mau\s*beli|ingin\s*beli|beli\s+|mau\s*pesan|pesan\s+|mau\s*order|order\s+|ambil\s+|checkout)/.test(
      lower
    );

  const isAvailabilityInquiry =
    /(ready|stok|masih ada|tersedia|ukuran|warna|varian)/.test(lower);

  // Scenario A: Explicit confirmation ("iya kak saya mau beli barang A", or stock verified ready, or complete data included with explicit confirmation)
  if (
    resolvedProduct &&
    (isExplicitConfirmationPhrase ||
      conversationSession?.stockVerifiedReady === true ||
      (hasRecentReadyAgentContext && hasBuyingIntent))
  ) {
    const finalAddress =
      parsedShipping.shippingAddress ||
      conversationSession?.shippingAddress ||
      savedCustomerAddr;
    const finalProvider =
      mergedProvider || (finalAddress ? 'JNE Reguler' : undefined);
    // If customer explicitly confirms an order ("iya kak saya mau beli barang A") and has a saved address,
    // allow immediate order + invoice creation defaulting to TRANSFER_BANK if payment wasn't explicitly named yet.
    const finalPayment =
      mergedPayment ||
      (isExplicitConfirmationPhrase && finalAddress ? 'TRANSFER_BANK' : undefined);

    if (finalAddress && finalAddress.length >= 12 && finalPayment) {
      const draft: ExtractedOrderDraft = {
        productId: resolvedProduct.id,
        productName: resolvedProduct.name,
        variantId: resolvedVariant?.id || resolvedProduct.variants[0]?.id || '',
        variantName: resolvedVariant?.name || resolvedProduct.variants[0]?.name || 'Standar',
        supplierId: resolvedSupplier?.id || resolvedProduct.supplierLinks[0]?.supplierId || '',
        supplierName: resolvedSupplier?.name || 'Supplier Utama',
        quantity: effectiveQty,
        recipientName: mergedRecipient,
        shippingAddress: finalAddress,
        shippingProvider: finalProvider || 'JNE Reguler',
        paymentMethod: finalPayment,
      };

      return {
        detectedIntent: 'CUSTOMER_ORDER_CONFIRMATION',
        confidence: 0.95,
        summary: `Pembeli mengonfirmasi pembelian ${draft.productName} (${draft.quantity}x). Agen AI otomatis membuat pesanan & menerbitkan invoice resmi.`,
        markPaymentClaimPendingAdmin: false,
        markCodReady: false,
        supplierStockOutcome: 'NONE',
        markPoConfirmed: false,
        requiresAdminConfirm: false,
        shouldCreateOrderAndInvoice: true,
        extractedOrderDraft: draft,
        extractedRecipientName: draft.recipientName,
        extractedShippingAddress: draft.shippingAddress,
        extractedShippingProvider: draft.shippingProvider,
        extractedPaymentMethod: draft.paymentMethod,
        matchedProductId: draft.productId,
        matchedProductName: draft.productName,
        matchedVariantId: draft.variantId,
        matchedVariantName: draft.variantName,
        matchedSupplierId: draft.supplierId,
        matchedSupplierName: draft.supplierName,
        requestedQuantity: draft.quantity,
        nextAgentSession: {
          stage: 'ORDER_CREATED',
          productId: draft.productId,
          productName: draft.productName,
          variantId: draft.variantId,
          variantName: draft.variantName,
          supplierId: draft.supplierId,
          supplierName: draft.supplierName,
          quantity: draft.quantity,
          stockVerifiedReady: Boolean(conversationSession?.stockVerifiedReady),
          stockCheckOutcome: conversationSession?.stockCheckOutcome || 'NONE',
          customerAgreedToOrder: true,
          recipientName: draft.recipientName,
          shippingAddress: draft.shippingAddress,
          shippingProvider: draft.shippingProvider,
          paymentMethod: draft.paymentMethod,
          missingFields: [],
          updatedAt: nowIso,
        },
        suggestedAutoReply: `Ok Kak ${partyName}, kita proses orderannya dan kita buatkan invoicenya dulu ya! Berikut invoice resmi untuk *${draft.productName}* (${draft.quantity}x):`,
        plannedActions: [
          `Buat pesanan baru (${draft.productName} x${draft.quantity})`,
          `Kirim invoice resmi (${formatPaymentMethodLabel(finalPayment)}) ke chat pembeli`,
        ],
      };
    }

    // Confirmed purchase intent, but missing address / payment method -> ask customer before creating order
    const missingFields: string[] = [];
    if (!finalAddress || finalAddress.length < 12) missingFields.push('shippingAddress');
    if (!finalProvider) missingFields.push('shippingProvider');
    if (!finalPayment) missingFields.push('paymentMethod');

    return {
      detectedIntent: 'CUSTOMER_ORDER_CONFIRMATION',
      confidence: 0.9,
      summary: `Pembeli setuju membeli ${resolvedProduct.name}, Agen AI meminta kelengkapan data kirim & cara pembayaran.`,
      markPaymentClaimPendingAdmin: false,
      markCodReady: false,
      supplierStockOutcome: 'NONE',
      markPoConfirmed: false,
      requiresAdminConfirm: false,
      extractedRecipientName: mergedRecipient,
      extractedShippingAddress: finalAddress,
      extractedShippingProvider: finalProvider,
      extractedPaymentMethod: finalPayment,
      matchedProductId: resolvedProduct.id,
      matchedProductName: resolvedProduct.name,
      matchedVariantId: resolvedVariant?.id,
      matchedVariantName: resolvedVariant?.name,
      matchedSupplierId: resolvedSupplier?.id,
      matchedSupplierName: resolvedSupplier?.name,
      requestedQuantity: effectiveQty,
      nextAgentSession: {
        stage: 'AWAITING_CUSTOMER_DATA_AND_PAYMENT',
        productId: resolvedProduct.id,
        productName: resolvedProduct.name,
        variantId: resolvedVariant?.id,
        variantName: resolvedVariant?.name,
        supplierId: resolvedSupplier?.id,
        supplierName: resolvedSupplier?.name,
        quantity: effectiveQty,
        stockVerifiedReady: Boolean(conversationSession?.stockVerifiedReady),
        customerAgreedToOrder: true,
        recipientName: mergedRecipient,
        shippingAddress: finalAddress,
        shippingProvider: finalProvider,
        paymentMethod: finalPayment,
        missingFields,
        updatedAt: nowIso,
      },
      suggestedAutoReply: buildCustomerDataPromptReply({
        partyName,
        productName: resolvedProduct.name,
        quantity: effectiveQty,
        knownAddress: finalAddress,
        knownProvider: finalProvider,
        knownPayment: finalPayment,
        confirmedStockReady: Boolean(conversationSession?.stockVerifiedReady),
      }),
      plannedActions: [
        `Minta kelengkapan alamat & metode bayar untuk membuat invoice ${resolvedProduct.name}`,
      ],
    };
  }

  // Scenario B: First-time buyer product/buy inquiry -> Auto send WA to Supplier to verify real-time stock!
  if (resolvedProduct && (hasBuyingIntent || (!order && isAvailabilityInquiry))) {
    const supplierTarget = resolvedSupplier;
    const variantLabel = resolvedVariant?.name || 'Standar';
    const skuLabel = resolvedVariant?.sku || resolvedProduct.sku;
    const inquiryId = `inq-${Date.now()}`;
    const supplierPrompt = supplierTarget
      ? `Halo *${supplierTarget.contactPerson}* (${supplierTarget.name}), kami ada calon order pembeli untuk:\n- Produk: *${resolvedProduct.name}* (${variantLabel})\n- SKU: ${skuLabel}\n- Qty: *${effectiveQty} pcs*\n\nMohon infokan apakah stok *READY* dikirim hari ini? Balas *"READY"* atau infokan sisa stok aktual di gudang.`
      : `Mohon cek stok *${resolvedProduct.name}* (${variantLabel}) sebanyak ${effectiveQty} pcs apakah READY hari ini?`;

    return {
      detectedIntent: 'CUSTOMER_PRODUCT_INQUIRY',
      confidence: 0.93,
      summary: `Pembeli menanyakan/mau beli ${resolvedProduct.name} (${effectiveQty}x). Agen AI otomatis kirim cek stok ke WhatsApp supplier (${supplierTarget?.name || 'Supplier'}).`,
      markPaymentClaimPendingAdmin: false,
      markCodReady: false,
      supplierStockOutcome: 'NONE',
      markPoConfirmed: false,
      requiresAdminConfirm: false,
      shouldCheckSupplierStockFirst: Boolean(supplierTarget),
      matchedProductId: resolvedProduct.id,
      matchedProductName: resolvedProduct.name,
      matchedVariantId: resolvedVariant?.id,
      matchedVariantName: variantLabel,
      matchedSupplierId: supplierTarget?.id,
      matchedSupplierName: supplierTarget?.name,
      requestedQuantity: effectiveQty,
      supplierStockCheckPrompt: supplierPrompt,
      extractedRecipientName: mergedRecipient,
      extractedShippingAddress: mergedAddress,
      extractedShippingProvider: mergedProvider,
      extractedPaymentMethod: mergedPayment,
      nextAgentSession: {
        stage: 'WAITING_SUPPLIER_STOCK',
        inquiryId,
        productId: resolvedProduct.id,
        productName: resolvedProduct.name,
        variantId: resolvedVariant?.id,
        variantName: variantLabel,
        supplierId: supplierTarget?.id,
        supplierName: supplierTarget?.name,
        quantity: effectiveQty,
        stockVerifiedReady: false,
        stockCheckOutcome: 'NONE',
        customerAgreedToOrder: true,
        recipientName: mergedRecipient,
        shippingAddress: mergedAddress,
        shippingProvider: mergedProvider,
        paymentMethod: mergedPayment,
        updatedAt: nowIso,
      },
      suggestedAutoReply: `Halo Kak ${partyName}! Ok kita cek dulu stoknya ya ke gudang untuk *${resolvedProduct.name}* (${variantLabel}, ${effectiveQty}x). Kami sedang konfirmasi langsung ke supplier sekarang, mohon tunggu sebentar akan segera kami kabari hasilnya ya kak.`,
      plannedActions: [
        `Kirim WA TANYA_STOK otomatis ke ${supplierTarget?.name || 'Supplier'} untuk ${resolvedProduct.name}`,
        'Tunggu balasan READY/KOSONG supplier lalu kabari pembeli otomatis',
      ],
    };
  }

  // Fallback general stock inquiry when no catalog product could be resolved
  if (isAvailabilityInquiry) {
    return {
      detectedIntent: 'CUSTOMER_STOCK_INQUIRY',
      confidence: 0.85,
      summary: 'Pelanggan menanyakan ketersediaan stok / varian produk.',
      markPaymentClaimPendingAdmin: false,
      markCodReady: false,
      supplierStockOutcome: 'NONE',
      markPoConfirmed: false,
      requiresAdminConfirm: false,
      suggestedAutoReply: `Halo Kak ${partyName}, produk ${itemLabel} tersedia di katalog kami dan tim kami selalu melakukan cek stok final ke gudang sebelum pengemasan. Kakak mau pesan produk apa dan berapa pcs? Nanti langsung kami cekkan ke gudang ya kak!`,
      plannedActions: ['Jawab pertanyaan ketersediaan produk kepada pelanggan'],
    };
  }

  return {
    detectedIntent: 'GENERAL',
    confidence: 0.65,
    summary: 'Pesan umum pelanggan diterima.',
    markPaymentClaimPendingAdmin: false,
    markCodReady: false,
    supplierStockOutcome: 'NONE',
    markPoConfirmed: false,
    requiresAdminConfirm: false,
    suggestedAutoReply: `Halo Kak ${partyName}, pesan kakak sudah kami terima. Ada hal lain terkait ${orderRef} yang bisa kami bantu?`,
    plannedActions: ['Kirim balasan sapaan otomatis ke pelanggan'],
  };
}
