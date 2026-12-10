# Ressourcenverbrauch der Player-Abrufe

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
