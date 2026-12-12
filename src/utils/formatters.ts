import { OrderStatus } from '../types/domain';

export function formatIDR(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(safe);
}

export function formatCompactIDR(amount: number): string {
  const abs = Math.abs(amount);
  const sign = amount < 0 ? '-' : '';
  if (abs >= 1_000_000_000) {
    return `${sign}Rp ${(abs / 1_000_000_000).toFixed(1).replace('.', ',')} M`;
  }
  if (abs >= 1_000_000) {
    return `${sign}Rp ${(abs / 1_000_000).toFixed(1).replace('.', ',')} jt`;
  }
  if (abs >= 1_000) {
    return `${sign}Rp ${Math.round(abs / 1_000)} rb`;
  }
  return formatIDR(amount);
}

export function formatDateID(isoString: string, includeTime = false): string {
  if (!isoString) return '-';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return isoString;

  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    ...(includeTime
      ? {
          hour: '2-digit',
          minute: '2-digit',
        }
      : {}),
  }).format(d);
}

export function formatPercent(value: number): string {
  if (!Number.isFinite(value)) return '0,0%';
  return `${value.toFixed(1).replace('.', ',')}%`;
}

export const ORDER_STATUS_META: Record<
  OrderStatus,
  { label: string; textColor: string; subtleBg: string }
> = {
  NEW: {
    label: 'Baru',
    textColor: 'text-blue-600 dark:text-blue-400',
    subtleBg: 'bg-blue-500/10',
  },
  VERIFICATION: {
    label: 'Verifikasi',
    textColor: 'text-amber-600 dark:text-amber-400',
    subtleBg: 'bg-amber-500/10',
  },
  VERIFIED: {
    label: 'Terverifikasi',
    textColor: 'text-cyan-600 dark:text-cyan-400',
    subtleBg: 'bg-cyan-500/10',
  },
  'WAITING FOR SUPPLIER': {
    label: 'Menunggu Supplier',
    textColor: 'text-amber-600 dark:text-amber-400',
    subtleBg: 'bg-amber-500/10',
  },
  'SUPPLIER PROCESSING': {
    label: 'Diproses Supplier',
    textColor: 'text-indigo-600 dark:text-indigo-400',
    subtleBg: 'bg-indigo-500/10',
  },
  'READY TO SHIP': {
    label: 'Siap Kirim',
    textColor: 'text-sky-600 dark:text-sky-400',
    subtleBg: 'bg-sky-500/10',
  },
  SHIPPED: {
    label: 'Dikirim',
    textColor: 'text-blue-600 dark:text-blue-400',
    subtleBg: 'bg-blue-500/10',
  },
  DELIVERED: {
    label: 'Terkirim',
    textColor: 'text-emerald-600 dark:text-emerald-400',
    subtleBg: 'bg-emerald-500/10',
  },
  COMPLETED: {
    label: 'Selesai',
    textColor: 'text-emerald-600 dark:text-emerald-400',
    subtleBg: 'bg-emerald-500/10',
  },
  CANCELLED: {
    label: 'Dibatalkan',
    textColor: 'text-slate-500 dark:text-slate-400',
    subtleBg: 'bg-slate-500/10',
  },
  'FAILED DELIVERY': {
    label: 'Gagal Kirim',
    textColor: 'text-red-600 dark:text-red-400',
    subtleBg: 'bg-red-500/10',
  },
  RETURNED: {
    label: 'Retur',
    textColor: 'text-orange-600 dark:text-orange-400',
    subtleBg: 'bg-orange-500/10',
  },
  REFUNDED: {
    label: 'Refund',
    textColor: 'text-red-600 dark:text-red-400',
    subtleBg: 'bg-red-500/10',
  },
  DISPUTED: {
    label: 'Sengketa',
    textColor: 'text-red-600 dark:text-red-400',
    subtleBg: 'bg-red-500/10',
  },
};
