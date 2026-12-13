import { NavPage } from '../types/domain';

export type BeginnerPhaseId =
  | 'PERSIAPAN_FONDASI'
  | 'PEMASARAN_TRAFFIC'
  | 'LAYANAN_ORDER'
  | 'FULFILLMENT_CLOSING';

export interface BeginnerRoadmapStep {
  id: string;
  stepNumber: string;
  phase: BeginnerPhaseId;
  phaseLabel: string;
  title: string;
  menuLabel: string;
  targetPage: NavPage;
  flowchartModeHint?: 'growth' | 'operations';
  estimatedTime: string;
  goal: string;
  howToExecute: string[];
  guardrailRule: string;
  completionChecklist: Array<{
    id: string;
    label: string;
  }>;
}

export interface DailyScheduleTask {
  id: string;
  label: string;
  detail: string;
}

export interface DailyDropshipScheduleBlock {
  id: string;
  timeRangeLabel: string;
  startHour: number;
  endHour: number;
  sessionTitle: string;
  focusArea: string;
  targetPage: NavPage;
  targetMenuLabel: string;
  secondaryPage?: NavPage;
  secondaryMenuLabel?: string;
  summary: string;
  slaTarget: string;
  tasks: DailyScheduleTask[];
  avoidMistakeNote: string;
}

export interface BeginnerGoldenRule {
  id: string;
  number: string;
  title: string;
  explanation: string;
  relatedPage: NavPage;
  relatedMenuLabel: string;
}

export const BEGINNER_PHASES_META: Array<{
  id: BeginnerPhaseId;
  title: string;
  subtitle: string;
}> = [
  {
    id: 'PERSIAPAN_FONDASI',
    title: 'Fase 1 · Persiapan Fondasi, Produk & Supplier (Hari 1–2)',
    subtitle: 'Pahami alur, temukan 1–3 produk bernilai margin sehat, dan kunci pemasok tangan pertama.',
  },
  {
    id: 'PEMASARAN_TRAFFIC',
    title: 'Fase 2 · Strategi Pemasaran, Konten & Iklan (Hari 3–7)',
    subtitle: 'Kunci batas iklan aman (Break-Even ROAS), produksi hook konten, dan jalankan iklan terukur.',
  },
  {
    id: 'LAYANAN_ORDER',
    title: 'Fase 3 · Chat Masuk, Audit & Validasi Bayar/COD (Saat Order Masuk)',
    subtitle: 'Cek stok supplier sebelum janji, audit 4 poin pra-bayar, kirim invoice, dan kunci pembayaran.',
  },
  {
    id: 'FULFILLMENT_CLOSING',
    title: 'Fase 4 · Terbit PO, Pengiriman & Closing Laba Bersih (Eksekusi Tuntas)',
    subtitle: 'Terbit PO white-label, input resi, pantau pengantaran COD, hingga dana cair dan laba tercatat.',
  },
];

