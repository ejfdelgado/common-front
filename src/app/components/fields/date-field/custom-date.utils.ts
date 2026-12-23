import { CustomDate } from '@mytypes/fieldsTypes';

// yearMonthDay layout: left padded, month and day base 1, e.g. 2026-03-07
export const CUSTOM_DATE_FORMAT = 'YYYY-MM-DD';
const CUSTOM_DATE_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;

export interface YearMonthDay {
  year: number;
  // 1..12
  month: number;
  // 1..31
  day: number;
}

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/** Days of a month (base 1). Without a year February counts 29 so no day is hidden too early. */
export function daysInMonth(year: number | null, month: number): number {
  if (month === 2) {
    return year == null || isLeapYear(year) ? 29 : 28;
  }
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

/** Parses a CustomDate (or its yearMonthDay string); null if missing or not a real date. */
export function parseCustomDate(value: CustomDate | string | null | undefined): YearMonthDay | null {
  const text = typeof value === 'string' ? value : value?.yearMonthDay;
  const match = typeof text === 'string' ? CUSTOM_DATE_REGEX.exec(text.trim()) : null;
  if (!match) {
    return null;
  }
  const ymd = { year: +match[1], month: +match[2], day: +match[3] };
  if (ymd.month < 1 || ymd.month > 12 || ymd.day < 1 || ymd.day > daysInMonth(ymd.year, ymd.month)) {
    return null;
  }
  return ymd;
}

export function formatCustomDate(ymd: YearMonthDay): CustomDate {
  const pad = (n: number, size: number) => String(n).padStart(size, '0');
  return { yearMonthDay: `${pad(ymd.year, 4)}-${pad(ymd.month, 2)}-${pad(ymd.day, 2)}` };
}

/** Negative when a < b, 0 when equal, positive when a > b. */
export function compareYearMonthDay(a: YearMonthDay, b: YearMonthDay): number {
  return a.year - b.year || a.month - b.month || a.day - b.day;
}

export function todayYearMonthDay(): YearMonthDay {
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() };
}
