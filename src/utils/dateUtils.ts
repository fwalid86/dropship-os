export function getJakartaDateParts(date: Date = new Date()): {
  year: number;
  month: number;
  day: number;
  dateKey: string;
  monthStartKey: string;
} {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const dateKey = formatter.format(date); // YYYY-MM-DD in Asia/Jakarta
  const [y, m, d] = dateKey.split('-').map(Number);
  return {
    year: y,
    month: m,
    day: d,
    dateKey,
    monthStartKey: `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-01`,
  };
}

export function getJakartaTodayKey(now: Date = new Date()): string {
  return getJakartaDateParts(now).dateKey;
}

export function addDaysToDateKey(dateKey: string, deltaDays: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const utc = Date.UTC(y, (m || 1) - 1, d || 1) + deltaDays * 86400000;
  const shifted = new Date(utc);
  const sy = shifted.getUTCFullYear();
  const sm = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const sd = String(shifted.getUTCDate()).padStart(2, '0');
  return `${sy}-${sm}-${sd}`;
}

export function toJakartaDateKey(isoOrDate: string | Date): string {
  const parsed = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  if (Number.isNaN(parsed.getTime())) {
    return typeof isoOrDate === 'string' ? isoOrDate.slice(0, 10) : '';
  }
  return getJakartaDateParts(parsed).dateKey;
}

export type OverviewTimeRange = 'TODAY' | '7D' | 'MONTH' | 'ALL' | 'CUSTOM';

export function getDateRangeBounds(
  range: OverviewTimeRange,
  customStart?: string,
  customEnd?: string,
  now: Date = new Date()
): { startKey: string | null; endKey: string | null } {
  const today = getJakartaDateParts(now);
  if (range === 'TODAY') {
    return { startKey: today.dateKey, endKey: today.dateKey };
  }
  if (range === '7D') {
    return { startKey: addDaysToDateKey(today.dateKey, -6), endKey: today.dateKey };
  }
  if (range === 'MONTH') {
    return { startKey: today.monthStartKey, endKey: today.dateKey };
  }
  if (range === 'CUSTOM') {
    return {
      startKey: customStart && customStart.trim() ? customStart.trim() : null,
      endKey: customEnd && customEnd.trim() ? customEnd.trim() : null,
    };
  }
  return { startKey: null, endKey: null };
}

export function isIsoDateWithinRange(
  isoString: string,
  bounds: { startKey: string | null; endKey: string | null }
): boolean {
  if (!bounds.startKey && !bounds.endKey) return true;
  const key = toJakartaDateKey(isoString);
  if (!key) return false;
  if (bounds.startKey && key < bounds.startKey) return false;
  if (bounds.endKey && key > bounds.endKey) return false;
  return true;
}
