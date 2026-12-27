# Changelog

All notable changes to this integration are documented in this file. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project
uses [semantic versioning](https://semver.org/).

Describe each change under `## [Unreleased]` as you make it. The Release
workflow moves that section under the version it ships, and the section becomes
the notes of the version's GitHub Release.

## [Unreleased]

## [1.1.2] - 2026-12-27

### Fixed

- Memory growth: the date formatters are now reused instead of being created again for every date, which could fill the memory of the container over time.

## [1.1.1] - 2026-12-22

- Maintenance release, no functional change.

## [1.1.0] - 2026-12-07

### Added

- First version of the Jours de chasse integration, created from the Gladys JavaScript template.
- Hunting zones (up to three): one device per zone with the hunting level of today and tomorrow (no hunting, hunting day, driven hunt), the days until the next hunting day and its date.
- Local hunting calendar: season opening and closing dates, hunting weekdays per zone, French public holidays, time zones of metropolitan France and the overseas departments.
- Online calendar of driven hunts per zone (ICS / iCal / webcal link), with recurring and cancelled events; the last download is kept when the calendar is unreachable, and flagged on the device and in the connection status.
- Scene triggers: hunting status changed, driven hunt announced, hunting season opened or closed.
- Scene actions: check a hunting day (with the next hunting day and the next quiet day), refresh the driven hunt calendars.
- Dashboard widget "Hunting days": today in every zone, the season and the hunting days of the week.
- User documentation in English, French, German and Spanish, and a cover image.

### Changed

- SDK `@gladysassistant/integration-sdk` checked at its latest version (0.16.1).

### Removed

- The demonstration devices, the Open-Meteo weather example and the template's demo scene trigger, scene action and widget.

[Unreleased]: https://github.com/prohand/gladys-jours-de-chasse/compare/v1.1.2...HEAD
[1.1.2]: https://github.com/prohand/gladys-jours-de-chasse/compare/v1.1.1...v1.1.2
[1.1.1]: https://github.com/prohand/gladys-jours-de-chasse/compare/v1.1.0...v1.1.1
[1.1.0]: https://github.com/prohand/gladys-jours-de-chasse/releases/tag/v1.1.0
