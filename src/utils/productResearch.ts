import {
  FirstHandChecklist,
  ProductResearchItem,
  ResearchSupplierQuote,
  SupplierCandidate,
} from '../types/domain';
import { calculateUnitEconomics } from './businessLogic';

export const DEFAULT_FIRST_HAND_CHECKLIST: FirstHandChecklist = {
  hasTieredWholesalePrice: false,
  locatedInProductionHub: false,
  providesOriginalWarehouseMedia: false,
  supportsAutoAwbAndCod: false,
  fastResponseUnder2h: false,
  verifiedSampleQuality: false,
};

export const FIRST_HAND_CHECKLIST_META: Array<{
  key: keyof FirstHandChecklist;
  label: string;
  description: string;
  weight: number;
}> = [
  {
    key: 'hasTieredWholesalePrice',
    label: 'Harga Grosir Bertingkat & MOQ Jelas',
    description: 'Punya skema harga grosir (tier 12 / 50 / 100 pcs), bukan harga eceran markup.',
    weight: 20,
  },
  {
    key: 'locatedInProductionHub',
    label: 'Lokasi di Sentra Produksi / Gudang Utama',
    description: 'Berada di hub industri/impor (Bandung, Jakarta Barat, Solo, Surabaya, Tangerang).',
    weight: 15,
  },
  {
    key: 'providesOriginalWarehouseMedia',
    label: 'Foto & Video Stok Gudang Asli',
    description: 'Bisa kirim foto/video real stock atau proses produksi, bukan ambil dari toko lain.',
    weight: 20,
  },
  {
    key: 'supportsAutoAwbAndCod',
    label: 'Support Resi Otomatis & COD Marketplace',
    description: 'Mau proses resi PDF otomatis Shopee/TikTok/Tokopedia & pengiriman COD.',
    weight: 15,
  },
  {
    key: 'fastResponseUnder2h',
    label: 'Respon Admin Cepat (< 2 Jam)',
    description: 'Admin gudang responsif saat cek stok harian & kirim resi.',
    weight: 15,
  },
  {
    key: 'verifiedSampleQuality',
    label: 'Sample Fisik Lolos Uji Kualitas',
    description: 'Sudah tes order 1-2 pcs; kualitas barang, kemasan, dan kecepatan kirim sesuai klaim.',
    weight: 15,
  },
];

export type FirstHandVerdict = 'TANGAN_PERTAMA_KUAT' | 'PERLU_VERIFIKASI' | 'INDIKASI_MAKELAR';

export function calculateFirstHandScore(checklist: FirstHandChecklist): {
  score: number;
  completedCount: number;
  totalCount: number;
  verdict: FirstHandVerdict;
  label: string;
} {
  let score = 0;
  let completedCount = 0;
  for (const item of FIRST_HAND_CHECKLIST_META) {
    if (checklist[item.key]) {
      score += item.weight;
      completedCount += 1;
    }
  }
  const verdict: FirstHandVerdict =
    score >= 75
      ? 'TANGAN_PERTAMA_KUAT'
      : score >= 45
        ? 'PERLU_VERIFIKASI'
        : 'INDIKASI_MAKELAR';
  const label =
    verdict === 'TANGAN_PERTAMA_KUAT'
      ? 'Tangan Pertama Tervalidasi'
      : verdict === 'PERLU_VERIFIKASI'
        ? 'Perlu Cek Lanjutan'
        : 'Risiko Reseller / Makelar';

  return {
    score,
    completedCount,
    totalCount: FIRST_HAND_CHECKLIST_META.length,
    verdict,
    label,
  };
}

export function getActiveResearchQuote(
  item: ProductResearchItem
): ResearchSupplierQuote | null {
  if (!item.supplierQuotes || item.supplierQuotes.length === 0) return null;
  if (item.selectedQuoteId) {
    const found = item.supplierQuotes.find((q) => q.id === item.selectedQuoteId);
    if (found) return found;
  }
  return [...item.supplierQuotes].sort(
    (a, b) =>
      a.wholesalePrice +
      a.estimatedShippingToBuyer -
      (b.wholesalePrice + b.estimatedShippingToBuyer)
  )[0];
}

