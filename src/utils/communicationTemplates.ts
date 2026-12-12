import {
  CommunicationChannelId,
  CommunicationGatewayConfig,
  CommunicationPartyType,
  Customer,
  Order,
  Product,
  PurchaseOrder,
  Supplier,
  WaIntentCategory,
} from '../types/domain';
import { formatDateID, formatIDR, ORDER_STATUS_META } from './formatters';
import { getDeterministicUniqueCode } from './paymentValidationAutomation';

export interface ExtensibleChannelMetadata {
  id: CommunicationChannelId;
  label: string;
  providerName: string;
  readinessLabel: string;
}

export const EXTENSIBLE_CHANNEL_CATALOG: ExtensibleChannelMetadata[] = [
  {
    id: 'whatsapp',
    label: 'WhatsApp Gateway',
    providerName: 'Fonnte / WA Cloud API',
    readinessLabel: 'Aktif Terpusat',
  },
  {
    id: 'instagram',
    label: 'Instagram DM',
    providerName: 'Meta Graph Messaging',
    readinessLabel: 'Slot Adapter Siap',
  },
  {
    id: 'facebook_messenger',
    label: 'Facebook Messenger',
    providerName: 'Meta Page Webhook',
    readinessLabel: 'Slot Adapter Siap',
  },
  {
    id: 'telegram',
    label: 'Telegram Bot',
    providerName: 'Telegram Bot API',
    readinessLabel: 'Siap Ekspansi',
  },
  {
    id: 'email',
    label: 'Email Transaksional',
    providerName: 'SMTP / Resend',
    readinessLabel: 'Siap Ekspansi',
  },
];

export const DEFAULT_COMMUNICATION_CONFIG: CommunicationGatewayConfig = {
  activeWhatsappProvider: 'fonnte',
  defaultCountryCode: '62',
  autoNotifyBuyerOnOrderCreated: false,
  autoNotifyBuyerOnShipped: true,
  autoNotifySupplierOnPoCreated: true,
  enabledChannels: ['whatsapp', 'instagram', 'facebook_messenger', 'email', 'website_chat'],
  whatsappBusinessTemplates: [
    {
      id: 'tpl-inv',
      intent: 'KIRIM_INVOICE',
      templateName: 'dropship_invoice_notification',
      category: 'UTILITY',
      languageCode: 'id',
      bodyPreview:
        'Halo {{1}}, berikut invoice resmi pesanan {{2}} senilai {{3}}. Status pembayaran: {{4}}.',
    },
    {
      id: 'tpl-status',
      intent: 'KIRIM_STATUS_PESANAN',
      templateName: 'dropship_order_status_update',
      category: 'UTILITY',
      languageCode: 'id',
      bodyPreview:
        'Update pesanan {{1}}: saat ini berstatus {{2}}. Kurir {{3}} (Resi: {{4}}).',
    },
    {
      id: 'tpl-cod',
      intent: 'KONFIRMASI_COD',
      templateName: 'dropship_cod_verification',
      category: 'UTILITY',
      languageCode: 'id',
      bodyPreview:
        'Halo {{1}}, mohon konfirmasi pesanan COD {{2}} senilai {{3}} ke {{4}} dengan membalas SIAP TERIMA.',
    },
    {
      id: 'tpl-sup-stock',
      intent: 'TANYA_STOK',
      templateName: 'supplier_stock_inquiry',
      category: 'UTILITY',
      languageCode: 'id',
      bodyPreview:
        'Halo tim {{1}}, mohon cek ketersediaan stok SKU {{2}} sebanyak {{3}} unit untuk pengiriman hari ini.',
    },
    {
      id: 'tpl-sup-po',
      intent: 'KIRIM_PO',
      templateName: 'supplier_po_dispatch',
      category: 'UTILITY',
      languageCode: 'id',
      bodyPreview:
        'Purchase Order {{1}} untuk {{2}} item telah diterbitkan. Mohon proses packing dropship & update resi.',
    },
  ],
};

export interface WaIntentOption {
  intent: WaIntentCategory;
  party: CommunicationPartyType | 'BOTH';
  label: string;
  shortDesc: string;
}

