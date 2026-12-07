// -----------------------------------------------------------------------------
// Dashboard widget (manifest `widgets`), registered by index.js with
// `gladys.onWidgetGet` / `gladys.onWidgetAction`.
//
// `hunting_days` answers "can I walk there?" at a glance: the status of every
// zone today, the season, and the hunting days of the coming week, driven
// hunts first in line. A `zone` setting narrows it to one zone and adds the
// next hunting day and the next quiet day as tiles.
//
// The content is declarative (the core renders it with its own theme) and
// localized from the `language` of the dashboard viewer.
// -----------------------------------------------------------------------------

import { WIDGET_COLORS, createLogger } from '@gladysassistant/integration-sdk';
import { getZones } from './config.js';
import { findZoneByExternalId } from './devices/index.js';
import { LEVELS, nextQuietDay, seasonState, upcomingDays, zoneOptions } from './hunting.js';
import {
  LEVEL_LABELS,
  REASON_LABELS,
  formatDay,
  formatDayMonth,
  formatLongDay,
  formatTime,
  languageOf,
  pick,
} from './i18n.js';

const logger = createLogger({ name: 'widgets' });

// Widget key, as declared in the manifest `widgets` field.
export const HUNTING_DAYS_WIDGET = 'hunting_days';

// Keys of the `button` actions the content declares.
const ACTIONS = { REFRESH: 'refresh' };

// Days listed by the widget, today included.
const WEEK = 7;
// Rows of the card list, at most (the core caps a list at 8).
const MAX_ROWS = 8;

const LEVEL_COLORS = [WIDGET_COLORS.SUCCESS, WIDGET_COLORS.WARNING, WIDGET_COLORS.DANGER];

const TEXTS = {
  season: { en: 'Season', fr: 'Saison', de: 'Jagdsaison', es: 'Temporada' },
  openUntil: {
    en: (d) => `Open until ${d}`,
    fr: (d) => `Ouverte jusqu'au ${d}`,
    de: (d) => `Offen bis ${d}`,
    es: (d) => `Abierta hasta el ${d}`,
  },
  closedUntil: {
    en: (d) => `Closed, opens ${d}`,
    fr: (d) => `Fermée, ouvre le ${d}`,
    de: (d) => `Geschlossen, ab ${d}`,
    es: (d) => `Cerrada, abre el ${d}`,
  },
  noHunting: {
    en: 'No hunting in your zones over the next 7 days.',
    fr: 'Pas de chasse dans vos zones ces 7 prochains jours.',
    de: 'Keine Jagd in Ihren Zonen in den nächsten 7 Tagen.',
    es: 'Sin caza en sus zonas en los próximos 7 días.',
  },
  noZone: {
    en: 'Add a hunting zone in the configuration of the integration.',
    fr: "Ajoutez une zone de chasse dans la configuration de l'intégration.",
    de: 'Fügen Sie in der Konfiguration der Integration eine Jagdzone hinzu.',
    es: 'Añada una zona de caza en la configuración de la integración.',
  },
  nextHunt: {
    en: 'Next hunting day',
    fr: 'Prochaine chasse',
    de: 'Nächster Jagdtag',
    es: 'Próxima caza',
  },
  nextQuiet: {
    en: 'Next quiet day',
    fr: 'Prochain jour calme',
    de: 'Nächster Ruhetag',
    es: 'Próximo día tranquilo',
  },
  none: { en: 'None', fr: 'Aucun', de: 'Keiner', es: 'Ninguno' },
  today: { en: 'Today', fr: "Aujourd'hui", de: 'Heute', es: 'Hoy' },
  refresh: { en: 'Refresh', fr: 'Actualiser', de: 'Aktualisieren', es: 'Actualizar' },
  refreshed: {
    en: (n) => `${n} calendar(s) downloaded`,
    fr: (n) => `${n} calendrier(s) téléchargé(s)`,
    de: (n) => `${n} Kalender heruntergeladen`,
    es: (n) => `${n} calendario(s) descargado(s)`,
  },
  refreshFailed: {
    en: (n) => `${n} calendar(s) unreachable`,
    fr: (n) => `${n} calendrier(s) injoignable(s)`,
    de: (n) => `${n} Kalender nicht erreichbar`,
    es: (n) => `${n} calendario(s) inaccesible(s)`,
  },
};

const t = (key, language) => pick(TEXTS[key], language);

function seasonRow(config, today, language) {
  const season = seasonState(today, config.season);
  const value = season.changesOn
    ? t(season.open ? 'openUntil' : 'closedUntil', language)(formatDayMonth(season.changesOn))
    : pick(season.open ? LEVEL_LABELS[LEVELS.HUNTING] : REASON_LABELS.closed_season, language);
  return {
    label: t('season', language),
    icon: 'calendar',
    value,
    color: season.open ? WIDGET_COLORS.WARNING : WIDGET_COLORS.SUCCESS,
  };
}

