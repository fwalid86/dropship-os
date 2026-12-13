import {
  Conversation,
  NavPage,
  Order,
  PurchaseOrder,
  Shipment,
} from '../types/domain';

export type DropshipFlowPhaseId =
  | 'WA_PRA_ORDER'
  | 'DATA_VERIFIKASI'
  | 'VALIDASI_BAYAR'
  | 'PO_SUPPLIER'
  | 'KIRIM_CLOSING';

export type DropshipFlowBranch =
  | 'main'
  | 'prepaid'
  | 'cod'
  | 'closing'
  | 'exception';

export type DropshipFlowNodeId =
  | 'wa_inbound'
  | 'supplier_stock_check'
  | 'stock_alternative'
  | 'collect_order_data'
  | 'order_audit_5pt'
  | 'send_invoice'
  | 'pay_prepaid_auto'
  | 'pay_manual_transfer'
  | 'pay_cod_scoring'
  | 'hold_or_cancel'
  | 'issue_po_supplier'
  | 'supplier_packing'
  | 'tracking_and_ship'
  | 'in_transit_tracking'
  | 'rts_dispute_handling'
  | 'delivered_settlement'
  | 'closing_completed';

export interface DropshipFlowPhaseSpec {
  id: DropshipFlowPhaseId;
  title: string;
  subtitle: string;
  colStart: number;
  colSpan: number;
}

export interface DropshipFlowNodeSpec {
  id: DropshipFlowNodeId;
  stepCode: string;
  phase: DropshipFlowPhaseId;
  branch: DropshipFlowBranch;
  col: number;
  row: number;
  shortTitle: string;
  title: string;
  workflowStageRef: string;
  actorRole: string;
  sla: string;
  targetPage: NavPage;
  ctaLabel: string;
  inputTrigger: string;
  gateOutput: string;
  sopSteps: string[];
}

export interface DropshipFlowEdgeSpec {
  from: DropshipFlowNodeId;
  to: DropshipFlowNodeId;
  branch: DropshipFlowBranch;
  label: string;
}

export const DROPSHIP_FLOW_PHASES: DropshipFlowPhaseSpec[] = [
  {
    id: 'WA_PRA_ORDER',
    title: 'Fase 1 · Chat WA & Cek Stok',
    subtitle: 'Pesan masuk & verifikasi stok ke supplier',
    colStart: 0,
    colSpan: 1,
  },
  {
    id: 'DATA_VERIFIKASI',
    title: 'Fase 2 · Order, Audit & Invoice',
    subtitle: 'Data kirim, audit 4 poin & kirim invoice WA',
    colStart: 1,
    colSpan: 1,
  },
  {
    id: 'VALIDASI_BAYAR',
    title: 'Fase 3 · Validasi Pembayaran & COD',
    subtitle: 'Gateway otomatis, mutasi bank & skoring COD',
    colStart: 2,
    colSpan: 1,
  },
  {
    id: 'PO_SUPPLIER',
    title: 'Fase 4 · Terbit PO & Pengemasan',
    subtitle: 'PO white-label, kirim WA & kemas QC',
    colStart: 3,
    colSpan: 1,
  },
  {
    id: 'KIRIM_CLOSING',
    title: 'Fase 5 · Kirim, Lacak & Closing',
    subtitle: 'Resi, lacak kurir, settlement & retensi',
    colStart: 4,
    colSpan: 2,
  },
];