export const BEGINNER_START_TO_CLOSING_STEPS: BeginnerRoadmapStep[] = [
  {
    id: 'step-01-peta-alur',
    stepNumber: '01',
    phase: 'PERSIAPAN_FONDASI',
    phaseLabel: 'Persiapan',
    title: 'Pahami Peta Alur Lengkap Bisnis Dropshipping',
    menuLabel: 'Diagram Alir Lengkap',
    targetPage: 'process-flowchart',
    flowchartModeHint: 'growth',
    estimatedTime: '10 menit',
    goal: 'Mengetahui urutan kerja dari nol (hulu) sampai uang cair dan laba bersih tercatat (hilir) tanpa salah urutan.',
    howToExecute: [
      'Buka menu Diagram Alir Lengkap dan pelajari tab pertama (Riset, Pemasaran, Konten & Iklan) untuk alur mencari produk dan mendatangkan pembeli.',
      'Klik tab kedua (Operasional Order: WA → Closing) untuk melihat urutan wajib setiap kali ada pesanan masuk.',
      'Klik setiap kotak tahap untuk membaca pemicu masuk, syarat lolos, dan batas waktu pengerjaannya.',
    ],
    guardrailRule: 'Jangan langsung beriklan atau upload massal sebelum paham batas aman biaya iklan dan alur verifikasi order.',
    completionChecklist: [
      { id: 'chk-01-a', label: 'Membaca alur Riset Produk → Supplier → Pemasaran → Konten → Iklan' },
      { id: 'chk-01-b', label: 'Memahami alur Operasional Order (Chat WA → Validasi → PO → Closing)' },
    ],
  },
  {
    id: 'step-02-riset-produk',
    stepNumber: '02',
    phase: 'PERSIAPAN_FONDASI',
    phaseLabel: 'Riset Produk',
    title: 'Riset Produk Potensial & Uji Kelayakan Margin',
    menuLabel: 'Riset Produk & Supplier',
    targetPage: 'research',
    estimatedTime: '45–60 menit',
    goal: 'Memilih 1–3 produk pemula yang menyelesaikan masalah nyata, punya permintaan stabil, dan margin bersih aman >= 15–20%.',
    howToExecute: [
      'Buka tab AI Radar Tren di menu Riset Produk & Supplier, isi niche (misalnya perlengkapan dapur atau aksesori kerja), dan cari ide produk yang tidak sedang perang harga.',
      'Masukkan kandidat ke Pipeline Riset Produk: isi kisaran harga kompetitor, target harga jual, berat gramasi, fee marketplace (6–10%), subsidi ongkir, estimasi iklan, dan cadangan retur COD.',
      'Periksa skor otomatis dan angka Break-Even CPA; hanya lanjutkan produk yang statusnya Layak Tes atau Winning Potential.',
    ],
    guardrailRule: 'Gugurkan (DROPPED) produk dengan margin kotor tipis atau biaya iklan break-even terlalu kecil agar modal tidak habis di tes pertama.',
    completionChecklist: [
      { id: 'chk-02-a', label: 'Mencatat minimal 3 ide produk di Pipeline Riset Produk' },
      { id: 'chk-02-b', label: 'Memastikan produk terpilih punya margin bersih minimal 15–20%' },
    ],
  },
  {
    id: 'step-03-riset-supplier',
    stepNumber: '03',
    phase: 'PERSIAPAN_FONDASI',
    phaseLabel: 'Riset Supplier',
    title: 'Cari & Verifikasi Supplier Tangan Pertama',
    menuLabel: 'Riset Produk & Supplier',
    targetPage: 'research',
    estimatedTime: '1–2 jam',
    goal: 'Mendapatkan pabrik, konveksi, atau distributor langsung dengan harga grosir terendah dan layanan dropship white-label.',
    howToExecute: [
      'Gunakan fitur Cari via Maps Scraper atau tambah manual di tab Kandidat Supplier dengan menyasar kota sentra produksi (Bandung, Jakarta Barat, Solo, Surabaya, Tangerang).',
      'Hubungi minimal 3–5 kandidat via WhatsApp untuk menanyakan harga bertingkat, stok harian, jam cut-off kirim, serta dukungan resi otomatis dan COD.',
      'Isi Checklist 6 Poin Tangan Pertama (skor ideal >= 75), uji pesan 1 sampel untuk cek kualitas fisik dan kecepatan kirim, lalu klik Promosikan ke Mitra Aktif.',
    ],
    guardrailRule: 'Hindari reseller bertingkat yang membalas chat > 2 jam atau menolak mengirim paket atas nama pengirim toko Anda (white-label).',
    completionChecklist: [
      { id: 'chk-03-a', label: 'Memiliki minimal 2 kandidat supplier cadangan untuk 1 produk fokus' },
      { id: 'chk-03-b', label: 'Melengkapi verifikasi 6 Poin Tangan Pertama dan mengecek dukungan white-label' },
    ],
  },
  {
    id: 'step-04-katalog-kanal',
    stepNumber: '04',
    phase: 'PERSIAPAN_FONDASI',
    phaseLabel: 'Katalog & Toko',
    title: 'Susun Katalog Produk, Berat Ongkir & Kanal Jual',
    menuLabel: 'Produk & Harga',
    targetPage: 'products',
    estimatedTime: '30 menit',
    goal: 'Menyiapkan SKU aktif dengan harga jual, HPP supplier, dan berat paket akurat agar ongkir dan laba tidak meleset.',
    howToExecute: [
      'Dari produk riset yang sudah Winning, klik Promosikan ke Katalog agar SKU dan tautan supplier otomatis terbentuk di menu Produk & Harga.',
      'Pastikan berat gramasi sesuai paket siap kirim (termasuk kardus/bubble wrap) supaya kalkulasi ongkir RajaOngkir tidak tekor.',
      'Buka menu Kanal Penjualan untuk mengecek biaya admin masing-masing kanal (Shopee, TikTok Shop, Tokopedia, atau WhatsApp Langsung).',
    ],
    guardrailRule: 'Jangan pernah mengira-ngira berat produk; selisih 100 gram bisa mengubah tarif 1 kg menjadi 2 kg dan memakan habis profit Anda.',
    completionChecklist: [
      { id: 'chk-04-a', label: 'Minimal 1 produk Winning aktif di menu Produk & Harga beserta HPP & berat riil' },
      { id: 'chk-04-b', label: 'Struktur harga jual & opsi bundling hemat sudah ditetapkan' },
    ],
  },
  {
    id: 'step-05-strategi-pemasaran',
    stepNumber: '05',
    phase: 'PEMASARAN_TRAFFIC',
    phaseLabel: 'Pemasaran',
    title: 'Kunci Target Break-Even ROAS & Pilih Kanal Pemasaran',
    menuLabel: 'Panduan Pemasaran',
    targetPage: 'marketing-guide',
    estimatedTime: '20 menit',
    goal: 'Menentukan angka batas aman biaya iklan sebelum mengeluarkan uang sepeser pun untuk promosi.',
    howToExecute: [
      'Buka menu Panduan Pemasaran → tab Kalkulator Break-Even ROAS, lalu muat produk fokus Anda dari daftar.',
      'Catat dua angka penting: Max CPA (biaya iklan maksimal per 1 order lunas) dan Break-Even ROAS (rasio omzet minimal agar tidak rugi).',
      'Lihat Matriks Kanal Penjualan: gunakan Shopee/Tokopedia untuk pembeli yang aktif mencari barang (Search), dan TikTok/Instagram Reels untuk memicu minat lewat video (Discovery).',
    ],
    guardrailRule: 'Wajib catat angka Break-Even ROAS Anda; jangan pernah menjalankan iklan tanpa tahu di angka ROAS berapa Anda mulai merugi.',
    completionChecklist: [
      { id: 'chk-05-a', label: 'Menghitung Max CPA dan Break-Even ROAS untuk produk utama' },
      { id: 'chk-05-b', label: 'Menentukan 1–2 kanal traffic utama fokus minggu pertama' },
    ],
  },
  {
    id: 'step-06-produksi-konten',
    stepNumber: '06',
    phase: 'PEMASARAN_TRAFFIC',
    phaseLabel: 'Konten',
    title: 'Produksi Konten Hook 3 Detik & Jadwal Kalender Konten',
    menuLabel: 'Promosi & Konten',
    targetPage: 'marketing',
    estimatedTime: '60 menit',
    goal: 'Memiliki minimal 3 variasi konten (masalah-solusi, demo pemakaian, dan unboxing) siap tayang untuk menjaring traffic organik.',
    howToExecute: [
      'Buka menu Promosi & Konten → Generator Copy & Skrip AI, pilih produk Anda, lalu buat naskah video pendek dan caption jualan.',
      'Fokus pada 3 detik pertama (Hook) yang langsung menohok masalah pembeli, lanjutkan demo produk nyata, lalu akhiri dengan ajakan klik keranjang atau chat WhatsApp.',
      'Simpan hasilnya ke Kalender Konten dan publikasikan rutin 1–2 konten per hari ke TikTok, Instagram Reels, atau Shopee Video.',
    ],
    guardrailRule: 'Uji daya tarik konten secara organik lebih dulu sebelum membakar budget iklan; konten yang interaksinya tinggi lebih murah biaya kliknya.',
    completionChecklist: [
      { id: 'chk-06-a', label: 'Membuat minimal 3 variasi hook & skrip konten di Kalender Konten' },
      { id: 'chk-06-b', label: 'Menjadwalkan atau mempublikasikan konten pertama ke kanal pilihan' },
    ],
  },
  {
    id: 'step-07-promosi-iklan',
    stepNumber: '07',
    phase: 'PEMASARAN_TRAFFIC',
    phaseLabel: 'Promosi & Iklan',
    title: 'Jalankan Kampanye Iklan Budget Terukur & Evaluasi ROAS',
    menuLabel: 'Promosi & Konten',
    targetPage: 'marketing',
    estimatedTime: '30 menit/hari',
    goal: 'Mengalirkan calon pembeli tertarget masuk ke toko atau WhatsApp dengan biaya per hasil di bawah Max CPA.',
    howToExecute: [
      'Buat kampanye di menu Promosi & Konten menggunakan materi video/foto terbaik dari uji konten sebelumnya.',
      'Mulai dengan anggaran uji harian kecil selama 3 hari, kombinasikan dengan promo pendorong (voucher terbatas atau paket beli 2 lebih hemat).',
      'Evaluasi harian: jika belanja iklan sudah melewati 1,5–2× Max CPA tanpa penjualan, JEDA iklan tersebut dan perbaiki hook kontennya; jika ROAS di atas target, naikkan budget bertahap 20%.',
    ],
    guardrailRule: 'Jangan menaikkan budget iklan yang masih merugi; optimasi kreatif dan penawaran terlebih dahulu sebelum scaling.',
    completionChecklist: [
      { id: 'chk-07-a', label: 'Menyiapkan kampanye dengan promo bundling / voucher yang menjaga margin' },
      { id: 'chk-07-b', label: 'Menerapkan aturan cut-loss berbasis Max CPA dan Break-Even ROAS' },
    ],
  },
  {
    id: 'step-08-layani-chat-cek-stok',
    stepNumber: '08',
    phase: 'LAYANAN_ORDER',
    phaseLabel: 'Chat & Cek Stok',
    title: 'Balas Chat Pembeli & Verifikasi Stok Real-Time ke Supplier',
    menuLabel: 'Chat Pembeli & Supplier',
    targetPage: 'inbox',
    estimatedTime: 'Respon < 5 menit',
    goal: 'Memastikan barang benar-benar tersedia di gudang supplier sebelum pembeli melakukan pembayaran.',
    howToExecute: [
      'Saat pesan masuk di menu Chat Pembeli & Supplier, identifikasi produk, varian warna/ukuran, dan jumlah pesanan.',
      'Teruskan pertanyaan stok ke chat WhatsApp supplier (atau aktifkan Agen AI agar pengecekan stok ke supplier berjalan otomatis).',
      'Setelah supplier membalas READY, kumpulkan data lengkap pembeli: nama penerima, nomor WA aktif, alamat lengkap sampai kecamatan/kota, serta pilihan metode bayar.',
    ],
    guardrailRule: 'Dilarang menjanjikan stok ready atau mengirim nomor rekening sebelum mendapat konfirmasi READY dari supplier.',
    completionChecklist: [
      { id: 'chk-08-a', label: 'Mengonfirmasi stok SKU & varian ke supplier via Inbox/WhatsApp' },
      { id: 'chk-08-b', label: 'Melengkapi nama, WA aktif, alamat kecamatan/kota, dan metode bayar pembeli' },
    ],
  },
  {
    id: 'step-09-audit-dan-invoice',
    stepNumber: '09',
    phase: 'LAYANAN_ORDER',
    phaseLabel: 'Audit & Invoice',
    title: 'Audit 4 Poin Pra-Bayar & Kirim Invoice Resmi ke Pembeli',
    menuLabel: '1. Pesanan Masuk',
    targetPage: 'orders',
    estimatedTime: '5–10 menit / order',
    goal: 'Mencegah order ganda, salah ongkir, stok kosong, dan margin minus sebelum tagihan dikirim.',
    howToExecute: [
      'Buka detail pesanan di menu 1. Pesanan Masuk (Tahap 1/8) dan jalankan Checklist Audit 4 Poin: (1) Duplikat 24 jam & histori retur pelanggan, (2) Alamat lengkap & selisih ongkir RajaOngkir, (3) Bukti stok siap supplier, (4) Margin bersih > 0.',
      'Jika margin <= 0, jalankan penanggulangan terlebih dahulu (cari supplier cadangan lebih murah, kurangi subsidi, atau batalkan aman).',
      'Setelah 4 audit lulus, kirim Invoice resmi via WhatsApp berisi rincian barang, ongkir, kode unik transfer (jika Transfer Bank), atau nominal tunai (jika COD).',
    ],
    guardrailRule: 'Jangan meneruskan pesanan bermargin minus atau beralamat tidak lengkap ke tahap pembayaran maupun PO.',
    completionChecklist: [
      { id: 'chk-09-a', label: 'Menyelesaikan 4 poin audit pra-bayar di panel verifikasi pesanan' },
      { id: 'chk-09-b', label: 'Mengirim Invoice resmi beserta ongkir riil ke WhatsApp pembeli' },
    ],
  },
  {
    id: 'step-10-validasi-bayar-cod',
    stepNumber: '10',
    phase: 'LAYANAN_ORDER',
    phaseLabel: 'Cek Bayar / COD',
    title: 'Validasi Pelunasan Pembayaran & Skoring Risiko COD',
    menuLabel: '2. Cek Bayar & COD',
    targetPage: 'payment-validation',
    estimatedTime: 'Maks 2 jam',
    goal: 'Memastikan uang benar-benar masuk (Prepaid) atau pembeli COD benar-benar berkomitmen membayar tunai.',
    howToExecute: [
      'Buka menu 2. Cek Bayar & COD: untuk Transfer Bank manual, cocokkan bukti struk pembeli dengan mutasi rekening asli + kode uniknya.',
      'Untuk COD, periksa skor risiko COD (alamat, riwayat retur, nilai order). Jika risiko Sedang, kirim template konfirmasi COD via WA dan tunggu balasan "SIAP TERIMA". Jika risiko Tinggi, wajibkan DP ongkir atau alihkan ke QRIS/Transfer.',
      'Jika transfer > 24 jam belum masuk atau pembeli COD menolak konfirmasi, batalkan aman agar tidak terjebak order fiktif.',
    ],
    guardrailRule: 'Transfer Bank hanya boleh disahkan setelah dana terlihat di mutasi rekening asli; COD hanya dikirim jika risiko aman dan terkonfirmasi.',
    completionChecklist: [
      { id: 'chk-10-a', label: 'Memvalidasi status lunas mutasi bank/gateway atau konfirmasi COD' },
      { id: 'chk-10-b', label: 'Membatalkan aman order >24 jam belum bayar atau COD risiko tinggi tanpa DP' },
    ],
  },
  {
    id: 'step-11-po-resi-closing',
    stepNumber: '11',
    phase: 'FULFILLMENT_CLOSING',
    phaseLabel: 'PO → Closing',
    title: 'Terbit PO White-Label, Input Resi, Lacak & Rekonsiliasi Closing',
    menuLabel: '3. Pesan ke Supplier (PO)',
    targetPage: 'fulfillment',
    secondaryLabel: 'Buka Keuangan & Laba Rugi',
    estimatedTime: 'Ikuti siklus kirim',
    goal: 'Mengirim paket atas nama toko Anda, menjaga kelancaran pengantaran COD, hingga dana cair dan laba bersih tercatat.',
    howToExecute: [
      'Di menu 3. Pesan ke Supplier (PO), terbitkan PO white-label ke supplier (otomatis terpecah jika 1 order berisi beberapa supplier) dan kirim rincian PO via WA sebelum cut-off 15:00 WIB.',
      'Setelah supplier selesai mengemas dan mengirim resi, input nomor resi dan kirim update pengiriman ke WA pembeli.',
      'Pantau pergerakan di menu 4. Lacak Pengiriman; untuk paket COD yang sedang diantar kurir, kirim WA pengingat menyiapkan uang tunai.',
      'Saat status Delivered dan dana COD/Escrow cair, buka menu Keuangan & Laba Rugi untuk menandai PO supplier lunas, kirim Invoice Lunas + promo repeat order, dan sahkan Laba Bersih final.',
    ],
    guardrailRule: 'Catat biaya ongkir retur (RTS) apabila paket gagal antar/ditolak pembeli agar laporan laba bersih tetap jujur dan akurat.',
    completionChecklist: [
      { id: 'chk-11-a', label: 'Menerbitkan PO white-label & mengirim nomor resi ke pembeli' },
      { id: 'chk-11-b', label: 'Melunasi tagihan PO supplier setelah dana cair & mengirim Invoice Lunas' },
    ],
  },
] as Array<BeginnerRoadmapStep & { secondaryLabel?: string }>;

