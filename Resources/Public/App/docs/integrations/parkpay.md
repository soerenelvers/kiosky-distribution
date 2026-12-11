# ParkPay-Schnittstelle einrichten

Gilt für Standalone, WordPress und TYPO3. ParkPay bleibt ein unabhängiges System;
Kiosky überträgt ausschließlich ausdrücklich ausgewählte Veranstaltungstermine und
Parkangebote. Kunden, Kennzeichen, Zahlungen und Mitarbeiter werden nicht übertragen.
Der mitgelieferte [OpenAPI-Vertrag](parkpay-openapi.json) und die
[Empfängerdokumentation](parkpay-receiver.md) sind die unveränderte Grundlage.

## Verbindung

1. Bei verwalteten Instanzen die Module **Veranstaltungen, Schnittstellen und
   ParkPay** auf dem Lizenzserver freigeben. Bestehende Lizenzen erhalten keine
   neue Modulfreigabe ohne Entscheidung des Lizenzverwalters.
2. Als Administrator unter **Einstellungen → Schnittstellen → ParkPay** die
   HTTPS-Basisadresse ohne Unterpfad, Benutzername oder URL-Parameter eintragen.
3. Einen in ParkPay eingerichteten Integrationsschlüssel (`ppk_…`) hinterlegen.
   Speichern zeigt nur an, ob ein Schlüssel vorhanden ist. Ein leeres Passwortfeld
   behält den vorhandenen Schlüssel. Der Schlüssel liegt serverseitig AES-GCM-
   verschlüsselt mit dem vorhandenen Installations-/CMS-Schlüssel.
4. **Verbindung prüfen / Katalog laden** anklicken. Erst ein gültiger Katalog mit
   HTTP 200 zählt als erfolgreiche Verbindung. Standorte und reguläre Vorlagen
   werden zwischengespeichert und ausschließlich aus diesem lokalen Katalog angezeigt.
   Nach Änderungen in ParkPay den Katalog erneut laden.

HTTPS und gültige TLS-Zertifikate sind immer erforderlich. Private, lokale und
reservierte Netzwerkziele werden standardmäßig gesperrt. Betreiber interner
ParkPay-Installationen können die **exakte HTTPS-Origin** serverseitig über
`KIOSKY_PARKPAY_ALLOWED_ORIGINS` freigeben (mehrere Origins durch Kommas getrennt).
Es gibt dafür keinen unsicheren Browser-Schalter. DNS-Adressen werden geprüft und
für die Verbindung festgelegt; Weiterleitungen werden nicht verfolgt. Bearer-Header
werden nicht an ein Redirect-Ziel weitergereicht. CMS-Installationen benötigen PHP
mit OpenSSL, cURL und funktionierender DNS-Auflösung. Antworten sind auf 1 MiB
begrenzt; HTTP-Verbindungen haben fünf Sekunden Gesamtzeitlimit.

## Veranstaltung auswählen

Im Veranstaltungseditor steht auch für **importierte Veranstaltungen** der Bereich
**ParkPay-Parkangebot** zur Verfügung:

- **Veranstaltung in ParkPay anlegen**: freiwillige Auswahl genau dieses Termins.
- **Preis**: Euro mit höchstens zwei Nachkommastellen; `0` ist kostenlos, ein leeres
  Feld lässt Preis/Vorlage/Standard von ParkPay unverändert. Kein Tagespreis.
- **Buchbar ab / Freischaltung**: Verkaufsbeginn, unabhängig vom Parkbeginn.
  Leere Verkaufsgrenzen werden ausdrücklich als `null` übertragen.
- **Parkangebot aktivieren**: bewusste Aktivierung; ohne Auswahl bleibt das Angebot
  Entwurf/inaktiv, auch bei bereits veröffentlichten Kiosky-Veranstaltungen.
- Separater Parkbeginn/-ende, optionaler Titel (2–100 Zeichen), Beschreibung
  (3.000) und Kommentar (5.000 Zeichen), Verkaufsende sowie Standort/Vorlage.
