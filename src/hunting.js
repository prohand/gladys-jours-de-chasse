// -----------------------------------------------------------------------------
// Hunting calendar: the pure, local logic of the integration.
//
// A day of a zone is either:
//   - a DRIVEN HUNT day (battue): an event of the zone's online calendar covers
//     it — whatever the season, since administrative driven hunts (wild boar
//     damage) also happen out of season;
//   - a HUNTING day: in the season, on one of the zone's hunting weekdays or,
//     if the user said so, on a public holiday;
//   - a quiet day otherwise.
//
// Dates are calendar dates of the configured time zone, as 'YYYY-MM-DD'
// strings: no Date arithmetic across daylight-saving changes, and they compare
// as strings.
// -----------------------------------------------------------------------------

import { WEEKDAYS } from './config.js';
import { dateFormatter } from './dateFormatter.js';

// Level published on the `risk` features: how careful a walker should be.
export const LEVELS = {
  NONE: 0,
  HUNTING: 1,
  DRIVEN_HUNT: 2,
};

// Why a day has its level (scene variables, widget, scene action outputs).
export const REASONS = {
  DRIVEN_HUNT: 'driven_hunt',
  WEEKDAY: 'weekday',
  HOLIDAY: 'holiday',
  REST_DAY: 'rest_day',
  CLOSED_SEASON: 'closed_season',
};

export const LEVEL_KEYS = ['none', 'hunting', 'driven_hunt'];

// Farthest day looked at for "the next hunting day" (a closed season lasts at
// most a year).
const HORIZON_DAYS = 400;