export const DAILY_DROPSHIP_SCHEDULE_BLOCKS: DailyDropshipScheduleBlock[] = [
  {
    id: 'sched-pagi-1',
    timeRangeLabel: '08:00 – 09:30 WIB',
    startHour: 8,
    endHour: 10,
    sessionTitle: 'Sesi Pagi · Respon Chat Semalam, Cek Stok & Audit Order Baru',
    focusArea: 'Layanan Cepat & Saring Pra-Order',
    targetPage: 'inbox',
    targetMenuLabel: 'Chat Pembeli & Supplier',
    secondaryPage: 'orders',
    secondaryMenuLabel: '1. Pesanan Masuk',
    summary:
      'Kecepatan membalas chat pagi hari menentukan closing harian. Pastikan seluruh pertanyaan pembeli semalam dijawab dan stoknya dicek ke supplier.',
    slaTarget: 'Balas chat < 5 menit · Cek stok < 30 menit',
    tasks: [
      {
        id: 'daily-01',
        label: 'Buka Inbox & balas seluruh chat pembeli yang masuk malam/dini hari',
        detail: 'Prioritaskan pembeli yang sudah menanyakan harga, ongkir, atau varian spesifik.',
      },
      {
        id: 'daily-02',
        label: 'Kirim cek stok real-time ke WA supplier untuk produk yang diminati',
        detail: 'Jangan janji ready sebelum supplier mengonfirmasi jumlah stok hari ini.',
      },
      {
        id: 'daily-03',
        label: 'Jalankan Audit 4 Poin pada pesanan masuk & kirim Invoice WA',
        detail: 'Cek duplikat 24 jam, kecamatan & tarif RajaOngkir, stok, serta margin > 0.',
      },
    ],
    avoidMistakeNote: 'Jangan langsung mengonfirmasi pesanan yang margin bersihnya 0 atau minus akibat promo/ongkir keliru.',
  },
  {
    id: 'sched-pagi-2',
    timeRangeLabel: '09:30 – 11:30 WIB',
    startHour: 10,
    endHour: 12,
    sessionTitle: 'Sesi Pra-Siang · Validasi Transfer/COD & Terbit PO Gelombang 1',
    focusArea: 'Keamanan Pembayaran & Antrean PO Pagi',
    targetPage: 'payment-validation',
    targetMenuLabel: '2. Cek Bayar & COD',
    secondaryPage: 'fulfillment',
    secondaryMenuLabel: '3. Pesan ke Supplier (PO)',
    summary:
      'Kunci pembayaran pagi dan segera lempar PO ke supplier agar gudang supplier bisa mulai packing sebelum antrean siang menumpuk.',
    slaTarget: 'Mutasi & COD tervalidasi sebelum 11:30 WIB',
    tasks: [
      {
        id: 'daily-04',
        label: 'Cocokkan mutasi rekening bank pagi dengan kode unik tagihan transfer',
        detail: 'Untuk order > 24 jam belum dibayar, kirim pengingat sopan atau batalkan aman.',
      },
      {
        id: 'daily-05',
        label: 'Kirim konfirmasi WA COD risiko sedang & minta balasan SIAP TERIMA',
        detail: 'Tahan order COD risiko tinggi sampai pembeli membayar DP atau pindah Prepaid.',
      },
      {
        id: 'daily-06',
        label: 'Terbitkan Purchase Order (PO) white-label Gelombang 1 ke supplier',
        detail: 'Kirim ringkasan PO ke WA supplier dan catat konfirmasi penerimaan antrean packing.',
      },
    ],
    avoidMistakeNote: 'Jangan menerbitkan PO hanya bermodal screenshot struk sebelum dana terlihat di mutasi rekening.',
  },
  {
    id: 'sched-siang-cutoff',
    timeRangeLabel: '13:00 – 15:00 WIB',
    startHour: 12,
    endHour: 15,
    sessionTitle: 'Sesi Cut-Off Kurir · Kejar QC Packing & Input Nomor Resi Hari Ini',
    focusArea: 'Kecepatan Pengiriman Same-Day Pickup',
    targetPage: 'fulfillment',
    targetMenuLabel: '3. Pesan ke Supplier (PO)',
    secondaryPage: 'inbox',
    secondaryMenuLabel: 'Chat Pembeli & Supplier',
    summary:
      'Mayoritas ekspedisi dan supplier menetapkan cut-off penjemputan pukul 15:00 WIB. Sesi ini memastikan paket tidak tertunda ke esokan harinya.',
    slaTarget: 'Semua PO siap kirim sebelum 15:00 WIB',
    tasks: [
      {
        id: 'daily-07',
        label: 'Follow-up supplier yang status PO-nya masih menunggu konfirmasi / proses kemas',
        detail: 'Pastikan order tambahan siang hari (Gelombang 2) ikut masuk pick-up kurir sore.',
      },
      {
        id: 'daily-08',
        label: 'Input nomor resi dari supplier & verifikasi kecocokan ekspedisinya',
        detail: 'Jika supplier mengirim resi lewat WA, gunakan ekstraksi resi otomatis di Inbox.',
      },
      {
        id: 'daily-09',
        label: 'Kirim notifikasi nomor resi ke WhatsApp pembeli',
        detail: 'Memberi resi lebih cepat menaikkan kepercayaan pembeli dan mengurangi chat komplain.',
      },
    ],
    avoidMistakeNote: 'Jangan menunda input resi lewat sore karena resi marketplace punya batas tenggat otomatis batal.',
  },
  {
    id: 'sched-sore-growth',
    timeRangeLabel: '15:30 – 17:30 WIB',
    startHour: 15,
    endHour: 18,
    sessionTitle: 'Sesi Sore · Riset Produk, Produksi Konten & Evaluasi Iklan Harian',
    focusArea: 'Pertumbuhan Toko & Optimasi ROAS',
    targetPage: 'marketing',
    targetMenuLabel: 'Promosi & Konten',
    secondaryPage: 'research',
    secondaryMenuLabel: 'Riset Produk & Supplier',
    summary:
      'Waktu khusus mengembangkan bisnis di luar urusan packing: tambah stok ide produk, jadwalkan konten organik, dan potong iklan yang merugi.',
    slaTarget: 'Min 1 konten terjadwal & evaluasi ROAS harian',
    tasks: [
      {
        id: 'daily-10',
        label: 'Evaluasi metrik kampanye iklan hari ini terhadap angka Break-Even ROAS',
        detail: 'Jeda adset yang spend-nya melewati 1,5× CPA target tanpa closing; scale +20% yang profit.',
      },
      {
        id: 'daily-11',
        label: 'Buat & jadwalkan 1–2 konten pendek (Hook 3 detik + Demo) di Kalender Konten',
        detail: 'Gunakan Generator Copy AI untuk mempercepat variasi caption dan naskah video.',
      },
      {
        id: 'daily-12',
        label: 'Tambah atau audit 1 kandidat produk / supplier cadangan di menu Riset',
        detail: 'Selalu siapkan supplier backup agar toko tidak mati saat pemasok utama kehabisan stok.',
      },
    ],
    avoidMistakeNote: 'Jangan sibuk membalas chat saja sampai lupa evaluasi iklan dan membuat konten—nanti traffic besok kering.',
  },
  {
    id: 'sched-malam-closing',
    timeRangeLabel: '19:30 – 21:00 WIB',
    startHour: 18,
    endHour: 24,
    sessionTitle: 'Sesi Malam · Pantau Paket COD, Rekonsiliasi Dana Cair & Tutup Buku',
    focusArea: 'Tekan Retur RTS, Pelunasan PO & Laba Bersih',
    targetPage: 'finance',
    targetMenuLabel: 'Keuangan & Laba Rugi',
    secondaryPage: 'world',
    secondaryMenuLabel: '4. Lacak Pengiriman',
    summary:
      'Pastikan paket COD yang besok diantar kurir sudah diingatkan ke pembeli, dana cair sudah dilunaskan ke supplier, dan profit hari ini tercatat bersih.',
    slaTarget: 'Rekonsiliasi harian tuntas sebelum istirahat',
    tasks: [
      {
        id: 'daily-13',
        label: 'Cek Lacak Pengiriman & kirim WA pengingat tunai ke pembeli COD yang segera diantar',
        detail: 'Pengingat sopan H-0/H-1 terbukti menurunkan gagal antar dan penolakan COD (RTS).',
      },
      {
        id: 'daily-14',
        label: 'Rekonsiliasi dana cair (Escrow/COD), lunasi PO supplier & kirim Invoice Lunas',
        detail: 'Sekalian minta ulasan positif dan kirim penawaran promo repeat order ke pembeli.',
      },
      {
        id: 'daily-15',
        label: 'Review Laba Bersih hari ini & nyalakan Agen AI Chat untuk jaga pertanyaan malam',
        detail: 'Jika ada paket resmi retur (RTS), catat biaya ongkir returnya agar laporan tetap akurat.',
      },
    ],
    avoidMistakeNote: 'Jangan mencampur uang omzet kotor sebagai laba pribadi sebelum tagihan HPP PO supplier dan biaya iklan dibayar.',
  },
];

