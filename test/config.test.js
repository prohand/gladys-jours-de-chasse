import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  DEFAULT_CONFIG,
  getZones,
  normalizeCalendarUrl,
  normalizeConfig,
  parseDayMonth,
} from '../src/config.js';

const manifest = JSON.parse(
  await readFile(new URL('../gladys-assistant-integration.json', import.meta.url), 'utf8'),
);

test('every value field of the config_schema has a default in DEFAULT_CONFIG', () => {
  for (const field of manifest.config_schema.filter((f) => f.type !== 'section')) {
    assert.ok(field.key in DEFAULT_CONFIG, `${field.key} is missing from DEFAULT_CONFIG`);
  }
});

test('normalizeConfig applies the defaults', () => {
  const config = normalizeConfig();
  assert.deepEqual(config.season, { start: { day: 15, month: 9 }, end: { day: 28, month: 2 } });
  assert.equal(config.holidays_are_hunting_days, true);
  assert.equal(config.timezone, 'Europe/Paris');
  assert.equal(config.calendar_refresh_hours, 6);
});

test('normalizeConfig forces the types and falls back on invalid values', () => {
  const config = normalizeConfig({
    season_start: '31/02',
    season_end: '10-01',
    holidays_are_hunting_days: false,
    timezone: 'Mars/Olympus',
    calendar_refresh_hours: '200',
  });
  assert.deepEqual(config.season.start, { day: 15, month: 9 }, 'an impossible date is ignored');
  assert.deepEqual(config.season.end, { day: 10, month: 1 });
  assert.equal(config.holidays_are_hunting_days, false);
  assert.equal(config.timezone, 'Europe/Paris');
  assert.equal(config.calendar_refresh_hours, 48, 'clamped to the maximum');
  assert.equal(normalizeConfig({ calendar_refresh_hours: 'x' }).calendar_refresh_hours, 6);
});

test('parseDayMonth reads the usual French writings', () => {
  assert.deepEqual(parseDayMonth('15/09'), { day: 15, month: 9 });
  assert.deepEqual(parseDayMonth(' 1.9 '), { day: 1, month: 9 });
  assert.deepEqual(parseDayMonth('29-02'), { day: 29, month: 2 });
  assert.equal(parseDayMonth('32/01'), null);
  assert.equal(parseDayMonth('15/13'), null);
  assert.equal(parseDayMonth('septembre'), null);
  assert.equal(parseDayMonth(undefined), null);
});

test('normalizeCalendarUrl accepts http(s) and webcal links only', () => {
  assert.equal(normalizeCalendarUrl(' https://example.org/a.ics '), 'https://example.org/a.ics');
  assert.equal(
    normalizeCalendarUrl('webcal://calendar.example.org/feed.ics'),
    'https://calendar.example.org/feed.ics',
  );
  assert.equal(normalizeCalendarUrl('file:///etc/passwd'), '');
  assert.equal(normalizeCalendarUrl('not a url'), '');
  assert.equal(normalizeCalendarUrl(''), '');
});

test('getZones keeps the named zones, with their slot as identity', () => {
  const zones = getZones(
    normalizeConfig({
      zone_1_name: 'Forêt domaniale',
      zone_1_days: ['sun', 'sat', 'bogus'],
      zone_2_name: '   ',
      zone_3_name: 'Bois communal',
      zone_3_days: 'mon, wed',
      zone_3_calendar_url: 'https://example.org/battues.ics',
    }),
  );
  assert.deepEqual(zones, [
    { slot: 1, id: 'zone-1', name: 'Forêt domaniale', weekdays: ['sun', 'sat'], calendarUrl: '' },
    {
      slot: 3,
      id: 'zone-3',
      name: 'Bois communal',
      weekdays: ['mon', 'wed'],
      calendarUrl: 'https://example.org/battues.ics',
    },
  ]);
});

test('the default configuration has one zone, so the integration works out of the box', () => {
  const zones = getZones(normalizeConfig());
  assert.equal(zones.length, 1);
  assert.deepEqual(zones[0].weekdays, ['sun', 'wed', 'sat']);
});