export const DROPSHIP_FLOW_NODES: DropshipFlowNodeSpec[] = [
  {
    id: 'wa_inbound',
    stepCode: '01',
    phase: 'WA_PRA_ORDER',
    branch: 'main',
    col: 0,
    row: 0,
    shortTitle: 'Chat WA Masuk Pembeli',
    title: 'Chat WhatsApp Masuk dari Pembeli',
    workflowStageRef: 'Pra-Order · Inbox WA',
    actorRole: 'CS & Order Admin / Agen AI',
    sla: 'Respon < 5 menit',
    targetPage: 'inbox',
    ctaLabel: 'Buka Chat WA Masuk',
    inputTrigger: 'Pesan WhatsApp masuk via Fonnte / WhatsApp Cloud API atau input manual di Inbox.',
    gateOutput: 'Produk, varian, dan jumlah (qty) yang diminati pembeli berhasil teridentifikasi.',
    sopSteps: [
      'Tangkap pesan masuk pembeli beserta produk, varian warna/ukuran, dan jumlah beli.',
      'Jika pembeli menanyakan ketersediaan barang, jangan langsung janji ready sebelum cek stok real-time ke supplier.',
      'Aktifkan Agen AI Chat atau balas cepat dengan template sapaan resmi toko.',
    ],
  },
  {
    id: 'supplier_stock_check',
    stepCode: '02',
    phase: 'WA_PRA_ORDER',
    branch: 'main',
    col: 0,
    row: 1,
    shortTitle: 'Cek Stok ke Supplier',
    title: 'Verifikasi Stok Real-Time ke Supplier',
    workflowStageRef: 'Pra-Order · Inbox WA',
    actorRole: 'CS & Order Admin / Supplier',
    sla: 'Maks 30 menit',
    targetPage: 'inbox',
    ctaLabel: 'Cek Percakapan Supplier',
    inputTrigger: 'Permintaan cek stok diteruskan otomatis/manual ke WhatsApp supplier terkait.',
    gateOutput: 'Supplier membalas stok READY (siap) atau EMPTY/PARTIAL (kosong/kurang).',
    sopSteps: [
      'Kirim pertanyaan stok spesifik SKU/varian dan jumlah permintaan ke WA mitra supplier.',
      'Catat status balasan supplier (STOCK_READY, STOCK_PARTIAL, atau STOCK_EMPTY).',
      'Jika stok kosong atau kurang, alihkan ke cabang penawaran varian/supplier alternatif sebelum membuat order.',
    ],
  },
  {
    id: 'stock_alternative',
    stepCode: '2B',
    phase: 'WA_PRA_ORDER',
    branch: 'exception',
    col: 0,
    row: 2,
    shortTitle: 'Stok Kosong / Alternatif',
    title: 'Penanganan Stok Kosong atau Kurang',
    workflowStageRef: 'Cabang Kendala · Pra-Order',
    actorRole: 'CS & Order Admin',
    sla: 'Segera',
    targetPage: 'products',
    ctaLabel: 'Cek Katalog & Supplier Lain',
    inputTrigger: 'Balasan supplier menyatakan barang habis atau jumlah tersedia lebih kecil dari permintaan.',
    gateOutput: 'Pembeli setuju ganti varian/supplier cadangan, atau chat ditutup tanpa order fiktif.',
    sopSteps: [
      'Cek daftar supplier cadangan pada katalog Produk & Harga untuk SKU yang sama.',
      'Tawarkan opsi warna/varian lain atau estimasi restock kepada pembeli melalui WhatsApp.',
      'Hindari membuat tagihan/invoice sebelum ketersediaan stok alternatif disetujui pembeli.',
    ],
  },
  {
    id: 'collect_order_data',
    stepCode: '03',
    phase: 'DATA_VERIFIKASI',
    branch: 'main',
    col: 1,
    row: 0,
    shortTitle: 'Data Kirim, Ongkir & Buat Order',
    title: 'Kumpulkan Data Kirim, Cek Ongkir & Buat Pesanan',
    workflowStageRef: 'Pra-Order → Tahap 1/8',
    actorRole: 'CS & Order Admin',
    sla: 'Maks 15 menit',
    targetPage: 'orders',
    ctaLabel: 'Buka Pesanan Masuk',
    inputTrigger: 'Stok dikonfirmasi READY dan pembeli menyatakan setuju memesan.',
    gateOutput: 'Nama penerima, WA aktif, alamat lengkap, kurir (ongkir RajaOngkir), dan order masuk ke Tahap 1/8.',
    sopSteps: [
      'Minta data lengkap pembeli: nama penerima, nomor WA aktif, alamat lengkap + kecamatan/kota, serta pilihan metode bayar.',
      'Hitung ongkos kirim riil dari kota gudang supplier ke kota pembeli via RajaOngkir.',
      'Buat pesanan baru ke status Tahap 1/8 (VERIFICATION) agar seluruh audit kelayakan tercatat terstruktur.',
    ],
  },
  {
    id: 'order_audit_5pt',
    stepCode: '04',
    phase: 'DATA_VERIFIKASI',
    branch: 'main',
    col: 1,
    row: 1,
    shortTitle: 'Audit 4 Poin Pra-Bayar',
    title: 'Audit Kelayakan 4 Poin Sebelum Tagih / Setujui COD',
    workflowStageRef: 'Tahap 1/8 · Langkah 1–4',
    actorRole: 'CS & Order Admin',
    sla: 'Maks 45 menit',
    targetPage: 'orders',
    ctaLabel: 'Buka Audit Pra-Bayar',
    inputTrigger: 'Pesanan masuk ke antrean Tahap 1/8 (VERIFICATION) sebelum invoice final ditagihkan atau COD disetujui.',
    gateOutput: '4/4 audit awal lolos: Duplikat 24 Jam & Riwayat → Alamat & Ongkir → Stok & Siap Supplier → Margin Bersih > 0.',
    sopSteps: [
      'Langkah 1 — Audit Duplikat 24 Jam & Riwayat Pelanggan: cegah order ganda pelanggan yang sama serta periksa histori retur/komplain.',
      'Langkah 2 — Audit Alamat, Kurir & Selisih Ongkir: pastikan alamat detail kecamatan dan ongkir tagihan tidak tekor terhadap tarif riil RajaOngkir.',
      'Langkah 3 — Verifikasi Stok & Kesiapan Supplier: pastikan kuantitas stok ready sesuai balasan WA supplier dan kapasitas kirim aktif.',
      'Langkah 4 — Audit Margin Bersih & Penanggulangan: pastikan net profit > 0 (aman ≥ 10%); jika margin 0 atau tidak aman, jalankan prosedur alih/nego supplier, koreksi diskon/iklan/ongkir, atau batalkan pesanan.',
    ],
  },
  {
    id: 'send_invoice',
    stepCode: '05',
    phase: 'DATA_VERIFIKASI',
    branch: 'main',
    col: 1,
    row: 2,
    shortTitle: 'Kirim Invoice ke Pembeli',
    title: 'Kirim Invoice Resmi & Instruksi Pembayaran (WA)',
    workflowStageRef: 'Tahap 1/8 · Langkah 5 (Invoice)',
    actorRole: 'CS & Order Admin',
    sla: 'Maks 15 menit',
    targetPage: 'orders',
    ctaLabel: 'Kirim Invoice Pesanan',
    inputTrigger: '4/4 audit pra-bayar (duplikat & riwayat, alamat/ongkir, stok supplier, margin) lulus dan pesanan siap ditagihkan.',
    gateOutput: 'Invoice resmi beserta rincian item, ongkir, total (+ kode unik untuk transfer bank) atau nominal tunai COD terkirim ke pembeli.',
    sopSteps: [
      'Kirim ringkasan Invoice resmi berisi daftar produk, ongkir, dan total tagihan ke WhatsApp pembeli.',
      'Untuk Transfer Bank manual, sertakan nominal + kode unik transfer dan rekening tujuan toko agar rekonsiliasi akurat.',
      'Untuk COD, sampaikan nominal tunai yang wajib disiapkan pembeli saat kurir tiba sebelum masuk tahap validasi risiko COD.',
    ],
  },
  {
    id: 'pay_prepaid_auto',
    stepCode: '6A',
    phase: 'VALIDASI_BAYAR',
    branch: 'prepaid',
    col: 2,
    row: 0,
    shortTitle: 'Validasi Prepaid Otomatis',
    title: 'Validasi Pembayaran Prepaid Otomatis (VA/QRIS)',
    workflowStageRef: 'Tahap 1/8 · Langkah 6 (Gateway)',
    actorRole: 'CS / Sistem Otomatis',
    sla: 'Real-time',
    targetPage: 'payment-validation',
    ctaLabel: 'Buka Cek Bayar & COD',
    inputTrigger: 'Invoice telah dikirim dan pembeli membayar melalui Virtual Account, QRIS / E-Wallet, atau Escrow Marketplace.',
    gateOutput: 'PaymentStatus = PAID terkonfirmasi otomatis dari gateway/escrow dan order siap lanjut ke Tahap 2/8.',
    sopSteps: [
      'Pantau notifikasi pelunasan otomatis dari payment gateway atau webhook marketplace untuk pesanan terkait.',
      'Jika belum terbayar, kirim pengingat bukti bayar via WhatsApp; setelah dana terverifikasi lunas, luluskan ke Tahap 2/8 (VERIFIED).',
    ],
  },
  {
    id: 'pay_manual_transfer',
    stepCode: '6B',
    phase: 'VALIDASI_BAYAR',
    branch: 'prepaid',
    col: 2,
    row: 1,
    shortTitle: 'Cek Mutasi Transfer Manual',
    title: 'Cocokkan Mutasi Transfer Bank & Bukti Bayar',
    workflowStageRef: 'Tahap 1/8 · Langkah 6 (Transfer)',
    actorRole: 'CS / Finance Officer',
    sla: 'Maks 2 jam',
    targetPage: 'payment-validation',
    ctaLabel: 'Rekonsiliasi Mutasi Bank',
    inputTrigger: 'Invoice + kode unik telah dikirim dan pembeli melakukan Transfer Bank manual.',
    gateOutput: 'Dana terkonfirmasi masuk mutasi rekening (BCA/Mandiri/BRI) sesuai nominal + kode unik.',
    sopSteps: [
      'Jika pembeli mengirim foto struk transfer di WA, tandai sebagai Klaim Menunggu Verifikasi Admin.',
      'Cocokkan nominal + kode unik serta referensi pada mutasi rekening asli sebelum mengesahkan lunas.',
      'Setelah mutasi cocok, luluskan order ke Tahap 2/8 (VERIFIED) agar PO supplier dapat diterbitkan.',
    ],
  },
  {
    id: 'pay_cod_scoring',
    stepCode: '6C',
    phase: 'VALIDASI_BAYAR',
    branch: 'cod',
    col: 2,
    row: 2,
    shortTitle: 'Skoring & Konfirmasi COD',
    title: 'Skoring Risiko COD & Konfirmasi Ulang WA',
    workflowStageRef: 'Tahap 1/8 · Langkah 6 (COD)',
    actorRole: 'CS / Finance Officer',
    sla: 'Maks 3 jam',
    targetPage: 'payment-validation',
    ctaLabel: 'Cek Skor Risiko COD',
    inputTrigger: 'Invoice COD telah dikirim dan pesanan menggunakan metode COD (Bayar di Tempat).',
    gateOutput: 'Risiko Rendah siap disetujui; Sedang wajib balasan konfirmasi WA SIAP TERIMA; Tinggi wajib DP / ubah Prepaid.',
    sopSteps: [
      'Evaluasi skor risiko COD dari kelengkapan alamat, riwayat retur/komplain, nilai order, dan duplikasi.',
      'Untuk risiko sedang, kirim Konfirmasi COD via WA dan tunggu balasan konfirmasi kesediaan membayar tunai dari pembeli.',
      'Untuk risiko tinggi, wajibkan DP pengaman ongkir atau alihkan ke Transfer/QRIS sebelum meluluskan ke Tahap 2/8.',
    ],
  },
  {
    id: 'hold_or_cancel',
    stepCode: '6X',
    phase: 'VALIDASI_BAYAR',
    branch: 'exception',
    col: 2,
    row: 3,
    shortTitle: 'Tahan / Batal Aman',
    title: 'Pesanan Ditahan atau Dibatalkan Aman',
    workflowStageRef: 'Cabang Kendala · Tahap 1/8',
    actorRole: 'Finance Officer / Admin',
    sla: 'Batas 24 jam',
    targetPage: 'payment-validation',
    ctaLabel: 'Kelola Pesanan Ditahan',
    inputTrigger: 'Margin minus/rugi, stok habis, transfer >24 jam belum masuk, atau COD risiko tinggi ditolak/tidak merespons.',
    gateOutput: 'Order dibatalkan aman (CANCELLED) sebelum PO dibuat agar modal dan ongkir tidak bocor.',
    sopSteps: [
      'Kirim pengingat pembayaran atau konfirmasi alamat sopan via WhatsApp sebelum batas waktu 24 jam berakhir.',
      'Jika melewati batas waktu atau terbukti transaksi berisiko/rugi, batalkan pesanan secara aman sebelum diteruskan ke supplier.',
    ],
  },
  {
    id: 'issue_po_supplier',
    stepCode: '07',
    phase: 'PO_SUPPLIER',
    branch: 'main',
    col: 3,
    row: 1,
    shortTitle: 'Terbit PO & Kirim WA Supplier',
    title: 'Kabari Pembeli, Terbitkan PO & Konfirmasi ke Supplier',
    workflowStageRef: 'Tahap 2–3/8 · Verifikasi → PO',
    actorRole: 'Operations Lead / CS',
    sla: 'Maks 2 jam',
    targetPage: 'fulfillment',
    ctaLabel: 'Buka Menu PO Supplier',
    inputTrigger: 'Order lulus audit, invoice terkirim, pembayaran/COD tervalidasi, dan berada di Tahap 2/8 (VERIFIED) atau Tahap 3/8 (WAITING FOR SUPPLIER).',
    gateOutput: 'Pembeli dikabari, PO white-label diterbitkan per supplier, rincian PO dikirim ke WA, dan supplier mengonfirmasi antrean packing.',
    sopSteps: [
      'Tahap 2/8 (VERIFIED): Kabari pembeli via WA bahwa pesanan lolos audit, lalu terbitkan PO white-label per supplier (otomatis terpecah jika multi-SKU).',
      'Tahap 3/8 (WAITING FOR SUPPLIER): Kirim ringkasan PO dan instruksi pengemasan atas nama pengirim toko kita ke WhatsApp supplier.',
      'Catat konfirmasi penerimaan PO dari supplier sehingga order lanjut ke Tahap 4/8 (SUPPLIER PROCESSING).',
    ],
  },
  {
    id: 'supplier_packing',
    stepCode: '08',
    phase: 'PO_SUPPLIER',
    branch: 'main',
    col: 3,
    row: 2,
    shortTitle: 'QC & Kemas di Supplier',
    title: 'Pantau QC, Pengemasan & Info Status ke Pembeli',
    workflowStageRef: 'Tahap 4/8 · Pengemasan',
    actorRole: 'Supplier / Operations Lead',
    sla: 'Cut-off 15.00 WIB',
    targetPage: 'fulfillment',
    ctaLabel: 'Pantau Pengemasan PO',
    inputTrigger: 'Supplier mengonfirmasi PO dan sedang mengambil/mengemas barang di gudang.',
    gateOutput: 'QC varian/alamat lolos, pembeli mendapat update sedang dikemas, dan status lanjut ke Tahap 5/8 (READY TO SHIP).',
    sopSteps: [
      'Pantau proses QC dan pengemasan supplier sebelum batas cut-off kurir pukul 15.00 WIB.',
      'Kirim pembaruan status ke WhatsApp pembeli bahwa paket sedang dipersiapkan, lalu lanjutkan ke Siap Kirim.',
    ],
  },
  {
    id: 'tracking_and_ship',
    stepCode: '09',
    phase: 'KIRIM_CLOSING',
    branch: 'main',
    col: 4,
    row: 1,
    shortTitle: 'Input Resi & WA Pembeli',
    title: 'Input Nomor Resi & Kirim Update Pengiriman ke Pembeli',
    workflowStageRef: 'Tahap 5/8 · Siap Kirim',
    actorRole: 'Operations Lead / Agen AI',
    sla: 'Hari pengiriman',
    targetPage: 'fulfillment',
    ctaLabel: 'Input & Cek Resi',
    inputTrigger: 'Paket selesai dikemas (READY TO SHIP) dan supplier menyerahkan nomor resi ekspedisi.',
    gateOutput: 'Nomor resi tersimpan, kurir terverifikasi, resi terkirim ke WA pembeli, dan status menjadi SHIPPED (Tahap 6/8).',
    sopSteps: [
      'Input nomor resi asli ke sistem atau ekstrak otomatis dari balasan WA supplier.',
      'Kirim notifikasi WhatsApp berisi nama kurir dan nomor resi kepada pembeli sebelum meluluskan tahap ke Dikirim.',
    ],
  },
  {
    id: 'in_transit_tracking',
    stepCode: '10',
    phase: 'KIRIM_CLOSING',
    branch: 'main',
    col: 4,
    row: 2,
    shortTitle: 'Lacak Kurir & Pantau COD',
    title: 'Pelacakan Ekspedisi & Pengawasan Pengantaran COD',
    workflowStageRef: 'Tahap 6/8 · Dikirim',
    actorRole: 'Operations Lead / CS',
    sla: '2–5 hari kirim',
    targetPage: 'world',
    ctaLabel: 'Buka Peta & Lacak Paket',
    inputTrigger: 'Paket berstatus SHIPPED menuju kota tujuan pembeli.',
    gateOutput: 'Pergerakan paket terpantau, pembeli COD diingatkan menyiapkan tunai, dan kurir mengonfirmasi paket diterima (DELIVERED).',
    sopSteps: [
      'Pantau pergerakan rute supplier ke kota pembeli di Peta Pengiriman Indonesia & cek waybill RajaOngkir.',
      'Untuk paket COD yang sedang diantar kurir, kirim pengingat ke WA pembeli agar menyiapkan uang tunai.',
    ],
  },
  {
    id: 'rts_dispute_handling',
    stepCode: '10X',
    phase: 'KIRIM_CLOSING',
    branch: 'exception',
    col: 4,
    row: 3,
    shortTitle: 'Retur (RTS) & Komplain',
    title: 'Penanganan Gagal Kirim, RTS COD & Sengketa',
    workflowStageRef: 'Cabang Kendala · Kirim/Retur',
    actorRole: 'CS / Operations / Finance',
    sla: 'Maks 1×24 jam',
    targetPage: 'orders',
    ctaLabel: 'Tangani Kendala Kirim',
    inputTrigger: 'Kurir gagal antar, pembeli COD menolak paket (RTS), atau pembeli mengajukan komplain.',
    gateOutput: 'Penyelesaian terkontrol: antar ulang, retur ke supplier, atau catat refund & ongkir retur secara akurat di ledger.',
    sopSteps: [
      'Hubungi pembeli dan ekspedisi melalui Inbox untuk mengupayakan pengantaran ulang jika paket masih di cabang tujuan.',
      'Jika paket resmi RTS/retur, catat kerugian ongkir retur dan HPP barang secara akurat di pembukuan agar laporan tidak bias.',
    ],
  },
  {
    id: 'delivered_settlement',
    stepCode: '11',
    phase: 'KIRIM_CLOSING',
    branch: 'closing',
    col: 5,
    row: 1,
    shortTitle: 'Settlement & Invoice Lunas',
    title: 'Dana Cair, Lunasi PO Supplier & Kirim Invoice Lunas',
    workflowStageRef: 'Tahap 7/8 · Diterima',
    actorRole: 'Finance Officer / CS',
    sla: '1–3 hari cair',
    targetPage: 'finance',
    ctaLabel: 'Cek Rekonsiliasi & PO',
    inputTrigger: 'Ekspedisi mencatat status paket telah sampai (DELIVERED) kepada penerima.',
    gateOutput: 'Dana pembeli (COD/Escrow) cair, tagihan PO supplier ditandai lunas, dan Invoice Lunas terkirim ke WA pembeli.',
    sopSteps: [
      'Verifikasi pencairan dana COD kurir atau Escrow marketplace ke rekening/kas toko, lalu lunasi tagihan PO supplier terkait.',
      'Konfirmasi kepuasan penerimaan barang dan kirim Invoice Lunas via WhatsApp sebelum menyelesaikan order ke COMPLETED.',
    ],
  },
  {
    id: 'closing_completed',
    stepCode: '12',
    phase: 'KIRIM_CLOSING',
    branch: 'closing',
    col: 5,
    row: 2,
    shortTitle: 'Closing, Laba & Retensi',
    title: 'Rekonsiliasi Laba Bersih Final & Retensi Pelanggan',
    workflowStageRef: 'Tahap 8/8 · Selesai',
    actorRole: 'Owner / Finance / Marketing',
    sla: 'Tuntas',
    targetPage: 'finance',
    ctaLabel: 'Lihat Laba Bersih & Laporan',
    inputTrigger: 'Pesanan ditandai COMPLETED dan seluruh arus kas pembeli maupun PO supplier telah final.',
    gateOutput: 'Laba bersih aktual tercatat di Laporan Keuangan, XP bertambah, dan pelanggan mendapat penawaran repeat order WA.',
    sopSteps: [
      'Rekonsiliasi final Pendapatan, HPP supplier, fee kanal, ongkir, dan biaya iklan menjadi Laba Bersih aktual.',
      'Kirim ucapan terima kasih, minta ulasan, dan tawarkan promo repeat order ke WhatsApp pembeli.',
    ],
  },
];

