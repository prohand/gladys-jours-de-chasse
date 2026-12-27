// -----------------------------------------------------------------------------
// Online calendars of driven hunts (iCalendar / ICS feeds).
//
// Hunting associations, communes and the ONF announce their driven hunts in
// shared calendars (Google Calendar, Outlook, Nextcloud…): every one of them
// publishes an ICS address. This module downloads such a feed and turns its
// events into the dates of the configured time zone. It is the integration's
// only network access (the "cloud" transport of the manifest).
//
// Supported: all-day and timed events (UTC, TZID or floating times), multi-day
// events, cancelled events (skipped), and the common recurrences (RRULE with
// FREQ=DAILY/WEEKLY/MONTHLY/YEARLY, INTERVAL, COUNT, UNTIL, BYDAY for weekly
// rules, EXDATE).
// -----------------------------------------------------------------------------

import { addDays, localDate } from './hunting.js';
import { dateFormatter } from './dateFormatter.js';

const DOWNLOAD_TIMEOUT_MS = 20_000;
// A season of driven hunts weighs a few KB; anything far bigger is not one.
const MAX_BYTES = 2 * 1024 * 1024;
// Occurrences expanded per recurring event, at most (a daily rule never ends).
const MAX_OCCURRENCES = 400;
// Events ending before this many days ago are dropped.
const PAST_DAYS = 2;
// Events starting after this many days are dropped (scene action look-ups
// stay within a year).
const FUTURE_DAYS = 400;

const BYDAY_TO_INDEX = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };

/** Join the folded lines (RFC 5545 §3.1) and split the content lines. */
function unfold(text) {
  return text
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\n[ \t]/g, '')
    .split('\n');
}

/** Split `NAME;PARAM=a;PARAM="b:c":VALUE`, honoring quoted parameter values. */
function parseLine(line) {
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    if (char === '"') {
      inQuotes = !inQuotes;
    } else if (char === ':' && !inQuotes) {
      const [name, ...rawParams] = line.slice(0, i).split(';');
      const params = {};
      for (const param of rawParams) {
        const eq = param.indexOf('=');
        if (eq > 0) {
          params[param.slice(0, eq).toUpperCase()] = param.slice(eq + 1).replace(/^"|"$/g, '');
        }
      }
      return { name: name.toUpperCase(), params, value: line.slice(i + 1) };
    }
  }
  return null;
}

function unescapeText(value) {
  return value.replace(/\\([\\;,nN])/g, (_, char) => (char === 'n' || char === 'N' ? '\n' : char));
}

function isValidTimeZone(timeZone) {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone });
    return true;
  } catch {
    return false;
  }
}

/** Offset (ms) of a time zone at an instant: local wall clock minus UTC. */
function zoneOffset(instant, timeZone) {
  const parts = dateFormatter('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
  }).formatToParts(instant);
  const get = (type) => Number(parts.find((p) => p.type === type).value);
  const wall = Date.UTC(
    get('year'),
    get('month') - 1,
    get('day'),
    get('hour'),
    get('minute'),
    get('second'),
  );
  return wall - Math.floor(instant / 1000) * 1000;
}

/** UTC instant of a wall-clock time in a time zone. */
function wallTimeToInstant(fields, timeZone) {
  const wall = Date.UTC(...fields);
  const first = wall - zoneOffset(wall, timeZone);
  // Second pass: the offset may differ on either side of a DST change.
  return wall - zoneOffset(first, timeZone);
}

/**
 * Parse a DATE or DATE-TIME value.
 * Resolves `{ allDay: true, date }` or `{ allDay: false, instant }`, or null.
 */
function parseDateValue(value, params, fallbackZone) {
  const match = value.trim().match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/);
  if (!match) {
    return null;
  }
  const [, y, mo, d, h, mi, s, utc] = match;
  if (params.VALUE === 'DATE' || h === undefined) {
    return { allDay: true, date: `${y}-${mo}-${d}` };
  }
  const fields = [Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(s ?? 0)];
  if (utc) {
    return { allDay: false, instant: Date.UTC(...fields) };
  }
  const timeZone = params.TZID && isValidTimeZone(params.TZID) ? params.TZID : fallbackZone;
  return { allDay: false, instant: wallTimeToInstant(fields, timeZone) };
}

function parseRrule(value) {
  const rule = {};
  for (const part of value.split(';')) {
    const [key, val] = part.split('=');
    if (key && val) {
      rule[key.toUpperCase()] = val;
    }
  }
  return rule;
}

