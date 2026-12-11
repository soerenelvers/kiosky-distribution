# Ressourcenverbrauch der Player-Abrufe

## Übersicht ab 3.64.5

Die Übersicht verwendet `GET /api/dashboard/summary` statt vier vollständiger
Katalogabfragen für Veranstaltungen, Displays, Kanäle und Zeitpläne. Der
autorisierte Leseweg liefert zwei Veranstaltungskarten, Zählwerte und höchstens
200 geplante heutige Beginn-/Ende-Wechsel. Er lädt keine Slide-Dokumente und
listet keine Medien oder CMS-Benutzer auf. Die heutigen Grenzen berücksichtigen
Standortzeitzone, wiederkehrende Zeitpläne, Sommerzeit und Veranstaltungsabläufe.
Diese Planungsliste ist kein Nachweis tatsächlich empfangener Player-Inhalte.

Eine sichtbare Übersicht aktualisiert diese Zusammenfassung einmal pro Minute;
in verborgenen Tabs und während offener Dialoge unterbleibt das passive Laden.
Warnungsbuttons bleiben erhalten. Ihre Ziele und Aktivierung werden aus der
Zusammenfassung übernommen, sodass beim Öffnen zwei weitere Standort- und
DWD-Konfigurationsabfragen entfallen. Live-Verbindungsmonitor und Player-Abrufe
bleiben unverändert. Berechtigungen und Modulfreigaben gelten weiterhin.

`tests/dashboard-summary.test.ts` prüft Node/PHP-Parität, Wiederholungen und
Sommerzeit sowie schmale SQL-Abfragen und Standortgrenzen.
`tests/dashboard-browser.py` prüft die gemeinsame Oberfläche über drei
Transportvarianten und Breiten von 320 bis 1440 Pixeln. Das ersetzt keine
Lastmessung einer produktiven WordPress-Installation auf Plesk.

## Weiterer Schritt ab 3.64.4

Die gemeinsame Player-Oberfläche überträgt den regulären Heartbeat zusammen mit
dem nächsten Inhaltsabruf (`POST /api/player/{slug}/state` mit `heartbeat`). Die
übrigen Inhaltsabrufe bleiben GET. Slidewechsel und ein separater Status-Timer
erzeugen keine zusätzlichen HTTP-Anfragen mehr. Die Inhaltsabfrage bleibt bei
fünf Sekunden; Status, Diagnose und Ausspielnachweise werden ungefähr alle
15 Sekunden sowie beim nächsten Abruf nach einem Slide-/Kanalwechsel übertragen.
Ausdrückliche Befehlsbestätigungen nutzen weiterhin
sofort den bisherigen Heartbeat-Endpunkt. Alte Player bleiben kompatibel.

Ein kombinierter Abruf wird mit demselben Geräteschlüssel autorisiert und darf
weder einen Player registrieren noch Befehle bestätigen. Vorschau und
Schriftdownload bleiben GET. WordPress kann die reine Statusänderung weiterhin
in der kleinen Laufzeitoption speichern. Temporäre ParkPay-Links werden erst
nach dem Speichersnapshot projiziert und vor dem Speichern entfernt; sie können
deshalb nicht mehr den Status-Schnellweg als vermeintliche Inhaltsänderung
verwerfen. Öffentliche Links bleiben in der autorisierten Ausgabe vorhanden.

Der Browsertest unterstützt `KIOSKY_LOAD_PLAYERS=50`. Bei 15 Playern mit
Dreisekunden-Slides sank die Zahl der Player-Anfragen im Zwölfsekundenfenster von
108 (36 State, 72 Heartbeat) auf 35 (davon acht kombinierte State-Abrufe).
Es gab keine regulären zusätzlichen Heartbeat-Anfragen; Warnungen und Befehle
funktionierten weiter. Der native WordPress-Speichertest prüft außerdem 50
simulierte Player und reine Statusänderungen mit aktiver ParkPay-Verknüpfung.
Die HTTP-Smokes prüfen kombinierte Abrufe in echten WordPress-/TYPO3-Installationen.

