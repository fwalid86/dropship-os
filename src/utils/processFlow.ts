import {
  Campaign,
  ContentCalendarItem,
  Conversation,
  Customer,
  CustomerNote,
  DataSourceType,
  FinanceTransaction,
  NavPage,
  Order,
  OrderPaymentMethod,
  OrderStatus,
  PaymentStatus,
  Product,
  PurchaseOrder,
  SalesChannel,
  Shipment,
  Supplier,
  TeamMember,
  TeamTask,
  WaIntentCategory,
} from '../types/domain';

function needsPaymentOrCodVerification(order: Order): boolean {
  if (order.paymentMethod === 'COD') {
    return !order.codVerifiedAt;
  }
  return order.paymentStatus !== 'PAID';
}

export function formatPaymentStatusLabel(status?: PaymentStatus): string {
  switch (status) {
    case 'PAID':
      return 'Lunas';
    case 'PARTIAL':
      return 'DP Sebagian';
    case 'PENDING':
      return 'Menunggu Cek';
    case 'REFUNDED':
      return 'Dikembalikan';
    case 'UNPAID':
    default:
      return 'Belum Bayar';
  }
}

export function formatPaymentMethodLabel(method?: OrderPaymentMethod): string {
  switch (method) {
    case 'COD':
      return 'COD (Bayar di Tempat)';
    case 'TRANSFER_BANK':
      return 'Transfer Bank';
    case 'VIRTUAL_ACCOUNT':
      return 'Virtual Account';
    case 'QRIS_EWALLET':
      return 'QRIS / E-Wallet';
    case 'MARKETPLACE_ESCROW':
      return 'Saldo Marketplace';
    default:
      return 'Transfer Bank';
  }
}

export function formatPoStatusLabel(status: PurchaseOrder['status']): string {
  switch (status) {
    case 'DRAFT':
      return 'Draf PO';
    case 'SENT_TO_SUPPLIER':
      return 'Terkirim ke Supplier';
    case 'CONFIRMED':
      return 'Dikonfirmasi Supplier';
    case 'PROCESSING':
      return 'Dikemas Supplier';
    case 'PARTIAL':
      return 'Sebagian Dikirim';
    case 'SHIPPED':
      return 'Sudah Dikirim';
    case 'COMPLETED':
      return 'Selesai';
    default:
      return status;
  }
}

export function formatShipmentStatusLabel(status: Shipment['status']): string {
  switch (status) {
    case 'PREPARING':
      return 'Disiapkan';
    case 'IN_TRANSIT':
      return 'Dalam Perjalanan';
    case 'DELIVERED':
      return 'Sudah Sampai';
    case 'FAILED':
      return 'Kendala Kirim';
    default:
      return status;
  }
}

export function formatPriorityLabel(priority: 'LOW' | 'MEDIUM' | 'HIGH'): string {
  switch (priority) {
    case 'HIGH':
      return 'Prioritas Tinggi';
    case 'MEDIUM':
      return 'Prioritas Sedang';
    case 'LOW':
    default:
      return 'Prioritas Rendah';
  }
}

export function formatFollowUpStatusLabel(status: Conversation['followUpStatus']): string {
  switch (status) {
    case 'OPEN':
      return 'Perlu Dibalas';
    case 'WAITING_CUSTOMER':
      return 'Menunggu Balasan';
    case 'RESOLVED':
      return 'Selesai';
    default:
      return status;
  }
}

export function formatCustomerSegmentLabel(segment?: Customer['segment']): string {
  switch (segment) {
    case 'VIP':
      return 'Pelanggan VIP';
    case 'REPEAT':
      return 'Pelanggan Tetap';
    case 'AT_RISK':
      return 'Perlu Perhatian';
    case 'NEW':
    default:
      return 'Pelanggan Baru';
  }
}

export function formatCustomerNoteTypeLabel(type: CustomerNote['type']): string {
  switch (type) {
    case 'COMPLAINT':
      return 'Komplain';
    case 'FOLLOW_UP':
      return 'Tindak Lanjut';
    case 'NOTE':
    default:
      return 'Catatan';
  }
}

