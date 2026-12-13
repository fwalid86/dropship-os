import { NavPage, TeamRole } from '../types/domain';

export type UatCaseStatus = 'PENDING' | 'PASS' | 'FAIL' | 'SKIPPED';
export type UatPriority = 'P0' | 'P1' | 'P2';

export interface UatTestCase {
  id: string;
  code: string;
  categoryId: string;
  priority: UatPriority;
  roleScope: TeamRole | 'Semua Peran';
  title: string;
  targetPage: NavPage;
  targetPageLabel: string;
  precondition: string;
  steps: string[];
  expectedResult: string;
}

export interface UatCategory {
  id: string;
  code: string;
  title: string;
  description: string;
  targetPage: NavPage;
}

export interface UatCaseRecord {
  status: UatCaseStatus;
  notes: string;
  evidenceRef: string;
  updatedAt?: string;
  updatedBy?: string;
}

export interface UatSessionState {
  testerName: string;
  environmentLabel: string;
  appReleaseLabel: string;
  startedAt: string;
  records: Record<string, UatCaseRecord>;
}

export const UAT_STORAGE_KEY = 'dropship_os_uat_e2e_v1';

export const UAT_CATEGORIES: UatCategory[] = [
  {
    id: 'cat-auth-rbac',
    code: 'A',
    title: 'Akses, Multi-Bisnis, Cloud Sync & RBAC (5 Peran)',
    description:
      'Autentikasi Firebase, sinkronisasi real-time Firestore, pemisahan multi-bisnis, Command Palette, tema UI, dan batasan hak akses peran.',
    targetPage: 'settings',
  },
  {
    id: 'cat-overview-flow',
    code: 'B',
    title: 'Dashboard Overview & Diagram Alir End-to-End',
    description:
      'KPI harian, ringkasan 5 langkah operasional, serta pelacakan alur pesanan end-to-end di Diagram Alir Dropshipping.',
    targetPage: 'process-flowchart',
  },
  {
    id: 'cat-order-intake',
    code: 'C',
    title: 'Pra-Order, Input Pesanan, Impor CSV & Antrean SKU',
    description:
      'Pembuatan order manual multi-SKU, impor CSV multi-format preset marketplace, dan antrean pemetaan SKU Open API.',
    targetPage: 'orders',
  },
  {
    id: 'cat-phase1-wizard',
    code: 'D',
    title: 'Wizard Fase 1 — Verifikasi 7 Langkah & Penanggulangan Margin',
    description:
      'Urutan wajib: Duplikat 24 Jam -> Alamat & Ongkir RajaOngkir -> Stok Supplier -> Margin (Aman/Tipis/Tidak Aman + Prosedur Penanggulangan) -> Invoice WA -> Bayar/COD -> Terverifikasi.',
    targetPage: 'orders',
  },
  {
    id: 'cat-phase2-3-po',
    code: 'E',
    title: 'Fase 2 & 3 — Terbit PO White-Label & Koordinasi Supplier',
    description:
      'Notifikasi pembeli terverifikasi, filter hub supplier, pembuatan PO multi-supplier terpisah, kirim PO WA, dan konfirmasi jadwal packing.',
    targetPage: 'fulfillment',
  },
  {
    id: 'cat-phase4-6-ship',
    code: 'F',
    title: 'Fase 4–6 — Siap Kirim, Resi, Peta Logistik, 3D & Tiba',
    description:
      'Input nomor resi, cetak label white-label, dorong resi ke marketplace, lacak resi RajaOngkir, Control Tower Peta/2D/3D, dan konfirmasi paket tiba.',
    targetPage: 'world',
  },
  {
    id: 'cat-phase7-8-exc',
    code: 'G',
    title: 'Fase 7–8 & Exception — Closing, Retensi, RTS, Dispute & Rollback',
    description:
      'Penutupan pesanan COMPLETED ke Buku Keuangan, pesan retensi WA, penanganan RTS/Retur/Refund/Cancel, serta rollback & kunci terminal.',
    targetPage: 'orders',
  },
  {
    id: 'cat-payment-cod',
    code: 'H',
    title: 'Cek Bayar, Skor Risiko COD & Rekonsiliasi Mutasi Bank',
    description:
      'Workbench verifikasi pembayaran 5 proses, aturan otomatisasi batch, konfirmasi klaim bayar AI, dan pencocokan mutasi kode unik bank.',
    targetPage: 'payment-validation',
  },
  {
    id: 'cat-inbox-ai',
    code: 'I',
    title: 'Inbox Omnichannel WhatsApp & Agen AI Chat',
    description:
      'Fonnte, OpenWA (QR & SSE real-time), WhatsApp Cloud API, deteksi stok Ready/Kosong otomatis, klaim transfer AI, dan penerusan pesan.',
    targetPage: 'inbox',
  },
  {
    id: 'cat-catalog-crm',
    code: 'J',
    title: 'Mitra Supplier, Katalog Multi-SKU, Price Alert & CRM Pelanggan',
    description:
      'Kelola supplier, varian produk & tautan supplier, notifikasi perubahan HPP, sinkronisasi stok/harga marketplace, serta profil & komplain pelanggan.',
    targetPage: 'products',
  },
  {
    id: 'cat-channels-ads',
    code: 'K',
    title: 'Kanal Penjualan, Open API Marketplace & API Promosi/Ads',
    description:
      'Koneksi 6 adapter Open API Marketplace dan 5 hub Promosi Sosmed & Paid Ads (Meta, TikTok, Shopee, Tokopedia, Google/YouTube) beserta kontrol kampanye & publish konten.',
    targetPage: 'integrations',
  },
  {
    id: 'cat-finance-analytics',
    code: 'L',
    title: 'Keuangan, Laba Rugi (P&L), Settlement Escrow & Analitik',
    description:
      'Pencatatan transaksi buku besar, rekonsiliasi settlement marketplace ke kas, grafik P&L, serta laporan analitik kanal dan produk.',
    targetPage: 'finance',
  },
  {
    id: 'cat-team-assistant-xp',
    code: 'M',
    title: 'Tim & Tugas, Asisten Bisnis AI & Target Level (Gamifikasi)',
    description:
      'Delegasi tugas lintas modul, konsultasi Asisten Bisnis dengan sinyal live, dan perolehan XP serta lencana pencapaian operasional.',
    targetPage: 'team',
  },
  {
    id: 'cat-settings-security',
    code: 'N',
    title: 'Pengaturan, Cadangan JSON, Kesehatan Server & Keamanan',
    description:
      'Ekspor/restore backup JSON tervalidasi, reset data demo, pemeriksaan /api/health, verifikasi keamanan token server-side & CSRF Origin.',
    targetPage: 'settings',
  },
];