export const WA_INTENT_OPTIONS: WaIntentOption[] = [
  {
    intent: 'TANYA_STOK',
    party: 'SUPPLIER',
    label: 'Tanya Stok Supplier',
    shortDesc: 'Cek ketersediaan varian & jumlah unit siap kirim sebelum rilis PO.',
  },
  {
    intent: 'TANYA_STATUS_PROSES',
    party: 'SUPPLIER',
    label: 'Tanya Status Proses PO',
    shortDesc: 'Follow-up progres packing, QC, dan antrean pickup di gudang supplier.',
  },
  {
    intent: 'KIRIM_PO',
    party: 'SUPPLIER',
    label: 'Kirim PO & Label Dropship',
    shortDesc: 'Kirim detail item, alamat tujuan, dan instruksi pengirim toko.',
  },
  {
    intent: 'MINTA_RESI',
    party: 'SUPPLIER',
    label: 'Minta Nomor Resi',
    shortDesc: 'Tagih resi pengiriman untuk pesanan yang melewati SLA cut-off.',
  },
  {
    intent: 'KIRIM_INVOICE',
    party: 'CUSTOMER',
    label: 'Kirim Invoice Pelanggan',
    shortDesc: 'Rincian tagihan resmi, daftar produk, ongkir, diskon, dan status bayar.',
  },
  {
    intent: 'KIRIM_STATUS_PESANAN',
    party: 'CUSTOMER',
    label: 'Kirim Status Pesanan & Resi',
    shortDesc: 'Informasi progres terkini, kurir ekspedisi, dan nomor resi pelacakan.',
  },
  {
    intent: 'KIRIM_STATUS_STOK',
    party: 'BOTH',
    label: 'Kirim Status Stok',
    shortDesc: 'Update ketersediaan stok varian untuk pembeli atau sinkronisasi stok dengan supplier.',
  },
  {
    intent: 'KONFIRMASI_COD',
    party: 'CUSTOMER',
    label: 'Konfirmasi COD & Patokan',
    shortDesc: 'Validasi kesiapan bayar tunai di tempat dan patokan alamat pengiriman.',
  },
  {
    intent: 'MINTA_BUKTI_BAYAR',
    party: 'CUSTOMER',
    label: 'Follow-Up Pembayaran',
    shortDesc: 'Pengingat nominal transfer + kode unik 3 digit agar segera diproses.',
  },
];

export function normalizeIndonesianPhone(rawPhone: string, countryCode = '62'): string {
  const digits = rawPhone.replace(/[^0-9]/g, '');
  if (!digits) return '';
  if (digits.startsWith(countryCode)) return digits;
  if (digits.startsWith('0')) return `${countryCode}${digits.slice(1)}`;
  if (digits.startsWith('8')) return `${countryCode}${digits}`;
  return digits;
}

export function buildBuyerInvoiceMessage(params: {
  businessName: string;
  order: Order;
  customer?: Customer;
}): string {
  const { businessName, order } = params;
  const itemLines = order.items
    .map(
      (it, idx) =>
        `${idx + 1}. ${it.productName} (${it.variantName}) x${it.quantity} = ${formatIDR(
          it.sellingPrice * it.quantity
        )}`
    )
    .join('\n');

  const uniqueCode = getDeterministicUniqueCode(order.orderNumber);
  const payNote =
    order.paymentStatus === 'PAID'
      ? `Status Pembayaran: LUNAS (${order.paymentReference || order.paymentMethod || 'Terverifikasi'})`
      : order.paymentMethod === 'COD'
        ? `Metode: Bayar di Tempat (COD) — Mohon siapkan uang tunai ${formatIDR(order.totalOrderValue)} saat kurir tiba.`
        : `Status Pembayaran: ${order.paymentStatus}\nMohon selesaikan pembayaran sebesar ${formatIDR(
            order.totalOrderValue + uniqueCode
          )} (termasuk kode unik ${uniqueCode}) ke BCA 8820194410 a.n. ${businessName}.`;

  return [
    `*INVOICE RESMI — ${businessName}*`,
    `No. Pesanan: *${order.orderNumber}*`,
    `Tanggal: ${formatDateID(order.orderDate, true)}`,
    `Kepada: ${order.customerName}`,
    `Alamat: ${order.shippingAddress}`,
    ``,
    `*Rincian Item:*`,
    itemLines,
    ``,
    `Subtotal: ${formatIDR(order.subtotal)}`,
    order.discount > 0 ? `Diskon: -${formatIDR(order.discount)}` : null,
    `Ongkir (${order.shippingProvider}): ${formatIDR(order.shippingFeeCharged)}`,
    `*Total Tagihan: ${formatIDR(order.totalOrderValue)}*`,
    ``,
    payNote,
    ``,
    `Terima kasih telah berbelanja di ${businessName}.`,
  ]
    .filter((line): line is string => line !== null)
    .join('\n');
}

