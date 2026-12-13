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

export type ExternalAcquisitionMode = 'OTOMATIS' | 'SEMI_OTOMATIS' | 'MANUAL';

export interface ExternalResearchMethod {
  id: string;
  mode: ExternalAcquisitionMode;
  modeLabel: string;
  title: string;
  externalSource: string;
  summary: string;
  steps: string[];
  actionLabel: string;
  targetPage: NavPage;
}

export interface ExternalResearchCategoryGuide {
  id: 'PRODUK' | 'SUPPLIER';
  title: string;
  subtitle: string;
  methods: ExternalResearchMethod[];
}

export const EXTERNAL_DATA_ACQUISITION_GUIDES: ExternalResearchCategoryGuide[] = [
  {
    id: 'PRODUK',
    title: 'Cara Mengambil Data Produk dari Aplikasi Eksternal',
    subtitle:
      'Pilih cara otomatis dari marketplace, semi-otomatis lewat impor file, atau input manual terpandu.',
    methods: [
      {
        id: 'prod-auto-extension',
        mode: 'OTOMATIS',
        modeLabel: 'Otomatis · Chrome Extension',
        title: 'Scrape Langsung 5 Marketplace Indonesia (Shopee, Tokopedia, TikTok Shop, Lazada, Blibli)',
        externalSource: 'Ekstensi Chrome (folder chrome-extension) → Tab 4: Inbox Scrape Extension',
        summary:
          'Menarik judul, rentang harga, jumlah terjual, rating, stok, deskripsi, spesifikasi, daftar varian lengkap, dan nama toko asli langsung dari browser.',
        steps: [
          'Buka chrome://extensions di Google Chrome, aktifkan Developer mode, klik Load unpacked, lalu pilih folder chrome-extension.',
          'Buka modal Chrome Extension di menu Riset Produk & Supplier, buat Token Pairing lalu salin URL Server & Token ke pengaturan popup ekstensi (atau aktifkan mode Tab Bridge saat tab Dropship OS terbuka).',
          'Buka halaman pencarian atau halaman detail produk di Shopee/Tokopedia/TikTok Shop/Lazada/Blibli, lalu klik tombol + Dropship OS pada kartu produk atau klik Kirim dari popup ekstensi.',
          'Masuk ke Tab 4 (Inbox Scrape Extension), periksa varian & data toko real di Detail, lalu klik + Masuk Riset untuk memindahkan data ke Pipeline Produk.',
        ],
        actionLabel: 'Buka Inbox & Ekstensi Chrome',
        targetPage: 'research',
      },
      {
        id: 'prod-semi-import',
        mode: 'SEMI_OTOMATIS',
        modeLabel: 'Semi-Otomatis · Impor JSON / CSV',
        title: 'Impor JSON Antrean Ekstensi atau File CSV Riset Pihak Ketiga / Excel',
        externalSource: 'Clipboard JSON Ekstensi atau Spreadsheet CSV (Excel / Google Sheets / Tools Riset)',
        summary:
          'Cocok jika koneksi langsung ekstensi ke server dibatasi atau Anda sudah mengumpulkan daftar produk di spreadsheet/aplikasi riset lain.',
        steps: [
          'Untuk JSON Ekstensi: klik Salin JSON Antrean di popup ekstensi Chrome, buka menu Riset → Chrome Extension → tab Impor JSON Cadangan, lalu tempel & proses ke Inbox.',
          'Untuk CSV Riset: siapkan data berformat kolom (Nama Produk, Kategori, Harga Jual, Harga Modal, Berat, Terjual/Bln, Persaingan, Nama Supplier, Kota, WhatsApp).',
          'Klik tombol Impor CSV Riset di menu Riset Produk & Supplier, tempel isi CSV, lalu sistem otomatis menghitung Skor Winning, Laba Bersih, dan membuat kandidat suppliernya sekaligus.',
        ],
        actionLabel: 'Buka Alat Impor Riset',
        targetPage: 'research',
      },
      {
        id: 'prod-manual-ai',
        mode: 'MANUAL',
        modeLabel: 'Manual & AI Radar',
        title: 'Telusuri Tren via AI Radar + Google Search atau Catat Manual',
        externalSource: 'Gemini AI + Google Search Grounding / Penelusuran Marketplace Manual',
        summary:
          'Gunakan AI untuk menemukan ide niche minim perang harga, lalu catat angka kompetitor secara manual lewat formulir kandidat produk.',
        steps: [
          'Buka Tab 3 (AI Radar Tren & Sentra), masukkan kategori/niche dan batas modal maksimal per unit, lalu jalankan pencarian ide produk.',
          'Jika riset dilakukan manual di aplikasi marketplace, catat harga termurah–tertinggi kompetitor, estimasi terjual bulanan, berat gramasi, dan keluhan ulasan bintang 1–3.',
          'Klik + Kandidat Produk untuk menyimpan ke Pipeline Riset Produk dan menguji kelayakan Break-Even CPA.',
        ],
        actionLabel: 'Buka AI Radar & Pipeline Produk',
        targetPage: 'research',
      },
    ],
  },
  {
    id: 'SUPPLIER',
    title: 'Cara Mengambil Data Supplier dari Aplikasi Eksternal',
    subtitle:
      'Kumpulkan kontak pabrik, konveksi, dan distributor tangan pertama dari Google Maps maupun marketplace.',
    methods: [
      {
        id: 'supp-auto-gmaps-live',
        mode: 'OTOMATIS',
        modeLabel: 'Otomatis · Live API Bridge',
        title: 'Tarik Data Pabrik & Gudang Google Maps via Server gosom/google-maps-scraper',
        externalSource: 'Google Maps via Live API Server (GMAPS_SCRAPER_BASE_URL)',
        summary:
          'Menjalankan job scraping Google Maps langsung dari web Dropship OS dan menarik nama usaha, nomor WA/telepon (628...), alamat, website, dan rating.',
        steps: [
          'Jalankan container Docker gosom/google-maps-scraper mode Web Server di VPS/komputer dan isi environment variable GMAPS_SCRAPER_BASE_URL di server.',
          'Buka menu Riset Produk & Supplier → klik Cari via Maps Scraper → buka tab Live API Bridge dan pastikan status server TERHUBUNG.',
          'Atur kata kunci niche & kota sentra di tab Generator Query (mis. Bandung, Jakarta Barat, Solo, Surabaya, Tangerang), lalu klik Mulai Scrape Supplier dan Tarik Hasil ke Pratinjau.',
        ],
        actionLabel: 'Buka Maps Scraper',
        targetPage: 'research',
      },
      {
        id: 'supp-semi-docker-ext',
        mode: 'SEMI_OTOMATIS',
        modeLabel: 'Semi-Otomatis · Docker CLI / Ekstensi Toko',
        title: 'Upload Output CLI Maps Scraper (.csv/.json/.jsonl) atau Ambil Toko Real dari Ekstensi',
        externalSource: 'Docker CLI gosom/google-maps-scraper atau Chrome Extension Marketplace',
        summary:
          'Tanpa server 24 jam, Anda tetap bisa scrape massal sekali jalan di komputer atau mempromosikan toko asli hasil scrape produk marketplace.',
        steps: [
          'Via Docker CLI: buka Cari via Maps Scraper → tab Generator Query & Docker CLI → pilih kota sentra & unduh file queries.txt.',
          'Jalankan perintah Docker yang disiapkan di terminal laptop/VPS hingga menghasilkan file output (.csv, .json, atau .jsonl), lalu unggah di Tab 1 modal untuk dinilai skor Sinyal Pabriknya secara otomatis.',
          'Via Chrome Extension: saat Anda scrape halaman detail produk marketplace, data toko asli (nama toko, link toko, kota, rating) ikut masuk ke Inbox Scrape Extension. Klik + Ref. Toko untuk menjadikannya Kandidat Supplier.',
        ],
        actionLabel: 'Buka Maps Scraper / Inbox Ekstensi',
        targetPage: 'research',
      },
      {
        id: 'supp-manual-directory',
        mode: 'MANUAL',
        modeLabel: 'Manual · Direktori & CSV',
        title: 'Input dari Google Maps Manual, Direktori Sentra Industri, 1688, atau Impor CSV',
        externalSource: 'Google Maps, Direktori Kemenperin/Sentra, 1688, atau Spreadsheet Supplier',
        summary:
          'Cari langsung menggunakan kata kunci tangan pertama lalu verifikasi dengan Checklist 6 Poin anti-makelar dan outreach WhatsApp.',
        steps: [
          'Cari di Google Maps/direktori memakai kombinasi kata kunci "pabrik [produk] [kota]", "konveksi [produk]", atau "distributor utama [produk]".',
          'Masukkan hasilnya satu per satu lewat tombol + Kandidat Supplier, atau impor massal lewat Impor CSV Riset (isi kolom Nama Supplier, Kota, WhatsApp).',
          'Gunakan tombol Outreach WA untuk mengirim template cek status tangan pertama dan lengkapi Checklist 6 Poin sebelum memilih Mitra Aktif.',
        ],
        actionLabel: 'Buka Kandidat Supplier',
        targetPage: 'research',
      },
    ],
  },
];

