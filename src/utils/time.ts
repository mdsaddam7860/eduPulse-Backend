const IST_OFFSET_MS = 330 * 60 * 1000;

export function toIstDate(date: Date = new Date()): Date {
  return new Date(date.getTime() + IST_OFFSET_MS);
}

export function formatIstDate(date: Date = new Date()): string {
  return toIstDate(date).toISOString().slice(0, 10);
}

export function formatIstMonth(date: Date = new Date()): string {
  return formatIstDate(date).slice(0, 7);
}

export function formatIstIso(date: Date): string {
  const shifted = toIstDate(date);
  return `${shifted.toISOString().slice(0, 19)}+05:30`;
}

export function istDayRange(dateStr: string): { start: Date; end: Date } {
  const start = new Date(`${dateStr}T00:00:00.000+05:30`);
  const end = new Date(`${dateStr}T23:59:59.999+05:30`);
  return { start, end };
}

export function istMonthRange(monthStr: string): { start: Date; end: Date } {
  const [yStr, mStr] = monthStr.split('-');
  const year = Number(yStr);
  const month = Number(mStr);
  const start = new Date(`${monthStr}-01T00:00:00.000+05:30`);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const end = new Date(`${monthStr}-${String(lastDay).padStart(2, '0')}T23:59:59.999+05:30`);
  return { start, end };
}

export function currentIstWeekRange(now: Date = new Date()): { start: Date; end: Date; startStr: string; endStr: string } {
  const ist = toIstDate(now);
  const dayOfWeek = ist.getUTCDay(); // 0=Sun, 1=Mon...
  const diffToMon = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
  const monIst = new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate() + diffToMon));
  const sunIst = new Date(Date.UTC(monIst.getUTCFullYear(), monIst.getUTCMonth(), monIst.getUTCDate() + 6));
  const startStr = monIst.toISOString().slice(0, 10);
  const endStr = sunIst.toISOString().slice(0, 10);
  return {
    start: new Date(`${startStr}T00:00:00.000+05:30`),
    end: new Date(`${endStr}T23:59:59.999+05:30`),
    startStr,
    endStr,
  };
}

export function enumerateDates(fromStr: string, toStr: string): string[] {
  const dates: string[] = [];
  const cur = new Date(`${fromStr}T00:00:00.000Z`);
  const end = new Date(`${toStr}T00:00:00.000Z`);
  while (cur <= end) {
    dates.push(cur.toISOString().slice(0, 10));
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return dates;
}

export function addDaysIst(dateStr: string, days: number): string {
  const d = new Date(`${dateStr}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function computeFeeStatus(
  dueDate: Date,
  paidAt: Date | null,
  now: Date = new Date(),
): 'PAID' | 'DUE_SOON' | 'OVERDUE' | 'UPCOMING' {
  if (paidAt) return 'PAID';
  const todayStr = formatIstDate(now);
  const dueStr = formatIstDate(dueDate);
  if (dueStr < todayStr) return 'OVERDUE';
  const sevenDaysAheadStr = addDaysIst(todayStr, 7);
  if (dueStr <= sevenDaysAheadStr) return 'DUE_SOON';
  return 'UPCOMING';
}
