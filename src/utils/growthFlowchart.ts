import {
  Campaign,
  ContentCalendarItem,
  NavPage,
  Product,
  ProductResearchItem,
  Supplier,
  SupplierCandidate,
} from '../types/domain';
import { calculateFirstHandScore, evaluateProductResearchScore } from './productResearch';

export type GrowthFlowPhaseId =
  | 'RISET_PRODUK'
  | 'RISET_SUPPLIER'
  | 'PEMASARAN'
  | 'KONTEN'
  | 'PROMOSI_IKLAN';

export type GrowthFlowBranch =
  | 'research'
  | 'marketing'
  | 'content'
  | 'ads'
  | 'exception';

export type GrowthFlowNodeId =
  | 'rp_radar'
  | 'rp_margin_validasi'
  | 'rp_dropped'
  | 'rs_sourcing'
  | 'rs_verifikasi_sampel'
  | 'rs_rejected'
  | 'pm_katalog_penawaran'
  | 'pm_strategi_kanal'
  | 'kt_skrip_ai'
  | 'kt_publikasi_organik'
  | 'ik_uji_kampanye'
  | 'ik_cutloss_optimasi'
  | 'ik_scaling_traffic';

export interface GrowthFlowPhaseSpec {
  id: GrowthFlowPhaseId;
  title: string;
  subtitle: string;
  colStart: number;
  colSpan: number;
}

export interface GrowthFlowNodeSpec {
  id: GrowthFlowNodeId;
  stepCode: string;
  phase: GrowthFlowPhaseId;
  branch: GrowthFlowBranch;
  col: number;
  row: number;
  shortTitle: string;
  title: string;
  stageRef: string;
  actorRole: string;
  sla: string;
  targetPage: NavPage;
  ctaLabel: string;
  inputTrigger: string;
  gateOutput: string;
  sopSteps: string[];
}

export interface GrowthFlowEdgeSpec {
  from: GrowthFlowNodeId;
  to: GrowthFlowNodeId;
  branch: GrowthFlowBranch;
  label: string;
}

export const GROWTH_FLOW_PHASES: GrowthFlowPhaseSpec[] = [
  {
    id: 'RISET_PRODUK',
    title: 'Fase 1 · Riset Produk',
    subtitle: 'Radar tren, skor demand & uji margin CPA',
    colStart: 0,
    colSpan: 1,
  },
  {
    id: 'RISET_SUPPLIER',
    title: 'Fase 2 · Riset Supplier',
    subtitle: 'Scraping Maps, sentra & audit tangan pertama',
    colStart: 1,
    colSpan: 1,
  },
  {
    id: 'PEMASARAN',
    title: 'Fase 3 · Pemasaran',
    subtitle: 'Katalog aktif, penawaran & target ROAS',
    colStart: 2,
    colSpan: 1,
  },
  {
    id: 'KONTEN',
    title: 'Fase 4 · Konten',
    subtitle: 'Hook 3 detik, skrip AI & jadwal tayang',
    colStart: 3,
    colSpan: 1,
  },
  {
    id: 'PROMOSI_IKLAN',
    title: 'Fase 5 · Promosi & Iklan',
    subtitle: 'Uji ads, cut-loss ROAS & scale ke order WA',
    colStart: 4,
    colSpan: 2,
  },
];

