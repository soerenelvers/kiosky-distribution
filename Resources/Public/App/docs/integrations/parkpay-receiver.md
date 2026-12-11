# Kioski-Schnittstelle

ParkPay empfängt gezielt ausgewählte Veranstaltungen von Kioski. Es wird keine
Verbindung zu einem Kioski-Server aufgebaut. Die Gegenseite wird anhand des
[Implementierungsprompts](../public/integrations/kioski-prompt.txt) eingerichtet.
Der verbindliche maschinenlesbare Vertrag liegt in
[kioski-openapi.json](../public/integrations/kioski-openapi.json).

## In ParkPay einrichten

1. ParkPay bereitstellen und `npm run db:migrate` ausführen (Migration 056).
2. Unter **Einstellungen → Module verwalten** die Module **Veranstaltungen** und
   **Kioski-Schnittstelle** einschalten.
3. **Organisation → Kioski-Schnittstelle** öffnen (`/admin/kioski`). Nur Administratoren
   haben Zugang. In den Einstellungen führt ebenfalls ein Link dorthin.
4. Einen API-Schlüssel erzeugen, sicher kopieren und im Backend von Kioski hinterlegen.
   ParkPay speichert ausschließlich seinen SHA-256-Hash; der Klartext ist nach
   Neuladen nicht abrufbar. Ersetzen macht den alten Schlüssel sofort ungültig.
5. Standardstandort und optional Standardpreis festlegen. Leer bedeutet **kein**
   Preisvorgabewert; `0` bedeutet ausdrücklich kostenlos.
6. Die Verbindung aktivieren. Neue Veranstaltungen bleiben standardmäßig Entwürfe.
   Ein in Kioski ausdrücklich übergebenes `event.active` hat Vorrang.
7. Den Prompt und den API-Vertrag im Kioski-Projekt verwenden. ParkPay enthält die
   Empfangsseite; vor Einrichtung der Gegenseite werden keine Veranstaltungen übertragen.

## Transport und Endpunkte

Produktiv ausschließlich HTTPS verwenden. Authentifizierung über den Header
`Authorization: Bearer ppk_…`. Niemals den Schlüssel in Links, QR-Codes,
Display-Inhalten, Browser-JavaScript oder Protokollen ablegen.

- `GET /api/integrations/kioski/catalog`: Verbindung prüfen und aktive Standorte,
  reguläre Veranstaltungsvorlagen sowie Standardwerte lesen.
- `POST /api/integrations/kioski/events`: Veranstaltung anlegen, aktualisieren oder
  deaktivieren. `Content-Type: application/json`, maximal **32.768 UTF-8-Bytes**.
- `GET /api/integrations/kioski/events?externalId=…`: Zuordnung, aktuelle Revision,
  Status und Links eines externen Termins abrufen.

Alle API-Antworten sind `no-store`. Es gibt keine Cookie-Anmeldung als Alternative
zum Integrationsschlüssel und keine Freigabe für direkte Browserzugriffe per CORS.
Pro gültigem Schlüssel sind insgesamt 120 Anfragen pro Minute vorgesehen.

## Beispiel einer Übernahme

```json
{
  "schemaVersion": 1,
  "externalId": "kioski-installation-1:veranstaltung-123:termin-1",
  "revision": 1,
  "action": "upsert",
  "event": {
    "title": "Business-Tagung",
    "description": "Parkangebot für die Teilnehmenden.",
    "comment": "Bitte das Kennzeichen vollständig angeben.",
    "startsAt": "2030-07-12T07:00:00+02:00",
    "endsAt": "2030-07-14T22:00:00+02:00",
    "priceCents": 1500,
    "currency": "EUR",
    "active": true
  }
}
```

`locationId` und `templateId` sind optionale ParkPay-UUIDs aus dem Katalog.
Eine Vorlage wird **nur bei der Erstanlage** ausgewertet. Sie liefert Preis,
Beschreibung, Kommentar und grundlegende Display-Gestaltung. Der Zeitraum kommt
immer aus der übertragenen Veranstaltung. Unterstützt sind reguläre Vorlagen;
Veranstalter-Check-ins mit internen Tagespaketen werden in ParkPay verwaltet.

Für neue Angebote gilt beim Standort: ausdrücklich mitgesendet → Vorlage →
Standardstandort. Beim Preis: ausdrücklich mitgesendet → Vorlage → Standardpreis.
Ohne auflösbaren Standort oder Preis wird nichts angelegt. Bei Updates bleibt der
bestehende Standort erhalten; ein Standortwechsel wird abgelehnt. Ausgelassene
Felder für Preis, Beschreibung, Kommentar und Aktivstatus bleiben bei Updates
erhalten. `title`, `startsAt` und `endsAt` werden mit jeder neuen Übernahme gesetzt.
Neue Angebote erhalten keine fremden Übersetzungen eines Vorlagentitels.

Optional steuern `bookingOpensAt` und `bookingClosesAt` den Verkaufszeitraum.
Ausgelassen bleiben bestehende Werte erhalten; `null` entfernt die jeweilige Grenze.
Alle Zeitangaben benötigen `Z` oder einen ausdrücklichen UTC-Offset. ParkPay
speichert UTC und zeigt die Werte nach seinen vorhandenen Zeitzonenregeln an.
Ein aktives Angebot darf nicht bereits abgelaufen sein. Der Preis gilt für den
festen Parkzeitraum, nicht pro Veranstaltungstag. Kostenlose Veranstaltungs-Check-ins
unterstützen maximal 31 Kalendertage.

