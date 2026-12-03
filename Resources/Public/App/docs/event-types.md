# Veranstaltungsarten und Standardbilder

Ab 3.61.0 stehen unter **Einstellungen → Veranstaltungen** und **Einstellungen → Werbung** dieselben Veranstaltungsarten zur Verfügung. Administratoren können sie verwalten; Veranstaltungsredakteure verwenden die Arten im Veranstaltungsdialog.

- **＋ Neue Art anlegen** erstellt eine Auswahl auch ohne vorhandene Veranstaltung.
- **Bearbeiten** öffnet Namen und Standardbild. WordPress/TYPO3 verwenden ihre nativen Medienbrowser, Standalone die eigene Mediathek; dort kann auch hochgeladen werden.
- **Bestehende Veranstaltungen mit umbenennen** ist vorbelegt und kann abgewählt werden. Mit dieser Option werden die passenden Veranstaltungsarten aktualisiert und bei importierten Datensätzen gegen Überschreiben geschützt. Bilder, Veranstaltungszeiten und Zeitzuweisungen bleiben erhalten.
- **Standardbild entfernen** löst nur die Zuordnung; die Mediendatei bleibt bestehen.
- **Art löschen** entfernt die Auswahl, die Werbefilter-Zuordnung und ihr Standardbild. Vorhandene Veranstaltungen behalten ihren bisherigen Typ. Beim Bearbeiten einer solchen Veranstaltung bleibt der gespeicherte Wert auswählbar. Die gelöschte Art erscheint nicht durch Neuladen oder alte Veranstaltungsdaten erneut; sie kann ausdrücklich neu angelegt werden.

Ein eigenes Veranstaltungsbild hat Vorrang. Standardbilder gelten auch ohne aktivierten Werbefilter für den Website-Kalender. Der Werbefilter bezieht sich weiterhin auf importierte Veranstaltungen; manuelle Veranstaltungen werden entsprechend den bestehenden Werberegeln einbezogen.

Die Bearbeitung im Dialog wird erst mit **Art speichern** übernommen. Die Werbefilter-Checkboxen werden weiterhin mit **Werbung speichern** übernommen. Der Katalog wird zusammen mit den Werbeeinstellungen in vollständige, verschlüsselte Systemumzüge zwischen allen drei Varianten übernommen; es ist keine neue Datenbankmigration nötig.
