// -----------------------------------------------------------------------------
// Runtime of the integration: the hunting calendar of every zone, kept up to
// date and pushed to Gladys.
//
//   - every minute (`tick`), the day of every zone is recomputed locally and
//     the changed states are published; the online calendars of driven hunts
//     are downloaded again when they are older than the configured interval;
//   - the scene triggers fire on the transitions it observes: the level of
//     the day changed, a driven hunt was announced, the season opened or
//     closed. What it saw last is kept in /data (src/store.js), so a restart
//     neither misses a transition nor replays old ones.
//
// The service never fires a trigger from a scene action: `refresh` only
// downloads and recomputes, and the transitions it reveals fire like on any
// tick (a scene action that triggers its own scene would loop otherwise —
// here the event describes the calendar, not the action).
// -----------------------------------------------------------------------------

import { DEVICE_TRANSPORTS, createLogger } from '@gladysassistant/integration-sdk';
import { getZones } from './config.js';
import {
  LEVEL_KEYS,
  addDays,
  daysBetween,
  localDate,
  seasonState,
  zoneOptions,
} from './hunting.js';
import { downloadIcs, parseIcs } from './ical.js';
import { formatDay, translate } from './i18n.js';
import { describeNextDay, zoneIds, zoneSnapshot, zoneStates } from './devices/zone.js';

const logger = createLogger({ name: 'service' });

// Scene trigger keys, as declared in the manifest `scene_triggers`.
export const SCENE_TRIGGERS = {
  HUNTING_STATUS_CHANGED: 'hunting_status_changed',
  DRIVEN_HUNT_ANNOUNCED: 'driven_hunt_announced',
  SEASON_CHANGED: 'season_changed',
};

const TICK_MS = 60_000;
// An unchanged state is re-sent every 6 hours, so it stays recently dated.
const HEARTBEAT_MS = 6 * 60 * 60 * 1000;
// At most this many "driven hunt announced" events per calendar download: a
// calendar filled in one go for the whole season is one burst, not fifty.
const MAX_ANNOUNCES_PER_REFRESH = 10;
// A failed download is retried after this delay, not at the next minute.
const RETRY_AFTER_FAILURE_MS = 15 * 60 * 1000;

/**
 * @param {import('@gladysassistant/integration-sdk').GladysIntegration} gladys
 * @param {{
 *   getConfig: () => ReturnType<import('./config.js').normalizeConfig>,
 *   store: ReturnType<import('./store.js').createStore>,
 *   fetch?: typeof fetch,
 *   now?: () => number,
 *   onChange?: () => void,
 * }} options
 */
