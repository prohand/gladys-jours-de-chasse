// -----------------------------------------------------------------------------
// Scene actions (manifest `scene_actions`), registered by index.js with
// `gladys.onSceneAction(key, ...)`.
//
//   - check_day: "is there hunting in this zone on that day?" — the action a
//     scene runs before suggesting a walk, gating the next actions on its
//     outputs (hunting, driven_hunt, next_quiet_day...);
//   - refresh_calendars: download the online calendars of driven hunts now.
//
// `fields` arrive RESOLVED (scene variables substituted, defaults applied); a
// `"source": "devices"` field is the external id of the chosen zone device.
// Throwing fails this action only; the scene logs it and continues.
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';
import { findZoneByExternalId } from './devices/index.js';
import {
  LEVELS,
  LEVEL_KEYS,
  addDays,
  dayStatus,
  nextHuntingDay,
  nextQuietDay,
  zoneOptions,
} from './hunting.js';
import { LEVEL_LABELS } from './i18n.js';

const logger = createLogger({ name: 'scenes' });

// How far `days_ahead` may look (the online calendars cover about a year).
const MAX_DAYS_AHEAD = 365;

/**
 * Parse the optional `date` field: '2026-12-13', '13/12/2026' or '13/12'
 * (the next such date). Resolves 'YYYY-MM-DD' or null when empty.
 */
export function parseDateField(raw, today) {
  const text = String(raw ?? '').trim();
  if (text === '') {
    return null;
  }
  let iso = null;
  const isoMatch = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  const frMatch = text.match(/^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{4}))?$/);
  if (isoMatch) {
    iso = `${isoMatch[1]}-${isoMatch[2].padStart(2, '0')}-${isoMatch[3].padStart(2, '0')}`;
  } else if (frMatch) {
    const [, d, m, y] = frMatch;
    const year = y ?? today.slice(0, 4);
    iso = `${year}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
    if (!y && iso < today) {
      iso = `${Number(year) + 1}${iso.slice(4)}`;
    }
  }
  const valid = iso && new Date(`${iso}T00:00:00Z`).toISOString().slice(0, 10) === iso;
  if (!valid) {
    throw new Error(`Invalid date "${text}": use YYYY-MM-DD or DD/MM/YYYY`);
  }
  return iso;
}

export const SCENE_ACTIONS = {
  async check_day(gladys, { fields, config, service }) {
    const zone = findZoneByExternalId(gladys, config, fields.device);
    if (!zone) {
      throw new Error('This hunting zone is no longer configured');
    }
    const today = service.today();
    const daysAhead = Math.min(MAX_DAYS_AHEAD, Math.max(0, Math.round(Number(fields.days_ahead))));
    const date = parseDateField(fields.date, today) ?? addDays(today, daysAhead || 0);
    logger.info(`Scene action check_day <- ${zone.id} on ${date}`);

    const options = zoneOptions(config, service.eventsOf(zone));
    const status = dayStatus(zone, date, options);
    const next = nextHuntingDay(zone, date, options);
    const quiet = nextQuietDay(zone, date, options);
    const drivenHunt = status.drivenHunts[0];
    return {
      date,
      hunting: status.level >= LEVELS.HUNTING,
      driven_hunt: status.level === LEVELS.DRIVEN_HUNT,
      level: status.level,
      level_key: LEVEL_KEYS[status.level],
      level_label: LEVEL_LABELS[status.level].fr,
      reason: status.reason,
      driven_hunt_title: drivenHunt?.summary ?? '',
      next_hunting_day: next?.date ?? '',
      days_until_next: next ? next.daysUntil : -1,
      next_quiet_day: quiet?.date ?? '',
    };
  },

  async refresh_calendars(_gladys, { service }) {
    logger.info('Scene action refresh_calendars');
    const { downloaded, failed } = await service.tick({ force: true });
    return {
      downloaded,
      failed,
      upcoming_driven_hunts: service.upcomingDrivenHunts(7).length,
    };
  },
};