Die Kosten zusätzlicher Netzwerkverbindungen sind nicht null. Das Ziel von
30–50 Playern ist mit dem konkreten Datenbestand und der jeweiligen PHP-/MySQL-
Konfiguration zu prüfen; der Browsertest ersetzt keine Kapazitätsmessung auf Plesk.
Die gemeinsame Oberfläche wird nach einem Serverupdate beim nächsten freigegebenen
Web-Player-Update geladen; ein gezieltes Neuladen des Players übernimmt sie sofort.

## Optimierung ab 3.64.3

Ab 3.64.3 vermeiden die drei Ausgaben wiederholte Arbeit innerhalb einer
Ausspielantwort. Der Fünfsekundentakt für Inhalte, Warnungen und Befehle und die
15-sekündlichen Heartbeats bleiben unverändert.

- WordPress und TYPO3 laden für `state`, `commands`, `heartbeat`, `proof` und
  `capture` keine CMS-Benutzerlisten. Die Geräteautorisierung bleibt im gemeinsamen
  Kern verpflichtend; die administrative Benutzerverwaltung nutzt weiter die
  vollständigen Listen. Medien werden nur für die autorisierte Ausgabe aufgelöst.
- Die entschlüsselte und signaturgeprüfte Modulfreigabe wird innerhalb eines
  PHP-API-Aufrufs wiederverwendet und im `finally` verworfen, auch bei Fehlern und
  CAS-Wiederholungen. Andere verschlüsselte Lizenzdaten oder ein anderer
  Lizenzserver/Prüfschlüssel invalidieren sie sofort. Standalone begrenzt diese
  Wiederverwendung auf die synchrone Ausspielauflösung und prüft auch darin den
  aktuellen verschlüsselten Datenbankwert und die konfigurierte Autorität.
- Die Auswahl derselben Veranstaltung und ihre öffentlichen Ablaufzeilen werden
  pro Antwort nur einmal berechnet. Verknüpfte Veranstaltungen müssen nicht den
  gesamten Veranstaltungskatalog projizieren. Es gibt keinen zusätzlichen
  antwortübergreifenden Inhaltscache und damit keine neue Cache-Verzögerung für
  Warnungen, Zeitpläne, geänderte Inhalte oder Lizenzsperren.

## Nachvollziehbare Prüfung

`php tests/player-request-cost-test.php` führt je 15 Abrufe für WordPress und TYPO3
gegen den echten PHP-Domainkern aus: 40 Slidepositionen, 200 Veranstaltungen und
öffentliche/private Ablaufzeilen. Die RSA-Verifikation wird im Test gezählt.
Der Test fordert genau eine Verifikation je Abruf, unveränderte Eventauswahl und
Ausgabe sowie unmittelbar wirksamen Lizenzentzug beim nächsten Abruf.

Auf dem Entwicklungsrechner benötigte der Stand 3.64.2 für diese Fixture je rund
1,22 Sekunden und 750 RSA-Verifikationen; der optimierte Stand rund 46–47 ms und
15 Verifikationen. Das ist eine isolierte Messung des Domainkerns, kein Benchmark
des WordPress-Bootstraps, von Plesk, der Datenbank oder eines produktiven Servers.
Die belastbare strukturelle Verbesserung ist die Reduktion der wiederholten
Verifikationen und Eventaufbereitung; echte Serverersparnisse hängen von Inhalt,
Hosting, Plugins und Zahl der Player ab.

`tests/player-request-performance.test.ts` prüft zusätzlich Standalone-Scopes,
veränderte Schlüssel und gespeicherte Lizenzdaten, Fehlerbereinigung und
unveränderliche Ergebnisse für Aufrufer. Der native WordPress-Smoke-Test lässt
jede Benutzerabfrage während echter anonymer Player-Aufrufe fehlschlagen und
kontrolliert gültige und ungültige Geräteschlüssel. CMS-Installation und Upgrades
werden vor Veröffentlichung in GitHub geprüft.

Bei weiter hoher Last sind PHP-Worker-Auslastung, langsame REST-Anfragen,
Datenbankzeiten und parallele Cron-/Importläufe unter realer Last zu messen.
Eine weiterhin ausgespielte Offline-Kopie beweist keine aktive Serververbindung;
der echte Heartbeat-Status wird durch diese Optimierung nicht künstlich verlängert.