export function createService(gladys, { getConfig, store, fetch, now = Date.now, onChange }) {
  // zone id → { url, events, fetchedAt, failedAt, error }
  const calendars = new Map();
  let timer = null;
  let queue = Promise.resolve();

  // Serialize the ticks, the refreshes and the scene actions: two downloads
  // of the same calendar must not race on the remembered state.
  const serialize = (job) => {
    const run = queue.then(job, job);
    queue = run.catch(() => {});
    return run;
  };

  const today = () => localDate(now(), getConfig().timezone);

  function eventsOf(zone) {
    const calendar = calendars.get(zone.id);
    return calendar && calendar.url === zone.calendarUrl ? calendar.events : [];
  }

  function optionsOf(zone) {
    return zoneOptions(getConfig(), eventsOf(zone));
  }

  /** Snapshot of a zone on a date (today by default). */
  function snapshot(zone, date = today()) {
    return zoneSnapshot(zone, date, optionsOf(zone));
  }

  function isDue(zone, calendar, force) {
    if (!calendar || calendar.url !== zone.calendarUrl) {
      return true;
    }
    const age = now() - (calendar.error ? calendar.failedAt : calendar.fetchedAt);
    if (calendar.error) {
      return force || age >= RETRY_AFTER_FAILURE_MS;
    }
    return force || age >= getConfig().calendar_refresh_hours * 3_600_000;
  }

  async function announceNewDrivenHunts(zone, events) {
    const known = store.get('driven_hunts') ?? {};
    const previous = known[zone.id];
    const uids = events.map((event) => event.uid);
    known[zone.id] = { url: zone.calendarUrl, uids };
    store.set('driven_hunts', known);
    // First download of this calendar: it is the baseline, nothing is "new".
    if (!previous || previous.url !== zone.calendarUrl) {
      return;
    }
    const seen = new Set(previous.uids);
    const date = today();
    const fresh = events.filter((event) => !seen.has(event.uid) && event.end > date);
    for (const event of fresh.slice(0, MAX_ANNOUNCES_PER_REFRESH)) {
      await gladys.publishSceneEvent(SCENE_TRIGGERS.DRIVEN_HUNT_ANNOUNCED, {
        device: zoneIds(gladys, zone).device,
        zone: zone.name,
        date: event.start,
        date_label: formatDay(event.start, 'fr'),
        days_until: Math.max(0, daysBetween(date, event.start)),
        title: event.summary.slice(0, 1000),
        location: event.location.slice(0, 1000),
        starts_at: event.startsAt,
      });
    }
  }

  async function refreshZone(zone) {
    const previous = calendars.get(zone.id);
    try {
      const text = await downloadIcs(zone.calendarUrl, { fetch });
      const events = parseIcs(text, { timeZone: getConfig().timezone, today: today() });
      calendars.set(zone.id, { url: zone.calendarUrl, events, fetchedAt: now(), error: null });
      logger.info(`Calendar of ${zone.id} downloaded: ${events.length} upcoming driven hunt(s)`);
      await announceNewDrivenHunts(zone, events);
    } catch (err) {
      // Keep the events of the last good download: a calendar that is
      // briefly unreachable still knows the driven hunts already announced.
      const kept = previous && previous.url === zone.calendarUrl ? previous : null;
      calendars.set(zone.id, {
        url: zone.calendarUrl,
        events: kept?.events ?? [],
        fetchedAt: kept?.fetchedAt ?? null,
        failedAt: now(),
        error: err.message,
      });
      logger.warn(`Calendar of ${zone.id} not downloaded: ${err.message}`);
    }
  }

  /**
   * Download the calendars that are due (or all of them with `force`).
   * Resolves the number of calendars downloaded and failed.
   */
  async function refreshCalendars({ force = false } = {}) {
    const zones = getZones(getConfig());
    // Forget the calendars of the zones removed or emptied.
    for (const id of calendars.keys()) {
      if (!zones.some((zone) => zone.id === id && zone.calendarUrl)) {
        calendars.delete(id);
      }
    }
    let downloaded = 0;
    for (const zone of zones.filter((z) => z.calendarUrl)) {
      if (isDue(zone, calendars.get(zone.id), force)) {
        await refreshZone(zone);
        downloaded += 1;
      }
    }
    if (downloaded > 0) {
      await publishTransports();
      await publishConnectionStatus();
    }
    return { downloaded, failed: failedZones().length };
  }

  function failedZones() {
    return getZones(getConfig()).filter(
      (zone) => zone.calendarUrl && calendars.get(zone.id)?.error,
    );
  }

  /** Recompute every zone, publish the changed states, fire the transitions. */
  async function evaluate() {
    const config = getConfig();
    const date = today();
    const zones = getZones(config);
    const snapshots = zones.map((zone) => snapshot(zone, date));

    let changed = false;
    if (snapshots.length > 0) {
      const { count } = await gladys.publishChangedStates(
        snapshots.flatMap((s) => zoneStates(gladys, s)),
        { heartbeat: HEARTBEAT_MS },
      );
      changed = count > 0;
    }

    // Level of the day, per zone.
    const levels = store.get('levels') ?? {};
    const nextLevels = {};
    for (const s of snapshots) {
      const before = levels[s.zone.id];
      nextLevels[s.zone.id] = { date, level: s.today.level };
      if (before && before.level !== s.today.level) {
        await gladys.publishSceneEvent(SCENE_TRIGGERS.HUNTING_STATUS_CHANGED, {
          device: zoneIds(gladys, s.zone).device,
          zone: s.zone.name,
          level: LEVEL_KEYS[s.today.level],
          level_value: s.today.level,
          previous_level: LEVEL_KEYS[before.level] ?? null,
          reason: s.today.reason,
          next_day: describeNextDay(s.next),
        });
        changed = true;
      }
    }
    if (JSON.stringify(levels) !== JSON.stringify(nextLevels)) {
      store.set('levels', nextLevels);
    }

    // Season: one state for the whole integration.
    const season = seasonState(date, config.season);
    const before = store.get('season');
    if (!before || before.open !== season.open) {
      store.set('season', { open: season.open });
      if (before) {
        await gladys.publishSceneEvent(SCENE_TRIGGERS.SEASON_CHANGED, {
          state: season.open ? 'open' : 'closed',
          changes_on: season.changesOn,
        });
        changed = true;
      }
    }

    if (changed) {
      onChange?.();
    }
    return snapshots;
  }

  /** Per-zone transport badge: only the zones reading an online calendar. */
  function transportEntries() {
    return getZones(getConfig())
      .filter((zone) => zone.calendarUrl)
      .map((zone) => {
        const calendar = calendars.get(zone.id);
        const external_id = zoneIds(gladys, zone).device;
        if (!calendar?.error) {
          return { external_id, transport: DEVICE_TRANSPORTS.CLOUD };
        }
        if (calendar.fetchedAt) {
          return {
            external_id,
            transport: DEVICE_TRANSPORTS.CLOUD,
            degraded: true,
            message: translate(
              (lang) =>
                ({
                  en: 'Calendar unreachable: driven hunts of the last download',
                  fr: 'Calendrier injoignable : battues du dernier téléchargement',
                  de: 'Kalender nicht erreichbar: Drückjagden des letzten Downloads',
                  es: 'Calendario inaccesible: batidas de la última descarga',
                })[lang],
            ),
          };
        }
        return { external_id, transport: DEVICE_TRANSPORTS.UNREACHABLE };
      });
  }

  async function publishTransports() {
    const entries = transportEntries();
    if (entries.length > 0) {
      await gladys.publishTransports(entries);
    }
  }

  async function publishConnectionStatus() {
    const failed = failedZones();
    if (failed.length === 0) {
      await gladys.setConnectionStatus(true);
      return;
    }
    const names = failed.map((zone) => zone.name).join(', ');
    await gladys.setConnectionStatus(false, {
      en: `Calendar not downloaded: ${names}. Check its address.`,
      fr: `Calendrier non téléchargé : ${names}. Vérifiez son adresse.`,
      de: `Kalender nicht heruntergeladen: ${names}. Prüfen Sie die Adresse.`,
      es: `Calendario no descargado: ${names}. Compruebe su dirección.`,
    });
  }

  /** One pass: download what is due, then recompute and publish. */
  function tick({ force = false } = {}) {
    return serialize(async () => {
      const result = await refreshCalendars({ force });
      await evaluate();
      return result;
    });
  }

  return {
    today,
    snapshot,
    eventsOf,
    calendarOf: (zone) => calendars.get(zone.id),
    transportEntries,
    tick,

    /** Called on (re)connection and on config update. */
    async restart() {
      await serialize(async () => {
        await publishTransports();
        await publishConnectionStatus();
      });
      return tick();
    },

    /** Upcoming driven hunts of every zone, sorted by date. */
    upcomingDrivenHunts(days) {
      const from = today();
      const to = addDays(from, days);
      return getZones(getConfig())
        .flatMap((zone) =>
          eventsOf(zone)
            .filter((event) => event.end > from && event.start < to)
            .map((event) => ({ zone, event })),
        )
        .sort((a, b) => a.event.start.localeCompare(b.event.start));
    },

    start() {
      if (!timer) {
        timer = setInterval(() => {
          tick().catch((err) => logger.error('Tick failed', err));
        }, TICK_MS);
        timer.unref?.();
      }
    },

    stop() {
      clearInterval(timer);
      timer = null;
    },
  };
}