export const DROPSHIP_FLOW_EDGES: DropshipFlowEdgeSpec[] = [
  { from: 'wa_inbound', to: 'supplier_stock_check', branch: 'main', label: 'Tanya Stok' },
  { from: 'supplier_stock_check', to: 'stock_alternative', branch: 'exception', label: 'Kosong' },
  { from: 'supplier_stock_check', to: 'collect_order_data', branch: 'main', label: 'Ready' },
  { from: 'stock_alternative', to: 'collect_order_data', branch: 'main', label: 'Alternatif' },
  { from: 'collect_order_data', to: 'order_audit_5pt', branch: 'main', label: 'Order Baru' },
  { from: 'order_audit_5pt', to: 'send_invoice', branch: 'main', label: 'Lolos Audit' },
  { from: 'send_invoice', to: 'pay_prepaid_auto', branch: 'prepaid', label: 'VA / QRIS' },
  { from: 'send_invoice', to: 'pay_manual_transfer', branch: 'prepaid', label: 'Transfer' },
  { from: 'send_invoice', to: 'pay_cod_scoring', branch: 'cod', label: 'COD' },
  { from: 'pay_manual_transfer', to: 'hold_or_cancel', branch: 'exception', label: 'Invalid' },
  { from: 'pay_cod_scoring', to: 'hold_or_cancel', branch: 'exception', label: 'Ditolak' },
  { from: 'pay_prepaid_auto', to: 'issue_po_supplier', branch: 'prepaid', label: 'Lunas' },
  { from: 'pay_manual_transfer', to: 'issue_po_supplier', branch: 'prepaid', label: 'Cocok' },
  { from: 'pay_cod_scoring', to: 'issue_po_supplier', branch: 'cod', label: 'COD Siap' },
  { from: 'issue_po_supplier', to: 'supplier_packing', branch: 'main', label: 'Konfirm PO' },
  { from: 'supplier_packing', to: 'tracking_and_ship', branch: 'main', label: 'Siap Kirim' },
  { from: 'tracking_and_ship', to: 'in_transit_tracking', branch: 'main', label: 'Kirim Resi' },
  { from: 'in_transit_tracking', to: 'rts_dispute_handling', branch: 'exception', label: 'RTS / Retur' },
  { from: 'in_transit_tracking', to: 'delivered_settlement', branch: 'closing', label: 'Diterima' },
  { from: 'delivered_settlement', to: 'closing_completed', branch: 'closing', label: 'Closing' },
];

