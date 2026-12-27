# Entrance Card

See whether your door is open, closed, locked or unlocked in one Home Assistant dashboard card.

The door follows the contact sensor. The badge follows the lock. When you tap to open the door, the illustration waits for the sensor to report that the door has actually opened.

[Deutsche Anleitung](README.de.md) · [Example configuration](examples/front-door.yaml)

## Set up your door

Add **Entrance Card** in the dashboard editor and choose your entities. No YAML is required.

| Field | What to select |
| --- | --- |
| Door contact | A binary sensor that reports `on` when the door is open and `off` when it is closed |
| Lock | The lock that reports the bolt position and provides Home Assistant’s lock controls |
| Unlatch button | Optional. Choose the button that opens this door. The card never selects one automatically. |

For a status display, leave the button empty and choose **Door contact details** under **Interactions → Tap a closed door**. To open the door from the card, select the unlatch button and choose **Open door**. Check the target before using it.

## Using the card

By default, tapping a closed door asks for confirmation before pressing the configured button. If you turn off confirmation, one tap can open the door. Tapping an open door or holding the door shows the contact details. Tap the badge to open Home Assistant’s lock controls.

If the contact reports an open door while the lock reports locked, the badge shows a warning after three seconds. If the connection drops, the card blocks actions and discards any pending confirmation.

The visual editor lets you change all four gestures. The card supports light and dark themes, reduced motion, English and German.

## Manual installation

1. Copy [entrance-card.js](entrance-card.js) to `/config/www/entrance-card.js`.
2. Under **Settings → Dashboards → Resources**, add `/local/entrance-card.js?v=0.1.0-beta.6` as a JavaScript module. If you already have this card installed, update the existing resource.
3. Reload your dashboard.

The file includes both the card and the editor. It needs no additional custom cards or external services.

## Development

Use Node.js 24.15 or a later 24.x release. Run `npm ci` and `npm test`. The tests simulate entities and service calls.

To exercise the real Home Assistant form and action dispatcher in a simulated DOM, run `npm run test:frontend -- /path/to/frontend` with a local Home Assistant frontend checkout and its dependencies installed. This test does not connect to a real lock.
