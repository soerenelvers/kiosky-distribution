# Veranstaltungsstatus ab 3.38.0

| Status | Verwaltung | Kalender, Werbung und automatische Event-Auswahl |
|---|---|---|
| Entwurf | Vollständig bearbeitbar | Unsichtbar |
| Veröffentlicht | Vollständig bearbeitbar | Sichtbar, bestehende Feld-/Typ-/Standortfreigaben gelten zusätzlich |
| Abgesagt | Vollständig bearbeitbar | Sichtbar mit Status „Abgesagt“; virtuelle Werbung erhält einen Stempel, öffentliche Kalender verbergen den Ticket-Link. Die Absagekennzeichnung bleibt auch bei ausgeschalteter allgemeiner Statusanzeige sichtbar |
| Verlegt (ab 3.58.0) | „Verlegt auf“ mit neuem Datum und Beginn erforderlich | Bis zum ursprünglichen Ende am alten Termin sichtbar mit „Verlegt auf …“; danach neuer Termin und „Veröffentlicht“ |
| Archiviert | Bleibt in der Liste; bearbeitbar und als Vorlage/Kopie nutzbar | Unsichtbar |
| Gelöscht | Nur Name, Datum, Kennung/Herkunft und technische Zeitstempel; schreibgeschützt | Unsichtbar |

Neue manuelle Veranstaltungen, Importe, Kopien und Vorlagenverwendungen beginnen
immer als Entwurf. Erst ein anschließendes Speichern als veröffentlicht oder
abgesagt oder die Sammelaktion „Gewählte Entwürfe veröffentlichen“ gibt sie frei. Wiederholte Importe behalten die lokale Veröffentlichung;
ein gelöschter Datensatz wird nicht erneut befüllt. Die kleine Herkunftskennung
verhindert das erneute Anlegen derselben externen Veranstaltung.

Das explizite Veranstaltungsende archiviert beim Erreichen der Endzeit. Ohne
gültige Endzeit bleibt der gesamte Veranstaltungstag in Europe/Berlin erhalten.
Ohne gültiges Datum gibt es keine automatische Archivierung. Eine geplante
Veranstaltung mit bereits vergangener Endzeit bleibt damit nicht veröffentlicht.
Standalone prüft minütlich und beim Listenabruf, CMS bei API-Aufrufen. Öffentliche
Selektoren prüfen den Zeitablauf zusätzlich, auch bei direkter Kalendereinbindung
ohne vorherigen Backendaufruf. Ohne Aufruf/Scheduler gibt es in PHP keine ständig
laufende Hintergrundausführung.

Die Migration übernimmt „Bereit“ als veröffentlicht, „Zu prüfen“ als Entwurf und
„Beendet“ als archiviert. Bisheriger Status „Ausverkauft“ wird veröffentlicht;
der Ticketstatus wird separat erhalten. Bestehende Papierkorb-Veranstaltungen
werden ebenfalls zu reduzierten gelöschten Datensätzen. Vor dem Update deshalb
eine vollständige Datensicherung erstellen, falls alte Papierkorbdaten noch
benötigt werden.

Löschen ist weiterhin administrativ und irreversibel: Veranstaltungstexte,
URLs, Bildbearbeitung, Rohdaten, interne Notizen und zugehörige Ablaufpunkte
werden entfernt. Verknüpfte Slides und Kanäle bleiben erhalten, ihre feste
Veranstaltungszuordnung wird gelöst. Gemeinsam nutzbare Medien und bewusst
gespeicherte Veranstaltungsvorlagen werden nicht pauschal gelöscht. SQLite gibt
gelöschte Seiten zur Wiederverwendung frei; eine Dateiverkleinerung per VACUUM
läuft nicht während einer Benutzeranfrage. Backups behalten ihren eigenen
Aufbewahrungszeitraum; die Reduktion ist keine sichere Löschung aller Backups.

## Sammelfreigabe und Ansichten ab 3.40.5

In der Programmverwaltung mehrere Veranstaltungen über ihre Checkboxen oder
„Alle sichtbaren Veranstaltungen auswählen“ markieren und **Gewählte Entwürfe
veröffentlichen** anklicken. Nach Bestätigung werden manuelle und importierte
Entwürfe gemeinsam freigegeben. Bestehende Veröffentlichungen, Absagen, archivierte,
abgelaufene oder gelöschte Veranstaltungen werden dabei nicht umgestellt. Die
Veranstaltungsdaten und gesperrten Importfelder bleiben erhalten. Es gelten die
normalen Veranstaltungs-Bearbeitungsrechte, keine neuen Benutzerrechte.

Der aufklappbare **Statusfilter** erlaubt mehrere Status gleichzeitig. Standardmäßig
sind Entwurf, Veröffentlicht und Abgesagt ausgewählt; Archiviert und Gelöscht bleiben
ausgeblendet. Für ausschließlich Entwürfe und Veröffentlichte „Abgesagt“ abwählen.
„Aktuelle“, „Alle“ und „Keine“ vereinfachen die Auswahl. Der Browser merkt sich die
gewählten Status. Ohne Auswahl ist die Ergebnisliste leer. Suche, Herkunftsfilter
und Sortierung gelten weiterhin zusätzlich. Auch außerhalb des Filters ausgewählte
Veranstaltungen werden im Auswahlhinweis kenntlich gemacht.

## Veranstaltung verlegen (ab 3.58.0)

