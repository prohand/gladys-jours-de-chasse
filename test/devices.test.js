import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEVICE_FEATURE_CATEGORIES,
  DEVICE_FEATURE_TYPES,
  DEVICE_FEATURE_UNITS,
} from '@gladysassistant/integration-sdk';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { buildDiscoveredDevices, findZoneByExternalId } from '../src/devices/index.js';
import { ZONE_FEATURES, describeNextDay, zoneSnapshot, zoneStates } from '../src/devices/zone.js';
import { getZones, normalizeConfig } from '../src/config.js';
import { zoneOptions } from '../src/hunting.js';

const gladys = createFakeGladys();
const config = normalizeConfig({
  zone_1_name: 'Forêt',
  zone_2_name: 'Marais',
  zone_2_days: ['sun'],
  zone_3_name: 'Bois',
});

test('one device per configured zone', () => {
  const devices = buildDiscoveredDevices(gladys, config);
  assert.deepEqual(
    devices.map((d) => d.name),
    ['Chasse – Forêt', 'Chasse – Marais', 'Chasse – Bois'],
  );
  assert.equal(buildDiscoveredDevices(gladys, normalizeConfig({ zone_1_name: '' })).length, 0);
});

test('Gladys accepts the discovery payload', async () => {
  // The SDK fake checks it like the host API: external_id prefix, known
  // category/type/unit, and the feature columns Gladys stores NOT NULL.
  const fresh = createFakeGladys();
  await fresh.publishDiscoveredDevices(buildDiscoveredDevices(fresh, config));
  assert.equal(fresh.fake.discoveredDevices.length, 3);
});

test('every feature carries the columns Gladys needs to create it', () => {
  for (const device of buildDiscoveredDevices(gladys, config)) {
    for (const feature of device.features) {
      const where = `${device.name} / ${feature.name ?? feature.external_id}`;
      assert.ok(typeof feature.name === 'string' && feature.name.length > 0, `${where}: name`);
      assert.ok(Number.isFinite(feature.min), `${where}: min must be a finite number`);
      assert.ok(Number.isFinite(feature.max), `${where}: max must be a finite number`);
      assert.ok(feature.min <= feature.max, `${where}: min must not exceed max`);
      assert.equal(typeof feature.read_only, 'boolean', `${where}: read_only`);
      assert.equal(typeof feature.has_feedback, 'boolean', `${where}: has_feedback`);
    }
  }
});

test('the zone features use the SDK constants', () => {
  const [device] = buildDiscoveredDevices(gladys, config);
  const byKey = Object.fromEntries(device.features.map((f) => [f.external_id.split(':').pop(), f]));
  assert.equal(byKey[ZONE_FEATURES.TODAY].category, DEVICE_FEATURE_CATEGORIES.RISK);
  assert.equal(byKey[ZONE_FEATURES.TODAY].type, DEVICE_FEATURE_TYPES.RISK.INTEGER);
  assert.equal(byKey[ZONE_FEATURES.TODAY].max, 2);
  assert.equal(byKey[ZONE_FEATURES.TOMORROW].category, DEVICE_FEATURE_CATEGORIES.RISK);
  assert.equal(byKey[ZONE_FEATURES.DAYS_UNTIL_NEXT].unit, DEVICE_FEATURE_UNITS.DAYS);
  assert.equal(byKey[ZONE_FEATURES.NEXT_DAY].type, DEVICE_FEATURE_TYPES.TEXT.TEXT);
  assert.ok(device.features.every((f) => f.read_only));
  assert.equal(device.poll_frequency, undefined, 'the service pushes the states, no polling');
});

test('external ids follow the zone slot, not its name', () => {
  const renamed = normalizeConfig({ zone_1_name: 'Autre nom' });
  const [before] = buildDiscoveredDevices(gladys, config);
  const [after] = buildDiscoveredDevices(gladys, renamed);
  assert.equal(before.external_id, after.external_id);
  assert.equal(before.external_id, gladys.externalIds('zone', 'zone-1').device);
  const ids = buildDiscoveredDevices(gladys, config).map((d) => d.external_id);
  assert.equal(new Set(ids).size, ids.length);
});

test('findZoneByExternalId routes a device back to its zone', () => {
  const [, marais] = buildDiscoveredDevices(gladys, config);
  assert.equal(findZoneByExternalId(gladys, config, marais.external_id).name, 'Marais');
  assert.equal(findZoneByExternalId(gladys, config, 'ext:unknown'), undefined);
});

test('zoneStates publishes the levels, the countdown and the next day', async () => {
  const [zone] = getZones(config);
  const snapshot = zoneSnapshot(zone, '2026-12-07', zoneOptions(config, []));
  const fresh = createFakeGladys();
  await fresh.publishStates(zoneStates(fresh, snapshot));
  const ids = fresh.externalIds('zone', 'zone-1');
  assert.equal(fresh.fake.lastState(ids.feature('today')), 0);
  assert.equal(fresh.fake.lastState(ids.feature('tomorrow')), 0);
  assert.equal(fresh.fake.lastState(ids.feature('days_until_next')), 2);
  assert.match(fresh.fake.lastState(ids.feature('next_day')), /^mer\. 09\/12 – Jour de chasse$/);
  assert.equal(describeNextDay(null), 'Aucun');
});
