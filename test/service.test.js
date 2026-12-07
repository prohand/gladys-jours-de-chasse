import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DEVICE_TRANSPORTS } from '@gladysassistant/integration-sdk';
import { SCENE_TRIGGERS, createService } from '../src/service.js';
import { createStore } from '../src/store.js';
import { normalizeConfig } from '../src/config.js';
import { CALENDAR_URL, DAY, HOUR, allDayEvent, ics, setup } from './helpers/setup.js';

const withCalendar = { zone_1_name: 'Forêt', zone_1_calendar_url: CALENDAR_URL };

test('a tick publishes the states of every zone', async () => {
  const { gladys, service } = setup({ config: { zone_1_name: 'Forêt', zone_2_name: 'Marais' } });
  await service.tick();
  const ids = gladys.externalIds('zone', 'zone-2');
  assert.equal(gladys.fake.lastState(ids.feature('today')), 0); // Monday
  assert.equal(gladys.fake.lastState(ids.feature('days_until_next')), 2);
  assert.equal(gladys.fake.states.length, 8, '4 features x 2 zones');

  await service.tick();
  assert.equal(gladys.fake.states.length, 8, 'unchanged values are not sent again');
});

test('the level of the day fires hunting_status_changed on a transition only', async () => {
  // Tuesday 08/12 23:59 Paris time (UTC+1); Wednesday is a hunting day.
  const { gladys, service, advance } = setup({
    config: { zone_1_name: 'Forêt' },
    at: '2026-12-08T22:59:00Z',
  });
  await service.tick();
  assert.equal(gladys.fake.sceneEvents.length, 0, 'the first tick is the baseline');

  advance(2 * 60_000); // midnight in Paris
  await service.tick();
  const [event] = gladys.fake.sceneEvents;
  assert.equal(event.key, SCENE_TRIGGERS.HUNTING_STATUS_CHANGED);
  assert.deepEqual(event.data, {
    device: gladys.externalIds('zone', 'zone-1').device,
    zone: 'Forêt',
    level: 'hunting',
    level_value: 1,
    previous_level: 'none',
    reason: 'weekday',
    next_day: 'mer. 09/12 – Jour de chasse',
  });

  advance(60_000);
  await service.tick();
  assert.equal(gladys.fake.sceneEvents.length, 1, 'same level: no new event');
});

test('the season fires season_changed when it closes', async () => {
  const { gladys, service, advance } = setup({
    config: { zone_1_name: 'Forêt' },
    at: '2027-02-28T22:30:00Z',
  });
  await service.tick();
  advance(HOUR); // 1 March, 00:30 in Paris
  await service.tick();
  const season = gladys.fake.sceneEvents.find((e) => e.key === SCENE_TRIGGERS.SEASON_CHANGED);
  assert.deepEqual(season.data, { state: 'closed', changes_on: '2027-09-15' });
});

test('a driven hunt from the online calendar raises the level and is announced once', async () => {
  const { gladys, service, server, advance } = setup({
    config: withCalendar,
    feed: ics(allDayEvent('a', '2026-12-12', 'Battue sanglier')),
  });
  await service.tick();
  const ids = gladys.externalIds('zone', 'zone-1');
  assert.equal(server.requests, 1);
  assert.equal(gladys.fake.sceneEvents.length, 0, 'the first download is the baseline');

  // A new driven hunt for today (Monday) appears in the calendar.
  server.feed = ics(
    allDayEvent('a', '2026-12-12', 'Battue sanglier'),
    allDayEvent('b', '2026-12-07', 'Battue de régulation'),
  );
  advance(HOUR);
  await service.tick();
  assert.equal(server.requests, 1, 'downloaded again only after the refresh interval');

  advance(6 * HOUR);
  await service.tick();
  assert.equal(server.requests, 2);
  assert.equal(gladys.fake.lastState(ids.feature('today')), 2);
  const keys = gladys.fake.sceneEvents.map((e) => e.key);
  assert.deepEqual(keys, [
    SCENE_TRIGGERS.DRIVEN_HUNT_ANNOUNCED,
    SCENE_TRIGGERS.HUNTING_STATUS_CHANGED,
  ]);
  assert.deepEqual(gladys.fake.sceneEvents[0].data, {
    device: ids.device,
    zone: 'Forêt',
    date: '2026-12-07',
    date_label: 'lun. 07/12',
    days_until: 0,
    title: 'Battue de régulation',
    location: '',
    starts_at: null,
  });
  assert.equal(gladys.fake.sceneEvents[1].data.level, 'driven_hunt');

  await service.tick({ force: true });
  assert.equal(gladys.fake.sceneEvents.length, 2, 'a known driven hunt is not announced again');
});