export const UAT_TEST_CASES: UatTestCase[] = [
  // A. Akses, Multi-Bisnis, Cloud Sync & RBAC
  {
    id: 'uat-a01',
    code: 'UAT-A01',
    categoryId: 'cat-auth-rbac',
    priority: 'P0',
    roleScope: 'Owner',
    title: 'Autentikasi Firebase Auth & Sinkronisasi Real-Time Firestore',
    targetPage: 'settings',
    targetPageLabel: 'Pengaturan',
    precondition: 'Aplikasi terbuka di browser; user memiliki akun Google untuk uji login Firebase.',
    steps: [
      'Buka halaman Pengaturan lalu klik masuk dengan Google (Firebase Auth).',
      'Tunggu indikator status sinkronisasi berubah menjadi SYNCED dan Workspace ID muncul.',
      'Buat/ubah satu data (mis. catatan internal pesanan) lalu buka aplikasi pada tab/perangkat lain dengan akun yang sama.',
    ],
    expectedResult:
      'Login berhasil, state workspace tersimpan di Firestore, dan perubahan data tersinkronisasi otomatis ke tab lain tanpa kehilangan data lokal.',
  },
  {
    id: 'uat-a02',
    code: 'UAT-A02',
    categoryId: 'cat-auth-rbac',
    priority: 'P0',
    roleScope: 'Owner',
    title: 'Buat Unit Bisnis Baru & Isolasi Data Antar Unit Bisnis',
    targetPage: 'overview',
    targetPageLabel: 'Ringkasan',
    precondition: 'Minimal terdapat 1 unit bisnis aktif di header kiri atas.',
    steps: [
      'Klik selector unit bisnis di pojok kanan/kiri atas -> klik Buat Bisnis Baru.',
      'Isi nama bisnis, kategori, dan kota operasional lalu simpan.',
      'Berpindah antara bisnis baru dan bisnis lama sambil mengecek halaman Pesanan, Produk, dan Keuangan.',
    ],
    expectedResult:
      'Unit bisnis baru aktif, daftar pesanan/produk/transaksi terisolasi bersih per businessId tanpa tercampur lintas toko.',
  },
  {
    id: 'uat-a03',
    code: 'UAT-A03',
    categoryId: 'cat-auth-rbac',
    priority: 'P0',
    roleScope: 'Semua Peran',
    title: 'Penegakan RBAC 5 Peran (Owner, Finance, Operations, CS, Marketing)',
    targetPage: 'team',
    targetPageLabel: 'Tim & Tugas',
    precondition: 'Selector ganti peran tersedia di AppShell / halaman Tim.',
    steps: [
      'Ganti peran ke CS & Order Admin lalu coba akses halaman Keuangan dan tombol Restore Backup di Pengaturan.',
      'Coba konfirmasi klaim transfer manual pada Cek Bayar & COD sebagai CS.',
      'Ganti peran ke Finance Officer lalu ulangi konfirmasi mutasi transfer dan cek akses Keuangan P&L.',
    ],
    expectedResult:
      'Peran CS dibatasi dari akses Laba Rugi P&L, restore backup, dan pengesahan mutasi bayar final; Finance Officer dapat mengesahkan mutasi & membuka P&L; Owner memiliki akses penuh.',
  },
  {
    id: 'uat-a04',
    code: 'UAT-A04',
    categoryId: 'cat-auth-rbac',
    priority: 'P2',
    roleScope: 'Semua Peran',
    title: 'Command Palette (Ctrl/Cmd+K), Tema Gelap/Terang & Sidebar Collapse',
    targetPage: 'overview',
    targetPageLabel: 'Ringkasan',
    precondition: 'Berada di halaman mana saja dalam mode desktop.',
    steps: [
      'Tekan Ctrl+K (atau Cmd+K) lalu ketik nomor pesanan, SKU produk, atau nama modul.',
      'Klik salah satu hasil pencarian untuk melompat ke halaman/detail target.',
      'Uji toggle mode Gelap/Terang, tombol collapse sidebar, serta panel notifikasi lonceng.',
    ],
    expectedResult:
      'Command Palette memfilter navigasi dan entitas bisnis secara akurat; tema gelap/terang, sidebar collapse, dan badge notifikasi bekerja tanpa glitch tata letak.',
  },

  // B. Dashboard Overview & Diagram Alir
  {
    id: 'uat-b01',
    code: 'UAT-B01',
    categoryId: 'cat-overview-flow',
    priority: 'P1',
    roleScope: 'Owner',
    title: 'Konsistensi KPI Overview, 5 Tahap Harian & Navigasi Cepat',
    targetPage: 'overview',
    targetPageLabel: 'Ringkasan & Alur Kerja',
    precondition: 'Terdapat pesanan di berbagai status pipeline.',
    steps: [
      'Buka Ringkasan & Alur Kerja dan catat jumlah pesanan per kartu tahap harian.',
      'Bandingkan jumlah hitungan badge di sidebar kiri dengan kartu alur kerja di Overview.',
      'Klik tombol CTA pada kartu tahap harian dan kartu Produk Laba Bersih Tertinggi.',
    ],
    expectedResult:
      'Hitungan antrean di sidebar dan kartu Overview konsisten; shortcut navigasi mengarahkan langsung ke modul target.',
  },
  {
    id: 'uat-b02',
    code: 'UAT-B02',
    categoryId: 'cat-overview-flow',
    priority: 'P1',
    roleScope: 'Operations Lead',
    title: 'Diagram Alir End-to-End & Lacak Jalur Pesanan Spesifik',
    targetPage: 'process-flowchart',
    targetPageLabel: 'Diagram Alir Lengkap',
    precondition: 'Terdapat data pesanan dan percakapan di bisnis aktif.',
    steps: [
      'Buka Diagram Alir Lengkap dan periksa urutan Tahap 1/8 Langkah 1–4 pada node Audit 4 Poin Pra-Bayar.',
      'Klik node berbeda (Pra-Order, Send Invoice, COD Scoring, Terbitkan PO, RTS/Dispute) dan baca panel SOP di kanan.',
      'Pilih salah satu pesanan pada pemilih Lacak Jalur Pesanan lalu klik tombol CTA menuju halaman terkait.',
    ],
    expectedResult:
      'Node Tahap 1/8 menampilkan urutan terbaru (Duplikat & Riwayat -> Alamat & Ongkir -> Stok Supplier -> Margin + Penanggulangan), live counts sesuai data, dan trace highlight jalur pesanan tampil akurat.',
  },

  // C. Pra-Order, Input Pesanan, Impor CSV & Antrean SKU
  {
    id: 'uat-c01',
    code: 'UAT-C01',
    categoryId: 'cat-order-intake',
    priority: 'P0',
    roleScope: 'CS & Order Admin',
    title: 'Pembuatan Pesanan Baru Manual Multi-SKU (Prepaid & COD)',
    targetPage: 'orders',
    targetPageLabel: '1. Pesanan Masuk',
    precondition: 'Minimal ada 1 produk aktif dengan varian & supplier, serta pelanggan/kanal aktif.',
    steps: [
      'Klik + Buat Pesanan Baru lalu pilih atau buat pelanggan baru secara inline.',
      'Tambahkan 2 SKU produk berbeda, atur qty, diskon, ongkir, kurir, dan metode bayar COD/Transfer Bank.',
      'Simpan pesanan dan periksa status awal pada daftar Pesanan Masuk.',
    ],
    expectedResult:
      'Pesanan baru masuk ke status Tahap 1/8 (Verifikasi), subtotal/komisi/iklan/total terhitung tepat, dan riwayat awal tercatat.',
  },
  {
    id: 'uat-c02',
    code: 'UAT-C02',
    categoryId: 'cat-order-intake',
    priority: 'P1',
    roleScope: 'CS & Order Admin',
    title: 'Impor Massal CSV Pesanan Marketplace (Preset AUTO & Validasi Baris)',
    targetPage: 'orders',
    targetPageLabel: '1. Pesanan Masuk',
    precondition: 'Berada di halaman 1. Pesanan Masuk.',
    steps: [
      'Klik Impor CSV Order lalu uji preset AUTO dengan sampel CSV bawaan maupun baris SKU yang tidak terdaftar.',
      'Verifikasi preview validasi baris valid vs error.',
      'Klik Proses Impor untuk baris valid.',
    ],
    expectedResult:
      'Baris dengan SKU tidak valid tertahan dengan pesan error jelas; baris valid terimpor sebagai pesanan baru di status VERIFICATION.',
  },
  {
    id: 'uat-c03',
    code: 'UAT-C03',
    categoryId: 'cat-order-intake',
    priority: 'P1',
    roleScope: 'Operations Lead',
    title: 'Antrean Marketplace Order Queue & Pemetaan SKU Otomatis/Manual',
    targetPage: 'orders',
    targetPageLabel: '1. Pesanan Masuk',
    precondition: 'Terdapat order masuk dengan SKU eksternal belum terpetakan (dapat disimulasikan dari tab Integrasi Marketplace).',
    steps: [
      'Buka tab Antrean Review & Pemetaan SKU di halaman Pesanan Masuk.',
      'Pastikan order dengan SKU belum terpetakan ditahan dengan status PENDING_REVIEW.',
      'Petakan SKU eksternal ke produk & varian internal lalu jalankan konversi ke Pesanan.',
    ],
    expectedResult:
      'Order tidak masuk pipeline sebelum SKU dipetakan; setelah pemetaan disimpan, order masuk ke Tahap 1/8 dengan HPP & supplier yang akurat.',
  },

  // D. Wizard Fase 1 — Verifikasi 7 Langkah & Penanggulangan Margin
  {
    id: 'uat-d01',
    code: 'UAT-D01',
    categoryId: 'cat-phase1-wizard',
    priority: 'P0',
    roleScope: 'CS & Order Admin',
    title: 'Penguncian Berurutan Wizard Fase 1 (Langkah 1 s.d. 7 Tidak Bisa Loncat)',
    targetPage: 'orders',
    targetPageLabel: '1. Pesanan Masuk',
    precondition: 'Buka OrderProgressModal untuk pesanan baru berstatus VERIFICATION.',
    steps: [
      'Pastikan urutan langkah di Fase 1 adalah: (1) Audit Duplikat & Riwayat, (2) Audit Alamat, Kurir & Ongkir, (3) Verifikasi Stok Supplier, (4) Validasi Margin, (5) Kirim Invoice, (6) Validasi Bayar/COD, (7) Loloskan Terverifikasi.',
      'Coba klik Langkah 2, 3, 5, atau 6 sebelum Langkah 1 diselesaikan.',
    ],
    expectedResult:
      'Langkah 2–7 terkunci (ikon gembok & tidak interaktif) sampai seluruh langkah sebelumnya berstatus Terpenuhi/Selesai.',
  },
  {
    id: 'uat-d02',
    code: 'UAT-D02',
    categoryId: 'cat-phase1-wizard',
    priority: 'P0',
    roleScope: 'CS & Order Admin',
    title: 'Langkah 1 — Audit Duplikat 24 Jam, Riwayat Komplain & Klarifikasi WA',
    targetPage: 'orders',
    targetPageLabel: '1. Pesanan Masuk',
    precondition: 'Uji dengan pesanan bersih DAN pesanan duplikat dalam 24 jam atau pelanggan bertanda AT_RISK / komplain aktif.',
    steps: [
      'Pada pesanan bersih, klik Tandai Bebas Duplikat (Selesai).',
      'Pada pesanan duplikat 24 jam/AT_RISK, klik Klarifikasi Pembeli (WA), kirim pesan konfirmasi, lalu pastikan status menunggu balasan pembeli.',
      'Simulasikan/terima balasan WA dari pembeli lalu selesaikan Langkah 1.',
    ],
    expectedResult:
      'Pesanan duplikat/berisiko ditandai Perlu Klarifikasi; selama menunggu balasan WA, penyelesaian langkah terkunci hingga konfirmasi pembeli masuk.',
  },
  {
    id: 'uat-d03',
    code: 'UAT-D03',
    categoryId: 'cat-phase1-wizard',
    priority: 'P0',
    roleScope: 'CS & Order Admin',
    title: 'Langkah 2 — Audit Alamat, Kurir & Cek Tarif RajaOngkir',
    targetPage: 'orders',
    targetPageLabel: '1. Pesanan Masuk',
    precondition: 'Langkah 1 sudah selesai.',
    steps: [
      'Buka Langkah 2 lalu klik Cek Tarif RajaOngkir untuk rute kota supplier -> kota pembeli.',
      'Periksa indikator selisih ongkir (Surplus atau Subsidi Kurang dibanding ongkir order) lalu klik Terapkan ke Order jika perlu.',
      'Uji edit alamat (< 12 karakter ditolak, >= 12 karakter diterima) lalu klik Tandai Alamat & Kurir Selesai.',
    ],
    expectedResult:
      'Tarif kurir muncul (mode LIVE atau SANDBOX), selisih ongkir tercatat di log & order, alamat valid tersimpan, dan Langkah 3 terbuka.',
  },
  {
    id: 'uat-d04',
    code: 'UAT-D04',
    categoryId: 'cat-phase1-wizard',
    priority: 'P0',
    roleScope: 'Operations Lead',
    title: 'Langkah 3 — Verifikasi Stok & Penanganan Stok Kosong / Kurang / Alih Supplier',
    targetPage: 'orders',
    targetPageLabel: '1. Pesanan Masuk',
    precondition: 'Langkah 2 selesai. Siapkan kasus stok katalog cukup DAN kasus stok kurang/kosong.',
    steps: [
      'Klik Tanya Stok ke Supplier (WA) dan verifikasi langkah terkunci menunggu balasan WA supplier.',
      'Uji balasan supplier menyatakan STOK KOSONG atau KURANG -> verifikasi banner penahanan PO & opsi Alihkan ke Supplier Cadangan / Kabari Pembeli / Batalkan.',
      'Uji balasan supplier menyatakan READY -> verifikasi Langkah 3 otomatis/siap ditandai Terpenuhi.',
    ],
    expectedResult:
      'Stok kosong/kurang memblokir lanjut ke Langkah 4; alih supplier mereset cek stok untuk supplier baru; balasan READY membuka Langkah 4.',
  },
  {
    id: 'uat-d05',
    code: 'UAT-D05',
    categoryId: 'cat-phase1-wizard',
    priority: 'P0',
    roleScope: 'Finance Officer',
    title: 'Langkah 4 — Klasifikasi Status Margin (Aman ≥10%, Tipis <10%, Tidak Aman ≤0)',
    targetPage: 'orders',
    targetPageLabel: '1. Pesanan Masuk',
    precondition: 'Langkah 3 selesai. Siapkan 3 skenario pesanan: margin ≥ 10%, margin 1%–9.9%, dan margin 0 atau negatif (atau tekor ongkir RajaOngkir).',
    steps: [
      'Periksa banner Status Margin dan baris Status Keamanan Margin pada Detail Hasil Proses.',
      'Verifikasi pesanan margin ≥ 10% menampilkan hijau "Aman (Margin Sehat ≥ 10%)".',
      'Verifikasi pesanan margin < 10% menampilkan kuning "Kurang Aman (Margin Tipis < 10%)" dengan opsi tombol perbaikan atau sahkan.',
      'Verifikasi pesanan laba bersih Rp 0 / negatif / tekor ongkir menampilkan merah "Tidak Aman" dan tombol Tandai Margin Aman dinonaktifkan.',
    ],
    expectedResult:
      'Status keamanan margin konsisten antara banner visual, baris rincian formula, dan checklist; margin ≤ 0 memblokir lanjut ke Langkah 5.',
  },
  {
    id: 'uat-d06',
    code: 'UAT-D06',
    categoryId: 'cat-phase1-wizard',
    priority: 'P0',
    roleScope: 'Owner',
    title: 'Langkah 4B — Prosedur Penanggulangan Margin 0 / Tidak Aman End-to-End',
    targetPage: 'orders',
    targetPageLabel: '1. Pesanan Masuk',
    precondition: 'Buka pesanan pada Langkah 4 dengan laba bersih Rp 0 atau negatif (mis. diskon/biaya iklan tinggi atau tekor ongkir).',
    steps: [
      'Verifikasi panel Prosedur Penanggulangan Margin muncul otomatis beserta penyebab utama & target Rupiah impas/aman.',
      'Uji Langkah 1 Prosedur: cek daftar supplier alternatif lebih murah (jika ada) & tombol Negosiasi HPP Supplier (WA).',
      'Uji Langkah 2 Prosedur: koreksi Diskon / Biaya Iklan / Fee Kanal / Samakan Ongkir RajaOngkir / ubah HPP per unit, pantau Simulasi Laba Baru hingga status berubah Aman, lalu klik Terapkan Penyesuaian Margin.',
      'Pada skenario lain yang tetap rugi, uji Langkah 3 Prosedur: klik Konfirmasi ke Pembeli (WA) atau Batalkan Pesanan (Margin Tidak Aman).',
    ],
    expectedResult:
      'Penyesuaian ekonomi menghitung ulang subtotal/total order/log operasional secara real-time, membuka blokir Langkah 4 agar bisa disahkan; pembatalan mengarahkan order ke status CANCELLED.',
  },
  {
    id: 'uat-d07',
    code: 'UAT-D07',
    categoryId: 'cat-phase1-wizard',
    priority: 'P0',
    roleScope: 'CS & Order Admin',
    title: 'Langkah 5 & 6 — Pemisahan Kirim Invoice WA & Validasi Pembayaran / COD',
    targetPage: 'orders',
    targetPageLabel: '1. Pesanan Masuk',
    precondition: 'Langkah 1–4 selesai pada pesanan UNPAID Transfer Bank dan pesanan COD Risiko Sedang/Tinggi.',
    steps: [
      'Pastikan Langkah 6 terkunci sebelum Langkah 5 selesai.',
      'Pada Langkah 5, kirim Invoice WA (cek kode unik pada Transfer Bank atau nominal tunai pada COD) atau Tandai Invoice Terkirim (Kanal/Manual).',
      'Masuk Langkah 6: sahkan klaim/mutasi bayar (untuk Transfer Bank) atau lakukan verifikasi COD (Skor Risiko, DP Keamanan untuk risiko Tinggi, & konfirmasi patokan rumah WA untuk risiko Sedang).',
    ],
    expectedResult:
      'Langkah 6 baru terbuka setelah invoice dikirim; validasi pembayaran/COD tercatat dengan bukti audit sebelum Langkah 7 aktif.',
  },
  {
    id: 'uat-d08',
    code: 'UAT-D08',
    categoryId: 'cat-phase1-wizard',
    priority: 'P0',
    roleScope: 'Owner',
    title: 'Langkah 7 — Loloskan ke Terverifikasi + Uji Reset & Jalankan Ulang Langkah',
    targetPage: 'orders',
    targetPageLabel: '1. Pesanan Masuk',
    precondition: 'Langkah 1–6 berstatus Selesai.',
    steps: [
      'Sebelum menekan Loloskan ke Terverifikasi, uji tombol Reset Langkah pada Langkah 5 (Kirim Invoice).',
      'Pastikan Langkah 5 kembali pending dan Langkah 6 & 7 otomatis terkunci ulang.',
      'Jalankan ulang Langkah 5 & 6, lalu klik Loloskan ke Status Terverifikasi.',
    ],
    expectedResult:
      'Reset langkah menjaga integritas audit dengan mengunci langkah hilir; setelah lengkap 5/5 + invoice, pesanan berpindah mulus ke Tahap 2/8 (VERIFIED).',
  },

  // E. Fase 2 & 3 — PO & Supplier
  {
    id: 'uat-e01',
    code: 'UAT-E01',
    categoryId: 'cat-phase2-3-po',
    priority: 'P0',
    roleScope: 'Operations Lead',
    title: 'Fase 2 — Kabari Pembeli Terverifikasi & Terbitkan PO Multi-Supplier',
    targetPage: 'fulfillment',
    targetPageLabel: '3. Pesan ke Supplier (PO)',
    precondition: 'Minimal ada 1 pesanan berstatus VERIFIED (lebih baik uji juga order multi-supplier).',
    steps: [
      'Pada wizard Fase 2, kirim kabar Status Pesanan Terverifikasi ke WA pembeli dan pastikan menunggu balasan konfirmasi pembeli.',
      'Setelah balasan diterima, buka tab Siap Terbit PO di halaman Pesan ke Supplier (atau tombol Terbitkan PO di wizard) dan generate PO.',
      'Periksa Filter Hub Supplier untuk memastikan pengelompokan PO per mitra supplier akurat.',
    ],
    expectedResult:
      'Order multi-supplier menerbitkan PO terpisah per supplier; status order berpindah ke WAITING FOR SUPPLIER dengan tautan nomor PO.',
  },
  {
    id: 'uat-e02',
    code: 'UAT-E02',
    categoryId: 'cat-phase2-3-po',
    priority: 'P0',
    roleScope: 'Operations Lead',
    title: 'Fase 3 — Kirim PO WA, Konfirmasi Jadwal Packing & QC Supplier',
    targetPage: 'fulfillment',
    targetPageLabel: '3. Pesan ke Supplier (PO)',
    precondition: 'Pesanan memiliki PO berstatus DRAFT/ORDERED di tahap WAITING FOR SUPPLIER.',
    steps: [
      'Kirim rincian PO white-label ke WA supplier lalu catat balasan kesanggupan supplier.',
      'Konfirmasi status PO ke CONFIRMED / PACKING agar pesanan masuk tahap SUPPLIER PROCESSING.',
      'Selesaikan pemantauan packing/QC di wizard sehingga siap lanjut ke tahap Siap Kirim.',
    ],
    expectedResult:
      'PO status berubah sesuai progres, rincian PO tanpa identitas supplier lain/white-label terjaga, dan pesanan maju ke READY TO SHIP.',
  },

  // F. Fase 4–6 — Siap Kirim, Resi, Peta & Tiba
  {
    id: 'uat-f01',
    code: 'UAT-F01',
    categoryId: 'cat-phase4-6-ship',
    priority: 'P0',
    roleScope: 'Operations Lead',
    title: 'Fase 4 — Input Nomor Resi, Cetak Label White-Label & Kirim Tracking WA',
    targetPage: 'orders',
    targetPageLabel: '1. Pesanan Masuk',
    precondition: 'Pesanan berstatus READY TO SHIP.',
    steps: [
      'Input nomor resi valid pada langkah wizard Fase 4 dan simpan.',
      'Klik Cetak Label Pengiriman untuk memverifikasi preview label white-label (nama pengirim toko, bukan supplier).',
      'Kirim info nomor resi ke pembeli via WhatsApp dan pastikan menunggu respons sebelum tombol Lanjut ke Dikirim aktif.',
    ],
    expectedResult:
      'Label white-label bersih tanpa nama supplier asal; setelah WA tracking dikonfirmasi, pesanan berpindah ke SHIPPED.',
  },
  {
    id: 'uat-f02',
    code: 'UAT-F02',
    categoryId: 'cat-phase4-6-ship',
    priority: 'P1',
    roleScope: 'Operations Lead',
    title: 'Fase 5 — Lacak Waybill Resi RajaOngkir, Peta Logistik & Control Tower 3D',
    targetPage: 'world',
    targetPageLabel: '4. Lacak Pengiriman',
    precondition: 'Terdapat pesanan berstatus SHIPPED dengan nomor resi.',
    steps: [
      'Di halaman Pesan ke Supplier atau Detail Pesanan, klik Lacak Resi RajaOngkir untuk melihat checkpoint pengiriman (LIVE Pro / SANDBOX).',
      'Buka menu 4. Lacak Pengiriman -> uji tab Peta Logistik Indonesia (filter kurir/status & rute kota asal-tujuan).',
      'Uji tab Simulasi 2D/3D Control Tower untuk memeriksa visualisasi node gudang, kurir, dan status pengiriman.',
    ],
    expectedResult:
      'Checkpoint waybill tercatat rapi; peta Indonesia & visualisasi 2D/3D interaktif berjalan mulus tanpa error console atau WebGL crash.',
  },
  {
    id: 'uat-f03',
    code: 'UAT-F03',
    categoryId: 'cat-phase4-6-ship',
    priority: 'P0',
    roleScope: 'Finance Officer',
    title: 'Fase 6 — Konfirmasi Tiba (DELIVERED), Pelunasan PO & Settlement COD/Escrow',
    targetPage: 'orders',
    targetPageLabel: '1. Pesanan Masuk',
    precondition: 'Pesanan berstatus SHIPPED siap ditandai tiba.',
    steps: [
      'Majukan pesanan dari SHIPPED ke DELIVERED saat paket diterima pembeli.',
      'Pada wizard Fase 6, lakukan Pelunasan PO ke Supplier dan Settlement Pembayaran COD/Escrow.',
      'Pastikan tombol Loloskan ke Selesai terbuka setelah kedua gate terpenuhi.',
    ],
    expectedResult:
      'PO bertanda lunas (`isPaid`), pembayaran order berstatus PAID/tersetel, dan transaksi kas keluar HPP/masuk tercatat.',
  },

  // G. Fase 7–8, Retur RTS & Rollback
  {
    id: 'uat-g01',
    code: 'UAT-G01',
    categoryId: 'cat-phase7-8-exc',
    priority: 'P0',
    roleScope: 'Owner',
    title: 'Fase 7–8 — Penutupan COMPLETED, Pengakuan P&L & Pesan Retensi WA',
    targetPage: 'orders',
    targetPageLabel: '1. Pesanan Masuk',
    precondition: 'Pesanan DELIVERED telah lunas PO dan ter-settle.',
    steps: [
      'Klik Selesaikan Pesanan (COMPLETED) di wizard.',
      'Kirim pesan Follow-up / Retensi Pelanggan via WhatsApp.',
      'Periksa halaman Keuangan & Laba Rugi untuk memastikan omzet, HPP, dan net profit pesanan diakui; cek juga status terminal pada OrderProgressModal.',
    ],
    expectedResult:
      'Status pesanan menjadi COMPLETED (terkunci dari rollback tahap sebelumnya), XP bertambah, dan P&L keuangan mencerminkan laba bersih aktual.',
  },
  {
    id: 'uat-g02',
    code: 'UAT-G02',
    categoryId: 'cat-phase7-8-exc',
    priority: 'P0',
    roleScope: 'Operations Lead',
    title: 'Cabang Exception — Penanganan RTS / Retur / Gagal Kirim & Catat Kerugian',
    targetPage: 'orders',
    targetPageLabel: '1. Pesanan Masuk',
    precondition: 'Pilih pesanan dalam tahap SHIPPED / DELIVERED / READY TO SHIP untuk diuji skenario RTS.',
    steps: [
      'Buka aksi Catat Retur / RTS pada halaman Pesanan Masuk, pilih outcome RETURNED / FAILED DELIVERY / REFUNDED.',
      'Masukkan komponen kerugian (ongkir hangus, barang rusak, nilai refund) dan catatan lalu simpan.',
      'Buka wizard exception pesanan tersebut dan selesaikan koordinasi WA dengan pembeli/supplier.',
    ],
    expectedResult:
      'Status pesanan berubah ke cabang exception, beban kerugian RTS otomatis tercatat sebagai transaksi pengeluaran di Keuangan, dan wizard menampilkan langkah resolusi kendala.',
  },
  {
    id: 'uat-g03',
    code: 'UAT-G03',
    categoryId: 'cat-phase7-8-exc',
    priority: 'P1',
    roleScope: 'Owner',
    title: 'Uji Rollback Tahap Sebelumnya & Pembatalan Pesanan Aman',
    targetPage: 'orders',
    targetPageLabel: '1. Pesanan Masuk',
    precondition: 'Pesanan berada di tahap aktif non-terminal (mis. VERIFIED atau READY TO SHIP).',
    steps: [
      'Buka OrderProgressModal lalu inspeksi tahap sebelumnya dan klik Kembalikan ke Tahap Ini (Rollback) dengan alasan.',
      'Pastikan status pesanan kembali ke tahap tujuan.',
      'Pada order uji lain, uji tombol Batalkan Pesanan melalui StageLifecycleActionBar.',
    ],
    expectedResult:
      'Rollback berhasil disertai jejak `statusHistory` & audit log; order berstatus COMPLETED tidak mengizinkan rollback mundur.',
  },

  // H. Cek Bayar, COD & Rekonsiliasi
  {
    id: 'uat-h01',
    code: 'UAT-H01',
    categoryId: 'cat-payment-cod',
    priority: 'P0',
    roleScope: 'Finance Officer',
    title: 'Workbench 5 Proses Verifikasi Pembayaran & Klaim Transfer Pelanggan',
    targetPage: 'payment-validation',
    targetPageLabel: '2. Cek Bayar & COD',
    precondition: 'Terdapat pesanan Transfer Bank UNPAID / CLAIMED_PENDING_ADMIN dan pesanan COD.',
    steps: [
      'Buka 2. Cek Bayar & COD dan navigasi tiap tab pada Workbench 5 Proses (Transfer Manual, Klaim Chat AI, Prepaid Otomatis, COD Sedang, COD Tinggi).',
      'Uji pengesahan mutasi transfer dengan checklist verifikasi nominal, pengirim, dan rekening.',
      'Uji terima dan tolak klaim transfer pelanggan menggunakan peran Finance Officer/Owner.',
    ],
    expectedResult:
      'Klaim yang disetujui mengubah paymentStatus -> PAID dan mencatat bukti MANUAL_MUTATION; penolakan mengembalikan status agar pembeli diminta bukti ulang.',
  },
  {
    id: 'uat-h02',
    code: 'UAT-H02',
    categoryId: 'cat-payment-cod',
    priority: 'P1',
    roleScope: 'Finance Officer',
    title: 'Otomatisasi Batch Pembayaran & Rekonsiliasi Mutasi Bank Kode Unik',
    targetPage: 'payment-validation',
    targetPageLabel: '2. Cek Bayar & COD',
    precondition: 'Ada pesanan transfer manual dengan kode unik deterministik atau aturan otomatisasi aktif.',
    steps: [
      'Ubah konfigurasi aturan otomatisasi pembayaran lalu jalankan batch otomatisasi per proses.',
      'Uji fitur Rekonsiliasi Mutasi Bank dengan mencocokkan nominal + kode unik pesanan.',
      'Periksa log otomatisasi yang tersimpan di riwayat halaman.',
    ],
    expectedResult:
      'Batch hanya memproses order yang memenuhi ambang aturan; pencocokan mutasi bank otomatis menandai order lunas dan mencatat selisih biaya admin jika ada.',
  },

  // I. Inbox Omnichannel & Agen AI
  {
    id: 'uat-i01',
    code: 'UAT-I01',
    categoryId: 'cat-inbox-ai',
    priority: 'P0',
    roleScope: 'CS & Order Admin',
    title: 'Kirim & Terima Pesan WhatsApp (Fonnte / OpenWA / Cloud API) & SSE Real-Time',
    targetPage: 'inbox',
    targetPageLabel: 'Chat Pembeli & Supplier',
    precondition: 'Buka Chat Pembeli & Supplier; pastikan server berjalan di port 3000.',
    steps: [
      'Uji kirim pesan keluar ke pembeli dan ke supplier (cek status SANDBOX atau LIVE sesuai .env).',
      'Pada OpenWA, uji panel Status Sesi/QR dan pengiriman event webhook `/api/webhooks/openwa` atau simulasi balasan masuk.',
      'Pastikan pesan masuk, status ack, edit/hapus/reaksi muncul secara real-time melalui SSE stream.',
    ],
    expectedResult:
      'Pesan keluar/masuk tercatat di log komunikasi & percakapan inbox, SSE memperbarui UI real-time tanpa perlu refresh browser.',
  },
  {
    id: 'uat-i02',
    code: 'UAT-I02',
    categoryId: 'cat-inbox-ai',
    priority: 'P0',
    roleScope: 'CS & Order Admin',
    title: 'Agen AI Chat Otomatis: Deteksi Stok Supplier & Klaim Pembayaran Pembeli',
    targetPage: 'inbox',
    targetPageLabel: 'Chat Pembeli & Supplier',
    precondition: 'Aktifkan Agen AI Chat di Inbox / Integrasi; ada order menunggu stok supplier atau pembayaran.',
    steps: [
      'Simulasikan balasan WA dari supplier berisi "ready 20 pcs" lalu "maaf stok kosong/habis" pada thread terkait order.',
      'Simulasikan balasan WA dari pembeli berisi "sudah transfer kak buktinya terlampir".',
      'Coba juga tombol Teruskan Pesan (ForwardMessageModal) antar percakapan supplier <-> pembeli.',
    ],
    expectedResult:
      'Balasan supplier otomatis memperbarui `stockCheckStatus` & evidence order; klaim transfer AI menandai `CLAIMED_PENDING_ADMIN` tanpa langsung melunaskan sebelum dikonfirmasi Admin; forward pesan bersih dari data sensitif.',
  },

  // J. Supplier, Produk & Pelanggan
  {
    id: 'uat-j01',
    code: 'UAT-J01',
    categoryId: 'cat-catalog-crm',
    priority: 'P1',
    roleScope: 'Operations Lead',
    title: 'Manajemen Supplier, Katalog Multi-Varian, Price Alert & Sync Stok Marketplace',
    targetPage: 'products',
    targetPageLabel: 'Produk & Harga',
    precondition: 'Berada di halaman Mitra Supplier dan Produk & Harga.',
    steps: [
      'Tambah/edit Mitra Supplier dan perbarui harga beli (`purchasePrice`) pada supplier link produk sehingga memicu riwayat perubahan harga.',
      'Periksa kalkulator margin per varian di halaman Produk & Harga.',
      'Buka panel Sinkronisasi Inventori Marketplace (`MarketplaceInventorySyncPanel`) dan uji dorong stok/harga ke kanal marketplace.',
    ],
    expectedResult:
      'Perubahan HPP tercatat di `priceHistory` & memicu notifikasi `priceAlert` jika margin tergerus; sinkronisasi inventori mencatat log sinkronisasi.',
  },
  {
    id: 'uat-j02',
    code: 'UAT-J02',
    categoryId: 'cat-catalog-crm',
    priority: 'P1',
    roleScope: 'CS & Order Admin',
    title: 'CRM Data Pelanggan: Buku Alamat, Segmentasi, Komplain & Jadwal Follow-Up',
    targetPage: 'customers',
    targetPageLabel: 'Data Pelanggan',
    precondition: 'Minimal terdapat 1 data pelanggan.',
    steps: [
      'Buka detail salah satu pelanggan lalu tambahkan alamat sekunder dan catatan komplain belum selesai (`COMPLAINT`).',
      'Ubah segmen pelanggan menjadi `AT_RISK` atau `VIP` dan atur tanggal follow-up.',
      'Cek apakah catatan komplain aktif/AT_RISK otomatis terdeteksi pada Langkah 1 Wizard Verifikasi untuk pesanan pelanggan ini.',
    ],
    expectedResult:
      'Data CRM tersimpan lengkap; komplain aktif & segmen AT_RISK otomatis memicu peringatan pada Langkah 1 Audit Duplikat & Riwayat Pelanggan.',
  },

  // K. Kanal, Marketplace Open API & Marketing/Ads API
  {
    id: 'uat-k01',
    code: 'UAT-K01',
    categoryId: 'cat-channels-ads',
    priority: 'P1',
    roleScope: 'Operations Lead',
    title: 'Hub 6 Adapter Open API Marketplace (OAuth Popup, Tarik Order & Webhook)',
    targetPage: 'integrations',
    targetPageLabel: 'Integrasi Platform',
    precondition: 'Buka tab Integrasi Marketplace Open API.',
    steps: [
      'Klik Hubungkan (OAuth Popup) pada adapter marketplace (mis. Shopee, TikTok Shop, Tokopedia & TikTok Shop, Lazada, Blibli) dalam mode Sandbox/Live.',
      'Klik Tarik Pesanan Terbaru dan uji Simulasi Webhook Order Masuk.',
      'Periksa pembaruan status koneksi real-time via SSE `/api/marketplace/stream` dan putuskan lalu sambungkan kembali akun.',
    ],
    expectedResult:
      'Popup OAuth mengirim `postMessage` kembali ke aplikasi, status token berubah Connected, tarik pesanan & webhook masuk ke antrean order/log sinkronisasi.',
  },
  {
    id: 'uat-k02',
    code: 'UAT-K02',
    categoryId: 'cat-channels-ads',
    priority: 'P0',
    roleScope: 'Marketing Specialist',
    title: 'Hub API Promosi Sosmed & Paid Ads (5 Platform) Terhubung ke Pemasaran',
    targetPage: 'marketing',
    targetPageLabel: 'Promosi & Konten',
    precondition: 'Buka Integrasi -> tab Promosi Sosmed & Ads API, lalu halaman Promosi & Konten.',
    steps: [
      'Hubungkan minimal Meta Ads & IG/FB Organic, TikTok Ads & Business, Shopee Ads, Tokopedia Ads, dan Google & YouTube Ads via OAuth Popup (Sandbox/Live).',
      'Klik Sync Metrik & Kampanye lalu periksa apakah kampanye tersinkronisasi muncul di halaman Promosi & Konten.',
      'Di halaman Promosi & Konten, buat Kampanye Baru (ter-publish ke API), ubah status Aktif/Jeda atau Budget via API, dan Publish Konten Organik ke FB/IG/TikTok.',
    ],
    expectedResult:
      'Semua aksi mencatat respons dan `marketingApiLogs`, metrik kampanye (Budget, Spend, Klik, Konversi, ROAS) terbarui, dan status publikasi konten tersimpan dengan `externalPostId`.',
  },
  {
    id: 'uat-k03',
    code: 'UAT-K03',
    categoryId: 'cat-channels-ads',
    priority: 'P2',
    roleScope: 'Marketing Specialist',
    title: 'Kanal Penjualan & 4 Tab Panduan Pemasaran Dropship (Kalkulator ROAS/BEP)',
    targetPage: 'marketing-guide',
    targetPageLabel: 'Panduan Pemasaran',
    precondition: 'Buka halaman Kanal Penjualan dan Panduan Pemasaran.',
    steps: [
      'Uji penambahan/pengeditan tarif fee admin di halaman Kanal Penjualan.',
      'Buka 4 tab di Panduan Pemasaran: Fase Funnel, Kalkulator BEP ROAS & Target CPA, Strategi Kanal, serta Template Skrip Promosi.',
    ],
    expectedResult:
      'Perubahan biaya kanal tersimpan; kalkulator ROAS/BEP menghitung titik impas akurat sesuai harga jual, HPP, dan biaya iklan.',
  },

  // L. Keuangan, Settlement & Analitik
  {
    id: 'uat-l01',
    code: 'UAT-L01',
    categoryId: 'cat-finance-analytics',
    priority: 'P0',
    roleScope: 'Finance Officer',
    title: 'Buku Besar Keuangan, Laba Rugi (P&L) & Settlement Marketplace',
    targetPage: 'finance',
    targetPageLabel: 'Keuangan & Laba Rugi',
    precondition: 'Masuk sebagai Owner atau Finance Officer.',
    steps: [
      'Tambahkan transaksi kas manual (mis. Pengeluaran Iklan atau Biaya Operasional) lalu uji filter jenis/kategori transaksi.',
      'Buka panel Settlement & Biaya Admin Marketplace lalu klik Rekonsiliasi ke Buku Keuangan pada salah satu settlement pending.',
      'Verifikasi ringkasan Omzet, HPP, Beban Iklan, Beban RTS, dan Laba Bersih otomatis bertambah sesuai transaksi.',
    ],
    expectedResult:
      'Settlement tidak dapat direkonsiliasi ganda (`reconciledToFinance = true`), transaksi kas baru tercatat, dan perhitungan Laba Rugi akurat.',
  },
  {
    id: 'uat-l02',
    code: 'UAT-L02',
    categoryId: 'cat-finance-analytics',
    priority: 'P1',
    roleScope: 'Owner',
    title: 'Laporan Analitik Performa Kanal, Produk & Tren Keuangan',
    targetPage: 'analytics',
    targetPageLabel: 'Laporan Analitik',
    precondition: 'Terdapat data transaksi, pesanan, dan kampanye iklan.',
    steps: [
      'Buka Laporan Analitik dan periksa grafik kontribusi pendapatan per kanal serta performa margin produk.',
      'Verifikasi konsistensi angka dengan ringkasan di Finance dan Marketing.',
    ],
    expectedResult:
      'Grafik Recharts dirender responsif tanpa NaN/overflow dan metrik kanal/produk sesuai dengan data order aktual.',
  },

  // M. Tim, Asisten AI & Target Level
  {
    id: 'uat-m01',
    code: 'UAT-M01',
    categoryId: 'cat-team-assistant-xp',
    priority: 'P2',
    roleScope: 'Owner',
    title: 'Manajemen Tim, Tugas Operasional, Asisten Bisnis AI & Target Level',
    targetPage: 'assistant',
    targetPageLabel: 'Asisten Bisnis',
    precondition: 'Terdapat anggota tim, tugas, dan data bisnis aktif.',
    steps: [
      'Buka Tim & Tugas, buat tugas baru yang ditautkan ke modul tertentu, dan ubah status tugas hingga selesai.',
      'Buka Asisten Bisnis AI, klik salah satu Pertanyaan Cepat dan kirim pertanyaan kustom tentang order/margin bisnis.',
      'Buka Target & Level untuk mengecek progres XP, level operator, dan pembukaan lencana pencapaian.',
    ],
    expectedResult:
      'Tugas tersimpan dan bisa ditandai selesai; Asisten AI menjawab dengan konteks data bisnis live (baik via Gemini maupun fallback lokal); XP & lencana terhitung konsisten.',
  },

  // N. Pengaturan, Cadangan, Kesehatan API & Keamanan
  {
    id: 'uat-n01',
    code: 'UAT-N01',
    categoryId: 'cat-settings-security',
    priority: 'P0',
    roleScope: 'Owner',
    title: 'Ekspor Backup JSON, Validasi Skema Restore & Reset Data Demo',
    targetPage: 'settings',
    targetPageLabel: 'Pengaturan',
    precondition: 'Masuk sebagai Owner di halaman Pengaturan.',
    steps: [
      'Klik Ekspor Cadangan Data (.json) lalu pastikan file terunduh dengan struktur backup valid.',
      'Uji impor file JSON rusak/tidak valid terlebih dahulu untuk memverifikasi penolakan skema.',
      'Uji impor file JSON cadangan valid (lalu opsional Reset Data Demo dengan dialog konfirmasi).',
    ],
    expectedResult:
      'File backup tidak valid ditolak dengan pesan error aman; restore backup valid memulihkan seluruh slice data dengan tepat.',
  },
  {
    id: 'uat-n02',
    code: 'UAT-N02',
    categoryId: 'cat-settings-security',
    priority: 'P0',
    roleScope: 'Owner',
    title: 'Kesehatan Server (/api/health), Keamanan Secret & Proteksi CSRF/HMAC',
    targetPage: 'uat-checklist',
    targetPageLabel: 'Checklist UAT E2E',
    precondition: 'Server Express aktif di port 3000.',
    steps: [
      'Klik tombol Jalankan Cek Kesehatan Sistem pada halaman UAT ini (atau Segarkan Status di Integrasi).',
      'Verifikasi respons `/api/health`, status komunikasi, RajaOngkir, Marketplace, dan Marketing API.',
      'Pastikan tidak ada API key/client secret sensitif yang terekspos di response frontend atau localStorage.',
    ],
    expectedResult:
      'Seluruh endpoint backend merespons HTTP 200 JSON valid, mode LIVE/SANDBOX terlaporkan jujur, dan tidak ada kredensial rahasia di sisi client.',
  },
];