export const GROWTH_FLOW_NODES: GrowthFlowNodeSpec[] = [
  {
    id: 'rp_radar',
    stepCode: '01',
    phase: 'RISET_PRODUK',
    branch: 'research',
    col: 0,
    row: 0,
    shortTitle: 'Radar Tren & Ide Produk',
    title: 'Riset Peluang Pasar & Kumpulkan Kandidat Produk',
    stageRef: 'Riset Produk · Tahap 1/2',
    actorRole: 'Owner / Marketing Specialist',
    sla: '1–2 jam / niche',
    targetPage: 'research',
    ctaLabel: 'Buka Radar Tren & Riset',
    inputTrigger:
      'Kebutuhan ekspansi SKU baru berdasarkan niche pasar, produk problem-solving, atau tren viral TikTok/Shopee.',
    gateOutput:
      'Kandidat produk tercatat di pipeline Riset dengan kisaran harga kompetitor dan estimasi volume bulanan.',
    sopSteps: [
      'Otomatis (Chrome Extension): pasang ekstensi dari folder chrome-extension, browsing Shopee/Tokopedia/TikTok Shop/Lazada/Blibli lalu klik + Dropship OS untuk menarik harga, terjual, varian lengkap, dan nama toko asli ke Inbox Scrape.',
      'Semi-Otomatis / AI: impor file CSV hasil riset atau JSON antrean ekstensi, maupun gunakan AI Radar Tren (Google Search Grounding) untuk menemukan niche yang tidak perang harga ekstrem.',
      'Manual & Catat Celah: bila riset manual di aplikasi luar, input kisaran harga kompetitor dan keluhan ulasan pembeli ke Pipeline Riset Produk (status IDEA) sebelum mencari supplier.',
    ],
  },
  {
    id: 'rp_margin_validasi',
    stepCode: '02',
    phase: 'RISET_PRODUK',
    branch: 'research',
    col: 0,
    row: 1,
    shortTitle: 'Validasi Margin, RTS & CPA',
    title: 'Uji Kelayakan Margin Bersih, Risiko Retur & Break-Even CPA',
    stageRef: 'Riset Produk · Evaluasi',
    actorRole: 'Owner / Finance Officer',
    sla: 'Maks 30 menit',
    targetPage: 'research',
    ctaLabel: 'Hitung Kelayakan Produk',
    inputTrigger:
      'Kandidat produk memiliki harga jual target, estimasi fee marketplace, subsidi ongkir, biaya iklan, dan rasio retur COD.',
    gateOutput:
      'Skor kelayakan produk terhitung jelas beserta batas maksimal biaya iklan per closing (Break-Even CPA).',
    sopSteps: [
      'Masukkan estimasi fee kanal (6–10%), biaya iklan per order, subsidi ongkir, dan cadangan retur COD (RTS).',
      'Pastikan margin bersih minimal >= 15–20% agar bisnis tetap aman saat budget iklan dinaikkan.',
      'Produk yang lolos hitungan awal lanjut ke pencarian supplier tangan pertama untuk mengunci HPP terendah.',
    ],
  },
  {
    id: 'rp_dropped',
    stepCode: '2X',
    phase: 'RISET_PRODUK',
    branch: 'exception',
    col: 0,
    row: 2,
    shortTitle: 'Produk Gugur / Ganti Niche',
    title: 'Hentikan Produk Bermargin Tipis atau Perang Harga',
    stageRef: 'Cabang Saring · Riset Produk',
    actorRole: 'Owner / Marketing',
    sla: 'Segera gugurkan',
    targetPage: 'research',
    ctaLabel: 'Review Produk Gugur',
    inputTrigger:
      'Margin bersih di bawah batas aman (<15%), Break-Even CPA terlalu kecil, atau kompetitor menjual di bawah modal grosir.',
    gateOutput:
      'Produk ditandai DROPPED lebih awal sehingga modal iklan dan waktu produksi konten tidak terbuang.',
    sopSteps: [
      'Jangan memaksakan produk yang hanya menyisakan margin kotor tipis setelah dipotong biaya admin & retur COD.',
      'Jika tetap ingin masuk kategori tersebut, ubah strategi ke paket bundling atau cari varian eksklusif sebelum lanjut.',
    ],
  },
  {
    id: 'rs_sourcing',
    stepCode: '03',
    phase: 'RISET_SUPPLIER',
    branch: 'research',
    col: 1,
    row: 0,
    shortTitle: 'Scraping Maps & Sentra',
    title: 'Pencarian Pabrik, Konveksi & Distributor Tangan Pertama',
    stageRef: 'Riset Supplier · Pencarian',
    actorRole: 'Operations Lead / Sourcing',
    sla: '1–3 hari',
    targetPage: 'research',
    ctaLabel: 'Buka Google Maps Scraper',
    inputTrigger:
      'Produk lolos hitungan awal dan membutuhkan pemasok langsung dari kota sentra produksi (Bandung, Jakarta, Solo, Surabaya, dll.).',
    gateOutput:
      'Daftar kandidat pabrik/grosir beserta nomor WhatsApp valid tersimpan di pipeline Kandidat Supplier.',
    sopSteps: [
      'Otomatis / Docker CLI (Google Maps Scraper): jalankan gosom/google-maps-scraper via Live API Bridge atau jalankan Docker lokal memakai queries.txt lalu unggah output .csv/.json/.jsonl ke modal Maps Scraper.',
      'Otomatis dari Marketplace & Manual: klik + Ref. Toko dari hasil scrape detail produk Chrome Extension, atau cari manual di Google Maps/Sentra Industri lalu masukkan lewat Impor CSV / + Kandidat Supplier.',
      'Prioritaskan supplier dekat kota sentra/tujuan pembeli dan kirim outreach WhatsApp terstruktur untuk menanyakan harga grosir bertingkat serta dukungan dropship white-label.',
    ],
  },
  {
    id: 'rs_verifikasi_sampel',
    stepCode: '04',
    phase: 'RISET_SUPPLIER',
    branch: 'research',
    col: 1,
    row: 1,
    shortTitle: 'Audit Tangan 1 & Sampel',
    title: 'Verifikasi 6 Poin Tangan Pertama, Uji Sampel & SLA Kirim',
    stageRef: 'Riset Supplier · Verifikasi',
    actorRole: 'Operations Lead',
    sla: '2–5 hari sampel',
    targetPage: 'research',
    ctaLabel: 'Audit Kandidat Supplier',
    inputTrigger:
      'Kandidat supplier merespons WA dan memberikan harga grosir serta bersedia mengirim sampel produk.',
    gateOutput:
      'Skor tangan pertama kuat (>=75), sampel lolos uji kualitas, SLA respon <2 jam, dan mendukung resi otomatis + COD.',
    sopSteps: [
      'Isi checklist verifikasi 6 poin: harga bertingkat, lokasi di sentra, foto/video gudang asli, dukung resi otomatis/COD, respon cepat, dan uji sampel.',
      'Pesan 1–2 unit sampel ke alamat pribadi sekaligus dokumentasikan foto/video unboxing untuk bahan konten.',
      'Bandingkan minimal 2–3 penawaran supplier di detail Riset Produk sebelum menentukan pemasok utama.',
    ],
  },
  {
    id: 'rs_rejected',
    stepCode: '4X',
    phase: 'RISET_SUPPLIER',
    branch: 'exception',
    col: 1,
    row: 2,
    shortTitle: 'Reseller / Gagal SLA (Tolak)',
    title: 'Tolak Supplier Reseller Bertingkat atau Kualitas Buruk',
    stageRef: 'Cabang Saring · Supplier',
    actorRole: 'Operations Lead',
    sla: 'Segera eliminasi',
    targetPage: 'suppliers',
    ctaLabel: 'Lihat Daftar Supplier',
    inputTrigger:
      'Supplier terbukti mengambil barang dari pihak lain (markup mahal), lambat membalas >1 hari, atau kualitas sampel mengecewakan.',
    gateOutput:
      'Kandidat ditandai REJECTED dan diganti kandidat cadangan dari hasil scraping Maps agar fulfillment tetap aman.',
    sopSteps: [
      'Catat alasan penolakan (harga tidak kompetitif, stok tidak sinkron, atau cacat QC sampel).',
      'Segera lanjutkan negosiasi ke kandidat urutan berikutnya di hub kota sentra yang sama.',
    ],
  },
  {
    id: 'pm_katalog_penawaran',
    stepCode: '05',
    phase: 'PEMASARAN',
    branch: 'marketing',
    col: 2,
    row: 0,
    shortTitle: 'Aktifkan Katalog & Offer',
    title: 'Promosikan Pemenang ke Katalog Produk, Harga & Penawaran',
    stageRef: 'Pemasaran · Katalog & Offer',
    actorRole: 'Owner / Marketing Specialist',
    sla: 'Maks 2 jam',
    targetPage: 'products',
    ctaLabel: 'Kelola Produk & Harga',
    inputTrigger:
      'Produk WINNING dan supplier VERIFIED_FIRST_HAND siap dijual secara resmi dengan HPP dan stok terkunci.',
    gateOutput:
      'Produk aktif di Katalog Produk & Mitra Supplier dengan struktur harga eceran, bundling, bonus, dan garansi jelas.',
    sopSteps: [
      'Klik Promosikan ke Katalog dari hasil Riset Produk & Supplier agar HPP, SKU, dan relasi supplier otomatis tersimpan.',
      'Rancang struktur penawaran bernilai tambah (paket hemat 2 pcs, bonus pelengkap, atau garansi tukar) agar tidak terjebak perang harga.',
      'Lengkapi foto, deskripsi manfaat, dan berat riil paket agar perhitungan ongkir RajaOngkir akurat.',
    ],
  },
  {
    id: 'pm_strategi_kanal',
    stepCode: '06',
    phase: 'PEMASARAN',
    branch: 'marketing',
    col: 2,
    row: 1,
    shortTitle: 'Peta Kanal & Target ROAS',
    title: 'Tentukan Strategi Kanal Penjualan, Funnel & Break-Even ROAS',
    stageRef: 'Pemasaran · Strategi & Kalkulator',
    actorRole: 'Marketing Specialist',
    sla: 'Maks 1 jam',
    targetPage: 'marketing-guide',
    ctaLabel: 'Buka Panduan Pemasaran',
    inputTrigger:
      'Produk aktif di katalog dan membutuhkan rencana kanal distribusi (Search vs Discovery) serta batas iklan aman.',
    gateOutput:
      'Kanal utama terpilih (Shopee/TikTok/IG/WA) beserta angka Break-Even ROAS dan target CPA bersih per order.',
    sopSteps: [
      'Gunakan Kalkulator Break-Even ROAS & CPA di menu Panduan Pemasaran untuk mengunci batas rugi iklan.',
      'Pisahkan taktik kanal Search/Intent (Shopee, Tokopedia, Google) yang fokus kata kunci dari kanal Discovery (TikTok, IG Reels) yang mengandalkan hook visual.',
      'Siapkan skrip landing/chat WhatsApp dan alur follow-up agar traffic yang masuk langsung terkonversi.',
    ],
  },
  {
    id: 'kt_skrip_ai',
    stepCode: '07',
    phase: 'KONTEN',
    branch: 'content',
    col: 3,
    row: 0,
    shortTitle: 'Hook 3 Detik & Skrip AI',
    title: 'Riset Sudut Konten, Hook Visual 3 Detik & Copywriting AI',
    stageRef: 'Konten · Produksi & Copy',
    actorRole: 'Marketing / Content Creator',
    sla: '1–2 hari / batch',
    targetPage: 'marketing',
    ctaLabel: 'Buat Skrip & Copy AI',
    inputTrigger:
      'Strategi penawaran dan angle pembeli siap diubah menjadi skrip video pendek, caption sosmed, dan deskripsi marketplace.',
    gateOutput:
      'Minimal 3 variasi sudut konten (masalah sehari-hari, demo sebelum-sesudah, testimoni/unboxing) tersimpan sebagai draf.',
    sopSteps: [
      'Gunakan Generator Copy & Skrip AI di menu Promosi & Konten untuk menghasilkan variasi hook, body demo, dan call-to-action.',
      'Siapkan minimal 3 variasi hook berbeda pada 3 detik pertama agar algoritma dan iklan memiliki opsi kreatif untuk diuji.',
      'Masukkan materi ke Kalender Konten dengan status DRAFTED/IDEA beserta tautan aset media produk.',
    ],
  },
  {
    id: 'kt_publikasi_organik',
    stepCode: '08',
    phase: 'KONTEN',
    branch: 'content',
    col: 3,
    row: 1,
    shortTitle: 'Jadwal & Publikasi Konten',
    title: 'Distribusi Konten Organik Multi-Kanal & Shopee/TikTok Video',
    stageRef: 'Konten · Kalender & Publish',
    actorRole: 'Marketing / Content Creator',
    sla: '1–2 konten / hari',
    targetPage: 'marketing',
    ctaLabel: 'Buka Kalender Konten',
    inputTrigger:
      'Skrip dan video/foto produk selesai diedit serta siap dijadwalkan atau diterbitkan via API Sosmed.',
    gateOutput:
      'Konten tayang di TikTok, Instagram Reels, Facebook Page, Shopee Video, atau WA Broadcast untuk validasi minat organik.',
    sopSteps: [
      'Jadwalkan tayang konsisten di Kalender Konten dan publikasikan langsung ke kanal yang terhubung.',
      'Pantau interaksi organik (watch time, simpan, komentar tanya harga/link) untuk memilih pemenang konten yang layak di-iklan-kan.',
      'Konten dengan komentar dan klik tertinggi menjadi materi utama fase Promosi & Iklan.',
    ],
  },
  {
    id: 'ik_uji_kampanye',
    stepCode: '09',
    phase: 'PROMOSI_IKLAN',
    branch: 'ads',
    col: 4,
    row: 1,
    shortTitle: 'Uji Iklan & Promo Voucher',
    title: 'Jalankan Kampanye Iklan Terukur (Meta, TikTok, Shopee, Google)',
    stageRef: 'Promosi & Iklan · Testing',
    actorRole: 'Marketing / Ads Specialist',
    sla: 'Uji 3×24 jam',
    targetPage: 'marketing',
    ctaLabel: 'Kelola Kampanye Iklan',
    inputTrigger:
      'Konten terbaik dan skema promo voucher/bundling siap diuji dengan anggaran awal terukur di kanal iklan pilihan.',
    gateOutput:
      'Data impresi, klik (CTR), biaya per pesan/checkout, dan ROAS kampanye tersinkron ke dashboard.',
    sopSteps: [
      'Jalankan uji anggaran kecil terlebih dahulu pada beberapa variasi kreatif konten yang sudah terbukti menarik perhatian.',
      'Pasang promo pendorong konversi (gratis ongkir bersyarat, diskon bundling, atau bonus terbatas waktu) agar CTR naik.',
      'Sinkronkan metrik iklan secara berkala dan bandingkan ROAS aktual dengan angka Break-Even ROAS produk.',
    ],
  },
  {
    id: 'ik_cutloss_optimasi',
    stepCode: '9X',
    phase: 'PROMOSI_IKLAN',
    branch: 'exception',
    col: 4,
    row: 2,
    shortTitle: 'Cut-Loss ROAS & Revisi Hook',
    title: 'Jeda Iklan Boncos (< Break-Even ROAS) & Putar Ulang Kreatif',
    stageRef: 'Cabang Optimasi · Iklan',
    actorRole: 'Ads Specialist / Content',
    sla: 'Evaluasi harian',
    targetPage: 'marketing',
    ctaLabel: 'Audit & Jeda Iklan',
    inputTrigger:
      'Spend iklan sudah mencapai 1–2× CPA target tanpa closing atau ROAS berada di bawah batas aman.',
    gateOutput:
      'Iklan tidak menguntungkan dijeda (PAUSED) tepat waktu dan feedback hook/penawaran dikembalikan ke tim Konten.',
    sopSteps: [
      'Matikan adset/kampanye yang melewati batas spend harian tanpa hasil agar saldo iklan tidak terkuras.',
      'Diagnosa titik bocornya: CTR rendah berarti Hook 3 detik lemah; CTR tinggi tapi minim closing berarti penawaran/harga/landing bermasalah.',
      'Kembalikan hasil temuan ke tahap Riset Hook & Skrip AI (Node 07) untuk membuat iterasi konten baru.',
    ],
  },
  {
    id: 'ik_scaling_traffic',
    stepCode: '10',
    phase: 'PROMOSI_IKLAN',
    branch: 'ads',
    col: 5,
    row: 1,
    shortTitle: 'Scale Budget & Masuk Order',
    title: 'Scale Up Kampanye Winning & Alirkan Pembeli ke Inbox / Order',
    stageRef: 'Promosi & Iklan · Scaling → Order',
    actorRole: 'Ads Specialist / CS / Agen AI',
    sla: 'Berkelanjutan',
    targetPage: 'inbox',
    ctaLabel: 'Buka Chat WA & Order Masuk',
    inputTrigger:
      'Konten organik viral atau kampanye iklan konsisten mencetak ROAS di atas target bersih.',
    gateOutput:
      'Budget dinaikkan bertahap (20–30%), retargeting aktif, dan traffic pembeli masuk ke Alur Operasional Order (Chat WA → Closing).',
    sopSteps: [
      'Naikkan budget harian kampanye winning secara bertahap (20–30% per siklus) agar algoritma tidak reset.',
      'Jalankan broadcast retargeting WhatsApp dan promo repeat order ke pelanggan yang sudah pernah bertransaksi.',
      'Pantau aliran chat & checkout yang masuk pada Diagram Alir Operasional Order (Chat WA → PO → Closing).',
    ],
  },
];