export interface ProductResearchEvaluation {
  activeQuote: ResearchSupplierQuote | null;
  wholesaleCost: number;
  landedCostEstimate: number;
  grossProfitPerUnit: number;
  codRtsReservePerUnit: number;
  netProfitPerUnit: number;
  netMarginPercent: number;
  breakEvenCpa: number;
  winningScore: number;
  verdict: 'WINNING_POTENTIAL' | 'LAYAK_TES' | 'RISIKO_TINGGI';
  verdictLabel: string;
  highlights: string[];
  warnings: string[];
}

export function evaluateProductResearchScore(
  item: ProductResearchItem
): ProductResearchEvaluation {
  const activeQuote = getActiveResearchQuote(item);
  const wholesaleCost = activeQuote?.wholesalePrice ?? 0;
  const shippingToBuyer = activeQuote?.estimatedShippingToBuyer ?? 0;
  const landedCostEstimate = wholesaleCost + shippingToBuyer;

  const econ = calculateUnitEconomics({
    sellingPrice: item.targetSellingPrice,
    purchaseCost: wholesaleCost,
    marketplaceFeePercent: item.marketplaceFeePercent,
    shippingSubsidy: item.shippingSubsidy,
    adCostPerUnit: item.estimatedAdCostPerUnit,
  });

  // Expected COD RTS cost reserve per unit (avg ~35% of order value lost on shipping/handling when RTS)
  const codRtsReservePerUnit = Math.round(
    item.targetSellingPrice * (Math.max(0, item.estimatedCodRtsPercent) / 100) * 0.35
  );
  const netProfitPerUnit = Math.round(econ.estimatedNetProfitPerUnit - codRtsReservePerUnit);
  const netMarginPercent =
    item.targetSellingPrice > 0
      ? Number(((netProfitPerUnit / item.targetSellingPrice) * 100).toFixed(1))
      : 0;
  const breakEvenCpa = Math.max(
    0,
    Math.round(
      item.targetSellingPrice -
        wholesaleCost -
        econ.marketplaceFeeAmount -
        item.shippingSubsidy -
        codRtsReservePerUnit
    )
  );

  // Weighted Winning Score (0 - 100)
  // 1. Margin (35 pts)
  const marginPts =
    netMarginPercent >= 25
      ? 35
      : netMarginPercent >= 18
        ? 28
        : netMarginPercent >= 12
          ? 20
          : netMarginPercent >= 5
            ? 10
            : 0;

  // 2. Demand (20 pts)
  const demandPts =
    item.estimatedMonthlySales >= 500
      ? 20
      : item.estimatedMonthlySales >= 200
        ? 15
        : item.estimatedMonthlySales >= 60
          ? 10
          : 5;

  // 3. Competition (15 pts)
  const compPts =
    item.competitionLevel === 'LOW' ? 15 : item.competitionLevel === 'MEDIUM' ? 10 : 4;

  // 4. Logistics & Weight efficiency (15 pts)
  const weightPts =
    item.weightGrams <= 500
      ? 15
      : item.weightGrams <= 1000
        ? 12
        : item.weightGrams <= 2000
          ? 8
          : 4;

  // 5. Repeat order & First-hand supplier readiness (15 pts)
  const repeatPts =
    item.repeatOrderPotential === 'HIGH'
      ? 8
      : item.repeatOrderPotential === 'MEDIUM'
        ? 5
        : 2;
  const supplierPts = activeQuote
    ? activeQuote.isFirstHandVerified
      ? 7
      : 4
    : 0;

  const winningScore = Math.min(
    100,
    marginPts + demandPts + compPts + weightPts + repeatPts + supplierPts
  );

  const highlights: string[] = [];
  const warnings: string[] = [];

  if (netMarginPercent >= 20) {
    highlights.push(`Margin bersih sehat (${netMarginPercent}% / Rp ${netProfitPerUnit.toLocaleString('id-ID')} per unit).`);
  } else if (netProfitPerUnit <= 0) {
    warnings.push('Laba bersih estimasi masih minus/impas setelah biaya iklan, fee, dan cadangan RTS.');
  } else if (netMarginPercent < 12) {
    warnings.push(`Margin bersih tipis (${netMarginPercent}%). Rawan boncos jika biaya iklan naik.`);
  }

  if (item.estimatedMonthlySales >= 200) {
    highlights.push(`Permintaan pasar kuat (~${item.estimatedMonthlySales} terjual/bulan).`);
  }
  if (activeQuote?.isFirstHandVerified) {
    highlights.push(`Supplier "${activeQuote.supplierName}" sudah terverifikasi tangan pertama.`);
  } else if (!activeQuote) {
    warnings.push('Belum ada penawaran harga dari kandidat supplier.');
  } else {
    warnings.push('Kandidat supplier belum terverifikasi sebagai tangan pertama.');
  }

  if (item.weightGrams > 1500 && item.targetSellingPrice < 100000) {
    warnings.push('Berat > 1.5 kg dengan harga jual rendah berisiko memakan ongkir.');
  }
  if (
    item.competitorMaxPrice > 0 &&
    item.targetSellingPrice > item.competitorMaxPrice
  ) {
    warnings.push('Harga jual target lebih tinggi dari harga tertinggi kompetitor pasar.');
  }

  const verdict: ProductResearchEvaluation['verdict'] =
    netProfitPerUnit > 0 && winningScore >= 72
      ? 'WINNING_POTENTIAL'
      : netProfitPerUnit > 0 && winningScore >= 50
        ? 'LAYAK_TES'
        : 'RISIKO_TINGGI';

  const verdictLabel =
    verdict === 'WINNING_POTENTIAL'
      ? 'Potensi Winning Tinggi'
      : verdict === 'LAYAK_TES'
        ? 'Layak Uji Sample / Iklan'
        : 'Risiko Tinggi / Margin Tipis';

  return {
    activeQuote,
    wholesaleCost,
    landedCostEstimate,
    grossProfitPerUnit: Math.round(econ.grossProfitPerUnit),
    codRtsReservePerUnit,
    netProfitPerUnit,
    netMarginPercent,
    breakEvenCpa,
    winningScore,
    verdict,
    verdictLabel,
    highlights,
    warnings,
  };
}

