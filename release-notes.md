## [3.56.0]

- DWD-Auslöse-Dialog mit Ende nach Anzahl, nach Gesamtlaufzeit oder bei der zuerst erreichten Grenze. Amtliches Ende und bekannte Rücknahmen bleiben wirksam. Zähler gelten je Display bzw. gemeinsamer Ausgabe, überstehen Neustarts und zählen ausgefallene Intervalle nicht mit.
- Externe DWD-Aktion unterstützt `selection: all` für alle aktuell gültigen Warnungen eines Standorts und `maxPresentations` für begrenzte Wiederholungen; mit Home Assistant ab Integrationsversion 1.2.0 steuerbar. Bestehende Aufrufe bleiben kompatibel.
- Überarbeitete Sammelausgabe für Querformat, Hochformat, UHD und kleine Browser: Warnstufen-Badges, Gültigkeitsangaben, gemeinsame Gebietsüberschrift und einmalige identische Handlungshinweise. Individuelle amtliche Beschreibungen bleiben erhalten; sehr lange Texte sind bei kleinen Ansichten scrollbar statt bis zur Unlesbarkeit verkleinert.