- **Vor-/Nachlauf bei Terminverschiebung beibehalten** verschiebt den Parkzeitraum
  um denselben Abstand wie den Veranstaltungstermin. Abwählen hält absolute Zeiten
  fest. Alle Eingaben gelten in Europe/Berlin; versendet werden ISO-Zeitpunkte mit
  ausdrücklicher UTC-Zeitzone. Mehrtägige Zeiträume sind möglich. Kostenlose
  Angebote werden auf höchstens 31 Tage begrenzt und zusätzlich von ParkPay geprüft.

Speichern sichert die Veranstaltung und ihre ParkPay-Nachricht atomar. Dabei wird
**keine HTTP-Anfrage** an ParkPay ausgelöst. Die gesamte Veranstaltung bleibt normal
in Kiosky nutzbar. Es gibt keine automatische Auswahl aller Veranstaltungen.
Abgelaufene Angebote können nicht aktiviert werden. Bei Absage, Abwahl oder Löschung
wird eine dauerhafte Deaktivierungsnachricht gesichert. Eine lokale Löschung entfernt
weder die Zuordnung noch deren Warteschlange. Tickets/Parkrechte/Zahlungen in ParkPay
bleiben erhalten; Kiosky verspricht keine automatische Rückzahlung. Erneute Aktivierung
ist eine bewusste Auswahl mit neuer Revision.

## Hintergrundversand

- **Standalone**: unabhängiger Timer einmal pro Minute; Serverprozess muss laufen.
- **WordPress**: eigener minütlicher WP-Cron-Hook `kiosky_parkpay`. Für verlässlichen
  Versand ohne Seitenbesuche WP-Cron über den vorhandenen Plesk-Cron regelmäßig
  ausführen. Player-Abfragen übernehmen keinen ParkPay-Versand.
- **TYPO3**: Scheduler-Aufgabe **Kiosky: ParkPay-Versand** einmal pro Minute einrichten.

Pro Aufruf höchstens drei Nachrichten, pro externer ID strikt geordnet. Worker
sichern zunächst eine zeitlich begrenzte Zustellungslease; CMS-Speicherung benutzt
bestehende Compare-and-Swap-Konfliktkontrollen, Standalone SQLite-Transaktionen.
Jeder Versuch nutzt den unveränderten gespeicherten JSON-Payload mit derselben Revision.
Es gibt höchstens fünf automatische Versuche mit wachsender Wartezeit. HTTP 429
beachtet `Retry-After`, mindestens 60 Sekunden. Ältere Bestätigungen schließen nur
ihre eigene Revision ab, nicht neuere ausstehende Änderungen.

Der Editor zeigt Status, akzeptierte/lokale Revision, letzten Erfolg und einen
bereinigten Fehler. **Versand wiederholen** verwendet vorhandene Nachrichten;
**Zuordnung abgleichen** fragt die bestehende externe ID ab. Fehler 400/413/415/422
benötigen korrigierte Eingaben; 401/403 eine korrigierte Verbindung/Modulfreigabe.
Nach einer Schlüsselkorrektur speichern und gegebenenfalls manuell wiederholen.
409 wird nicht blind überschrieben: abgleichen, als Administrator den lokalen
Stand bewusst übernehmen. Dies erzeugt eine höhere Revision. 410 oder der Zustand
`deleted` bleibt ein manueller Klärungsfall; IDs werden dafür niemals ausgetauscht.

## Links und QR-Code

Nach bestätigtem Versand lassen sich Buchungslink öffnen/kopieren, öffentliche
ParkPay-Informationsseite und ParkPay-Verwaltung im Editor öffnen. An Displays
werden ausschließlich bestätigte öffentliche Buchungs-/Informationslinks übergeben,
**keine Verwaltungs-URL und keine Zugangsdaten**. Ohne aktives, aktuell bestätigtes
Angebot sind diese Felder leer.

Im Slide-/Vorlageneditor: **Veranstaltungsfeld → ParkPay-Buchung als QR-Code** oder
**ParkPay-Buchungslink**. Die Event-Tabelle und deren Zeileneditor bieten die Felder
ebenfalls. QR-Codes entstehen lokal mit der vorhandenen Kiosky-QR-Darstellung.
Kein ParkPay-Iframe: dessen Sicherheitsheader sperren fremde Einbettungen.

## Identität, Umzug und Wiederherstellung

