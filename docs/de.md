# Jours de chasse (Jagdtage)

Wissen, wo und wann in Ihrer Umgebung gejagt wird, um Waldspaziergänge ohne böse Überraschung zu planen. Für jede Ihrer Zonen (eine Gemeinde, ein Wald, die Wälder hinter dem Haus) berechnet die Integration, ob heute oder morgen gejagt wird und wann der nächste Jagdtag ist. Sie liest außerdem den Online-Kalender der Drückjagden, wenn der Jagdverein, die Gemeinde oder das ONF einen veröffentlicht.

Es gelten die französischen Regeln (Jagdsaison per Präfekturerlass, französische Feiertage).

## Installation

1. Öffnen Sie in Gladys **Integrationen** und dann den Store der externen Integrationen.
2. Suchen Sie **Jours de chasse** und klicken Sie auf **Installieren**.
3. Warten Sie, bis der Container gestartet ist: Die Integration erscheint in der Liste.

## Konfiguration

Öffnen Sie den Reiter **Konfiguration** der Integration.

- **Jagdsaison**: allgemeine Eröffnungs- und Schlussdaten im Format Tag/Monat (`15/09`, `28/02`). Sie ändern sich jedes Jahr und je nach Departement: Übernehmen Sie die Daten aus dem Erlass Ihrer Präfektur. Das Schlussdatum ist der letzte Jagdtag (einschließlich).
- **Jagd an Feiertagen**: Ist die Option aktiviert, zählen die Feiertage der Saison (1. und 11. November, Weihnachten, Neujahr…) in allen Zonen als Jagdtage.
- **Zeitzone**: standardmäßig französisches Festland; wählen Sie bei Bedarf Ihr Überseedepartement.
- **Zonen 1 bis 3**: für jede Zone ein **Name**, die **Jagdtage** der Woche (standardmäßig Mittwoch, Samstag und Sonntag; fragen Sie beim Jagdverein oder Rathaus nach) und, falls vorhanden, der **Drückjagd-Kalender**. Lassen Sie den Namen leer, um eine Zone zu deaktivieren.
- **Kalender-Aktualisierung**: Stunden zwischen zwei Downloads der Online-Kalender (standardmäßig 6 h).

### Drückjagd-Kalender (optional)

Fügen Sie die ICS-Adresse (iCal) eines Kalenders ein, der die Drückjagden ankündigt: ein freigegebener Google-Kalender (**Kalendereinstellungen** → **Öffentliche Adresse im iCal-Format**), Outlook, Nextcloud oder ein `webcal://`-Link einer Jagdgesellschaft. Jedes Ereignis des Kalenders wird in der Zone zu einem **Drückjagd**-Tag, auch außerhalb der Saison (behördlich angeordnete Jagden). Wiederkehrende und abgesagte Ereignisse werden berücksichtigt.

Antwortet der Kalender nicht mehr, behält die Integration die Drückjagden des letzten Downloads, zeigt dies am Gerät (oranger Punkt) und im Verbindungsstatus an und versucht es alle 15 Minuten erneut.

## Geräte

Klicken Sie auf **Entdecken** und fügen Sie die Zonen hinzu. Jede Zone (`Chasse – <Name>`) hat vier Funktionen:

| Funktion                                                | Wert                                           |
| ------------------------------------------------------- | ---------------------------------------------- |
| Chasse aujourd'hui (Jagd heute)                         | Stufe: 0 keine Jagd, 1 Jagdtag, 2 Drückjagd    |
| Chasse demain (Jagd morgen)                             | Gleiche Stufe, für morgen                      |
| Jours avant la prochaine chasse (Tage bis zur nächsten) | 0, wenn heute gejagt wird (400: keine im Jahr) |
| Prochain jour de chasse (nächster Jagdtag)              | Text, z. B. „sam. 13/12 – Battue“              |

Die Werte werden jede Minute neu berechnet; der Tag wechselt um Mitternacht.

## Szenen und Dashboards

### Auslöser

- **Jagdstatus geändert**: Der heutige Status einer Zone hat sich geändert (ein Jagdtag beginnt um Mitternacht, endet, oder für heute wurde eine Drückjagd angekündigt). Filter: die Zone und der neue Status. Variablen: `zone`, `level` (`none`, `hunting`, `driven_hunt`), `level_value`, `previous_level`, `reason`, `next_day`.
- **Drückjagd angekündigt**: Eine neue Drückjagd erscheint im Online-Kalender einer Zone. Filter: die Zone. Variablen: `zone`, `date`, `date_label`, `days_until`, `title`, `location`, `starts_at`. Der erste Download eines Kalenders dient als Referenz und kündigt nichts an.
- **Jagdsaison eröffnet oder beendet**: Die allgemeine Saison wurde gerade eröffnet oder beendet. Variablen: `state` (`open`, `closed`), `changes_on` (Schlussdatum oder nächstes Eröffnungsdatum).

### Aktionen

- **Jagdtag prüfen**: Für eine Zone und einen Tag (Anzahl Tage ab heute oder ein Datum `TT/MM`, `TT/MM/JJJJ`, `JJJJ-MM-TT`) liefert sie `hunting`, `driven_hunt`, `level`, `level_label`, `reason`, `driven_hunt_title`, `next_hunting_day`, `days_until_next` und `next_quiet_day`. Beispiel: jeden Samstag um 8 Uhr den Wald prüfen und sich „heute Drückjagd, nächster ruhiger Tag: …“ schicken.
- **Drückjagd-Kalender aktualisieren**: lädt die Kalender sofort herunter. Liefert `downloaded`, `failed` und `upcoming_driven_hunts` (Drückjagden der nächsten 7 Tage).

### Widget

**Jagdtage**: der heutige Status jeder Zone, die Saison und die Jagdtage der nächsten 7 Tage (Drückjagden rot, mit Titel, Uhrzeit und Ort). Wählen Sie in den Widget-Einstellungen eine Zone, um den nächsten Jagdtag und den nächsten ruhigen Tag hinzuzufügen. Die Schaltfläche **Aktualisieren** lädt die Kalender herunter.

## Grenzen

Die Angaben sind unverbindlich: Sie hängen von den eingegebenen Daten und Tagen sowie von Kalendern Dritter ab. Drückjagden können auch ohne Ankündigung stattfinden. Tragen Sie während der Saison im Wald eine auffällige Farbe und beachten Sie die Schilder „Jagd im Gange“.

## Hilfe

Eine Frage oder ein Problem? Fragen Sie im [Forum der Gladys-Community](https://community.gladysassistant.com) oder eröffnen Sie ein Issue im [GitHub-Repository](https://github.com/prohand/gladys-jours-de-chasse/issues).
