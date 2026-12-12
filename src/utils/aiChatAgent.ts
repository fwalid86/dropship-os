import {
  AiAgentDetectedIntent,
  AiChatAgentConfig,
  CommunicationPartyType,
  Order,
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
  preferredEngine: 'AUTO',
  disabledConversationIds: [],
};

export type SupplierStockParseOutcome = 'NONE' | 'READY' | 'EMPTY' | 'PARTIAL';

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
  // Explicit resi/awb prefix pattern e.g. "Resi JNE882910023" or "AWB: JP9123456789"
  const prefixed = upper.match(
    /(?:RESI|NO\.?\s*RESI|AWB|TRACKING)\s*[:=\-#]?\s*([A-Z]{2,5}[-\s]?[A-Z0-9]{5,18}|[0-9]{10,18})/
  );
  if (prefixed && prefixed[1]) {
    return prefixed[1].replace(/\s+/g, '');
  }
  // Known Indonesian courier code prefix followed by digits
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

export function classifyInboundMessageDeterministic(params: {
  text: string;
  partyType: CommunicationPartyType;
  partyName: string;
  order?: Order;
  productName?: string;
}): AiChatClassificationResult {
  const { text, partyType, partyName, order, productName } = params;
  const trimmed = text.trim();
  const lower = trimmed.toLowerCase();
  const orderRef = order?.orderNumber || 'pesanan terkait';
  const requiredQty = order
    ? order.items.reduce((sum, item) => sum + item.quantity, 0)
    : 1;
  const itemLabel =
    productName || order?.items[0]?.productName || 'produk pesanan';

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
        suggestedAutoReply: `Baik ${partyName}, terima kasih konfirmasinya. Untuk ${orderRef} sementara kami tahan dulu dan tim kami akan cek opsi supplier cadangan atau konfirmasi ulang ke pembeli.`,
        plannedActions: [
          `Tandai cek stok ${orderRef} = STOK KOSONG (PO ditahan otomatis)`,
          'Buka rekomendasi alih supplier cadangan atau hubungi pembeli di Wizard',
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
        suggestedAutoReply: `Baik ${partyName}, stok tersedia ${avail} unit tercatat untuk ${orderRef}. Admin kami akan konfirmasi apakah kirim bertahap atau alihkan ke supplier cadangan.`,
        plannedActions: [
          `Tandai cek stok ${orderRef} = STOK PARSIAL (${avail} unit, butuh ${requiredQty})`,
          'Tahan terbit PO sampai admin memilih pengalihan supplier atau konfirmasi pembeli',
        ],
      };
    }

    const hasReadySignal =
      /(ready|aman|tersedia|cukup|bisa kirim|siap kirim|ada stok|stok ada)/.test(lower);

    if (hasReadySignal) {
      const avail = typeof qtyHint === 'number' ? qtyHint : Math.max(requiredQty, 5);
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
        suggestedAutoReply: `Siap, terima kasih ${partyName}! Stok ${itemLabel} untuk ${orderRef} kami tandai READY. Purchase Order (PO) akan segera kami kirimkan.`,
        plannedActions: [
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
        plannedActions: [
          `Catat konfirmasi packing supplier pada ${orderRef}`,
        ],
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

  // CUSTOMER MESSAGES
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

  const hasCodReady =
    /(siap terima|siap cod|siap bayar|oke cod|dirumah|di rumah|patokan|pagar|warna rumah)/.test(
      lower
    );

  if (hasCodReady) {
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
      plannedActions: [
        `Catat verifikasi COD pembeli (SIAP TERIMA) pada ${orderRef}`,
      ],
    };
  }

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
      plannedActions: [
        'Tandai percakapan prioritas HIGH untuk eskalasi Admin CS',
      ],
    };
  }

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
      plannedActions: [
        `Kirim jawaban otomatis status aktual (${statusLabel}) ke pelanggan`,
      ],
    };
  }

  const hasStockInquiry =
    /(ready|stok|masih ada|tersedia|ukuran|warna|varian)/.test(lower);

  if (hasStockInquiry) {
    return {
      detectedIntent: 'CUSTOMER_STOCK_INQUIRY',
      confidence: 0.85,
      summary: 'Pelanggan menanyakan ketersediaan stok / varian produk.',
      markPaymentClaimPendingAdmin: false,
      markCodReady: false,
      supplierStockOutcome: 'NONE',
      markPoConfirmed: false,
      requiresAdminConfirm: false,
      suggestedAutoReply: `Halo Kak ${partyName}, produk ${itemLabel} tersedia di katalog kami dan tim kami selalu melakukan cek stok final ke gudang sebelum pengemasan. Jika ingin pesan atau ubah varian silakan kabari ya kak!`,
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
