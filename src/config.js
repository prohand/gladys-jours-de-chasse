// -----------------------------------------------------------------------------
// Integration configuration.
//
// The configuration is filled in by the user in Gladys, from the `config_schema`
// declared in `gladys-assistant-integration.json`. The SDK fetches it
// (`gladys.getConfig()`) and notifies every change (`gladys.onConfigUpdated()`).
//
// This module provides the defaults and turns the raw values into the shapes
// the rest of the code works with (season bounds, zones), so nothing else has
// to deal with `undefined` or with strings typed by hand.
// -----------------------------------------------------------------------------

// Keys of the weekdays, in the JavaScript order of Date#getUTCDay() (0 = Sunday).
export const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

// Number of zone slots offered by the configuration screen. A slot number is
// the stable identity of a zone (its external id): renaming a zone keeps its
// device, its history and its scenes.
export const ZONE_SLOTS = [1, 2, 3];

// Time zones of metropolitan France and of the overseas departments, where the
// hunting calendar is set by the prefect: "today" is the local date there.
export const TIMEZONES = [
  'Europe/Paris',
  'America/Guadeloupe',
  'America/Martinique',
  'America/Cayenne',
  'Indian/Reunion',
  'Indian/Mayotte',
  'America/Miquelon',
];

// Defaults: they MUST stay consistent with the `default` values declared in the
// `config_schema` of the manifest (test/manifest.test.js checks it).
export const DEFAULT_CONFIG = {
  // General opening and closing of the season, day/month. The exact dates are
  // set each year by the prefecture of every department.
  season_start: '15/09',
  season_end: '28/02',
  holidays_are_hunting_days: true,
  timezone: 'Europe/Paris',
  // Hours between two downloads of the online calendars of driven hunts.
  calendar_refresh_hours: 6,
  zone_1_name: 'Zone 1',
  zone_1_days: ['wed', 'sat', 'sun'],
  zone_1_calendar_url: '',
  zone_2_name: '',
  zone_2_days: ['wed', 'sat', 'sun'],
  zone_2_calendar_url: '',
  zone_3_name: '',
  zone_3_days: ['wed', 'sat', 'sun'],
  zone_3_calendar_url: '',
};

const MIN_REFRESH_HOURS = 1;
const MAX_REFRESH_HOURS = 48;

/**
 * Parse a "day/month" text ("15/09", "15-09", "15.09", "1/9").
 * Resolves `{ day, month }` (month 1-12), or `null` when it is not a valid date.
 * @param {unknown} text
 */
export function parseDayMonth(text) {
  const match = String(text ?? '')
    .trim()
    .match(/^(\d{1,2})\s*[/.-]\s*(\d{1,2})$/);
  if (!match) {
    return null;
  }
  const day = Number(match[1]);
  const month = Number(match[2]);
  // 2024 is a leap year: 29/02 is accepted, and treated as 28/02 on other years.
  const probe = new Date(Date.UTC(2024, month - 1, day));
  if (month < 1 || month > 12 || probe.getUTCMonth() !== month - 1) {
    return null;
  }
  return { day, month };
}

/**
 * Validate the URL of an online calendar. Only https and http are accepted
 * (`webcal://` is the same feed over http, as calendar apps show it).
 * Resolves the URL to download, or `''` when there is none or it is invalid.
 * @param {unknown} raw
 */
export function normalizeCalendarUrl(raw) {
  const text = String(raw ?? '').trim();
  if (text === '') {
    return '';
  }
  const candidate = text.replace(/^webcals?:\/\//i, 'https://');
  try {
    const url = new URL(candidate);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : '';
  } catch {
    return '';
  }
}

function normalizeWeekdays(raw, fallback) {
  const list = Array.isArray(raw) ? raw : typeof raw === 'string' ? raw.split(',') : fallback;
  return WEEKDAYS.filter((day) => list.map((d) => String(d).trim()).includes(day));
}

/**
 * The configured zones: one per slot whose name is filled in.
 * @param {ReturnType<typeof normalizeConfig>} config
 */
export function getZones(config) {
  return ZONE_SLOTS.map((slot) => {
    const name = String(config[`zone_${slot}_name`] ?? '').trim();
    return {
      slot,
      id: `zone-${slot}`,
      name,
      weekdays: normalizeWeekdays(config[`zone_${slot}_days`], DEFAULT_CONFIG[`zone_${slot}_days`]),
      calendarUrl: normalizeCalendarUrl(config[`zone_${slot}_calendar_url`]),
    };
  }).filter((zone) => zone.name !== '');
}

/**
 * Merge the user config with the defaults and force the types (a form can
 * send numbers as strings).
 * @param {Record<string, unknown>} raw config returned by the SDK
 */
export function normalizeConfig(raw = {}) {
  const config = { ...DEFAULT_CONFIG, ...raw };
  const refresh = Number(config.calendar_refresh_hours);
  return {
    ...config,
    season: {
      start: parseDayMonth(config.season_start) ?? parseDayMonth(DEFAULT_CONFIG.season_start),
      end: parseDayMonth(config.season_end) ?? parseDayMonth(DEFAULT_CONFIG.season_end),
    },
    holidays_are_hunting_days: config.holidays_are_hunting_days !== false,
    timezone: TIMEZONES.includes(config.timezone) ? config.timezone : DEFAULT_CONFIG.timezone,
    calendar_refresh_hours: Number.isFinite(refresh)
      ? Math.min(MAX_REFRESH_HOURS, Math.max(MIN_REFRESH_HOURS, refresh))
      : DEFAULT_CONFIG.calendar_refresh_hours,
  };
}
