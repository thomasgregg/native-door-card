# Native Entrance Card

A custom Home Assistant dashboard card for your front door. The door moves when the contact sensor changes. If you have a smart lock, a separate badge shows whether it’s locked. Unlocking alone leaves the illustration closed.

[Deutsche Anleitung](README.de.md) · [Sensor only](examples/contact.yaml) · [Open with lock](examples/lock.yaml) · [Open with button](examples/front-door.yaml)

## Set up your door

Add **Native Entrance Card** in the visual editor. The only required field is **Door contact**. Choose a binary sensor that reports `on` when open and `off` when closed.

| What you want | What to select |
| --- | --- |
| See the door open and close | Choose the contact alone. Tap the door for sensor details. |
| See and control the lock | Add a **Lock**. Tap its badge to open Home Assistant’s lock controls. |
| Open the door | Under **Interactions → Tap a closed door**, choose **Open door** (`tap: open`). |

If you select an [unlatch button](examples/front-door.yaml), the card uses it. Leave the field empty to use a [compatible lock](examples/lock.yaml) directly. **Open door** appears when either method is configured and supported. If your selected button goes offline, the card waits for it to return.

A lock that advertises a code prompt uses Home Assistant’s lock controls for code entry. The card never stores a PIN. It never substitutes `lock.unlock` for `lock.open` or retries with a different opener.

Existing `custom:entrance-card` configurations keep their resource name and button behaviour. With a lock and button configured in YAML, omitting `tap` retains the button action. Without a button, the default is contact details. Choose **Open door** to enable direct opening. Older `tap: lock.open` configurations keep their original lock target.

## Match your door

Under **Appearance**, choose the door and frame color from Home Assistant’s palette or enter a hex color. Choose the handle side as viewed on screen. The hinges move to the opposite side. Select **Toward you** or **Away from you** for the opening direction. The angle is illustrative. The sensor reports open or closed.

Clear the color to restore the theme-aware anthracite default. When no color is selected, the hex code for the current theme appears below the picker. The handle starts on the right and the door opens toward you. For YAML, use `color: anthracite`, `handle: right` and `swing: toward`. The [lock example](examples/lock.yaml) shows the alternatives.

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

## Manual installation

1. Copy [entrance-card.js](entrance-card.js) to `/config/www/entrance-card.js`.
2. Under **Settings → Dashboards → Resources**, add `/local/entrance-card.js?v=0.1.0-beta.10` as a JavaScript module. If you already have this card installed, update the existing resource.
3. Reload your dashboard.

The file includes both the card and the editor. It needs no additional custom cards or external services.

## Development

Use Node.js 24.15 or a later 24.x release. Run `npm ci` and `npm test`. The tests simulate entities and service calls.

To exercise the real Home Assistant form and action dispatcher in a simulated DOM, run `npm run test:frontend -- /path/to/frontend` with a local Home Assistant frontend checkout and its dependencies installed. This test does not connect to a real lock.