export type SupplierOutreachTemplateType =
  | 'CEK_TANGAN_PERTAMA'
  | 'TANYA_RESI_COD'
  | 'ORDER_SAMPLE';

export function buildSupplierOutreachMessage(params: {
  template: SupplierOutreachTemplateType;
  businessName: string;
  candidate: Pick<SupplierCandidate, 'name' | 'contactPerson' | 'city'>;
  productName?: string;
}): string {
  const contact = params.candidate.contactPerson || params.candidate.name;
  const prodLabel = params.productName ? ` produk *${params.productName}*` : '';

  if (params.template === 'CEK_TANGAN_PERTAMA') {
    return (
      `Halo Kak ${contact} (${params.candidate.name}), kami dari *${params.businessName}*.\n` +
      `Kami sedang mencari supplier tangan pertama untuk kerja sama dropship & grosir${prodLabel}.\n` +
      `Boleh minta info:\n` +
      `1. Daftar harga grosir bertingkat / MOQ?\n` +
      `2. Apakah lokasi pengiriman langsung dari gudang ${params.candidate.city}?\n` +
      `3. Boleh kirim foto/video stok asli gudangnya ya Kak? Terima kasih.`
    );
  }

  if (params.template === 'TANYA_RESI_COD') {
    return (
      `Halo Kak ${contact} (${params.candidate.name}), izin tanya untuk operasional dropship dari *${params.businessName}*:\n` +
      `1. Apakah bisa proses *resi otomatis* (PDF label dari Shopee/TikTok/Tokopedia) dan mendukung pesanan *COD*?\n` +
      `2. Jam cut-off kirim paket hari yang sama jam berapa ya Kak?\n` +
      `Terima kasih sebelumnya.`
    );
  }

  return (
    `Halo Kak ${contact} (${params.candidate.name}), kami dari *${params.businessName}* ingin melakukan *order sample*${prodLabel || ' 1-2 pcs'} untuk uji kualitas & kecepatan pengiriman dari ${params.candidate.city}.\n` +
    `Apakah stoknya ready hari ini dan bagaimana garansi jika ada barang cacat/kurang? Mohon infonya ya Kak.`
  );
}

export interface CsvResearchImportResult {
  items: Omit<ProductResearchItem, 'id' | 'businessId' | 'createdAt' | 'updatedAt'>[];
  candidatesToCreate: Omit<
    SupplierCandidate,
    'id' | 'businessId' | 'createdAt' | 'updatedAt'
  >[];
  skippedRows: number;
}

function splitCsvLine(line: string): string[] {
  const result: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === ',' && !inQuotes) {
      result.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  result.push(cur.trim());
  return result;
}