export type FlowchartFilterMode =
  | 'ALL'
  | 'WA_PRA_ORDER'
  | 'PAYMENT_COD'
  | 'PO_SHIPPING'
  | 'EXCEPTIONS';

export function isNodeInFilterMode(
  node: DropshipFlowNodeSpec,
  mode: FlowchartFilterMode
): boolean {
  if (mode === 'ALL') return true;
  if (mode === 'WA_PRA_ORDER') {
    return node.phase === 'WA_PRA_ORDER' || node.id === 'collect_order_data';
  }
  if (mode === 'PAYMENT_COD') {
    return (
      node.id === 'order_audit_5pt' ||
      node.id === 'send_invoice' ||
      node.phase === 'VALIDASI_BAYAR'
    );
  }
  if (mode === 'PO_SHIPPING') {
    return (
      node.phase === 'PO_SUPPLIER' ||
      (node.phase === 'KIRIM_CLOSING' && node.branch !== 'exception')
    );
  }
  return (
    node.branch === 'exception' ||
    node.id === 'supplier_stock_check' ||
    node.id === 'pay_manual_transfer' ||
    node.id === 'pay_cod_scoring' ||
    node.id === 'in_transit_tracking'
  );
}

export function classifyConversationFlowNode(conv: Conversation): DropshipFlowNodeId | null {
  if (conv.relatedOrderId && conv.agentSession?.stage === 'ORDER_CREATED') {
    return null; // Already handed off into order lifecycle
  }
  const stage = conv.agentSession?.stage;
  if (stage === 'WAITING_SUPPLIER_STOCK') return 'supplier_stock_check';
  if (
    conv.agentSession?.stockCheckOutcome === 'EMPTY' ||
    conv.agentSession?.stockCheckOutcome === 'PARTIAL'
  ) {
    return 'stock_alternative';
  }
  if (
    stage === 'AWAITING_ORDER_CONFIRMATION' ||
    stage === 'AWAITING_CUSTOMER_DATA_AND_PAYMENT'
  ) {
    return 'collect_order_data';
  }
  if (conv.partyType === 'SUPPLIER' && conv.label === 'Supplier Stok') {
    return 'supplier_stock_check';
  }
  if (conv.followUpStatus !== 'RESOLVED') {
    return 'wa_inbound';
  }
  return null;
}