Die Installation bekommt eine dauerhafte UUID. Jeder Termin verwendet
`installationUUID:eventUUID:occurrenceUUID` (maximal 191 Zeichen). Ein normaler
Veranstaltungsdatensatz besitzt genau einen Termin; dafür ist die stabile Event-UUID
zugleich Occurrence-UUID. Zusätzliche separat verwaltete Vorkommen können über die
Event-ParkPay-API eine eigene UUID verwenden. Titel und Zeiten beeinflussen die ID
nicht. Serien werden nicht anhand von Uhrzeiten oder Namen zusammengefasst.

Die Integration benötigt keine neue SQL-Tabelle: Konfiguration, Zuordnungen und
Outbox verwenden bestehende Integrationseinstellungen bzw. CMS-Zustandsspeicherung.
Ein vollständiger verschlüsselter Systemumzug erhält IDs, Revisionen, Links und
unversendete Nachrichten. Zugangsdaten werden nur beim ausdrücklich gewählten
Umzug **einschließlich Zugangsdaten** mitgenommen und im Ziel neu verschlüsselt.
Ohne Zugangsdaten bleibt der Versand deaktiviert. Quellinstanz vor Aktivierung der
Zielinstanz stoppen: niemals zwei aktive Kopien derselben Identität betreiben.
Eine neue Basisadresse bei bestehenden Zuordnungen benötigt manuelle Migrationsklärung.
Normale Inhalts-/Vorlagenkopien kopieren keine ParkPay-Verknüpfungen oder Schlüssel.

Vor Updates/Umzügen wie gewohnt Datenbank, CMS-Speicher und Installationsschlüssel
sichern. Ein Rollback auf eine ältere Kiosky-Version stoppt den neuen Versand;
bereits in ParkPay angelegte Angebote bleiben dort bestehen und müssen bei Bedarf
bewusst deaktiviert werden. Schlüsselverlust erfordert Wiederherstellung oder Rotation.

## Prüfnachweis

Automatisierte Tests verwenden synthetische Kataloge/Antworten und lokale Datenbanken.
Sie prüfen Rechte, Verschlüsselung, Euro/Cent, Sommerzeit, getrennte Vorkommen,
Revisionsreihenfolge, Leasing, Wiederholungen, Deaktivierung und Antwortvalidierung.
Native PHP-Verträge werden für WordPress und TYPO3 ausgeführt; Browserprüfungen
verwenden für CMS-Ansichten Transportadapter zusätzlich zu den PHP-Speichertests.
Eine produktive ParkPay-URL samt Zugang wurde nicht bereitgestellt: **es wird keine
geprüfte Live-Verbindung behauptet**. Nach der Einrichtung den Katalogtest und ein
inaktives Testangebot im eigenen ParkPay prüfen, bevor Angebote veröffentlicht werden.

## Interne Veranstaltungsarten getrennt freigeben

Unter **Einstellungen → Veranstaltungen → Veranstaltungsarten und Standardbilder**
(ebenso unter **Werbung**) eine neue Art anlegen oder „Bearbeiten“ öffnen. Zwei
unabhängige Checkboxen steuern **Veranstaltungswerbung** und **Website-Kalender**.
Für „Tagung“ beide abwählen. Die Veranstaltung bleibt intern erhalten, kann normal
geplant werden und besitzt weiterhin die freiwillige ParkPay-Auswahl mit eigenem
Preis/Freischaltungszeitpunkt. Keine Veröffentlichung wird durch diese Auswahl erzwungen.

Die Werbeauswahl gilt bei bewusstem Speichern in der neuen Oberfläche für manuelle
und importierte Termine. Bestehende Installationen behalten bis zu einer solchen
Änderung ihre bisherigen Regeln. Auch nach Umbenennen und Löschen einer Art bleiben
Sperren für vorhandene Veranstaltungen bestehen; die Veranstaltungen selbst werden
nicht gelöscht. Verschlüsselte Systemumzüge erhalten die Freigaben.

## Zusätzliche Anzeige im regulären ParkPay-Shop (ab Kiosky 3.64.7)

