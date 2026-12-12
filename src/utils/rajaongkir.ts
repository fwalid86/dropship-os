import { Product, RajaOngkirCity, RajaOngkirServiceRate } from '../types/domain';

export const RAJAONGKIR_CITIES: RajaOngkirCity[] = [
  { cityId: '153', cityName: 'Jakarta Selatan', province: 'DKI Jakarta', type: 'Kota', postalCode: '12110' },
  { cityId: '154', cityName: 'Jakarta Timur', province: 'DKI Jakarta', type: 'Kota', postalCode: '13110' },
  { cityId: '151', cityName: 'Jakarta Barat', province: 'DKI Jakarta', type: 'Kota', postalCode: '11110' },
  { cityId: '152', cityName: 'Jakarta Pusat', province: 'DKI Jakarta', type: 'Kota', postalCode: '10110' },
  { cityId: '155', cityName: 'Jakarta Utara', province: 'DKI Jakarta', type: 'Kota', postalCode: '14110' },
  { cityId: '23', cityName: 'Bandung', province: 'Jawa Barat', type: 'Kota', postalCode: '40111' },
  { cityId: '55', cityName: 'Bekasi', province: 'Jawa Barat', type: 'Kota', postalCode: '17111' },
  { cityId: '79', cityName: 'Bogor', province: 'Jawa Barat', type: 'Kota', postalCode: '16111' },
  { cityId: '107', cityName: 'Cimahi', province: 'Jawa Barat', type: 'Kota', postalCode: '40511' },
  { cityId: '108', cityName: 'Cirebon', province: 'Jawa Barat', type: 'Kota', postalCode: '45111' },
  { cityId: '115', cityName: 'Depok', province: 'Jawa Barat', type: 'Kota', postalCode: '16411' },
  { cityId: '469', cityName: 'Tasikmalaya', province: 'Jawa Barat', type: 'Kota', postalCode: '46111' },
  { cityId: '457', cityName: 'Tangerang Selatan', province: 'Banten', type: 'Kota', postalCode: '15310' },
  { cityId: '456', cityName: 'Tangerang', province: 'Banten', type: 'Kota', postalCode: '15111' },
  { cityId: '399', cityName: 'Semarang', province: 'Jawa Tengah', type: 'Kota', postalCode: '50111' },
  { cityId: '445', cityName: 'Solo', province: 'Jawa Tengah', type: 'Kota', postalCode: '57111' },
  { cityId: '41', cityName: 'Purwokerto', province: 'Jawa Tengah', type: 'Kabupaten', postalCode: '53111' },
  { cityId: '501', cityName: 'Yogyakarta', province: 'DI Yogyakarta', type: 'Kota', postalCode: '55111' },
  { cityId: '444', cityName: 'Surabaya', province: 'Jawa Timur', type: 'Kota', postalCode: '60111' },
  { cityId: '409', cityName: 'Sidoarjo', province: 'Jawa Timur', type: 'Kabupaten', postalCode: '61211' },
  { cityId: '256', cityName: 'Malang', province: 'Jawa Timur', type: 'Kota', postalCode: '65111' },
  { cityId: '114', cityName: 'Denpasar', province: 'Bali', type: 'Kota', postalCode: '80111' },
  { cityId: '276', cityName: 'Mataram', province: 'Nusa Tenggara Barat', type: 'Kota', postalCode: '83111' },
  { cityId: '278', cityName: 'Medan', province: 'Sumatera Utara', type: 'Kota', postalCode: '20111' },
  { cityId: '318', cityName: 'Padang', province: 'Sumatera Barat', type: 'Kota', postalCode: '25111' },
  { cityId: '350', cityName: 'Pekanbaru', province: 'Riau', type: 'Kota', postalCode: '28111' },
  { cityId: '48', cityName: 'Batam', province: 'Kepulauan Riau', type: 'Kota', postalCode: '29411' },
  { cityId: '327', cityName: 'Palembang', province: 'Sumatera Selatan', type: 'Kota', postalCode: '30111' },
  { cityId: '21', cityName: 'Lampung', province: 'Lampung', type: 'Kota', postalCode: '35111' },
  { cityId: '365', cityName: 'Pontianak', province: 'Kalimantan Barat', type: 'Kota', postalCode: '78111' },
  { cityId: '36', cityName: 'Banjarmasin', province: 'Kalimantan Selatan', type: 'Kota', postalCode: '70111' },
  { cityId: '19', cityName: 'Balikpapan', province: 'Kalimantan Timur', type: 'Kota', postalCode: '76111' },
  { cityId: '254', cityName: 'Makassar', province: 'Sulawesi Selatan', type: 'Kota', postalCode: '90111' },
  { cityId: '267', cityName: 'Manado', province: 'Sulawesi Utara', type: 'Kota', postalCode: '95111' },
];

