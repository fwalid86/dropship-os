import {
  computeSandboxRajaOngkirRates,
  findRajaOngkirCityById,
  getBillingWeightKg,
  RAJAONGKIR_CITIES,
  RAJAONGKIR_COURIER_OPTIONS,
  SupportedCourierCode,
} from '../../src/utils/rajaongkir';
import type { RajaOngkirServiceRate } from '../../src/types/domain';

export interface RajaOngkirStatusResponse {
  configured: boolean;
  mode: 'LIVE' | 'SANDBOX';
  accountType: string;
  baseUrl: string;
  supportedCouriers: typeof RAJAONGKIR_COURIER_OPTIONS;
  cityCount: number;
}

export function isRajaOngkirConfigured(): boolean {
  const key = process.env.RAJAONGKIR_API_KEY;
  return Boolean(key && key.trim().length > 8 && key !== 'MY_RAJAONGKIR_API_KEY');
}

export function getRajaOngkirStatus(): RajaOngkirStatusResponse {
  const accountType = (process.env.RAJAONGKIR_ACCOUNT_TYPE || 'starter').toLowerCase();
  const baseUrl =
    accountType === 'pro'
      ? 'https://pro.rajaongkir.com/api'
      : `https://api.rajaongkir.com/${accountType}`;
  return {
    configured: isRajaOngkirConfigured(),
    mode: isRajaOngkirConfigured() ? 'LIVE' : 'SANDBOX',
    accountType,
    baseUrl,
    supportedCouriers: RAJAONGKIR_COURIER_OPTIONS,
    cityCount: RAJAONGKIR_CITIES.length,
  };
}

interface RawRajaOngkirCostEntry {
  service?: string;
  description?: string;
  cost?: Array<{ value?: number; etd?: string; note?: string }>;
}

interface RawRajaOngkirResult {
  code?: string;
  name?: string;
  costs?: RawRajaOngkirCostEntry[];
}

export async function queryRajaOngkirCost(params: {
  originCityId: string;
  destinationCityId: string;
  weightGrams: number;
  courier?: SupportedCourierCode | 'ALL';
}): Promise<{
  ok: boolean;
  mode: 'LIVE' | 'SANDBOX';
  origin: ReturnType<typeof findRajaOngkirCityById>;
  destination: ReturnType<typeof findRajaOngkirCityById>;
  weightGrams: number;
  billingWeightKg: number;
  rates: RajaOngkirServiceRate[];
  note?: string;
}> {
  const origin = findRajaOngkirCityById(params.originCityId) || RAJAONGKIR_CITIES[5];
  const destination =
    findRajaOngkirCityById(params.destinationCityId) || RAJAONGKIR_CITIES[0];
  const weightGrams = Math.max(100, Math.round(params.weightGrams || 500));
  const billingWeightKg = getBillingWeightKg(weightGrams);
  const courierFilter = params.courier || 'ALL';

  const key = process.env.RAJAONGKIR_API_KEY;
  if (isRajaOngkirConfigured() && key) {
    const accountType = (process.env.RAJAONGKIR_ACCOUNT_TYPE || 'starter').toLowerCase();
    const baseUrl =
      accountType === 'pro'
        ? 'https://pro.rajaongkir.com/api'
        : `https://api.rajaongkir.com/${accountType}`;
    const couriersToQuery: SupportedCourierCode[] =
      courierFilter === 'ALL'
        ? accountType === 'starter'
          ? ['jne', 'pos', 'tiki']
          : ['jne', 'sicepat', 'jnt', 'anteraja', 'pos', 'tiki']
        : [courierFilter];

    try {
      const allLiveRates: RajaOngkirServiceRate[] = [];
      for (const code of couriersToQuery) {
        const body = new URLSearchParams({
          origin: origin.cityId,
          destination: destination.cityId,
          weight: String(weightGrams),
          courier: code,
        });
        const resp = await fetch(`${baseUrl}/cost`, {
          method: 'POST',
          headers: {
            key: key.trim(),
            'content-type': 'application/x-www-form-urlencoded',
          },
          body: body.toString(),
        });
        if (!resp.ok) continue;
        const json = (await resp.json()) as {
          rajaongkir?: { results?: RawRajaOngkirResult[] };
        };
        const results = json?.rajaongkir?.results || [];
        for (const res of results) {
          for (const c of res.costs || []) {
            const firstCost = c.cost?.[0];
            if (!firstCost || typeof firstCost.value !== 'number') continue;
            allLiveRates.push({
              courierCode: (res.code?.toLowerCase() as SupportedCourierCode) || code,
              courierName: res.name || code.toUpperCase(),
              service: c.service || 'REG',
              description: c.description || 'Layanan Pengiriman',
              cost: firstCost.value,
              etd: firstCost.etd ? `${firstCost.etd} hari` : '2-4 hari',
            });
          }
        }
      }

      if (allLiveRates.length > 0) {
        return {
          ok: true,
          mode: 'LIVE',
          origin,
          destination,
          weightGrams,
          billingWeightKg,
          rates: allLiveRates,
        };
      }
    } catch (err) {
      console.warn('RajaOngkir live API fallback ke sandbox:', err);
    }
  }

  const sandboxRates = computeSandboxRajaOngkirRates({
    originCityId: origin.cityId,
    destinationCityId: destination.cityId,
    weightGrams,
    courierCode: courierFilter,
  });

  return {
    ok: true,
    mode: 'SANDBOX',
    origin,
    destination,
    weightGrams,
    billingWeightKg,
    rates: sandboxRates,
    note: isRajaOngkirConfigured()
      ? 'Respons API live kosong/timeout — menggunakan tarif referensi sandbox sementara.'
      : 'Mode Sandbox Aktif (set RAJAONGKIR_API_KEY pada .env server untuk tarif live RajaOngkir).',
  };
}