export const GROWTH_FLOW_EDGES: GrowthFlowEdgeSpec[] = [
  { from: 'rp_radar', to: 'rp_margin_validasi', branch: 'research', label: 'Uji Margin' },
  { from: 'rp_margin_validasi', to: 'rp_dropped', branch: 'exception', label: 'Margin Tipis' },
  { from: 'rp_margin_validasi', to: 'rs_sourcing', branch: 'research', label: 'Layak Jual' },
  { from: 'rs_sourcing', to: 'rs_verifikasi_sampel', branch: 'research', label: 'Cek & Sampel' },
  { from: 'rs_verifikasi_sampel', to: 'rs_rejected', branch: 'exception', label: 'Reseller / Gagal' },
  {
    from: 'rs_verifikasi_sampel',
    to: 'pm_katalog_penawaran',
    branch: 'research',
    label: 'Lolos Tangan 1',
  },
  { from: 'pm_katalog_penawaran', to: 'pm_strategi_kanal', branch: 'marketing', label: 'Susun Strategi' },
  { from: 'pm_strategi_kanal', to: 'kt_skrip_ai', branch: 'content', label: 'Buat Hook' },
  { from: 'kt_skrip_ai', to: 'kt_publikasi_organik', branch: 'content', label: 'Jadwal Tayang' },
  { from: 'kt_publikasi_organik', to: 'ik_uji_kampanye', branch: 'ads', label: 'Pasang Iklan' },
  { from: 'kt_publikasi_organik', to: 'ik_scaling_traffic', branch: 'content', label: 'Traffic Organik' },
  { from: 'ik_uji_kampanye', to: 'ik_cutloss_optimasi', branch: 'exception', label: 'ROAS Rendah' },
  { from: 'ik_uji_kampanye', to: 'ik_scaling_traffic', branch: 'ads', label: 'ROAS Profit' },
  { from: 'ik_cutloss_optimasi', to: 'kt_skrip_ai', branch: 'exception', label: 'Revisi Hook AI' },
];