export type SupportedCourierCode = 'jne' | 'sicepat' | 'jnt' | 'pos' | 'tiki' | 'anteraja';

export const RAJAONGKIR_COURIER_OPTIONS: Array<{
  code: SupportedCourierCode;
  label: string;
}> = [
  { code: 'jne', label: 'JNE' },
  { code: 'sicepat', label: 'SiCepat' },
  { code: 'jnt', label: 'J&T Express' },
  { code: 'anteraja', label: 'Anteraja' },
  { code: 'pos', label: 'POS Indonesia' },
  { code: 'tiki', label: 'TIKI' },
];

type ZoneKey = 'JABODETABEK' | 'WEST_JAVA' | 'CENTRAL_JAVA' | 'EAST_JAVA' | 'BALI_NTB' | 'SUMATRA' | 'KALIMANTAN' | 'SULAWESI';

function getProvinceZone(province: string): ZoneKey {
  const p = province.toLowerCase();
  if (p.includes('jakarta') || p.includes('banten')) return 'JABODETABEK';
  if (p.includes('jawa barat')) return 'WEST_JAVA';
  if (p.includes('jawa tengah') || p.includes('yogyakarta')) return 'CENTRAL_JAVA';
  if (p.includes('jawa timur')) return 'EAST_JAVA';
  if (p.includes('bali') || p.includes('nusa tenggara')) return 'BALI_NTB';
  if (p.includes('kalimantan')) return 'KALIMANTAN';
  if (p.includes('sulawesi')) return 'SULAWESI';
  return 'SUMATRA';
}

const ZONE_BASE_RATE: Record<ZoneKey, Record<ZoneKey, number>> = {
  JABODETABEK: {
    JABODETABEK: 10000,
    WEST_JAVA: 12000,
    CENTRAL_JAVA: 18000,
    EAST_JAVA: 20000,
    BALI_NTB: 26000,
    SUMATRA: 27000,
    KALIMANTAN: 34000,
    SULAWESI: 38000,
  },
  WEST_JAVA: {
    JABODETABEK: 12000,
    WEST_JAVA: 10000,
    CENTRAL_JAVA: 16000,
    EAST_JAVA: 19000,
    BALI_NTB: 25000,
    SUMATRA: 28000,
    KALIMANTAN: 35000,
    SULAWESI: 39000,
  },
  CENTRAL_JAVA: {
    JABODETABEK: 18000,
    WEST_JAVA: 16000,
    CENTRAL_JAVA: 10000,
    EAST_JAVA: 14000,
    BALI_NTB: 21000,
    SUMATRA: 30000,
    KALIMANTAN: 33000,
    SULAWESI: 36000,
  },
  EAST_JAVA: {
    JABODETABEK: 20000,
    WEST_JAVA: 19000,
    CENTRAL_JAVA: 14000,
    EAST_JAVA: 10000,
    BALI_NTB: 16000,
    SUMATRA: 32000,
    KALIMANTAN: 29000,
    SULAWESI: 31000,
  },
  BALI_NTB: {
    JABODETABEK: 26000,
    WEST_JAVA: 25000,
    CENTRAL_JAVA: 21000,
    EAST_JAVA: 16000,
    BALI_NTB: 12000,
    SUMATRA: 38000,
    KALIMANTAN: 35000,
    SULAWESI: 32000,
  },
  SUMATRA: {
    JABODETABEK: 27000,
    WEST_JAVA: 28000,
    CENTRAL_JAVA: 30000,
    EAST_JAVA: 32000,
    BALI_NTB: 38000,
    SUMATRA: 18000,
    KALIMANTAN: 40000,
    SULAWESI: 44000,
  },
  KALIMANTAN: {
    JABODETABEK: 34000,
    WEST_JAVA: 35000,
    CENTRAL_JAVA: 33000,
    EAST_JAVA: 29000,
    BALI_NTB: 35000,
    SUMATRA: 40000,
    KALIMANTAN: 18000,
    SULAWESI: 33000,
  },
  SULAWESI: {
    JABODETABEK: 38000,
    WEST_JAVA: 39000,
    CENTRAL_JAVA: 36000,
    EAST_JAVA: 31000,
    BALI_NTB: 32000,
    SUMATRA: 44000,
    KALIMANTAN: 33000,
    SULAWESI: 18000,
  },
};