export function buildBuyerOrderStatusMessage(params: {
  businessName: string;
  order: Order;
}): string {
  const { businessName, order } = params;
  const statusLabel = ORDER_STATUS_META[order.fulfillmentStatus].label;
  const trackingLine = order.trackingNumber
    ? `No. Resi: *${order.trackingNumber}* (${order.shippingProvider})`
    : `Ekspedisi: ${order.shippingProvider} (Resi sedang diproses)`;

  const nextHint =
    order.fulfillmentStatus === 'SHIPPED'
      ? 'Paket Anda sedang dalam perjalanan menuju alamat tujuan. Mohon pastikan nomor HP aktif.'
      : order.fulfillmentStatus === 'DELIVERED' || order.fulfillmentStatus === 'COMPLETED'
        ? 'Paket telah diterima. Apabila ada kendala produk, silakan balas pesan ini dalam 2x24 jam.'
        : order.fulfillmentStatus === 'SUPPLIER PROCESSING' || order.fulfillmentStatus === 'READY TO SHIP'
          ? 'Tim gudang sedang menyiapkan pengemasan & QC fisik sebelum diserahkan ke kurir.'
          : 'Tim admin kami sedang memverifikasi pesanan agar segera diteruskan ke pengemasan.';

  return [
    `Halo Kak *${order.customerName}*, berikut update pesanan dari *${businessName}*:`,
    ``,
    `No. Pesanan: *${order.orderNumber}*`,
    `Status Terkini: *${statusLabel}*`,
    trackingLine,
    `Produk: ${order.items.map((i) => `${i.productName} (${i.quantity}x)`).join(', ')}`,
    ``,
    nextHint,
  ].join('\n');
}

export function buildBuyerStockStatusMessage(params: {
  businessName: string;
  customerName: string;
  product?: Product;
  order?: Order;
}): string {
  const { businessName, customerName, product, order } = params;
  if (product) {
    const variantLines = product.variants
      .map(
        (v) =>
          `- ${v.name} (${v.sku}): ${
            v.supplierStock > 0 ? `Ready ${v.supplierStock} unit` : 'Stok Habis (Restock)'
          } · ${formatIDR(v.sellingPrice)}`
      )
      .join('\n');
    return [
      `Halo Kak *${customerName}*, berikut status stok terkini di *${businessName}* untuk produk *${product.name}*:`,
      ``,
      variantLines,
      ``,
      `Pesanan sebelum pukul 15.00 WIB diproses kirim di hari yang sama. Balas pesan ini jika ingin kami bantu buatkan pesanan.`,
    ].join('\n');
  }

  const orderItemsText = order
    ? order.items.map((i) => `- ${i.productName} (${i.variantName}) x${i.quantity}: Ready & Terkunci`).join('\n')
    : '- Stok produk utama tersedia';

  return [
    `Halo Kak *${customerName}*, kami informasikan status stok untuk pesanan Anda di *${businessName}*:`,
    ``,
    orderItemsText,
    ``,
    `Semua item siap diproses untuk pengiriman sesuai jadwal.`,
  ].join('\n');
}

export function buildSupplierStockInquiryMessage(params: {
  businessName: string;
  supplier: Supplier;
  order?: Order;
  product?: Product;
}): string {
  const { businessName, supplier, order, product } = params;
  if (order) {
    const lines = order.items
      .map(
        (it) =>
          `- ${it.productName} | Varian: ${it.variantName} | SKU: ${it.sku} | Qty: *${it.quantity} pcs*`
      )
      .join('\n');
    return [
      `Halo *${supplier.contactPerson}* (${supplier.name}), kami dari *${businessName}*.`,
      ``,
      `Mohon konfirmasi ketersediaan stok & kesiapan kirim hari ini untuk order *${order.orderNumber}*:`,
      lines,
      `Kurir tujuan: ${order.shippingProvider} (${order.shippingAddress})`,
      ``,
      `Mohon balas *"READY"* jika stok aman sebelum cut-off, atau infokan sisa stok/estimasi restock.`,
    ].join('\n');
  }

  if (product) {
    const link = product.supplierLinks.find((l) => l.supplierId === supplier.id);
    return [
      `Halo *${supplier.contactPerson}* (${supplier.name}), kami dari *${businessName}*.`,
      ``,
      `Mohon update stok real-time untuk produk *${product.name}* (SKU ${link?.supplierSku || product.sku}).`,
      `Di catatan sistem kami tersisa ${link?.stockAvailable ?? 0} unit. Apakah stok fisik di gudang masih aman untuk order hari ini?`,
    ].join('\n');
  }

  return `Halo *${supplier.contactPerson}* (${supplier.name}), kami dari *${businessName}*. Mohon info update stok produk aktif di gudang hari ini. Terima kasih.`;
}

