# Schnellaktionen auf der Übersicht

Ab 3.64.6 öffnet das Zahnrad oben rechts bei **Übersicht → Schnellaktionen** den
zentralen Editor. Die Konfiguration gilt für die gesamte Installation und alle
Geräte. Nur Administratoren mit tatsächlichen Einstellungsrechten können sie
bearbeiten; in TYPO3 erhält die Rolle `manager` dadurch keine Einstellungsrechte.

Bis zu 24 Einträge lassen sich hinzufügen, entfernen und umsortieren. Beschriftung,
optionale Beschreibung und Aktion werden pro Eintrag eingestellt. Die Pfeiltasten
funktionieren auch auf Smartphones und Tablets; am Desktop kann zusätzlich gezogen
werden. Änderungen werden erst mit **Speichern** übernommen. **Abbrechen** verwirft
den Entwurf, **Standardauswahl einsetzen** ersetzt zunächst nur den Entwurf.
Eine ausdrücklich gespeicherte leere Liste bleibt leer.

Der Katalog enthält Slide-Erstellung (Vorlagenwahl, leer, URL und Medienimport),
Kanäle, Displays, Gruppen, Matrizen, Veranstaltungen und Vorlagen, Zeitplanung,
Presets, Warnungen und die übrigen Modulansichten. Ein bestimmtes Preset kann mit
**Bestimmtes Preset ausführen** gewählt werden. Vor der Ausführung wird der aktuelle
Preset-Katalog gelesen und die bestehende ausdrückliche Bestätigung verlangt.
**Warnung vorbereiten** öffnet die Warnungssteuerung mit Zielen, Inhalt und Laufzeit;
die Veröffentlichung erfolgt über deren vorhandene Bestätigung.

Jeder Benutzer sieht nur Einträge für verfügbare Module und seine Rechte. Gespeicherte
Aktionen aktivieren keine Module und verleihen keine Rechte. Vorübergehend nicht
verfügbare Einträge bleiben in der zentralen Konfiguration erhalten. Es gibt keine
frei eingebbaren Skripte, URLs oder API-Aufrufe; ausführbar sind ausschließlich die
bekannten Aktionsschlüssel. Beschriftungen werden als Text ausgegeben.

Die Übersicht übernimmt die kleine Konfiguration aus ihren vorhandenen Abfragen.
Ein zusätzlicher periodischer Abruf und neue Player-Abfragen entstehen nicht.
Preset-Auswahldaten werden erst beim Konfigurieren eines solchen Eintrags oder bei
der ausdrücklichen Ausführung geladen. Konkurrierende Administratoränderungen sind
über eine Revision geschützt: Ein veralteter Entwurf überschreibt keine neuere
Konfiguration. Der Dialog behält die Eingaben und meldet den Konflikt.

Die Konfiguration wird bei vollständigen Systemumzügen zwischen Standalone,
WordPress und TYPO3 übernommen. Ältere Pakete ohne diese optionale Einstellung
verwenden die Standardauswahl. Es gibt keine Datenbankmigration und keine neuen
Abhängigkeiten.