export type GrowthFlowchartFilterMode =
  | 'ALL'
  | 'RISET'
  | 'PEMASARAN'
  | 'KONTEN'
  | 'IKLAN';

export function isGrowthNodeInFilterMode(
  node: GrowthFlowNodeSpec,
  mode: GrowthFlowchartFilterMode
): boolean {
  if (mode === 'ALL') return true;
  if (mode === 'RISET') {
    return node.phase === 'RISET_PRODUK' || node.phase === 'RISET_SUPPLIER';
  }
  if (mode === 'PEMASARAN') {
    return node.phase === 'PEMASARAN';
  }
  if (mode === 'KONTEN') {
    return node.phase === 'KONTEN' || node.id === 'ik_cutloss_optimasi';
  }
  return node.phase === 'PROMOSI_IKLAN' || node.id === 'kt_publikasi_organik';
}

export type GrowthFlowScenarioKey =
  | 'WINNING_LAUNCH'
  | 'SOURCING_SCRAPE'
  | 'CONTENT_TO_ADS_ITERATION'
  | 'PRODUCT_DROPPED';

export const GROWTH_FLOW_SCENARIOS: Record<
  GrowthFlowScenarioKey,
  { label: string; description: string; path: GrowthFlowNodeId[]; focusNode: GrowthFlowNodeId }
