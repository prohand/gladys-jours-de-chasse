// -----------------------------------------------------------------------------
// Device registry.
//
// The integration publishes one device type, the hunting zone (zone.js), once
// per zone filled in the configuration. These helpers map the configuration to
// the discovery payload, and a device external id back to its zone.
// -----------------------------------------------------------------------------

import { getZones } from '../config.js';
import { buildZoneDevice, zoneIds } from './zone.js';

/**
 * Build the discovery payload for Gladys: one device per configured zone.
 */
export function buildDiscoveredDevices(gladys, config) {
  return getZones(config).map((zone) => buildZoneDevice(gladys, zone));
}

/**
 * The configured zone behind a device external id (a scene or widget field
 * with `"source": "devices"`), or undefined when it is not one any more.
 */
export function findZoneByExternalId(gladys, config, externalId) {
  return getZones(config).find((zone) => zoneIds(gladys, zone).device === externalId);
}
