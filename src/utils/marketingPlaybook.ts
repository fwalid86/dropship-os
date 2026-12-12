export interface PlaybookStep {
  title: string;
  action: string;
  metricTarget: string;
  pitfallToAvoid: string;
}

export interface MarketingPhase {
  id: string;
  number: string;
  title: string;
  shortTitle: string;
  summary: string;
  durationHint: string;
  coreObjective: string;
  steps: PlaybookStep[];
  checklist: Array<{ id: string; label: string }>;
  relatedModule: {
    page: 'products' | 'suppliers' | 'channels' | 'marketing' | 'payment-validation' | 'customers' | 'inbox';
    label: string;
  };
}

export interface ChannelStrategy {
  id: string;
  name: string;
  trafficType: 'Search / Intent' | 'Interruptive / Discovery' | 'Direct / Conversational';
  bestFor: string;
  recommendedMinMarginIDR: number;
  initialBudgetHint: string;
  keyMetric: string;
  strengths: string[];
  risks: string[];
  executionFlow: string;
}

export interface CopyTemplate {
  id: string;
  title: string;
  channel: string;
  framework: string;
  purpose: string;
  template: string;
}

export interface BreakEvenInput {
  sellingPrice: number;
  supplierCost: number;
  marketplaceFeePercent: number;
  shippingSubsidy: number;
  codReturnRatePercent: number;
  targetNetProfitPerUnit: number;
}

export interface BreakEvenResult {
  sellingPrice: number;
  supplierCost: number;
  marketplaceFeeAmount: number;
  codRiskBuffer: number;
  grossMarginBeforeAds: number;
  zeroProfitMaxCpa: number;
  maxCpaWithTargetProfit: number;
  breakEvenRoas: number;
  recommendedTargetRoas: number;
  isViable: boolean;
  viabilityReason: string;
}