test('an unreachable calendar keeps its last events and flags the zone', async () => {
  const { gladys, service, server, advance } = setup({
    config: withCalendar,
    feed: ics(allDayEvent('a', '2026-12-07')),
  });
  await service.tick();
  assert.deepEqual(gladys.fake.transports.at(-1), {
    device_external_id: gladys.externalIds('zone', 'zone-1').device,
    transport: DEVICE_TRANSPORTS.CLOUD,
  });

  server.status = 500;
  advance(7 * HOUR);
  await service.tick();
  const ids = gladys.externalIds('zone', 'zone-1');
  assert.equal(gladys.fake.lastState(ids.feature('today')), 2, 'the known driven hunt stays');
  const entry = gladys.fake.transports.at(-1);
  assert.equal(entry.transport, DEVICE_TRANSPORTS.CLOUD);
  assert.equal(entry.degraded, true);
  assert.ok(entry.message.de);
  assert.equal(gladys.fake.connectionStatus.connected, false);
  assert.match(gladys.fake.connectionStatus.message.fr, /Forêt/);

  // Retried after 15 minutes, not at every tick.
  const requests = server.requests;
  advance(60_000);
  await service.tick();
  assert.equal(server.requests, requests);
  server.status = 200;
  advance(15 * 60_000);
  await service.tick();
  assert.equal(server.requests, requests + 1);
  assert.equal(gladys.fake.connectionStatus.connected, true);
});

test('a calendar never downloaded is unreachable', async () => {
  const { gladys, service, server } = setup({ config: withCalendar });
  server.status = 404;
  await service.tick();
  assert.deepEqual(gladys.fake.transports.at(-1), {
    device_external_id: gladys.externalIds('zone', 'zone-1').device,
    transport: DEVICE_TRANSPORTS.UNREACHABLE,
  });
});

test('a changed calendar address is downloaded at once and is a new baseline', async () => {
  const { gladys, service, server, setConfig } = setup({
    config: withCalendar,
    feed: ics(allDayEvent('a', '2026-12-12')),
  });
  await service.tick();
  server.feed = ics(allDayEvent('z', '2026-12-13'));
  setConfig({ ...withCalendar, zone_1_calendar_url: 'https://other.test/feed.ics' });
  await service.tick();
  assert.equal(server.requests, 2);
  assert.equal(
    gladys.fake.sceneEvents.filter((e) => e.key === SCENE_TRIGGERS.DRIVEN_HUNT_ANNOUNCED).length,
    0,
  );
  const zone = { id: 'zone-1', calendarUrl: 'https://other.test/feed.ics' };
  assert.equal(service.eventsOf(zone)[0].uid, 'z');
});

test('upcomingDrivenHunts lists the driven hunts of every zone by date', async () => {
  const { service } = setup({
    config: withCalendar,
    feed: ics(
      allDayEvent('b', '2026-12-12'),
      allDayEvent('a', '2026-12-08'),
      allDayEvent('far', '2027-01-20'),
    ),
  });
  await service.tick();
  assert.deepEqual(
    service.upcomingDrivenHunts(7).map(({ event }) => event.uid),
    ['a', 'b'],
  );
});

test('the remembered state survives a restart (no replay, no missed transition)', async () => {
  const file = join(mkdtempSync(join(tmpdir(), 'chasse-')), 'state.json');
  const make = (at) => {
    const fake = setup({ config: { zone_1_name: 'Forêt' }, at });
    const service = createService(fake.gladys, {
      getConfig: () => normalizeConfig({ zone_1_name: 'Forêt' }),
      store: createStore(file),
      now: () => Date.parse(at),
    });
    return { gladys: fake.gladys, service };
  };
  const first = make('2026-12-08T12:00:00Z'); // Tuesday
  await first.service.tick();
  assert.equal(JSON.parse(readFileSync(file, 'utf8')).levels['zone-1'].level, 0);

  const restarted = make('2026-12-08T13:00:00Z');
  await restarted.service.tick();
  assert.equal(restarted.gladys.fake.sceneEvents.length, 0, 'same day: nothing replayed');

  const nextDay = make('2026-12-09T09:00:00Z'); // Wednesday, after a night off
  await nextDay.service.tick();
  assert.equal(nextDay.gladys.fake.sceneEvents[0].data.level, 'hunting');
});

test('onChange is called when a state changes, to nudge the widget', async () => {
  const { service, state, advance } = setup({ config: { zone_1_name: 'Forêt' } });
  await service.tick();
  assert.equal(state.changes, 1);
  advance(60_000);
  await service.tick();
  assert.equal(state.changes, 1);
  advance(DAY);
  await service.tick();
  assert.equal(state.changes, 2);
});

test('start and stop the minute ticker', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const { gladys, service } = setup({ config: { zone_1_name: 'Forêt' } });
  service.start();
  service.start(); // idempotent
  t.mock.timers.tick(60_000);
  await new Promise((resolve) => setImmediate(resolve));
  await service.tick();
  assert.ok(gladys.fake.states.length > 0);
  service.stop();
});
