## [3.64.7]

- ParkPay: zusätzliche Freigabe für den regulären Buchungsshop mit eigenem Anzeigezeitraum, getrennt von Verkauf und Parkberechtigung. Bestehende unbekannte Einstellungen bleiben unverändert; Ausblenden erhält Grenzen, leere Grenzen werden ausdrücklich entfernt.
- Validierung effektiver Zeitfenster und atomarer Rückfall bei ungültigen Teiländerungen; vollständige Upserts mit neuen Revisionen und unveränderte Retry-Snapshots. Bestätigte Shop-Konfiguration und gelieferter regulärer Buchungslink im Editor, bisherige Veranstaltungslinks und QR-Codes bleiben erhalten.
- Gemeinsame mobile Oberfläche sowie Protokoll-, Migrations-, Rechte-, Transport- und Persistenztests für Standalone, WordPress und TYPO3; Einrichtung und ParkPay-Voraussetzungen dokumentiert.