export interface ProvenResearchInsightMethod {
  id: string;
  badge: string;
  title: string;
  howToFind: string[];
  whatDataToCollect: string[];
  decisionRule: string;
}

export interface ProvenResearchInsightGroup {
  id: 'PRODUK' | 'SUPPLIER';
  title: string;
  subtitle: string;
  methods: ProvenResearchInsightMethod[];
}

export const PROVEN_RESEARCH_INSIGHTS: ProvenResearchInsightGroup[] = [
  {
    id: 'PRODUK',
    title: 'Ilmu Teruji: Metode Mencari & Mengumpulkan Data Produk Winning',
    subtitle:
      'Cara praktis di lapangan untuk menemukan produk yang benar-benar dicari pembeli—terlepas dari alat bantu apa pun yang Anda pakai.',
    methods: [
      {
        id: 'insight-prod-review-mining',
        badge: 'Review Mining',
        title: 'Bedah Ulasan Bintang 1–3 pada Produk Terlaris di Marketplace',
        howToFind: [
          'Buka Shopee, Tokopedia, atau Lazada di kategori target lalu urutkan produk berdasarkan Terlaris (Top Sales).',
          'Jangan terpaku pada ulasan bintang 5—filter ulasan Bintang 1, 2, dan 3 serta ulasan dengan foto/video terbantu.',
          'Catat keluhan yang muncul berulang kali dari pembeli asli (misal: bahan tipis, sambungan bocor, kabel pendek, panduan pakai membingungkan, atau packing penyok).',
        ],
        whatDataToCollect: [
          'Daftar 3–5 keluhan utama pembeli pada kompetitor teratas',
          'Varian warna/ukuran yang paling sering habis atau paling banyak diulas',
          'Harga wajar yang tetap bersedia dibayar pembeli bila keluhan tersebut teratasi',
        ],
        decisionRule:
          'Produk terbaik bukan yang paling murah, melainkan produk dengan permintaan terbukti tetapi memiliki celah kualitas atau bonus yang bisa Anda perbaiki.',
      },
      {
        id: 'insight-prod-social-intent',
        badge: 'Demand Velocity',
        title: 'Saring Video Viral TikTok & Reels Lewat Sinyal Komentar Pembeli',
        howToFind: [
          'Telusuri TikTok, Instagram Reels, TikTok Creative Center, atau Shopee Video dengan kata kunci berbasis masalah ("solusi dapur sempit", "racun barang rumah", "alat bantu kerja").',
          'Buka kolom komentar di video dengan views puluhan ribu hingga ratusan ribu dalam 14–30 hari terakhir.',
          'Bedakan konten hiburan dengan konten niat beli: cari komentar seperti "spill link", "beli di mana", "harganya berapa", atau "butuh banget buat di rumah".',
        ],
        whatDataToCollect: [
          'Contoh video hook 3 detik yang memicu banyak komentar tanya beli',
          'Alasan emosional atau masalah praktis yang membuat penonton tertarik',
          'Perkiraan seberapa banyak toko di marketplace lokal yang sudah menjual barang yang sama',
        ],
        decisionRule:
          'Masuklah saat produk sedang naik dan komentar tanya beli tinggi, namun penjual lokalnya belum sampai membanjiri marketplace dengan perang harga.',
      },
      {
        id: 'insight-prod-search-season',
        badge: 'Search Intent',
        title: 'Uji Permintaan Stabil dengan Autocomplete Pencarian & Google Trends',
        howToFind: [
          'Ketik 1–2 kata masalah di kolom pencarian Shopee/Tokopedia/Google tanpa menekan Enter untuk melihat daftar saran (Autocomplete) yang paling sering diketik pembeli.',
          'Cek kata kunci produk tersebut di Google Trends (wilayah Indonesia, rentang 12 bulan terakhir) untuk melihat apakah grafiknya stabil atau hanya meledak sesaat.',
          'Periksa dimensi fisik barang: pilih barang ringan (< 1 kg), tidak mudah pecah saat dibanting kurir, dan tidak bergantung ukuran badan yang rawan salah pilih.',
        ],
        whatDataToCollect: [
          'Kata kunci turunan spesifik yang paling sering dicari calon pembeli',
          'Pola grafik: Evergreen (stabil sepanjang tahun) vs Musiman (Ramadan, hujan, masuk sekolah)',
          'Estimasi berat & volume paket termasuk kardus/bubble wrap agar ongkir tidak meleset',
        ],
        decisionRule:
          'Untuk pemula, prioritaskan produk evergreen dengan berat di bawah 1 kg, variasi ukuran minimal, dan tidak mudah rusak agar tingkat retur (RTS) tetap rendah.',
      },
      {
        id: 'insight-prod-competitor-gap',
        badge: 'Market Audit',
        title: 'Audit Harga Kompetitor Realistis (Waspadai Harga Pancingan & Red Ocean)',
        howToFind: [
          'Bandingkan 5–10 toko penjual teratas untuk produk yang persis sama di marketplace.',
          'Klik masuk ke masing-masing varian produk—sering kali harga rendah di halaman pencarian hanyalah harga aksesoris kecil/refill, bukan unit utamanya.',
          'Periksa kecepatan terjual nyata dalam 30 hari terakhir (lihat jumlah ulasan terbaru dalam 1 bulan) serta rasio toko Mall/Official Store di halaman pertama.',
        ],
        whatDataToCollect: [
          'Harga jual realistis varian utama (bukan harga pancingan termurah)',
          'Kota pengiriman mayoritas penjual terlaris (petunjuk lokasi pusat importir/pabriknya)',
          'Rentang harga rata-rata agar Anda bisa menghitung target harga jual dengan margin bersih >= 15–20%',
        ],
        decisionRule:
          'Hindari kategori yang halaman pertamanya didominasi Official Store dengan harga jual nyaris sama dengan harga modal grosir.',
      },
    ],
  },
  {
    id: 'SUPPLIER',
    title: 'Ilmu Teruji: Metode Mencari & Menyaring Supplier Tangan Pertama',
    subtitle:
      'Teknik memetakan sentra produksi, melacak sumber pabrik, dan membedakan produsen/importir asli dari makelar.',
    methods: [
      {
        id: 'insight-supp-geo-hub',
        badge: 'Sentra Geografis',
        title: 'Petakan Kota Sentra Industri & Gudang Importir di Indonesia',
        howToFind: [
          'Cari pemasok berdasarkan klaster sentra produksinya, bukan secara acak seluruh Indonesia.',
          'Contoh klaster teruji: Jakarta Barat/Tangerang (Mangga Dua, Glodok, Dadap, Kosambi) untuk importir barang China & gadget/homeware; Bandung/Cimahi untuk konveksi tas & fesyen; Solo/Pekalongan untuk batik & daster; Surabaya/Sidoarjo untuk perabot plastik & hub distribusi Indonesia Timur; Jepara untuk kriya kayu.',
          'Saat mencari di Google Maps atau direktori bisnis, gunakan prefiks "pabrik", "konveksi", "sentra produksi", "gudang importir", atau "distributor utama" — hindari kata "dropship" atau "eceran".',
        ],
        whatDataToCollect: [
          'Nama usaha, alamat lengkap (kawasan pergudangan/industri vs ruko eceran), dan kota asal kirim',
          'Nomor WhatsApp admin grosir/B2B beserta jam operasional & batas cut-off pengiriman harian',
          'Kedekatan kota gudang supplier dengan kota target mayoritas pembeli Anda (memangkas ongkir)',
        ],
        decisionRule:
          'Supplier tangan pertama hampir selalu berada di kawasan sentra/pergudangan kota hub dan menawarkan selisih harga modal jauh lebih rendah daripada penjual eceran.',
      },
      {
        id: 'insight-supp-image-reverse',
        badge: 'Reverse Image',
        title: 'Lacak Sumber Pabrik Lewat Pencarian Gambar (Google Lens / 1688 / Grosir B2B)',
        howToFind: [
          'Ambil foto polos produk pemenang dari marketplace, lalu jalankan pencarian gambar menggunakan Google Lens atau fitur cari-foto di marketplace grosir (1688, Alibaba, Indotrading, Ralali, PaDi UMKM).',
          'Dari hasil 1688/Alibaba, catat nama produk teknis, berat bersih pabrikan, dan patokan harga pabrik (ex-factory) untuk mengetahui apakah harga modal lokal yang ditawarkan supplier Indonesia masuk akal.',
          'Gunakan kata kunci model/kode barang yang sama di Shopee/Tokopedia dengan filter lokasi Jakarta Barat/Tangerang/Surabaya dan urutkan stok terbanyak untuk menemukan importir lokal yang sudah menyetok barangnya di Indonesia.',
        ],
        whatDataToCollect: [
          'Patokan harga modal asli di tingkat pabrik/importir (sebagai pembanding negosiasi)',
          'Minimal Order Quantity (MOQ) grosir atau syarat gabung reseller/dropship tanpa minimum',
          'Ketersediaan stok lokal siap kirim (ready stock Indonesia vs pre-order impor)',
        ],
        decisionRule:
          'Membandingkan harga pabrik (1688) dengan penawaran importir lokal menghindarkan Anda mengambil barang dari makelar lapis ketiga.',
      },
      {
        id: 'insight-supp-broker-filter',
        badge: 'Anti-Makelar',
        title: 'Audit Jejak Digital Toko Sebelum Menghubungi (Pabrik vs Reseller Gado-Gado)',
        howToFind: [
          'Periksa etalase toko di marketplace atau foto ulasan di Google Maps sebelum mengirim pesan.',
          'Pabrik/distributor asli biasanya fokus pada 1–2 kategori produk sejenis dengan banyak varian teknis/sparepart, stok ribuan pcs per SKU, serta foto gudang/mesin/tumpukan kardus asli di ulasan Google Maps.',
          'Waspadai ciri makelar/reseller bertingkat: katalog campur-aduk lintas kategori tanpa benang merah, stok rata-rata 1–5 pcs, foto seluruhnya hasil comot berwatermark beda-beda, dan waktu pengemasan > 2 hari.',
        ],
        whatDataToCollect: [
          'Konsistensi katalog & kedalaman stok per varian',
          'Bukti foto fasilitas gudang/produksi di Google Maps atau media sosial pabrik',
          'Reputasi ketepatan waktu kirim & respon chat admin',
        ],
        decisionRule:
          'Jangan bergantung pada 1 pemasok saja—kunci minimal 1 supplier utama dan 1 supplier cadangan untuk setiap produk fokus agar toko tidak lumpuh saat stok habis.',
      },
      {
        id: 'insight-supp-field-verify',
        badge: 'Verifikasi Lapangan',
        title: 'Uji Bukti Stok Real, Skema White-Label & Pesan Sampel Mandiri',
        howToFind: [
          'Saat menghubungi admin supplier lewat WhatsApp, minta foto atau video stok gudang hari ini disertai tulisan tanggal/nama toko Anda di kertas.',
          'Ajukan 4 pertanyaan kunci: (1) daftar harga bertingkat (satuan vs grosir), (2) kesediaan kirim white-label (nama pengirim toko Anda tanpa nota/stiker supplier), (3) dukungan resi otomatis marketplace & COD, (4) aturan retur jika barang cacat/rusak.',
          'Pesan 1–2 pcs sampel sebagai pembeli biasa (atau uji order kecil) sebelum menjalankan iklan berbayar.',
        ],
        whatDataToCollect: [
          'Harga modal net per tier kuantitas & biaya packing tambahan (jika ada)',
          'Kecepatan respon WA (< 30 menit saat jam kerja) & jam cut-off pickup kurir hari yang sama',
          'Kualitas fisik barang asli, kerapian kemasan, dan akurasi berat paket timbangan nyata',
        ],
        decisionRule:
          'Supplier yang menolak foto stok real, membalas chat > 2 jam, atau menolak white-label berisiko merusak reputasi toko dan memicu pembatalan otomatis marketplace.',
      },
    ],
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
    title: 'Ambil Data Produk (Otomatis/Manual) & Uji Kelayakan Margin',
    menuLabel: 'Riset Produk & Supplier',
    targetPage: 'research',
    estimatedTime: '45–60 menit',
    goal: 'Mengumpulkan kandidat produk dari marketplace atau alat eksternal (otomatis/impor/manual), lalu menyaring 1–3 produk bernilai margin bersih aman >= 15–20%.',
    howToExecute: [
      'Cara Otomatis (Chrome Extension): pasang ekstensi Chrome dari folder chrome-extension, buka pencarian/detail produk di Shopee, Tokopedia, TikTok Shop, Lazada, atau Blibli, lalu klik + Dropship OS / Kirim agar harga, terjual, varian, dan toko asli otomatis masuk ke Tab 4 (Inbox Scrape Extension) lalu klik + Masuk Riset.',
      'Cara Semi-Otomatis (Impor JSON/CSV): salin JSON dari popup ekstensi ke tab Impor JSON Cadangan, atau unggah/tempel data hasil ekspor Excel/tools lain lewat Impor CSV Riset untuk langsung menghitung skor winning dan margin.',
      'Cara AI Radar & Manual: jalankan Tab 3 (AI Radar Tren) untuk ide niche berbasis Google Search atau klik + Kandidat Produk secara manual, lalu pastikan hanya melanjutkan produk yang statusnya Layak Tes / Winning Potential dengan Break-Even CPA aman.',
    ],
    guardrailRule: 'Gugurkan (DROPPED) produk dengan margin kotor tipis atau biaya iklan break-even terlalu kecil agar modal tidak habis di tes pertama.',
    completionChecklist: [
      { id: 'chk-02-a', label: 'Mengambil minimal 3 kandidat produk (via Ekstensi Chrome, Impor CSV/JSON, AI Radar, atau input manual)' },
      { id: 'chk-02-b', label: 'Memastikan produk terpilih punya margin bersih minimal 15–20%' },
    ],
  },
  {
    id: 'step-03-riset-supplier',
    stepNumber: '03',
    phase: 'PERSIAPAN_FONDASI',
    phaseLabel: 'Riset Supplier',
    title: 'Ambil Data Supplier (Scraper/Manual) & Verifikasi Tangan Pertama',
    menuLabel: 'Riset Produk & Supplier',
    targetPage: 'research',
    estimatedTime: '1–2 jam',
    goal: 'Menarik daftar pabrik, konveksi, atau distributor dari Google Maps / marketplace (otomatis atau manual), lalu mengunci pemasok tangan pertama dengan layanan white-label.',
    howToExecute: [
      'Cara Otomatis (Maps Scraper Live API): hubungkan server gosom/google-maps-scraper (GMAPS_SCRAPER_BASE_URL), buka Cari via Maps Scraper → pilih kota sentra (Bandung, Jakarta Barat, Solo, Surabaya, Tangerang) → klik Mulai Scrape Supplier & Tarik Hasil ke Pratinjau.',
      'Cara Semi-Otomatis (Docker CLI / Toko Marketplace): jika belum punya server API, unduh queries.txt & jalankan perintah Docker gosom/google-maps-scraper lalu unggah file .csv/.json/.jsonl ke tab Impor; atau klik + Ref. Toko pada produk di Inbox Scrape Extension untuk mengambil data toko asli dari marketplace.',
      'Cara Manual & Verifikasi: cari langsung di Google Maps/direktori atau impor CSV supplier, kirim outreach WhatsApp dari sistem, lengkapi Checklist 6 Poin Tangan Pertama (skor ideal >= 75), uji 1 sampel, lalu klik Jadikan Mitra.',
    ],
    guardrailRule: 'Hindari reseller bertingkat yang membalas chat > 2 jam atau menolak mengirim paket atas nama pengirim toko Anda (white-label).',
    completionChecklist: [
      { id: 'chk-03-a', label: 'Mengumpulkan kandidat supplier (via Maps Scraper, + Ref. Toko Ekstensi, Impor CSV, atau manual)' },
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
