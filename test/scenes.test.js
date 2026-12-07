import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SCENE_ACTIONS, parseDateField } from '../src/scenes.js';
import { CALENDAR_URL, allDayEvent, ics, setup } from './helpers/setup.js';

const rawConfig = { zone_1_name: 'Forêt', zone_1_calendar_url: CALENDAR_URL };

// Register the handlers like index.js does, then run them through the fake
// Gladys: the ack is what the scene receives.
function register({ gladys, service, state }) {
  for (const [key, handler] of Object.entries(SCENE_ACTIONS)) {
    gladys.onSceneAction(key, (fields) =>
      handler(gladys, { fields, config: state.config, service }),
    );
  }
}

test('check_day: a quiet Monday, and the next hunting day', async () => {
  const ctx = setup({ config: rawConfig });
  register(ctx);
  const device = ctx.gladys.externalIds('zone', 'zone-1').device;
  const ack = await ctx.gladys.fake.sceneAction('check_day', { device, days_ahead: 0 });
  assert.equal(ack.success, true);
  assert.deepEqual(ack.data.outputs, {
    date: '2026-12-07',
    hunting: false,
    driven_hunt: false,
    level: 0,
    level_key: 'none',
    level_label: 'Pas de chasse',
    reason: 'rest_day',
    driven_hunt_title: '',
    next_hunting_day: '2026-12-09',
    days_until_next: 2,
    next_quiet_day: '2026-12-07',
  });
});

test('check_day: a driven hunt on a given date', async () => {
  const ctx = setup({
    config: rawConfig,
    feed: ics(allDayEvent('a', '2026-12-10', 'Battue au grand gibier')),
  });
  register(ctx);
  await ctx.service.tick();
  const device = ctx.gladys.externalIds('zone', 'zone-1').device;
  const {
    data: { outputs: data },
  } = await ctx.gladys.fake.sceneAction('check_day', { device, date: '10/12' });
  assert.equal(data.date, '2026-12-10');
  assert.equal(data.driven_hunt, true);
  assert.equal(data.hunting, true);
  assert.equal(data.driven_hunt_title, 'Battue au grand gibier');
  assert.equal(data.next_quiet_day, '2026-12-11');

  const tomorrow = await ctx.gladys.fake.sceneAction('check_day', { device, days_ahead: 2 });
  assert.equal(tomorrow.data.outputs.date, '2026-12-09');
  assert.equal(tomorrow.data.outputs.reason, 'weekday');
});

test('check_day fails on an unknown zone or an invalid date', async () => {
  const ctx = setup({ config: rawConfig });
  register(ctx);
  const unknown = await ctx.gladys.fake.sceneAction('check_day', { device: 'ext:gone' });
  assert.equal(unknown.success, false);
  const device = ctx.gladys.externalIds('zone', 'zone-1').device;
  const invalid = await ctx.gladys.fake.sceneAction('check_day', { device, date: '31/02/2027' });
  assert.equal(invalid.success, false);
  assert.match(invalid.error, /Invalid date/);
});

test('parseDateField', () => {
  assert.equal(parseDateField('', '2026-12-07'), null);
  assert.equal(parseDateField('2027-01-03', '2026-12-07'), '2027-01-03');
  assert.equal(parseDateField('2027-01-03T08:00:00Z', '2026-12-07'), '2027-01-03');
  assert.equal(parseDateField('3/1/2027', '2026-12-07'), '2027-01-03');
  assert.equal(parseDateField('03/01', '2026-12-07'), '2027-01-03', 'the next 3 January');
  assert.equal(parseDateField('25/12', '2026-12-07'), '2026-12-25');
  assert.throws(() => parseDateField('demain', '2026-12-07'), /Invalid date/);
});

test('refresh_calendars downloads now and counts the coming driven hunts', async () => {
  const ctx = setup({
    config: rawConfig,
    feed: ics(allDayEvent('a', '2026-12-12'), allDayEvent('b', '2027-01-30')),
  });
  register(ctx);
  await ctx.service.tick();
  const ack = await ctx.gladys.fake.sceneAction('refresh_calendars', {});
  assert.deepEqual(ack, {
    success: true,
    data: { outputs: { downloaded: 1, failed: 0, upcoming_driven_hunts: 1 } },
  });
  assert.equal(ctx.server.requests, 2, 'forced, even within the refresh interval');
  assert.equal(
    ctx.gladys.fake.sceneEvents.length,
    0,
    'the action fires no trigger on its own (nothing new in the calendar)',
  );
});
