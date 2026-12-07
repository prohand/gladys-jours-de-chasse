// Shared fixtures: a fake Gladys, a clock the test moves, and an in-memory
// calendar server (tests never touch the network).

import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { normalizeConfig } from '../../src/config.js';
import { createService } from '../../src/service.js';
import { createStore } from '../../src/store.js';

export const CALENDAR_URL = 'https://calendar.test/battues.ics';

export function ics(...events) {
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', ...events.flat(), 'END:VCALENDAR'].join('\r\n');
}

export function allDayEvent(uid, date, summary = 'Battue') {
  const compact = date.replaceAll('-', '');
  return [
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `SUMMARY:${summary}`,
    `DTSTART;VALUE=DATE:${compact}`,
    'END:VEVENT',
  ];
}

/**
 * @param {{ config?: object, at?: string, feed?: string, store?: object }} [options]
 *   `at`: ISO instant of the clock; `feed`: ICS served at CALENDAR_URL.
 */
export function setup({ config: rawConfig = {}, at = '2026-12-07T08:00:00Z', feed = ics() } = {}) {
  const gladys = createFakeGladys({ config: rawConfig });
  const clock = { now: Date.parse(at) };
  const server = { feed, status: 200, requests: 0 };
  const fetch = async () => {
    server.requests += 1;
    if (server.status !== 200) {
      return new Response('error', { status: server.status });
    }
    return new Response(server.feed, { headers: { 'content-type': 'text/calendar' } });
  };
  const state = { config: normalizeConfig(rawConfig), changes: 0 };
  const store = createStore(null);
  const service = createService(gladys, {
    getConfig: () => state.config,
    store,
    fetch,
    now: () => clock.now,
    onChange: () => {
      state.changes += 1;
    },
  });
  const setConfig = (raw) => {
    state.config = normalizeConfig(raw);
  };
  const advance = (ms) => {
    clock.now += ms;
  };
  return { gladys, service, clock, server, state, store, setConfig, advance };
}

export const HOUR = 3_600_000;
export const DAY = 24 * HOUR;