> = {
  WINNING_LAUNCH: {
    label: 'Peluncuran Penuh (Riset → Tangan 1 → Konten → Scale Ads)',
    description:
      'Alur ideal meluncurkan produk baru dari nol: radar tren → validasi margin → cari pabrik via Maps Scraper → sampel lulus → aktifkan katalog & target ROAS → produksi konten → uji & scale iklan hingga masuk order WA.',
    path: [
      'rp_radar',
      'rp_margin_validasi',
      'rs_sourcing',
      'rs_verifikasi_sampel',
      'pm_katalog_penawaran',
      'pm_strategi_kanal',
      'kt_skrip_ai',
      'kt_publikasi_organik',
      'ik_uji_kampanye',
      'ik_scaling_traffic',
    ],
    focusNode: 'ik_scaling_traffic',
  },
  SOURCING_SCRAPE: {
    label: 'Riset Supplier Tangan Pertama (Google Maps Scraper → Katalog)',
    description:
      'Fokus mencari pemasok langsung di kota sentra produksi, melakukan audit 6 poin tangan pertama + uji sampel, lalu mempromosikan ke katalog toko.',
    path: ['rp_margin_validasi', 'rs_sourcing', 'rs_verifikasi_sampel', 'pm_katalog_penawaran'],
    focusNode: 'rs_verifikasi_sampel',
  },
  CONTENT_TO_ADS_ITERATION: {
    label: 'Siklus Konten & Optimasi Iklan (Cut-Loss → Revisi Hook → Scale)',
    description:
      'Saat kampanye iklan memiliki ROAS di bawah break-even, iklan dijeda lalu feedback dikembalikan ke generator skrip AI untuk iterasi hook 3 detik berikutnya.',
    path: ['kt_skrip_ai', 'kt_publikasi_organik', 'ik_uji_kampanye', 'ik_cutloss_optimasi'],
    focusNode: 'ik_cutloss_optimasi',
  },
  PRODUCT_DROPPED: {
    label: 'Penyaringan Dini Produk Bermargin Tipis',
    description:
      'Produk yang terdeteksi memiliki margin <15% atau Break-Even CPA terlalu rendah langsung digugurkan sebelum keluar modal konten maupun iklan.',
    path: ['rp_radar', 'rp_margin_validasi', 'rp_dropped'],
    focusNode: 'rp_dropped',
  },
};

