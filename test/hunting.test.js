import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeConfig } from '../src/config.js';
import {
  LEVELS,
  REASONS,
  addDays,
  dayStatus,
  daysBetween,
  frenchHolidays,
  isInSeason,
  localDate,
  nextHuntingDay,
  nextQuietDay,
  seasonState,
  upcomingDays,
  weekdayOf,
  zoneOptions,
} from '../src/hunting.js';

const config = normalizeConfig();
const zone = { id: 'zone-1', name: 'Bois', weekdays: ['wed', 'sat', 'sun'] };
const options = zoneOptions(config, []);

test('localDate gives the calendar date of the configured time zone', () => {
  // 23:30 UTC on 31 December is already New Year's Day in Paris...
  assert.equal(localDate(Date.UTC(2026, 11, 31, 23, 30), 'Europe/Paris'), '2027-01-01');
  // ...and still the 31st in Guadeloupe.
  assert.equal(localDate(Date.UTC(2026, 11, 31, 23, 30), 'America/Guadeloupe'), '2026-12-31');
});

test('date helpers', () => {
  assert.equal(addDays('2026-02-28', 1), '2026-03-01');
  assert.equal(addDays('2028-02-28', 1), '2028-02-29');
  assert.equal(addDays('2026-01-01', -1), '2025-12-31');
  assert.equal(daysBetween('2026-12-07', '2026-12-13'), 6);
  assert.equal(daysBetween('2026-03-28', '2026-03-30'), 2, 'across the DST change');
  assert.equal(weekdayOf('2026-12-07'), 'mon');
  assert.equal(weekdayOf('2026-12-13'), 'sun');
});

test('frenchHolidays computes the moving holidays from Easter', () => {
  const holidays = frenchHolidays(2026);
  assert.equal(holidays.size, 11);
  for (const day of ['2026-04-06', '2026-05-14', '2026-05-25', '2026-11-11', '2026-12-25']) {
    assert.ok(holidays.has(day), day);
  }
  assert.ok(frenchHolidays(2027).has('2027-03-29'), 'Easter Monday 2027');
});

test('the season spans two years, both bounds included', () => {
  assert.equal(isInSeason('2026-09-14', config.season), false);
  assert.equal(isInSeason('2026-09-15', config.season), true);
  assert.equal(isInSeason('2026-12-25', config.season), true);
  assert.equal(isInSeason('2027-02-28', config.season), true);
  assert.equal(isInSeason('2027-03-01', config.season), false);
  const summer = normalizeConfig({ season_start: '01/06', season_end: '31/08' }).season;
  assert.equal(isInSeason('2026-07-01', summer), true);
  assert.equal(isInSeason('2026-09-01', summer), false);
});

test('seasonState tells when the season closes or opens', () => {
  assert.deepEqual(seasonState('2026-12-07', config.season), {
    open: true,
    changesOn: '2027-02-28',
  });
  assert.deepEqual(seasonState('2026-06-01', config.season), {
    open: false,
    changesOn: '2026-09-15',
  });
  const always = normalizeConfig({ season_start: '01/01', season_end: '31/12' }).season;
  assert.deepEqual(seasonState('2026-06-01', always), { open: true, changesOn: null });
});

test('dayStatus: hunting weekdays in the season', () => {
  assert.equal(dayStatus(zone, '2026-12-09', options).level, LEVELS.HUNTING); // Wednesday
  assert.equal(dayStatus(zone, '2026-12-09', options).reason, REASONS.WEEKDAY);
  const monday = dayStatus(zone, '2026-12-07', options);
  assert.equal(monday.level, LEVELS.NONE);
  assert.equal(monday.reason, REASONS.REST_DAY);
});

test('dayStatus: no hunting out of season, even on a hunting weekday', () => {
  const status = dayStatus(zone, '2026-07-04', options); // Saturday
  assert.equal(status.level, LEVELS.NONE);
  assert.equal(status.reason, REASONS.CLOSED_SEASON);
});

test('dayStatus: public holidays, unless the user said otherwise', () => {
  // Friday 25 December 2026.
  const holiday = dayStatus(zone, '2026-12-25', options);
  assert.equal(holiday.level, LEVELS.HUNTING);
  assert.equal(holiday.reason, REASONS.HOLIDAY);
  const strict = zoneOptions(normalizeConfig({ holidays_are_hunting_days: false }), []);
  assert.equal(dayStatus(zone, '2026-12-25', strict).level, LEVELS.NONE);
});

test('dayStatus: a driven hunt wins, in or out of season', () => {
  const events = [
    { uid: 'a', summary: 'Battue sanglier', start: '2026-12-07', end: '2026-12-08' },
    { uid: 'b', summary: 'Battue administrative', start: '2026-07-01', end: '2026-07-03' },
  ];
  const withEvents = zoneOptions(config, events);
  const monday = dayStatus(zone, '2026-12-07', withEvents);
  assert.equal(monday.level, LEVELS.DRIVEN_HUNT);
  assert.equal(monday.drivenHunts[0].summary, 'Battue sanglier');
  assert.equal(dayStatus(zone, '2026-07-02', withEvents).level, LEVELS.DRIVEN_HUNT);
  assert.equal(dayStatus(zone, '2026-07-03', withEvents).level, LEVELS.NONE, 'end is exclusive');
});

test('nextHuntingDay and nextQuietDay', () => {
  assert.deepEqual(
    { ...nextHuntingDay(zone, '2026-12-07', options), drivenHunts: undefined },
    {
      date: '2026-12-09',
      level: LEVELS.HUNTING,
      reason: REASONS.WEEKDAY,
      drivenHunts: undefined,
      daysUntil: 2,
    },
  );
  assert.equal(nextHuntingDay(zone, '2026-12-09', options).daysUntil, 0, 'today counts');
  // After the closing: the next hunting day is the first Wed/Sat/Sun of the
  // next season (Tuesday 15 September 2026 opens, Wednesday 16 hunts).
  assert.equal(nextHuntingDay(zone, '2026-03-01', options).date, '2026-09-16');
  assert.equal(nextQuietDay(zone, '2026-12-12', options).date, '2026-12-14');
  const everyDay = { ...zone, weekdays: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] };
  const allYear = zoneOptions(normalizeConfig({ season_start: '01/01', season_end: '31/12' }), []);
  assert.equal(nextQuietDay(everyDay, '2026-12-07', allYear), null);
  assert.equal(
    nextHuntingDay(
      { ...zone, weekdays: [] },
      '2026-07-01',
      zoneOptions(normalizeConfig({ holidays_are_hunting_days: false }), []),
    ),
    null,
  );
});

test('upcomingDays lists a week, today included', () => {
  const week = upcomingDays(zone, '2026-12-07', 7, options);
  assert.deepEqual(
    week.map((d) => d.level),
    [0, 0, 1, 0, 0, 1, 1],
  );
});
