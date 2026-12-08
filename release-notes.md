## [3.64.0]

- Warnanzeigen im Quer- und Hochformat neu proportioniert: sichere Ränder, vollständig sichtbares Warnsymbol, besser lesbare Handlungshinweise und Anpassung langer Texte an die verfügbare Fläche. Orientierung und Skalierung berücksichtigen auch gedrehte Displays und UHD.
- Warnungstyp in der Standardanzeige erhält die gewählte Textfarbe. Mehrfachwarnungen skalieren auf großen Displays mit; eine einzelne gruppierte Warnung nutzt eine ganze Spalte. Eigene Warnvorlagen behalten ihre festgelegte Gestaltung.

- DWD-Warnungen optional als Pop-up links/rechts unten oder als Bauchbinde über die untere Viertelhöhe ausspielen. Alle bestehenden Zeit-, Wiederholungs-, Anzahl- und Gesamtlaufzeitregeln sowie amtliche Enden bleiben erhalten. Standard bleibt Vollbild; API/Home Assistant und Companion 1.5.0 unterstützen die Auswahl.
- Unter Presets & Warnungen neue Live-Übersicht je Display mit Restzeit, Wiederholungspausen, nächstem Beginn, Gesamtende und Einblendungsanzahl. Statuslesen ist ohne DWD-Abruf, Medienauflösung und Zähler-/Zustandsänderung; Countdown nutzt die Serveruhr, Standortrechte werden berücksichtigt.
- Zwischenslides mit eigener Laufzeit von 3–600 Sekunden je Einsatz. Leere Felder behalten Videolänge/allgemeine Werbedauer. Reihenfolge und Abstände bleiben erhalten, Originalslides werden nicht verändert und Zwischenmaterial belegt keinen Veranstaltungsplatz.