export function formatSupplierStatusLabel(status: Supplier['status']): string {
  switch (status) {
    case 'ACTIVE':
      return 'Aktif';
    case 'PAUSED':
      return 'Dijeda';
    case 'BLACKLISTED':
      return 'Nonaktif';
    default:
      return status;
  }
}

export function formatProductStatusLabel(status: Product['status']): string {
  switch (status) {
    case 'ACTIVE':
      return 'Aktif Dijual';
    case 'DRAFT':
      return 'Draf';
    case 'ARCHIVED':
      return 'Diarsipkan';
    default:
      return status;
  }
}

export function formatChannelConnectionLabel(status: SalesChannel['connectionStatus']): string {
  switch (status) {
    case 'DEMO_CONNECTED':
      return 'Terhubung (Simulasi)';
    case 'NEEDS_CREDENTIALS':
      return 'Perlu Kredensial API';
    case 'DISCONNECTED':
    default:
      return 'Belum Terhubung';
  }
}

export function formatCampaignStatusLabel(status: Campaign['status']): string {
  switch (status) {
    case 'ACTIVE':
      return 'Aktif';
    case 'PAUSED':
      return 'Dijeda';
    case 'ENDED':
      return 'Selesai';
    default:
      return status;
  }
}

export function formatContentStatusLabel(status: ContentCalendarItem['status']): string {
  switch (status) {
    case 'IDEA':
      return 'Ide Konten';
    case 'DRAFTED':
      return 'Draf Siap';
    case 'SCHEDULED':
      return 'Terjadwal';
    case 'PUBLISHED':
      return 'Sudah Tayang';
    default:
      return status;
  }
}

export function formatContentTypeLabel(type: ContentCalendarItem['contentType']): string {
  switch (type) {
    case 'CAPTION':
      return 'Teks Caption';
    case 'DESCRIPTION':
      return 'Deskripsi Produk';
    case 'VIDEO_SCRIPT':
      return 'Naskah Video';
    default:
      return type;
  }
}

export function formatTaskStatusLabel(status: TeamTask['status']): string {
  switch (status) {
    case 'TODO':
      return 'Belum Dikerjakan';
    case 'IN_PROGRESS':
      return 'Sedang Dikerjakan';
    case 'DONE':
      return 'Selesai';
    default:
      return status;
  }
}

export function formatTeamMemberStatusLabel(status: TeamMember['status']): string {
  switch (status) {
    case 'ACTIVE':
      return 'Aktif';
    case 'OFFLINE':
      return 'Sedang Offline';
    default:
      return status;
  }
}

export function formatTxPaymentMethodLabel(method: FinanceTransaction['paymentMethod']): string {
  switch (method) {
    case 'TRANSFER_BCA':
      return 'Transfer Bank';
    case 'QRIS':
      return 'QRIS';
    case 'MARKETPLACE_ESCROW':
      return 'Saldo Marketplace';
    case 'VIRTUAL_ACCOUNT':
      return 'Virtual Account';
    case 'KAS':
      return 'Kas Tunai';
    default:
      return method;
  }
}

export function formatTxSourceLabel(source: DataSourceType): string {
  switch (source) {
    case 'ACTUAL':
      return 'Transaksi Nyata';
    case 'ESTIMATED':
      return 'Estimasi';
    case 'DEMO':
      return 'Data Contoh';
    default:
      return source;
  }
}

export function formatWaIntentLabel(intent?: WaIntentCategory): string {
  switch (intent) {
    case 'TANYA_STOK':
      return 'Cek Stok Supplier';
    case 'TANYA_STATUS_PROSES':
      return 'Tanya Status Proses';
    case 'KIRIM_INVOICE':
      return 'Kirim Invoice';
    case 'KIRIM_STATUS_PESANAN':
      return 'Kabar Status Pesanan';
    case 'KIRIM_STATUS_STOK':
      return 'Info Ketersediaan Stok';
    case 'KONFIRMASI_COD':
      return 'Konfirmasi Pesanan COD';
    case 'MINTA_BUKTI_BAYAR':
      return 'Minta Bukti Transfer';
    case 'KIRIM_PO':
      return 'Kirim Purchase Order';
    case 'MINTA_RESI':
      return 'Minta Nomor Resi';
    case 'UMUM':
    default:
      return 'Pesan Umum';
  }
}

