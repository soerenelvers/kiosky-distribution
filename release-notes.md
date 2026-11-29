## [3.55.0]

- Neue authentifizierte External-Control-Aktion für Home Assistant: höchste aktuell gültige DWD-Warnung eines Standorts auswählen und gezielt ausspielen. Zukünftige/abgelaufene Warnungen bleiben unberücksichtigt; Gleichstände sind deterministisch.
- Einblenddauer, einmalige/durchgehende/wiederholte Ausgabe, Wiederholungsintervall, Mindestwarnstufe und maximale Gesamtlaufzeit einstellbar. Gesamtlaufzeit bleibt über Neustarts und DWD-Abgleich erhalten und wird lokal im Player begrenzt.
- Identisches Verhalten für Standalone, WordPress und TYPO3; keine Änderung an amtlichen Texten/Endzeiten, Standortvorgaben oder bestehenden Warnungsprioritäten. Keine passende Warnung ist ein expliziter erfolgreicher Leerlauf; Providerfehler erhalten bestehende Warnungen.
