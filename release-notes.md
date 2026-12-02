## [3.60.0]

- Sicherheitskorrektur im separaten Update-Dienst: transitive WebSocket-Bibliothek `ws` auf 8.23.0 festlegen (GHSA-37g9-w4hg-h9qr), ohne Wrangler oder den Veröffentlichungsprozess zu ändern.

- Verlegte Veranstaltungen behalten bis zum ursprünglichen Ende den alten Termin und den Hinweis „Verlegt auf …“ in Kalender, Werbung und Event-Elementen. Ohne Endzeit gilt das Ende des ursprünglichen Veranstaltungstags. Danach automatischer Wechsel zum neuen Termin und Status „Veröffentlicht“, mit einmalig verschobenen relativen Veranstaltungszeiten.
- Importierte Terminangaben auch während der Hinweisphase schützen; bestehende Zeitzuweisungen erhalten. Gemeinsame Umsetzung und Regressionen für Standalone, WordPress und TYPO3.
