import {
  Achievement,
  Business,
  Campaign,
  ChannelType,
  CommunicationDispatchLog,
  ContentCalendarItem,
  Conversation,
  Customer,
  DomainEvent,
  DropshipStateData,
  FinanceTransaction,
  Order,
  OrderStatus,
  OrderVerificationEvidence,
  Product,
  ProductResearchItem,
  PurchaseOrder,
  QuestItem,
  SalesChannel,
  Shipment,
  Supplier,
  SupplierCandidate,
  SupplierPriceHistory,
  TeamMember,
  TeamTask,
  XpTransaction,
} from '../types/domain';
import { calculateLevelFromXp } from '../utils/businessLogic';
import { DEFAULT_COMMUNICATION_CONFIG } from '../utils/communicationTemplates';

function daysAgoIso(daysAgo: number, hour = 10): string {
  const base = new Date('2026-12-12T09:00:00+07:00');
  base.setDate(base.getDate() - daysAgo);
  base.setHours(hour, (daysAgo * 17) % 59, 0, 0);
  return base.toISOString();
}

export function createSeedData(): DropshipStateData {
  const businesses: Business[] = [
    {
      id: 'biz-nusantara',
      name: 'Nusantara Living Co.',
      legalName: 'PT Nusantara Niaga Digital',
      city: 'Jakarta Selatan',
      currency: 'IDR',
      timezone: 'Asia/Jakarta',
      locale: 'id-ID',
      taxRatePercent: 0.5,
      defaultAdAllocationPercent: 8,
      createdAt: daysAgoIso(180),
    },
    {
      id: 'biz-kriya',
      name: 'Kriya Gaya Studio',
      legalName: 'CV Kriya Gaya Mandiri',
      city: 'Bandung',
      currency: 'IDR',
      timezone: 'Asia/Jakarta',
      locale: 'id-ID',
      taxRatePercent: 0.5,
      defaultAdAllocationPercent: 10,
      createdAt: daysAgoIso(90),
    },
  ];

  const suppliers: Supplier[] = [
    {
      id: 'sup-1',
      businessId: 'biz-nusantara',
      code: 'SUP-BDG-01',
      name: 'Sentra Home Bandung',
      businessName: 'PT Sinar Rumah Bandung',
      contactPerson: 'Hendra Wijaya',
      phone: '022-7318490',
      whatsapp: '6281221004501',
      email: 'order@sentrahome.id',
      address: 'Jl. Soekarno Hatta No. 412, Buahbatu',
      city: 'Bandung',
      categories: ['Perlengkapan Rumah', 'Dapur & Makan'],
      notes: 'Packing bubble wrap standar tebal, cut-off resi jam 15.00 WIB.',
      status: 'ACTIVE',
      rating: 4.8,
      paymentTerms: 'Tempo 7 Hari (COD Gudang / Transfer BCA)',
      shippingTerms: 'FOB Bandung · JNE / SiCepat / J&T',
      avgProcessingHours: 14,
      lateShipmentsCount: 1,
      complaintsCount: 0,
      createdAt: daysAgoIso(150),
    },
    {
      id: 'sup-2',
      businessId: 'biz-nusantara',
      code: 'SUP-JKT-02',
      name: 'Gudang Tech Glodok',
      businessName: 'CV Cahaya Elektronik Nusantara',
      contactPerson: 'Kevin Pratama',
      phone: '021-6290112',
      whatsapp: '6281188223344',
      email: 'b2b@gudangtech.co.id',
      address: 'Kompleks Ruko Mangga Dua Blok C2 No. 18',
      city: 'Jakarta Utara',
      categories: ['Elektronik Meja', 'Aksesori Gadget'],
      notes: 'Garansi tukar unit baru 14 hari bila cacat pabrik.',
      status: 'ACTIVE',
      rating: 4.6,
      paymentTerms: 'Transfer Sebelum Kirim (Prepaid)',
      shippingTerms: 'Same Day / Instant Jabodetabek & Reguler',
      avgProcessingHours: 10,
      lateShipmentsCount: 2,
      complaintsCount: 1,
      createdAt: daysAgoIso(135),
    },
    {
      id: 'sup-3',
      businessId: 'biz-nusantara',
      code: 'SUP-SBY-03',
      name: 'Grosir Kebugaran Jatim',
      businessName: 'UD Prima Sehat Abadi',
      contactPerson: 'Ratna Sari',
      phone: '031-8432910',
      whatsapp: '6281330558899',
      email: 'sales@primasehat.id',
      address: 'Jl. Rungkut Industri III No. 27',
      city: 'Surabaya',
      categories: ['Olahraga & Outdoor', 'Kesehatan'],
      notes: 'Sangat cepat untuk pengiriman Indonesia Timur & Jawa Timur.',
      status: 'ACTIVE',
      rating: 4.9,
      paymentTerms: 'Tempo 14 Hari',
      shippingTerms: 'J&T Cargo & Anteraja',
      avgProcessingHours: 12,
      lateShipmentsCount: 0,
      complaintsCount: 0,
      createdAt: daysAgoIso(120),
    },
    {
      id: 'sup-4',
      businessId: 'biz-nusantara',
      code: 'SUP-SOL-04',
      name: 'Konveksi Sandang Solo',
      businessName: 'CV Sandang Mulia Sejahtera',
      contactPerson: 'Bagus Santoso',
      phone: '0271-642188',
      whatsapp: '6281567891122',
      email: 'cs@sandangmulia.com',
      address: 'Jl. Slamet Riyadi No. 289, Laweyan',
      city: 'Solo',
      categories: ['Fashion Harian', 'Tas & Travel'],
      notes: 'Perlu konfirmasi stok warna sebelum jam 13.00 WIB saat flash sale.',
      status: 'ACTIVE',
      rating: 4.3,
      paymentTerms: 'Prepaid / Escrow',
      shippingTerms: 'JNE Reguler & SPX',
      avgProcessingHours: 28,
      lateShipmentsCount: 4,
      complaintsCount: 2,
      createdAt: daysAgoIso(110),
    },
    {
      id: 'sup-5',
      businessId: 'biz-nusantara',
      code: 'SUP-TNG-05',
      name: 'Distributor Aromaterapi Indo',
      businessName: 'PT Harmoni Atsiri Indonesia',
      contactPerson: 'Nadia Kusuma',
      phone: '021-5578902',
      whatsapp: '6281799004422',
      email: 'mitra@harmoniatsiri.id',
      address: 'Kawasan Pergudangan Taman Tekno Blok G4, BSD',
      city: 'Tangerang Selatan',
      categories: ['Kecantikan & Perawatan', 'Perlengkapan Rumah'],
      notes: 'Botol kaca wajib tambah kardus pengaman.',
      status: 'ACTIVE',
      rating: 4.7,
      paymentTerms: 'Tempo 7 Hari',
      shippingTerms: 'SiCepat & Paxel',
      avgProcessingHours: 16,
      lateShipmentsCount: 1,
      complaintsCount: 1,
      createdAt: daysAgoIso(95),
    },
    {
      id: 'sup-6',
      businessId: 'biz-nusantara',
      code: 'SUP-YOG-06',
      name: 'Kriya Kayu Jogja',
      businessName: 'Koperasi Pengrajin Kayu Jati',
      contactPerson: 'Slamet Riyadi',
      phone: '0274-512390',
      whatsapp: '6281827364550',
      email: 'order@kriyakayujogja.id',
      address: 'Jl. Parangtritis KM 7, Sewon, Bantul',
      city: 'Yogyakarta',
      categories: ['Dekorasi Meja', 'Dapur & Makan'],
      notes: 'Finishing food grade, kadang butuh waktu ekstra 1 hari saat musim hujan.',
      status: 'PAUSED',
      rating: 4.1,
      paymentTerms: 'DP 50% / Lunas Sebelum Kirim',
      shippingTerms: 'JNE Trucking / Wahana',
      avgProcessingHours: 36,
      lateShipmentsCount: 5,
      complaintsCount: 2,
      createdAt: daysAgoIso(80),
    },
  ];

  const productBlueprints: Array<{
    id: string;
    sku: string;
    name: string;
    category: string;
    desc: string;
    sell: number;
    cost: number;
    sup1: string;
    sup2?: string;
    cost2?: number;
    stock1: number;
    stock2?: number;
    weight: number;
    dim: string;
    variants: Array<{ label: string; attr: string; deltaSell?: number; stock?: number }>;
  }> = [
    {
      id: 'prod-1',
      sku: 'NL-LMP-01',
      name: 'Lampu Meja Minimalis Rechargeable',
      category: 'Elektronik Meja',
      desc: 'Lampu belajar & kerja dengan 3 tingkat kecerahan sentuh, baterai 2400mAh USB-C.',
      sell: 189_000,
      cost: 102_000,
      sup1: 'sup-2',
      sup2: 'sup-1',
      cost2: 108_000,
      stock1: 84,
      stock2: 32,
      weight: 420,
      dim: '14x14x32',
      variants: [
        { label: 'Putih Matte', attr: 'Warna: Putih' },
        { label: 'Hitam Grafit', attr: 'Warna: Hitam' },
        { label: 'Krem Hangat', attr: 'Warna: Krem', deltaSell: 10_000 },
      ],
    },
    {
      id: 'prod-2',
      sku: 'NL-TMB-02',
      name: 'Tumbler Vakum Stainless 750ml',
      category: 'Dapur & Makan',
      desc: 'Botol minum insulasi ganda tahan dingin 24 jam dan panas 12 jam, lapisan powder coat.',
      sell: 135_000,
      cost: 68_000,
      sup1: 'sup-1',
      sup2: 'sup-3',
      cost2: 72_000,
      stock1: 140,
      stock2: 65,
      weight: 380,
      dim: '8x8x26',
      variants: [
        { label: 'Navy Slate', attr: 'Warna: Navy' },
        { label: 'Sage Green', attr: 'Warna: Hijau Sage' },
        { label: 'Hitam Doff', attr: 'Warna: Hitam' },
      ],
    },
    {
      id: 'prod-3',
      sku: 'NL-DIF-03',
      name: 'Diffuser Aromaterapi Ultrasonik 300ml',
      category: 'Perlengkapan Rumah',
      desc: 'Humidifier + diffuser kayu minimalis dengan timer otomatis dan lampu hangat.',
      sell: 215_000,
      cost: 118_000,
      sup1: 'sup-5',
      sup2: 'sup-1',
      cost2: 124_000,
      stock1: 52,
      stock2: 18,
      weight: 490,
      dim: '16x16x15',
      variants: [
        { label: 'Kayu Muda', attr: 'Motif: Oak' },
        { label: 'Walnut Gelap', attr: 'Motif: Walnut' },
      ],
    },
    {
      id: 'prod-4',
      sku: 'NL-STD-04',
      name: 'Stand Laptop Aluminium Lipat Ergonomis',
      category: 'Elektronik Meja',
      desc: 'Penyangga laptop 6 sudut kemiringan bahan aluminium alloy dengan bantalan silikon.',
      sell: 149_000,
      cost: 74_000,
      sup1: 'sup-2',
      stock1: 110,
      weight: 310,
      dim: '26x6x3',
      variants: [
        { label: 'Silver Anodized', attr: 'Warna: Silver' },
        { label: 'Space Gray', attr: 'Warna: Abu Gelap' },
      ],
    },
    {
      id: 'prod-5',
      sku: 'NL-ORG-05',
      name: 'Rak Organizer Dapur 2 Tingkat Sliding',
      category: 'Dapur & Makan',
      desc: 'Rak kolong wastafel atau meja dapur dengan laci tarik baja karbon anti karat.',
      sell: 175_000,
      cost: 95_000,
      sup1: 'sup-1',
      stock1: 45,
      weight: 1450,
      dim: '39x22x34',
      variants: [
        { label: 'Hitam Standar', attr: 'Warna: Hitam' },
        { label: 'Putih Bersih', attr: 'Warna: Putih' },
      ],
    },
    {
      id: 'prod-6',
      sku: 'NL-YGA-06',
      name: 'Matras Yoga TPE Anti Slip 8mm + Tas',
      category: 'Olahraga & Outdoor',
      desc: 'Matras olahraga dua warna ramah lingkungan dengan garis kesejajaran tubuh.',
      sell: 199_000,
      cost: 109_000,
      sup1: 'sup-3',
      stock1: 60,
      weight: 950,
      dim: '62x15x15',
      variants: [
        { label: 'Biru Navy / Abu', attr: 'Warna: Navy-Abu' },
        { label: 'Hijau Zaitun', attr: 'Warna: Zaitun' },
      ],
    },
    {
      id: 'prod-7',
      sku: 'NL-TAS-07',
      name: 'Tas Ransel Kerja Anti Air 15.6 Inch',
      category: 'Tas & Travel',
      desc: 'Tas laptop bahan nilon balistik tahan percikan air dengan port USB eksternal.',
      sell: 249_000,
      cost: 132_000,
      sup1: 'sup-4',
      stock1: 38,
      weight: 780,
      dim: '44x30x14',
      variants: [
        { label: 'Charcoal Black', attr: 'Warna: Hitam' },
        { label: 'Slate Blue', attr: 'Warna: Biru Tua' },
      ],
    },
    {
      id: 'prod-8',
      sku: 'NL-HUB-08',
      name: 'USB-C Hub 7-in-1 HDMI 4K & PD 100W',
      category: 'Aksesori Gadget',
      desc: 'Adaptor multifungsi dengan HDMI 4K, 3x USB 3.0, SD/TF Card, dan Power Delivery.',
      sell: 229_000,
      cost: 121_000,
      sup1: 'sup-2',
      stock1: 74,
      weight: 120,
      dim: '13x4x2',
      variants: [
        { label: 'Space Gray', attr: 'Warna: Abu Metalik' },
        { label: 'Silver', attr: 'Warna: Silver' },
      ],
    },
    {
      id: 'prod-9',
      sku: 'NL-KOP-09',
      name: 'Ketel Leher Angsa Termometer 600ml',
      category: 'Dapur & Makan',
      desc: 'Ketel pour-over kopi stainless 304 dengan termometer analog presisi di tutup.',
      sell: 235_000,
      cost: 128_000,
      sup1: 'sup-1',
      sup2: 'sup-6',
      cost2: 135_000,
      stock1: 28,
      stock2: 10,
      weight: 560,
      dim: '24x12x16',
      variants: [
        { label: 'Hitam Matte', attr: 'Warna: Hitam' },
        { label: 'Stainless Polish', attr: 'Warna: Perak' },
      ],
    },
    {
      id: 'prod-10',
      sku: 'NL-SKN-10',
      name: 'Set Essential Oil Lavender & Eucalyptus',
      category: 'Kecantikan & Perawatan',
      desc: 'Paket 3 botol minyak esensial murni 10ml untuk diffuser dan relaksasi.',
      sell: 119_000,
      cost: 54_000,
      sup1: 'sup-5',
      stock1: 95,
      weight: 210,
      dim: '12x9x4',
      variants: [
        { label: 'Sleep & Calm', attr: 'Aroma: Lavender' },
        { label: 'Fresh Breathe', attr: 'Aroma: Eucalyptus' },
      ],
    },
    {
      id: 'prod-11',
      sku: 'NL-DMB-11',
      name: 'Resistance Band Fabric Set 3 Level',
      category: 'Olahraga & Outdoor',
      desc: 'Pita latihan kaki berbahan kain rajut elastis anti gulung dengan tas jaring.',
      sell: 129_000,
      cost: 59_000,
      sup1: 'sup-3',
      stock1: 120,
      weight: 410,
      dim: '20x12x6',
      variants: [
        { label: 'Netral Earth', attr: 'Warna: Earth Tone' },
        { label: 'Monokrom', attr: 'Warna: Hitam-Abu' },
      ],
    },
    {
      id: 'prod-12',
      sku: 'NL-KYU-12',
      name: 'Nampan Saji Kayu Jati Solid Oval',
      category: 'Dekorasi Meja',
      desc: 'Nampan penyajian dan dekorasi meja kerja dari kayu jati perhutani.',
      sell: 145_000,
      cost: 76_000,
      sup1: 'sup-6',
      sup2: 'sup-1',
      cost2: 81_000,
      stock1: 14,
      stock2: 22,
      weight: 640,
      dim: '32x18x3',
      variants: [
        { label: 'Natural Jati', attr: 'Ukuran: 32cm' },
        { label: 'Jati Besar', attr: 'Ukuran: 40cm', deltaSell: 30_000 },
      ],
    },
    {
      id: 'prod-13',
      sku: 'NL-KMS-13',
      name: 'Kemeja Linen Lengan Pendek Santai',
      category: 'Fashion Harian',
      desc: 'Kemeja katun linen adem untuk iklim tropis, jahitan rapi kualitas butik.',
      sell: 169_000,
      cost: 88_000,
      sup1: 'sup-4',
      stock1: 42,
      weight: 260,
      dim: '30x24x3',
      variants: [
        { label: 'Putih Tulang (L)', attr: 'Ukuran: L · Putih' },
        { label: 'Navy (M)', attr: 'Ukuran: M · Navy' },
        { label: 'Olive (XL)', attr: 'Ukuran: XL · Olive' },
      ],
    },
    {
      id: 'prod-14',
      sku: 'NL-CHR-14',
      name: 'Charger GaN 65W 3-Port Fast Charging',
      category: 'Aksesori Gadget',
      desc: 'Kepala charger ringkas teknologi GaN untuk laptop, tablet, dan smartphone.',
      sell: 289_000,
      cost: 162_000,
      sup1: 'sup-2',
      stock1: 7,
      weight: 165,
      dim: '9x6x4',
      variants: [
        { label: 'Hitam EU Plug', attr: 'Warna: Hitam' },
        { label: 'Putih EU Plug', attr: 'Warna: Putih' },
      ],
    },
    {
      id: 'prod-15',
      sku: 'NL-MGT-15',
      name: 'Timbangan Kopi Digital Timer Presisi',
      category: 'Dapur & Makan',
      desc: 'Timbangan dapur digital akurasi 0.1g dengan timer seduh otomatis & pad silikon.',
      sell: 159_000,
      cost: 82_000,
      sup1: 'sup-1',
      sup2: 'sup-2',
      cost2: 85_000,
      stock1: 54,
      stock2: 30,
      weight: 340,
      dim: '15x13x3',
      variants: [
        { label: 'Hitam LED', attr: 'Warna: Hitam' },
      ],
    },
    {
      id: 'prod-16',
      sku: 'NL-TRV-16',
      name: 'Pouch Travel Organizer Kabel & Paspor',
      category: 'Tas & Travel',
      desc: 'Tas penyimpanan kabel charger, powerbank, dan dokumen perjalanan multi kompartemen.',
      sell: 115_000,
      cost: 52_000,
      sup1: 'sup-4',
      stock1: 9,
      weight: 220,
      dim: '24x17x6',
      variants: [
        { label: 'Abu Slate', attr: 'Warna: Abu' },
        { label: 'Hitam', attr: 'Warna: Hitam' },
      ],
    },
  ];

  const products: Product[] = productBlueprints.map((bp, idx) => {
    const links = [
      {
        supplierId: bp.sup1,
        supplierSku: `${bp.sku}-S1`,
        purchasePrice: bp.cost,
        stockAvailable: bp.stock1,
        leadTimeHours: 14,
        isPrimary: true,
        lastUpdated: daysAgoIso(2),
      },
    ];
    if (bp.sup2 && bp.cost2) {
      links.push({
        supplierId: bp.sup2,
        supplierSku: `${bp.sku}-S2`,
        purchasePrice: bp.cost2,
        stockAvailable: bp.stock2 ?? 20,
        leadTimeHours: 20,
        isPrimary: false,
        lastUpdated: daysAgoIso(5),
      });
    }

    return {
      id: bp.id,
      businessId: idx === 15 ? 'biz-kriya' : 'biz-nusantara',
      sku: bp.sku,
      name: bp.name,
      description: bp.desc,
      category: bp.category,
      imageCode: bp.sku,
      variants: bp.variants.map((v, vIdx) => ({
        id: `${bp.id}-v${vIdx + 1}`,
        sku: `${bp.sku}-V${vIdx + 1}`,
        name: v.label,
        attributes: v.attr,
        sellingPrice: bp.sell + (v.deltaSell ?? 0),
        supplierCost: bp.cost,
        supplierStock: v.stock ?? Math.max(4, Math.floor(bp.stock1 / bp.variants.length)),
        minStockAlert: 10,
      })),
      supplierLinks: links,
      sellingPrice: bp.sell,
      weightGrams: bp.weight,
      dimensionsCm: bp.dim,
      estimatedMarketplaceFeePercent: 6.5,
      estimatedShippingSubsidy: 5_000,
      estimatedAdCostPerUnit: 12_000,
      status: 'ACTIVE',
      createdAt: daysAgoIso(90 - idx * 3),
      updatedAt: daysAgoIso(1),
    };
  });

  // Ensure all 16 products belong to biz-nusantara for rich primary experience, plus add 2 products to biz-kriya
  products[15].businessId = 'biz-nusantara';
  products.push(
    {
      ...products[11],
      id: 'prod-kriya-1',
      businessId: 'biz-kriya',
      sku: 'KG-JTI-01',
      name: 'Set Cangkir & Tatak Kayu Jati',
    },
    {
      ...products[12],
      id: 'prod-kriya-2',
      businessId: 'biz-kriya',
      sku: 'KG-BTK-02',
      name: 'Outer Linen Motif Tenun Modern',
    }
  );

  const priceHistory: SupplierPriceHistory[] = [
    {
      id: 'ph-1',
      productId: 'prod-1',
      price: 106_000,
      recordedAt: daysAgoIso(45),
      note: 'Harga awal batch Q3',
    },
    {
      id: 'ph-2',
      productId: 'prod-1',
      price: 102_000,
      recordedAt: daysAgoIso(15),
      note: 'Diskon kontrak volume > 50 unit/bulan',
    },
    {
      id: 'ph-3',
      productId: 'prod-2',
      price: 70_000,
      recordedAt: daysAgoIso(30),
      note: 'Penyesuaian harga bahan baku',
    },
    {
      id: 'ph-4',
      productId: 'prod-2',
      price: 68_000,
      recordedAt: daysAgoIso(7),
      note: 'Promo akhir tahun supplier',
    },
  ];

  const channels: SalesChannel[] = [
    {
      id: 'ch-shopee',
      businessId: 'biz-nusantara',
      type: 'Shopee',
      channelName: 'Shopee Star+',
      storeName: 'Nusantara Living Official',
      connectionStatus: 'DEMO_CONNECTED',
      commissionPercent: 6.5,
      adminFeeFlat: 1250,
      lastSyncAt: daysAgoIso(0, 8),
      storeUrl: 'https://shopee.co.id/nusantaraliving.demo',
      notes: 'Adapter sinkronisasi demo aktif. API resmi Shopee Partner belum ditautkan.',
    },
    {
      id: 'ch-tokopedia',
      businessId: 'biz-nusantara',
      type: 'Tokopedia',
      channelName: 'Tokopedia Power Merchant',
      storeName: 'Nusantara Living Store',
      connectionStatus: 'DEMO_CONNECTED',
      commissionPercent: 5.5,
      adminFeeFlat: 1000,
      lastSyncAt: daysAgoIso(0, 7),
      storeUrl: 'https://tokopedia.com/nusantaraliving-demo',
      notes: 'Mode demo lokal. Memerlukan OAuth Tokopedia Seller API untuk sinkronisasi langsung.',
    },
    {
      id: 'ch-tiktok',
      businessId: 'biz-nusantara',
      type: 'TikTok Shop',
      channelName: 'TikTok Shop ID',
      storeName: '@nusantaraliving.id',
      connectionStatus: 'DEMO_CONNECTED',
      commissionPercent: 7.0,
      adminFeeFlat: 1500,
      lastSyncAt: daysAgoIso(1, 18),
      storeUrl: 'https://shop.tiktok.com/demo',
      notes: 'Data pesanan demo. Konfigurasi Partner Key TikTok Shop diperlukan untuk live sync.',
    },
    {
      id: 'ch-lazada',
      businessId: 'biz-nusantara',
      type: 'Lazada',
      channelName: 'Lazada Mall',
      storeName: 'Nusantara Living ID',
      connectionStatus: 'NEEDS_CREDENTIALS',
      commissionPercent: 6.0,
      adminFeeFlat: 1000,
      lastSyncAt: null,
      storeUrl: 'https://lazada.co.id/shop/demo',
      notes: 'Belum terhubung. Masukkan App Key Lazada Open Platform untuk mengaktifkan.',
    },
    {
      id: 'ch-web',
      businessId: 'biz-nusantara',
      type: 'Website',
      channelName: 'Webstore Langsung',
      storeName: 'nusantaraliving.id',
      connectionStatus: 'DEMO_CONNECTED',
      commissionPercent: 1.5,
      adminFeeFlat: 2500,
      lastSyncAt: daysAgoIso(0, 6),
      storeUrl: 'https://nusantaraliving.id',
      notes: 'Biaya payment gateway Midtrans/Xendit 1.5% + flat Rp 2.500.',
    },
    {
      id: 'ch-wa',
      businessId: 'biz-nusantara',
      type: 'WhatsApp',
      channelName: 'WhatsApp Business',
      storeName: 'CS Nusantara (+62 812-9900-1122)',
      connectionStatus: 'NEEDS_CREDENTIALS',
      commissionPercent: 0,
      adminFeeFlat: 0,
      lastSyncAt: null,
      storeUrl: 'https://wa.me/6281299001122',
      notes: 'Provider-ready: hubungkan WhatsApp Cloud API atau Wablas untuk kirim otomatis.',
    },
    {
      id: 'ch-manual',
      businessId: 'biz-nusantara',
      type: 'Manual Sales',
      channelName: 'Penjualan Manual / B2B',
      storeName: 'Invoice Direct',
      connectionStatus: 'DEMO_CONNECTED',
      commissionPercent: 0,
      adminFeeFlat: 0,
      lastSyncAt: daysAgoIso(0, 9),
      storeUrl: '',
      notes: 'Untuk pesanan korporat, souvenir kantor, dan reseller langsung.',
    },
  ];

  const indonesianCustomers: Array<{ name: string; city: string; prov: string; street: string }> = [
    { name: 'Rizky Ramadhan', city: 'Jakarta Selatan', prov: 'DKI Jakarta', street: 'Jl. Kemang Raya No. 45' },
    { name: 'Putri Ayu Lestari', city: 'Bandung', prov: 'Jawa Barat', street: 'Jl. Dago Pakar Barat No. 12' },
    { name: 'Dimas Prasetyo', city: 'Surabaya', prov: 'Jawa Timur', street: 'Jl. Dharmahusada Indah Timur No. 88' },
    { name: 'Siti Nurhaliza', city: 'Tangerang Selatan', prov: 'Banten', street: 'Cluster Alam Sutera Blok B7 No. 9' },
    { name: 'Fajar Nugroho', city: 'Yogyakarta', prov: 'DI Yogyakarta', street: 'Jl. Kaliurang KM 6 No. 21' },
    { name: 'Dewi Anggraini', city: 'Semarang', prov: 'Jawa Tengah', street: 'Jl. Pandanaran No. 114' },
    { name: 'Bagus Permana', city: 'Denpasar', prov: 'Bali', street: 'Jl. Teuku Umar Barat No. 52' },
    { name: 'Maya Kartika', city: 'Medan', prov: 'Sumatera Utara', street: 'Jl. Setia Budi No. 73' },
    { name: 'Arif Hidayat', city: 'Bekasi', prov: 'Jawa Barat', street: 'Perum Harapan Indah Blok M3 No. 14' },
    { name: 'Novi Wulandari', city: 'Depok', prov: 'Jawa Barat', street: 'Jl. Margonda Raya No. 201' },
    { name: 'Yoga Pratama', city: 'Malang', prov: 'Jawa Timur', street: 'Jl. Ijen Nirwana Blok D No. 5' },
    { name: 'Rina Marlina', city: 'Makassar', prov: 'Sulawesi Selatan', street: 'Jl. Pengayoman No. 31' },
    { name: 'Taufik Rahman', city: 'Bogor', prov: 'Jawa Barat', street: 'Jl. Pajajaran Indah V No. 19' },
    { name: 'Anisa Fitriani', city: 'Jakarta Barat', prov: 'DKI Jakarta', street: 'Jl. Tanjung Duren Utara No. 66' },
    { name: 'Eko Susanto', city: 'Solo', prov: 'Jawa Tengah', street: 'Jl. Adi Sucipto No. 82' },
    { name: 'Larasati Dewi', city: 'Jakarta Pusat', prov: 'DKI Jakarta', street: 'Jl. Sabang No. 27' },
    { name: 'Ilham Maulana', city: 'Palembang', prov: 'Sumatera Selatan', street: 'Jl. Demang Lebar Daun No. 90' },
    { name: 'Wulan Sari', city: 'Balikpapan', prov: 'Kalimantan Timur', street: 'Jl. Jenderal Sudirman No. 118' },
    { name: 'Bayu Segara', city: 'Batam', prov: 'Kepulauan Riau', street: 'Komplek Nagoya Hill Blok R No. 4' },
    { name: 'Citra Kirana', city: 'Cimahi', prov: 'Jawa Barat', street: 'Jl. Amir Machmud No. 310' },
    { name: 'Galih Saputra', city: 'Sidoarjo', prov: 'Jawa Timur', street: 'Perum Pondok Jati Blok AA No. 11' },
    { name: 'Indah Permata', city: 'Padang', prov: 'Sumatera Barat', street: 'Jl. Khatib Sulaiman No. 55' },
    { name: 'Hafiz Alamsyah', city: 'Pekanbaru', prov: 'Riau', street: 'Jl. HR Soebrantas No. 142' },
    { name: 'Tari Oktaviani', city: 'Lampung', prov: 'Lampung', street: 'Jl. ZA Pagar Alam No. 78' },
    { name: 'Reza Pahlevi', city: 'Jakarta Timur', prov: 'DKI Jakarta', street: 'Jl. Rawamangun Muka No. 16' },
    { name: 'Melati Kusuma', city: 'Cirebon', prov: 'Jawa Barat', street: 'Jl. Cipto Mangunkusumo No. 44' },
    { name: 'Aditya Mahendra', city: 'Pontianak', prov: 'Kalimantan Barat', street: 'Jl. Ahmad Yani II No. 29' },
    { name: 'Kartika Sari', city: 'Manado', prov: 'Sulawesi Utara', street: 'Jl. Pierre Tendean Boulevard No. 10' },
    { name: 'Nanda Putra', city: 'Banjarmasin', prov: 'Kalimantan Selatan', street: 'Jl. Lambung Mangkurat No. 63' },
    { name: 'Siska Amelia', city: 'Tasikmalaya', prov: 'Jawa Barat', street: 'Jl. HZ Mustofa No. 108' },
    { name: 'Andra Wijaya', city: 'Purwokerto', prov: 'Jawa Tengah', street: 'Jl. Jend. Soedirman No. 215' },
    { name: 'Bella Safira', city: 'Mataram', prov: 'Nusa Tenggara Barat', street: 'Jl. Pejanggik No. 40' },
  ];

  const customers: Customer[] = indonesianCustomers.map((c, idx) => {
    const num = String(1000 + idx * 37).padStart(4, '0');
    const segment = idx < 5 ? 'VIP' : idx < 16 ? 'REPEAT' : idx < 28 ? 'NEW' : 'AT_RISK';
    return {
      id: `cust-${idx + 1}`,
      businessId: 'biz-nusantara',
      name: c.name,
      phone: `0812-8400-${num}`,
      whatsapp: `628128400${num}`,
      email: `${c.name.toLowerCase().replace(/[^a-z]/g, '.')}@mail.id`,
      city: c.city,
      segment,
      tags: segment === 'VIP' ? ['Prioritas', 'Repeat Buyer'] : segment === 'AT_RISK' ? ['Perlu Follow-Up'] : ['Marketplace'],
      addresses: [
        {
          id: `addr-${idx + 1}`,
          label: 'Alamat Utama',
          recipient: c.name,
          phone: `0812-8400-${num}`,
          street: c.street,
          city: c.city,
          province: c.prov,
          postalCode: String(12100 + idx * 111),
          isDefault: true,
        },
      ],
      notes:
        idx === 2
          ? [
              {
                id: `cn-${idx}`,
                author: 'Rina (CS)',
                content: 'Minta konfirmasi warna sebelum pengiriman.',
                type: 'NOTE',
                createdAt: daysAgoIso(4),
              },
            ]
          : idx === 28
            ? [
                {
                  id: `cn-${idx}`,
                  author: 'Rina (CS)',
                  content: 'Paket sebelumnya sempat tertahan di kurir, sudah diselesaikan.',
                  type: 'COMPLAINT',
                  createdAt: daysAgoIso(9),
                  resolved: true,
                },
              ]
            : [],
      followUpDate: segment === 'AT_RISK' ? daysAgoIso(-2) : null,
      createdAt: daysAgoIso(75 - idx * 2),
    };
  });

  // Build 45 orders with realistic statuses across 30 days
  // Recent orders (0-4 days) sit in operational queues; older orders are mostly delivered/completed
  const olderStatusesCycle: OrderStatus[] = [
    'COMPLETED',
    'COMPLETED',
    'DELIVERED',
    'COMPLETED',
    'COMPLETED',
    'COMPLETED',
    'DELIVERED',
    'COMPLETED',
    'COMPLETED',
    'CANCELLED',
    'COMPLETED',
    'DELIVERED',
    'COMPLETED',
    'COMPLETED',
    'RETURNED',
    'COMPLETED',
    'COMPLETED',
    'DELIVERED',
    'COMPLETED',
    'COMPLETED',
    'COMPLETED',
    'DELIVERED',
    'COMPLETED',
    'COMPLETED',
    'CANCELLED',
    'COMPLETED',
    'DELIVERED',
    'COMPLETED',
    'COMPLETED',
  ];

  const couriers = ['JNE Reguler', 'SiCepat BEST', 'J&T Express', 'Anteraja', 'SPX Standard'];
  const orders: Order[] = [];
  const purchaseOrders: PurchaseOrder[] = [];
  const shipments: Shipment[] = [];
  const transactions: FinanceTransaction[] = [];

  let txSeq = 1;
  let poSeq = 1;
  let shipSeq = 1;

  for (let i = 0; i < 45; i++) {
    const daysAgo = Math.floor((i / 45) * 29);
    const status =
      i < 6
        ? 'VERIFICATION'
        : i < 8
          ? 'WAITING FOR SUPPLIER'
          : i < 10
            ? 'SUPPLIER PROCESSING'
            : i < 12
              ? 'READY TO SHIP'
              : i < 16
                ? 'SHIPPED'
                : olderStatusesCycle[i - 16];
    const cust = customers[i % customers.length];
    const prod = products[i % 16];
    const variant = prod.variants[i % prod.variants.length];
    const channel = channels[i % 6];
    const qty = (i % 3) + 1;
    const primaryLink = prod.supplierLinks[0];
    const supplier = suppliers.find((s) => s.id === primaryLink.supplierId)!;

    const subtotal = variant.sellingPrice * qty;
    const discount = i % 5 === 0 ? 10_000 : 0;
    const shippingCharged = 15_000 + (i % 3) * 4_000;
    const marketplaceFee = Math.round(((subtotal - discount) * channel.commissionPercent) / 100) + channel.adminFeeFlat;
    const adCost = prod.estimatedAdCostPerUnit * qty;
    const totalOrderValue = subtotal - discount + shippingCharged;
    const orderNumber = `ORD-2612-${String(1045 - i).padStart(4, '0')}`;
    const orderDate = daysAgoIso(daysAgo, 9 + (i % 10));

    const paymentMethod: Order['paymentMethod'] =
      i === 0 ||
      i === 2 ||
      i === 4 ||
      i === 13 ||
      i === 14 ||
      i === 17 ||
      i === 19 ||
      i === 21 ||
      i === 23 ||
      i === 25 ||
      i === 27 ||
      i === 28 ||
      i === 30
        ? 'COD'
        : i === 1 || i === 5
          ? 'TRANSFER_BANK'
          : channel.type === 'Website'
            ? 'VIRTUAL_ACCOUNT'
            : channel.type === 'WhatsApp' || channel.type === 'Manual Sales'
              ? 'QRIS_EWALLET'
              : 'MARKETPLACE_ESCROW';

    const paymentStatus: Order['paymentStatus'] =
      status === 'CANCELLED' || status === 'REFUNDED'
        ? 'REFUNDED'
        : paymentMethod === 'COD' && status !== 'COMPLETED' && status !== 'DELIVERED'
          ? 'UNPAID'
          : (status === 'NEW' || status === 'VERIFICATION') && paymentMethod === 'TRANSFER_BANK'
            ? 'PENDING'
            : 'PAID';

    const effectiveChannel = i === 0 ? channels[4] : channel; // WhatsApp channel for i === 0
    const effectiveCust =
      i === 0
        ? customers[29] // AT_RISK customer on active COD order for High Risk example
        : i === 2
          ? customers[18] // NEW customer on active COD order for Medium Risk example
          : cust;
    const effectiveAddress =
      i === 0
        ? 'Depan pasar'
        : `${effectiveCust.addresses[0].street}, ${effectiveCust.addresses[0].city}, ${effectiveCust.addresses[0].province}`;
    const effectiveTotal = i === 0 ? Math.max(totalOrderValue, 560_000) : totalOrderValue;

    const courier = couriers[i % couriers.length];
    const hasTracking =
      status === 'SHIPPED' ||
      status === 'DELIVERED' ||
      status === 'COMPLETED' ||
      status === 'RETURNED';
    const trackingNumber = hasTracking ? `ID${261200 + i}889${(i % 9) + 1}` : '';

    const history: Order['statusHistory'] = [
      {
        id: `osh-${i}-1`,
        fromStatus: null,
        toStatus: 'VERIFICATION',
        changedBy: 'Sistem / Channel Sync',
        note: `Pesanan masuk via ${effectiveChannel.channelName} ke antrean Verifikasi`,
        timestamp: orderDate,
      },
    ];

    if (status !== 'VERIFICATION') {
      history.push({
        id: `osh-${i}-2`,
        fromStatus: 'VERIFICATION',
        toStatus: status,
        changedBy: 'Rina (Admin Order)',
        note: `Pembaruan status ke ${status}`,
        timestamp: daysAgoIso(Math.max(0, daysAgo - 1), 14),
      });
    }

    const isAlreadyVerifiedOrBeyond =
      status === 'VERIFIED' ||
      status === 'WAITING FOR SUPPLIER' ||
      status === 'SUPPLIER PROCESSING' ||
      status === 'READY TO SHIP' ||
      status === 'SHIPPED' ||
      status === 'DELIVERED' ||
      status === 'COMPLETED';

    const verificationTimestamp = daysAgoIso(Math.max(0, daysAgo - 1), 13);
    const verificationEvidence: OrderVerificationEvidence | undefined = isAlreadyVerifiedOrBeyond
      ? {
          payment: {
            key: 'payment',
            verified: true,
            method: paymentMethod === 'COD' ? 'COD_RISK_ENGINE' : 'AUTO_GATEWAY',
            executedBy: 'Rina (Admin Order)',
            executedAt: verificationTimestamp,
            evidenceRef: paymentMethod === 'COD' ? `COD-OK-${orderNumber.slice(-4)}` : `PAY-${orderNumber.slice(-4)}`,
            summary:
              paymentMethod === 'COD'
                ? 'Validasi COD & kesiapan penerima disetujui'
                : 'Pembayaran terverifikasi sebelum rilis PO',
          },
          duplicate_customer: {
            key: 'duplicate_customer',
            verified: true,
            method: 'DUPLICATE_CUSTOMER_AUDIT',
            executedBy: 'Sistem Audit Order',
            executedAt: verificationTimestamp,
            evidenceRef: `DUP-PASS-${orderNumber.slice(-4)}`,
            summary: 'Tidak ada duplikasi order & riwayat pelanggan aman',
          },
          address_courier: {
            key: 'address_courier',
            verified: true,
            method: 'ADDRESS_COURIER_AUDIT',
            executedBy: 'Sistem Audit Order',
            executedAt: verificationTimestamp,
            evidenceRef: `ADDR-PASS-${orderNumber.slice(-4)}`,
            summary: `Alamat & kurir ${courier} tervalidasi`,
          },
          supplier_stock: {
            key: 'supplier_stock',
            verified: true,
            method: 'CATALOG_STOCK_AUDIT',
            executedBy: 'Ardian Wijaya',
            executedAt: verificationTimestamp,
            evidenceRef: `STK-${supplier.code}`,
            summary: `Stok supplier ${supplier.name} dikonfirmasi mencukupi`,
          },
          margin: {
            key: 'margin',
            verified: true,
            method: 'MARGIN_AUDIT',
            executedBy: 'Sistem Audit Margin',
            executedAt: verificationTimestamp,
            evidenceRef: `MRG-PASS-${orderNumber.slice(-4)}`,
            summary: 'Margin bersih berada di atas ambang aman',
          },
        }
      : undefined;

    const order: Order = {
      id: `ord-${i + 1}`,
      businessId: 'biz-nusantara',
      orderNumber,
      orderDate,
      channelId: effectiveChannel.id,
      channelType: effectiveChannel.type,
      customerId: effectiveCust.id,
      customerName: effectiveCust.name,
      shippingAddress: effectiveAddress,
      items: [
        {
          id: `oi-${i + 1}`,
          productId: prod.id,
          productName: prod.name,
          variantId: variant.id,
          variantName: variant.name,
          sku: variant.sku,
          quantity: qty,
          sellingPrice: variant.sellingPrice,
          purchaseCost: primaryLink.purchasePrice,
          supplierId: supplier.id,
        },
      ],
      subtotal: i === 0 ? Math.max(subtotal, effectiveTotal - shippingCharged + discount) : subtotal,
      discount,
      shippingFeeCharged: shippingCharged,
      marketplaceFee,
      adCostAttributed: adCost,
      totalOrderValue: effectiveTotal,
      paymentStatus,
      paymentMethod,
      codVerifiedAt: paymentMethod === 'COD' && i === 13 ? daysAgoIso(1, 11) : undefined,
      codVerificationNote:
        paymentMethod === 'COD' && i === 13
          ? 'Konfirmasi WA selesai · Pembeli siap tunai di lokasi.'
          : undefined,
      fulfillmentStatus: status,
      shippingProvider: courier,
      trackingNumber,
      notes: i % 4 === 0 ? 'Mohon bungkus rapi untuk kado.' : '',
      internalNotes: '',
      verificationChecklist: isAlreadyVerifiedOrBeyond
        ? {
            payment: true,
            duplicate_customer: true,
            address_courier: true,
            supplier_stock: true,
            margin: true,
          }
        : undefined,
      verificationEvidence,
      operationalLogs: isAlreadyVerifiedOrBeyond
        ? [
            {
              id: `op-${i}-1`,
              stage: 'VERIFICATION',
              actionCode: 'VERIFICATION_5_OF_5',
              label: 'Audit 5 Proses Verifikasi Selesai',
              actor: 'Rina (Admin Order)',
              timestamp: verificationTimestamp,
              detail: 'Seluruh 5 poin verifikasi teraudit dan lolos ke antrean fulfillment.',
            },
          ]
        : [],
      statusHistory: history,
      isDemoData: true,
    };

    orders.push(order);

    // Purchase Order for orders at supplier stage or beyond
    if (
      status === 'SUPPLIER PROCESSING' ||
      status === 'READY TO SHIP' ||
      status === 'SHIPPED' ||
      status === 'DELIVERED' ||
      status === 'COMPLETED'
    ) {
      const poId = `po-${poSeq}`;
      const poCost = primaryLink.purchasePrice * qty;
      const isPoPaid = status === 'COMPLETED' || status === 'DELIVERED';
      purchaseOrders.push({
        id: poId,
        businessId: 'biz-nusantara',
        poNumber: `PO-2612-${String(poSeq).padStart(4, '0')}`,
        supplierId: supplier.id,
        supplierName: supplier.name,
        status:
          status === 'SUPPLIER PROCESSING'
            ? 'PROCESSING'
            : status === 'READY TO SHIP'
              ? 'CONFIRMED'
              : status === 'SHIPPED'
                ? 'SHIPPED'
                : 'COMPLETED',
        items: [
          {
            id: `poi-${poSeq}`,
            orderId: order.id,
            orderNumber: order.orderNumber,
            productId: prod.id,
            productName: prod.name,
            variantName: variant.name,
            quantity: qty,
            expectedCost: poCost,
            actualCost: poCost,
            fulfilledQty: status === 'SUPPLIER PROCESSING' ? 0 : qty,
          },
        ],
        totalExpectedCost: poCost,
        totalActualCost: poCost,
        supplierConfirmedAt: orderDate,
        instructions: `Kirim atas nama pengirim Nusantara Living Co. ke ${cust.name} (${cust.city}).`,
        paymentDueDate: daysAgoIso(Math.max(0, daysAgo - 7)).slice(0, 10),
        isPaid: isPoPaid,
        createdAt: orderDate,
      });

      if (hasTracking) {
        shipments.push({
          id: `ship-${shipSeq}`,
          businessId: 'biz-nusantara',
          shipmentNumber: `SHP-${String(shipSeq).padStart(4, '0')}`,
          orderId: order.id,
          orderNumber: order.orderNumber,
          purchaseOrderId: poId,
          supplierId: supplier.id,
          courier,
          trackingNumber,
          shippingCostActual: shippingCharged - 2_000,
          status: status === 'SHIPPED' ? 'IN_TRANSIT' : 'DELIVERED',
          shippedAt: orderDate,
          deliveredAt: status === 'SHIPPED' ? null : daysAgoIso(Math.max(0, daysAgo - 1)),
        });
        shipSeq++;
      }

      if (isPoPaid) {
        transactions.push({
          id: `tx-${txSeq}`,
          businessId: 'biz-nusantara',
          transactionCode: `TRX-${String(txSeq).padStart(4, '0')}`,
          date: orderDate,
          category: 'PEMBAYARAN_SUPPLIER',
          description: `Pelunasan modal produk PO-${String(poSeq).padStart(4, '0')} (${supplier.name})`,
          amount: poCost,
          type: 'OUTFLOW',
          relatedOrderId: order.id,
          relatedOrderNumber: order.orderNumber,
          relatedPoId: poId,
          paymentMethod: 'TRANSFER_BCA',
          status: 'SETTLED',
          sourceType: 'DEMO',
        });
        txSeq++;
      }
      poSeq++;
    }

    // Finance inflow on DELIVERED / COMPLETED
    if (status === 'COMPLETED' || status === 'DELIVERED') {
      transactions.push({
        id: `tx-${txSeq}`,
        businessId: 'biz-nusantara',
        transactionCode: `TRX-${String(txSeq).padStart(4, '0')}`,
        date: orderDate,
        category: 'PENJUALAN_ORDER',
        description: `Penerimaan bersih penjualan ${orderNumber} (${channel.type})`,
        amount: subtotal - discount,
        type: 'INFLOW',
        relatedOrderId: order.id,
        relatedOrderNumber: order.orderNumber,
        paymentMethod: 'MARKETPLACE_ESCROW',
        status: 'SETTLED',
        sourceType: 'DEMO',
      });
      txSeq++;

      transactions.push({
        id: `tx-${txSeq}`,
        businessId: 'biz-nusantara',
        transactionCode: `TRX-${String(txSeq).padStart(4, '0')}`,
        date: orderDate,
        category: 'BIAYA_MARKETPLACE',
        description: `Potongan komisi & admin ${channel.type} (${orderNumber})`,
        amount: marketplaceFee,
        type: 'OUTFLOW',
        relatedOrderId: order.id,
        relatedOrderNumber: order.orderNumber,
        paymentMethod: 'MARKETPLACE_ESCROW',
        status: 'SETTLED',
        sourceType: 'DEMO',
      });
      txSeq++;
    }

    if (status === 'RETURNED') {
      transactions.push({
        id: `tx-${txSeq}`,
        businessId: 'biz-nusantara',
        transactionCode: `TRX-${String(txSeq).padStart(4, '0')}`,
        date: orderDate,
        category: 'REFUND_PELANGGAN',
        description: `Pengembalian dana retur ${orderNumber}`,
        amount: totalOrderValue,
        type: 'OUTFLOW',
        relatedOrderId: order.id,
        relatedOrderNumber: order.orderNumber,
        paymentMethod: 'MARKETPLACE_ESCROW',
        status: 'SETTLED',
        sourceType: 'DEMO',
      });
      txSeq++;
    }
  }

  // Add realistic ad spend & operational expense transactions
  const fixedExpenses: Array<{ cat: FinanceTransaction['category']; desc: string; amt: number; days: number }> = [
    { cat: 'BIAYA_IKLAN', desc: 'Top-up Iklan Shopee & CPAS Minggu 1', amt: 650_000, days: 22 },
    { cat: 'BIAYA_IKLAN', desc: 'Kampanye TikTok Spark Ads Lampu Meja', amt: 780_000, days: 14 },
    { cat: 'BIAYA_IKLAN', desc: 'Meta Ads Retargeting Katalog Rumah', amt: 520_000, days: 5 },
    { cat: 'OPERASIONAL', desc: 'Langganan Software Gudang & Internet Kantor', amt: 450_000, days: 18 },
    { cat: 'ONGKOS_KIRIM', desc: 'Subsidi Gratis Ongkir Toko (Bulan Berjalan)', amt: 285_000, days: 8 },
  ];

  for (const exp of fixedExpenses) {
    transactions.push({
      id: `tx-${txSeq}`,
      businessId: 'biz-nusantara',
      transactionCode: `TRX-${String(txSeq).padStart(4, '0')}`,
      date: daysAgoIso(exp.days),
      category: exp.cat,
      description: exp.desc,
      amount: exp.amt,
      type: 'OUTFLOW',
      paymentMethod: 'TRANSFER_BCA',
      status: 'SETTLED',
      sourceType: 'DEMO',
    });
    txSeq++;
  }

  const campaigns: Campaign[] = [
    {
      id: 'cmp-1',
      businessId: 'biz-nusantara',
      name: 'Promo Meja Kerja Produktif 12.12',
      channelType: 'Shopee',
      productId: 'prod-1',
      budget: 1_500_000,
      spent: 920_000,
      attributedRevenue: 4_536_000,
      clicks: 3840,
      conversions: 24,
      status: 'ACTIVE',
      startDate: daysAgoIso(12).slice(0, 10),
      endDate: daysAgoIso(-3).slice(0, 10),
    },
    {
      id: 'cmp-2',
      businessId: 'biz-nusantara',
      name: 'TikTok Video Viral Tumbler & Kopi',
      channelType: 'TikTok Ads',
      productId: 'prod-2',
      budget: 1_200_000,
      spent: 780_000,
      attributedRevenue: 3_240_000,
      clicks: 5120,
      conversions: 24,
      status: 'ACTIVE',
      startDate: daysAgoIso(14).slice(0, 10),
      endDate: daysAgoIso(-2).slice(0, 10),
    },
    {
      id: 'cmp-3',
      businessId: 'biz-nusantara',
      name: 'Retargeting Diffuser & Aromaterapi',
      channelType: 'Instagram Ads',
      productId: 'prod-3',
      budget: 800_000,
      spent: 520_000,
      attributedRevenue: 1_720_000,
      clicks: 1920,
      conversions: 8,
      status: 'PAUSED',
      startDate: daysAgoIso(20).slice(0, 10),
      endDate: daysAgoIso(2).slice(0, 10),
    },
  ];

  const contents: ContentCalendarItem[] = [
    {
      id: 'cnt-1',
      businessId: 'biz-nusantara',
      title: 'POV Setup Meja WFH Rapi & Estetik',
      platform: 'TikTok',
      productId: 'prod-1',
      contentType: 'VIDEO_SCRIPT',
      scheduledDate: daysAgoIso(-1).slice(0, 10),
      status: 'SCHEDULED',
      copyText: 'Hook (0-3s): Meja kerja berantakan bikin mood turun? Cukup 2 barang ini langsung rapi.',
    },
    {
      id: 'cnt-2',
      businessId: 'biz-nusantara',
      title: 'Carousel Keunggulan Tumbler 750ml',
      platform: 'Instagram Reels',
      productId: 'prod-2',
      contentType: 'CAPTION',
      scheduledDate: daysAgoIso(0).slice(0, 10),
      status: 'PUBLISHED',
      copyText: 'Es batu tetap awet sampai besok pagi. Cek keranjang kuning atau link bio untuk promo bundling!',
    },
    {
      id: 'cnt-3',
      businessId: 'biz-nusantara',
      title: 'Broadcast Diskon Member VIP Desember',
      platform: 'WhatsApp Broadcast',
      productId: 'prod-3',
      contentType: 'DESCRIPTION',
      scheduledDate: daysAgoIso(-3).slice(0, 10),
      status: 'DRAFTED',
      copyText: 'Halo Kak, khusus pelanggan setia Nusantara Living tersedia voucher potongan Rp 15.000 hari ini.',
    },
  ];

  const conversations: Conversation[] = [
    {
      id: 'conv-1',
      businessId: 'biz-nusantara',
      partyType: 'CUSTOMER',
      customerId: 'cust-1',
      customerName: 'Rizky Ramadhan',
      phone: customers[0].whatsapp,
      channel: 'WhatsApp',
      provider: 'fonnte',
      relatedOrderId: orders[0]?.id,
      relatedOrderNumber: orders[0]?.orderNumber,
      label: 'Order & Invoice',
      priority: 'MEDIUM',
      assignedTo: 'Rina Kusuma',
      followUpStatus: 'OPEN',
      lastMessageAt: daysAgoIso(0, 8),
      messages: [
        {
          id: 'm1',
          sender: 'CUSTOMER',
          senderName: 'Rizky Ramadhan',
          channel: 'whatsapp',
          provider: 'fonnte',
          deliveryStatus: 'DELIVERED',
          intent: 'KIRIM_STATUS_PESANAN',
          relatedOrderNumber: orders[0]?.orderNumber,
          text: 'Halo kak, pesanan lampu meja saya atas nama Rizky apakah sudah diserahkan ke kurir?',
          timestamp: daysAgoIso(0, 7),
        },
        {
          id: 'm2',
          sender: 'AGENT',
          senderName: 'Rina Kusuma',
          channel: 'whatsapp',
          provider: 'fonnte',
          deliveryStatus: 'SENT',
          intent: 'KIRIM_STATUS_PESANAN',
          relatedOrderNumber: orders[0]?.orderNumber,
          text: 'Halo Kak Rizky, saat ini sedang diproses verifikasi & koordinasi gudang Bandung. Update resi akan kami kirim otomatis via WhatsApp ya kak.',
          timestamp: daysAgoIso(0, 8),
        },
      ],
    },
    {
      id: 'conv-sup-1',
      businessId: 'biz-nusantara',
      partyType: 'SUPPLIER',
      customerId: '',
      supplierId: 'sup-1',
      customerName: 'Sentra Home Bandung (Hendra Wijaya)',
      phone: suppliers[0].whatsapp,
      channel: 'WhatsApp',
      provider: 'fonnte',
      relatedOrderId: orders[6]?.id,
      relatedOrderNumber: orders[6]?.orderNumber,
      relatedPoId: purchaseOrders[0]?.id,
      label: 'Supplier Stok',
      priority: 'HIGH',
      assignedTo: 'Ardian Wijaya',
      followUpStatus: 'OPEN',
      lastMessageAt: daysAgoIso(0, 9),
      messages: [
        {
          id: 'ms1',
          sender: 'AGENT',
          senderName: 'Ardian Wijaya',
          channel: 'whatsapp',
          provider: 'fonnte',
          deliveryStatus: 'SENT',
          intent: 'TANYA_STOK',
          relatedOrderNumber: orders[6]?.orderNumber,
          text: `Halo Pak Hendra (${suppliers[0].name}), mohon info ketersediaan stok Tumbler Vakum Stainless 750ml untuk ${orders[6]?.orderNumber || 'antrean hari ini'} sebelum kami terbitkan PO ya.`,
          timestamp: daysAgoIso(0, 8),
        },
        {
          id: 'ms2',
          sender: 'SUPPLIER',
          senderName: 'Hendra Wijaya · Sentra Home Bandung',
          channel: 'whatsapp',
          provider: 'fonnte',
          deliveryStatus: 'DELIVERED',
          intent: 'TANYA_STOK',
          relatedOrderNumber: orders[6]?.orderNumber,
          text: 'Ready stok aman Pak Ardian, 40+ unit siap kirim sebelum cut-off jam 15.00 WIB. Silakan kirim PO & label dropship.',
          timestamp: daysAgoIso(0, 9),
        },
      ],
    },
    {
      id: 'conv-sup-2',
      businessId: 'biz-nusantara',
      partyType: 'SUPPLIER',
      customerId: '',
      supplierId: 'sup-2',
      customerName: 'Gudang Tech Glodok (Kevin Pratama)',
      phone: suppliers[1].whatsapp,
      channel: 'WhatsApp',
      provider: 'fonnte',
      relatedOrderId: orders[8]?.id,
      relatedOrderNumber: orders[8]?.orderNumber,
      relatedPoId: purchaseOrders[1]?.id,
      label: 'Supplier PO',
      priority: 'HIGH',
      assignedTo: 'Ardian Wijaya',
      followUpStatus: 'WAITING_CUSTOMER',
      lastMessageAt: daysAgoIso(0, 9),
      messages: [
        {
          id: 'ms3',
          sender: 'AGENT',
          senderName: 'Ardian Wijaya',
          channel: 'whatsapp',
          provider: 'fonnte',
          deliveryStatus: 'SENT',
          intent: 'TANYA_STATUS_PROSES',
          relatedOrderNumber: orders[8]?.orderNumber,
          text: `Halo Ko Kevin (${suppliers[1].name}), izin cek progres packing & estimasi nomor resi untuk ${purchaseOrders[1]?.poNumber || 'PO aktif'} hari ini.`,
          timestamp: daysAgoIso(0, 9),
        },
      ],
    },
    {
      id: 'conv-2',
      businessId: 'biz-nusantara',
      partyType: 'CUSTOMER',
      customerId: 'cust-2',
      customerName: 'Putri Ayu Lestari',
      phone: customers[1].whatsapp,
      channel: 'Instagram',
      label: 'Tanya Produk',
      priority: 'LOW',
      assignedTo: 'Damar Putra',
      followUpStatus: 'WAITING_CUSTOMER',
      lastMessageAt: daysAgoIso(1, 16),
      messages: [
        {
          id: 'm3',
          sender: 'CUSTOMER',
          senderName: 'Putri Ayu Lestari',
          channel: 'instagram',
          text: 'Kak, Stand Laptop Aluminium muat untuk MacBook Pro 16 inch?',
          timestamp: daysAgoIso(1, 15),
        },
      ],
    },
    {
      id: 'conv-3',
      businessId: 'biz-nusantara',
      partyType: 'CUSTOMER',
      customerId: 'cust-29',
      customerName: 'Nanda Putra',
      phone: customers[28].whatsapp,
      channel: 'Website Chat',
      label: 'Komplain',
      priority: 'HIGH',
      assignedTo: 'Rina Kusuma',
      followUpStatus: 'OPEN',
      lastMessageAt: daysAgoIso(0, 9),
      messages: [
        {
          id: 'm4',
          sender: 'CUSTOMER',
          senderName: 'Nanda Putra',
          channel: 'website_chat',
          text: 'Status resi di Banjarmasin belum bergerak sejak 2 hari lalu, mohon dibantu cek ke ekspedisi.',
          timestamp: daysAgoIso(0, 9),
        },
      ],
    },
  ];

  const communicationLogs: CommunicationDispatchLog[] = [
    {
      id: 'comlog-1',
      businessId: 'biz-nusantara',
      direction: 'OUTBOUND',
      channel: 'whatsapp',
      provider: 'fonnte',
      partyType: 'SUPPLIER',
      partyId: 'sup-1',
      partyName: 'Sentra Home Bandung',
      recipientPhone: suppliers[0].whatsapp,
      intent: 'TANYA_STOK',
      relatedOrderId: orders[6]?.id,
      relatedOrderNumber: orders[6]?.orderNumber,
      messagePreview: `Cek ketersediaan stok Tumbler Vakum Stainless 750ml untuk ${orders[6]?.orderNumber || 'order aktif'}`,
      status: 'SENT',
      mode: 'SANDBOX',
      gatewayMessageId: 'FNT-SEED-001',
      timestamp: daysAgoIso(0, 8),
    },
    {
      id: 'comlog-2',
      businessId: 'biz-nusantara',
      direction: 'INBOUND',
      channel: 'whatsapp',
      provider: 'fonnte',
      partyType: 'SUPPLIER',
      partyId: 'sup-1',
      partyName: 'Sentra Home Bandung',
      recipientPhone: suppliers[0].whatsapp,
      intent: 'TANYA_STOK',
      relatedOrderId: orders[6]?.id,
      relatedOrderNumber: orders[6]?.orderNumber,
      messagePreview: 'Ready stok aman Pak Ardian, 40+ unit siap kirim sebelum cut-off jam 15.00 WIB.',
      status: 'DELIVERED',
      mode: 'SANDBOX',
      gatewayMessageId: 'FNT-SEED-IN-002',
      timestamp: daysAgoIso(0, 9),
    },
  ];

  const teamMembers: TeamMember[] = [
    {
      id: 'tm-1',
      businessId: 'biz-nusantara',
      name: 'Pascal Pratama',
      role: 'Owner',
      email: 'pascal@nusantaraliving.id',
      phone: '0811-9000-101',
      status: 'ACTIVE',
      assignedTasksCount: 2,
    },
    {
      id: 'tm-2',
      businessId: 'biz-nusantara',
      name: 'Rina Kusuma',
      role: 'CS & Order Admin',
      email: 'rina@nusantaraliving.id',
      phone: '0812-9000-202',
      status: 'ACTIVE',
      assignedTasksCount: 3,
    },
    {
      id: 'tm-3',
      businessId: 'biz-nusantara',
      name: 'Ardian Wijaya',
      role: 'Operations Lead',
      email: 'ardian@nusantaraliving.id',
      phone: '0813-9000-303',
      status: 'ACTIVE',
      assignedTasksCount: 2,
    },
    {
      id: 'tm-4',
      businessId: 'biz-nusantara',
      name: 'Damar Putra',
      role: 'Marketing Specialist',
      email: 'damar@nusantaraliving.id',
      phone: '0815-9000-404',
      status: 'OFFLINE',
      assignedTasksCount: 1,
    },
  ];

  const tasks: TeamTask[] = [
    {
      id: 'tsk-1',
      businessId: 'biz-nusantara',
      title: 'Follow-up PO tertunda ke Konveksi Sandang Solo',
      description: 'Konfirmasi nomor resi untuk 3 pesanan tas & kemeja sebelum jam 15.00 WIB.',
      assigneeId: 'tm-3',
      assigneeName: 'Ardian Wijaya',
      priority: 'HIGH',
      status: 'IN_PROGRESS',
      dueDate: daysAgoIso(0).slice(0, 10),
      relatedModule: 'fulfillment',
    },
    {
      id: 'tsk-2',
      businessId: 'biz-nusantara',
      title: 'Restok varian Charger GaN 65W dari supplier cadangan',
      description: 'Stok Gudang Tech Glodok tersisa 7 unit, cek ketersediaan di supplier alternatif.',
      assigneeId: 'tm-2',
      assigneeName: 'Rina Kusuma',
      priority: 'HIGH',
      status: 'TODO',
      dueDate: daysAgoIso(-1).slice(0, 10),
      relatedModule: 'products',
    },
    {
      id: 'tsk-3',
      businessId: 'biz-nusantara',
      title: 'Rekonsiliasi pencairan escrow Shopee minggu ini',
      description: 'Cocokkan biaya admin & subsidi ongkir dengan mutasi rekening BCA.',
      assigneeId: 'tm-1',
      assigneeName: 'Pascal Pratama',
      priority: 'MEDIUM',
      status: 'TODO',
      dueDate: daysAgoIso(-2).slice(0, 10),
      relatedModule: 'finance',
    },
  ];

  const xpLedger: XpTransaction[] = [
    {
      id: 'xp-seed-1',
      eventKey: 'SEED:FIRST_SALE',
      eventType: 'ORDER_COMPLETED',
      amount: 150,
      description: 'Penjualan perdana berhasil diselesaikan',
      timestamp: daysAgoIso(25),
    },
    {
      id: 'xp-seed-2',
      eventKey: 'SEED:SUPPLIER_NETWORK',
      eventType: 'SUPPLIER_CREATED',
      amount: 180,
      description: 'Membangun jaringan 6 supplier terverifikasi',
      timestamp: daysAgoIso(18),
    },
    {
      id: 'xp-seed-3',
      eventKey: 'SEED:ORDER_BATCH',
      eventType: 'ORDER_COMPLETED',
      amount: 320,
      description: 'Menyelesaikan batch pesanan bulan Desember',
      timestamp: daysAgoIso(4),
    },
  ];

  const totalXp = xpLedger.reduce((s, x) => s + x.amount, 0);
  const lvlInfo = calculateLevelFromXp(totalXp);

  const achievements: Achievement[] = [
    {
      id: 'ach-1',
      code: 'FIRST_SALE',
      title: 'FIRST SALE',
      description: 'Selesaikan 1 pesanan pelanggan hingga status COMPLETED.',
      xpReward: 100,
      targetValue: 1,
      currentValue: orders.filter((o) => o.fulfillmentStatus === 'COMPLETED').length,
      unlocked: true,
      unlockedAt: daysAgoIso(25),
    },
    {
      id: 'ach-2',
      code: 'SUPPLIER_HUNTER',
      title: 'SUPPLIER HUNTER',
      description: 'Kelola minimal 6 supplier aktif dalam jaringan pasok.',
      xpReward: 150,
      targetValue: 6,
      currentValue: suppliers.length,
      unlocked: true,
      unlockedAt: daysAgoIso(18),
    },
    {
      id: 'ach-3',
      code: 'ORDER_MASTER',
      title: 'ORDER MASTER',
      description: 'Capai 50 total pesanan tercatat di sistem.',
      xpReward: 250,
      targetValue: 50,
      currentValue: orders.length,
      unlocked: false,
      unlockedAt: null,
    },
    {
      id: 'ach-4',
      code: 'PROFIT_MAKER',
      title: 'PROFIT MAKER',
      description: 'Catat laba bersih kumulatif di atas Rp 5.000.000.',
      xpReward: 300,
      targetValue: 5_000_000,
      currentValue: 1_850_000,
      unlocked: false,
      unlockedAt: null,
    },
    {
      id: 'ach-5',
      code: 'CUSTOMER_KEEPER',
      title: 'CUSTOMER KEEPER',
      description: 'Bangun basis minimal 30 pelanggan dengan segmen terklasifikasi.',
      xpReward: 180,
      targetValue: 30,
      currentValue: customers.length,
      unlocked: true,
      unlockedAt: daysAgoIso(5),
    },
    {
      id: 'ach-6',
      code: 'AUTOMATION_EXPERT',
      title: 'AUTOMATION EXPERT',
      description: 'Terbitkan minimal 15 Purchase Order ke supplier.',
      xpReward: 200,
      targetValue: 15,
      currentValue: purchaseOrders.length,
      unlocked: true,
      unlockedAt: daysAgoIso(2),
    },
  ];

  const quests: QuestItem[] = [
    {
      id: 'q-daily-1',
      period: 'DAILY',
      title: 'Verifikasi Pesanan Baru',
      description: 'Verifikasi minimal 2 pesanan yang berstatus NEW hari ini.',
      xpReward: 60,
      targetCount: 2,
      currentCount: 0,
      completed: false,
    },
    {
      id: 'q-daily-2',
      period: 'DAILY',
      title: 'Terbitkan Purchase Order',
      description: 'Buat 1 PO baru ke supplier dari modul Fulfillment.',
      xpReward: 80,
      targetCount: 1,
      currentCount: 0,
      completed: false,
    },
    {
      id: 'q-weekly-1',
      period: 'WEEKLY',
      title: 'Ekspansi Katalog Produk',
      description: 'Tambahkan 2 produk baru dengan perbandingan harga supplier.',
      xpReward: 150,
      targetCount: 2,
      currentCount: 1,
      completed: false,
    },
    {
      id: 'q-weekly-2',
      period: 'WEEKLY',
      title: 'Pengiriman Tepat Waktu',
      description: 'Kirim & masukkan resi untuk 5 pesanan aktif.',
      xpReward: 180,
      targetCount: 5,
      currentCount: 3,
      completed: false,
    },
  ];

  const events: DomainEvent[] = [
    {
      id: 'ev-1',
      businessId: 'biz-nusantara',
      type: 'ORDER_CREATED',
      title: 'Pesanan Baru Masuk',
      description: `${orders[0].orderNumber} dari ${orders[0].customerName} (${orders[0].channelType})`,
      entityId: orders[0].id,
      timestamp: orders[0].orderDate,
      xpAwarded: 20,
    },
    {
      id: 'ev-2',
      businessId: 'biz-nusantara',
      type: 'ORDER_SHIPPED',
      title: 'Armada Pengiriman Berangkat',
      description: `Paket dikirim melalui ${orders[14]?.shippingProvider || 'SiCepat'}`,
      entityId: orders[14]?.id || 'ord-15',
      timestamp: daysAgoIso(1, 16),
      xpAwarded: 30,
    },
    {
      id: 'ev-3',
      businessId: 'biz-nusantara',
      type: 'PURCHASE_ORDER_CREATED',
      title: 'Purchase Order Diterbitkan',
      description: `PO dikirim ke ${suppliers[0].name}`,
      entityId: purchaseOrders[0]?.id || 'po-1',
      timestamp: daysAgoIso(2, 11),
      xpAwarded: 35,
    },
  ];

  return {
    activeBusinessId: 'biz-nusantara',
    businesses,
    suppliers,
    priceHistory,
    products,
    channels,
    customers,
    orders,
    purchaseOrders,
    shipments,
    transactions,
    campaigns,
    contents,
    conversations,
    teamMembers,
    tasks,
    events,
    player: {
      ownerName: 'Pascal Pratama',
      title: lvlInfo.rankTitle,
      xp: totalXp,
      level: lvlInfo.level,
      reputationScore: 94,
      streakDays: 6,
      xpLedger,
      achievements,
      quests,
    },
    world: {
      graphicsQuality: 'HIGH',
      showSupplierNetwork: true,
      showVehicles: true,
      cameraPreset: 'OVERVIEW',
      buildings: [
        {
          id: 'headquarters',
          name: 'Markas Pusat (HQ)',
          module: 'overview',
          level: 3,
          activePulseCount: 1,
          lastEventText: 'Operasional Harian Aktif',
        },
        {
          id: 'warehouse',
          name: 'Gudang & Fulfillment',
          module: 'fulfillment',
          level: 2,
          activePulseCount: 2,
          lastEventText: `${purchaseOrders.length} PO Terkelola`,
        },
        {
          id: 'showroom',
          name: 'Showroom Produk',
          module: 'products',
          level: 3,
          activePulseCount: 0,
          lastEventText: `${products.filter((p) => p.businessId === 'biz-nusantara').length} Produk Aktif`,
        },
        {
          id: 'delivery',
          name: 'Stasiun Pengiriman',
          module: 'orders',
          level: 2,
          activePulseCount: 3,
          lastEventText: `${orders.filter((o) => o.fulfillmentStatus === 'SHIPPED').length} Paket Dalam Pengiriman`,
        },
        {
          id: 'finance',
          name: 'Menara Keuangan',
          module: 'finance',
          level: 2,
          activePulseCount: 1,
          lastEventText: 'Pembukuan Real-time',
        },
        {
          id: 'marketing',
          name: 'Studio Pemasaran',
          module: 'marketing',
          level: 2,
          activePulseCount: 1,
          lastEventText: `${campaigns.filter((c) => c.status === 'ACTIVE').length} Kampanye Berjalan`,
        },
        {
          id: 'staff',
          name: 'Kantor Tim & CS',
          module: 'team',
          level: 2,
          activePulseCount: 0,
          lastEventText: `${teamMembers.length} Anggota Tim`,
        },
        {
          id: 'suppliers_hub',
          name: 'Gerbang Jaringan Supplier',
          module: 'suppliers',
          level: 3,
          activePulseCount: 1,
          lastEventText: `${suppliers.length} Mitra Supplier`,
        },
      ],
    },
    aiMessages: [
      {
        id: 'ai-welcome',
        role: 'assistant',
        content:
          'Halo! Saya Asisten Bisnis Dropship OS. Saya dapat menganalisis pesanan tertunda, margin bersih produk, performa supplier, serta membantu merancang promo atau aksi operasional dengan konfirmasi Anda.',
        highlights: [
          'Gunakan pertanyaan cepat di samping untuk analisis instan',
          'Semua aksi sensitif (refund, batal pesanan, ubah harga) memerlukan persetujuan Anda',
        ],
        source: 'demo',
        timestamp: daysAgoIso(0, 8),
      },
    ],
    notifications: [
      {
        id: 'notif-1',
        title: 'Stok Tipis Terdeteksi',
        message: 'Charger GaN 65W di Gudang Tech Glodok tersisa 7 unit.',
        timestamp: daysAgoIso(0, 8),
        read: false,
        module: 'products',
      },
      {
        id: 'notif-2',
        title: '4 Pesanan Baru Menunggu Verifikasi',
        message: 'Segera verifikasi agar dapat diteruskan ke Purchase Order supplier.',
        timestamp: daysAgoIso(0, 9),
        read: false,
        module: 'orders',
      },
      {
        id: 'notif-3',
        title: 'Klaim Retur Perlu Ditinjau',
        message: 'Terdapat pesanan berstatus RETURNED dari 14 hari terakhir.',
        timestamp: daysAgoIso(1, 11),
        read: true,
        module: 'finance',
      },
    ],
    communicationConfig: DEFAULT_COMMUNICATION_CONFIG,
    communicationLogs,
    supplierCandidates: [
      {
        id: 'supcand-1',
        businessId: 'biz-nusantara',
        name: 'Konveksi & Kriya Kayu Soreang',
        businessName: 'CV Soreang Karya Mandiri',
        contactPerson: 'Pak Dedi',
        whatsapp: '6281223344551',
        city: 'Bandung',
        originCityId: '23',
        category: 'Dekorasi Rumah & Meja',
        sourcingSource: 'Pabrik / Konveksi',
        stage: 'VERIFIED_FIRST_HAND',
        moqUnits: 12,
        wholesalePriceNote: 'Grosir 12 pcs Rp 68.000 · 50 pcs Rp 61.000 · Dropship satuan Rp 74.000',
        avgLeadTimeHours: 14,
        checklist: {
          hasTieredWholesalePrice: true,
          locatedInProductionHub: true,
          providesOriginalWarehouseMedia: true,
          supportsAutoAwbAndCod: true,
          fastResponseUnder2h: true,
          verifiedSampleQuality: true,
        },
        notes: 'Pabrik langsung di Soreang Kab. Bandung. Sudah kirim foto proses bubut kayu & resi PDF otomatis jalan.',
        lastContactedAt: daysAgoIso(2, 11),
        createdAt: daysAgoIso(12, 9),
        updatedAt: daysAgoIso(2, 11),
      },
      {
        id: 'supcand-2',
        businessId: 'biz-nusantara',
        name: 'Sentra Plastik & Dapur Sidoarjo',
        businessName: 'PT Mulia Plastindo Jaya',
        contactPerson: 'Bu Ratna',
        whatsapp: '6281334455662',
        city: 'Surabaya',
        originCityId: '444',
        category: 'Perlengkapan Dapur',
        sourcingSource: 'Sentra Industri Lokal',
        stage: 'SAMPLE_ORDERED',
        moqUnits: 24,
        wholesalePriceNote: 'Tier 24 pcs Rp 44.000 · Satuan dropship Rp 51.000',
        avgLeadTimeHours: 20,
        checklist: {
          hasTieredWholesalePrice: true,
          locatedInProductionHub: true,
          providesOriginalWarehouseMedia: true,
          supportsAutoAwbAndCod: true,
          fastResponseUnder2h: false,
          verifiedSampleQuality: false,
        },
        notes: 'Menunggu sample Rak Bumbu Putar tiba besok untuk cek ketebalan akrilik.',
        lastContactedAt: daysAgoIso(1, 14),
        createdAt: daysAgoIso(8, 10),
        updatedAt: daysAgoIso(1, 14),
      },
      {
        id: 'supcand-3',
        businessId: 'biz-nusantara',
        name: 'Importir Aksesori Mangga Dua',
        businessName: 'UD Jaya Tech Utama',
        contactPerson: 'Ko Hendry',
        whatsapp: '6281556677883',
        city: 'Jakarta Barat',
        originCityId: '151',
        category: 'Elektronik & Meja Kerja',
        sourcingSource: 'Importir Langsung / 1688',
        stage: 'CONTACTED',
        moqUnits: 10,
        wholesalePriceNote: 'Estimasi Rp 82.000/pcs untuk qty >= 10, belum konfirmasi resi COD',
        avgLeadTimeHours: 24,
        checklist: {
          hasTieredWholesalePrice: true,
          locatedInProductionHub: true,
          providesOriginalWarehouseMedia: false,
          supportsAutoAwbAndCod: false,
          fastResponseUnder2h: true,
          verifiedSampleQuality: false,
        },
        notes: 'Perlu minta video stok gudang asli untuk memastikan bukan dropshipper lapis kedua.',
        lastContactedAt: daysAgoIso(0, 10),
        createdAt: daysAgoIso(4, 15),
        updatedAt: daysAgoIso(0, 10),
      },
    ] satisfies SupplierCandidate[],
    productResearches: [
      {
        id: 'res-seed-1',
        businessId: 'biz-nusantara',
        name: 'Organizer Meja Kayu Jati + Slot HP',
        skuDraft: 'RES-OMK-01',
        category: 'Dekorasi Meja',
        stage: 'WINNING',
        targetChannel: 'Shopee',
        referenceUrl: 'https://shopee.co.id',
        competitorMinPrice: 129000,
        competitorMaxPrice: 179000,
        targetSellingPrice: 159000,
        estimatedMonthlySales: 680,
        competitionLevel: 'LOW',
        repeatOrderPotential: 'MEDIUM',
        weightGrams: 480,
        marketplaceFeePercent: 6.5,
        shippingSubsidy: 5000,
        estimatedAdCostPerUnit: 14000,
        estimatedCodRtsPercent: 5,
        supplierQuotes: [
          {
            id: 'rq-1',
            supplierCandidateId: 'supcand-1',
            supplierName: 'Konveksi & Kriya Kayu Soreang',
            city: 'Bandung',
            originCityId: '23',
            wholesalePrice: 68000,
            moqUnits: 12,
            estimatedShippingToBuyer: 11000,
            leadTimeHours: 14,
            isFirstHandVerified: true,
            notes: 'Lolos sample, finishing halus & packing aman.',
          },
          {
            id: 'rq-2',
            supplierName: 'Toko Grosir Dekorasi (Pembanding)',
            city: 'Jakarta Barat',
            wholesalePrice: 89000,
            moqUnits: 1,
            estimatedShippingToBuyer: 10000,
            leadTimeHours: 24,
            isFirstHandVerified: false,
            notes: 'Harga lebih mahal Rp 21.000 (indikasi reseller).',
          },
        ],
        selectedQuoteId: 'rq-1',
        competitorReviewNotes:
          'Banyak pembeli komplain di toko kompetitor karena kayu masih kasar/serabut & tidak ada bantalan anti-slip di bawah.',
        notes: 'Produk margin tebal dari pabrik Bandung langsung. Siap dipromosikan ke katalog aktif.',
        createdAt: daysAgoIso(10, 9),
        updatedAt: daysAgoIso(1, 16),
      },
      {
        id: 'res-seed-2',
        businessId: 'biz-nusantara',
        name: 'Rak Bumbu Putar 360 Akrilik 2 Susun',
        skuDraft: 'RES-RBP-02',
        category: 'Perlengkapan Dapur',
        stage: 'SAMPLE_TEST',
        targetChannel: 'TikTok Shop',
        competitorMinPrice: 85000,
        competitorMaxPrice: 135000,
        targetSellingPrice: 119000,
        estimatedMonthlySales: 940,
        competitionLevel: 'MEDIUM',
        repeatOrderPotential: 'HIGH',
        weightGrams: 620,
        marketplaceFeePercent: 7.0,
        shippingSubsidy: 6000,
        estimatedAdCostPerUnit: 16000,
        estimatedCodRtsPercent: 8,
        supplierQuotes: [
          {
            id: 'rq-3',
            supplierCandidateId: 'supcand-2',
            supplierName: 'Sentra Plastik & Dapur Sidoarjo',
            city: 'Surabaya',
            originCityId: '444',
            wholesalePrice: 51000,
            moqUnits: 24,
            estimatedShippingToBuyer: 13000,
            leadTimeHours: 20,
            isFirstHandVerified: false,
            notes: 'Sample sedang dalam pengiriman ke kantor.',
          },
        ],
        selectedQuoteId: 'rq-3',
        competitorReviewNotes:
          'Ulasan bintang 3 sering menyebut plastik mudah retak saat pengiriman tanpa bubble wrap tebal.',
        notes: 'Cocok untuk video demo dapur TikTok 15 detik (before-after meja dapur berantakan).',
        createdAt: daysAgoIso(6, 13),
        updatedAt: daysAgoIso(1, 10),
      },
      {
        id: 'res-seed-3',
        businessId: 'biz-nusantara',
        name: 'Lampu Monitor LED Bar USB Anti-Glare',
        skuDraft: 'RES-LMB-03',
        category: 'Elektronik & Meja Kerja',
        stage: 'MARGIN_CHECK',
        targetChannel: 'Tokopedia',
        competitorMinPrice: 149000,
        competitorMaxPrice: 229000,
        targetSellingPrice: 189000,
        estimatedMonthlySales: 310,
        competitionLevel: 'MEDIUM',
        repeatOrderPotential: 'LOW',
        weightGrams: 490,
        marketplaceFeePercent: 6.5,
        shippingSubsidy: 5000,
        estimatedAdCostPerUnit: 20000,
        estimatedCodRtsPercent: 6,
        supplierQuotes: [
          {
            id: 'rq-4',
            supplierCandidateId: 'supcand-3',
            supplierName: 'Importir Aksesori Mangga Dua',
            city: 'Jakarta Barat',
            originCityId: '151',
            wholesalePrice: 82000,
            moqUnits: 10,
            estimatedShippingToBuyer: 10000,
            leadTimeHours: 24,
            isFirstHandVerified: false,
            notes: 'Masih menunggu konfirmasi video gudang & dukungan resi COD.',
          },
        ],
        selectedQuoteId: 'rq-4',
        competitorReviewNotes:
          'Pembeli menyukai mode 3 warna suhu cahaya, namun mengeluhkan penjepit layar melonggar pada monitor lengkung.',
        notes: 'Cross-sell bagus dengan Stand Laptop Aluminium yang sudah laris.',
        createdAt: daysAgoIso(3, 14),
        updatedAt: daysAgoIso(0, 10),
      },
    ] satisfies ProductResearchItem[],
  };
}
