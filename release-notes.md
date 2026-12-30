## [3.64.10]

- Privater Prüfkandidat für den Übergang von GitHub- auf selbst gehostete GitLab-Builds; bestehende Lizenz- und Updatewege bleiben unverändert. Veröffentlichung und produktive Umstellung erst nach vollständiger Freigabe.
- Geführter Samsung-Tizen-WGT-Installer mit Gerätesuche/-prüfung, bestätigter App-Installation und Neustart; vorhandene Player- und Kopplungsdaten bleiben erhalten.
- macOS-Player: fehlende Plist-Werte korrekt behandeln; native Prüfungen in einer isolierten GUI-Umgebung.
- Standalone-Update: Bei teilweise fehlgeschlagenem Backup werden ungesicherte Originale nicht gelöscht; angefangene Kopien werden zurückgesetzt und der Updatezustand atomar aktualisiert.
- Reproduzierbare isolierte CI-Kandidaten für Standalone, WordPress und TYPO3 mit Player-Feed-/Artefakt-Prüfsummen, bestehender Update- und Lizenzprüfung sowie fest gepinnter historischer CMS-Upgrade-Fixture.
- Update-Transporte: öffentliche GitHub-Contents-Feeds auch ohne Token in Standalone, WordPress und TYPO3; Zugangsdaten strikt nach konfigurierter HTTPS-Quelle und Typ getrennt, keine Weitergabe über Redirects. Authentischer öffentlicher 3.64.9-WordPress-Upgradeprüfstand ohne Adapterersatz.
