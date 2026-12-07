import { test } from 'node:test';
import assert from 'node:assert/strict';
import { downloadIcs, parseIcs } from '../src/ical.js';

const opts = { timeZone: 'Europe/Paris', today: '2026-12-07' };
const ics = (...events) =>
  ['BEGIN:VCALENDAR', 'VERSION:2.0', ...events.flat(), 'END:VCALENDAR'].join('\r\n');
const vevent = (...lines) => ['BEGIN:VEVENT', ...lines, 'END:VEVENT'];

test('parses all-day and timed events into local dates', () => {
  const events = parseIcs(
    ics(
      vevent(
        'UID:a',
        'SUMMARY:Battue au sanglier',
        'DTSTART;VALUE=DATE:20261212',
        'DTEND;VALUE=DATE:20261213',
      ),
      vevent(
        'UID:b',
        'SUMMARY:Battue chevreuil',
        'LOCATION:Bois de la Garenne\\, parking',
        'DTSTART;TZID=Europe/Paris:20261219T083000',
        'DTEND;TZID=Europe/Paris:20261219T170000',
      ),
      // 23:30 UTC is already the next day in Paris.
      vevent('UID:c', 'SUMMARY:Nuit', 'DTSTART:20261226T233000Z', 'DTEND:20261227T003000Z'),
    ),
    opts,
  );
  assert.deepEqual(
    events.map(({ uid, start, end, allDay }) => ({ uid, start, end, allDay })),
    [
      { uid: 'a', start: '2026-12-12', end: '2026-12-13', allDay: true },
      { uid: 'b', start: '2026-12-19', end: '2026-12-20', allDay: false },
      { uid: 'c', start: '2026-12-27', end: '2026-12-28', allDay: false },
    ],
  );
  assert.equal(events[1].location, 'Bois de la Garenne, parking');
  assert.equal(events[1].startsAt, '2026-12-19T07:30:00.000Z', 'Paris is UTC+1 in winter');
});

test('unfolds long lines, handles quoted parameters and multi-day events', () => {
  const events = parseIcs(
    ics(
      vevent(
        'UID:long',
        'SUMMARY:Grande battue de la société de chasse',
        '  communale',
        'DTSTART;TZID="Europe/Paris":20261228T080000',
        'DTEND;VALUE=DATE:20261230',
      ),
      vevent(
        'UID:two',
        'SUMMARY:Deux jours',
        'DTSTART;VALUE=DATE:20261212',
        'DTEND;VALUE=DATE:20261214',
      ),
    ),
    opts,
  );
  assert.equal(events[0].uid, 'two');
  assert.equal(events[0].end, '2026-12-14');
  assert.equal(events[1].summary, 'Grande battue de la société de chasse communale');
  assert.equal(events[1].start, '2026-12-28');
});

test('skips cancelled, past and far future events, and events without a start', () => {
  const events = parseIcs(
    ics(
      vevent('UID:x', 'STATUS:CANCELLED', 'DTSTART;VALUE=DATE:20261212'),
      vevent('UID:old', 'DTSTART;VALUE=DATE:20261101'),
      vevent('UID:far', 'DTSTART;VALUE=DATE:20290101'),
      vevent('UID:none', 'SUMMARY:Sans date'),
      vevent('UID:ok', 'DTSTART;VALUE=DATE:20261206'),
    ),
    opts,
  );
  assert.deepEqual(
    events.map((e) => e.uid),
    ['ok'],
  );
  assert.equal(events[0].end, '2026-12-07', 'a missing DTEND covers the start day');
});

test('expands weekly recurrences with BYDAY, COUNT and EXDATE', () => {
  const events = parseIcs(
    ics(
      vevent(
        'UID:weekly',
        'SUMMARY:Battue du dimanche',
        'DTSTART;TZID=Europe/Paris:20261213T080000',
        'DTEND;TZID=Europe/Paris:20261213T120000',
        'RRULE:FREQ=WEEKLY;BYDAY=SU;COUNT=4',
        'EXDATE;TZID=Europe/Paris:20261227T080000',
      ),
    ),
    opts,
  );
  assert.deepEqual(
    events.map((e) => e.start),
    ['2026-12-13', '2026-12-20', '2027-01-03'],
  );
  assert.equal(new Set(events.map((e) => e.uid)).size, 3, 'one uid per occurrence');
});

test('expands daily recurrences until UNTIL, keeping the wall-clock time across DST', () => {
  const events = parseIcs(
    ics(
      vevent(
        'UID:daily',
        'DTSTART;TZID=Europe/Paris:20270327T090000',
        'RRULE:FREQ=DAILY;UNTIL=20270329T235959Z',
      ),
    ),
    { timeZone: 'Europe/Paris', today: '2027-03-26' },
  );
  assert.deepEqual(
    events.map((e) => e.startsAt),
    ['2027-03-27T08:00:00.000Z', '2027-03-28T07:00:00.000Z', '2027-03-29T07:00:00.000Z'],
  );
});

test('a weekly all-day rule with several days', () => {
  const events = parseIcs(
    ics(vevent('UID:w', 'DTSTART;VALUE=DATE:20261209', 'RRULE:FREQ=WEEKLY;BYDAY=WE,SA;COUNT=3')),
    opts,
  );
  assert.deepEqual(
    events.map((e) => e.start),
    ['2026-12-09', '2026-12-12', '2026-12-16'],
  );
});

test('downloadIcs returns the feed and refuses what is not one', async () => {
  const answer =
    (body, init = {}) =>
    async () =>
      new Response(body, init);
  assert.match(await downloadIcs('https://x.test/a.ics', { fetch: answer(ics()) }), /VCALENDAR/);
  await assert.rejects(
    downloadIcs('https://x.test/a.ics', { fetch: answer('nope', { status: 404 }) }),
    /HTTP 404/,
  );
  await assert.rejects(
    downloadIcs('https://x.test/a.ics', { fetch: answer('<html></html>') }),
    /not an iCalendar feed/,
  );
  await assert.rejects(
    downloadIcs('https://x.test/a.ics', {
      fetch: answer(ics(), { headers: { 'content-length': String(10 * 1024 * 1024) } }),
    }),
    /too large/,
  );
});
