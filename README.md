<h1 align="center">Native Entrance Card</h1>

<div align="center">

**See whether your door is closed and whether it’s locked.**

[![Release](https://img.shields.io/github/v/release/thomasgregg/native-entrance-card?label=Release)](https://github.com/thomasgregg/native-entrance-card/releases/latest)
[![Tests](https://github.com/thomasgregg/native-entrance-card/actions/workflows/test.yml/badge.svg)](https://github.com/thomasgregg/native-entrance-card/actions/workflows/test.yml)
[![License](https://img.shields.io/badge/License-MIT-blue)](LICENSE)

<img src="docs/images/entrance.webp" alt="The same front door closed and locked, closed and unlocked, then open and unlocked." width="100%">

[Installation](#installation) · [Setup](#set-up-your-door) · [Appearance](#match-your-door) · [Lock controls](#lock-from-the-badge) · [Deutsch](README.de.md)

</div>

Native Entrance Card is a custom dashboard card for Home Assistant. The door follows the contact sensor. The badge follows the lock. When you unlock the door, only the badge changes. The door stays closed on screen until the sensor detects it opening.

Start with a door contact. Add a smart lock if you want to check its status, lock the door or open it with confirmation. You can set everything up in the visual editor.

## Installation

### HACS

In HACS, open **⋮ → Custom repositories**. Add `https://github.com/thomasgregg/native-entrance-card` as a **Dashboard** repository. Search for **Native Entrance Card**, download it and reload the dashboard.

### Manual installation

1. Download [native-entrance-card.js](https://github.com/thomasgregg/native-entrance-card/releases/latest/download/native-entrance-card.js) and copy it to `/config/www/native-entrance-card.js`.
2. Under **Settings → Dashboards → Resources**, add `/local/native-entrance-card.js?v=0.1.0` as a JavaScript module.
3. Reload the dashboard.

Use one installation method. If you already have a local beta, replace the old resource so only one copy loads. Your card type stays `custom:entrance-card`.

## Set up your door

Add **Native Entrance Card** in the visual editor. The only required field is **Door contact**. Choose a binary sensor that reports `on` when open and `off` when closed.

| What you want | What to select |
| --- | --- |
| See the door open and close | Choose the contact alone. Tap the door for sensor details. |
| See and control the lock | Add a **Lock**. Tap its badge to open Home Assistant’s lock controls. |
| Open the door | Under **Interactions → Tap a closed door**, choose **Open door** (`tap: open`). |

If you select an [unlatch button](examples/front-door.yaml), the card uses it. Leave the field empty to use a [compatible lock](examples/lock.yaml) directly. **Open door** appears when either method is configured and supported. If your selected button goes offline, the card waits for it to return.

A lock that advertises a code prompt uses Home Assistant’s lock controls for code entry. The card never stores a PIN. It never substitutes `lock.unlock` for `lock.open` or retries with a different opener.

**YAML examples** · [Contact only](examples/contact.yaml) · [Open with a lock](examples/lock.yaml) · [Open with a button](examples/front-door.yaml)

With both a lock and an unlatch button in YAML, the default tap action requests opening with confirmation. Without a button, the default is contact details. Set `tap: open` to use a compatible lock directly.

## Match your door

Under **Appearance**, choose the door and frame color from Home Assistant’s palette or enter a hex color. Choose the handle side as viewed on screen. The hinges move to the opposite side. Select **Toward you** or **Away from you** for the opening direction. The angle is illustrative. The sensor reports open or closed.

Choose **Anthracite** or clear the selected color to restore the default. The shade follows the light or dark theme. The handle starts on the right and the door opens toward you. For YAML, use `color: anthracite`, `handle: right` and `swing: toward`. The [lock example](examples/lock.yaml) shows the alternatives.

## Lock from the badge

The badge opens **More info** by default. To lock with a single tap, choose **Interactions → Tap the lock badge → Lock door**. Hold the badge for **More info**. This changes only the badge. The opening confirmation on the door stays as configured.

The card sends `lock.lock` only when the door contact reports closed and the lock reports unlocked. The badge waits for the lock to confirm. Another tap never unlocks the door. If the lock requires a code, use Home Assistant’s lock controls. Locking cancels any pending opening confirmation in this browser connection.

For YAML, add the following to a card with a contact and a lock.

```yaml
badge_action:
  action: lock
```

## Using the card

Opening asks for confirmation by default. **Turning confirmation off allows a single tap to open the door.** Changing the opener in the editor restores confirmation. Tapping an open door or holding the door shows the contact details by default.

If the contact reports an open door while the lock reports locked, the badge shows a warning after three seconds. If the connection drops, the card blocks actions and discards pending confirmations. Opening requires a closed contact, a stable lock state and an available opener. Cards using the same lock or button in one browser connection share a five-second cooldown after the command succeeds.

The card supports light and dark themes, reduced motion, English and German.

## Development

Use Node.js 24.15 or a later 24.x release. Run `npm ci` and `npm test`. The tests simulate entities and service calls.

To exercise the real Home Assistant form and action dispatcher in a simulated DOM, run `npm run test:frontend -- /path/to/frontend` with a local Home Assistant frontend checkout and its dependencies installed. This test does not connect to a real lock.

## Credits

The illustration takes inspiration from [Home Assistant’s cover controls](https://github.com/home-assistant/frontend/tree/dev/src/state-control/cover). The preview uses [Material Design Icons by Pictogrammers](docs/licenses/Pictogrammers.txt) ([Apache 2.0](docs/licenses/Apache-2.0.txt)). This independent project uses the [MIT licence](LICENSE).
