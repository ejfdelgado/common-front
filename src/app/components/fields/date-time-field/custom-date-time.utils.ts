import { CustomDate, CustomDateTime, getCurentIANAZone, IANAType } from '@mytypes/fieldsTypes';
import { isIANAType } from '@mytypes/IANATimeZones';
import { formatCustomDate, parseCustomDate, YearMonthDay } from '../date-field/custom-date.utils';

/** Wall clock time as read in a given zone. hour is 0..23 */
export interface WallClock extends YearMonthDay {
  hour: number;
  minute: number;
  second: number;
}

const formatterCache = new Map<string, Intl.DateTimeFormat>();

function getFormatter(zone: string): Intl.DateTimeFormat {
  let formatter = formatterCache.get(zone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    formatterCache.set(zone, formatter);
  }
  return formatter;
}

/** Zone of a CustomDateTime, or the runtime zone when missing / unknown. */
export function resolveZone(zone: string | null | undefined): IANAType {
  return isIANAType(zone) ? zone : getCurentIANAZone();
}

/** Instant (epoch millis) -> wall clock in zone. */
export function epochToWallClock(epoch: number, zone: string): WallClock {
  const parts: Record<string, number> = {};
  for (const part of getFormatter(zone).formatToParts(new Date(epoch))) {
    if (part.type !== 'literal') {
      parts[part.type] = Number(part.value);
    }
  }
  return {
    year: parts['year'],
    month: parts['month'],
    day: parts['day'],
    hour: parts['hour'] % 24, // some engines still answer 24 for midnight
    minute: parts['minute'],
    second: parts['second'],
  };
}

/** Milliseconds to add to UTC to get the wall clock of zone at that instant. */
export function zoneOffsetMillis(epoch: number, zone: string): number {
  const wall = epochToWallClock(epoch, zone);
  const asUtc = Date.UTC(wall.year, wall.month - 1, wall.day, wall.hour, wall.minute, wall.second);
  // Intl drops milliseconds: compare at whole seconds
  return asUtc - Math.floor(epoch / 1000) * 1000;
}

/**
 * Wall clock in zone -> instant (epoch millis).
 * Tries the zone offsets from a day before and a day after (real zones change offset
 * at most once in that window). A repeated time (fall back) resolves to its first
 * occurrence; a time skipped by DST (spring forward) to the instant just after the gap.
 */
export function wallClockToEpoch(wall: WallClock, zone: string): number {
  const asUtc = Date.UTC(wall.year, wall.month - 1, wall.day, wall.hour, wall.minute, wall.second);
  const DAY = 24 * 60 * 60 * 1000;
  const candidates = [
    ...new Set([asUtc - zoneOffsetMillis(asUtc - DAY, zone), asUtc - zoneOffsetMillis(asUtc + DAY, zone)]),
  ];
  const matching = candidates.filter((epoch) => sameWallClock(epochToWallClock(epoch, zone), wall));
  return matching.length ? Math.min(...matching) : Math.max(...candidates);
}

function sameWallClock(a: WallClock, b: WallClock): boolean {
  return (
    a.year === b.year &&
    a.month === b.month &&
    a.day === b.day &&
    a.hour === b.hour &&
    a.minute === b.minute &&
    a.second === b.second
  );
}

/** Calendar date that an instant falls on, seen from zone. */
export function epochToCustomDate(epoch: number, zone: string): CustomDate {
  return formatCustomDate(epochToWallClock(epoch, zone));
}

export function isValidCustomDateTime(value: CustomDateTime | null | undefined): value is CustomDateTime {
  return value != null && typeof value.epoch === 'number' && Number.isFinite(value.epoch);
}

export function buildWallClock(date: CustomDate | null, hour: number, minute: number, second: number): WallClock | null {
  const ymd = parseCustomDate(date);
  return ymd ? { ...ymd, hour, minute, second } : null;
}

/** Human-readable instant in its own zone, e.g. "2026-12-23 14:05:00 America/Bogota". */
export function describeCustomDateTime(value: CustomDateTime): string {
  const zone = resolveZone(value.timeZone);
  const w = epochToWallClock(value.epoch, zone);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${formatCustomDate(w).yearMonthDay} ${p(w.hour)}:${p(w.minute)}:${p(w.second)} ${zone}`;
}
