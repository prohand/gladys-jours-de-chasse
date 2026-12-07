// -----------------------------------------------------------------------------
// Device type: a hunting zone (a commune, a forest, the woods around home).
//
// One device per zone configured by the user. Its features answer the
// question a walker asks before leaving: is there hunting there today,
// tomorrow, and when is the next hunting day? The values are computed
// locally from the season, the hunting weekdays and the public holidays, and
// from the zone's online calendar of driven hunts when it has one.
//
// The `risk` features carry a level: 0 no hunting, 1 hunting day, 2 driven
// hunt announced (the strongest reason to walk elsewhere).
// -----------------------------------------------------------------------------

import {
  DEVICE_FEATURE_CATEGORIES,
  DEVICE_FEATURE_TYPES,
  DEVICE_FEATURE_UNITS,
} from '@gladysassistant/integration-sdk';
import { LEVELS, addDays, dayStatus, nextHuntingDay } from '../hunting.js';
import { LEVEL_LABELS, formatDay } from '../i18n.js';

// Feature keys: part of the external ids, never renamed.
export const ZONE_FEATURES = {
  TODAY: 'today',
  TOMORROW: 'tomorrow',
  DAYS_UNTIL_NEXT: 'days_until_next',
  NEXT_DAY: 'next_day',
};

// "No hunting day within a year" on the countdown feature.
export const NO_NEXT_DAY = 400;

/** The ids of a zone device. The slot (zone-1...) is the stable identity. */
export function zoneIds(gladys, zone) {
  return gladys.externalIds('zone', zone.id);
}

/**
 * Discovery payload of a zone. Feature names are in French, the language of
 * the hunting calendars the integration serves; the user can rename them.
 */
export function buildZoneDevice(gladys, zone) {
  const ids = zoneIds(gladys, zone);
  const level = (key, name) => ({
    name,
    external_id: ids.feature(key),
    category: DEVICE_FEATURE_CATEGORIES.RISK,
    type: DEVICE_FEATURE_TYPES.RISK.INTEGER,
    min: LEVELS.NONE,
    max: LEVELS.DRIVEN_HUNT,
    read_only: true,
    has_feedback: false,
    keep_history: true,
  });
  return {
    name: `Chasse – ${zone.name}`,
    external_id: ids.device,
    params: [{ name: 'zone_slot', value: String(zone.slot) }],
    features: [
      level(ZONE_FEATURES.TODAY, "Chasse aujourd'hui"),
      level(ZONE_FEATURES.TOMORROW, 'Chasse demain'),
      {
        name: 'Jours avant la prochaine chasse',
        external_id: ids.feature(ZONE_FEATURES.DAYS_UNTIL_NEXT),
        category: DEVICE_FEATURE_CATEGORIES.DURATION,
        type: DEVICE_FEATURE_TYPES.DURATION.INTEGER,
        unit: DEVICE_FEATURE_UNITS.DAYS,
        min: 0,
        max: NO_NEXT_DAY,
        read_only: true,
        has_feedback: false,
        keep_history: false,
      },
      {
        name: 'Prochain jour de chasse',
        external_id: ids.feature(ZONE_FEATURES.NEXT_DAY),
        category: DEVICE_FEATURE_CATEGORIES.TEXT,
        type: DEVICE_FEATURE_TYPES.TEXT.TEXT,
        min: 0,
        max: 0,
        read_only: true,
        has_feedback: false,
        keep_history: false,
      },
    ],
  };
}

/** "sam. 13/12 – Battue", or "Aucun" when nothing within a year. */
export function describeNextDay(next) {
  if (!next) {
    return 'Aucun';
  }
  return `${formatDay(next.date, 'fr')} – ${LEVEL_LABELS[next.level].fr}`;
}

/**
 * Snapshot of a zone on a date: what its features show, and what the
 * triggers and the widget read.
 */
export function zoneSnapshot(zone, today, options) {
  const todayStatus = dayStatus(zone, today, options);
  const tomorrowStatus = dayStatus(zone, addDays(today, 1), options);
  const next = nextHuntingDay(zone, today, options);
  return { zone, today: todayStatus, tomorrow: tomorrowStatus, next };
}

/** The states of a zone, in the `publishStates` format. */
export function zoneStates(gladys, snapshot) {
  const ids = zoneIds(gladys, snapshot.zone);
  return [
    { device_feature_external_id: ids.feature(ZONE_FEATURES.TODAY), state: snapshot.today.level },
    {
      device_feature_external_id: ids.feature(ZONE_FEATURES.TOMORROW),
      state: snapshot.tomorrow.level,
    },
    {
      device_feature_external_id: ids.feature(ZONE_FEATURES.DAYS_UNTIL_NEXT),
      state: snapshot.next ? snapshot.next.daysUntil : NO_NEXT_DAY,
    },
    {
      device_feature_external_id: ids.feature(ZONE_FEATURES.NEXT_DAY),
      text: describeNextDay(snapshot.next),
    },
  ];
}