export interface DailyWorkflowStageSummary {
  stepNumber: number;
  key: 'incoming' | 'validation' | 'po_supplier' | 'processing' | 'shipping';
  title: string;
  subtitle: string;
  targetPage: NavPage;
  ctaLabel: string;
  count: number;
  secondaryCountLabel?: string;
  valueTotal: number;
  orderIds: string[];
  urgency: 'normal' | 'attention';
}

export function buildDailyWorkflowStages(
  orders: Order[],
  purchaseOrders: PurchaseOrder[]
): DailyWorkflowStageSummary[] {
  const poOrderIds = new Set<string>();
  for (const po of purchaseOrders) {
    for (const item of po.items) {
      poOrderIds.add(item.orderId);
    }
  }

  const incomingOrders = orders.filter((o) => o.fulfillmentStatus === 'NEW');
  const validationOrders = orders.filter(
    (o) =>
      o.fulfillmentStatus === 'VERIFICATION' ||
      (o.fulfillmentStatus === 'NEW' && needsPaymentOrCodVerification(o))
  );
  const readyForPoOrders = orders.filter(
    (o) =>
      (o.fulfillmentStatus === 'VERIFIED' || o.fulfillmentStatus === 'WAITING FOR SUPPLIER') &&
      !poOrderIds.has(o.id)
  );
  const processingOrders = orders.filter(
    (o) =>
      o.fulfillmentStatus === 'SUPPLIER PROCESSING' ||
      o.fulfillmentStatus === 'READY TO SHIP' ||
      ((o.fulfillmentStatus === 'VERIFIED' || o.fulfillmentStatus === 'WAITING FOR SUPPLIER') &&
        poOrderIds.has(o.id))
  );
  const shippingOrders = orders.filter(
    (o) =>
      o.fulfillmentStatus === 'SHIPPED' ||
      o.fulfillmentStatus === 'FAILED DELIVERY' ||
      o.fulfillmentStatus === 'RETURNED' ||
      o.fulfillmentStatus === 'DISPUTED'
  );

  const sumValue = (list: Order[]) => list.reduce((acc, o) => acc + o.totalOrderValue, 0);

  return [
    {
      stepNumber: 1,
      key: 'incoming',
      title: 'Pesanan Masuk',
      subtitle: 'Catat & cek kelengkapan data pesanan baru',
      targetPage: 'orders',
      ctaLabel: 'Buka Daftar Pesanan',
      count: incomingOrders.length,
      valueTotal: sumValue(incomingOrders),
      orderIds: incomingOrders.map((o) => o.id),
      urgency: incomingOrders.length > 0 ? 'attention' : 'normal',
    },
    {
      stepNumber: 2,
      key: 'validation',
      title: 'Cek Bayar & COD',
      subtitle: 'Pastikan uang masuk atau pembeli COD siap bayar',
      targetPage: 'payment-validation',
      ctaLabel: 'Validasi Pembayaran',
      count: validationOrders.length,
      valueTotal: sumValue(validationOrders),
      orderIds: validationOrders.map((o) => o.id),
      urgency: validationOrders.length > 0 ? 'attention' : 'normal',
    },
    {
      stepNumber: 3,
      key: 'po_supplier',
      title: 'Pesan ke Supplier (PO)',
      subtitle: 'Terbitkan PO hanya untuk pesanan yang lolos validasi',
      targetPage: 'fulfillment',
      ctaLabel: 'Buat PO Supplier',
      count: readyForPoOrders.length,
      valueTotal: sumValue(readyForPoOrders),
      orderIds: readyForPoOrders.map((o) => o.id),
      urgency: readyForPoOrders.length > 0 ? 'attention' : 'normal',
    },
    {
      stepNumber: 4,
      key: 'processing',
      title: 'Proses & Input Resi',
      subtitle: 'Pantau pengemasan supplier dan minta nomor resi',
      targetPage: 'fulfillment',
      ctaLabel: 'Input Resi & Follow-up',
      count: processingOrders.length,
      valueTotal: sumValue(processingOrders),
      orderIds: processingOrders.map((o) => o.id),
      urgency: 'normal',
    },
    {
      stepNumber: 5,
      key: 'shipping',
      title: 'Lacak Pengiriman',
      subtitle: 'Pantau paket di ekspedisi sampai diterima pembeli',
      targetPage: 'world',
      ctaLabel: 'Lacak Pengiriman',
      count: shippingOrders.length,
      valueTotal: sumValue(shippingOrders),
      orderIds: shippingOrders.map((o) => o.id),
      urgency: shippingOrders.some((o) => o.fulfillmentStatus !== 'SHIPPED') ? 'attention' : 'normal',
    },
  ];
}