export interface GrowthNodeRecords {
  researches: ProductResearchItem[];
  candidates: SupplierCandidate[];
  products: Product[];
  suppliers: Supplier[];
  contents: ContentCalendarItem[];
  campaigns: Campaign[];
}

export interface GrowthFlowLiveCounts {
  nodeRecordsMap: Record<GrowthFlowNodeId, GrowthNodeRecords>;
  nodeCountMap: Record<GrowthFlowNodeId, number>;
  researchCount: number;
  verifiedFirstHandCount: number;
  activeCatalogCount: number;
  contentPipelineCount: number;
  activeCampaignCount: number;
  blendedRoas: number;
}

function emptyRecords(): GrowthNodeRecords {
  return {
    researches: [],
    candidates: [],
    products: [],
    suppliers: [],
    contents: [],
    campaigns: [],
  };
}

export function classifyProductResearchNode(item: ProductResearchItem): GrowthFlowNodeId {
  if (item.stage === 'DROPPED') return 'rp_dropped';
  if (item.stage === 'WINNING' || item.promotedProductId) return 'pm_katalog_penawaran';
  if (item.stage === 'MARGIN_CHECK' || item.stage === 'SAMPLE_TEST') {
    const score = evaluateProductResearchScore(item);
    if (score.verdict === 'RISIKO_TINGGI' && score.netProfitPerUnit < 0) return 'rp_dropped';
    return 'rp_margin_validasi';
  }
  return 'rp_radar';
}