export const DROPSHIP_MARKETING_PHASES: MarketingPhase[] = [
  {
    id: 'riset-produk',
    number: '01',
    title: 'Riset Produk Winning & Validasi Supplier',
    shortTitle: 'Riset Produk',
    summary:
      'Pemasaran yang hebat tidak bisa menyelamatkan produk yang salah. Pilih produk dengan permintaan nyata, margin cukup untuk menanggung biaya iklan, dan pasokan supplier yang stabil.',
    durationHint: 'Hari 1–2',
    coreObjective: 'Menemukan minimal 3 kandidat SKU dengan margin sehat dan minimal 2 supplier terverifikasi.',
    steps: [
      {
        title: 'Filter 4 Kriteria Produk Winning Dropship',
        action:
          'Cari produk yang memecahkan masalah spesifik (problem-solver) atau punya efek visual kuat saat didemonstrasikan dalam 3 detik pertama. Pastikan berat paket di bawah 1 kg agar ongkir tidak menghambat konversi luar kota.',
        metricTarget: 'Harga jual ideal Rp 95.000 – Rp 299.000 (impulse buying range)',
        pitfallToAvoid:
          'Menjual barang generik berharga Rp 15.000–Rp 30.000 dengan margin Rp 5.000 karena tidak akan cukup menutup biaya iklan atau admin marketplace.',
      },
      {
        title: 'Audit Permintaan di Shopee, Tokopedia & TikTok Creative Center',
        action:
          'Cek jumlah terjual 30 hari terakhir pada 5 kompetitor teratas, baca ulasan bintang 1–3 untuk menemukan keluhan pembeli yang bisa Anda jadikan keunggulan penawaran, serta pantau tren video berbayar di TikTok.',
        metricTarget: 'Minimal 3 kompetitor aktif dengan penjualan > 100 unit/bulan',
        pitfallToAvoid:
          'Mengandalkan selera pribadi tanpa melihat bukti transaksi atau ulasan nyata pasar Indonesia.',
      },
      {
        title: 'Kunci Supplier Utama + Supplier Cadangan',
        action:
          'Hubungi langsung supplier untuk memastikan stok riil harian, jam cut-off pengiriman, kesiapan resi otomatis (marketplace), serta kebijakan retur jika barang cacat produksi.',
        metricTarget: 'Waktu proses supplier <= 24 jam · Rating >= 4.7/5',
        pitfallToAvoid:
          'Mulai beriklan besar-besaran hanya dengan 1 supplier tanpa cadangan—ketika stok kosong, biaya iklan terbuang dan penalti toko naik.',
      },
    ],
    checklist: [
      { id: 'p1-c1', label: 'Validasi berat paket <= 1 kg dan tidak mudah pecah saat pengiriman reguler' },
      { id: 'p1-c2', label: 'Catat 3 keluhan utama pembeli dari ulasan kompetitor sebagai bahan penawaran' },
      { id: 'p1-c3', label: 'Tautkan minimal 1 supplier utama dan 1 supplier cadangan di modul Mitra Supplier' },
    ],
    relatedModule: {
      page: 'suppliers',
      label: 'Kelola Mitra Supplier',
    },
  },
  {
    id: 'unit-economics',
    number: '02',
    title: 'Struktur Harga, Margin & Batas Iklan (Break-Even ROAS)',
    shortTitle: 'Harga & ROAS',
    summary:
      'Kesalahan paling fatal dropshipper pemula adalah menaikkan iklan tanpa tahu titik impasnya. Hitung seluruh potongan kanal, subsidi ongkir, dan cadangan retur COD sebelum menentukan anggaran promosi.',
    durationHint: 'Hari 2',
    coreObjective: 'Menetapkan harga jual yang menyisakan ruang iklan (Max CPA) minimal 25% dari harga jual.',
    steps: [
      {
        title: 'Hitung Semua Komponen Biaya Tersembunyi',
        action:
          'Masukkan HPP supplier, biaya admin & program Gratis Ongkir marketplace (biasanya 6%–11%), biaya penanganan pembayaran, subsidi ongkir jika ada, serta estimasi cadangan retur COD (3%–8% untuk traffic cold).',
        metricTarget: 'Gross margin sebelum iklan minimal 35%–45% dari harga jual',
        pitfallToAvoid:
          'Mengira laba = Harga Jual - Harga Supplier, lalu kaget saldo habis karena komisi platform dan ongkir retur COD.',
      },
      {
        title: 'Tetapkan Break-Even ROAS & Max CPA',
        action:
          'Gunakan kalkulator Break-Even ROAS di halaman ini. Jika Max CPA Anda Rp 45.000 per order, maka iklan dengan biaya per konversi Rp 50.000 harus segera dihentikan atau diperbaiki kreatifnya.',
        metricTarget: 'Target ROAS aktual >= 1.3x dari Break-Even ROAS agar profit bersih aman',
        pitfallToAvoid:
          'Mempertahankan iklan yang ROAS-nya terlihat tinggi di dashboard Ads (misal 3x), padahal titik impas produk tersebut 3.4x.',
      },
      {
        title: 'Gunakan Strategi Bundling & Tier Harga',
        action:
          'Naikkan Average Order Value (AOV) dengan paket Beli 2 Lebih Hemat atau tambah produk komplementer berbiaya murah. AOV lebih tinggi membuat biaya iklan per rupiah omzet jauh lebih ringan.',
        metricTarget: 'Minimal 20% pesanan memilih paket bundling / 2+ unit',
        pitfallToAvoid:
          'Perang harga termurah melawan tangan pertama/pabrik tanpa memberi nilai tambah paket atau layanan.',
      },
    ],
    checklist: [
      { id: 'p2-c1', label: 'Hitung Break-Even ROAS dan Max CPA untuk produk fokus di kalkulator' },
      { id: 'p2-c2', label: 'Buat minimal 1 varian paket bundling untuk menaikkan nilai pesanan rata-rata' },
      { id: 'p2-c3', label: 'Sinkronkan persentase komisi kanal di modul Produk & Harga' },
    ],
    relatedModule: {
      page: 'products',
      label: 'Atur Produk & Harga',
    },
  },
  {
    id: 'aset-konversi',
    number: '03',
    title: 'Optimasi Halaman Produk & Aset Konversi Toko',
    shortTitle: 'Aset & Toko',
    summary:
      'Iklan hanya bertugas membawa orang ke etalase Anda. Halaman produk, foto, video demo, dan kecepatan respons adalah penentu apakah pengunjung jadi membeli atau pergi ke kompetitor.',
    durationHint: 'Hari 3–4',
    coreObjective: 'Menyiapkan listing produk yang menjawab keraguan pembeli dalam waktu kurang dari 15 detik.',
    steps: [
      {
        title: 'Terapkan Formula Judul SEO Marketplace',
        action:
          'Susun judul dengan pola: [Jenis Produk Utama] + [Kata Kunci Turunan] + [Keunggulan Utama/Material] + [Ukuran/Cocok Untuk]. Hindari simbol berlebihan atau pengulangan kata yang tidak natural.',
        metricTarget: '70–100 karakter memuat minimal 3 kata kunci pencarian pembeli',
        pitfallToAvoid:
          'Menyalin mentah-mentah judul supplier yang penuh kode internal pabrik sehingga tidak muncul saat dicari pembeli.',
      },
      {
        title: 'Bangun 5 Slide Foto + 1 Video Demo Jelas',
        action:
          'Slide 1: Foto produk bersih dengan badge manfaat singkat (tanpa menutupi produk). Slide 2: Demo masalah vs solusi. Slide 3: Spesifikasi & ukuran nyata. Slide 4: Cara pakai/isi paket. Slide 5: Jaminan garansi & pengemasan aman.',
        metricTarget: 'CTR thumbnail pencarian marketplace > 2.0%',
        pitfallToAvoid:
          'Memakai foto buram ber-watermark toko lain yang langsung menurunkan kepercayaan pembeli.',
      },
      {
        title: 'Tulis Deskripsi Anti-Ragu (Skimming Friendly)',
        action:
          'Buka deskripsi dengan 3 poin manfaat utama, lanjutkan dengan isi paket lengkap, spesifikasi ukuran/berat, jadwal pengiriman harian, dan garansi tukar unit jika rusak saat diterima (syarat video unboxing).',
        metricTarget: 'Tingkat konversi halaman produk >= 2.5% (Shopee/Tokopedia) atau >= 1.5% (LP)',
        pitfallToAvoid:
          'Menulis paragraf panjang tanpa spasi atau hanya menulis spesifikasi teknis tanpa manfaat bagi pengguna.',
      },
    ],
    checklist: [
      { id: 'p3-c1', label: 'Rapikan judul SEO dan deskripsi anti-ragu untuk 3 SKU unggulan' },
      { id: 'p3-c2', label: 'Siapkan minimal 5 foto informatif dan 1 video demo berdurasi 15–30 detik' },
      { id: 'p3-c3', label: 'Pastikan tarif & estimasi ongkir dari kota gudang supplier akurat' },
    ],
    relatedModule: {
      page: 'channels',
      label: 'Cek Kanal Penjualan',
    },
  },
  {
    id: 'konten-organik',
    number: '04',
    title: 'Mesin Konten Organik (TikTok, IG Reels & Shopee Video)',
    shortTitle: 'Konten Organik',
    summary:
      'Sebelum membakar anggaran iklan, uji pesan pemasaran Anda melalui video pendek organik. Video yang mampu menahan perhatian di konten organik hampir selalu menjadi iklan berbayar yang murah.',
    durationHint: 'Minggu 1–2',
    coreObjective: 'Memproduksi konten konsisten dengan pola Hook-Body-CTA untuk menemukan angle video terbaik.',
    steps: [
      {
        title: 'Gunakan 3 Jenis Hook di 3 Detik Pertama',
        action:
          'Uji variasi pembuka: (1) Hook Masalah ("Meja kerja selalu penuh kabel berantakan?"), (2) Hook Visual/Kontras (perbandingan sebelum vs sesudah), dan (3) Hook Penawaran ("Cuma Rp 100 ribuan tapi kepakai tiap hari").',
        metricTarget: '3-Second Video View Rate >= 35% dan tonton sampai habis >= 12%',
        pitfallToAvoid:
          'Membuka video dengan salam lama ("Halo guys, kali ini aku mau review...") sehingga penonton langsung scroll sebelum melihat produk.',
      },
      {
        title: 'Struktur Naskah 25–35 Detik (Problem -> Demo -> Proof -> CTA)',
        action:
          'Detik 0–3: Hook masalah. Detik 3–18: Tunjukkan produk bekerja secara nyata (zoom tekstur, tes fungsi). Detik 18–25: Sebutkan garansi/keunggulan praktis. Detik 25–30: Arahkan ke keranjang kuning, link bio, atau chat WA.',
        metricTarget: 'Posting 1–2 video per hari selama 14 hari dengan 3 angle berbeda per produk',
        pitfallToAvoid:
          'Mengunggah ulang video iklan kompetitor mentah-mentah (kena pembatasan reach / duplikat konten di TikTok & Shopee Video).',
      },
      {
        title: 'Manfaatkan Live Streaming Sederhana & Keranjang Afiliasi',
        action:
          'Jadwalkan sesi Live 60–90 menit di jam istirahat (12.00) atau malam (19.30–21.00) untuk menjawab pertanyaan ukuran/bahan secara langsung, dan buka komisi afiliasi 5%–10% untuk kreator mikro.',
        metricTarget: 'Minimal 5 kreator afiliasi menerima sampel atau materi video produk fokus',
        pitfallToAvoid:
          'Menunggu studio mahal untuk mulai Live—pembeli Indonesia lebih percaya demo jujur dengan pencahayaan terang dan suara jelas.',
      },
    ],
    checklist: [
      { id: 'p4-c1', label: 'Buat 3 variasi skrip Hook-Body-CTA menggunakan Generator Konten AI' },
      { id: 'p4-c2', label: 'Jadwalkan minimal 7 konten minggu ini ke Kalender Konten' },
      { id: 'p4-c3', label: 'Siapkan paket komisi afiliasi dengan tetap menjaga margin bersih di atas 15%' },
    ],
    relatedModule: {
      page: 'marketing',
      label: 'Buka Studio Konten & Kampanye',
    },
  },
  {
    id: 'iklan-berbayar',
    number: '05',
    title: 'Eksekusi Iklan Berbayar (Shopee, TikTok & Meta Ads)',
    shortTitle: 'Iklan Berbayar',
    summary:
      'Iklan berbayar mempercepat validasi dan volume penjualan. Kunci keberhasilannya bukan menebak pengaturan rahasia, melainkan disiplin menguji kreatif dan mematikan iklan yang melewati batas CPA.',
    durationHint: 'Minggu 2–3',
    coreObjective: 'Menjalankan fase testing berbudget terukur dan melakukan scaling hanya pada kreatif pemenang.',
    steps: [
      {
        title: 'Fase Testing Terkendali (48–72 Jam Pertama)',
        action:
          'Untuk TikTok/Meta Ads: jalankan 1 kampanye dengan 3–5 materi video berbeda (hook berbeda, isi sama). Untuk Shopee Ads: pilih produk yang sudah punya minimal 5 ulasan bintang 4.8+, mulai dengan Iklan Pencarian kata kunci spesifik.',
        metricTarget: 'CTR Link/Produk >= 1.5% · CPC terjaga sesuai batas Max CPA',
        pitfallToAvoid:
          'Mengubah setting iklan setiap 3 jam sebelum algoritma selesai belajar, atau menaruh seluruh budget mingguan ke 1 video saja.',
      },
      {
        title: 'Aturan Evaluasi Tegas (Cut Loss vs Pertahankan)',
        action:
          'Jika biaya iklan sudah menyentuh 1x harga jual (atau 1.5x Max CPA) tanpa ada 1 pun penjualan/ATC berkualitas, matikan kreatif tersebut dan ganti dengan hook baru. Jangan berharap iklan rugi mendadak untung tanpa ubah kreatif.',
        metricTarget: 'Evaluasi harian di jam yang sama setiap pagi berdasarkan data konversi',
        pitfallToAvoid:
          'Baper mempertahankan iklan yang banyak like dan komentar tetapi nol checkout.',
      },
      {
        title: 'Teknik Scaling Aman Tanpa Merusak Stok Supplier',
        action:
          'Saat menemukan iklan pemenang (ROAS di atas target selama 3 hari berturut-turut), naikkan budget bertahap 20%–30% per hari atau duplikasi ke audiens yang lebih luas. Cek ulang stok supplier sebelum menaikkan spend.',
        metricTarget: 'ROAS stabil >= Recommended Target ROAS selama 3 hari sebelum scale-up',
        pitfallToAvoid:
          'Menaikkan budget 5x lipat dalam semalam tanpa mengecek kapasitas kirim harian supplier.',
      },
    ],
    checklist: [
      { id: 'p5-c1', label: 'Pastikan produk sudah memiliki ulasan awal sebelum menyalakan Shopee Ads' },
      { id: 'p5-c2', label: 'Siapkan minimal 3 variasi video kreatif sebelum meluncurkan TikTok/Meta Ads' },
      { id: 'p5-c3', label: 'Catat setiap kampanye dan ROAS target di Manajer Kampanye' },
    ],
    relatedModule: {
      page: 'marketing',
      label: 'Kelola Kampanye & ROAS',
    },
  },
  {
    id: 'closing-cod',
    number: '06',
    title: 'Konversi Chat WhatsApp & Mitigasi Retur COD',
    shortTitle: 'Closing & COD',
    summary:
      'Untuk trafik iklan menuju WhatsApp atau halaman pembayaran COD, kecepatan respons dan validasi alamat adalah penyelamat utama profit dropship agar tidak tergerus ongkir gagal kirim.',
    durationHint: 'Operasional Harian',
    coreObjective: 'Menjaga kecepatan balas chat < 5 menit dan menekan angka gagal kirim COD di bawah 5%.',
    steps: [
      {
        title: 'Skrip Balas Cepat dengan Teknik Assumptive Closing',
        action:
          'Jawab pertanyaan harga/ongkir langsung dengan manfaat utama, pilihan varian paling laris, lalu akhiri dengan pertanyaan pilihan agar pembeli mudah mengambil keputusan (contoh: "Mau warna Hitam atau Navy, Kak?").',
        metricTarget: 'Response time < 5 menit pada jam operasional · Closing rate chat >= 25%',
        pitfallToAvoid:
          'Hanya menjawab "Ready kak, silakan order" tanpa memandu langkah pembayaran atau menanyakan alamat pengiriman.',
      },
      {
        title: 'Wajib Konfirmasi Ulang Pesanan COD Sebelum Rilis PO',
        action:
          'Sebelum meneruskan order COD ke supplier, kirim pesan konfirmasi berisi rincian barang, total bayar ke kurir, estimasi tiba, serta minta balasan tegas "SIAP TERIMA" atau minta DP ongkir untuk order bernilai tinggi.',
        metricTarget: 'Tingkat keberhasilan antar COD (delivery success rate) >= 94%',
        pitfallToAvoid:
          'Langsung mengirim semua order COD berisiko tinggi (alamat tidak lengkap / nomor sulit dihubungi) tanpa verifikasi terlebih dahulu.',
      },
      {
        title: 'Cek Ongkir & Estimasi Tiba Akurat Sebelum Closing',
        action:
          'Selalu cek ongkir berdasarkan kota asal gudang supplier (bukan kota domisili Anda) agar tidak nombok selisih ongkir pada produk dengan bobot aktual lebih berat.',
        metricTarget: 'Selisih ongkir tagihan vs ongkir aktual <= Rp 2.000/order',
        pitfallToAvoid:
          'Menghitung ongkir dari Jakarta padahal supplier mengirim barang dari Surabaya atau Bandung.',
      },
    ],
    checklist: [
      { id: 'p6-c1', label: 'Siapkan template balas cepat WhatsApp untuk Tanya Stok, Invoice, dan Konfirmasi COD' },
      { id: 'p6-c2', label: 'Aktifkan validasi risiko COD & pemeriksaan alamat sebelum menerbitkan PO supplier' },
      { id: 'p6-c3', label: 'Gunakan pengecekan tarif ongkir dari kota gudang supplier' },
    ],
    relatedModule: {
      page: 'payment-validation',
      label: 'Buka 2. Cek Bayar & COD',
    },
  },
  {
    id: 'retensi-crm',
    number: '07',
    title: 'Retensi Pelanggan, Ulasan & Repeat Order',
    shortTitle: 'Retensi & CRM',
    summary:
      'Mendapatkan pembeli baru membutuhkan biaya iklan yang terus naik; mengajak pembeli lama belanja kembali hampir gratis. Bangun aset database pelanggan agar bisnis tidak selamanya bergantung pada iklan.',
    durationHint: 'Mingguan',
    coreObjective: 'Mengubah pembeli pertama menjadi pelanggan berulang dan penghasil ulasan bintang 5.',
    steps: [
      {
        title: 'Follow-Up H+2 / H+3 Setelah Paket Tiba',
        action:
          'Kirim pesan ramah menanyakan kondisi paket yang sudah diterima. Jika puas, ajak memberikan ulasan beserta foto dan berikan kode voucher diskon pembelian berikutnya.',
        metricTarget: 'Minimal 30% pembeli yang di-follow-up memberikan ulasan atau testimoni',
        pitfallToAvoid:
          'Memutus komunikasi setelah resi keluar—ketika ada kendala kecil, pembeli langsung memberi bintang 1 di marketplace.',
      },
      {
        title: 'Segmentasi Pelanggan & Penawaran Produk Komplementer',
        action:
          'Kelompokkan pelanggan (Baru, Repeat, VIP) di modul Data Pelanggan. Kirim penawaran produk pendamping pada H+14 hingga H+21 kepada pembeli yang memiliki riwayat belanja kategori serupa.',
        metricTarget: 'Repeat order rate mencapai >= 15% dari total pesanan bulanan',
        pitfallToAvoid:
          'Melakukan spam broadcast setiap hari ke seluruh kontak yang membuat nomor WhatsApp diblokir atau dilaporkan.',
      },
    ],
    checklist: [
      { id: 'p7-c1', label: 'Follow-up pelanggan yang pesanannya sudah berstatus Selesai minggu ini' },
      { id: 'p7-c2', label: 'Tandai pelanggan bernilai tinggi sebagai VIP dan siapkan penawaran cross-sell' },
    ],
    relatedModule: {
      page: 'customers',
      label: 'Buka Data Pelanggan',
    },
  },
  {
    id: 'evaluasi-scaling',
    number: '08',
    title: 'Audit Mingguan, Pembersihan Produk Rugi & Ekspansi',
    shortTitle: 'Audit & Scale',
    summary:
      'Pemasaran dropship yang berkelanjutan digerakkan oleh angka laba bersih aktual, bukan sekadar ramainya notifikasi order masuk. Lakukan audit rutin setiap minggu.',
    durationHint: 'Evaluasi Mingguan',
    coreObjective: 'Mengalokasikan 80% anggaran ke 20% produk yang menyumbang laba bersih terbesar.',
    steps: [
      {
        title: 'Audit 4 Metrik Kesehatan Pemasaran Mingguan',
        action:
          'Bandingkan: (1) Laba bersih aktual setelah komisi & iklan, (2) ROAS nyata vs Break-Even ROAS, (3) Rasio retur/komplain per SKU, dan (4) Kecepatan proses tiap supplier.',
        metricTarget: 'Net profit margin bisnis terjaga >= 15% setelah seluruh biaya iklan & operasional',
        pitfallToAvoid:
          'Terjebak omzet besar ("ramai tapi tidak ada uangnya") karena biaya iklan dan refund tidak pernah diaudit per SKU.',
      },
      {
        title: 'Ekspansi Multi-Kanal & Pertimbangkan Stok Terbatas (Semi-Stock)',
        action:
          'Jika 1 produk sudah terbukti stabil menjual > 10 unit/hari selama 3 minggu, negosiasikan harga grosir lebih rendah dengan supplier atau pindahkan ke kanal tambahan untuk melipatgandakan omzet.',
        metricTarget: 'Penurunan HPP minimal 5%–10% setelah volume konsisten di atas 150 pcs/bulan',
        pitfallToAvoid:
          'Memperbanyak puluhan produk acak sekaligus sebelum ada 1–2 produk utama yang benar-benar matang.',
      },
    ],
    checklist: [
      { id: 'p8-c1', label: 'Bandingkan laba bersih per produk dan hentikan promosi pada SKU ber-margin negatif' },
      { id: 'p8-c2', label: 'Negosiasi ulang harga beli supplier untuk SKU dengan penjualan tertinggi' },
    ],
    relatedModule: {
      page: 'marketing',
      label: 'Pantau ROI Kampanye',
    },
  },
];

