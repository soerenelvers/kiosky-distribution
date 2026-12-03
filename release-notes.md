## [3.62.0]

- Veranstaltungsarten getrennt für Werbung und Website-Kalender freigeben. Die Werbeauswahl berücksichtigt manuelle und importierte Termine; interne Arten wie Tagung können aus beiden öffentlichen Wegen ausgeblendet und trotzdem gezielt an ParkPay übergeben werden. Umbenennung und Löschung erhalten bestehende Sichtbarkeitssperren.

- ParkPay-Schnittstelle für Standalone, WordPress und TYPO3: Veranstaltungen und importierte Termine freiwillig auswählen, Preis, Freischaltung, separaten Parkzeitraum, Aktivstatus sowie Standort/Vorlage im Veranstaltungseditor festlegen.
- Verschlüsselte serverseitige Schlüssel, geprüfte HTTPS-Ziele mit DNS-Pinning und Redirect-Sperre, zwischengespeicherter Katalog, dauerhafte atomare Versandwarteschlange mit stabilen IDs, Revisionen, identischen begrenzten Wiederholungen und bewusster Konfliktklärung. Deaktivierungen überleben lokale Löschungen.
- Bestätigte öffentliche ParkPay-Buchungslinks und lokale QR-Codes als Veranstaltungsfelder; keine Schlüssel oder Verwaltungslinks an Player. QR-Darstellung passt auch in rechteckige Elementrahmen. Responsive Bedienung, getrennte Hintergrundjobs und Erhalt der Zuordnungen bei verschlüsselten Systemumzügen.