In der Programmverwaltung eine bestehende Veranstaltung öffnen, Status **Verlegt**
wählen und **Verlegt auf** mit Datum und Uhrzeit (Europe/Berlin) ausfüllen.
Ab 3.60.0 bleiben Datum, Beginn und die weiteren Zeiten zunächst unverändert.
Kalender und Werbung zeigen den ursprünglichen Termin mit **Verlegt auf …**.
Erst nach dem ursprünglichen Veranstaltungsende (ohne Endzeit: Ende des ganzen
Veranstaltungstags in Europe/Berlin) werden Datum und Beginn auf den neuen Termin
umgestellt und der Status wird **Veröffentlicht**. Die Umschaltung erfolgt beim
nächsten Abruf automatisch, auch ohne geöffnetes Backend. Einlass, Ende, Pause,
Aufbau und Abendkassenbeginn werden dabei um denselben Zeitabstand verschoben; wiederholtes
Speichern verschiebt nichts erneut. Bestehende getrennte Ablaufpunkte und
Display-Zeitzuweisungen bleiben unverändert und müssen bei Bedarf angepasst werden.
Bei importierten Veranstaltungen werden die geänderten Felder vor Überschreiben
durch den nächsten Import geschützt, auch solange sie noch auf dem alten Termin
stehen. Nach Ablauf des neuen Endes wird archiviert. Bereits in 3.58/3.59 sofort
verschobene Datensätze bleiben erhalten: Der ursprüngliche Termin ist darin nicht
mehr gespeichert und wird nicht erfunden. Für einen Hinweis am alten Termin müssen
die ursprünglichen Veranstaltungszeiten einmalig wieder eingetragen werden.

In Slides und Vorlagen stehen **Verlegt auf**, **Verlegt auf: Datum** und
**Verlegt auf: Uhrzeit** zur Auswahl. Stempeltext zum Beispiel:
`VERLEGT AUF {{rescheduledDate}} · {{rescheduledTime}}`.
Sichtbarkeitsbedingung **Veranstaltung verlegt** blendet den Stempel nur bei diesem
Status ein. Automatische Veranstaltungswerbung erhält ohne eigenen passenden
Stempel eine Verlegt-Kennzeichnung. Kalender behalten die Kennzeichnung auch bei
abgeschalteter allgemeiner Statusanzeige. Entwürfe bleiben weiterhin unsichtbar.

Neue SQLite-Spalte `rescheduled_at`; die CMS verwenden ihre vorhandene Zustandsablage.
Vollständige Systemumzüge erhalten den Termin. Kopien/Vorlagen beginnen weiterhin
als Entwurf und übernehmen die aktuellen Veranstaltungszeiten ohne Verlegt-Status.
Vor einem Rückrollen auf eine ältere Version verlegte Veranstaltungen prüfen:
ältere Statusselektoren kennen `postponed` nicht und können sie ausblenden.

## Videoausschnitt für Veranstaltungswerbung (ab 3.58.0)

Unter **Werbevideo** ein Video hochladen/auswählen oder einen Link eintragen.
Anschließend unter **Videoausschnitt** den Start und das Ende mit den beiden
Schiebereglern oder als Sekundenwerte setzen. **Ausschnitt abspielen** prüft die
Auswahl, **Gesamtes Video** setzt sie zurück. Mit der Veranstaltung speichern.
Die Quelle bleibt unverändert; jede Veranstaltung hat ihren eigenen Ausschnitt.
Die automatische Werbung verwendet nur diesen Ausschnitt und dessen Länge als
Slide-Laufzeit. Globale Medienausschnitte anderer Slides werden nicht verändert.

Direkte Videos liefern ihre Quelldauer über Browser-Metadaten. Bei YouTube die
Quelldauer zunächst manuell eintragen; Grenzen gelten dort in ganzen Sekunden.
Einbettung und Erreichbarkeit bleiben vom Anbieter abhängig. Das Kalenderbild
bleibt separat erhalten. Schieberegler sind auch per Tastatur und Touch bedienbar.

## Vimeo-Links (ab 3.59.0)

Normale Links wie `https://vimeo.com/123456789` und
`https://player.vimeo.com/video/123456789` werden eingebettet. Gültige nicht
gelistete Freigaben mit einem Hash im Link beziehungsweise `h`-Parameter werden
übernommen; Profil-, Kanal- und Übersichtsseiten sind keine Videoquellen.

Im Veranstaltungseditor liefert der eingebettete Vimeo-Player die Quelldauer,
sofern der Anbieter antwortet. Die Start-/Endregler, Vorschau und automatische
Werbelaufzeit verwenden denselben Ausschnitt wie bei direkten Videos. Bereits
gespeicherte oder manuell eingetragene Quelldauern bleiben erhalten, da Vimeo
vor dem ersten Abspielen gerundete Werte melden kann. Bei fehlender Antwort
bleibt die manuelle Dauereingabe verfügbar. Vimeo unterstützt auch Bruchteile
von Sekunden. Die Datei selbst wird nicht geändert.

Das Video muss erreichbar und zur Einbettung auf eurer Domain freigegeben sein.
Passwortschutz, private Kontofreigaben oder Anbieterbeschränkungen werden nicht
umgangen. Vimeo-Inhalte benötigen eine Onlineverbindung. Der Player lädt kein
zusätzliches SDK; Nachrichten werden auf Vimeo-Origin, konkretes Framefenster
und erwartete Antworten geprüft. Öffentliche Kalender geben das Werbevideo nicht
als zusätzliche Veranstaltungseigenschaft aus.