export const CHANNEL_MARKETING_MATRIX: ChannelStrategy[] = [
  {
    id: 'tiktok',
    name: 'TikTok Shop & TikTok Ads',
    trafficType: 'Interruptive / Discovery',
    bestFor: 'Produk demo visual kuat, gadget unik, perlengkapan rumah, fashion & aksesoris.',
    recommendedMinMarginIDR: 40_000,
    initialBudgetHint: 'Rp 100.000 – Rp 250.000 / hari (atau organik 1–2 video/hari)',
    keyMetric: '3s Hook Rate, CTR > 1.5%, CPA vs Max CPA',
    strengths: [
      'Potensi viral organik sangat besar bahkan dengan akun baru tanpa banyak pengikut.',
      'Pembeli langsung checkout di keranjang kuning tanpa pindah aplikasi.',
      'Cocok untuk menguji daya tarik produk dengan cepat lewat variasi video pendek.',
    ],
    risks: [
      'Kreatif video cepat jenuh (creative fatigue tiap 7–14 hari), wajib rutin produksi konten baru.',
      'Komisi platform & program promo cukup tinggi, wajib hitung harga dengan cermat.',
    ],
    executionFlow: 'Upload 5–10 video organik -> Pilih top 2 CTR tertinggi -> Boost/TikTok Ads -> Ajak afiliator.',
  },
  {
    id: 'shopee',
    name: 'Shopee & Shopee Ads',
    trafficType: 'Search / Intent',
    bestFor: 'Produk kebutuhan harian, perlengkapan dapur, perlengkapan kantor, dan barang yang dicari orang.',
    recommendedMinMarginIDR: 25_000,
    initialBudgetHint: 'Rp 50.000 – Rp 150.000 / hari untuk kata kunci spesifik',
    keyMetric: 'CTR Pencarian > 2%, Tingkat Konversi > 3%, ROAS Iklan',
    strengths: [
      'Pembeli datang dengan niat beli tinggi (sudah mengetik nama produk yang dicari).',
      'Sistem resi otomatis dan escrow pembayaran sudah sangat dipercaya pasar Indonesia.',
    ],
    risks: [
      'Persaingan harga ketat; foto utama dan jumlah ulasan awal sangat menentukan klik.',
      'Penalti keterlambatan kirim tinggi bila supplier lambat menginput resi.',
    ],
    executionFlow: 'Optimasi judul SEO + 5 foto -> Kejar 5–10 ulasan awal -> Aktifkan Iklan Kata Kunci Spesifik -> Evaluasi ROAS.',
  },
  {
    id: 'meta-wa',
    name: 'Instagram / Facebook Ads -> WhatsApp & LP',
    trafficType: 'Interruptive / Discovery',
    bestFor: 'Produk problem-solver bernilai Rp 150.000+, segmen usia 25–45 tahun, dan paket bundling.',
    recommendedMinMarginIDR: 60_000,
    initialBudgetHint: 'Rp 150.000 – Rp 300.000 / hari',
    keyMetric: 'Cost per Chat / Lead, Closing Rate CS > 25%, Delivery Success COD > 94%',
    strengths: [
      'Bebas perang harga langsung berdampingan seperti di etalase marketplace.',
      'Margin keuntungan jauh lebih tebal karena tidak terkena potongan komisi marketplace.',
    ],
    risks: [
      'Memerlukan kecepatan admin membalas WhatsApp dan disiplin verifikasi COD agar tidak rugi ongkir retur.',
    ],
    executionFlow: 'Siapkan 3 video iklan + LP/WA -> Jalankan Ads -> Balas chat < 5 menit -> Validasi COD -> Kirim PO supplier.',
  },
  {
    id: 'tokopedia',
    name: 'Tokopedia & TopAds',
    trafficType: 'Search / Intent',
    bestFor: 'Elektronik meja, aksesori gadget, perlengkapan kerja, dan pembeli di kota besar.',
    recommendedMinMarginIDR: 30_000,
    initialBudgetHint: 'Rp 50.000 – Rp 120.000 / hari',
    keyMetric: 'Skor Kualitas Produk, CTR TopAds, Margin Bersih setelah Bebas Ongkir',
    strengths: [
      'Rata-rata nilai keranjang belanja (AOV) cenderung lebih tinggi untuk produk fungsional dan elektronik.',
      'Pembeli sensitif terhadap kejelasan spesifikasi dan kecepatan respons chat.',
    ],
    risks: [
      'Volume pencarian lebih terpusat pada kategori tertentu dibanding Shopee; pastikan riset kata kunci lebih dulu.',
    ],
    executionFlow: 'Lengkapi spesifikasi detail -> Aktifkan Bebas Ongkir & Voucher Toko -> Pasang TopAds kata kunci spesifik.',
  },
  {
    id: 'whatsapp-crm',
    name: 'WhatsApp Organik, Status & Broadcast CRM',
    trafficType: 'Direct / Conversational',
    bestFor: 'Repeat order, produk habis pakai, cross-selling pelanggan lama, dan reseller lokal.',
    recommendedMinMarginIDR: 20_000,
    initialBudgetHint: 'Rp 0 (berbasis database pembeli aktif)',
    keyMetric: 'Reply Rate, Repeat Order Rate, Tingkat Blokir < 1%',
    strengths: [
      'Biaya akuisisi nyaris nol karena menghubungi orang yang sudah pernah percaya membeli.',
      'Membangun hubungan personal yang sulit ditiru kompetitor marketplace.',
    ],
    risks: [
      'Broadcast massal ke nomor yang belum menyimpan kontak Anda berisiko terkena blokir WhatsApp.',
    ],
    executionFlow: 'Simpan kontak pembeli -> Follow up H+3 (ulasan + voucher) -> Update Status WA rutin -> Broadcast tertarget H+21.',
  },
];

