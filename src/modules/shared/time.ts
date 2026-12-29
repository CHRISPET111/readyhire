const DAY = 86_400_000;

export function toDate(d: string | Date): Date {
  return d instanceof Date ? d : new Date(d);
}

/** Whole days from a to b (positive when b is later). */
export function daysBetween(a: string | Date, b: string | Date): number {
  return Math.floor((toDate(b).getTime() - toDate(a).getTime()) / DAY);
}

export function daysAgo(date: string | Date, now: Date): number {
  return daysBetween(date, now);
}

export function monthsAgo(date: string | Date, now: Date): number {
  const a = toDate(date);
  return (now.getFullYear() - a.getFullYear()) * 12 + (now.getMonth() - a.getMonth());
}

export function isoMonth(d: string | Date): string {
  const x = toDate(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}`;
}

export function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function addDays(d: Date, n: number): Date {
  return new Date(d.getTime() + n * DAY);
}

export function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2);
}

/** Count items per YYYY-MM, oldest first, for charts. */
export function countByMonth(dates: string[]): { m: string; n: number }[] {
  const map = new Map<string, number>();
  for (const d of dates) map.set(isoMonth(d), (map.get(isoMonth(d)) ?? 0) + 1);
  return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([m, n]) => ({ m, n }));
}
