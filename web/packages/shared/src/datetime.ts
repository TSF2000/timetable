import { DateTime } from 'luxon';

export const DEFAULT_TIMEZONE = 'Asia/Shanghai';

export function todayISO(tz: string = DEFAULT_TIMEZONE): string {
  return DateTime.now().setZone(tz).toISODate()!;
}

/** 把任意日期归一到所在周的周一 */
export function weekStartISO(dateISO: string, tz: string = DEFAULT_TIMEZONE): string {
  const dt = DateTime.fromISO(dateISO, { zone: tz }).startOf('day');
  if (!dt.isValid) throw new Error(`Invalid date: ${dateISO}`);
  return dt.minus({ days: dt.weekday - 1 }).toISODate()!;
}

export function addDaysISO(dateISO: string, days: number): string {
  return DateTime.fromISO(dateISO, { zone: 'utc' }).plus({ days }).toISODate()!;
}

/** 周一 ~ 周日，返回 7 个本地日期 */
export function weekDates(weekStart: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDaysISO(weekStart, i));
}

/** 日期区间 [from 00:00, to+1 00:00) 的 UTC ISO 字符串 */
export function localRangeToUtc(fromISO: string, toISO: string, tz: string = DEFAULT_TIMEZONE) {
  const from = DateTime.fromISO(fromISO, { zone: tz }).startOf('day');
  const to = DateTime.fromISO(toISO, { zone: tz }).plus({ days: 1 }).startOf('day');
  if (!from.isValid || !to.isValid) throw new Error('Invalid date range');
  return { from: from.toUTC().toJSDate(), to: to.toUTC().toJSDate() };
}

/** 本地日期 + 本地时间 → UTC Date */
export function localDateTimeToUtc(dateISO: string, time: string, tz: string = DEFAULT_TIMEZONE): Date {
  const dt = DateTime.fromISO(`${dateISO}T${time}`, { zone: tz });
  if (!dt.isValid) throw new Error(`Invalid local datetime: ${dateISO} ${time}`);
  return dt.toUTC().toJSDate();
}

export function utcToLocal(utc: Date | string, tz: string = DEFAULT_TIMEZONE): DateTime {
  return DateTime.fromJSDate(typeof utc === 'string' ? new Date(utc) : utc, { zone: 'utc' }).setZone(tz);
}

export function formatLocalDate(utc: Date | string, tz: string = DEFAULT_TIMEZONE): string {
  return utcToLocal(utc, tz).toISODate()!;
}

export function formatLocalTime(utc: Date | string, tz: string = DEFAULT_TIMEZONE): string {
  return utcToLocal(utc, tz).toFormat('HH:mm');
}

export function formatLocalDateTime(utc: Date | string, tz: string = DEFAULT_TIMEZONE): string {
  return utcToLocal(utc, tz).toFormat('yyyy-MM-dd HH:mm');
}

/** ISO 8601 UTC，不带毫秒（iOS ISO8601DateFormatter 默认格式） */
export function toISOSeconds(value: Date | string): string {
  const dt = typeof value === 'string' ? DateTime.fromISO(value, { zone: 'utc' }) : DateTime.fromJSDate(value, { zone: 'utc' });
  return dt.toFormat("yyyy-MM-dd'T'HH:mm:ss'Z'");
}

export function formatDateRangeCN(fromISO: string, toISO: string): string {
  const f = DateTime.fromISO(fromISO);
  const t = DateTime.fromISO(toISO);
  return `${f.toFormat('M月d日')} – ${t.toFormat('M月d日')}`;
}

export const WEEKDAY_LABELS = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
