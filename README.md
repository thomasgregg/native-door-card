<h1 align="center">Native Door Card</h1>

<div align="center">

[![Release](https://img.shields.io/github/v/release/thomasgregg/native-door-card?label=Release)](https://github.com/thomasgregg/native-door-card/releases/latest)
[![Tests](https://github.com/thomasgregg/native-door-card/actions/workflows/test.yml/badge.svg)](https://github.com/thomasgregg/native-door-card/actions/workflows/test.yml)
[![License](https://img.shields.io/badge/License-MIT-blue)](LICENSE)

<img src="docs/images/entrance.gif" alt="Inside and outside views of the same door as its style, windows, color and daylight change. The door unlocks, opens, closes and locks again. In the editor, selecting Always adds an amber battery badge beside the green lock. Switching back to Only when low hides the battery badge." width="100%">

</div>

**A closed door can still be unlocked.** Native Door Card shows both states together on your Home Assistant dashboard. The door follows your contact sensor as it opens and closes. The lock badge updates independently when you lock or unlock it.

Use a contact sensor, a smart lock or both. When a battery runs low, tap the battery badge to see which device needs attention.

With both devices connected, you can set up one-tap locking from the lock badge. A compatible lock or an unlatch button also lets you tap the door to let someone in. Home Assistant asks for confirmation by default.

Choose the door style, windows, handle and opening direction in the visual editor. The preview updates as you make changes. No YAML required.

<div align="center">

[Setup](#set-up-your-door) · [Batteries](#batteries) · [Lock states](#lock-states) · [Appearance](#match-your-door) · [Actions](#interactions) · [YAML](#yaml-reference)

</div>

> [!IMPORTANT]
> **Upgrading from Native Entrance Card?** Install Native Door Card and change `type: custom:entrance-card` to `type: custom:native-door-card` in each dashboard card. Keep your other settings. If you installed the file manually, replace the old JavaScript resource with `/local/native-door-card.js`. Reload the dashboard after saving.

<!-- ha-marketplace:exclude-start -->

## Installation

[![Open Native Door Card in the Home Assistant Marketplace](https://my.home-assistant.io/badges/marketplace_repository.svg)](https://my.home-assistant.io/redirect/marketplace_repository/?owner=thomasgregg&repository=native-door-card&category=plugin)

Open the link as a Home Assistant administrator. If prompted, connect GitHub and add the repository as a **Dashboard** plugin. Install **Native Door Card** and reload your dashboard.

You can also go to **Settings → Marketplace → Add from link** and paste `https://github.com/thomasgregg/native-door-card`. On older installations with HACS, add the same URL as a custom dashboard repository.

<details>
<summary>Manual installation</summary>

Download [native-door-card.js](https://github.com/thomasgregg/native-door-card/releases/latest/download/native-door-card.js) and copy it to `/config/www/native-door-card.js`. Under **Settings → Dashboards → Resources**, register `/local/native-door-card.js?v=2.1.0` as a JavaScript module. Change the version in the URL when you update the file.

</details>

<!-- ha-marketplace:exclude-end -->

## Set up your door

Edit a dashboard and choose **Add card**.

- **By card** — Search for **Native Door Card**. The preview uses an available door contact, opening sensor or lock, preferring entities you haven’t used on this dashboard. You can change the selection in the editor.
- **By entity** — Choose a door contact, opening sensor or lock, then select **Native Door Card** from the community suggestions.

Both paths start with a single entity when available. Tap the door on your dashboard to open **More Info**. To show both door position and lock status, select **Door contact** and **Lock** in the editor. Unlatching is always opt-in.

Home Assistant’s picker puts related entities first. Look for door and opening sensors, locks on the contact’s device and buttons on the lock’s device. You can still search the full list and choose a different entity. Check what each button does before selecting it. Changing the lock in the editor clears the previous unlatch button and its confirmation preference.

<details>
<summary>See the visual editor</summary>

Under **Appearance**, choose a style and switch between inside and outside views. Select a contact to see the hinge and opening options.

<img src="https://github.com/user-attachments/assets/c9941ef9-d3f2-48ad-aa63-ffd08052e95f" alt="Home Assistant Appearance editor showing the four door styles, door color, viewing side, mechanism and opening direction." width="374">

</details>

| Setup | What you see | Default tap on the door |
| --- | --- | --- |
| [Contact only](examples/contact.yaml) | A moving door without a lock badge | Contact details |
| [Lock only](examples/lock-only.yaml) | A stationary door with a live badge | Lock details |
| Contact and lock | Door position and lock state | Contact details |
| [Contact, lock and unlatch button](examples/front-door.yaml) | Door position and lock state | Ask to open the closed door |

For a contact, choose a binary sensor that reports `on` when open and `off` when closed. A stationary door without a contact gives no information about its physical position.

### Fit a smaller dashboard

On a Sections dashboard, the card starts at six columns with **Fit height to content** enabled. For a compact row of doors, open **Layout**, turn off **Fit height to content** and adjust the sliders down to **2 columns × 1 row**. Both badges scale with the drawing and keep separate tap targets.

## Batteries

By default, the upper-left badge appears only when a battery is low. The upper-right badge still shows the lock state. In the editor, choose **Batteries → Show battery badge** to change when the battery appears.

| Setting | What the badge shows |
| --- | --- |
| **Only when low** (default) | A warning if either battery is low |
| **Always** | The lowest available charge in Home Assistant’s battery colors. Device warnings take priority. |
| **Never** | The badge stays hidden. The editor keeps your sensor choices. |

In the [editor demo](docs/images/battery-badge.gif), the lock has **48%** charge and the contact has **86%**. Neither reports a warning. Selecting **Always** shows an amber battery for the lock. The green padlock still means the door is locked.

**On the dashboard**, tap the battery badge to open **More info** for a single battery. If two batteries qualify, choose one from the dialog or the bottom sheet on mobile. **Only when low** lists just the affected batteries. **Always** lists both, with warnings first. The editor preview shows the badge without opening the controls.

### How the card finds batteries

The **Door contact battery** and **Lock battery** fields show sensors found on each device. If a battery belongs to another device or several sensors of the same kind match, select one manually. Clear the field to restore automatic detection. Changing the contact or lock clears the battery override for that device.

The device’s low-battery signal takes priority. If that signal is unavailable or missing, a valid reading of **20% or less** triggers a warning. A shared sensor appears only once.

In **Always** mode, the default theme shows green at 70% or above, amber above 20% and below 70%, and red at 20% or below. A device warning also shows red. A known battery status without a percentage or warning uses the theme’s neutral color. If all detected readings are unknown, the badge shows a question mark.

## Lock states

<img src="docs/images/lock-states.webp" alt="The same door in the light theme, closed and locked, closed and unlocked, open and unlocked, then closed with the lock unavailable." width="100%">

The examples use the default light theme. Home Assistant supplies the colors and standard icons. The lock and battery badges each use whichever of the theme’s light and dark neutral colors gives the icon more contrast against its background.

| Badge | Lock state | What it means |
| :---: | --- | --- |
| ![Green padlock](docs/images/badges/locked.svg) | `locked` | The lock reports locked. Check the door drawing separately. |
| ![Red open padlock](docs/images/badges/unlocked.svg) | `unlocked` | The lock is unlocked. The latch may still hold the door shut. |
| ![Orange clock](docs/images/badges/moving.svg) | `locking` | The lock is engaging. |
| ![Orange clock](docs/images/badges/moving.svg) | `unlocking` | The lock is disengaging. |
| ![Orange clock](docs/images/badges/moving.svg) | `opening` | The lock is releasing the latch. |
| ![Red open padlock](docs/images/badges/unlocked.svg) | `open` | The lock reports open. Only the contact can confirm that the door has swung open. |
| ![Red alert](docs/images/badges/jammed.svg) | `jammed` | The lock reports a jam. Check the mechanism. |
| ![Grey question mark](docs/images/badges/unknown.svg) | `unknown` | Home Assistant has no definite lock state yet. |
| ![Grey question mark](docs/images/badges/unknown.svg) | `unavailable` | The lock is unavailable or the configured entity is missing. The normal icon returns on recovery. |

### When an unlocked door is expected

With a lock selected, expand **Lock badge**. Under **Show the unlocked badge in gray when**, choose **Add condition**. The open padlock stays visible. Only its background changes to the theme's inactive color while the lock reports `unlocked`.

- Choose a time, entity state or group to build a rule visually.
- Choose **Template** to write and test a Jinja expression in Home Assistant's code editor.
- On an existing condition, open **⋮ → Edit in YAML** to edit that condition. **Show code editor** at the bottom of the card editor opens the entire card's YAML.

Separate conditions must all match. To match **either** of two conditions, add an **Or** group and place both inside it. For example, this rule uses gray when someone is home or between 06:00 and 22:00, even if everyone is out.

```yaml
neutral_conditions:
  - condition: or
    conditions:
      - condition: numeric_state
        entity_id: zone.home
        above: 0
      - condition: time
        after: "06:00:00"
        before: "22:00:00"
```

For the same rule with a **Template** condition, enter `{{ states('zone.home') | int(0) > 0 or 6 <= now().hour < 22 }}`.

No conditions are set by default. The regular unlocked color stays in use while Home Assistant is disconnected, waiting for a result or reporting an error. Empty or disabled-only groups also keep the regular color. The conditions do not affect other lock states, warnings, gestures or confirmations.

### When the badge changes temporarily

| Badge | When it appears |
| :---: | --- |
| ![Grey clock](docs/images/badges/waiting.svg) | You tapped **Lock door** and the card is waiting for the lock to respond, or the contact reports open while the lock reports locked. |
| ![Warning](docs/images/badges/warning.svg) | The contact has reported open and the lock has reported locked together for three seconds. Check both the door and the lock. |

A **grey badge with a question mark** means the lock state is uncertain. A faded **door** means the contact state is uncertain. If the dashboard loses its connection to Home Assistant, the card keeps the last image, blocks actions and discards pending confirmations.

## Match your door

<img src="docs/images/door-styles.webp" alt="Modern with two clear side windows, sage Classic with one frosted window, oak Wood viewed from outside, and blue Glass without side windows." width="100%">

Choose a **Door style** under **Appearance**. To try one of these designs, open its YAML example below and replace the contact and lock entity IDs with your own.

| Design and YAML | Door and windows | Hardware |
| --- | --- | --- |
| [Modern](examples/styles/modern.yaml) | Anthracite, clear windows on both sides | Lever on the right |
| [Classic](examples/styles/classic.yaml) | Sage `#83a695`, frosted window on the right | Lever on the left, key cylinder |
| [Wood](examples/styles/wood.yaml) | Natural oak, two side windows seen from outside | Knob on the right, key cylinder |
| [Glass](examples/styles/glass.yaml) | Blue `#2d5267`, glazed door without side windows | Lever on the left |

### Opening mechanism

With a door contact configured, choose **Appearance → Opening mechanism**. Both options work with all four door styles.

- **Hinged** (default) swings from the edge opposite the handle.
- **Pivot** rotates around an axis 20% of the door width in from that edge. The handle side follows **Opening direction** while the short end swings the other way.

Both mechanisms show an open door at 32° from either side. The contact reports only open or closed, so the angle is illustrative.

<img src="docs/images/mechanisms.webp" alt="Hinged and pivot doors opening inward and outward as seen from inside. The pivot door leaves a small gap on the side opposite the handle." width="100%">

For YAML, add `opening_mechanism: pivot` to an existing card or use the [pivot door example](examples/mechanisms/pivot.yaml). The offset is illustrative. A lock-only card stays still.

### Viewing side and opening direction

<img src="docs/images/viewing-sides.webp" alt="The same glass door viewed from inside and outside, closed and open. The inside view shows a lever on the right and a window on the left. The outside view shows a pull on the left and a window on the right." width="100%">

Choose **Viewing side** first, then **Opening direction**. **Opens inward** means into the house. **Opens outward** means out of the house.

The YAML setting `swing` describes motion relative to the viewer. Changing the viewing side keeps that value, the hardware and the windows unchanged. The editor updates the direction label to match the new viewpoint.

| Viewing side | Opens inward | Opens outward |
| --- | --- | --- |
| Inside | `swing: toward` | `swing: away` |
| Outside | `swing: away` | `swing: toward` |

The four previews show the same door opening into the house. To recreate both views, choose **Opens inward** for each. For the inside view, put the lever on the right and the window on the left. For the outside view, put the pull on the left and the window on the right.

Older cards keep their saved appearance. The editor preserves the legacy `other_handle` value but no longer swaps it with `handle_style`. Clear the door color to restore the default for the selected style.

### Glass and side windows

From **Inside**, you see the garden and the path through the glass. From **Outside**, you see the hallway. The path and hallway floor share the same gray in daylight and a darker gray at night. The wall stays lighter than the floor. The view stays in place as the door swings. Only the glass has a subtle tint.

Turn on **Frosted side windows** (`frosted: true`) to blur the windows beside the door. The glass in the door stays clear. If you hide the side windows, the editor remembers this setting for when you show them again.

<img src="docs/images/side-windows.webp" alt="In daylight, clear and frosted side windows show the garden from inside and the hallway from outside. The glass in the open door stays clear." width="100%">

### Theme and daylight

By default, the light theme shows daytime and the dark theme shows night. Turn on **Appearance → Follow the sun** (`follow_sun: true`) to let `sun.sun` control the scenery independently. You can keep a light dashboard after sunset or a dark dashboard during the day.

<img src="docs/images/day-night.webp" alt="The same open and unlocked door in light and dark themes, each with daytime and nighttime scenery." width="100%">

Until the first valid sun reading, the scenery follows the theme. If `sun.sun` later becomes unavailable, the card keeps the last known scenery.

## Interactions

### Open a closed door

Select both entities, then choose **Interactions → Tap a closed door → Open door**. The door must report closed and the lock must report `locked` or `unlocked`.

- A [compatible lock](examples/lock.yaml) uses `lock.open` to release the latch.
- If the lock lacks that feature, select an **Unlatch button**. The card uses `button.press`. To override a compatible lock, add `button` in YAML first. You can then change or clear it in the editor.
- A configured button takes priority. If it becomes unavailable, opening waits for it to return. The card never switches openers after a failure or substitutes `lock.unlock`.
- If the lock requires a code, Home Assistant handles code entry in the lock controls, even with a button configured. The card stores no PIN.

**Confirmation is on by default.** Turning it off allows a single tap to open the door. Changing the opener in the editor restores confirmation. A confirmation expires after one minute. The card rechecks the states before acting.

### Lock from the badge

Choose **Interactions → Tap the lock badge → Lock door**. A single tap sends `lock.lock` only when the door is closed and the lock is unlocked. Tapping again never unlocks it. Hold the badge for lock details. For locks that require a code, use Home Assistant’s lock controls.

Removing the contact in the editor clears direct opening and one-tap locking. A temporary contact outage preserves the settings but blocks both commands. Starting a lock command cancels pending opening confirmations for that lock. The card ignores repeated commands while a request is pending and for five seconds after success. This protection applies to cards sharing the same lock or button in one browser connection.

## YAML reference

Replace the example IDs with your own. This example asks before opening a compatible lock and lets you lock from the badge.

```yaml
type: custom:native-door-card
contact: binary_sensor.front_door_contact
lock: lock.front_door
tap: open
confirm: true
badge_action:
  action: lock
view: outside
swing: away
handle: left
handle_style: pull
```

### Entities and layout

| Key | Value | Default |
| --- | --- | --- |
| `type` | `custom:native-door-card` | Required |
| `contact` | `binary_sensor.*` | Omit for lock only |
| `lock` | `lock.*` | Omit for contact only |
| `button` | `button.*` for releasing the latch | No override |
| `battery_badge` | Show the battery badge when `low`, `always` or `never` | `low` |
| `contact_battery` | Battery percentage sensor or low-battery binary sensor for the door contact | Same device |
| `lock_battery` | Battery percentage sensor or low-battery binary sensor for the lock | Same device |
| `grid_options` | Home Assistant Sections layout | `columns: 6`, `rows: auto` |

Set at least one of `contact` and `lock`. Use **Fit height to content** for automatic height. With fixed rows, the drawing scales to fit.

### Appearance

| Key | Values | Default |
| --- | --- | --- |
| `door_style` | `modern`, `classic`, `wood`, `glass` | `modern` |
| `color` | Home Assistant color such as `blue-grey` or quoted hex such as `"#33685a"` | Anthracite, natural oak for `wood` |
| `view` | `inside`, `outside` | `inside` |
| `opening_mechanism` | `hinged`, `pivot` | `hinged` |
| `swing` | `toward`, `away` | `toward` |
| `side_windows` | `none`, `left`, `right`, `both` | `both` |
| `frosted` | `true`, `false` for frosted side windows | `false` |
| `handle` | `left`, `right` | `right` |
| `handle_style` | `pull`, `lever`, `knob` on the visible side | `pull` |
| `neutral_conditions` | List of [Home Assistant conditions](https://www.home-assistant.io/docs/scripts/conditions/) for the unlocked badge | None |
| `cylinder` | `true`, `false` to show the key cylinder | `false` |
| `follow_sun` | `true`, `false` to use solar scenery | `false` |

### Tap and hold actions

| Key | Meaning | Default |
| --- | --- | --- |
| `tap` | Tap a closed door. Choose `contact`, `lock`, `open` or `none`. | `contact` with a contact, `lock` with a lock alone, `open` with all three entities |
| `confirm` | Ask before opening. Accepts `true` or `false`. | `true` |
| `open_action` | Tap a door that is already open | Contact details |
| `hold_action` | Hold the door | Contact details, or lock details without a contact |
| `badge_action` | Tap the badge. Also accepts `action: lock` with both entities. | Lock details |
| `badge_hold_action` | Hold the badge when its tap action is `lock` | Lock details |

**`tap: lock` opens the lock details.** To send a locking command, set `badge_action` to `{action: lock}`. The `open_action` field controls a tap on an already open door. Use `tap: open` to release the latch.

The four `*_action` fields take an object with `action: more-info`, `action: navigate` or `action: none`. For navigation, supply `navigation_path`. The example below keeps the closed door informational, disables tapping an open door and navigates when you hold the door. Replace the path with one of your dashboard views.

```yaml
type: custom:native-door-card
contact: binary_sensor.front_door_contact
lock: lock.front_door
tap: contact
open_action:
  action: none
hold_action:
  action: navigate
  navigation_path: /lovelace/security
```

Older configurations using `tap: lock.open` continue to target the lock directly. For new cards, use `tap: open` without a `button` for the same behavior.

## Compatibility and troubleshooting

Tested with Home Assistant 2026.12.4. The editor supports English and German and falls back to English for other languages.

- **Card missing after installation?** Reload the dashboard and check that the JavaScript module appears only once under **Settings → Dashboards → Resources**. If you manage resources in YAML, use the URL shown by the installer.
- **The lock badge changes but the door stays still?** Check that a door contact is selected. In **Developer tools → States**, verify that it reports `on` when open and `off` when closed.
- **No battery badge?** Try **Batteries → Show battery badge → Always**. If the fields are empty, choose a battery percentage sensor or a low-battery binary sensor. Without a matching sensor the badge stays hidden.
- **Cannot release the latch?** Check the contact and lock states, then verify that the lock supports `lock.open` or select an unlatch button. If a PIN is required, use the Home Assistant lock controls.

If the problem continues, [open an issue](https://github.com/thomasgregg/native-door-card/issues/new) with your Home Assistant and card versions, steps to reproduce and a configuration with private details removed.

## Development

Use Node.js 24.15 or a later 24.x release. Run `npm ci` and `npm test`. To test the actual Home Assistant form, gesture handling and icons in a simulated DOM, run `npm run test:frontend -- /path/to/frontend` with a local frontend checkout and its dependencies installed. These tests use simulated entities and never operate a real lock.

## Credits

The illustration takes inspiration from [Home Assistant’s cover controls](https://github.com/home-assistant/frontend/tree/dev/src/state-control/cover). The editor and badge examples use [Material Design Icons by Pictogrammers](docs/licenses/Pictogrammers.txt) ([Apache 2.0](docs/licenses/Apache-2.0.txt)). The card supports light and dark themes, reduced motion, German and English. It uses English for other languages. [MIT license](LICENSE).
