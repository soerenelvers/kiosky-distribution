# Kiosky – Überblick im WordPress-Dashboard (ab 3.64.9)

Nach Installation oder Update erscheint **Kiosky – Überblick** direkt unter
**WordPress → Dashboard → Übersicht**. Das native Widget lässt sich wie andere
Dashboard-Kacheln verschieben, einklappen und über **Ansicht anpassen** persönlich
ausblenden. Es benötigt keine zusätzliche Konfiguration.

- Aktuelle bzw. heutige und nächste freigegebene Veranstaltung mit Termin, Titel,
  Untertitel und gegebenenfalls Hinweis auf Absage/Verlegung. Entwürfe entfallen.
- Anzahl Online-, Offline- und aller Displays. Online erfordert eine passende
  aktuelle Statusmeldung innerhalb von 60 Sekunden; der Status ist ein Standbild
  zum Seitenaufruf und kein Nachweis des sichtbaren Bildschirminhalts.
- Aktuell gültige gespeicherte Warnmeldungen: Anzahl aktiviert/zur Freigabe und
  höchstens fünf Meldungen mit Titel und Ablauf. Keine erneute DWD-Abfrage beim
  Öffnen des Dashboards. Freigegeben heißt nicht zwangsläufig gerade sichtbar,
  insbesondere bei Einmal-/Intervallregeln. Einzelheiten stehen unter Presets & Warnungen.
- Direkte Links zu den erlaubten Kiosky-Bereichen; keine Aktion löst unmittelbar
  Warnungen aus oder verändert Inhalte.

## Rechte und Freischaltung

Nur angemeldete Benutzer mit bestehendem Kiosky-Zugang und einer zulässigen
Übersichtsrolle erhalten das Widget. Administratoren und Redakteure sehen die
freigeschalteten Bereiche. Betrachter erhalten Veranstaltungen und Displaystatus,
keine Warnungen oder Links zur Warnungssteuerung. Mediengestalter und Benutzer ohne
Kiosky-Übersichtsrechte erhalten kein Widget; ihre bestehenden Inhaltsrechte werden
nicht erweitert. Lizenzfreigaben und lokal deaktivierte Module werden berücksichtigt;
eine deaktivierte Übersicht blendet die gesamte Kachel aus. Warnungen benötigen
Verwaltungs-/Redaktionsrechte sowie die Module Presets/Warnungen und Displays.

## Performance und Daten

Menü und Kachel verwenden pro Website und PHP-Seitenaufruf dieselbe nur lesende
Momentaufnahme des nativen WordPress-Speichers, inklusive des kleinen Player-
Statusspeichers. Es gibt keinen persistenten gemeinsamen HTML-Cache zwischen Benutzern,
keine neuen Hintergrundjobs, kein Polling und keine zusätzliche API-/HTTP-Anfrage.
Die Kachel nutzt den vorhandenen gemeinsamen Übersichtsprojektor, berechnet aber
keine Zeitplan-/Kanalabfolgen und lädt keine Mediathek, Benutzerlisten, Slide-Dokumente,
Schriften, Zugangsdaten oder externe Veranstaltungsquellen. Die kleinen Stilregeln
werden ausschließlich auf der berechtigten WordPress-Dashboard-Seite geladen.

Zum Aktualisieren die WordPress-Dashboard-Seite neu laden. Zeitangaben verwenden
die Standortzeitzone aus der Kiosky-Übersicht, ersatzweise Europe/Berlin. Private Notizen,
Player-Schlüssel und technische Warnungsdokumente werden nicht ausgegeben; Texte
werden maskiert. Bei Lesefehlern erscheinen keine technischen Fehlerdetails.

Keine Datenbankmigration und keine neuen Schlüssel erforderlich. Beim Downgrade
entfällt die zusätzliche Kachel. Standalone und TYPO3 bleiben funktional unverändert.
Die Tests verwenden isolierte PHP-/WordPress-Stubs, den echten nativen StateStore,
reale Widget-HTML-Ausgabe und Chromium in Smartphone-, Tablet- und Desktopbreiten;
Installationen und Upgrades werden zusätzlich in der CMS-CI geprüft.