export const MARKETING_COPY_TEMPLATES: CopyTemplate[] = [
  {
    id: 'tiktok-hook-pas',
    title: 'Naskah Video Pendek 30 Detik (Formula Hook - Solusi - CTA)',
    channel: 'TikTok Shop / IG Reels / Shopee Video',
    framework: 'PAS (Problem – Agitate – Solution)',
    purpose: 'Menahan penonton di 3 detik pertama dan mendorong klik keranjang atau chat.',
    template: `[00–03s HOOK]
"Masih sering ribet gara-gara masalah di kategori {category}?"

[03–15s DEMO SOLUSI]
"Pakai {productName} aja! Tinggal pakai langsung beres, bahannya kokoh, praktis dipakai tiap hari, dan nggak makan tempat."

[15–23s BUKTI & PENAWARAN]
"Sudah dicek kualitasnya sebelum kirim, ringan banget jadi ongkir tetap hemat. Harganya cuma {sellingPrice}."

[23–30s CTA]
"Klik keranjang sekarang mumpung stok batch hari ini masih lengkap—jangan tunggu kehabisan!"`,
  },
  {
    id: 'marketplace-seo-desc',
    title: 'Template Deskripsi Produk Marketplace Anti-Ragu',
    channel: 'Shopee / Tokopedia',
    framework: 'AIDA Terstruktur + FAQ Singkat',
    purpose: 'Menjawab seluruh keraguan pembeli agar langsung checkout tanpa pindah toko.',
    template: `{productName} — Solusi Praktis untuk Kebutuhan {category} Anda!

KENAPA HARUS PILIH PRODUK INI?
1. Fungsional & Siap Pakai: Dirancang khusus agar aktivitas harian lebih cepat dan rapi.
2. Material Pilihan & Dicek Sebelum Kirim: Kualitas terjaga dari mitra gudang terpercaya.
3. Pengemasan Aman & Hemat Ongkir: Bobot ringkas, siap kirim ke seluruh Indonesia.

DETAIL PENAWARAN:
• Harga Spesial: {sellingPrice}
• Pengiriman: Pesanan terverifikasi sebelum jam 15.00 WIB diproses di hari yang sama.
• Garansi Aman: Wajib sertakan video unboxing tanpa jeda untuk klaim tukar unit baru bila diterima cacat/rusak.

Stok berjalan cepat setiap hari—klik Beli Sekarang sebelum warna/varian favorit habis!`,
  },
  {
    id: 'wa-closing-cod',
    title: 'Skrip Closing Chat & Validasi COD WhatsApp',
    channel: 'WhatsApp / Meta Ads Click-to-WA',
    framework: 'Assumptive Closing + COD Safety Guard',
    purpose: 'Mengonversi calon pembeli menjadi order valid sekaligus menekan risiko retur COD.',
    template: `Halo Kak! Terima kasih sudah menghubungi kami 😊

Untuk {productName} ({category}) hari ini masih ready ya Kak, harga promo {sellingPrice}. Pengiriman langsung diproses dari gudang agar cepat sampai.

Biar langsung kami siapkan paketnya hari ini, boleh dibantu info:
1. Nama Penerima:
2. Alamat Lengkap (sertakan patokan/RT-RW):
3. Nomor WA aktif untuk kurir:
4. Pilih Transfer / QRIS (lebih hemat) atau COD (Bayar di Tempat)?

Catatan: Khusus COD, mohon pastikan ada penerima di alamat & siap dana sejumlah tagihan saat kurir tiba ya Kak 🙏`,
  },
  {
    id: 'wa-repeat-order',
    title: 'Pesan Follow-Up H+3 & Penawaran Repeat Order',
    channel: 'WhatsApp Broadcast / CRM',
    framework: 'Care First -> Incentive Repeat',
    purpose: 'Meminta ulasan positif dan mendorong pembelian kedua tanpa biaya iklan.',
    template: `Halo Kak {customerName}, semoga sehat selalu ya!

Paket {productName} dari kami sudah diterima dengan baik ya Kak? Kalau ada kendala pemakaian kabari kami langsung supaya bisa kami bantu.

Jika Kakak puas dengan produknya, boleh bantu kasih ulasan singkatnya ya Kak—sebagai ucapan terima kasih, Kakak dapat voucher potongan Rp 15.000 untuk order berikutnya di toko kami (khusus minggu ini). Terima kasih banyak Kak! 🙏`,
  },
];

