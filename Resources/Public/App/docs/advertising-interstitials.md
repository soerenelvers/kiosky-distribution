# Zwischenslides in der Werbung

Unter **Einstellungen → Werbung → Zwischenslides in der Werberotation** je Format
Slides auswählen und pro Eintrag „Nach jeder … Werbung“ einstellen (1–500).
Die Pfeile bestimmen die Reihenfolge, wenn mehrere Einträge gleichzeitig fällig sind.

Bei A = 1 und B = 2 lautet die Rotation:

`Werbung 1 → A → Werbung 2 → A → B → Werbung 3 → A → Werbung 4 → A → B`

Gezählt werden aktuell ausspielbare Veranstaltungswerbungen und eigene Werbeslides,
auch manuell in den Werbekanal eingefügte. Zwischenslides selbst erhöhen den Zähler
nicht und belegen keine Werbe- oder Veranstaltungsplätze. Ein als Zwischenslide
gewählter Slide läuft dort ausschließlich nach seiner Regel, auch mit einem Werbe-Tag.
Nur veröffentlichte, aktuell gültige Slides laufen. Die Regeln gelten auch nach dem
letzten Werbeslide; im nächsten Durchlauf beginnt der Zähler wieder bei 1.
Ohne reguläre Werbung werden keine Zwischenslides ausgegeben.

Vorhandene Einträge ohne gespeicherten Abstand verwenden 1. Zuvor liefen sie nur
zwischen automatischen Veranstaltungswerbungen; künftig nach jedem regulären
Werbeslide, einschließlich am Ende. Die gespeicherten ID-Listen bleiben erhalten;
die Abstände werden je Format in derselben Reihenfolge mitgespeichert.
Standalone, WordPress und TYPO3 verwenden dieselben Regeln.

## Eigene Laufzeit je Zwischenslide (ab 3.64.0)

Unter Werbung kann jede Zwischenzeile zusätzlich zur Häufigkeit eine **Laufzeit
in Sekunden** erhalten (ganze Zahl von 3 bis 600). Das gilt nur für diese Verwendung
im jeweiligen Werbekanal; der Originalslide bleibt unverändert. Auch beim
Verschieben einer Zeile bleiben Slide, Abstand und Laufzeit zusammen.

Ein leeres Feld bedeutet **Automatisch**: bei Videos die bekannte Videolänge,
ansonsten die allgemeine Werbedauer. Eine ausdrücklich eingetragene Laufzeit
überschreibt diese automatische Auswahl. Zwischenslides belegen weiterhin
keinen Platz in der Anzahl der Veranstaltungswerbung.

Die interne Einstellung `interstitialDurations` enthält für `landscape` und
`portrait` jeweils eine Liste parallel zu `interstitialSlideIds` und
`interstitialIntervals`; `null` bedeutet automatisch. Fehlende Angaben behalten
das bisherige Verhalten. Die Listen werden einschließlich Systemumzug gespeichert.