export interface BlockedFulfillmentItem {
  order: Order;
  reason: string;
  targetPage: NavPage;
}

export interface FulfillmentQueuePartition {
  readyForPo: Order[];
  blockedByValidation: BlockedFulfillmentItem[];
}

export function partitionFulfillmentQueue(
  orders: Order[],
  purchaseOrders: PurchaseOrder[] = []
): FulfillmentQueuePartition {
  const poOrderIds = new Set<string>();
  for (const po of purchaseOrders) {
    for (const item of po.items) {
      poOrderIds.add(item.orderId);
    }
  }

  const readyForPo: Order[] = [];
  const blockedByValidation: BlockedFulfillmentItem[] = [];

  for (const order of orders) {
    if (poOrderIds.has(order.id)) continue;

    if (order.fulfillmentStatus === 'VERIFIED' || order.fulfillmentStatus === 'WAITING FOR SUPPLIER') {
      readyForPo.push(order);
    } else if (order.fulfillmentStatus === 'NEW' || order.fulfillmentStatus === 'VERIFICATION') {
      const reason =
        order.paymentMethod === 'COD'
          ? 'Pesanan COD perlu cek risiko & konfirmasi WA pembeli sebelum PO dibuat.'
          : order.paymentStatus !== 'PAID'
          ? 'Pembayaran belum tervalidasi lunas di langkah Cek Bayar & COD.'
          : 'Pesanan masih di tahap validasi awal sebelum bisa diterbitkan ke supplier.';
      blockedByValidation.push({
        order,
        reason,
        targetPage: 'payment-validation',
      });
    }
  }

  return { readyForPo, blockedByValidation };
}

export interface OrderNextGuidance {
  stepNumber: number;
  stepLabel: string;
  title: string;
  description: string;
  actionLabel: string;
  targetPage: NavPage;
  tone: 'info' | 'warning' | 'success' | 'danger';
}