function dayRow(zone, status, showZone, config, language) {
  const hunt = status.drivenHunts[0];
  const reason = pick(REASON_LABELS[status.reason], language);
  const details = hunt
    ? [hunt.summary, hunt.startsAt ? formatTime(hunt.startsAt, config.timezone) : '', hunt.location]
        .filter(Boolean)
        .join(' · ')
    : '';
  return {
    title: formatLongDay(status.date, language),
    subtitle: showZone ? `${zone.name} · ${reason}` : reason,
    badge: { text: pick(LEVEL_LABELS[status.level], language), color: LEVEL_COLORS[status.level] },
    ...(details ? { description: details.slice(0, 2000) } : {}),
  };
}

/**
 * Content of the widget.
 * @param {object} gladys
 * @param {{ settings?: object, language?: string, config: object, service: object }} request
 */
export function buildHuntingDaysContent(gladys, { settings = {}, language, config, service }) {
  const lang = languageOf(language);
  const today = service.today();
  const selected = settings.zone ? findZoneByExternalId(gladys, config, settings.zone) : null;
  const zones = selected ? [selected] : getZones(config);

  if (zones.length === 0) {
    return { ttl_seconds: 1800, components: [{ type: 'text', text: t('noZone', lang) }] };
  }

  const components = [];

  // One zone: the two dates a walker plans with, as tiles.
  if (selected) {
    const snapshot = service.snapshot(selected, today);
    const quiet = nextQuietDay(selected, today, zoneOptions(config, service.eventsOf(selected)));
    const tileDate = (day) =>
      !day ? t('none', lang) : day.daysUntil === 0 ? t('today', lang) : formatDay(day.date, lang);
    components.push(
      {
        type: 'value',
        label: t('nextHunt', lang),
        icon: 'crosshair',
        value: tileDate(snapshot.next),
        color: snapshot.next ? LEVEL_COLORS[snapshot.next.level] : WIDGET_COLORS.SUCCESS,
      },
      {
        type: 'value',
        label: t('nextQuiet', lang),
        icon: 'sun',
        value: tileDate(quiet),
        color: WIDGET_COLORS.SUCCESS,
      },
    );
  }

  // The hunting days of the week, every zone mixed, by date.
  const rows = zones
    .flatMap((zone) =>
      upcomingDays(zone, today, WEEK, zoneOptions(config, service.eventsOf(zone)))
        .filter((status) => status.level > LEVELS.NONE)
        .map((status) => ({ zone, status })),
    )
    .sort((a, b) => a.status.date.localeCompare(b.status.date) || b.status.level - a.status.level)
    .slice(0, MAX_ROWS);
  if (rows.length > 0) {
    components.push({
      type: 'card-list',
      display: 'list',
      items: rows.map(({ zone, status }) => dayRow(zone, status, zones.length > 1, config, lang)),
    });
  } else {
    components.push({ type: 'text', text: t('noHunting', lang) });
  }

  // Today, per zone, then the season.
  components.push({
    type: 'status',
    items: [
      ...zones.slice(0, 9).map((zone) => {
        const { level } = service.snapshot(zone, today).today;
        return {
          label: zone.name.slice(0, 40),
          icon: level === LEVELS.NONE ? 'check-circle' : 'alert-triangle',
          value: pick(LEVEL_LABELS[level], lang),
          color: LEVEL_COLORS[level],
        };
      }),
      seasonRow(config, today, lang),
    ],
  });

  if (zones.some((zone) => zone.calendarUrl)) {
    components.push({
      type: 'button',
      label: t('refresh', lang),
      icon: 'refresh-cw',
      style: 'secondary',
      action: { key: ACTIONS.REFRESH },
    });
  }

  // The day changes at midnight and the states nudge the widget when they
  // change (index.js): the TTL is a safety net.
  return { ttl_seconds: 1800, components };
}

export const WIDGETS = {
  [HUNTING_DAYS_WIDGET]: {
    async get(gladys, request) {
      logger.debug(`onWidgetGet <- ${HUNTING_DAYS_WIDGET}`);
      return buildHuntingDaysContent(gladys, request);
    },

    // The core drops the cached content after a successful action: every open
    // dashboard refetches it, no nudge needed.
    async action(_gladys, { actionKey, service }) {
      logger.info(`onWidgetAction <- ${HUNTING_DAYS_WIDGET}.${actionKey}`);
      if (actionKey !== ACTIONS.REFRESH) {
        throw new Error(`Unknown widget action: ${actionKey}`);
      }
      const { downloaded, failed } = await service.tick({ force: true });
      const build = failed > 0 ? TEXTS.refreshFailed : TEXTS.refreshed;
      return Object.fromEntries(
        Object.entries(build).map(([lang, fn]) => [lang, fn(failed > 0 ? failed : downloaded)]),
      );
    },
  },
};

/** Ask the core to re-pull every widget now (rate-limited core-side). */
export function refreshWidgets(gladys) {
  for (const key of Object.keys(WIDGETS)) {
    gladys.requestWidgetRefresh(key);
  }
}