export function calculateMarketingBreakEven(input: BreakEvenInput): BreakEvenResult {
  const sellingPrice = Math.max(0, Number(input.sellingPrice) || 0);
  const supplierCost = Math.max(0, Number(input.supplierCost) || 0);
  const marketplaceFeePercent = Math.max(0, Math.min(50, Number(input.marketplaceFeePercent) || 0));
  const shippingSubsidy = Math.max(0, Number(input.shippingSubsidy) || 0);
  const codReturnRatePercent = Math.max(0, Math.min(40, Number(input.codReturnRatePercent) || 0));
  const targetNetProfitPerUnit = Math.max(0, Number(input.targetNetProfitPerUnit) || 0);

  const marketplaceFeeAmount = Math.round((sellingPrice * marketplaceFeePercent) / 100);
  // Estimated risk buffer from failed COD shipments (approx. round-trip shipping + handling reserve)
  const codRiskBuffer = Math.round((sellingPrice * codReturnRatePercent) / 100);
  const grossMarginBeforeAds =
    sellingPrice - supplierCost - marketplaceFeeAmount - shippingSubsidy - codRiskBuffer;

  const zeroProfitMaxCpa = Math.max(0, grossMarginBeforeAds);
  const maxCpaWithTargetProfit = Math.max(0, grossMarginBeforeAds - targetNetProfitPerUnit);

  const breakEvenRoas =
    zeroProfitMaxCpa > 0 && sellingPrice > 0
      ? Number((sellingPrice / zeroProfitMaxCpa).toFixed(2))
      : 0;

  const recommendedTargetRoas =
    maxCpaWithTargetProfit > 0 && sellingPrice > 0
      ? Number((sellingPrice / maxCpaWithTargetProfit).toFixed(2))
      : breakEvenRoas > 0
        ? Number((breakEvenRoas * 1.35).toFixed(2))
        : 0;

  let isViable = false;
  let viabilityReason = '';

  if (sellingPrice <= 0) {
    viabilityReason = 'Masukkan harga jual lebih besar dari Rp 0 untuk menghitung titik impas.';
  } else if (grossMarginBeforeAds <= 0) {
    viabilityReason =
      'Margin sebelum iklan sudah minus/nol. Naikkan harga jual, cari supplier lebih murah, atau kurangi subsidi ongkir sebelum beriklan.';
  } else if (maxCpaWithTargetProfit < 15_000) {
    viabilityReason =
      'Ruang iklan terlalu sempit (< Rp 15.000/order). Lebih aman jual lewat trafik organik (TikTok/Shopee Video/SEO) atau naikkan harga dengan paket bundling.';
  } else {
    isViable = true;
    viabilityReason = `Layak dipromosikan dengan iklan berbayar. Pertahankan biaya iklan per order di bawah Rp ${maxCpaWithTargetProfit.toLocaleString('id-ID')} atau ROAS minimal ${recommendedTargetRoas.toFixed(2)}x.`;
  }

  return {
    sellingPrice,
    supplierCost,
    marketplaceFeeAmount,
    codRiskBuffer,
    grossMarginBeforeAds,
    zeroProfitMaxCpa,
    maxCpaWithTargetProfit,
    breakEvenRoas,
    recommendedTargetRoas,
    isViable,
    viabilityReason,
  };
}

export function renderMarketingTemplate(
  template: string,
  params: {
    productName: string;
    category: string;
    sellingPriceFormatted: string;
    customerName?: string;
  }
): string {
  return template
    .replaceAll('{productName}', params.productName || 'Produk Pilihan')
    .replaceAll('{category}', params.category || 'Kebutuhan Harian')
    .replaceAll('{sellingPrice}', params.sellingPriceFormatted || 'Rp 149.000')
    .replaceAll('{customerName}', params.customerName || 'Budi');
}

export function calculateChecklistProgress(
  phases: MarketingPhase[],
  completedMap: Record<string, boolean>
): { completedCount: number; totalCount: number; percent: number } {
  const allItems = phases.flatMap((p) => p.checklist);
  const totalCount = allItems.length;
  if (totalCount === 0) {
    return { completedCount: 0, totalCount: 0, percent: 0 };
  }
  const completedCount = allItems.filter((item) => Boolean(completedMap[item.id])).length;
  const percent = Math.round((completedCount / totalCount) * 100);
  return { completedCount, totalCount, percent };
}