export function classifySupplierCandidateNode(cand: SupplierCandidate): GrowthFlowNodeId {
  if (cand.stage === 'REJECTED') return 'rs_rejected';
  if (cand.convertedSupplierId) return 'pm_katalog_penawaran';
  if (cand.stage === 'VERIFIED_FIRST_HAND' || cand.stage === 'SAMPLE_ORDERED') {
    return 'rs_verifikasi_sampel';
  }
  const fh = calculateFirstHandScore(cand.checklist);
  if (fh.score >= 75 && cand.stage !== 'LEAD') {
    return 'rs_verifikasi_sampel';
  }
  return 'rs_sourcing';
}

export function classifyContentNode(item: ContentCalendarItem): GrowthFlowNodeId {
  if (item.status === 'IDEA' || item.status === 'DRAFTED') return 'kt_skrip_ai';
  return 'kt_publikasi_organik';
}

export function classifyCampaignNode(cmp: Campaign): GrowthFlowNodeId {
  const roas = cmp.spent > 0 ? cmp.attributedRevenue / cmp.spent : 0;
  if (cmp.status === 'ENDED') return 'ik_cutloss_optimasi';
  if (cmp.status === 'PAUSED' || (cmp.spent > 200_000 && roas < 2)) {
    return 'ik_cutloss_optimasi';
  }
  if (cmp.status === 'ACTIVE' && roas >= 3 && cmp.conversions >= 3) {
    return 'ik_scaling_traffic';
  }
  return 'ik_uji_kampanye';
}