function hasPrePaymentAuditComplete(order: Order): boolean {
  const keys = [
    'supplier_stock',
    'address_courier',
    'duplicate_customer',
    'margin',
  ] as const;
  return keys.every((key) =>
    Boolean(order.verificationChecklist?.[key] || order.verificationEvidence?.[key]?.verified)
  );
}

function hasInvoiceSentForOrder(order: Order): boolean {
  const resetCutoff =
    order.wizardStepResets?.['step-ver-invoice'] ||
    order.stageResetTimestamps?.VERIFICATION ||
    order.stageResetTimestamps?.NEW ||
    '';
  return (order.operationalLogs || []).some((log) => {
    if (
      log.actionCode !== 'WA_KIRIM_INVOICE' &&
      log.actionCode !== 'INVOICE_SENT_CONFIRMED' &&
      log.actionCode !== 'STEP_RERUN_WA_BUYER_INVOICE'
    ) {
      return false;
    }
    if (!resetCutoff) return true;
    return log.timestamp >= resetCutoff;
  });
}

export function classifyOrderFlowNode(
  order: Order,
  _purchaseOrders: PurchaseOrder[]
): DropshipFlowNodeId {
  const status = order.fulfillmentStatus;
  if (status === 'CANCELLED') return 'hold_or_cancel';
  if (
    status === 'FAILED DELIVERY' ||
    status === 'RETURNED' ||
    status === 'DISPUTED' ||
    status === 'REFUNDED'
  ) {
    return 'rts_dispute_handling';
  }
  if (status === 'COMPLETED') return 'closing_completed';
  if (status === 'DELIVERED') return 'delivered_settlement';
  if (status === 'SHIPPED') return 'in_transit_tracking';
  if (status === 'READY TO SHIP') return 'tracking_and_ship';
  if (status === 'SUPPLIER PROCESSING') return 'supplier_packing';

  // Tahap 2/8 (VERIFIED) terbit PO, Tahap 3/8 (WAITING FOR SUPPLIER) kirim PO ke WA & konfirmasi supplier
  if (status === 'VERIFIED' || status === 'WAITING FOR SUPPLIER') {
    return 'issue_po_supplier';
  }

  // Tahap 1/8 (NEW atau VERIFICATION): pastikan 4 audit pra-bayar selesai lebih dulu sebelum kirim invoice & validasi bayar/COD
  if (!hasPrePaymentAuditComplete(order)) {
    return 'order_audit_5pt';
  }

  const payVerified = Boolean(
    order.verificationChecklist?.payment || order.verificationEvidence?.payment?.verified
  );
  const invoiceSent = hasInvoiceSentForOrder(order);
  const invoiceResetActive = Boolean(
    order.wizardStepResets?.['step-ver-invoice'] ||
      order.stageResetTimestamps?.VERIFICATION ||
      order.stageResetTimestamps?.NEW
  );

  // Tahap 1/8 Langkah 5: Kirim Invoice terpisah sebelum masuk validasi pembayaran / risiko COD
  if (
    !invoiceSent &&
    (invoiceResetActive || (!payVerified && order.paymentStatus !== 'PAID' && !order.codVerifiedAt))
  ) {
    return 'send_invoice';
  }

  if (order.paymentMethod === 'COD') {
    return order.codVerifiedAt || payVerified ? 'order_audit_5pt' : 'pay_cod_scoring';
  }
  if (order.paymentMethod === 'TRANSFER_BANK' || !order.paymentMethod) {
    return order.paymentStatus === 'PAID' || payVerified ? 'order_audit_5pt' : 'pay_manual_transfer';
  }
  return order.paymentStatus === 'PAID' || payVerified ? 'order_audit_5pt' : 'pay_prepaid_auto';
}