export const BEGINNER_GOLDEN_RULES: BeginnerGoldenRule[] = [
  {
    id: 'rule-1',
    number: '01',
    title: 'Stok Harus Dicek Sebelum Janji ke Pembeli',
    explanation:
      'Dalam model dropship, stok berada di gudang orang lain. Selalu verifikasi ke WA supplier sebelum mengirim invoice atau menerima transfer.',
    relatedPage: 'inbox',
    relatedMenuLabel: 'Chat Pembeli & Supplier',
  },
  {
    id: 'rule-2',
    number: '02',
    title: 'Uang / Konfirmasi COD Aman Dulu, Baru Terbit PO',
    explanation:
      'Jangan menalangi modal PO supplier dari kantong sendiri untuk order transfer yang belum jelas mutasinya atau COD risiko tinggi tanpa DP.',
    relatedPage: 'payment-validation',
    relatedMenuLabel: '2. Cek Bayar & COD',
  },
  {
    id: 'rule-3',
    number: '03',
    title: 'Kunci Margin Bersih Minimal 15–20% Sejak Riset',
    explanation:
      'Fee marketplace, subsidi ongkir, biaya iklan, dan risiko retur COD bisa memangkas 25–35% omzet. Margin tipis membuat bisnis mudah rugi saat iklan naik.',
    relatedPage: 'research',
    relatedMenuLabel: 'Riset Produk & Supplier',
  },
  {
    id: 'rule-4',
    number: '04',
    title: 'Hitung Ongkir Dari Kota Gudang Supplier (Bukan Rumah Anda)',
    explanation:
      'Jika supplier di Bandung dan pembeli di Surabaya, ongkir wajib dihitung dari Bandung ke Surabaya menggunakan gramasi paket riil.',
    relatedPage: 'products',
    relatedMenuLabel: 'Produk & Harga',
  },
  {
    id: 'rule-5',
    number: '05',
    title: 'Jangan Iklan Tanpa Angka Break-Even ROAS',
    explanation:
      'Kejar profit bersih, bukan sekadar ramai order. Gunakan Kalkulator Break-Even ROAS agar Anda tahu persis kapan harus mematikan iklan boncos.',
    relatedPage: 'marketing-guide',
    relatedMenuLabel: 'Panduan Pemasaran',
  },
  {
    id: 'rule-6',
    number: '06',
    title: 'Rekonsiliasi Laba Bersih & Catat Rugi Retur Secara Jujur',
    explanation:
      'Laba sejati baru dihitung setelah barang diterima, dana cair, tagihan PO supplier dilunasi, dan ongkir retur (jika ada) sudah dipotong.',
    relatedPage: 'finance',
    relatedMenuLabel: 'Keuangan & Laba Rugi',
  },
];