const pad = (n) => String(n).padStart(2, '0');
const toIso = (date) =>
  `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
const fromIso = (iso) => new Date(`${iso}T00:00:00Z`);

/**
 * Calendar date of an instant in a time zone, as 'YYYY-MM-DD'.
 * @param {Date | number} instant
 * @param {string} timeZone IANA name
 */
export function localDate(instant, timeZone) {
  const parts = dateFormatter('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(instant);
  const get = (type) => parts.find((p) => p.type === type).value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

/** 'YYYY-MM-DD' + n days. */
export function addDays(iso, days) {
  const date = fromIso(iso);
  date.setUTCDate(date.getUTCDate() + days);
  return toIso(date);
}

/** Whole days from `fromIsoDate` to `toIsoDate` (negative when before). */
export function daysBetween(fromIsoDate, toIsoDate) {
  return Math.round((fromIso(toIsoDate) - fromIso(fromIsoDate)) / 86_400_000);
}

/** Weekday key ('mon'...) of a date. */
export function weekdayOf(iso) {
  return WEEKDAYS[fromIso(iso).getUTCDay()];
}

/** Easter Sunday of a year (anonymous Gregorian algorithm). */
function easterSunday(year) {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return toIso(new Date(Date.UTC(year, month - 1, day)));
}

const holidayCache = new Map();

/**
 * The French public holidays of a year (the eleven national ones).
 * @param {number} year
 * @returns {Set<string>}
 */
export function frenchHolidays(year) {
  if (!holidayCache.has(year)) {
    const easter = easterSunday(year);
    holidayCache.set(
      year,
      new Set([
        `${year}-01-01`,
        addDays(easter, 1), // Easter Monday
        `${year}-05-01`,
        `${year}-05-08`,
        addDays(easter, 39), // Ascension
        addDays(easter, 50), // Whit Monday
        `${year}-07-14`,
        `${year}-08-15`,
        `${year}-11-01`,
        `${year}-11-11`,
        `${year}-12-25`,
      ]),
    );
  }
  return holidayCache.get(year);
}

export function isHoliday(iso) {
  return frenchHolidays(Number(iso.slice(0, 4))).has(iso);
}

const monthDay = (iso) => Number(iso.slice(5, 7)) * 100 + Number(iso.slice(8, 10));
const boundValue = ({ month, day }) => month * 100 + day;

/**
 * Whether a date is in the hunting season. The season usually spans two
 * years (September to February): the bounds are both included.
 * @param {string} iso
 * @param {{ start: { day: number, month: number }, end: { day: number, month: number } }} season
 */
export function isInSeason(iso, season) {
  const md = monthDay(iso);
  const start = boundValue(season.start);
  const end = boundValue(season.end);
  if (start <= end) {
    return md >= start && md <= end;
  }
  return md >= start || md <= end;
}

/**
 * Season state on a date: open or not, and the date it changes — the last
 * day when open, the opening day when closed.
 */
export function seasonState(iso, season) {
  const open = isInSeason(iso, season);
  let day = iso;
  for (let i = 0; i < HORIZON_DAYS; i += 1) {
    const next = addDays(day, 1);
    if (isInSeason(next, season) !== open) {
      return { open, changesOn: open ? day : next };
    }
    day = next;
  }
  // The season covers the whole year (or never opens).
  return { open, changesOn: null };
}

/**
 * Events of a zone calendar covering a date (`end` is exclusive).
 * @param {Array<{ start: string, end: string }>} events
 */
export function eventsOn(events, iso) {
  return (events ?? []).filter((event) => event.start <= iso && iso < event.end);
}

/**
 * Status of a zone on a date.
 * @param {{ weekdays: string[] }} zone
 * @param {string} iso
 * @param {{ season: object, holidaysAreHuntingDays: boolean, events?: object[] }} options
 */
export function dayStatus(zone, iso, { season, holidaysAreHuntingDays, events }) {
  const drivenHunts = eventsOn(events, iso);
  if (drivenHunts.length > 0) {
    return { date: iso, level: LEVELS.DRIVEN_HUNT, reason: REASONS.DRIVEN_HUNT, drivenHunts };
  }
  if (!isInSeason(iso, season)) {
    return { date: iso, level: LEVELS.NONE, reason: REASONS.CLOSED_SEASON, drivenHunts };
  }
  if (zone.weekdays.includes(weekdayOf(iso))) {
    return { date: iso, level: LEVELS.HUNTING, reason: REASONS.WEEKDAY, drivenHunts };
  }
  if (holidaysAreHuntingDays && isHoliday(iso)) {
    return { date: iso, level: LEVELS.HUNTING, reason: REASONS.HOLIDAY, drivenHunts };
  }
  return { date: iso, level: LEVELS.NONE, reason: REASONS.REST_DAY, drivenHunts };
}

/**
 * The first hunting day of a zone from a date (included), or `null` when
 * there is none within a year.
 */
export function nextHuntingDay(zone, fromIsoDate, options) {
  for (let i = 0; i < HORIZON_DAYS; i += 1) {
    const status = dayStatus(zone, addDays(fromIsoDate, i), options);
    if (status.level > LEVELS.NONE) {
      return { ...status, daysUntil: i };
    }
  }
  return null;
}

/**
 * The first quiet day of a zone from a date (included): the next day to plan
 * a walk. `null` when every day of the coming year is a hunting day.
 */
export function nextQuietDay(zone, fromIsoDate, options) {
  for (let i = 0; i < HORIZON_DAYS; i += 1) {
    const status = dayStatus(zone, addDays(fromIsoDate, i), options);
    if (status.level === LEVELS.NONE) {
      return { ...status, daysUntil: i };
    }
  }
  return null;
}

/**
 * The days of a zone over the next `count` days, today included.
 */
export function upcomingDays(zone, fromIsoDate, count, options) {
  return Array.from({ length: count }, (_, i) => dayStatus(zone, addDays(fromIsoDate, i), options));
}

/** The calendar options of a zone, from the config and its downloaded events. */
export function zoneOptions(config, events) {
  return {
    season: config.season,
    holidaysAreHuntingDays: config.holidays_are_hunting_days,
    events: events ?? [],
  };
}
