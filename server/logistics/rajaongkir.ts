import {
  computeSandboxRajaOngkirRates,
  findRajaOngkirCityById,
  getBillingWeightKg,
  RAJAONGKIR_CITIES,
  RAJAONGKIR_COURIER_OPTIONS,
  SupportedCourierCode,
} from '../../src/utils/rajaongkir';
import type {
  RajaOngkirServiceRate,
  WaybillCheckpoint,
  WaybillTrackingResult,
} from '../../src/types/domain';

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

function classifyWaybillText(text: string): WaybillTrackingResult['status'] {
  const upper = text.toUpperCase();
  if (
    upper.includes('RETURN') ||
    upper.includes('RTS') ||
    upper.includes('GAGAL KIRIM') ||
    upper.includes('DITOLAK') ||
    upper.includes('KEMBALI KE PENGIRIM')
  ) {
    return 'FAILED';
  }
  if (
    upper.includes('HOLD') ||
    upper.includes('TUNDA') ||
    upper.includes('PENERIMA TIDAK DI TEMPAT') ||
    upper.includes('RESCHEDULE')
  ) {
    return 'COD_HOLD';
  }
  if (upper.includes('DELIVERED') || upper.includes('TERKIRIM') || upper.includes('DITERIMA')) {
    return 'DELIVERED';
  }
  return 'IN_TRANSIT';
}

