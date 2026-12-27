// -----------------------------------------------------------------------------
// User-facing texts, in the four languages of the Gladys interface.
//
// Gladys picks the user's language in a multi-language object `{ en, fr, de,
// es }` (English as the fallback): the integration hands it whole whenever the
// SDK allows it (widget texts, action messages, connection status). A text
// computed for a published state or a scene output is a plain string: it uses
// the French form, the language of the hunting calendars it describes.
// -----------------------------------------------------------------------------

import { dateFormatter } from './dateFormatter.js';

export const LANGUAGES = ['en', 'fr', 'de', 'es'];
const LOCALES = { en: 'en-GB', fr: 'fr-FR', de: 'de-DE', es: 'es-ES' };

export const LEVEL_LABELS = [
  { en: 'No hunting', fr: 'Pas de chasse', de: 'Keine Jagd', es: 'Sin caza' },
  { en: 'Hunting day', fr: 'Jour de chasse', de: 'Jagdtag', es: 'Día de caza' },
  { en: 'Driven hunt', fr: 'Battue', de: 'Drückjagd', es: 'Batida' },
];

export const REASON_LABELS = {
  driven_hunt: {
    en: 'Driven hunt announced',
    fr: 'Battue annoncée',
    de: 'Drückjagd angekündigt',
    es: 'Batida anunciada',
  },
  weekday: {
    en: 'Hunting weekday',
    fr: 'Jour de chasse de la semaine',
    de: 'Jagdtag der Woche',
    es: 'Día de caza semanal',
  },
  holiday: {
    en: 'Public holiday',
    fr: 'Jour férié',
    de: 'Feiertag',
    es: 'Día festivo',
  },
  rest_day: {
    en: 'No hunting that day',
    fr: 'Jour sans chasse',
    de: 'Jagdfreier Tag',
    es: 'Día sin caza',
  },
  closed_season: {
    en: 'Season closed',
    fr: 'Saison fermée',
    de: 'Schonzeit',
    es: 'Veda',
  },
};

/** The same text in every language, built from a per-language function. */
export function translate(build) {
  return Object.fromEntries(LANGUAGES.map((lang) => [lang, build(lang)]));
}

/** Pick a language in a multi-language object (English fallback). */
export function pick(text, language) {
  if (typeof text === 'string') {
    return text;
  }
  return text[language] ?? text.en;
}

/** Normalize the language Gladys sends ('fr', 'fr-FR'...) to a known one. */
export function languageOf(raw) {
  const lang = String(raw ?? '')
    .slice(0, 2)
    .toLowerCase();
  return LANGUAGES.includes(lang) ? lang : 'en';
}

/**
 * Short date of a 'YYYY-MM-DD' calendar date: "Sat 13/12" in English,
 * "sam. 13/12" in French...
 */
export function formatDay(iso, language) {
  const date = new Date(`${iso}T12:00:00Z`);
  const locale = LOCALES[languageOf(language)];
  const weekday = dateFormatter(locale, { weekday: 'short', timeZone: 'UTC' }).format(date);
  return `${weekday} ${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
}

/** Long date: "Saturday 13 December", "samedi 13 décembre"... */
export function formatLongDay(iso, language) {
  const date = new Date(`${iso}T12:00:00Z`);
  return dateFormatter(LOCALES[languageOf(language)], {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).format(date);
}

/** "13/12" */
export function formatDayMonth(iso) {
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
}

/** Time of an ISO instant in a time zone: "08:30". */
export function formatTime(isoInstant, timeZone) {
  return dateFormatter('fr-FR', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone,
  }).format(new Date(isoInstant));
}
