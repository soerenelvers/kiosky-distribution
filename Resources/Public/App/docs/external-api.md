# Kiosky External Control API v1

Die External Control API steuert Kiosky aus Leitstellen, Gebäudeautomation, Eventsystemen oder eigenen Integrationen. Sie kann Kanäle und einzelne Slides an Displays beziehungsweise Displaygruppen zuweisen, Warnungen ein- und ausblenden und Betriebspresets ausführen.

Die maschinenlesbare Spezifikation liegt in [`openapi.yaml`](./openapi.yaml). Nach dem Build werden beide Dateien außerdem unter `/docs/` ausgeliefert. `GET /api/v1` liefert die aktuellen Dokumentationspfade.

## Einrichtung und Home Assistant

Die [Einrichtungsanleitung](setup-guide.md#4-externe-api-für-gebäudeautomation-und-integrationen)
erklärt Schlüsselanlage, plattformspezifische Adressen und Fehlerbehebung.
Die öffentliche [HACS-Integration](https://github.com/soerenelvers/hacs-kiosky)
unterstützt diese API ab Kiosky 3.3.1 mit Home Assistant ab 2026.3.0.
Installation und Automationsbeispiele: [Home Assistant einrichten](setup-guide.md#5-home-assistant-über-hacs-einrichten).

## Authentifizierung und Sicherheit

Alle Endpunkte außer `/api/health` benötigen einen gültigen Zugang. Empfohlen wird ein eigener API-Benutzer, der in Kiosky unter **Schnittstellen → API-Zugänge** angelegt wird. Der dabei erzeugte Schlüssel wird nur einmal angezeigt und ist ausschließlich für `/api/v1` berechtigt:

```http
Authorization: Bearer <API-BENUTZERSCHLÜSSEL>
```

Alternativ wird `X-API-Key` unterstützt. Der globale `KIOSKY_ADMIN_API_KEY` bleibt als administrativer Systemschlüssel verfügbar, sollte für neue Integrationen aber nicht verwendet werden. API-Benutzer können in der Oberfläche jederzeit widerrufen werden. Schlüssel gehören ausschließlich in einen Secret Store, nie in Browsercode oder URLs. TLS/HTTPS ist im produktiven Betrieb verpflichtend. Jede Änderung wird mit Akteur, Request-ID, Quell-IP, Ziel und Aktion im Audit-Log protokolliert. Antworten enthalten `X-Request-ID`; diese Kennung sollte das aufrufende System in seinem Log speichern.

## Betrieb als Standalone, WordPress-Plugin oder TYPO3-Extension

Ab Kiosky 3.3.1 lassen sich in **allen drei Varianten** unter **Schnittstellen → Externe API → API-Zugänge** eigene Maschinenzugänge anlegen und widerrufen. Das Anlegen eines aktiven Zugangs schaltet den externen Zugriff frei. Dafür ist kein CMS-Login, Cookie oder CMS-Nonce im aufrufenden Automationssystem erforderlich. Die Oberfläche zeigt die tatsächlich verwendete externe API-Basisadresse an; dort steht auch die plattformgerecht verlinkte Dokumentation.

| Variante | Externe API-Basisadresse (Beispiel) |
| --- | --- |
| Standalone | `https://kiosky.example/api/v1` |
| WordPress | `https://website.example/wp-json/kiosky/v1/control` |
| TYPO3 | `https://website.example/kiosky-api/v1` |

An diese Basisadresse wird der Ressourcenpfad angehängt, beispielsweise `/displays`, `/assignments` oder `/presets/{id}/execute`. Alle folgenden Beispiele mit `/api/v1` verwenden den Standalone-Präfix; die Ressourcen und JSON-Daten sind in den CMS-Ausgaben identisch. Bei Installationen in Unterverzeichnissen oder WordPress ohne sprechende Permalinks die in Kiosky angezeigte Basisadresse verwenden.

Beispiel für WordPress:

```sh
curl --fail-with-body 'https://website.example/wp-json/kiosky/v1/control/displays' \
  --header "Authorization: Bearer $KIOSKY_API_TOKEN"
```

Beispiel für TYPO3:

```sh
curl --fail-with-body 'https://website.example/kiosky-api/v1/displays' \
  --header "X-API-Key: $KIOSKY_API_TOKEN"
```

`KIOSKY_API_TOKEN` ist hier der in **Kiosky** erzeugte Maschinenzugang, kein GitHub-Update-Token. Pro Integration einen eigenen Zugang anlegen. Die Schlüssel werden einmal angezeigt, nur als SHA-256-Hash gespeichert und können sofort widerrufen werden. In der Zugangsübersicht ist die letzte Verwendung sichtbar; die CMS-Ausgaben aktualisieren diesen Zeitstempel höchstens einmal pro Minute, damit häufige Statusabfragen keine unnötigen Schreibzugriffe verursachen. Erstellen, Auflisten und Widerrufen von Zugängen bleibt CMS-/Kiosky-Administratoren vorbehalten. Maschinenzugänge erhalten ausschließlich Zugriff auf die External Control API, nicht auf Benutzerverwaltung, Einstellungen, Medien oder Updates.

Bestehende CMS-Integrationen funktionieren weiterhin: WordPress unterstützt den Einstieg `/wp-json/kiosky/v1/api?path=/api/v1/displays` sowie die bisherige Anmeldung eines berechtigten Administrators mit einem WordPress-Anwendungspasswort. TYPO3 unterstützt `/kiosky-api/?path=/api/v1/displays` und den bisherigen Extension-Konfigurationsschlüssel `externalApiKey`; dieser kann mit `X-API-Key` oder Bearer-Authentifizierung gesendet werden. Neue Integrationen sollen die einzeln widerrufbaren API-Zugänge verwenden.

Fehlende, ungültige oder widerrufene Schlüssel liefern HTTP **401**. Administrationszugriffe mit einem Maschinenzugang werden abgewiesen; im Standalone/Core-Gateway mit **403**, an geschützten CMS-Verwaltungsrouten entsprechend der CMS-Authentifizierung. Nicht unterstützte Ressourcen liefern **404**, ungültige JSON-Anfragen **400**, zu große Anfragen **413**. Schreibzugriffe werden unter der Identität des Maschinenzugangs und mit Request-ID im Audit-Log protokolliert. Die HTTP-Antworten des externen CMS-Gateways enthalten `X-Request-ID` und `Cache-Control: no-store`.

## Grundregeln

- Basis-Pfad: `/api/v1`
- Content-Type für Schreibzugriffe: `application/json`
- Zeitangaben: ISO 8601, intern normalisiert auf UTC
- IDs werden über die Leseendpunkte ermittelt und nicht geraten.
- Maximale Request-Größe: 1 MB
- Maximal 500 Ziele pro Warnung oder Preset-Ausführung
- Maximal 200 Slides pro Kanal
- Fehler verwenden `{ "error": { "code": "…", "message": "…" } }`.

## Ressourcen ermitteln

```http
GET /api/v1/displays
GET /api/v1/display-groups
GET /api/v1/slides
GET /api/v1/channels
GET /api/v1/presets
```

## Slides einem Kanal zuordnen

`PUT` ersetzt die komplette Playlist atomar. Eine leere Liste leert den Kanal.

```http
PUT /api/v1/channels/{channelId}/slides
Content-Type: application/json

{
  "items": [
    { "slideId": "slide-uuid", "durationSeconds": 12, "transition": "fade" },
    { "slideId": "weitere-slide-uuid", "durationSeconds": 20, "transition": "inherit" }
  ]
}
```

Zulässige Übergänge: `inherit`, `fade`, `slide`, `zoom`, `none`. Die Dauer liegt zwischen 3 und 600 Sekunden.

## Kanal oder Slide einem Ziel zuordnen

Die kurzen, gut lesbaren Endpunkte sind für typische Automationen gedacht:

```http
PUT /api/v1/displays/{displayId}/channel
PUT /api/v1/displays/{displayId}/slide
PUT /api/v1/display-groups/{groupId}/channel
PUT /api/v1/display-groups/{groupId}/slide
Content-Type: application/json

{
  "contentId": "channel-oder-slide-uuid",
  "priority": 200,
  "startsAt": "2026-09-14T17:00:00+02:00",
  "expiresAt": "2026-09-14T23:00:00+02:00"
}
```

`startsAt` und `expiresAt` sind optional. Ohne Zeitfenster gilt die Zuweisung sofort und dauerhaft. Prioritäten reichen von 0 bis 1000; Standard ist 100. Eine direkte Display-Zuweisung gewinnt bei gleicher Laufzeit unabhängig von der Priorität gegen eine Gruppenzuweisung. Innerhalb derselben Zielebene gewinnt die höchste Priorität, danach die zuletzt aktualisierte Zuweisung.

Der generische Endpunkt eignet sich für dynamische Integrationen:

```http
POST /api/v1/assignments

{
  "target": { "type": "group", "id": "group-uuid" },
  "content": { "type": "slide", "id": "slide-uuid" },
  "priority": 500,
  "expiresAt": "2026-09-14T23:00:00Z"
}
```

```http
GET    /api/v1/assignments?targetType=group&targetId={id}
DELETE /api/v1/assignments/{assignmentId}
```

Der Player wertet gültige externe Zuweisungen vor Zeitplänen und dem Standardkanal aus. Direkte Slides werden als einzelne, dauerhaft wiederholte Player-Playlist ausgeliefert.

## Sicherheitswarnungen

### Höchste DWD-Warnung automatisch auswählen (ab 3.55.0)

Ab **3.56.0** wählt `selection: "all"` bis zu 20 aktuell gültige Warnungen gemeinsam.
Optional begrenzt `maxPresentations` im Intervallmodus die gestarteten Einblendungen
pro Display auf 1–1000. Die Gesamtlaufzeit gilt zusätzlich, standardmäßig 60 Minuten.
Eine Gruppe zählt als eine Ausgabe; ausgefallene Intervalle verbrauchen kein Budget.
Bei erfolgreicher Sammelauslösung enthält die Antwort zusätzlich `warnings` und
`groupId`. Bestehende Aufrufe ohne diese Parameter bleiben unverändert.

Ab **3.57.0** steuert optional `endMode` die Zusatzgrenzen:

| Wert | Erlaubte Grenzen |
| --- | --- |
| `warning` | Keine Zusatzgrenze; Anzahl und Gesamtlaufzeit weglassen. |
| `count` | `maxPresentations` erforderlich, nur Intervall; keine Gesamtlaufzeit. |
| `minutes` | `totalDurationMinutes`, Standard 60; keine Anzahl. |
| `both` | Anzahl erforderlich, nur Intervall; Gesamtlaufzeit Standard 60. |

Widersprüche ergeben HTTP 422 vor dem Providerabruf. Ohne `endMode` gilt weiterhin
60 Minuten plus optionale Anzahl. Ohne Zusatzzeitgrenze ist `playbackEndsAt` auch
bei Erfolg `null`; amtliche Enden/Rücknahmen gelten immer. Companion **1.4.0**
bietet alle Regeln in **DWD: aktuelle Warnungen ausspielen**.
[Import und Bedienung](../integrations/companion/companion/HELP.md).

`POST /api/v1/dwd/trigger-highest` mit eigenem Maschinenzugang:

```json
{
  "locationId": "STANDORT_ID",
  "targets": [{"type": "group", "id": "GRUPPEN_ID"}],
  "presentation": {"mode": "interval", "durationSeconds": 30, "intervalMinutes": 5},
  "totalDurationMinutes": 60,
  "minSeverity": 1
}
```

Wählt beim Aufruf eine bereits gültige DWD-Warnung: höchste Stufe, bei Gleichstand
frühester Beginn, dann Warnungskennung. Zukünftige Warnungen bleiben unberücksichtigt.
Standort-ID ist die Kiosky-ID, nicht die WarnCellID. Am Standort muss eine gültige
Warngebietskennung hinterlegt und DWD aktiviert sein. Ohne `targets` gilt der Quellstandort.

`mode`: `once` (Standard), `interval` oder `continuous`. Dauer in Sekunden
(1–86400, Standard 30), Intervall in Minuten (1–10080, Standard 10). Die Dauer darf
im Intervallmodus das Intervall nicht überschreiten. Gesamtlaufzeit in Minuten
(1–10080, Standard 60) beginnt beim Trigger, umfasst Pausen und wird durch einen
späten Playerstart nicht verlängert. `minSeverity`: 1–4 (Standard 1); für
ausschließlich Unwetter Stufe 3 oder höher verwenden.

Antwort: `{triggered:true,warning:{…},playbackEndsAt:"…"}`. Amtliche Texte und
`warning.endsAt` bleiben erhalten. Die Gesamtlaufzeit bleibt auch nach Neustart und
Hintergrundabgleich gespeichert; bekannte Rücknahmen und frühere amtliche Enden
begrenzen sie. Im Player begrenzt ein lokaler Timer jede Einblendung.
Keine passende Warnung: HTTP 200 mit
`{triggered:false,reason:"NO_ACTIVE_WARNING",warning:null,playbackEndsAt:null}`.
Providerfehler sind Fehler und löschen keine laufende Warnung. Es entsteht kein
Dauerabonnement auf spätere Warnungen. Erneutes Auslösen startet bewusst neu;
daher nicht jede Statusabfrage erneut als Trigger verwenden.

Home Assistant ab HACS-Integration **1.1.0**: Aktion `kiosky.trigger_dwd_warning`.
[Bedienung und Beispiel](dwd-warnings.md#home-assistant-und-externe-automationen).
Der bestehende Emergency-Sensor und `end_emergency` betreffen weiterhin die separate
Notfallsteuerung. Manuelles Beenden der DWD-Ausspielung bleibt im Kiosky-Backend möglich.

Warnung aktivieren:

```http
POST /api/v1/emergencies
Content-Type: application/json

{
  "warningType": "evacuation",
  "title": "Gebäude bitte verlassen",
  "instructions": "Bitte nutzen Sie die ausgeschilderten Fluchtwege und folgen Sie dem Personal.",
  "targets": [
    { "type": "group", "id": "group-uuid" },
    { "type": "display", "id": "display-uuid" }
  ]
}
```

Warnungstypen: `evacuation`, `fire`, `severe_weather`, `security`, `medical`, `technical`, `information`, `custom`.

Es kann systemweit nur eine aktive Warnung geben. Eine neue Aktivierung beendet die vorherige. Ziel, Überschrift und Anweisung werden vollständig vom Aufrufer gesetzt. Status lesen und Warnung beenden:

```http
GET    /api/v1/emergencies/active
DELETE /api/v1/emergencies/active
```

## Betriebspresets ausführen

Ein Preset besitzt den Typ `channel`, `emergency` oder `reset`. Die Ausführung wird mit Ergebnis und Zielen protokolliert.

```http
POST /api/v1/presets/{presetId}/execute
Content-Type: application/json

{
  "targets": [
    { "type": "group", "id": "group-uuid" }
  ]
}
```

Bei Kanal-Presets kann `channelId` in der Anfrage den im Preset hinterlegten Kanal überschreiben. Bei Warn-Presets können `warningType`, `title` und `instructions` überschrieben werden. Ein Reset-Preset entfernt die externen Zuweisungen der Ziele. Aktive Warnungen bleiben ab 3.22.2 standardmäßig erhalten; nur ein ausdrückliches `"endEmergency": true` beendet sie. Dasselbe gilt beim Preset-Stopp für `"endWarnings": true`.

```http
GET /api/v1/preset-executions
GET /api/v1/preset-executions?presetId={presetId}
```

## Beispiel mit curl

```bash
curl --fail-with-body \
  -H "Authorization: Bearer $KIOSKY_API_KEY" \
  -H "Content-Type: application/json" \
  -X PUT "https://kiosky.example.org/api/v1/display-groups/GROUP_ID/channel" \
  -d '{"contentId":"CHANNEL_ID","priority":200}'
```

## Empfohlener Integrationsablauf

1. Beim Start Ressourcen-IDs lesen und lokal cachen.
2. Vor einer Änderung Ziel und Inhalt validieren.
3. Zuweisungen über `PUT` aktualisieren, wenn genau ein aktueller Zustand pro Ziel gewünscht ist.
4. HTTP-Status, Antwortkörper und `X-Request-ID` protokollieren.
5. Nach Warnungs- oder Preset-Aufrufen den aktiven Zustand lesen.
6. Bei `401` den Schlüssel prüfen, bei `403` die Rechte, bei `422` die Eingabe und bei `5xx` mit begrenztem Backoff wiederholen.

## Priorität und Auslieferung

Die effektive Inhaltsreihenfolge eines Displays ist:

1. direkte externe Display-Zuweisung
2. externe Gruppenzuweisung
3. veröffentlichter Zeitplan (`takeover`, `high`, `normal`)
4. Standardkanal des Displays

Eine zielende Sicherheitswarnung wird zusätzlich als Overlay ausgeliefert und übersteuert die normale Darstellung im Player.

## Playerbefehle ab 3.16.0

`POST /api/v1/displays/{displayId}/commands` mit
`{"command":"reload"}`, `{"command":"identify"}`, `{"command":"fullscreen"}`
oder `{"command":"sync"}` reiht einen Befehl ein (201, Objekt `command`).
Authentifizierung und plattformspezifische Basisadressen gelten unverändert.
Vollbild wird eingeschaltet; Browser können eine lokale Bestätigung verlangen.
201 bestätigt die Annahme, nicht die Ausführung. Details, Standardauswahl und
Rückfall bei leeren Zeitplankanälen: [Displaysteuerung](player-control.md).

### Gespeicherte Presets ausführen (3.16.1)

`POST /api/v1/presets/{id}/execute` mit `{}` führt aktuelle Zustands-Presets einschließlich `config.channelUpdates`, `config.assignments` und (ab 3.30.0) `config.schedules` wie die Oberfläche aus. Sie verwenden ihre gespeicherten Zuweisungen; ein zusätzliches `targets` überschreibt diese nicht. Auch reine Kanalzustände ohne Displayzuweisung sind ausführbar. Jeder erfolgreiche Aufruf schreibt genau einen Ausführungsnachweis; Fehler rollen den gesamten Zustand zurück.

Warn-Presets übernehmen ohne `targets` die gespeicherten Ziele (einschließlich der Zeichenketten aus dem Editor), ihr Design und `durationMinutes`. Explizite API-Ziele überschreiben bei Warnungen die gespeicherten Ziele. Ältere Kanal-ID- und Reset-Presets bleiben verfügbar. Companion 1.2.1 bietet „Im Preset gespeicherte Ziele“ als Standard; vorhandene Aktionen mit expliziter Zielauswahl bleiben kompatibel.

## Zeitplanung über API und Companion (ab 3.22.0)

`GET /schedules` listet die regulären Zeitzuweisungen. `POST /schedules` legt einen
veröffentlichten Eintrag an, `GET /schedules/{id}` liest ihn, `PUT /schedules/{id}`
ersetzt seine Einstellungen mit einem vollständigen Auftrag, `DELETE /schedules/{id}`
entfernt ihn. Antwort auf POST/PUT/GET: `{ "entry": { "id": "…", … } }`.
Die Einträge stehen auch in der normalen Zeitplanung. Es entstehen keine Overrides;
nach dem Ende greift wieder die normale Auswahl aus Zeitplan und Standardinhalt.
Bestehende aktive Warnungen und API-Overrides haben weiterhin ihre bisherige Priorität.

Beispiel für heute, 19:00 bis 20:30 Uhr in Deutschland:

```json
{
  "target": { "type": "display", "id": "DISPLAY-ID" },
  "content": { "type": "slide", "id": "SLIDE-ID" },
  "timing": {
    "mode": "time", "startTime": "19:00", "endTime": "20:30",
    "timezone": "Europe/Berlin", "recurrence": "once"
  }
}
```

- Zieltyp `display` oder `group`, Inhaltstyp `slide` oder `channel`.
- Bei `mode: time`: `date` optional als `YYYY-MM-DD` (ohne Angabe heute in der
  gewählten Zeitzone), `startTime`/`endTime` als `HH:mm` oder `HH:mm:ss`.
  Eine frühere Enduhrzeit bedeutet den Folgetag; gleiche Uhrzeiten sind ungültig.
- Bei `mode: datetime`: `startsAt` und `endsAt` als ISO-Zeitpunkte mit Offset,
  etwa `2026-11-06T19:00:00+01:00`. Zeitzonenlose Zeitpunkte werden abgelehnt.
- `timezone` ist eine IANA-Zeitzone, Vorgabe `Europe/Berlin`. Wiederholungen bleiben
  an der lokalen Uhrzeit, auch bei Sommerzeitwechsel. Nicht existierende Uhrzeiten
  werden beim Anlegen abgelehnt, spätere betroffene Wiederholungen übersprungen.
  Doppelte lokale Uhrzeiten beginnen beim ersten Auftreten.
- `recurrence`: `once`, `daily`, `weekly` oder `interval` (alle N Tage).
  `interval` (1–365) bestimmt Tage bzw. Wochen. Wöchentlich optional `weekdays`,
  z.B. `[1,3,5]` für Montag, Mittwoch, Freitag (0=Sonntag); leer = Startwochentag.
- Optionale ISO-Grenzen `from` und `until` begrenzen Wiederholungen;
  das Ende ist exklusiv. Wiederkehrende Zeitfenster müssen kürzer als 24 Stunden sein.
- Optional auf oberster Ebene: `priority` (`normal`, `high`, `takeover`),
  `active` (Boolean, Vorgabe true), `description` (bis 2000 Zeichen).
- Endzeit und Grenzen sind exklusiv. Überlappungen verwenden die bestehende
  Stapelreihenfolge der Zeitplanung; PUT behält die bestehende Stapelposition.
  Jeder POST erzeugt einen neuen Eintrag. Zum Ändern die zurückgelieferte ID verwenden.

In **Companion 4.1+/5**, Modul **1.4.0**, stehen „Zeitplanung: Slide zuweisen“,
„Zeitplanung: Kanal zuweisen“ und „Zeitplanung: Zeitzuweisung löschen“ bereit.
Die Variable `last_schedule_id` enthält die zuletzt mit dieser Modulinstanz erzeugte ID
(bis Modulneustart). Freie Zeit-/Datumsfelder unterstützen Companion-Variablen.
Die Moduldatei aus `integrations/companion/releases/kiosky-control-1.4.0.tgz`
importieren und an der bestehenden Verbindung Version 1.4.0 auswählen.
Die bisherigen Aktionen „Slide anzeigen“/„Kanal anzeigen“ bleiben direkte Overrides.

### Preset-Zuspielungen ablösen (ab 3.22.4)

Presets sind auslösbare Zustände: Nach der Ausführung können spätere manuelle
Zuweisungen über `/api/v1/assignments` bzw. die Display-/Gruppen-Shortcuts sowie
neu wirksame oder aktiv bearbeitete Zeitzuweisungen die Preset-Zuspielung ablösen.
Die Ablösung gilt pro Display und bleibt nach Ende der Ersetzung erhalten.
Ein erneutes Ausführen startet einen neuen Preset-Zustand. Echte Warnungen behalten
Vorrang; `presets/stop` ist zum späteren Überspielen nicht erforderlich.

Vorbereitete Zeitfenster in Presets, Auslösetag, Mehrfachziele und Rückgabe der erzeugten IDs: [Zeitzuweisungen in Presets](preset-schedules.md).

## DWD-Darstellung ab 3.64.0

`presentation.layout` ist unabhängig von der Häufigkeit und optional. Ohne Angabe
bleibt die bisherige Vollbildausgabe erhalten. Werte: `fullscreen`, `bottom-left`,
`bottom-right`, `lower-band` (volle Breite, unteres Viertel der Ausgabehöhe).
Ziele, einmalige/wiederholte/durchgehende Anzeige, Gesamtlaufzeit, Anzahl und
amtliches Ende funktionieren unverändert in allen drei Plattformen.

Beispiel für Home Assistant oder einen anderen API-Client an
`POST /api/v1/dwd/trigger-highest` (vorhandene Bearer-Authentifizierung):

```json
{
  "locationId": "STANDORT-ID",
  "selection": "all",
  "presentation": {
    "mode": "interval", "durationSeconds": 30, "intervalMinutes": 5,
    "layout": "lower-band"
  },
  "endMode": "both", "maxPresentations": 3, "totalDurationMinutes": 15
}
```

Companion **1.5.0** bietet die Auswahl direkt in der DWD-Aktion. Für Pop-ups und
Bauchbinde benötigt die Instanz Kiosky 3.64.0. Vorhandene Buttons bleiben Vollbild.
[Importpaket](../integrations/companion/releases/kiosky-control-1.5.0.tgz).