/** Shift a start by one recurrence step (all-day: dates; timed: instants). */
function stepStart(start, freq, interval, timeZone) {
  if (start.allDay) {
    const date = new Date(`${start.date}T00:00:00Z`);
    if (freq === 'DAILY') date.setUTCDate(date.getUTCDate() + interval);
    if (freq === 'WEEKLY') date.setUTCDate(date.getUTCDate() + 7 * interval);
    if (freq === 'MONTHLY') date.setUTCMonth(date.getUTCMonth() + interval);
    if (freq === 'YEARLY') date.setUTCFullYear(date.getUTCFullYear() + interval);
    return { allDay: true, date: date.toISOString().slice(0, 10) };
  }
  // Timed: keep the wall-clock time across DST changes.
  const wall = new Date(start.instant + zoneOffset(start.instant, timeZone));
  if (freq === 'DAILY') wall.setUTCDate(wall.getUTCDate() + interval);
  if (freq === 'WEEKLY') wall.setUTCDate(wall.getUTCDate() + 7 * interval);
  if (freq === 'MONTHLY') wall.setUTCMonth(wall.getUTCMonth() + interval);
  if (freq === 'YEARLY') wall.setUTCFullYear(wall.getUTCFullYear() + interval);
  const fields = [
    wall.getUTCFullYear(),
    wall.getUTCMonth(),
    wall.getUTCDate(),
    wall.getUTCHours(),
    wall.getUTCMinutes(),
    wall.getUTCSeconds(),
  ];
  return { allDay: false, instant: wallTimeToInstant(fields, timeZone) };
}

function startKey(start) {
  return start.allDay ? start.date : String(start.instant);
}

function startDate(start, timeZone) {
  return start.allDay ? start.date : localDate(start.instant, timeZone);
}

/**
 * The starts of a (possibly recurring) event, bounded by `lastDate`.
 */
function expandStarts(start, rrule, exdates, lastDate, timeZone) {
  if (!rrule) {
    return [start];
  }
  const rule = parseRrule(rrule);
  const freq = rule.FREQ;
  if (!['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'].includes(freq)) {
    return [start];
  }
  const interval = Math.max(1, Number(rule.INTERVAL) || 1);
  const count = rule.COUNT ? Number(rule.COUNT) : Infinity;
  const until = rule.UNTIL ? parseDateValue(rule.UNTIL, {}, timeZone) : null;
  // UNTIL is inclusive: compared as instants for timed events, else as dates.
  const beyondUntil = (candidate) => {
    if (!until) return false;
    if (until.allDay || candidate.allDay) {
      return startDate(candidate, timeZone) > startDate(until, timeZone);
    }
    return candidate.instant > until.instant;
  };
  const byDay =
    freq === 'WEEKLY' && rule.BYDAY
      ? rule.BYDAY.split(',')
          .map((d) => BYDAY_TO_INDEX[d.trim().slice(-2).toUpperCase()])
          .filter((d) => d !== undefined)
      : null;

  const starts = [];
  let emitted = 0;
  let periodStart = start;
  for (let guard = 0; guard < MAX_OCCURRENCES && emitted < count; guard += 1) {
    // A weekly rule with BYDAY yields every listed day of the period's week,
    // the week starting on the first occurrence (enough for real feeds).
    const candidates = byDay
      ? [0, 1, 2, 3, 4, 5, 6]
          .map((offset) => shiftDays(periodStart, offset, timeZone))
          .filter((candidate) => byDay.includes(weekdayIndex(candidate, timeZone)))
      : [periodStart];
    for (const candidate of candidates) {
      const date = startDate(candidate, timeZone);
      if (emitted >= count || beyondUntil(candidate) || date > lastDate) {
        return starts;
      }
      if (startKey(candidate) < startKey(start) && candidate.allDay === start.allDay) {
        continue;
      }
      emitted += 1;
      if (!exdates.has(startKey(candidate)) && !exdates.has(date)) {
        starts.push(candidate);
      }
    }
    periodStart = stepStart(periodStart, freq, interval, timeZone);
  }
  return starts;
}

function shiftDays(start, days, timeZone) {
  return days === 0 ? start : stepStart(start, 'DAILY', days, timeZone);
}

function weekdayIndex(start, timeZone) {
  return new Date(`${startDate(start, timeZone)}T00:00:00Z`).getUTCDay();
}

/**
 * Parse an ICS feed into driven-hunt events, as dates of `timeZone`.
 *
 * Each event: `{ uid, summary, location, start, end, allDay, startsAt }` —
 * `start`/`end` are 'YYYY-MM-DD' with `end` EXCLUSIVE (the iCalendar
 * convention), `startsAt` the ISO start instant of a timed event (else null).
 * Only the events between two days ago and about a year ahead are kept.
 *
 * @param {string} text ICS content
 * @param {{ timeZone: string, today: string }} options
 */