export async function queryRajaOngkirWaybill(params: {
  waybill: string;
  courier?: string;
}): Promise<WaybillTrackingResult> {
  const waybill = (params.waybill || '').trim().toUpperCase();
  const rawCourier = (params.courier || 'jne').trim().toLowerCase();
  const courierCode = rawCourier.includes('sicepat')
    ? 'sicepat'
    : rawCourier.includes('j&t') || rawCourier.includes('jnt')
      ? 'jnt'
      : rawCourier.includes('anteraja')
        ? 'anteraja'
        : rawCourier.includes('pos')
          ? 'pos'
          : rawCourier.includes('tiki')
            ? 'tiki'
            : 'jne';
  const courierLabel =
    RAJAONGKIR_COURIER_OPTIONS.find((c) => c.code === courierCode)?.label ||
    courierCode.toUpperCase();

  const key = process.env.RAJAONGKIR_API_KEY;
  const accountType = (process.env.RAJAONGKIR_ACCOUNT_TYPE || 'starter').toLowerCase();

  if (isRajaOngkirConfigured() && key && accountType === 'pro' && waybill) {
    try {
      const body = new URLSearchParams({ waybill, courier: courierCode });
      const resp = await fetch('https://pro.rajaongkir.com/api/waybill', {
        method: 'POST',
        headers: {
          key: key.trim(),
          'content-type': 'application/x-www-form-urlencoded',
        },
        body: body.toString(),
      });
      if (resp.ok) {
        const json = (await resp.json()) as {
          rajaongkir?: {
            result?: {
              delivered?: boolean;
              summary?: { status?: string; courier_name?: string };
              manifest?: Array<{
                manifest_date?: string;
                manifest_time?: string;
                manifest_description?: string;
                city_name?: string;
              }>;
            };
          };
        };
        const res = json?.rajaongkir?.result;
        if (res) {
          const checkpoints: WaybillCheckpoint[] = (res.manifest || []).map((m) => ({
            date: `${m.manifest_date || ''} ${m.manifest_time || ''}`.trim(),
            description: m.manifest_description || 'Pembaruan manifest kurir',
            city: m.city_name || '-',
          }));
          const combined = `${res.summary?.status || ''} ${checkpoints.map((c) => c.description).join(' ')}`;
          const status = res.delivered ? 'DELIVERED' : classifyWaybillText(combined);
          return {
            ok: true,
            mode: 'LIVE',
            waybill,
            courier: courierCode,
            courierName: res.summary?.courier_name || courierLabel,
            status,
            summary:
              status === 'DELIVERED'
                ? 'Paket telah diterima oleh pembeli.'
                : status === 'FAILED'
                  ? 'Terdeteksi kegagalan kirim / proses retur (RTS) oleh kurir.'
                  : status === 'COD_HOLD'
                    ? 'Paket COD tertahan di hub / menunggu penjadwalan ulang kurir.'
                    : 'Paket sedang dalam perjalanan menuju alamat pembeli.',
            deliveredAt: status === 'DELIVERED' ? new Date().toISOString() : null,
            codRiskAlert: status === 'FAILED' || status === 'COD_HOLD',
            checkpoints,
          };
        }
      }
    } catch (err) {
      console.warn('RajaOngkir Pro waybill fallback ke sandbox:', err);
    }
  }

  // Deterministic realistic manifest simulation when Pro API key is not configured
  const now = new Date();
  const stamp = (hoursAgo: number) =>
    new Date(now.getTime() - hoursAgo * 3600000).toISOString().slice(0, 16).replace('T', ' ');

  if (/(RTS|FAIL|RETUR|TOLAK)/.test(waybill)) {
    return {
      ok: true,
      mode: 'SANDBOX',
      waybill,
      courier: courierCode,
      courierName: courierLabel,
      status: 'FAILED',
      summary: 'Peringatan Dini RTS: Kurir gagal antar (penerima menolak/tidak berada di tempat, proses retur ke pengirim).',
      codRiskAlert: true,
      deliveredAt: null,
      checkpoints: [
        { date: stamp(26), description: 'Paket diterima di gerai asal', city: 'Bandung' },
        { date: stamp(12), description: 'Tiba di hub kota tujuan', city: 'Jakarta Selatan' },
        { date: stamp(2), description: 'GAGAL KIRIM - Penerima menolak paket COD / RTS diproses', city: 'Jakarta Selatan' },
      ],
      note: 'Simulasi deteksi resi (aktifkan RAJAONGKIR_ACCOUNT_TYPE=pro + API key Pro untuk manifest kurir real-time).',
    };
  }

  if (/(HOLD|COD|TUNDA)/.test(waybill)) {
    return {
      ok: true,
      mode: 'SANDBOX',
      waybill,
      courier: courierCode,
      courierName: courierLabel,
      status: 'COD_HOLD',
      summary: 'Paket COD Tertahan: Kurir menjadwalkan pengantaran ulang — disarankan follow-up WhatsApp pembeli.',
      codRiskAlert: true,
      deliveredAt: null,
      checkpoints: [
        { date: stamp(20), description: 'Paket berangkat dari hub asal', city: 'Jakarta Barat' },
        { date: stamp(3), description: 'HOLD / PENERIMA TIDAK DI TEMPAT — penjadwalan kirim ulang', city: 'Bekasi' },
      ],
      note: 'Simulasi deteksi resi (mode sandbox).',
    };
  }

  if (/(DLV|DONE|SAMPAI)/.test(waybill)) {
    return {
      ok: true,
      mode: 'SANDBOX',
      waybill,
      courier: courierCode,
      courierName: courierLabel,
      status: 'DELIVERED',
      summary: 'Paket telah DITERIMA oleh penerima yang bersangkutan.',
      deliveredAt: now.toISOString(),
      codRiskAlert: false,
      checkpoints: [
        { date: stamp(42), description: 'Paket diserahkan ke gerai kurir', city: 'Jakarta Pusat' },
        { date: stamp(18), description: 'Paket dibawa oleh kurir pengantar', city: 'Surabaya' },
        { date: stamp(1), description: 'DELIVERED - Diterima langsung oleh penerima', city: 'Surabaya' },
      ],
      note: 'Simulasi deteksi resi (mode sandbox).',
    };
  }

  return {
    ok: true,
    mode: 'SANDBOX',
    waybill,
    courier: courierCode,
    courierName: courierLabel,
    status: 'IN_TRANSIT',
    summary: `Paket dalam perjalanan bersama ${courierLabel} menuju hub kota tujuan.`,
    deliveredAt: null,
    codRiskAlert: false,
    checkpoints: [
      { date: stamp(16), description: 'Manifest pickup tercatat di gerai asal', city: 'Bandung' },
      { date: stamp(5), description: 'Sedang dikirim menuju gudang sortir tujuan', city: 'Hub Transit' },
    ],
    note: 'Simulasi deteksi resi (mode sandbox).',
  };
}