export function getOrderNextGuidance(order: Order, hasLinkedPo: boolean): OrderNextGuidance {
  switch (order.fulfillmentStatus) {
    case 'NEW':
      return {
        stepNumber: 2,
        stepLabel: 'Langkah Berikutnya: Cek Pembayaran & Risiko',
        title:
          order.paymentMethod === 'COD'
            ? 'Periksa risiko COD dan konfirmasi ke pembeli'
            : 'Periksa pembayaran masuk & kelengkapan alamat',
        description:
          'Pesanan baru tidak disarankan langsung dipesan ke supplier sebelum lolos tahap Cek Bayar & COD.',
        actionLabel: 'Lanjut ke Cek Bayar & COD',
        targetPage: 'payment-validation',
        tone: 'warning',
      };
    case 'VERIFICATION':
      return {
        stepNumber: 2,
        stepLabel: 'Sedang di Tahap Cek Bayar & COD',
        title: 'Selesaikan verifikasi agar siap pesan ke supplier',
        description:
          'Cek mutasi/escrow atau skor risiko COD lalu setujui untuk membuka akses pembuatan PO.',
        actionLabel: 'Selesaikan di Cek Bayar & COD',
        targetPage: 'payment-validation',
        tone: 'warning',
      };
    case 'VERIFIED':
    case 'WAITING FOR SUPPLIER':
      if (!hasLinkedPo) {
        return {
          stepNumber: 3,
          stepLabel: 'Langkah Berikutnya: Pesan ke Supplier (PO)',
          title: 'Pesanan sudah lolos verifikasi dan siap dibuatkan PO',
          description:
            'Terbitkan Purchase Order dan kirim pesan rincian barang ke supplier terkait.',
          actionLabel: 'Buat PO di Menu Supplier',
          targetPage: 'fulfillment',
          tone: 'info',
        };
      }
      return {
        stepNumber: 3,
        stepLabel: 'PO Sudah Dibuat — Pantau Supplier',
        title: 'Tunggu konfirmasi stok & jadwal kirim dari supplier',
        description:
          'Gunakan menu Pesan ke Supplier (PO) untuk follow-up atau memperbarui status pengemasan.',
        actionLabel: 'Pantau PO di Supplier',
        targetPage: 'fulfillment',
        tone: 'info',
      };
    case 'SUPPLIER PROCESSING':
    case 'READY TO SHIP':
      return {
        stepNumber: 4,
        stepLabel: 'Langkah Berikutnya: Input Nomor Resi',
        title: 'Masukkan nomor resi begitu paket diserahkan ke kurir',
        description:
          'Setelah resi diisi, status otomatis bergerak ke Dikirim dan bisa dilacak pada peta rute.',
        actionLabel: 'Input Resi Pengiriman',
        targetPage: 'fulfillment',
        tone: 'info',
      };
    case 'SHIPPED':
      return {
        stepNumber: 5,
        stepLabel: 'Paket Sedang Dalam Perjalanan',
        title: 'Pantau pengiriman sampai diterima pembeli',
        description:
          'Periksa estimasi rute kurir di peta pengiriman dan tandai selesai jika barang sudah sampai.',
        actionLabel: 'Lacak di Peta Pengiriman',
        targetPage: 'world',
        tone: 'info',
      };
    case 'DELIVERED':
    case 'COMPLETED':
      return {
        stepNumber: 5,
        stepLabel: 'Siklus Pesanan Selesai',
        title: 'Pesanan tuntas dan laba bersih tercatat di laporan keuangan',
        description:
          'Periksa laporan pemasukan dan selisih margin aktual di menu Keuangan jika diperlukan.',
        actionLabel: 'Lihat Catatan Keuangan',
        targetPage: 'finance',
        tone: 'success',
      };
    case 'FAILED DELIVERY':
    case 'RETURNED':
    case 'DISPUTED':
    case 'REFUNDED':
      return {
        stepNumber: 5,
        stepLabel: 'Butuh Penanganan Kendala',
        title: 'Hubungi pembeli atau supplier untuk penyelesaian kendala',
        description:
          'Cek riwayat chat WhatsApp dan selesaikan retur/komplain agar tidak menahan arus kas.',
        actionLabel: 'Buka Chat Pembeli & Supplier',
        targetPage: 'inbox',
        tone: 'danger',
      };
    case 'CANCELLED':
    default:
      return {
        stepNumber: 1,
        stepLabel: 'Pesanan Dibatalkan',
        title: 'Tidak ada tindakan operasional lanjutan',
        description: 'Pesanan ini telah dibatalkan dan tidak diteruskan ke supplier.',
        actionLabel: 'Lihat Data Keuangan',
        targetPage: 'finance',
        tone: 'info',
      };
  }
}

export const ORDER_CORE_FILTER_GROUPS: {
  id: 'ALL' | 'INCOMING' | 'VALIDATION' | 'PO_READY' | 'PROCESSING' | 'SHIPPED' | 'DONE' | 'ISSUE';
  label: string;
  statuses: OrderStatus[] | null;
}[] = [
  { id: 'ALL', label: 'Semua', statuses: null },
  { id: 'INCOMING', label: '1. Baru Masuk', statuses: ['NEW'] },
  { id: 'VALIDATION', label: '2. Cek Bayar & COD', statuses: ['VERIFICATION'] },
  {
    id: 'PO_READY',
    label: '3. Siap PO Supplier',
    statuses: ['VERIFIED', 'WAITING FOR SUPPLIER'],
  },
  {
    id: 'PROCESSING',
    label: '4. Dikemas & Siap Kirim',
    statuses: ['SUPPLIER PROCESSING', 'READY TO SHIP'],
  },
  { id: 'SHIPPED', label: '5. Dikirim', statuses: ['SHIPPED'] },
  { id: 'DONE', label: 'Selesai', statuses: ['DELIVERED', 'COMPLETED'] },
  {
    id: 'ISSUE',
    label: 'Kendala / Batal',
    statuses: ['FAILED DELIVERY', 'RETURNED', 'DISPUTED', 'REFUNDED', 'CANCELLED'],
  },
];
