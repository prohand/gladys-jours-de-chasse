# Jours de chasse

Jours et zones de chasse pour planifier les balades.

Hunting days and driven hunts of your zones in Gladys: for each zone (a commune, a forest), whether there is hunting today, tomorrow, and when the next hunting day is — computed locally from the season, the hunting weekdays and the French public holidays, plus the zone's online calendar of driven hunts (ICS). Scene triggers, scene actions and a dashboard widget come along.

An external integration for [Gladys Assistant](https://gladysassistant.com), built with the official SDK [`@gladysassistant/integration-sdk`](https://github.com/GladysAssistant/integration-sdk-js) (`^0.16.1`), from the [official JavaScript template](https://github.com/GladysAssistant/integration-template-js).

> Status: first version, before its first release. Follow the progress in the [issues](https://github.com/prohand/gladys-jours-de-chasse/issues).

## Architecture

```
index.js              SDK wiring (handlers registered before connect())
src/config.js         defaults (mirror of the manifest) and zones
src/hunting.js        local hunting calendar: season, weekdays, public holidays
src/ical.js           download and parsing of the ICS calendars of driven hunts
src/service.js        minute ticker: states, calendar refreshes, scene triggers
src/store.js          memory of the last transitions, in /data
src/devices/zone.js   the hunting zone device
src/scenes.js         scene actions (check_day, refresh_calendars)
src/widgets.js        dashboard widget (hunting_days)
```

## Install

From Gladys: **Integrations** → external integrations store → **Jours de chasse** → **Install**.

User documentation: [English](docs/en.md) · [Français](docs/fr.md) · [Deutsch](docs/de.md) · [Español](docs/es.md).

## Develop

```bash
npm install
npm test
npm run lint
npm run format:check
```

Edit in the browser: https://github.dev/prohand/gladys-jours-de-chasse · Open in a codespace: https://codespaces.new/prohand/gladys-jours-de-chasse

The Docker image is published by the **Release** workflow as `ghcr.io/prohand/gladys-jours-de-chasse:1.0.0`. SDK reference: [SDK README](https://github.com/GladysAssistant/integration-sdk-js#readme). Manifest and release process: [template README](https://github.com/GladysAssistant/integration-template-js#readme).

## License

[Apache-2.0](https://www.apache.org/licenses/LICENSE-2.0)