export function buildOrderTracePath(
  order: Order,
  purchaseOrders: PurchaseOrder[],
  hasLinkedConversation: boolean
): DropshipFlowNodeId[] {
  const current = classifyOrderFlowNode(order, purchaseOrders);
  const payNode: DropshipFlowNodeId =
    order.paymentMethod === 'COD'
      ? 'pay_cod_scoring'
      : order.paymentMethod === 'TRANSFER_BANK' || !order.paymentMethod
        ? 'pay_manual_transfer'
        : 'pay_prepaid_auto';

  const prefix: DropshipFlowNodeId[] = hasLinkedConversation
    ? ['wa_inbound', 'supplier_stock_check', 'collect_order_data', 'order_audit_5pt']
    : ['collect_order_data', 'order_audit_5pt'];

  if (current === 'order_audit_5pt') {
    return [...prefix];
  }
  if (current === 'send_invoice') {
    return [...prefix, 'send_invoice'];
  }
  if (
    current === 'pay_prepaid_auto' ||
    current === 'pay_manual_transfer' ||
    current === 'pay_cod_scoring'
  ) {
    return [...prefix, 'send_invoice', current];
  }
  if (current === 'hold_or_cancel') {
    return [...prefix, 'send_invoice', payNode, 'hold_or_cancel'];
  }
  if (current === 'issue_po_supplier') {
    return [...prefix, 'send_invoice', payNode, 'issue_po_supplier'];
  }
  if (current === 'supplier_packing') {
    return [...prefix, 'send_invoice', payNode, 'issue_po_supplier', 'supplier_packing'];
  }
  if (current === 'tracking_and_ship') {
    return [
      ...prefix,
      'send_invoice',
      payNode,
      'issue_po_supplier',
      'supplier_packing',
      'tracking_and_ship',
    ];
  }
  if (current === 'in_transit_tracking') {
    return [
      ...prefix,
      'send_invoice',
      payNode,
      'issue_po_supplier',
      'supplier_packing',
      'tracking_and_ship',
      'in_transit_tracking',
    ];
  }
  if (current === 'rts_dispute_handling') {
    return [
      ...prefix,
      'send_invoice',
      payNode,
      'issue_po_supplier',
      'supplier_packing',
      'tracking_and_ship',
      'in_transit_tracking',
      'rts_dispute_handling',
    ];
  }
  if (current === 'delivered_settlement') {
    return [
      ...prefix,
      'send_invoice',
      payNode,
      'issue_po_supplier',
      'supplier_packing',
      'tracking_and_ship',
      'in_transit_tracking',
      'delivered_settlement',
    ];
  }
  return [
    ...prefix,
    'send_invoice',
    payNode,
    'issue_po_supplier',
    'supplier_packing',
    'tracking_and_ship',
    'in_transit_tracking',
    'delivered_settlement',
    'closing_completed',
  ];
}

