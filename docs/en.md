# Jours de chasse (hunting days)

Know where and when there is hunting around you, to plan your walks in the woods without bad surprises. For each of your zones (a commune, a forest, the woods behind the house), the integration computes whether there is hunting today, tomorrow, and when the next hunting day is. It also reads the online calendar of driven hunts when the local hunting association, the commune or the ONF publishes one.

The rules followed are the French ones (season set by prefectoral decree, French public holidays).

## Installation

1. In Gladys, open **Integrations**, then the external integrations store.
2. Search for **Jours de chasse** and click **Install**.
3. Wait for the container to start: the integration shows up in the list.

## Configuration

Open the **Configuration** tab of the integration.

- **Hunting season**: general opening and closing dates, as day/month (`15/09`, `28/02`). They change every year and by department: copy the ones of your prefecture's decree. The closing date is the last hunting day, included.
- **Hunting on public holidays**: when checked, the public holidays of the season (1 and 11 November, Christmas, New Year's Day…) count as hunting days in every zone.
- **Time zone**: metropolitan France by default; pick your overseas department if needed.
- **Zones 1 to 3**: for each zone, a **name**, the **hunting days** of the week (Wednesday, Saturday and Sunday by default; ask the hunting association or the town hall) and, if you have one, the **driven hunts calendar**. Leave the name empty to disable a zone.
- **Calendar refresh**: hours between two downloads of the online calendars (6 h by default).

### Driven hunts calendar (optional)

Paste the ICS (iCal) address of a calendar announcing the driven hunts: a shared Google calendar (**Calendar settings** → **Public address in iCal format**), Outlook, Nextcloud, or a `webcal://` link published by a hunting society. Every event of the calendar becomes a **driven hunt** day in the zone, even out of season (administrative driven hunts). Recurring and cancelled events are handled.

When the calendar stops answering, the integration keeps the driven hunts of the last download, flags it on the device (orange dot) and in the connection status, and retries every 15 minutes.

## Devices

Click **Discover** and add the zones. Every zone (`Chasse – <name>`) has four features:

| Feature                                           | Value                                             |
| ------------------------------------------------- | ------------------------------------------------- |
| Chasse aujourd'hui (hunting today)                | Level: 0 no hunting, 1 hunting day, 2 driven hunt |
| Chasse demain (hunting tomorrow)                  | Same level, for tomorrow                          |
| Jours avant la prochaine chasse (days until next) | 0 when hunting today (400: none within a year)    |
| Prochain jour de chasse (next hunting day)        | Text, e.g. "sam. 13/12 – Battue"                  |

The values are recomputed every minute; the day changes at midnight.

## Scenes and dashboards

### Triggers

- **Hunting status changed**: the status of a zone for today changed (a hunting day starts at midnight, ends, or a driven hunt was announced for today). Filters: the zone and the new status. Variables: `zone`, `level` (`none`, `hunting`, `driven_hunt`), `level_value`, `previous_level`, `reason`, `next_day`.
- **Driven hunt announced**: a new driven hunt appeared in the online calendar of a zone. Filter: the zone. Variables: `zone`, `date`, `date_label`, `days_until`, `title`, `location`, `starts_at`. The first download of a calendar is the baseline and announces nothing.
- **Hunting season opened or closed**: the general season just opened or closed. Variables: `state` (`open`, `closed`), `changes_on` (closing date, or next opening date).

### Actions

- **Check a hunting day**: for a zone and a day (number of days from today, or a date `DD/MM`, `DD/MM/YYYY`, `YYYY-MM-DD`), returns `hunting`, `driven_hunt`, `level`, `level_label`, `reason`, `driven_hunt_title`, `next_hunting_day`, `days_until_next` and `next_quiet_day`. Example: every Saturday at 8 am, check the forest and send yourself "driven hunt today, next quiet day: …".
- **Refresh driven hunt calendars**: downloads the calendars right away. Returns `downloaded`, `failed` and `upcoming_driven_hunts` (driven hunts of the next 7 days).

### Widget

**Hunting days**: the status of every zone today, the season, and the hunting days of the next 7 days (driven hunts in red, with title, time and place). Pick a zone in the widget settings to add the next hunting day and the next quiet day. The **Refresh** button downloads the calendars.

## Limits

The information is indicative: it depends on the dates and days you enter and on calendars published by third parties. Driven hunts may take place without being announced. In the woods during the season, wear a bright colour and respect the "hunting in progress" signs.

## Help

A question or a problem? Ask on the [Gladys community forum](https://community.gladysassistant.com) or open an issue on the [GitHub repository](https://github.com/prohand/gladys-jours-de-chasse/issues).