export interface UatSummaryMetrics {
  total: number;
  passed: number;
  failed: number;
  skipped: number;
  pending: number;
  executedCount: number;
  passRatePercent: number;
  p0Total: number;
  p0Passed: number;
  p0Failed: number;
  readyForRelease: boolean;
}

export function computeUatSummary(records: Record<string, UatCaseRecord>): UatSummaryMetrics {
  let passed = 0;
  let failed = 0;
  let skipped = 0;
  let pending = 0;
  let p0Total = 0;
  let p0Passed = 0;
  let p0Failed = 0;

  for (const tc of UAT_TEST_CASES) {
    const status = records[tc.id]?.status || 'PENDING';
    if (status === 'PASS') passed += 1;
    else if (status === 'FAIL') failed += 1;
    else if (status === 'SKIPPED') skipped += 1;
    else pending += 1;

    if (tc.priority === 'P0') {
      p0Total += 1;
      if (status === 'PASS') p0Passed += 1;
      if (status === 'FAIL') p0Failed += 1;
    }
  }

  const total = UAT_TEST_CASES.length;
  const executedCount = passed + failed + skipped;
  const passRatePercent = total > 0 ? Math.round((passed / total) * 100) : 0;
  const readyForRelease = failed === 0 && p0Passed === p0Total && pending === 0;

  return {
    total,
    passed,
    failed,
    skipped,
    pending,
    executedCount,
    passRatePercent,
    p0Total,
    p0Passed,
    p0Failed,
    readyForRelease,
  };
}