export function buildConversationTracePath(conv: Conversation): DropshipFlowNodeId[] {
  const node = classifyConversationFlowNode(conv);
  switch (node) {
    case 'supplier_stock_check':
      return ['wa_inbound', 'supplier_stock_check'];
    case 'stock_alternative':
      return ['wa_inbound', 'supplier_stock_check', 'stock_alternative'];
    case 'collect_order_data':
      return ['wa_inbound', 'supplier_stock_check', 'collect_order_data'];
    case 'wa_inbound':
    default:
      return ['wa_inbound'];
  }
}

export interface NodeLiveCounts {
  nodeOrderMap: Record<DropshipFlowNodeId, Order[]>;
  nodeConversationMap: Record<DropshipFlowNodeId, Conversation[]>;
  nodeCountMap: Record<DropshipFlowNodeId, number>;
  activeWaPraOrderCount: number;
  validationStageCount: number;
  poAndShippingCount: number;
  closingCount: number;
  closingValueTotal: number;
}

export function computeFlowchartLiveCounts(params: {
  orders: Order[];
  conversations: Conversation[];
  purchaseOrders: PurchaseOrder[];
  shipments?: Shipment[];
}): NodeLiveCounts {
  const { orders, conversations, purchaseOrders } = params;

  const nodeOrderMap = Object.fromEntries(
    DROPSHIP_FLOW_NODES.map((n) => [n.id, [] as Order[]])
  ) as Record<DropshipFlowNodeId, Order[]>;
  const nodeConversationMap = Object.fromEntries(
    DROPSHIP_FLOW_NODES.map((n) => [n.id, [] as Conversation[]])
  ) as Record<DropshipFlowNodeId, Conversation[]>;

  for (const conv of conversations) {
    const nodeId = classifyConversationFlowNode(conv);
    if (nodeId) {
      nodeConversationMap[nodeId].push(conv);
    }
  }

  for (const order of orders) {
    const nodeId = classifyOrderFlowNode(order, purchaseOrders);
    nodeOrderMap[nodeId].push(order);
  }

  const nodeCountMap = Object.fromEntries(
    DROPSHIP_FLOW_NODES.map((n) => [
      n.id,
      nodeOrderMap[n.id].length + nodeConversationMap[n.id].length,
    ])
  ) as Record<DropshipFlowNodeId, number>;

  const activeWaPraOrderCount =
    nodeCountMap.wa_inbound +
    nodeCountMap.supplier_stock_check +
    nodeCountMap.stock_alternative +
    nodeCountMap.collect_order_data;

  const validationStageCount =
    nodeCountMap.order_audit_5pt +
    nodeCountMap.send_invoice +
    nodeCountMap.pay_prepaid_auto +
    nodeCountMap.pay_manual_transfer +
    nodeCountMap.pay_cod_scoring;

  const poAndShippingCount =
    nodeCountMap.issue_po_supplier +
    nodeCountMap.supplier_packing +
    nodeCountMap.tracking_and_ship +
    nodeCountMap.in_transit_tracking;

  const closingOrders = [
    ...nodeOrderMap.delivered_settlement,
    ...nodeOrderMap.closing_completed,
  ];

  return {
    nodeOrderMap,
    nodeConversationMap,
    nodeCountMap,
    activeWaPraOrderCount,
    validationStageCount,
    poAndShippingCount,
    closingCount: closingOrders.length,
    closingValueTotal: closingOrders.reduce((acc, o) => acc + o.totalOrderValue, 0),
  };
}

