# Entrance Card

Die Karte zeigt eine Haustür mit einem separaten Schloss oben rechts. Die Tür bewegt sich erst, wenn der Türkontakt die Änderung meldet. Der Öffnungsbefehl allein bewegt sie nicht.

## Installation

1. Kopiere `entrance-card.js` nach `/config/www/entrance-card.js`.
2. Füge unter **Einstellungen → Dashboards → Ressourcen** die URL `/local/entrance-card.js?v=0.1.0-beta.6` als **JavaScript-Modul** hinzu. Je nach HA-Version findest du Ressourcen im Menü oben rechts. Aktiviere bei Bedarf den erweiterten Modus in deinem Profil.
3. Lade das Dashboard neu, füge **Entrance Card** hinzu und wähle die drei Entitäten im visuellen Editor aus.

Die Datei enthält die Karte und den Editor. Es werden keine weiteren Karten, Build-Werkzeuge oder externen Dienste benötigt. Das [optionale YAML-Beispiel](examples/front-door.yaml) verwendet Platzhalter. Ersetze sie vor der ersten Verwendung durch deine eigenen Entitäten.

## Entitäten

| Feld | Auswahl |
| --- | --- |
| Türkontakt | Binärsensor mit `on` bei offener und `off` bei geschlossener Tür |
| Schloss | Schlossentität für Status und den nativen HA-Dialog |
| Taste zum Öffnen | Die `button`-Entität, die die Falle zurückzieht. Nur für die Aktion „Tür öffnen“ erforderlich. |

Die Karte wählt keine Öffnungstaste automatisch aus. Für eine reine Anzeige kannst du im Bereich **Interaktionen** für die geschlossene Tür „Details zum Türkontakt“ wählen.

## Bedienung

| Geste | Standardeinstellung |
| --- | --- |
| Geschlossene Tür antippen | Nach HA-Bestätigung einmal die Öffnungstaste drücken |
| Offene Tür antippen | Details zum Türkontakt |
| Tür gedrückt halten | Details zum Türkontakt |
| Schlosssymbol antippen | Details zum Schloss mit den von HA angebotenen Bedienelementen |

Der Editor bietet eigene Einstellungen für alle vier Gesten. Für die geschlossene Tür gibt es Öffnen, Türkontakt, Schloss oder keine Aktion. Für die anderen Gesten bietet die HA-Aktionsauswahl Details, Navigation oder keine Aktion.

Bei **Tür öffnen** ist **Öffnen bestätigen** standardmäßig aktiv. Die Frage richtet sich nach dem Schlosszustand.

- Verriegelt – „Möchtest du die Tür aufschließen und öffnen?“
- Entriegelt – „Möchtest du die Tür öffnen?“

Die Karte ignoriert frühere eigene Bestätigungstexte. Ohne Bestätigung kann ein einzelner Tipp die Tür öffnen. Im Editor ist die Bedienung der Vorschau gesperrt.

## Anzeige

Der graue Außenrahmen umfasst die gesamte anthrazitfarbene Türanlage. Bei offener Tür wird der Weg sichtbar. Der Öffnungswinkel ist symbolisch.

Mit **Fit height to content** und in Masonry verwendet die Grafik dieselbe Größenregel wie die Torsteuerung von Home Assistant. Sie richtet sich nach der Bildschirmhöhe und wird höchstens so breit wie der verfügbare Platz. Das Schlosssymbol belegt keine zusätzliche Zeile. Bei fester Zeilenzahl zentriert die Karte die Grafik und verkleinert sie bei Bedarf, damit sie in die vorgegebene Höhe passt.

- Grün bedeutet verriegelt, Rot entriegelt. Die Farben kommen aus dem aktiven HA-Theme.
- Wenn der Kontakt offen und das Schloss verriegelt meldet, erscheint zunächst ein neutrales Uhrsymbol. Nach drei Sekunden zeigt das Schloss ein Warnsymbol in der Warnfarbe des Themes. Ein blockiertes Schloss erhält sofort ein Fehlersymbol.
- Meldet der Kontakt keinen eindeutigen Zustand, wird die Tür abgeblendet. Das Schloss zeigt unabhängig davon das Zustandssymbol von Home Assistant. Ist der Schlosszustand unbekannt oder nicht verfügbar, bleibt seine Hintergrundfarbe neutral.
- Bei einem Verbindungsabbruch bleibt die letzte Anzeige stehen. Home Assistant meldet die Unterbrechung für das gesamte Dashboard. Die Karte sperrt die Bedienung und verwirft ausstehende Bestätigungen.
- Öffnen ist nur bei verbundenem HA, eindeutig geschlossenem Kontakt, stabilem Schlosszustand und vorhandener Öffnungstaste möglich. Eine Taste ohne bisherigen Tastendruck kann in HA den Zustand `unknown` haben und trotzdem funktionieren.
- Beim Bestätigen prüft die Karte die Zustände erneut. Eine Bestätigung verfällt nach einer Minute. Mehrfaches Tippen löst während der Anfrage und fünf Sekunden nach erfolgreicher Annahme keinen weiteren Befehl für dieselbe Taste in derselben HA-Verbindung aus. Diese Sperre gilt im aktuellen Browserkontext. Sie ist keine geräteübergreifende Zutrittskontrolle.

Die Karte unterstützt helle und dunkle Themes und reduzierte Bewegung. In Abschnitten sind sechs Spalten und automatische Höhe voreingestellt. Masonry erhält die gemessene Höhe. Eigene Editorstile oder Zugriffe in fremde Shadow DOMs sind nicht erforderlich.

## Entwicklung

Die JavaScript-Datei ist direkt ausführbar. Der Editor nutzt `ha-form`, die Entitätsselektoren, die HA-Aktionsauswahl und den nativen ausklappbaren Bereich. Die Bestätigung verwendet `hass-action` und einen einmaligen Rückruf über `ll-custom`. Der einzige direkte Dienstaufruf ist `button.press` mit der gewählten Zielentität. Für den Dialog und die Gesten verwendet die Karte Schnittstellen des HA-Frontends, die sich mit HA-Versionen ändern können.

Mit Node.js 24.15 oder neuer aus der 24er-Reihe im Projektverzeichnis `npm ci` und anschließend `npm test` ausführen. Die Tests simulieren Entitäten und Dienstaufrufe und benötigen keine Zugangsdaten.

Die SVG-Darstellung orientiert sich an der [Torsteuerung im Home-Assistant-Frontend](https://github.com/home-assistant/frontend/tree/dev/src/state-control/cover). Die Darstellung der Tür ist eine eigene Umsetzung. Die Karte lädt keine Bilder, Schriften oder Bibliotheken aus dem Netz.

Der zusätzliche Test `npm run test:frontend -- /pfad/zum/frontend` benötigt einen lokalen HA-Frontend-Checkout mit installierten Abhängigkeiten. Er verwendet die HA-Komponenten für Karte, Gesten, Symboltaste und Formular sowie die HA-Aktionsverarbeitung in einer DOM-Simulation. Die Tests bestätigen oder verwerfen den vom Frontend angeforderten Dialog über seine Rückrufe. Sie prüfen weder die Bildschirmdarstellung im Browser noch die Verbindung zu einem echten Schloss.