export function buildSupplierProcessStatusMessage(params: {
  businessName: string;
  supplier: Supplier;
  order?: Order;
  po?: PurchaseOrder;
}): string {
  const { businessName, supplier, order, po } = params;
  const refLabel = po ? `PO *${po.poNumber}*` : order ? `Order *${order.orderNumber}*` : 'pesanan aktif';
  const itemLines = po
    ? po.items.map((i) => `- ${i.orderNumber}: ${i.productName} (${i.variantName}) x${i.quantity}`).join('\n')
    : order
      ? order.items.map((i) => `- ${i.productName} (${i.variantName}) x${i.quantity}`).join('\n')
      : '';

  return [
    `Halo *${supplier.contactPerson}* (${supplier.name}), kami dari *${businessName}*.`,
    ``,
    `Ingin menanyakan status proses & pengemasan untuk ${refLabel}:`,
    itemLines,
    ``,
    `Apakah paket sudah selesai QC / siap diserahkan ke kurir hari ini? Jika sudah ada nomor resi mohon dapat diinfokan di chat ini. Terima kasih.`,
  ]
    .filter(Boolean)
    .join('\n');
}

export function buildSupplierPoDispatchMessage(params: {
  businessName: string;
  supplier: Supplier;
  po: PurchaseOrder;
  orders: Order[];
}): string {
  const { businessName, supplier, po, orders } = params;
  const orderMap = new Map(orders.map((o) => [o.id, o]));
  const itemLines = po.items
    .map((item) => {
      const ord = orderMap.get(item.orderId);
      return `- ${item.orderNumber}: ${item.productName} (${item.variantName}) x${item.quantity} | Tujuan: ${
        ord ? `${ord.customerName} (${ord.shippingAddress}) via ${ord.shippingProvider}` : '-'
      }`;
    })
    .join('\n');

  return [
    `*PURCHASE ORDER RESMI — ${po.poNumber}*`,
    `Dari: *${businessName}* (Dropship White-Label)`,
    `Kepada: ${supplier.name} (${supplier.contactPerson})`,
    ``,
    `*Daftar Pengiriman:*`,
    itemLines,
    ``,
    `Instruksi: ${po.instructions}`,
    `Total Estimasi HPP: ${formatIDR(po.totalExpectedCost)}`,
    ``,
    `Mohon balas pesan ini untuk konfirmasi proses & kirimkan nomor resi setelah pickup kurir.`,
  ].join('\n');
}

export function buildSupplierStockSyncMessage(params: {
  businessName: string;
  supplier: Supplier;
  product?: Product;
}): string {
  const { businessName, supplier, product } = params;
  if (product) {
    const link = product.supplierLinks.find((l) => l.supplierId === supplier.id);
    return [
      `Halo *${supplier.contactPerson}* (${supplier.name}), update status stok dari *${businessName}*:`,
      `SKU ${product.sku} (${product.name}) di katalog toko kami tercatat ${link?.stockAvailable ?? 0} unit.`,
      `Mohon konfirmasi apabila ada penyesuaian stok atau harga beli terbaru agar katalog kami tetap sinkron.`,
    ].join('\n');
  }
  return `Halo *${supplier.contactPerson}*, berikut permintaan sinkronisasi status stok harian dari *${businessName}*. Mohon kirimkan daftar SKU yang stoknya menipis (< 10 unit).`;
}

export function buildWhatsAppCloudTemplatePayload(params: {
  recipientPhone: string;
  intent: WaIntentCategory;
  config: CommunicationGatewayConfig;
  parameters: string[];
}): Record<string, unknown> {
  const { recipientPhone, intent, config, parameters } = params;
  const tpl =
    config.whatsappBusinessTemplates.find((t) => t.intent === intent) ||
    config.whatsappBusinessTemplates[0];

  return {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to: normalizeIndonesianPhone(recipientPhone, config.defaultCountryCode),
    type: 'template',
    template: {
      name: tpl?.templateName || 'dropship_operational_update',
      language: { code: tpl?.languageCode || 'id' },
      components: [
        {
          type: 'body',
          parameters: parameters.map((text) => ({ type: 'text', text })),
        },
      ],
    },
  };
}
