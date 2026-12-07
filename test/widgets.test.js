import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateWidgetContent } from '@gladysassistant/integration-sdk';
import { HUNTING_DAYS_WIDGET, WIDGETS, refreshWidgets } from '../src/widgets.js';
import { CALENDAR_URL, allDayEvent, ics, setup } from './helpers/setup.js';

const rawConfig = {
  zone_1_name: 'Forêt',
  zone_1_calendar_url: CALENDAR_URL,
  zone_2_name: 'Marais',
  zone_2_days: ['sun'],
};

function register({ gladys, service, state }) {
  for (const [key, widget] of Object.entries(WIDGETS)) {
    gladys.onWidgetGet(key, (request) =>
      widget.get(gladys, { ...request, config: state.config, service }),
    );
    gladys.onWidgetAction(key, (actionKey, params, { settings }) =>
      widget.action(gladys, { actionKey, params, settings, config: state.config, service }),
    );
  }
}

async function content(ctx, request) {
  const ack = await ctx.gladys.fake.widgetGet(HUNTING_DAYS_WIDGET, request);
  assert.equal(ack.success, true, ack.error);
  return ack.data.content;
}

test('every zone: the week, today per zone and the season, within the budget', async () => {
  const ctx = setup({
    config: rawConfig,
    feed: ics(allDayEvent('a', '2026-12-12', 'Battue sanglier')),
  });
  register(ctx);
  await ctx.service.tick();
  const widget = await content(ctx, { settings: {}, language: 'fr', units: 'metric' });
  assert.deepEqual(validateWidgetContent(widget), [], 'rendered exactly as sent');

  const list = widget.components.find((c) => c.type === 'card-list');
  assert.deepEqual(
    list.items.map((item) => [item.title, item.subtitle, item.badge.text]),
    [
      ['mercredi 9 décembre', 'Forêt · Jour de chasse de la semaine', 'Jour de chasse'],
      ['samedi 12 décembre', 'Forêt · Battue annoncée', 'Battue'],
      ['dimanche 13 décembre', 'Forêt · Jour de chasse de la semaine', 'Jour de chasse'],
      ['dimanche 13 décembre', 'Marais · Jour de chasse de la semaine', 'Jour de chasse'],
    ],
  );
  assert.equal(list.items[1].description, 'Battue sanglier');

  const status = widget.components.find((c) => c.type === 'status');
  assert.deepEqual(
    status.items.map((item) => [item.label, item.value]),
    [
      ['Forêt', 'Pas de chasse'],
      ['Marais', 'Pas de chasse'],
      ['Saison', "Ouverte jusqu'au 28/02"],
    ],
  );
  assert.ok(
    widget.components.some((c) => c.type === 'button'),
    'a calendar: a refresh button',
  );
});

test('one zone: the next hunting day and the next quiet day as tiles, in German', async () => {
  const ctx = setup({ config: rawConfig, at: '2026-12-12T10:00:00Z' }); // Saturday
  register(ctx);
  const zone = ctx.gladys.externalIds('zone', 'zone-1').device;
  const widget = await content(ctx, { settings: { zone }, language: 'de', units: 'metric' });
  assert.deepEqual(validateWidgetContent(widget), []);
  const tiles = widget.components.filter((c) => c.type === 'value');
  assert.deepEqual(
    tiles.map((tile) => tile.label),
    ['Nächster Jagdtag', 'Nächster Ruhetag'],
  );
  assert.equal(tiles[0].value, 'Heute');
  assert.match(tiles[1].value, /^Mo\.? 14\/12$/, 'Monday 14/12');
  const status = widget.components.find((c) => c.type === 'status');
  assert.equal(status.items.length, 2, 'only the chosen zone, then the season');
  assert.equal(status.items[0].value, 'Jagdtag');
});

test('out of season, without calendar: a text and no button, in Spanish', async () => {
  const ctx = setup({ config: { zone_1_name: 'Bosque' }, at: '2026-06-01T10:00:00Z' });
  register(ctx);
  const widget = await content(ctx, { settings: {}, language: 'es', units: 'metric' });
  assert.deepEqual(validateWidgetContent(widget), []);
  assert.deepEqual(
    widget.components.map((c) => c.type),
    ['text', 'status'],
  );
  assert.match(widget.components[0].text, /Sin caza/);
  assert.equal(widget.components[1].items.at(-1).value, 'Cerrada, abre el 15/09');
});

test('no zone configured: the widget says how to add one', async () => {
  const ctx = setup({ config: { zone_1_name: '' } });
  register(ctx);
  const widget = await content(ctx, { settings: {}, language: 'en', units: 'metric' });
  assert.deepEqual(validateWidgetContent(widget), []);
  assert.match(widget.components[0].text, /Add a hunting zone/);
});

test('the refresh button downloads the calendars and answers with a toast', async () => {
  const ctx = setup({ config: rawConfig });
  register(ctx);
  const ack = await ctx.gladys.fake.widgetAction(
    HUNTING_DAYS_WIDGET,
    'refresh',
    {},
    { settings: {} },
  );
  assert.equal(ack.success, true);
  assert.equal(ack.data.message.fr, '1 calendrier(s) téléchargé(s)');
  assert.equal(ctx.server.requests, 1);

  ctx.server.status = 503;
  const failed = await ctx.gladys.fake.widgetAction(
    HUNTING_DAYS_WIDGET,
    'refresh',
    {},
    { settings: {} },
  );
  assert.equal(failed.data.message.en, '1 calendar(s) unreachable');

  const unknown = await ctx.gladys.fake.widgetAction(
    HUNTING_DAYS_WIDGET,
    'nope',
    {},
    { settings: {} },
  );
  assert.equal(unknown.success, false);
});

test('refreshWidgets nudges every declared widget', () => {
  const ctx = setup();
  refreshWidgets(ctx.gladys);
  assert.deepEqual(
    ctx.gladys.fake.widgetRefreshes.map((r) => r.key ?? r),
    [HUNTING_DAYS_WIDGET],
  );
});