Die erfolgreiche Antwort enthält `tariffId`, `bookingUrl`, `displayUrl`,
`adminUrl`, `externalId`, `revision`, `state` und `replayed`.
Neue Zuordnungen liefern HTTP 201, Updates und Wiederholungen HTTP 200.
ParkPay erzeugt eine normale Veranstaltung: eigener Shop, QR-Code, optionale
Voucher-Einlösung und vorhandene Veranstaltungsstatistik. `displayUrl` ist die
öffentliche Infoseite. Kioski kann aus `bookingUrl` selbst einen QR-Code erzeugen;
dafür wird kein API-Schlüssel an das Display weitergegeben. Die Infoseite ist
für den direkten Seitenaufruf gedacht. ParkPay sperrt die Einbettung in fremde
Iframes über seine bestehenden Sicherheitsheader; für Kioski-Slides deshalb den
QR-Code und Veranstaltungstext nativ in Kioski darstellen.

## Wiederholungen, Änderungen und Absagen

- Die externe ID ist innerhalb einer Verbindung dauerhaft eindeutig. Bei Serien
  bekommt jeder einzelne Termin eine eigene ID. Titel und verschiebbare Zeitangaben
  sind keine geeigneten IDs. Ein Installationspräfix verhindert Kollisionen.
- `revision` ist eine positive, pro externer ID steigende Ganzzahl bis
  `9007199254740991`. Zeitstempel allein ersetzen keinen atomaren Revisionszähler.
- Derselbe Inhalt mit derselben Revision erzeugt kein zweites Angebot und kein
  zweites Audit-Ereignis. Die Antwort enthält `replayed: true`. Die Reihenfolge
  von JSON-Objektschlüsseln ist dabei unerheblich.
- Gleiche Revision mit geändertem Inhalt sowie ältere Revisionen liefern HTTP 409.
  Bei einem Timeout dieselbe Revision mit demselben gespeicherten Payload wiederholen.
- Ein höherer Stand aktualisiert das Angebot. In ParkPay vorgenommene Änderungen
  an von Kioski übermittelten Feldern können dabei überschrieben werden.
- Bestehende Buchungen, Kennzeichen, Belege und Zahlungen werden nicht verändert.
  Eine Absage ist kein automatischer Widerruf bereits erteilter Parkrechte und
  löst keine Erstattung aus.

Für eine Absage oder das Entfernen der ParkPay-Zuordnung in Kioski:

```json
{
  "schemaVersion": 1,
  "externalId": "kioski-installation-1:veranstaltung-123:termin-1",
  "revision": 2,
  "action": "deactivate"
}
```

Das Angebot wird inaktiv; es wird nicht gelöscht. In ParkPay gelöschte Angebote
werden auch durch erneutes Senden nicht automatisch wiederhergestellt (HTTP 410).
Die Verknüpfungsübersicht zeigt diesen Zustand weiterhin an.

## Fehlerbehandlung der Gegenseite

Fehler sind `{ "error": { "code": "…", "message": "…" } }`.
Validierungsfehler können zusätzlich `fields` enthalten.

| HTTP                 | Behandlung                                                                             |
| -------------------- | -------------------------------------------------------------------------------------- |
| 400 / 415 / 422      | JSON, Medienformat, Pflichtfelder oder Konfiguration korrigieren.                      |
| 401                  | Verbindung deaktiviert, Schlüssel fehlt, wurde ersetzt oder widerrufen. Zugang prüfen. |
| 403                  | Erforderliches ParkPay-Modul deaktiviert. Konfiguration prüfen.                        |
| 404                  | Externe Veranstaltung ist noch nicht zugeordnet.                                       |
| 409                  | Versions-/Standort-/Vorlagenkonflikt; Zustand abfragen und bewusst auflösen.           |
| 410                  | In ParkPay gelöscht; nicht automatisch neu anlegen.                                    |
| 413                  | Request überschreitet 32.768 Bytes. Texte begrenzen.                                   |
| 429                  | `Retry-After: 60` beachten, dieselbe Nachricht später wiederholen.                     |
| 503 / Netzwerkfehler | Mit begrenztem Backoff und demselben Payload wiederholen.                              |

Die Schnittstelle hat keinerlei Zugriff auf Personen-, Buchungs- oder Zahlungslisten.
Es werden ausschließlich Veranstaltungsmetadaten und Zuordnungen gespeichert.
Eine technische Audit-Spur kennzeichnet Änderungen als `kioski.event_created`,
`kioski.event_updated` oder `kioski.event_deactivated` ohne menschlichen Bearbeiter.
Konfiguration und Zuordnungen sind in der bestehenden verschlüsselten
Instanzsicherung enthalten. Nach einem Umzug die Basis-URL in Kioski ändern;
bei verlorenen Schlüsseln einen neuen erzeugen.

## Prüfung

`tests/kioski-contract.test.ts` prüft Datenvertrag, Zeitangaben, Payload-Größe,
Hash-Stabilität und datensparsame Fehler. `tests/e2e/kioski.spec.ts` prüft die
echte HTTP-Schnittstelle mit MariaDB, parallele Erstübernahme, Wiederholungen,
Revisionen, Deaktivierung, Vorlagen, Preis 0, Modul-/Schlüsselsperren und Admin-UI.


## Addendum: regulärer Shop (Vertrag 1.1.0)

ParkPay ab 0.67.0 / Migration 063 ergänzt optional `event.showInShop`,
`event.shopVisibleFrom`, `event.shopVisibleUntil`; schemaVersion bleibt 1.
Die vorhandenen Endpunkte, Authentifizierung und Outbox bleiben unverändert.
Antworten können `publicBookingUrl` und `publicShopVisibility` liefern.
Die Umsetzung und migrationssichere Bedienung sind in [parkpay.md](parkpay.md#zusätzliche-anzeige-im-regulären-parkpay-shop-ab-kiosky-3647)
beschrieben; diese lokale Vertragskopie verlangt keine Änderungen an ParkPay.
