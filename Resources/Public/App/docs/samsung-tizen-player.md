# Samsung Tizen TV Player

Unter `/player` steht seit 3.42.0 das Angebot **Samsung Tizen TV** bereit. Neu sind ein servergebundenes, unsigniertes WGT zur direkten Auswahl in Apps2Samsung sowie das ZIP mit WGT, TV-App-Projekt, lokalem Installationsassistenten und Anleitung. Standalone, WordPress und TYPO3 verwenden dieselbe TV-Hülle und denselben Wiedergaberenderer. Die App benötigt Tizen 6.0+ (Samsung Modelljahr 2021+). Das fotografierte GU50AU9089UXZG gehört zur entsprechenden AU-Serie; die tatsächliche Firmware und Medienwiedergabe müssen auf dem Gerät abgenommen werden.

## Installation

Der schnellste Weg ist der separat installierte [Apps2Samsung-Installer](https://github.com/Apps2Samsung/Apps2Samsung/releases). Auf dem eigenen/freigegebenen lokalen TV den Entwicklermodus samt IP des Installations-PCs manuell einrichten, dann im Tool genau einen TV auswählen, das unsignierte WGT als lokale App importieren und vor der Installation signieren lassen. Beim ersten Start folgt die übliche Display-Kopplung.

Das ZIP enthält auch einen geführten Terminal-Assistenten (`node install-apps2samsung.mjs`, Node.js 22+ und Apps2Samsung CLI 3.3.1+ im PATH). Nach Auswahl durchsucht er die erreichbaren Netze über das externe Tool oder prüft eine eingegebene private IPv4. Er zeigt Modell, Tizen-Version, DUID, Developer Mode, Host-PC, Bereitschaft und die Kiosky-Instanz. Installation oder Wiederanlauf erfolgen erst nach exakter Zielbestätigung; bei fehlender Bereitschaft stoppt der Assistent mit manuellen Einrichtungshinweisen. Kein automatischer Eingriff am TV, kein Root, keine unsignierte Installation, keine öffentlichen SDB-Ports. Die CLI kann beim Scan auch VPN-/virtuelle Adapter berücksichtigen. Zertifikate bleiben lokal. Bei Wechsel des Signaturverfahrens das bisherige Autorzertifikat beibehalten, niemals die installierte App erzwungen entfernen.

Die vollständige Anleitung liegt im Download als README.md und im Quellprojekt unter `player/tizen/README.md`. Tizen Studio mit Samsung TV Extension und Zertifikatsprofil bleibt als Alternative erhalten. WGT und ZIP können nicht direkt im Consumer-TV-Browser oder per USB installiert werden. Eine Samsung-App-Store-Veröffentlichung und ein garantierter Einschalt-Autostart sind nicht Teil dieses Releases. Bei fehlendem Autostart den Assistenten für den Start des bereits installierten Players nutzen; professionelle Samsung Signage-Displays besitzen eigene, hier noch nicht implementierte URL-Launcher-/Custom-App-Verfahren.

Apps2Samsung ist ein eigenständiges, aktuell GPL-3.0-only lizenziertes Werkzeug. Kiosky verteilt dessen Code, Katalog, Logo oder Binärdateien nicht und nutzt nur die dokumentierten CLI-Kommandos. Die WGT-Erzeugung und der lokale Assistent sind Kiosky-eigene Implementierungen.

Das Projekt hält stabile IDs (`KioskyTv01.Player`) und speichert die Kopplung im privaten App-Speicher. Ein App-Update muss mit demselben Autorzertifikat erfolgen. Die Skripte deinstallieren nicht zuerst. Die Web-Wiedergabe prüft alle fünf Minuten die Serverversion und lädt nach einem Update neu, ohne die Kopplung zu löschen. Updates der TV-Hülle müssen erneut signiert werden. Ein garantierter Einschalt-Autostart ist bei diesem Consumer-TV nicht zugesichert. Home-Taste und Systemeinblendungen bleiben unter Kontrolle der TV-Firmware.

## Bedienung

Beim ersten App-Start erscheint der sechsstellige Code. Unter Displays → Player einrichten → Code koppeln dem gewünschten Display zuordnen. Danach startet die Ausgabe unmittelbar und beim erneuten App-Start mit der gespeicherten Zuordnung. Zurück öffnet das TV-Menü; mit Pfeilen und OK fortsetzen, ausdrücklich neu koppeln oder beenden. Der Player arbeitet bildfüllend, ohne Browseradressleiste. Der Bildschirmschoner wird über Samsungs öffentliche API während des App-Betriebs deaktiviert, soweit erlaubt.

Der bestehende Player übernimmt Inhalte, Warnungen, Presets, Zeitplanung, Countdown-Serverzeit, Anzeigeorientierung, Befehle und Werbe-Ausspielnachweise. Die TV-Hülle überwacht ein Lebenszeichen des geladenen Renderers und lädt bei einem Hänger nach. Bei bloßem Netzausfall bleibt die Kopplung erhalten. Nach einem kompletten Offline-Neustart kann die TV-Hülle den Web-Renderer ohne Server nicht garantiert laden; Medien und Fremdseiten unterliegen den Codec-, Zertifikats- und Speichergrenzen des TVs.

## Architektur und Sicherheit

Die TV-App hat Zugriff auf genau den beim Download gebundenen Serverursprung. WGT und ZIP enthalten keine Admin-Anmeldung, keinen API-Maschinenschlüssel und keine Kopplungsgeheimnisse. Nach dem Koppeln verbleibt der Display-Schlüssel im privaten TV-App-Speicher. Nachrichten zwischen Hülle und Player dürfen nur Menü/Lebenszeichen/Fortsetzen transportieren; die Hülle prüft Ursprung und sendendes Frame. Die normale Administration behält ihre bisherige Einbettungspolitik.

Nur die mit `tizen=1`, Display und Schlüssel angeforderte Player-Ansicht enthält das kompatible Rendererpaket und keine Administrationsoberfläche. Die Player-API prüft den Display-Schlüssel weiterhin. Öffentliche Kopplungsanfragen erhalten eng auf diese Endpunkte begrenzte CORS-Unterstützung; privilegierte CMS-APIs werden nicht geöffnet. Externe Server werden beim Kiosky-Download nicht aufgerufen. Apps2Samsung und dessen Zertifikatsdienst werden erst bewusst lokal vom Nutzer verwendet. Zertifikatsdateien verbleiben am Installations-PC.

## Kompatibilitätspflege und Tests

Samsung dokumentiert Tizen 6.0 mit Chromium 76. `player/tizen/compat.js` ist ein aus den aktuellen gemeinsamen Skripten abgeleitetes Paket mit Syntaxziel Chrome 76 und eng begrenzten API-Ergänzungen. Die Node-Regression berechnet das Paket erneut und verhindert veraltete TV-Wiedergabe nach Änderungen am gemeinsamen Renderer. Nach einem solchen Edit: erst `pnpm test` zum Kompilieren (der Vergleich schlägt erwartbar fehl), dann `KIOSKY_REGENERATE_TV=1 node --test dist/tests/tizen-player.test.js`, anschließend reguläre Tests erneut ausführen und die abgeleitete Datei mit einchecken. `compat.css` wird ebenfalls aus der gemeinsamen Gestaltung abgeleitet. Eine auf die TV-Ansicht begrenzte Umrechnung ersetzt fehlende Container-Einheiten anhand der tatsächlichen Größe des nächsten Slide-, Ticker- oder Übersichtscontainers; ResizeObserver und gebündelte Renderzyklen vermeiden dauerndes Polling. Die normale Desktop-Ausgabe verwendet weiterhin ihre bisherigen Skripte und Styles.

Die Paketregression prüft WGT-Layout (sechs Root-Dateien), Plattformbindung, unveränderte App-ID, ZIP-Kompatibilität sowie Abbruch/Installation/Start des Assistenten mittels Fake-CLI. Browserprüfungen verwenden eine isolierte App-Hülle und echte lokale Kiosky-Fixtures. Sie ersetzen weder die Signierung noch den Test auf dem Samsung-TV. Vor Dauerbetrieb Kopplung, App-/TV-Neustart, Netzwerkunterbrechung, Fernbedienung und einen längeren Medienprobelauf durchführen.

## Offizielle Grundlagen

- [Apps2Samsung CLI](https://github.com/Apps2Samsung/Apps2Samsung#command-line)
- [Samsung Webengine-Versionen](https://developer.samsung.com/smarttv/develop/specifications/web-engine-specifications.html)
- [Zertifikate und TV-DUID](https://developer.samsung.com/smarttv/develop/getting-started/setting-up-sdk/creating-certificates.html)
- [TV-Verbindung und Entwicklermodus](https://developer.samsung.com/smarttv/develop/getting-started/using-sdk/tv-device.html)
- [Installationsregeln und USB-/Autostart-Grenzen](https://developer.samsung.com/smarttv/develop/faq/application-installation.html)