export function findRajaOngkirCityById(cityId: string): RajaOngkirCity | undefined {
  return RAJAONGKIR_CITIES.find((c) => c.cityId === cityId);
}

export function findRajaOngkirCity(cityOrAddress: string): RajaOngkirCity {
  const normalized = (cityOrAddress || '').toLowerCase();
  // Match longest city name first so "Jakarta Selatan" matches before "Jakarta"
  const sorted = [...RAJAONGKIR_CITIES].sort(
    (a, b) => b.cityName.length - a.cityName.length
  );
  const direct = sorted.find((c) => normalized.includes(c.cityName.toLowerCase()));
  if (direct) return direct;

  if (normalized.includes('surakarta')) {
    return RAJAONGKIR_CITIES.find((c) => c.cityName === 'Solo')!;
  }
  if (normalized.includes('jogja')) {
    return RAJAONGKIR_CITIES.find((c) => c.cityName === 'Yogyakarta')!;
  }
  if (normalized.includes('bantul') || normalized.includes('sleman')) {
    return RAJAONGKIR_CITIES.find((c) => c.cityName === 'Yogyakarta')!;
  }
  if (normalized.includes('bandar lampung')) {
    return RAJAONGKIR_CITIES.find((c) => c.cityName === 'Lampung')!;
  }
  if (normalized.includes('jakarta')) {
    return RAJAONGKIR_CITIES[0];
  }
  return RAJAONGKIR_CITIES[0];
}

export function calculateOrderWeightGrams(
  items: Array<{ productId: string; quantity: number }>,
  products: Product[]
): number {
  const productMap = new Map(products.map((p) => [p.id, p]));
  const raw = items.reduce((sum, item) => {
    const prod = productMap.get(item.productId);
    const unitWeight = prod?.weightGrams && prod.weightGrams > 0 ? prod.weightGrams : 350;
    return sum + unitWeight * Math.max(1, item.quantity);
  }, 0);
  return Math.max(200, raw);
}

export function getBillingWeightKg(weightGrams: number): number {
  const safeGrams = Math.max(100, weightGrams);
  return Math.max(1, Math.ceil(safeGrams / 1000));
}

export function inferCourierCodeFromProvider(providerName: string): SupportedCourierCode {
  const lower = (providerName || '').toLowerCase();
  if (lower.includes('sicepat')) return 'sicepat';
  if (lower.includes('j&t') || lower.includes('jnt')) return 'jnt';
  if (lower.includes('anteraja')) return 'anteraja';
  if (lower.includes('pos')) return 'pos';
  if (lower.includes('tiki')) return 'tiki';
  return 'jne';
}