export function parseIcs(text, { timeZone, today }) {
  const firstDate = addDays(today, -PAST_DAYS);
  const lastDate = addDays(today, FUTURE_DAYS);
  const events = [];
  let current = null;

  for (const line of unfold(String(text ?? ''))) {
    if (/^BEGIN:VEVENT$/i.test(line.trim())) {
      current = { exdates: new Set() };
      continue;
    }
    if (/^END:VEVENT$/i.test(line.trim())) {
      if (current) {
        events.push(...buildEvents(current, { timeZone, firstDate, lastDate }));
      }
      current = null;
      continue;
    }
    if (!current) {
      continue;
    }
    const property = parseLine(line);
    if (!property) {
      continue;
    }
    const { name, params, value } = property;
    if (name === 'UID') current.uid = value.trim();
    if (name === 'SUMMARY') current.summary = unescapeText(value).trim();
    if (name === 'LOCATION') current.location = unescapeText(value).trim();
    if (name === 'STATUS') current.status = value.trim().toUpperCase();
    if (name === 'RRULE') current.rrule = value.trim();
    if (name === 'DTSTART') current.start = parseDateValue(value, params, timeZone);
    if (name === 'DTEND') current.end = parseDateValue(value, params, timeZone);
    if (name === 'EXDATE') {
      for (const item of value.split(',')) {
        const parsed = parseDateValue(item, params, timeZone);
        if (parsed) {
          current.exdates.add(startKey(parsed));
          current.exdates.add(startDate(parsed, timeZone));
        }
      }
    }
  }

  return events.sort((a, b) => (a.start === b.start ? 0 : a.start < b.start ? -1 : 1));
}

function buildEvents(raw, { timeZone, firstDate, lastDate }) {
  if (!raw.start || raw.status === 'CANCELLED') {
    return [];
  }
  // Duration of one occurrence, in days (all-day) or milliseconds (timed).
  let durationDays = 1;
  let durationMs = 0;
  if (raw.start.allDay) {
    if (raw.end?.allDay && raw.end.date > raw.start.date) {
      const ms = new Date(`${raw.end.date}T00:00:00Z`) - new Date(`${raw.start.date}T00:00:00Z`);
      durationDays = Math.round(ms / 86_400_000);
    }
  } else if (raw.end && !raw.end.allDay && raw.end.instant > raw.start.instant) {
    durationMs = raw.end.instant - raw.start.instant;
  }

  const uid = raw.uid || `${raw.summary ?? ''}@${startKey(raw.start)}`;
  return expandStarts(raw.start, raw.rrule, raw.exdates, lastDate, timeZone)
    .map((start, index) => {
      let first;
      let end;
      if (start.allDay) {
        first = start.date;
        end = addDays(first, durationDays);
      } else {
        first = localDate(start.instant, timeZone);
        // The last day touched by the event (an end at midnight sharp does not
        // touch the next day), plus one: exclusive.
        const lastInstant = start.instant + Math.max(0, durationMs - 1);
        end = addDays(localDate(lastInstant, timeZone), 1);
      }
      return {
        uid: index === 0 ? uid : `${uid}#${first}`,
        summary: raw.summary ?? '',
        location: raw.location ?? '',
        start: first,
        end,
        allDay: start.allDay,
        startsAt: start.allDay ? null : new Date(start.instant).toISOString(),
      };
    })
    .filter((event) => event.end > firstDate && event.start <= lastDate);
}

/**
 * Download an ICS feed. Throws on a network error, a non-2xx answer, a
 * timeout or an oversized answer.
 * @param {string} url
 * @param {{ fetch?: typeof fetch }} [options]
 */
export async function downloadIcs(url, { fetch: fetchImpl = globalThis.fetch } = {}) {
  const response = await fetchImpl(url, {
    headers: { Accept: 'text/calendar, text/plain;q=0.9, */*;q=0.1' },
    redirect: 'follow',
    signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }
  const length = Number(response.headers?.get?.('content-length'));
  if (Number.isFinite(length) && length > MAX_BYTES) {
    throw new Error('calendar too large');
  }
  const text = await response.text();
  if (text.length > MAX_BYTES) {
    throw new Error('calendar too large');
  }
  if (!/BEGIN:VCALENDAR/i.test(text)) {
    throw new Error('not an iCalendar feed');
  }
  return text;
}