export function createInitialUatSession(testerName = 'Owner / QA Tester'): UatSessionState {
  return {
    testerName,
    environmentLabel: 'Development / Sandbox & Live Hybrid',
    appReleaseLabel: 'Dropship OS v1.0',
    startedAt: new Date().toISOString(),
    records: {},
  };
}

export function buildUatMarkdownReport(session: UatSessionState): string {
  const summary = computeUatSummary(session.records);
  const nowIso = new Date().toISOString();
  const lines: string[] = [
    '# Laporan User Acceptance Testing (UAT) End-to-End — Dropship OS',
    '',
    `- **Tester / PIC:** ${session.testerName || '-'}`,
    `- **Lingkungan Uji:** ${session.environmentLabel || '-'}`,
    `- **Versi Rilis:** ${session.appReleaseLabel || '-'}`,
    `- **Mulai Pengujian:** ${session.startedAt}`,
    `- **Dibuat Pada:** ${nowIso}`,
    '',
    '## Ringkasan Hasil UAT',
    '',
    `| Metrik | Nilai |`,
    `|---|---|`,
    `| Total Skenario Uji | ${summary.total} |`,
    `| Lolos (PASS) | ${summary.passed} (${summary.passRatePercent}%) |`,
    `| Gagal / Bug (FAIL) | ${summary.failed} |`,
    `| Dilewati (SKIPPED) | ${summary.skipped} |`,
    `| Belum Diuji (PENDING) | ${summary.pending} |`,
    `| Kesiapan Kritis (P0) | ${summary.p0Passed}/${summary.p0Total} Lolos (${summary.p0Failed} Gagal) |`,
    `| Keputusan Rilis | ${summary.readyForRelease ? 'SIAP RILIS (APPROVED)' : 'BELUM FINAL / PERLU TINDAK LANJUT'} |`,
    '',
  ];

  const failedCases = UAT_TEST_CASES.filter((tc) => session.records[tc.id]?.status === 'FAIL');
  if (failedCases.length > 0) {
    lines.push('## Daftar Temuan Gagal / Bug (Wajib Perbaikan)', '');
    for (const tc of failedCases) {
      const rec = session.records[tc.id];
      lines.push(
        `- **${tc.code} [${tc.priority}] ${tc.title}** (${tc.targetPageLabel}): ${rec?.notes || 'Belum ada catatan detail.'}${rec?.evidenceRef ? ` _(Ref: ${rec.evidenceRef})_` : ''}`
      );
    }
    lines.push('');
  }

  lines.push('## Rincian Semua Skenario per Kategori', '');
  for (const cat of UAT_CATEGORIES) {
    const cases = UAT_TEST_CASES.filter((tc) => tc.categoryId === cat.id);
    lines.push(`### ${cat.code}. ${cat.title}`, '');
    for (const tc of cases) {
      const rec = session.records[tc.id];
      const status = rec?.status || 'PENDING';
      const icon = status === 'PASS' ? '[x]' : status === 'FAIL' ? '[!]' : status === 'SKIPPED' ? '[-]' : '[ ]';
      lines.push(
        `- ${icon} **${tc.code}** (${tc.priority} · ${tc.roleScope}) — **${tc.title}** → Status: \`${status}\`${rec?.notes ? ` | Catatan: ${rec.notes}` : ''}${rec?.evidenceRef ? ` | Bukti: ${rec.evidenceRef}` : ''}`
      );
    }
    lines.push('');
  }

  return lines.join('\n');
}
