# Native Entrance Card

[English](README.md)

![Die Haustür ist erst geschlossen und verriegelt, dann geschlossen und entriegelt und schließlich offen.](docs/images/entrance-de.webp)

Die Karte zeigt eine Haustür mit optionalem Schlosssymbol oben rechts. Die Tür bewegt sich erst, wenn der Türkontakt die Änderung meldet. Der Öffnungsbefehl allein bewegt sie nicht.

## Installation

### HACS

Öffne in HACS das Menü **⋮ → Benutzerdefinierte Repositories**. Füge `https://github.com/thomasgregg/native-entrance-card` als **Dashboard** hinzu. Suche nach **Native Entrance Card**, lade die Karte herunter und lade das Dashboard neu.

### Manuelle Installation

1. Kopiere [native-entrance-card.js](https://github.com/thomasgregg/native-entrance-card/releases/latest/download/native-entrance-card.js) nach `/config/www/native-entrance-card.js`.
2. Füge unter **Einstellungen → Dashboards → Ressourcen** die URL `/local/native-entrance-card.js?v=0.1.0` als **JavaScript-Modul** hinzu. Je nach HA-Version findest du Ressourcen im Menü oben rechts. Aktiviere bei Bedarf den erweiterten Modus in deinem Profil.
3. Lade das Dashboard neu, füge **Native Entrance Card** hinzu und wähle den Türkontakt und bei Bedarf das Schloss im visuellen Editor aus.

Verwende nur eine Installationsmethode. Falls du eine lokale Beta nutzt, ersetze die bisherige Ressource, damit nur eine Version geladen wird.

Die Datei enthält die Karte und den Editor. Es werden keine weiteren Karten, Build-Werkzeuge oder externen Dienste benötigt. Das [optionale YAML-Beispiel](examples/front-door.yaml) verwendet Platzhalter. Ersetze sie vor der ersten Verwendung durch deine eigenen Entitäten.

## Einrichtung

Nur der **Türkontakt** ist erforderlich. Wähle einen Binärsensor mit `on` bei offener und `off` bei geschlossener Tür.

| Ziel | Einstellung |
| --- | --- |
| Tür anzeigen | [Nur Türkontakt](examples/contact.yaml). Ein Tipp öffnet die Sensordetails. |
| Schloss bedienen | Ein Schloss hinzufügen und rechts oben auf das Schlosssymbol tippen. |
| Tür öffnen | Unter **Interaktionen → Geschlossene Tür antippen** die Option **Tür öffnen** (`tap: open`) wählen. |

Wenn du eine [Taste zum Öffnen](examples/front-door.yaml) auswählst, verwendet die Karte diese Taste. Lass das Feld leer, um ein [kompatibles Schloss](examples/lock.yaml) direkt zu verwenden. **Tür öffnen** erscheint nur bei passender Konfiguration. Ist eine gewählte Taste vorübergehend nicht verfügbar, wartet die Karte auf ihre Rückkehr.

Bei einer Codeabfrage übernimmt der native Schlossdialog die Eingabe. Die Karte speichert keine PIN. Sie wechselt bei einem Fehler weder zu einer anderen Öffnungsaktion noch zu `lock.unlock`.

Bestehende Karten behalten den Typ `custom:entrance-card`. Sind Schloss und Taste in YAML angegeben, verwendet die Karte ohne `tap` weiterhin die Taste. Ohne Taste öffnet ein Tipp standardmäßig die Kontaktdetails. Wähle für die direkte Öffnung **Tür öffnen**. Ältere Karten mit `tap: lock.open` verwenden weiterhin das bisherige Schloss.

## Darstellung

Unter **Darstellung** kannst du für Tür und Rahmen eine Farbe aus der HA-Palette oder einen Hexwert wählen. Die Griffposition gilt aus Sicht des Betrachters. Die Scharniere liegen gegenüber. Die Tür öffnet sich wahlweise zu dir hin oder von dir weg.

Wähle **Anthrazit** oder lösche die Farbauswahl, um zur Standardfarbe zurückzukehren. Der Farbton passt sich dem hellen oder dunklen Design an. Voreingestellt sind Anthrazit (`color: anthracite`), Griff rechts (`handle: right`) und Öffnung zu dir hin (`swing: toward`). Das [Beispiel mit Schloss](examples/lock.yaml) zeigt die Alternativen.

## Über das Schlosssymbol abschließen

Standardmäßig öffnet ein Tipp die Schlossdetails. Unter **Interaktionen → Schlosssymbol antippen → Tür abschließen** kannst du das direkte Abschließen aktivieren. Halte dann das Symbol für die Schlossdetails gedrückt. Die Bestätigung beim Öffnen bleibt unverändert.

Ein Tipp sendet `lock.lock` nur bei geschlossenem Türkontakt und entriegeltem Schloss. Das Symbol wartet auf die Rückmeldung des Schlosses. Erneutes Tippen entriegelt die Tür nie. Bei Schlössern mit Codeabfrage verwende die Schlossdetails. Beim Abschließen verfallen ausstehende Bestätigungen zum Öffnen in derselben Browserverbindung.

Für YAML ergänze bei einer Karte mit Türkontakt und Schloss den folgenden Eintrag.

```yaml
badge_action:
  action: lock
```

## Bedienung

| Geste | Standardeinstellung |
| --- | --- |
| Geschlossene Tür antippen | Je nach Konfiguration Kontaktdetails anzeigen oder nach Bestätigung öffnen |
| Offene Tür antippen | Details zum Türkontakt |
| Tür gedrückt halten | Details zum Türkontakt |
| Schlosssymbol antippen | Details zum Schloss mit den von HA angebotenen Bedienelementen |

Der Editor zeigt die zum jeweiligen Aufbau passenden Gesten an. Für die geschlossene Tür gibt es Öffnen, Türkontakt, Schloss oder keine Aktion. Über das Schlosssymbol kannst du zusätzlich direkt abschließen. Für die übrigen Gesten bietet die HA-Aktionsauswahl Details, Navigation oder keine Aktion.

Bei **Tür öffnen** ist **Öffnen bestätigen** standardmäßig aktiv. Die Frage richtet sich nach dem Schlosszustand.

- Verriegelt – „Möchtest du die Tür aufschließen und öffnen?“
- Entriegelt – „Möchtest du die Tür öffnen?“

Beim Wechsel der Öffnungsaktion im Editor wird die Bestätigung wieder aktiviert. Ohne Bestätigung kann ein einzelner Tipp die Tür öffnen. Im Editor ist die Bedienung der Vorschau gesperrt.

## Anzeige

Der graue Außenrahmen umfasst die gesamte Türanlage. Bei offener Tür wird der Weg sichtbar. Der Öffnungswinkel ist symbolisch.

Mit **Fit height to content** und in Masonry verwendet die Grafik dieselbe Größenregel wie die Torsteuerung von Home Assistant. Sie richtet sich nach der Bildschirmhöhe und wird höchstens so breit wie der verfügbare Platz. Das Schlosssymbol belegt keine zusätzliche Zeile. Bei fester Zeilenzahl zentriert die Karte die Grafik und verkleinert sie bei Bedarf, damit sie in die vorgegebene Höhe passt.

- Grün bedeutet verriegelt, Rot entriegelt. Die Farben kommen aus dem aktiven HA-Theme.
- Wenn der Kontakt offen und das Schloss verriegelt meldet, erscheint zunächst ein neutrales Uhrsymbol. Nach drei Sekunden zeigt das Schloss ein Warnsymbol in der Warnfarbe des Themes. Ein blockiertes Schloss erhält sofort ein Fehlersymbol.
- Meldet der Kontakt keinen eindeutigen Zustand, wird die Tür abgeblendet. Das Schloss zeigt unabhängig davon das Zustandssymbol von Home Assistant. Ist der Schlosszustand unbekannt oder nicht verfügbar, bleibt seine Hintergrundfarbe neutral.
- Bei einem Verbindungsabbruch bleibt die letzte Anzeige stehen. Home Assistant meldet die Unterbrechung für das gesamte Dashboard. Die Karte sperrt die Bedienung und verwirft ausstehende Bestätigungen.
- Öffnen ist nur bei verbundenem HA, eindeutig geschlossenem Kontakt, stabilem Schlosszustand und verfügbarer Öffnungsaktion möglich. Eine Taste ohne bisherigen Tastendruck kann in HA den Zustand `unknown` haben und trotzdem funktionieren.
- Beim Bestätigen prüft die Karte die Zustände erneut. Eine Bestätigung verfällt nach einer Minute. Mehrfaches Tippen löst während der Anfrage und fünf Sekunden nach erfolgreicher Annahme keinen weiteren Befehl für dasselbe Schloss oder dieselbe Taste in derselben HA-Verbindung aus. Diese Sperre gilt im aktuellen Browserkontext. Sie ist keine geräteübergreifende Zutrittskontrolle.

Die Karte unterstützt helle und dunkle Themes und reduzierte Bewegung. In Abschnitten sind sechs Spalten und automatische Höhe voreingestellt. Masonry erhält die gemessene Höhe. Eigene Editorstile oder Zugriffe in fremde Shadow DOMs sind nicht erforderlich.

## Entwicklung

Die JavaScript-Datei ist direkt ausführbar. Der Editor nutzt `ha-form`, die Entitätsselektoren, die HA-Aktionsauswahl und den nativen ausklappbaren Bereich. Die Bestätigung verwendet `hass-action` und einen einmaligen Rückruf über `ll-custom`. Die Karte ruft zum Öffnen `button.press` oder `lock.open` und zum direkten Abschließen `lock.lock` mit der gewählten Zielentität auf. Für den Dialog und die Gesten verwendet die Karte Schnittstellen des HA-Frontends, die sich mit HA-Versionen ändern können.

Mit Node.js 24.15 oder neuer aus der 24er-Reihe im Projektverzeichnis `npm ci` und anschließend `npm test` ausführen. Die Tests simulieren Entitäten und Dienstaufrufe und benötigen keine Zugangsdaten.

Die SVG-Darstellung orientiert sich an der [Torsteuerung im Home-Assistant-Frontend](https://github.com/home-assistant/frontend/tree/dev/src/state-control/cover). Die Darstellung der Tür ist eine eigene Umsetzung. Die Vorschau verwendet [Material Design Icons von Pictogrammers](docs/licenses/Pictogrammers.txt) ([Apache 2.0](docs/licenses/Apache-2.0.txt)). Die Karte lädt keine Bilder, Schriften oder Bibliotheken aus dem Netz.

Der zusätzliche Test `npm run test:frontend -- /pfad/zum/frontend` benötigt einen lokalen HA-Frontend-Checkout mit installierten Abhängigkeiten. Er verwendet die HA-Komponenten für Karte, Gesten, Symboltaste und Formular sowie die HA-Aktionsverarbeitung in einer DOM-Simulation. Die Tests bestätigen oder verwerfen den vom Frontend angeforderten Dialog über seine Rückrufe. Sie prüfen weder die Bildschirmdarstellung im Browser noch die Verbindung zu einem echten Schloss.
