# Kiosky Samsung TV Player – Vorabversion

Für Samsung Smart TVs mit Tizen 6.0 oder neuer (Modelljahr 2021+). Das fotografierte GU50AU9089UXZG gehört zur AU-Serie von 2021. Samsung dokumentiert für dieses Modelljahr Tizen 6.0 / Chromium 76. Firmware und tatsächliche Hardware müssen vor Dauerbetrieb getestet werden. Keine Zertifizierung durch Samsung und noch kein Test auf dem konkreten Fernseher.

Dieses ZIP enthält das App-Projekt, das direkt in Apps2Samsung importierbare `Kiosky-Samsung-Tizen-unsigned.wgt` und einen lokalen Installationsassistenten. App und ZIP sind an Ihre Kiosky-Installation gebunden, enthalten keine Anmeldung, keinen Display-Schlüssel und kein Samsung-Zertifikat. Das WGT ist **unsigniert**; Samsung-Signierung ist vor der Installation zwingend. Ein direkter Import am Consumer-TV per USB oder TV-Browser ist nicht vorgesehen.

## Empfohlen: Apps2Samsung (Windows, macOS, Linux)

1. Unter Kiosky > Player Center (`/player`, in CMS der Player-Center-Link) die **TV-App (WGT)** oder das vollständige **ZIP** herunterladen. Immer von der eigenen, vertrauenswürdigen Kiosky-Instanz; keine fremden WGT-Dateien verwenden.
2. [Apps2Samsung](https://github.com/Apps2Samsung/Apps2Samsung/releases) separat lokal installieren. Der Kiosky-Server lädt Apps2Samsung nicht herunter und sucht nicht im LAN. PC und eigener/freigegebener TV müssen sich gegenseitig erreichen.
3. Im TV-Menü Apps öffnen, bei unterstützten Modellen `12345` eingeben, Developer Mode einschalten, IP des Installations-PCs eintragen und TV neu starten. Apps2Samsung zeigt gefundene TVs und Diagnosehinweise. Die genaue Bedienung hängt vom Modell und der Firmware ab. Nicht automatisch aus der Ferne einschalten.
4. In Apps2Samsung genau den gewünschten TV auswählen und das WGT als eigenes/lokales Paket öffnen. Bei der Ersteinrichtung ggf. im Samsung-Konto anmelden, das Tool erstellt/verwendet die erforderlichen Zertifikate auf diesem PC. Installieren und starten. Keine Root-/Partner-Eskalation, keine TV-Store-/Relay-Umleitung und keine Signaturumgehung erforderlich.
5. Kopplungscode am TV in Kiosky dem gewünschten Display zuordnen.

**Geführter Terminal-Assistent:** optional auf Windows/macOS/Linux mit installiertem Node.js 22+ und der separat bezogenen `apps2samsung-cli` (mindestens CLI 3.3.1, im PATH). ZIP vollständig entpacken; das WGT neben dem Assistenten belassen. Im Terminal im ZIP-Ordner:

```sh
node install-apps2samsung.mjs
```

Der Assistent zeigt nach ausdrücklicher Auswahl die Netzwerksuche (Apps2Samsung kann auch VPN-/virtuelle Adapter durchsuchen) oder nimmt eine private IPv4 manuell entgegen. Er ermittelt Modell, Tizen-Version, DUID, Developer Mode, Host-PC-Adresse und Bereitschaft, stoppt bei fehlender direkter Verbindung bzw. unverifiziertem Tizen 6.0+, und zeigt die im Paket gebundene Kiosky-Instanz. Erst nach Eingabe der exakten Zielbestätigung startet er Installation/Update oder startet einen bereits installierten Kiosky-Player. Kein automatischer Mehrgeräte-Installationslauf, keine Autostart-Option auf dem Fernseher wird verändert. Für CLI-Verträge und weitere Optionen siehe [Apps2Samsung-Dokumentation](https://github.com/Apps2Samsung/Apps2Samsung#command-line). Die verwendeten Schnittstellen sind `scan --json`, `tv <IP> --json`, `install <lokale WGT-Datei> --tv <IP> --via sdb --launch --json` und `launch KioskyTv01.Player --tv <IP> --json`. Keine Schutzprüfung überspringen, auch nicht bei einem Fehler. Die Zertifikats-/Installationsdialoge des externen Tools bleiben dessen Verantwortung.

Wenn Apps2Samsung auf einem anderen PC signiert wurde: Für ein Update dasselbe Autorzertifikat bzw. dessen sichere lokale Sicherung verwenden. Bei Konflikten mit dem bisher über Tizen Studio installierten Autorzertifikat stoppen und das bisherige Tizen-Studio-Verfahren nutzen. Keine Entfernung oder Ersetzung erzwingen, da dabei die Kopplung verloren gehen kann.

Apps2Samsung wird eigenständig unter seiner Lizenz bezogen (aktuell GPL-3.0-only); Kiosky übernimmt weder Quellcode, Logo, App-Katalog noch Binary des Projekts. Das WGT und das Hilfsskript sind Kiosky-eigene Dateien. Das externe Programm wird ausschließlich bewusst lokal per Kommandozeile verwendet.

## Alternative: Tizen Studio einmalig am PC einrichten

1. Tizen Studio mit Samsung TV Extension und Samsung Certificate Extension installieren: https://developer.samsung.com/smarttv/develop/getting-started/setting-up-sdk/installing-tv-sdk.html
2. PC und Fernseher ins selbe vertrauenswürdige Netz bringen. Am TV unter Apps den Entwicklermodus aktivieren (bei unterstützter Fernbedienung Zahleneingabe 12345), die IP des PCs eintragen und den TV neu starten. Die genaue Bedienung ist firmwareabhängig: https://developer.samsung.com/smarttv/develop/getting-started/using-sdk/tv-device.html
3. Im Device Manager den TV verbinden. Im Certificate Manager ein **Samsung TV**-Zertifikatsprofil erstellen und die DUID jedes Ziel-TVs in das Distributor-Zertifikat aufnehmen. Dazu ist Ihr Samsung-Entwicklerkonto nötig. Zertifikate bleiben auf Ihrem PC. Im Device Manager „Permit to install applications“ ausführen, wenn erforderlich.
4. Das Verzeichnis `app` als Tizen-Web-Projekt importieren. Mit dem Zertifikatsprofil bauen, signieren und „Run As → Tizen Web Application“ auf dem verbundenen TV ausführen. Der Name und die IDs in config.xml bleiben unverändert.
5. Alternativ Tizen CLI in PATH aufnehmen und im entpackten Ordner `./install.sh PROFIL GERAETENAME` (Linux/macOS) oder `./install.ps1 -Profile PROFIL -Target GERAETENAME` (PowerShell) ausführen. Der Gerätename ist der Name im Tizen Device Manager, nicht die IP. Die TV-Verbindung und die Zertifikatsfreigabe vorher dort einrichten. Die Skripte installieren ein Update ohne vorherige Deinstallation.

## Koppeln und nutzen

Die App zeigt einen sechsstelligen Code. Diesen in Kiosky unter Displays → gewünschtes Display → Player einrichten → Code koppeln eingeben. Die App startet standardmäßig die Ausgabe bildfüllend. Im Zurück-Menü lässt sich **Automatische Wiedergabe: An/Aus** je TV festlegen. Aus zeigt nach einem App-Start oder nach der Rückkehr zur App das Menü; mit OK auf Ausgabe starten beginnt die Wiedergabe. Die Einstellung und Kopplung bleiben unabhängig gespeichert. Die Zuordnung bleibt im privaten App-Speicher erhalten, solange App-Daten nicht gelöscht werden. Zurück öffnet das Player-Menü; mit Pfeilen und OK fortsetzen, neu koppeln oder beenden. Home und Samsung-Systemeinblendungen können Apps nicht unterdrücken.

Die App deaktiviert während ihres Betriebs den Samsung-Bildschirmschoner, soweit die Firmware dies erlaubt. Sie kann einen ausgeschalteten TV nicht selbst einschalten. Automatischer App-Start nach Einschalten ist bei Consumer-TVs nicht verbindlich verfügbar; vorhandene TV-Einstellungen zur letzten App sind modellabhängig. Samsung beschreibt [Autorun Last App](https://www.samsung.com/ae/support/tv-audio-video/use-autorun-start-screen-options-on-your-samsung-tv/) unter Startbildschirmoptionen, aber nicht jede App unterstützt diese Option. [Prelaunch](https://developer.samsung.com/smarttv/develop/guides/fundamentals/prelaunching-applications.html) lädt Apps nur im Hintergrund vor, nicht automatisch sichtbar. Kiosky ändert diese TV-Einstellungen nicht. Nach einem Neustart wenn nötig den Player am TV oder über die Option [L] des Assistenten erneut starten. Für unbeaufsichtigten Boot-Autostart einen bisherigen Hardware-Player verwenden.

## Updates, Netzwerk und Betrieb

Inhalte und Web-Player laden die aktuelle Version vom verbundenen Kiosky-Server. Ein Update der installierten TV-Hülle muss neu mit **demselben Autorzertifikat**, denselben IDs und einem gültigen Distributor-Zertifikat signiert und installiert werden. Nicht deinstallieren: dabei löscht Tizen die Kopplung. Die App umgeht die Samsung-Signierung nicht und installiert keine unsignierten Updates.

HTTPS mit einem vom TV vertrauten Zertifikat verwenden. Die Uhrzeit des TVs muss stimmen. Kein öffentlicher Zugriff auf den Entwicklermodus bzw. SDB-Port. Nach Einrichtung den Entwicklungs-PC-Zugriff nach Bedarf beschränken. Die App erlaubt Netzwerkzugriff nur zum gebundenen Kiosky-Ursprung; eingebettete Fremdseiten und Medien unterliegen weiterhin den Sicherheits- und Codecgrenzen des TVs. Bei zusätzlichen globalen Webserver-Headern darf die öffentliche Player-Ansicht `?tizen=1` nicht durch X-Frame-Options oder frame-ancestors gesperrt sein; die Administration bleibt geschützt.

Bei Netzausfall versucht die Kopplung erneut zu verbinden. Ein schon geladener Web-Player kann seinen vorhandenen Cache nutzen; der vollständige Offline-Neustart der TV-App ist ohne erreichbaren Server nicht garantiert. Keine unbegrenzte Kopplungsschleife nach einem kurzen Ausfall; gespeicherte Zuordnungen werden nur nach ausdrücklicher Bestätigung entfernt.

## Abnahme auf Ihrem TV

Nach Signierung und Installation prüfen: Scan/Diagnose, explizite Zielauswahl, Code koppeln; Bilder/Text/Countdown/MP4 wiedergeben; App schließen und starten; TV ausschalten und wieder starten; Netzwerk kurz trennen; Zurück-Menü und Fortsetzen; Display-Neuladen/Identifizieren über Kiosky. Danach einen längeren Probelauf mit Ihren echten Medien durchführen. Browser- und SDK-Validierung ersetzen diesen Hardwaretest nicht.