export function computeGrowthFlowLiveCounts(params: {
  productResearches: ProductResearchItem[];
  supplierCandidates: SupplierCandidate[];
  products: Product[];
  suppliers: Supplier[];
  contents: ContentCalendarItem[];
  campaigns: Campaign[];
}): GrowthFlowLiveCounts {
  const {
    productResearches,
    supplierCandidates,
    products,
    suppliers,
    contents,
    campaigns,
  } = params;

  const nodeRecordsMap = Object.fromEntries(
    GROWTH_FLOW_NODES.map((n) => [n.id, emptyRecords()])
  ) as Record<GrowthFlowNodeId, GrowthNodeRecords>;

  for (const r of productResearches) {
    const nodeId = classifyProductResearchNode(r);
    nodeRecordsMap[nodeId].researches.push(r);
  }

  for (const c of supplierCandidates) {
    const nodeId = classifySupplierCandidateNode(c);
    nodeRecordsMap[nodeId].candidates.push(c);
  }

  for (const p of products) {
    nodeRecordsMap.pm_katalog_penawaran.products.push(p);
  }
  for (const s of suppliers) {
    nodeRecordsMap.pm_strategi_kanal.suppliers.push(s);
  }

  for (const ct of contents) {
    const nodeId = classifyContentNode(ct);
    nodeRecordsMap[nodeId].contents.push(ct);
  }

  for (const cmp of campaigns) {
    const nodeId = classifyCampaignNode(cmp);
    nodeRecordsMap[nodeId].campaigns.push(cmp);
  }

  const nodeCountMap = Object.fromEntries(
    GROWTH_FLOW_NODES.map((n) => {
      const rec = nodeRecordsMap[n.id];
      const total =
        rec.researches.length +
        rec.candidates.length +
        rec.products.length +
        rec.suppliers.length +
        rec.contents.length +
        rec.campaigns.length;
      return [n.id, total];
    })
  ) as Record<GrowthFlowNodeId, number>;

  const verifiedFirstHandCount = supplierCandidates.filter(
    (c) =>
      c.stage === 'VERIFIED_FIRST_HAND' ||
      Boolean(c.convertedSupplierId) ||
      calculateFirstHandScore(c.checklist).verdict === 'TANGAN_PERTAMA_KUAT'
  ).length;

  const totalSpent = campaigns.reduce((sum, c) => sum + c.spent, 0);
  const totalRevenue = campaigns.reduce((sum, c) => sum + c.attributedRevenue, 0);

  return {
    nodeRecordsMap,
    nodeCountMap,
    researchCount: productResearches.length,
    verifiedFirstHandCount,
    activeCatalogCount: products.length,
    contentPipelineCount: contents.length,
    activeCampaignCount: campaigns.filter((c) => c.status === 'ACTIVE').length,
    blendedRoas: totalSpent > 0 ? totalRevenue / totalSpent : 0,
  };
}
