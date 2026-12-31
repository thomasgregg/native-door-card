# Native Door Card configuration

[Set up your door](../README.md#set-up-your-door) · [YAML reference](#yaml-reference) · [Lock badge conditions](#when-an-unlocked-door-is-expected) · [Interactions](#interactions) · [Troubleshooting](#troubleshooting)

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

The four `*_action` fields take an object with `action: more-info`, `action: navigate` or `action: none`. For navigation, supply `navigation_path`. In this example, tapping a closed door shows its details, tapping an open door does nothing and holding the door opens another dashboard view. Replace the path with one of your dashboard views.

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

## Lock badge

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

## Door motion

The YAML setting `swing` describes motion relative to the viewer. Changing the viewing side keeps that value, the hardware and the windows unchanged. The editor updates the direction label to match the new viewpoint.

| Viewing side | Opens inward | Opens outward |
| --- | --- | --- |
| Inside | `swing: toward` | `swing: away` |
| Outside | `swing: away` | `swing: toward` |

A hinged door swings from the edge opposite the handle. A pivot door rotates around an axis 20% of the door width from that edge. Both use an illustrative 32° opening angle because the contact reports only open or closed. See the [pivot example](../examples/mechanisms/pivot.yaml).

With **Follow the sun** enabled, the scenery follows the theme until the first valid sun reading. If `sun.sun` later becomes unavailable, the card keeps the last known scenery.

## Interactions

### Open a closed door

Select both entities, then choose **Interactions → Tap a closed door → Open door**. The door must report closed and the lock must report `locked` or `unlocked`.

- A [compatible lock](../examples/lock.yaml) uses `lock.open` to release the latch.
- If the lock lacks that feature, select an **Unlatch button**. The card uses `button.press`. To override a compatible lock, add `button` in YAML first. You can then change or clear it in the editor.
- A configured button takes priority. If it becomes unavailable, opening waits for it to return. The card never switches openers after a failure or substitutes `lock.unlock`.
- If the lock requires a code, Home Assistant handles code entry in the lock controls, even with a button configured. The card stores no PIN.

**Confirmation is on by default.** Turning it off allows a single tap to open the door. Changing the opener in the editor restores confirmation. A confirmation expires after one minute. The card rechecks the states before acting.

### Lock from the badge

Choose **Interactions → Tap the lock badge → Lock door**. A single tap sends `lock.lock` only when the door is closed and the lock is unlocked. Tapping again never unlocks it. Hold the badge for lock details. For locks that require a code, use Home Assistant’s lock controls.

Removing the contact in the editor clears direct opening and one-tap locking. A temporary contact outage preserves the settings but blocks both commands. Starting a lock command cancels pending opening confirmations for that lock. The card ignores repeated commands while a request is pending and for five seconds after success. This protection applies to cards sharing the same lock or button in one browser connection.

Changing the lock in the editor clears the previous unlatch button and its confirmation preference. If the dashboard loses its connection to Home Assistant, the card keeps the last image, blocks actions and discards pending confirmations.

## Troubleshooting

- **Card missing after installation?** Reload the dashboard and check that the JavaScript module appears only once under **Settings → Dashboards → Resources**. If you manage resources in YAML, use the URL shown by the installer.
- **Entity not found after startup?** Check the selected door contact under **Settings → Devices & services → Entities**. If you use only a lock, check that entity instead.
- **Faded door or gray question mark?** A faded door means the contact has no current reading. A question mark on the padlock means the lock state is unknown or unavailable. Each updates independently as readings return.
- **The lock badge changes but the door stays still?** Check that a door contact is selected. In **Developer tools → States**, verify that it reports `on` when open and `off` when closed.
- **No battery badge?** Try **Batteries → Show battery badge → Always**. If the fields are empty, choose a battery percentage sensor or a low-battery binary sensor. Without a matching sensor the badge stays hidden.
- **Cannot release the latch?** Check the contact and lock states, then verify that the lock supports `lock.open` or select an unlatch button. If a PIN is required, use the Home Assistant lock controls.

If the problem continues, [report a bug](https://github.com/thomasgregg/native-door-card/issues/new?template=bug_report.yml) with your Home Assistant and card versions and steps to reproduce it. Remove private details from any configuration or screenshots you share.

## Development

Use Node.js 24.15 or a later 24.x release. Run `npm ci` and `npm test`. To test the actual Home Assistant form, gesture handling and icons in a simulated DOM, run `npm run test:frontend -- /path/to/frontend` with a local frontend checkout and its dependencies installed. These tests use simulated entities and never operate a real lock.
