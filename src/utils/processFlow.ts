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
import { hasAllSuppliersCoveredByPo } from './multiSkuOrder';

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
    case 'REJECTED_BY_SUPPLIER':
      return 'Ditolak Supplier';
    case 'PRICE_CHANGED':
      return 'Harga Berubah';
    case 'DELAYED':
      return 'Terlambat (Overdue SLA)';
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
    case 'FAILED':
      return 'Gagal Tayang';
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
  const incomingOrders = orders.filter(
    (o) => o.fulfillmentStatus === 'VERIFICATION' || o.fulfillmentStatus === 'NEW'
  );
  const validationOrders = orders.filter(
    (o) =>
      (o.fulfillmentStatus === 'VERIFICATION' || o.fulfillmentStatus === 'NEW') &&
      needsPaymentOrCodVerification(o)
  );
  const readyForPoOrders = orders.filter(
    (o) =>
      (o.fulfillmentStatus === 'VERIFIED' || o.fulfillmentStatus === 'WAITING FOR SUPPLIER') &&
      !hasAllSuppliersCoveredByPo(o, purchaseOrders)
  );
  const processingOrders = orders.filter(
    (o) =>
      o.fulfillmentStatus === 'SUPPLIER PROCESSING' ||
      o.fulfillmentStatus === 'READY TO SHIP' ||
      ((o.fulfillmentStatus === 'VERIFIED' || o.fulfillmentStatus === 'WAITING FOR SUPPLIER') &&
        hasAllSuppliersCoveredByPo(o, purchaseOrders))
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
      title: 'Audit Stok, Alamat & Margin',
      subtitle: 'Pastikan stok supplier ready, ongkir RajaOngkir pas & margin positif',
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
      title: 'Invoice & Validasi Bayar/COD',
      subtitle: 'Kirim invoice ke pembeli, lalu pastikan pembayaran masuk atau COD terkonfirmasi',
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
      title: 'Terbitkan PO ke Supplier',
      subtitle: 'Terbitkan PO hanya untuk pesanan yang lolos audit & validasi bayar/COD',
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
      title: 'Kirim PO, Kemas QC & Resi',
      subtitle: 'Kirim WA PO, konfirmasi antrean, pantau packing & input nomor resi',
      targetPage: 'fulfillment',
      ctaLabel: 'Kelola PO & Input Resi',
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
  const readyForPo: Order[] = [];
  const blockedByValidation: BlockedFulfillmentItem[] = [];

  for (const order of orders) {
    if (hasAllSuppliersCoveredByPo(order, purchaseOrders)) continue;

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
    case 'VERIFICATION':
      return {
        stepNumber: 1,
        stepLabel: 'Tahap 1/8: Audit Pra-PO & Validasi Bayar/COD',
        title:
          order.paymentMethod === 'COD'
            ? 'Audit duplikat, alamat, stok supplier & margin, lalu konfirmasi COD'
            : 'Audit duplikat, alamat, stok supplier & margin sebelum verifikasi bayar',
        description:
          'Proses berurutan: audit duplikat & riwayat pelanggan, alamat & ongkir RajaOngkir, verifikasi stok & siap supplier, margin bersih, kirim invoice ke pembeli, lalu validasi pembayaran/COD.',
        actionLabel: 'Selesaikan di Cek Bayar & COD',
        targetPage: 'payment-validation',
        tone: 'warning',
      };
    case 'VERIFIED':
    case 'WAITING FOR SUPPLIER':
      if (!hasLinkedPo) {
        return {
          stepNumber: 3,
          stepLabel: 'Tahap 2/8: Terbitkan Purchase Order (PO)',
          title: 'Pesanan lolos 5/5 audit & siap diterbitkan PO white-label',
          description:
            'Kabari pembeli pesanan lolos verifikasi, terbitkan PO ke supplier, lalu kirim rincian PO via WhatsApp.',
          actionLabel: 'Buat PO di Menu Supplier',
          targetPage: 'fulfillment',
          tone: 'info',
        };
      }
      return {
        stepNumber: 3,
        stepLabel: 'Tahap 3/8: Kirim PO WA & Konfirmasi Supplier',
        title: 'Kirim PO via WA & tunggu konfirmasi jadwal packing supplier',
        description:
          'Pastikan rincian PO white-label terkirim ke WA supplier dan supplier menyanggupi antrean pengemasan.',
        actionLabel: 'Pantau PO di Supplier',
        targetPage: 'fulfillment',
        tone: 'info',
      };
    case 'SUPPLIER PROCESSING':
    case 'READY TO SHIP':
      return {
        stepNumber: 4,
        stepLabel: 'Tahap 4–5/8: Kemas QC & Input Resi',
        title: 'Pantau QC packing lalu input nomor resi & kabari pembeli',
        description:
          'Setelah resi dicatat dan dikirim ke WA pembeli, serahkan ke kurir untuk bergerak ke status Dikirim.',
        actionLabel: 'Input Resi Pengiriman',
        targetPage: 'fulfillment',
        tone: 'info',
      };
    case 'SHIPPED':
      return {
        stepNumber: 5,
        stepLabel: 'Tahap 6/8: Paket Dalam Perjalanan',
        title: 'Pantau tracking ekspedisi sampai diterima pembeli',
        description:
          'Periksa rute kurir, ingatkan pembeli (khususnya COD) untuk penerimaan paket, dan konfirmasi saat tiba.',
        actionLabel: 'Lacak di Peta Pengiriman',
        targetPage: 'world',
        tone: 'info',
      };
    case 'DELIVERED':
    case 'COMPLETED':
      return {
        stepNumber: 5,
        stepLabel:
          order.fulfillmentStatus === 'DELIVERED'
            ? 'Tahap 7/8: Settlement Dana & Pelunasan PO'
            : 'Tahap 8/8: Closing & Laba Bersih Tercatat',
        title:
          order.fulfillmentStatus === 'DELIVERED'
            ? 'Verifikasi dana COD/escrow masuk, lunasi PO supplier & kirim invoice lunas'
            : 'Pesanan tuntas dan laba bersih tercatat di laporan keuangan',
        description:
          'Periksa settlement dana pembeli, status pembayaran PO supplier, serta selisih margin aktual di Keuangan.',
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
  id: 'ALL' | 'VERIFICATION_PHASE' | 'SUPPLIER_PO_PHASE' | 'SHIPPING_PHASE' | 'SETTLEMENT_PHASE' | 'ISSUE';
  label: string;
  statuses: OrderStatus[] | null;
}[] = [
  { id: 'ALL', label: 'Semua', statuses: null },
  {
    id: 'VERIFICATION_PHASE',
    label: '1. Verifikasi & Validasi',
    statuses: ['NEW', 'VERIFICATION'],
  },
  {
    id: 'SUPPLIER_PO_PHASE',
    label: '2. PO & Proses Supplier',
    statuses: ['VERIFIED', 'WAITING FOR SUPPLIER', 'SUPPLIER PROCESSING'],
  },
  {
    id: 'SHIPPING_PHASE',
    label: '3. Pengiriman',
    statuses: ['READY TO SHIP', 'SHIPPED'],
  },
  {
    id: 'SETTLEMENT_PHASE',
    label: '4. Settlement & Selesai',
    statuses: ['DELIVERED', 'COMPLETED'],
  },
  {
    id: 'ISSUE',
    label: 'Kendala / Batal',
    statuses: ['FAILED DELIVERY', 'RETURNED', 'DISPUTED', 'REFUNDED', 'CANCELLED'],
  },
];

export interface GuidedHomePriority {
  stepLabel: string;
  title: string;
  description: string;
  ctaLabel: string;
  targetPage: NavPage;
  count: number;
  tone: 'attention' | 'normal' | 'clear';
}

export function buildGuidedHomePriority(params: {
  stages: DailyWorkflowStageSummary[];
  openChatsCount: number;
  productsCount: number;
}): GuidedHomePriority {
  const { stages, openChatsCount, productsCount } = params;
  const validation = stages.find((s) => s.key === 'validation');
  const incoming = stages.find((s) => s.key === 'incoming');
  const poSupplier = stages.find((s) => s.key === 'po_supplier');
  const processing = stages.find((s) => s.key === 'processing');
  const shipping = stages.find((s) => s.key === 'shipping');

  if (validation && validation.count > 0) {
    return {
      stepLabel: 'Prioritas Utama · Langkah 2',
      title: `Cek bayar & konfirmasi ${validation.count} pesanan sebelum kirim ke supplier`,
      description:
        'Pastikan uang transfer sudah masuk atau pembeli COD sudah dikonfirmasi agar tidak rugi ongkir.',
      ctaLabel: `Cek ${validation.count} Pembayaran`,
      targetPage: 'payment-validation',
      count: validation.count,
      tone: 'attention',
    };
  }

  if (poSupplier && poSupplier.count > 0) {
    return {
      stepLabel: 'Prioritas Utama · Langkah 3',
      title: `Terbitkan PO untuk ${poSupplier.count} pesanan yang sudah siap kirim`,
      description:
        'Pembayaran sudah aman. Kirim pesanan (PO) ke supplier agar barang segera dikemas hari ini.',
      ctaLabel: `Buat ${poSupplier.count} PO Supplier`,
      targetPage: 'fulfillment',
      count: poSupplier.count,
      tone: 'attention',
    };
  }

  if (incoming && incoming.count > 0) {
    return {
      stepLabel: 'Prioritas Utama · Langkah 1',
      title: `Periksa ${incoming.count} pesanan baru masuk`,
      description:
        'Cek kelengkapan alamat pembeli, ketersediaan stok supplier, dan estimasi untung tiap pesanan.',
      ctaLabel: `Buka ${incoming.count} Pesanan`,
      targetPage: 'orders',
      count: incoming.count,
      tone: 'attention',
    };
  }

  if (processing && processing.count > 0) {
    return {
      stepLabel: 'Prioritas Utama · Langkah 3',
      title: `Pantau pengemasan & input resi (${processing.count} pesanan)`,
      description:
        'Tanyakan resi ke supplier jika barang sudah dikirim, lalu kabari pembeli.',
      ctaLabel: 'Kelola PO & Input Resi',
      targetPage: 'fulfillment',
      count: processing.count,
      tone: 'normal',
    };
  }

  if (openChatsCount > 0) {
    return {
      stepLabel: 'Prioritas Utama · Chat Pelanggan',
      title: `Ada ${openChatsCount} percakapan menunggu balasan Anda`,
      description:
        'Balas pertanyaan stok atau kirim detail pesanan ke pembeli dan supplier melalui satu layar.',
      ctaLabel: `Buka ${openChatsCount} Chat`,
      targetPage: 'inbox',
      count: openChatsCount,
      tone: 'normal',
    };
  }

  if (shipping && shipping.count > 0) {
    return {
      stepLabel: 'Pemantauan Pengiriman · Langkah 4',
      title: `${shipping.count} paket sedang dalam perjalanan ke pembeli`,
      description:
        'Pantau status kurir hingga barang diterima dan dana selesai dicairkan.',
      ctaLabel: 'Lacak Pengiriman',
      targetPage: 'world',
      count: shipping.count,
      tone: 'normal',
    };
  }

  if (productsCount === 0) {
    return {
      stepLabel: 'Langkah Pertama Memulai Toko',
      title: 'Cari produk pertama dan supplier tangan pertama Anda',
      description:
        'Ikuti panduan riset singkat untuk menemukan produk laris dengan margin aman.',
      ctaLabel: 'Mulai Riset Produk',
      targetPage: 'research',
      count: 0,
      tone: 'normal',
    };
  }

  return {
    stepLabel: 'Semua Tugas Harian Terkendali',
    title: 'Tidak ada antrean mendesak saat ini',
    description:
      'Anda bisa memeriksa panduan pemula, menambah produk baru, atau meninjau laporan keuangan.',
    ctaLabel: 'Buka Panduan Pemula',
    targetPage: 'beginner-guide',
    count: 0,
    tone: 'clear',
  };
}

