import { Business, SalesChannel } from '../types/domain';

export interface BusinessUnitInput {
  name: string;
  legalName?: string;
  city: string;
  taxRatePercent: number;
  defaultAdAllocationPercent: number;
}

export interface BusinessUnitValidationErrors {
  name?: string;
  city?: string;
  taxRatePercent?: string;
  defaultAdAllocationPercent?: string;
}

export function validateBusinessUnitInput(
  input: BusinessUnitInput,
  existingBusinesses: Business[]
): BusinessUnitValidationErrors {
  const errors: BusinessUnitValidationErrors = {};
  const trimmedName = input.name.trim();
  const trimmedCity = input.city.trim();

  if (trimmedName.length < 2) {
    errors.name = 'Nama unit bisnis minimal 2 karakter.';
  } else if (
    existingBusinesses.some((b) => b.name.trim().toLowerCase() === trimmedName.toLowerCase())
  ) {
    errors.name = 'Nama unit bisnis sudah terdaftar.';
  }

  if (trimmedCity.length < 2) {
    errors.city = 'Kota operasional minimal 2 karakter.';
  }

  if (!Number.isFinite(input.taxRatePercent) || input.taxRatePercent < 0 || input.taxRatePercent > 100) {
    errors.taxRatePercent = 'Tarif pajak harus antara 0% hingga 100%.';
  }

  if (
    !Number.isFinite(input.defaultAdAllocationPercent) ||
    input.defaultAdAllocationPercent < 0 ||
    input.defaultAdAllocationPercent > 100
  ) {
    errors.defaultAdAllocationPercent = 'Alokasi iklan harus antara 0% hingga 100%.';
  }

  return errors;
}

export function generateBusinessSlugId(name: string, existingBusinesses: Business[]): string {
  const baseSlug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24);
  const prefix = `biz-${baseSlug || 'unit'}`;
  const existingIds = new Set(existingBusinesses.map((b) => b.id));
  if (!existingIds.has(prefix)) return prefix;

  let counter = 2;
  while (existingIds.has(`${prefix}-${counter}`)) {
    counter += 1;
  }
  return `${prefix}-${counter}`;
}

export function buildNewBusinessUnit(
  input: BusinessUnitInput,
  existingBusinesses: Business[],
  nowIso: string = new Date().toISOString()
): Business {
  const trimmedName = input.name.trim();
  const trimmedLegal = (input.legalName || '').trim();

  return {
    id: generateBusinessSlugId(trimmedName, existingBusinesses),
    name: trimmedName,
    legalName: trimmedLegal || trimmedName,
    city: input.city.trim(),
    currency: 'IDR',
    timezone: 'Asia/Jakarta',
    locale: 'id-ID',
    taxRatePercent: Number(input.taxRatePercent),
    defaultAdAllocationPercent: Number(input.defaultAdAllocationPercent),
    createdAt: nowIso,
  };
}

export function buildStarterChannelsForBusiness(
  business: Business,
  nowIso: string = new Date().toISOString()
): SalesChannel[] {
  const slugHandle = business.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')
    .slice(0, 18) || 'tokobaru';

  return [
    {
      id: `ch-${business.id}-shopee`,
      businessId: business.id,
      type: 'Shopee',
      channelName: 'Shopee Seller',
      storeName: `${business.name} Official`,
      connectionStatus: 'NEEDS_CREDENTIALS',
      commissionPercent: 6.5,
      adminFeeFlat: 1250,
      lastSyncAt: null,
      storeUrl: `https://shopee.co.id/${slugHandle}`,
      notes: 'Siap ditautkan ke Shopee Open Platform untuk sinkronisasi pesanan otomatis.',
    },
    {
      id: `ch-${business.id}-tokopedia`,
      businessId: business.id,
      type: 'Tokopedia',
      channelName: 'Tokopedia Merchant',
      storeName: `${business.name} Store`,
      connectionStatus: 'NEEDS_CREDENTIALS',
      commissionPercent: 5.5,
      adminFeeFlat: 1000,
      lastSyncAt: null,
      storeUrl: `https://tokopedia.com/${slugHandle}`,
      notes: 'Siap dihubungkan via OAuth Tokopedia Seller API.',
    },
    {
      id: `ch-${business.id}-tiktok`,
      businessId: business.id,
      type: 'TikTok Shop',
      channelName: 'TikTok Shop ID',
      storeName: `@${slugHandle}`,
      connectionStatus: 'NEEDS_CREDENTIALS',
      commissionPercent: 7.0,
      adminFeeFlat: 1500,
      lastSyncAt: null,
      storeUrl: `https://shop.tiktok.com/${slugHandle}`,
      notes: 'Masukkan Partner Key TikTok Shop untuk mengaktifkan sinkronisasi live.',
    },
    {
      id: `ch-${business.id}-web`,
      businessId: business.id,
      type: 'Website',
      channelName: 'Webstore Langsung',
      storeName: `${slugHandle}.id`,
      connectionStatus: 'DEMO_CONNECTED',
      commissionPercent: 1.5,
      adminFeeFlat: 2500,
      lastSyncAt: nowIso,
      storeUrl: `https://${slugHandle}.id`,
      notes: 'Kanal webstore siap mencatat pesanan langsung dengan estimasi biaya gateway 1.5%.',
    },
    {
      id: `ch-${business.id}-wa`,
      businessId: business.id,
      type: 'WhatsApp',
      channelName: 'WhatsApp Business',
      storeName: `CS ${business.name}`,
      connectionStatus: 'NEEDS_CREDENTIALS',
      commissionPercent: 0,
      adminFeeFlat: 0,
      lastSyncAt: null,
      storeUrl: '',
      notes: 'Hubungkan WhatsApp Cloud API atau Wablas untuk pesanan chat.',
    },
    {
      id: `ch-${business.id}-manual`,
      businessId: business.id,
      type: 'Manual Sales',
      channelName: 'Penjualan Manual / B2B',
      storeName: 'Invoice Direct',
      connectionStatus: 'DEMO_CONNECTED',
      commissionPercent: 0,
      adminFeeFlat: 0,
      lastSyncAt: nowIso,
      storeUrl: '',
      notes: 'Aktif untuk pencatatan pesanan manual, reseller, dan B2B.',
    },
  ];
}