export function calculateBeginnerChecklistProgress(
  steps: BeginnerRoadmapStep[],
  checkedMap: Record<string, boolean>
): { completedCount: number; totalCount: number; percent: number } {
  let totalCount = 0;
  let completedCount = 0;
  for (const step of steps) {
    for (const item of step.completionChecklist) {
      totalCount += 1;
      if (checkedMap[item.id]) {
        completedCount += 1;
      }
    }
  }
  const percent = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;
  return { completedCount, totalCount, percent };
}

export function calculateDailyScheduleProgress(
  blocks: DailyDropshipScheduleBlock[],
  checkedMap: Record<string, boolean>
): { completedCount: number; totalCount: number; percent: number } {
  let totalCount = 0;
  let completedCount = 0;
  for (const block of blocks) {
    for (const task of block.tasks) {
      totalCount += 1;
      if (checkedMap[task.id]) {
        completedCount += 1;
      }
    }
  }
  const percent = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;
  return { completedCount, totalCount, percent };
}

export function getActiveDailyScheduleBlockId(hour24: number): string {
  const matched = DAILY_DROPSHIP_SCHEDULE_BLOCKS.find(
    (b) => hour24 >= b.startHour && hour24 < b.endHour
  );
  if (matched) return matched.id;
  if (hour24 < DAILY_DROPSHIP_SCHEDULE_BLOCKS[0].startHour) {
    return DAILY_DROPSHIP_SCHEDULE_BLOCKS[0].id;
  }
  return DAILY_DROPSHIP_SCHEDULE_BLOCKS[DAILY_DROPSHIP_SCHEDULE_BLOCKS.length - 1].id;
}
