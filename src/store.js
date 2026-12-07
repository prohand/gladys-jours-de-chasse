// -----------------------------------------------------------------------------
// Small persistent memory, in /data (the container's only writable volume).
//
// The scene triggers fire on a TRANSITION (the level of the day changed, a
// driven hunt appeared in a calendar, the season opened): the integration
// must remember what it saw last, across restarts, or a restart would either
// miss a transition or fire a burst of stale events. A few hundred bytes of
// JSON, rewritten when it changes.
// -----------------------------------------------------------------------------

import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createLogger } from '@gladysassistant/integration-sdk';

const logger = createLogger({ name: 'store' });

export const DEFAULT_STATE_FILE = join(process.env.DATA_DIR ?? '/data', 'state.json');

/**
 * A JSON store backed by a file. When the file cannot be written (outside
 * the container, without /data), it keeps working in memory.
 * @param {string | null} file path, or null for a memory-only store
 */
export function createStore(file = DEFAULT_STATE_FILE) {
  let data = {};
  if (file) {
    try {
      data = JSON.parse(readFileSync(file, 'utf8'));
    } catch (err) {
      if (err.code !== 'ENOENT') {
        logger.warn(`Ignoring an unreadable state file: ${err.message}`);
      }
    }
  }
  let warned = false;

  return {
    get(key) {
      return data[key];
    },
    set(key, value) {
      data = { ...data, [key]: value };
      if (!file) {
        return;
      }
      try {
        mkdirSync(dirname(file), { recursive: true });
        // Write then rename: a crash mid-write never leaves a truncated file.
        writeFileSync(`${file}.tmp`, JSON.stringify(data));
        renameSync(`${file}.tmp`, file);
      } catch (err) {
        if (!warned) {
          logger.warn(`State kept in memory only (${err.message})`);
          warned = true;
        }
      }
    },
  };
}
