## [3.64.3]

- Wiederholte Lizenzentschlüsselung und RSA-Prüfung bei der Ausspielauflösung innerhalb eines Abrufs zusammengefasst. WordPress/TYPO3 beginnen bei jedem API-Aufruf frisch; Standalone begrenzt die Wiederverwendung auf die synchrone Ausspielauflösung. Geänderte verschlüsselte Lizenzdaten und Prüfschlüssel werden auch innerhalb des Abrufs erneut geprüft. Modulfreigaben, Signaturprüfung und Entkopplung bleiben verbindlich.
- Player-Inhaltsabrufe in WordPress und TYPO3 laden keine CMS-Benutzerlisten mehr. Zugewiesene Medien und Schriften werden weiterhin gezielt nach Geräteautorisierung aufgelöst. Die Benutzerlisten der Verwaltungsoberfläche bleiben erhalten.
- Veranstaltungsauswahl und öffentliche Ablaufdaten werden pro Ausspielantwort wiederverwendet; verknüpfte Veranstaltungen benötigen keine Projektion des gesamten Veranstaltungskatalogs. Zeitpläne, Warnungen und Befehle behalten den bisherigen Abrufrhythmus.