export function computeSandboxRajaOngkirRates(params: {
  originCityId: string;
  destinationCityId: string;
  weightGrams: number;
  courierCode?: SupportedCourierCode | 'ALL';
}): RajaOngkirServiceRate[] {
  const origin = findRajaOngkirCityById(params.originCityId) || RAJAONGKIR_CITIES[5];
  const dest = findRajaOngkirCityById(params.destinationCityId) || RAJAONGKIR_CITIES[0];
  const originZone = getProvinceZone(origin.province);
  const destZone = getProvinceZone(dest.province);
  const basePerKg =
    origin.cityId === dest.cityId ? 9000 : ZONE_BASE_RATE[originZone][destZone];
  const kg = getBillingWeightKg(params.weightGrams);
  const weightCost = basePerKg * kg;
  const sameIsland =
    originZone === destZone ||
    (['JABODETABEK', 'WEST_JAVA', 'CENTRAL_JAVA', 'EAST_JAVA'].includes(originZone) &&
      ['JABODETABEK', 'WEST_JAVA', 'CENTRAL_JAVA', 'EAST_JAVA'].includes(destZone));

  const allRates: RajaOngkirServiceRate[] = [
    {
      courierCode: 'jne',
      courierName: 'JNE',
      service: 'REG',
      description: 'Layanan Reguler',
      cost: Math.round(weightCost / 1000) * 1000,
      etd: origin.cityId === dest.cityId ? '1-2 hari' : sameIsland ? '2-3 hari' : '3-5 hari',
    },
    {
      courierCode: 'jne',
      courierName: 'JNE',
      service: 'YES',
      description: 'Yakin Esok Sampai',
      cost: Math.round((weightCost * 1.55) / 1000) * 1000,
      etd: '1-1 hari',
    },
    {
      courierCode: 'jne',
      courierName: 'JNE',
      service: 'OKE',
      description: 'Ongkos Kirim Ekonomis',
      cost: Math.round((weightCost * 0.85) / 1000) * 1000,
      etd: sameIsland ? '3-5 hari' : '5-7 hari',
    },
    {
      courierCode: 'sicepat',
      courierName: 'SiCepat',
      service: 'REG',
      description: 'Layanan Reguler',
      cost: Math.round((weightCost * 0.95) / 1000) * 1000,
      etd: sameIsland ? '1-2 hari' : '2-4 hari',
    },
    {
      courierCode: 'sicepat',
      courierName: 'SiCepat',
      service: 'BEST',
      description: 'Besok Sampai Tujuan',
      cost: Math.round((weightCost * 1.45) / 1000) * 1000,
      etd: '1 hari',
    },
    {
      courierCode: 'jnt',
      courierName: 'J&T Express',
      service: 'EZ',
      description: 'Reguler Express',
      cost: Math.round(weightCost / 1000) * 1000,
      etd: sameIsland ? '2-3 hari' : '3-5 hari',
    },
    {
      courierCode: 'anteraja',
      courierName: 'Anteraja',
      service: 'REG',
      description: 'Reguler',
      cost: Math.round((weightCost * 0.92) / 1000) * 1000,
      etd: sameIsland ? '2-3 hari' : '3-6 hari',
    },
    {
      courierCode: 'pos',
      courierName: 'POS Indonesia',
      service: 'Pos Reguler',
      description: 'Paket Kilat Khusus',
      cost: Math.round((weightCost * 0.9) / 1000) * 1000,
      etd: sameIsland ? '2-4 hari' : '4-7 hari',
    },
    {
      courierCode: 'tiki',
      courierName: 'TIKI',
      service: 'REG',
      description: 'Reguler Service',
      cost: Math.round((weightCost * 1.05) / 1000) * 1000,
      etd: sameIsland ? '2-3 hari' : '3-5 hari',
    },
  ];

  if (!params.courierCode || params.courierCode === 'ALL') {
    return allRates;
  }
  return allRates.filter((r) => r.courierCode === params.courierCode);
}

export function evaluateShippingFeeMarginGap(chargedFee: number, estimatedActualCost: number) {
  const diff = chargedFee - estimatedActualCost;
  const isUndercharged = diff < 0;
  return {
    diff,
    isUndercharged,
    shortfallAmount: isUndercharged ? Math.abs(diff) : 0,
    statusLabel: isUndercharged
      ? `Selisih tekor ${Math.abs(diff).toLocaleString('id-ID')}`
      : diff === 0
        ? 'Pas sesuai tarif'
        : `Surplus +${diff.toLocaleString('id-ID')}`,
  };
}