export function parseResearchCsvImport(
  csvText: string,
  existingCandidateNames: string[] = []
): CsvResearchImportResult {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) {
    return { items: [], candidatesToCreate: [], skippedRows: 0 };
  }

  const knownSuppliers = new Set(existingCandidateNames.map((n) => n.trim().toLowerCase()));
  const items: CsvResearchImportResult['items'] = [];
  const candidatesToCreate: CsvResearchImportResult['candidatesToCreate'] = [];
  let skippedRows = 0;

  const firstCols = splitCsvLine(lines[0]).map((c) => c.toLowerCase());
  const hasHeader =
    firstCols[0]?.includes('nama') ||
    firstCols[0]?.includes('product') ||
    firstCols[1]?.includes('kategori');

  const startIndex = hasHeader ? 1 : 0;

  for (let i = startIndex; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]);
    const name = cols[0] || '';
    if (!name) {
      skippedRows += 1;
      continue;
    }

    const category = cols[1] || 'Produk Umum';
    const targetSellingPrice = Math.max(0, Number(cols[2]) || 0);
    const wholesalePrice = Math.max(0, Number(cols[3]) || 0);
    const weightGrams = Math.max(50, Number(cols[4]) || 400);
    const estimatedMonthlySales = Math.max(0, Number(cols[5]) || 100);
    const compRaw = (cols[6] || 'MEDIUM').toUpperCase();
    const competitionLevel: ProductResearchItem['competitionLevel'] =
      compRaw === 'LOW' || compRaw === 'RENDAH'
        ? 'LOW'
        : compRaw === 'HIGH' || compRaw === 'TINGGI'
          ? 'HIGH'
          : 'MEDIUM';
    const supplierName = cols[7] || 'Kandidat Supplier Impor';
    const supplierCity = cols[8] || 'Jakarta';
    const supplierWa = cols[9] || '';

    if (targetSellingPrice <= 0) {
      skippedRows += 1;
      continue;
    }

    const quoteId = `quote-imp-${Date.now()}-${i}`;
    items.push({
      name,
      skuDraft: `RES-${String(i + 1).padStart(3, '0')}`,
      category,
      stage: 'MARGIN_CHECK',
      targetChannel: 'Shopee',
      competitorMinPrice: Math.round(targetSellingPrice * 0.85),
      competitorMaxPrice: Math.round(targetSellingPrice * 1.2),
      targetSellingPrice,
      estimatedMonthlySales,
      competitionLevel,
      repeatOrderPotential: 'MEDIUM',
      weightGrams,
      marketplaceFeePercent: 6.5,
      shippingSubsidy: 5000,
      estimatedAdCostPerUnit: Math.round(targetSellingPrice * 0.1),
      estimatedCodRtsPercent: 8,
      supplierQuotes:
        wholesalePrice > 0
          ? [
              {
                id: quoteId,
                supplierName,
                city: supplierCity,
                wholesalePrice,
                moqUnits: 12,
                estimatedShippingToBuyer: 12000,
                leadTimeHours: 24,
                isFirstHandVerified: false,
                notes: 'Diimpor dari CSV riset',
              },
            ]
          : [],
      selectedQuoteId: wholesalePrice > 0 ? quoteId : undefined,
      competitorReviewNotes: '',
      notes: 'Hasil impor CSV riset produk.',
    });

    const supKey = supplierName.trim().toLowerCase();
    if (supplierName && !knownSuppliers.has(supKey)) {
      knownSuppliers.add(supKey);
      candidatesToCreate.push({
        name: supplierName,
        businessName: supplierName,
        contactPerson: 'Admin Grosir',
        whatsapp: supplierWa || '6281200000000',
        city: supplierCity,
        category,
        sourcingSource: 'Marketplace Grosir',
        stage: 'LEAD',
        moqUnits: 12,
        wholesalePriceNote:
          wholesalePrice > 0
            ? `Estimasi modal Rp ${wholesalePrice.toLocaleString('id-ID')}/pcs`
            : 'Perlu minta pricelist grosir',
        avgLeadTimeHours: 24,
        checklist: { ...DEFAULT_FIRST_HAND_CHECKLIST },
        notes: `Ditemukan saat impor riset produk "${name}".`,
      });
    }
  }

  return { items, candidatesToCreate, skippedRows };
}