export type FlowchartScenarioKey = 'PREPAID_CLOSING' | 'COD_CLOSING' | 'STOCK_EMPTY' | 'RTS_RETUR';

export const FLOWCHART_SCENARIOS: Record<
  FlowchartScenarioKey,
  { label: string; description: string; path: DropshipFlowNodeId[]; focusNode: DropshipFlowNodeId }
> = {
  PREPAID_CLOSING: {
    label: 'Simulasi Normal (Transfer/QRIS → Closing)',
    description:
      'Chat WA masuk → cek stok ready → input alamat & ongkir → audit 4 poin pra-bayar → kirim invoice WA → cocokkan mutasi transfer → terbit & konfirmasi PO → QC kemas → input resi → settlement & invoice lunas → closing laba bersih.',
    path: [
      'wa_inbound',
      'supplier_stock_check',
      'collect_order_data',
      'order_audit_5pt',
      'send_invoice',
      'pay_manual_transfer',
      'issue_po_supplier',
      'supplier_packing',
      'tracking_and_ship',
      'in_transit_tracking',
      'delivered_settlement',
      'closing_completed',
    ],
    focusNode: 'closing_completed',
  },
  COD_CLOSING: {
    label: 'Simulasi Jalur COD → Closing',
    description:
      'Chat WA masuk → cek stok ready → audit 4 poin pra-bayar → kirim invoice COD (WA) → skoring risiko & konfirmasi WA → terbit & konfirmasi PO → kurir antar & tagih tunai → dana cair & lunasi PO → closing laba bersih.',
    path: [
      'wa_inbound',
      'supplier_stock_check',
      'collect_order_data',
      'order_audit_5pt',
      'send_invoice',
      'pay_cod_scoring',
      'issue_po_supplier',
      'supplier_packing',
      'tracking_and_ship',
      'in_transit_tracking',
      'delivered_settlement',
      'closing_completed',
    ],
    focusNode: 'pay_cod_scoring',
  },
  STOCK_EMPTY: {
    label: 'Simulasi Stok Supplier Habis',
    description:
      'Chat WA masuk → tanya stok ke supplier → stok kosong/kurang → tawarkan produk alternatif/supplier cadangan sebelum order dan invoice dibuat.',
    path: ['wa_inbound', 'supplier_stock_check', 'stock_alternative'],
    focusNode: 'stock_alternative',
  },
  RTS_RETUR: {
    label: 'Simulasi Kendala Kurir / RTS COD',
    description:
      'Pesanan sudah dikirim supplier → gagal antar / pembeli tolak COD di alamat → ditangani di cabang Retur & Komplain agar kerugian ongkir terkontrol.',
    path: [
      'wa_inbound',
      'supplier_stock_check',
      'collect_order_data',
      'order_audit_5pt',
      'send_invoice',
      'pay_cod_scoring',
      'issue_po_supplier',
      'supplier_packing',
      'tracking_and_ship',
      'in_transit_tracking',
      'rts_dispute_handling',
    ],
    focusNode: 'rts_dispute_handling',
  },
};