Voraussetzung ist **ParkPay ≥ 0.67.0 mit Migration 063**, OpenAPI 1.1.0 bei
unveränderter `schemaVersion: 1`. Bestehende Verbindung und Schlüssel weiterverwenden.
Im Veranstaltungseditor unter **ParkPay-Parkangebot** die Checkbox **Zusätzlich auf
der regulären ParkPay-Buchungsseite anzeigen** setzen. Ohne ausdrückliche Freigabe
bleibt ein neues Angebot nur über seinen eigenen Veranstaltungslink erreichbar.
Die Option gilt je zugeordnetem Termin; zusätzliche Serientermine verwenden dieselben
Felder über die bestehende `occurrenceId`-Zuordnung.

Drei unabhängige Zeiträume:

| Zweck | Felder | Bedeutung |
| --- | --- | --- |
| Parkberechtigung | Parkbeginn / Parkende | Fester Parkzeitraum; Gesamtpreis auch bei mehreren Tagen |
| Verkauf | Buchbar ab / Buchbar bis | Begrenzung des Verkaufs am eigenen Veranstaltungslink und im Shop |
| Shop-Anzeige | Anzeigen ab / Anzeigen bis | Zusätzliche Begrenzung der regulären Shop-Anzeige |

Anzeige-Beginn ist einschließlich, Ende ausschließlich. Leere, bewusst bearbeitete
Grenzen werden als `null` übertragen. Ausblenden sendet `showInShop: false`, ohne
Grenzen zu löschen. Die Zeitfelder verwenden wie der Veranstaltungseditor
Europe/Berlin; UTC-Antworten werden einschließlich Sommerzeit zurückgerechnet.
Unveränderte Felder werden nicht aus gerundeten Eingabefeldern neu erzeugt.
Sind beide effektiven Grenzen bekannt, muss das Ende später liegen; auch eine
Teiländerung wird gegen die gespeicherte Gegen-Grenze geprüft. Bei unbekannten
ParkPay-Grenzen bleibt ParkPays Validierung maßgeblich. Eine Ablehnung mit 422
wird als Fehler angezeigt und nicht unbegrenzt wiederholt; Eingaben korrigieren
und einen neuen Stand speichern. Der bestätigte Stand bleibt erhalten.

Der Button **Reguläre Buchungsseite** verwendet `publicBookingUrl` unverändert.
Er beschreibt eine konfigurierte Freigabe, garantiert aber keine momentane Anzeige
oder Buchbarkeit: Aktivierung, Standort sowie Verkaufs-/Anzeigezeit müssen passen.
**Buchungslink öffnen/kopieren** und der lokale Event-QR-Code behalten die eigene
`bookingUrl`. Es werden weder Integrationsschlüssel noch Verwaltungslinks in
Display-Payloads aufgenommen; keine fremden Iframes benötigt.

### Migration und Rückfall

Kein Datenbankschema- oder Schlüsselwechsel und keine erneute Massensynchronisation.
Bei alten Zuordnungen werden unbekannte Anzeigeeinstellungen **ausgelassen**, bis der
Nutzer das jeweilige Feld bewusst bearbeitet. Ein indeterminierter Haken mit Hinweis
kennzeichnet unbekannte Freigabe. Bereits bekannte, lokal gespeicherte Felder bleiben
bei Teiländerungen erhalten. Eine neue Antwort kann die zuletzt bestätigte Freigabe
und Grenzen anzeigen, ohne sie ungefragt in künftige Nachrichten zu übernehmen.
Jede echte Änderung erzeugt ein vollständiges Upsert mit Titel/Parkzeit und neuer
Revision; Netzwerk-Retries nutzen unveränderte gespeicherte Payloads. Vorhandene
Outbox-Aufträge bleiben gültig. 410 bleibt ein manueller Klärungsfall.

Vor einem Rückfall auf eine ältere Kiosky-Version ausstehende neue Aufträge abarbeiten
oder zusammen mit dem Zustandsbackup wiederherstellen: Ältere Payload-Prüfer kennen
die drei neuen Felder nicht. Keine Aufträge manuell löschen oder Revisionen zurücksetzen.
Die Tests verwenden isolierte HTTP-/Datenbank-Fixtures, keine produktive ParkPay-Instanz.
