<h1 align="center">Native Door Card</h1>

<div align="center">

[![Release](https://img.shields.io/github/v/release/thomasgregg/native-door-card?label=Release)](https://github.com/thomasgregg/native-door-card/releases/latest)
[![Tests](https://github.com/thomasgregg/native-door-card/actions/workflows/test.yml/badge.svg)](https://github.com/thomasgregg/native-door-card/actions/workflows/test.yml)
[![License](https://img.shields.io/badge/License-MIT-blue)](LICENSE)

<img src="docs/images/entrance.gif" alt="Native Door Card showing door movement, lock status, battery monitoring and visual editor options." width="100%">

</div>

See whether your door is open or closed, check the lock and spot low batteries on your Home Assistant dashboard. Set up a door contact, a smart lock or both in the visual editor. No YAML required.

<div align="center">

[Setup](#set-up-your-door) · [Lock states](#lock-states) · [Interactions](#interactions) · [Batteries](#batteries) · [Appearance](#match-your-door) · [Layout and themes](#layout-and-themes) · [YAML](docs/configuration.md#yaml-reference)

</div>

<!-- ha-marketplace:exclude-start -->

## Installation

[![Open Native Door Card in the Home Assistant Marketplace](https://my.home-assistant.io/badges/marketplace_repository.svg)](https://my.home-assistant.io/redirect/marketplace_repository/?owner=thomasgregg&repository=native-door-card&category=plugin)

Install **Native Door Card** from the Marketplace and reload your dashboard. To add it manually, go to **Settings → Marketplace → Add from link** and paste `https://github.com/thomasgregg/native-door-card`.

<details>
<summary>Install without the Marketplace</summary>

Download [native-door-card.js](https://github.com/thomasgregg/native-door-card/releases/latest/download/native-door-card.js) to `/config/www/`. Under **Settings → Dashboards → Resources**, add `/local/native-door-card.js` as a JavaScript module and reload the dashboard.

</details>

<!-- ha-marketplace:exclude-end -->

## Set up your door

Edit your dashboard and choose **Add card**. Search for **Native Door Card** under **By card**, or select a door contact or lock under **By entity** and choose the card from the suggestions.

| Select | What the card shows |
| --- | --- |
| [Door contact](examples/contact.yaml) | The door moves when the contact reports open or closed. |
| [Lock](examples/lock-only.yaml) | The padlock shows the lock state. The door stays still. |
| [Both](examples/lock.yaml) | The door and padlock update independently. You can also enable locking and latch release. |

Choose your entities, check the preview and select **Save**. The available options depend on your devices.

<details>
<summary>Select the door contact and lock</summary>

<img src="docs/images/editor/entities.webp" width="400" alt="Door contact and lock selectors with the front door closed and locked.">

</details>

## Lock states

<img src="docs/images/lock-states.webp" alt="The same door in the light theme, closed and locked, closed and unlocked, open and unlocked, then closed with the lock unavailable." width="100%">

| Badge | State | Meaning |
| :---: | --- | --- |
| ![Locked](docs/images/badges/locked.svg) | Locked | The lock is engaged. |
| ![Unlocked](docs/images/badges/unlocked.svg) | Unlocked or open | The lock is disengaged. Check the door drawing for the contact state. |
| ![Moving](docs/images/badges/moving.svg) | Locking, unlocking or opening | The mechanism is moving. |
| ![Waiting](docs/images/badges/waiting.svg) | Waiting | A lock request is pending or the contact reports open while the lock reports locked. |
| ![Warning](docs/images/badges/warning.svg) | Conflicting readings | The door has reported open and locked for three seconds. Check both devices. |
| ![Jammed](docs/images/badges/jammed.svg) | Jammed | Check the lock mechanism. |
| ![Unknown](docs/images/badges/unknown.svg) | Unknown or unavailable | Home Assistant has no current lock state. A faded door indicates a missing contact reading. |

Prefer a gray padlock when someone is home? Add a condition under **Lock badge**. Only the unlocked color changes. [See condition examples](docs/configuration.md#when-an-unlocked-door-is-expected).

<details>
<summary>Set conditions for a gray unlocked badge</summary>

<img src="docs/images/editor/lock-badge.webp" width="400" alt="Lock badge settings with Add condition for the unlocked state.">

</details>

## Interactions

Tapping the door or padlock normally opens **More info**. With both entities selected, choose how each tap works under **Interactions**.

| Setting | What happens |
| --- | --- |
| **Tap the lock badge → Lock door** | Locks a closed, unlocked door. Tapping again never unlocks it. |
| **Tap a closed door → Open door** | Releases the latch through a [compatible lock](examples/lock.yaml) or an [unlatch button](examples/front-door.yaml). Home Assistant asks for confirmation by default. |

**Turning off confirmation lets one tap open the door.** For locks that require a PIN, use Home Assistant’s lock controls. [How opening and locking work](docs/configuration.md#interactions)

<details>
<summary>Configure taps, holds and opening confirmation</summary>

<img src="docs/images/editor/interactions.webp" width="400" alt="Interactions with an unlatch button, opening confirmation enabled and one-tap locking.">

</details>

## Batteries

The card detects batteries on the contact and lock devices. Under **Batteries**, select a different sensor to override detection or clear the field to restore it.

| Show battery badge | Upper-left corner |
| --- | --- |
| **Only when low** (default) | ![Warning](docs/images/badges/battery-warning.svg) Appears when a device reports low battery. Without a usable warning signal, the threshold is 20% or less. |
| **Always** | Shows the lowest charge. Device warnings take priority. |
| **Never** | Hides the badge and keeps your sensor choices. |

**Always** uses Home Assistant’s battery thresholds. Themes can change the colors.

| Badge | Reading | Default color |
| :---: | --- | --- |
| ![High battery](docs/images/badges/battery-high.svg) | 70% or above | Green |
| ![Medium battery](docs/images/badges/battery-medium.svg) | Above 20% and below 70% | Amber |
| ![Low battery](docs/images/badges/battery-low.svg) | 20% or below | Red |
| ![Device warning](docs/images/badges/battery-alert.svg) | Device reports low battery, even above 20% | Red |
| ![Normal status](docs/images/badges/battery-neutral.svg) | Device reports no warning and supplies no percentage | Gray |
| ![Unknown battery](docs/images/badges/battery-unknown.svg) | All detected readings are unknown or unavailable | Gray |

Tap the badge for **More info**. If both batteries qualify, choose which one to inspect.

<details>
<summary>Choose battery sensors and badge visibility</summary>

<img src="docs/images/editor/batteries.webp" width="400" alt="Battery settings with Only when low selected and both battery sensors detected.">

</details>

## Match your door

<img src="docs/images/door-styles.webp" alt="Modern with two clear side windows, sage Classic with one frosted window, oak Wood viewed from outside, and blue Glass without side windows." width="100%">

Choose a style in **Appearance**, then adjust the color, windows and hardware. Start with a [Modern](examples/styles/modern.yaml), [Classic](examples/styles/classic.yaml), [Wood](examples/styles/wood.yaml) or [Glass](examples/styles/glass.yaml) example.

<details>
<summary>Choose a door style and color</summary>

<img src="docs/images/editor/style.webp" width="400" alt="Modern, Classic, Wood and Glass styles with the Anthracite color selected.">

</details>

<img src="docs/images/mechanisms.webp" alt="Hinged and pivot doors opening inward and outward as seen from inside. The pivot door leaves a small gap on the side opposite the handle." width="100%">

A **hinged** door swings from its edge. A [**pivot** door](examples/mechanisms/pivot.yaml) rotates around an inset axis. Choose **Viewing side** before setting **Opening direction**.

<details>
<summary>Set the viewing side, mechanism and opening direction</summary>

<img src="docs/images/editor/opening.webp" width="400" alt="Inside and outside views, hinged and pivot mechanisms, and inward and outward opening directions.">

</details>

<details>
<summary>Adjust side windows, hardware and daylight</summary>

<img src="docs/images/editor/hardware.webp" width="400" alt="Side windows, frosted glass, handle style and position, key cylinder and Follow the sun settings.">

</details>

<details>
<summary>Compare inside and outside views, clear and frosted windows</summary>

<img src="docs/images/viewing-sides.webp" alt="The same glass door viewed from inside and outside, closed and open. The inside view shows a lever on the right and a window on the left. The outside view shows a pull on the left and a window on the right." width="100%">

**Frosted side windows** blur the view beside the door. The glass in the door stays clear.

<img src="docs/images/side-windows.webp" alt="In daylight, clear and frosted side windows show the garden from inside and the hallway from outside. The glass in the open door stays clear." width="100%">

</details>

## Layout and themes

| Setting | Default | How to adjust it |
| --- | --- | --- |
| Card size in Sections | Six columns with **Fit height to content** enabled | In **Layout**, turn off **Fit height to content** to set a fixed size down to **2 columns × 1 row**. |
| Badge colors | Home Assistant’s state colors | Choose a theme to change the palette. Each badge uses the light or dark icon color with better contrast. |
| Day and night | Day in light mode, night in dark mode | Enable **Appearance → Follow the sun** to switch the scenery at sunrise and sunset independently of the theme. |

<img src="docs/images/day-night.webp" alt="The same open and unlocked door in light and dark themes, each with daytime and nighttime scenery." width="100%">

## Reference

[YAML options](docs/configuration.md#yaml-reference) · [Troubleshooting](docs/configuration.md#troubleshooting) · [Development](docs/configuration.md#development) · [Report an issue](https://github.com/thomasgregg/native-door-card/issues/new)

## Credits

The illustration takes inspiration from [Home Assistant’s cover controls](https://github.com/home-assistant/frontend/tree/dev/src/state-control/cover). The editor and badge examples use [Material Design Icons by Pictogrammers](docs/licenses/Pictogrammers.txt) ([Apache 2.0](docs/licenses/Apache-2.0.txt)). The card supports light and dark themes, reduced motion, German and English. It uses English for other languages. [MIT license](LICENSE).
