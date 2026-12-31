/**
 * Native Door Card · 2.1.2-beta.1
 * https://github.com/thomasgregg/native-door-card
 * A self-contained Home Assistant dashboard resource.
 * The contact controls the door. The lock controls the badge.
 *
 * MIT License
 *
 * Copyright (c) 2026 Thomas Gregg
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */
const TAG = "native-door-card";
const EDITOR = TAG + "-editor";
const ANTHRACITE = { light: "#373f45", dark: "#424b53" };
const OAK = "#9c6037";
const STYLES = ["modern", "classic", "wood", "glass"];
const MECHANISMS = ["hinged", "pivot"];
const WINDOWS = ["none", "left", "right", "both"];
const HANDLES = ["pull", "lever", "knob"];
const DEFAULTS = {
  door_style: "modern", side_windows: "both", frosted: false, view: "inside", neutral_conditions: [],
  opening_mechanism: "hinged", handle_style: "pull", cylinder: false, follow_sun: false,
  battery_badge: "low", confirm: true, handle: "right", swing: "toward", color: "anthracite",
  hold_action: { action: "more-info" }, badge_action: { action: "more-info" },
  open_action: { action: "more-info" }, badge_hold_action: { action: "more-info" },
};
const DOMAINS = { contact: "binary_sensor", lock: "lock", button: "button" };
const BATTERY_MODES = ["low", "always", "never"];
const BATTERY_FIELDS = ["contact_battery", "lock_battery"];
const visibleEntry = entry => !entry?.hidden && !entry?.hidden_by && !entry?.disabled_by && !entry?.disabled;

// HA replaces the registry on changes. Share one index across cards and read
// current states separately so a battery update never requires a registry scan.
const registries = new WeakMap();
function deviceEntities(hass, source) {
  const registry = hass.entities;
  const device = registry?.[source]?.device_id;
  if (!device) return [];
  let index = registries.get(registry);
  if (!index) {
    index = new Map();
    for (const [id, entry] of Object.entries(registry)) {
      if (!entry?.device_id) continue;
      if (!index.has(entry.device_id)) index.set(entry.device_id, []);
      index.get(entry.device_id).push(id);
    }
    registries.set(registry, index);
  }
  return index.get(device) || [];
}

const isDoorContact = kind => kind === "door" || kind === "opening";

// Both Add card paths start with one entity. Never infer a pairing or an action.
function pickerField(hass, id) {
  if (typeof id !== "string" || !/^(binary_sensor|lock)\.[a-z0-9_]+$/.test(id)) return;
  const state = hass?.states?.[id];
  if (!state || state.entity_id !== id || !state.attributes || state.attributes.restored ||
      !state.state || state.state === "unknown" || state.state === "unavailable") return;
  if (id.startsWith("lock.")) return "lock";
  if (isDoorContact(state.attributes.device_class) && (state.state === "on" || state.state === "off")) return "contact";
}

function getEntitySuggestion(hass, id) {
  const field = pickerField(hass, id);
  return field ? { config: { type: "custom:" + TAG, [field]: id } } : null;
}

function pickerExample(hass, ids) {
  for (const id of ids) {
    const field = pickerField(hass, id);
    if (!field) continue;
    const entry = hass.entities?.[id], attrs = hass.states[id].attributes;
    if (!visibleEntry(entry) || entry?.entity_category || entry?.platform === "group" ||
        Array.isArray(entry?.capabilities?.group_entities) || Array.isArray(attrs.group_entities) ||
        Array.isArray(attrs.entity_id)) continue;
    return { [field]: id };
  }
}

function suggestions(hass, config, field) {
  const source = field === "lock" ? config.contact : config.lock;
  const eligible = id => {
    if (!id.startsWith(DOMAINS[field] + ".")) return false;
    const entry = hass.entities?.[id], state = hass.states?.[id];
    if (!visibleEntry(entry) || !state || state.state === "unavailable" ||
        (field !== "button" && state.state === "unknown")) return false;
    const kind = state.attributes?.device_class;
    if (field === "contact") return isDoorContact(kind);
    if (field === "button") return !entry?.entity_category && !["identify", "restart", "update"].includes(kind);
    return true;
  };
  const same = deviceEntities(hass, source).filter(eligible);
  return same.length || field !== "contact" ? same : Object.keys(hass.states || {}).filter(eligible);
}

function batteryReading(hass, config, field) {
  const source = config[field];
  if (!source) return;
  const override = config[field + "_battery"];
  const ids = override ? [override] : deviceEntities(hass, source);
  const flags = [], levels = [];
  for (const id of ids) {
    if (!override && !visibleEntry(hass.entities[id])) continue;
    const attrs = hass.states?.[id]?.attributes;
    if (attrs?.device_class !== "battery") continue;
    if (id.startsWith("binary_sensor.")) flags.push(id);
    if (id.startsWith("sensor.") && attrs.unit_of_measurement === "%") levels.push(id);
  }
  // An explicit low flag is the manufacturer's threshold. Never infer which
  // of several batteries on a device belongs to the selected entity.
  if (flags.length > 1 || levels.length > 1 || (!flags.length && !levels.length)) return;
  const flag = hass.states?.[flags[0]]?.state;
  const raw = hass.states?.[levels[0]]?.state;
  const number = typeof raw === "string" && raw.trim() ? Number(raw) : NaN;
  const level = number >= 0 && number <= 100 ? number : undefined;
  const hasFlag = flag === "on" || flag === "off";
  const low = hasFlag ? flag === "on" : level !== undefined && level <= 20;
  const id = level === undefined && (hasFlag || !levels.length) ? flags[0] : levels[0];
  return { field, id, state: hass.states[id], low, level, known: hasFlag || level !== undefined };
}

function visibleBatteries(hass, config) {
  if (config.battery_badge === "never") return [];
  const rows = ["contact", "lock"].map(field => batteryReading(hass, config, field))
    .filter(row => row && (row.low || config.battery_badge === "always"));
  // Manufacturer warnings first, then the lowest known percentage. Unknown
  // readings never hide a real level. Keep the order stable when tied.
  rows.sort((a, b) => Number(b.low) - Number(a.low) || Number(b.known) - Number(a.known) ||
    (a.level ?? Infinity) - (b.level ?? Infinity));
  if (rows.length === 2 && rows[0].id === rows[1].id) {
    return [{ ...rows[0], field: "sharedBattery" }];
  }
  return rows;
}

function batteryIcon(row) {
  if (!row.known) return "mdi:battery-unknown";
  if (row.level === undefined || (row.low && row.level > 20)) {
    return row.low ? "mdi:battery-alert" : "mdi:battery";
  }
  // Match HA's batteryLevelIcon rounding and critical-level symbol.
  if (row.level <= 5) return "mdi:battery-alert-variant-outline";
  const step = Math.round(row.level / 10) * 10;
  return step === 100 ? "mdi:battery" : "mdi:battery-" + step;
}

// Match HA's batteryStateColorProperty for percentages. A device warning
// takes precedence even if its reported percentage still looks healthy.
function batteryColor(row) {
  if (row.low || row.level <= 20) return "var(--state-sensor-battery-low-color)";
  if (row.level === undefined) return "var(--state-inactive-color)";
  return row.level >= 70 ? "var(--state-sensor-battery-high-color)" : "var(--state-sensor-battery-medium-color)";
}

function batteryText(hass, row) {
  if (!row.known) return language(hass).unknown;
  return hass.formatEntityState?.(row.state) || row.state.state;
}

const INFO_ACTIONS = ["more-info", "navigate", "none"];
const OPTIONS = ["open", "contact", "lock", "none"];
// Home Assistant LockEntityFeature.OPEN. Unlocking alone never releases the latch.
const supportsOpen = obj => !!(obj?.attributes?.supported_features & 1);
const needsCode = lock => !!lock?.attributes?.code_format;
const canOpenDirectly = lock => supportsOpen(lock) && !needsCode(lock);
function normalizeConfig(config) {
  const cfg = { ...config };
  // Beta 7 explicitly targeted the lock even when an unused button was saved.
  if (cfg.tap === "lock.open") {
    cfg.tap = "open";
    delete cfg.button;
  }
  // An absent entity in the configuration is different from a sensor outage.
  // Never carry a direct command into a setup without a door contact.
  if (!cfg.contact) {
    delete cfg.button;
    delete cfg.confirm;
    delete cfg.open_action;
    if (cfg.badge_action?.action === "lock") delete cfg.badge_action;
    delete cfg.badge_hold_action;
    if (cfg.tap === "contact" || cfg.tap === "open") delete cfg.tap;
  }
  return cfg;
}
const defaultTap = cfg => !cfg.contact ? (cfg.lock ? "lock" : "none") :
  cfg.lock && cfg.button ? "open" : "contact";
function tapFor(cfg) {
  if (!cfg.contact && cfg.tap !== "none") return defaultTap(cfg);
  if (!cfg.lock && (cfg.tap === "open" || cfg.tap === "lock")) return "contact";
  return cfg.tap ?? defaultTap(cfg);
}

const en = {
  contact: "Door contact", lock: "Lock", button: "Unlatch button",
  interactions: "Interactions", tap: "Tap a closed door", open_action: "Tap an open door",
  hold_action: "Hold the door", badge_tap: "Tap the lock badge", badge_hold_action: "Hold the lock badge",
  lockDoor: "Lock door", "more-info": "More info", navigate: "Navigate", badge_path: "Navigation path",
  holdInfo: "Hold for more info", locking: "Locking", lockFailed: "Could not lock the door. Check the lock.",
  lockCode: "Use the lock controls to enter your code.",
  open: "Open door", none: "No action", confirm: "Confirm before opening",
  title: "Front door", yes: "Open",
  askLocked: "Do you want to unlock and open the door?",
  askUnlocked: "Do you want to open the door?",
  appearance: "Appearance", color: "Door color", anthracite: "Anthracite",
  door_style: "Door style", modern: "Modern", classic: "Classic", wood: "Wood", glass: "Glass", oak: "Natural oak",
  side_windows: "Side windows", both: "Both", noWindows: "None", frosted: "Frosted side windows",
  follow_sun: "Follow the sun",
  batteries: "Batteries", lock_badge: "Lock badge", battery_badge: "Show battery badge",
  low: "Only when low", always: "Always", never: "Never",
  contact_battery: "Door contact battery", lock_battery: "Lock battery",
  lowBattery: "Low battery", sharedBattery: "Door contact and lock",
  neutral_conditions: "Show the unlocked badge in gray when",
  view: "Viewing side", inside: "Inside", outside: "Outside",
  handle_style: "Handle style", pull: "Long pull", lever: "Lever", knob: "Knob", cylinder: "Key cylinder",
  handle: "Handle position", right: "Right", left: "Left",
  opening_mechanism: "Opening mechanism", hinged: "Hinged", pivot: "Pivot",
  swing: "Opening direction", inward: "Opens inward", outward: "Opens outward",
  code: "Use the lock controls to enter a code and open the door.",
  failed: "Could not open the door. Check the lock and try again.",
  unavailable: "Unavailable", unknown: "Unknown", door: "Door",
  starting: "Home Assistant is starting. Not everything may be available yet.",
  missing: "Entity not found",
  setup: "Select a door contact, a lock or both.",
  tapDoor: "Tap the door",
  contactHelp: "Add a contact to show when the door is open.",
  needsButton: "Select a button to enable Open door.",
  override: "This button takes priority. Clear it to use the lock.",
  noButton: "The selected opening action is unavailable.",
  unsafe: "Check the contact and the lock before opening.",
  busy: "Opening requested", warning: "Door open while the lock reports locked",
  changed: "Door state changed or confirmation expired. Check the door and try again.",
  offline: "Home Assistant is disconnected.", contactInfo: "Door contact details",
  lockInfo: "Lock details", on: "Open", off: "Closed", locked: "Locked", unlocked: "Unlocked",
};
const de = {
  contact: "Türkontakt", lock: "Schloss", button: "Taste zum Öffnen",
  interactions: "Interaktionen", tap: "Geschlossene Tür antippen", open_action: "Offene Tür antippen",
  hold_action: "Tür gedrückt halten", badge_tap: "Schlosssymbol antippen", badge_hold_action: "Schlosssymbol gedrückt halten",
  lockDoor: "Tür abschließen", "more-info": "Weitere Informationen", navigate: "Navigieren", badge_path: "Navigationspfad",
  holdInfo: "Für Details gedrückt halten", locking: "Wird verriegelt", lockFailed: "Tür konnte nicht abgeschlossen werden. Bitte Schloss prüfen.",
  lockCode: "Gib den Code in den Schlossdetails ein.",
  open: "Tür öffnen", none: "Keine Aktion", confirm: "Öffnen bestätigen",
  title: "Haustür", yes: "Öffnen",
  askLocked: "Möchtest du die Tür aufschließen und öffnen?",
  askUnlocked: "Möchtest du die Tür öffnen?",
  appearance: "Darstellung", color: "Türfarbe", anthracite: "Anthrazit",
  door_style: "Türstil", modern: "Modern", classic: "Klassisch", wood: "Holz", glass: "Glas", oak: "Eiche natur",
  side_windows: "Seitenfenster", both: "Beide", noWindows: "Keine", frosted: "Seitenfenster aus Milchglas",
  follow_sun: "Sonnenstand folgen",
  batteries: "Batterien", lock_badge: "Schlosssymbol", battery_badge: "Batteriesymbol anzeigen",
  low: "Nur bei niedrigem Ladestand", always: "Immer", never: "Nie",
  contact_battery: "Batterie des Türkontakts", lock_battery: "Batterie des Schlosses",
  lowBattery: "Niedriger Batteriestand", sharedBattery: "Türkontakt und Schloss",
  neutral_conditions: "Entriegeltes Schloss grau anzeigen, wenn",
  view: "Ansicht", inside: "Innen", outside: "Außen",
  handle_style: "Griffart", pull: "Stangengriff", lever: "Türklinke", knob: "Türknauf", cylinder: "Schließzylinder",
  handle: "Griffposition", right: "Rechts", left: "Links",
  opening_mechanism: "Öffnungsart", hinged: "Anschlagtür", pivot: "Pivottür",
  swing: "Öffnungsrichtung", inward: "Nach innen", outward: "Nach außen",
  code: "Öffne die Tür über die Schlossdetails mit Codeeingabe.",
  failed: "Tür konnte nicht geöffnet werden. Bitte das Schloss prüfen.",
  unavailable: "Nicht verfügbar", unknown: "Unbekannt", door: "Tür",
  starting: "Home Assistant startet. Möglicherweise ist noch nicht alles verfügbar.",
  missing: "Entität nicht gefunden",
  setup: "Wähle einen Türkontakt, ein Schloss oder beides.",
  tapDoor: "Tür antippen",
  contactHelp: "Mit einem Türkontakt siehst du, ob die Tür offen ist.",
  needsButton: "Wähle eine Taste, um „Tür öffnen“ zu aktivieren.",
  override: "Diese Taste hat Vorrang. Entferne sie, um das Schloss zu verwenden.",
  noButton: "Die gewählte Öffnungsaktion ist nicht verfügbar.",
  unsafe: "Bitte vor dem Öffnen Türkontakt und Schloss prüfen.",
  busy: "Öffnen angefordert", warning: "Tür offen, obwohl das Schloss verriegelt meldet",
  changed: "Zustand geändert oder Bestätigung abgelaufen. Bitte Tür prüfen und erneut versuchen.",
  offline: "Keine Verbindung zu Home Assistant.", contactInfo: "Details zum Türkontakt",
  lockInfo: "Details zum Schloss", on: "Offen", off: "Geschlossen", locked: "Verriegelt", unlocked: "Entriegelt",
};
function language(hass) {
  return /^de(?:-|$)/i.test(hass?.language || hass?.locale?.language || "") ? de : en;
}
function emit(node, name, detail) {
  node.dispatchEvent(new CustomEvent(name, { detail, bubbles: true, composed: true }));
}

function validate(config) {
  for (const [field, domain] of Object.entries(DOMAINS)) {
    const id = config[field];
    if (id != null && id !== "" &&
        (typeof id !== "string" || !new RegExp("^" + domain + "[.][a-z0-9_]+$").test(id))) {
      throw new Error(field + " must be a " + domain + " entity");
    }
  }
  for (const field of BATTERY_FIELDS) {
    const id = config[field];
    if (id != null && id !== "" && (typeof id !== "string" || !/^(binary_sensor|sensor)[.][a-z0-9_]+$/.test(id))) {
      throw new Error(field + " must be a battery sensor");
    }
  }
  if (!BATTERY_MODES.includes(config.battery_badge)) throw new Error("Invalid battery badge mode");
  if (!OPTIONS.includes(config.tap) || typeof config.confirm !== "boolean") throw new Error("Invalid door card options");
  if (!["right", "left"].includes(config.handle) || !["toward", "away"].includes(config.swing)) {
    throw new Error("Invalid handle position or opening direction");
  }
  if (!MECHANISMS.includes(config.opening_mechanism)) throw new Error("Invalid opening mechanism");
  if (!STYLES.includes(config.door_style) || !WINDOWS.includes(config.side_windows) ||
      !["inside", "outside"].includes(config.view) || typeof config.frosted !== "boolean" ||
      typeof config.follow_sun !== "boolean") {
    throw new Error("Invalid door appearance");
  }
  if (!HANDLES.includes(config.handle_style) || (config.other_handle != null && !HANDLES.includes(config.other_handle)) ||
      typeof config.cylinder !== "boolean") {
    throw new Error("Invalid door hardware");
  }
  if (typeof config.color !== "string" ||
      !/^(?:[a-z]+(?:-[a-z]+)*|#(?:[\da-fA-F]{3}){1,2})$/.test(config.color)) {
    throw new Error("Use a Home Assistant color or hex code");
  }
  for (const field of ["hold_action", "badge_action", "open_action", "badge_hold_action"]) {
    if (field === "badge_action" && config[field]?.action === "lock") continue;
    if (!INFO_ACTIONS.includes(config[field]?.action)) throw new Error("Invalid " + field);
  }
  return config;
}

// HA selects the light or dark image for each box. The live preview alone
// renders the complete entrance. The frame adapts mdi:door by Pictogrammers
// (Apache 2.0, see docs/licenses) with the handle removed.
function optionImage(body, size = 36) {
  const uri = fill => "data:image/svg+xml;charset=utf-8," + encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="${fill}">${body}</svg>`);
  // Embedded SVGs cannot inherit theme variables. Use HA neutral 20 and 90.
  return { src: uri("#363636"), src_dark: uri("#e6e6e6") };
}

const OPTION_IMAGES = (() => {
  // Horizontal HA boxes align at the top. Match the native radio's 20px height.
  const handleImage = body => optionImage(body, 20);
  const frame = '<path d="M8 3C6.89 3 6 3.89 6 5V21H18V5C18 3.89 17.11 3 16 3H8M8 5H16V19H8V5Z"/>';
  const left = '<path d="M3 3H5V21H1V5Q1 3 3 3Z"/>';
  const right = `<g transform="translate(24 0) scale(-1 1)">${left}</g>`;
  return {
    door_style: {
      modern: optionImage(frame + '<rect x="13" y="8" width="2" height="8" rx=".6"/>'),
      classic: optionImage(frame + '<path d="M9 6.5h2.25v5H9zM12.75 6.5H15v5h-2.25zM9 13h2.25v5H9zM12.75 13H15v5h-2.25z"/>'),
      wood: optionImage(frame + '<path d="M10 5h1.4v14H10zM13 5h1.4v14H13z"/>'),
      glass: optionImage(frame + '<path d="M9 6H15V12L9 16ZM9 18L15 14V18Z"/>'),
    },
    side_windows: {
      none: optionImage(frame), left: optionImage(frame + left),
      right: optionImage(frame + right), both: optionImage(frame + left + right),
    },
    handle_style: {
      pull: handleImage('<rect x="10.5" y="3" width="3" height="18" rx="1"/>'),
      lever: handleImage('<path d="M11.5 9A6 6 0 1 1 11.5 15H16.5A3 3 0 1 0 16.5 9Z"/>' +
        '<rect x="2" y="10.5" width="16" height="3" rx="1.5"/>'),
      knob: handleImage('<path fill-rule="evenodd" d="M12 3a9 9 0 1 1 0 18a9 9 0 1 1 0-18M12 5a7 7 0 1 1 0 14a7 7 0 1 1 0-14"/>' +
        '<circle cx="12" cy="12" r="5.5"/>'),
    },
  };
})();

// Keep the editor fields and expansion panels in HA's form.
class NativeDoorEditor extends HTMLElement {
  constructor() {
    super();
    this._pickers = new Set();
    // Supply HA's Lit related-entity context only to our three pickers. This
    // leaves other editors, the native search and all manual choices intact.
    this.addEventListener("context-request", event => {
      if (event.context !== "related") return;
      const field = event.composedPath().find(node => node.localName === "ha-selector")?.schema?.name;
      if (!Object.hasOwn(DOMAINS, field)) return;
      event.stopPropagation();
      const { callback, subscribe } = event;
      let previous;
      const dispose = () => this._pickers.delete(update);
      const update = () => {
        const ids = suggestions(this._hass, this._config, field);
        const key = ids.join(",");
        if (key === previous) return;
        previous = key;
        callback(ids.length ? { entities: new Set(ids), devices: new Set(), areas: new Set() } : undefined,
          subscribe ? dispose : undefined);
      };
      if (subscribe) this._pickers.add(update);
      update();
    });
  }
  disconnectedCallback() { this._pickers.clear(); }
  setConfig(config) { this._config = normalizeConfig(config); this._sync(); }
  set hass(hass) { this._hass = hass; this._sync(); }
  connectedCallback() { this._sync(); }
  _sync() {
    if (!this.isConnected || !this._config || !this._hass) return;
    if (!this._form) {
      this._form = document.createElement("ha-form");
      this._form.addEventListener("value-changed", event => {
        event.stopPropagation();
        const value = { ...event.detail.value };
        const old = { ...DEFAULTS, ...this._config };
        if (value.color === "oak" && old.door_style === "wood") delete value.color;
        const config = { ...this._config };
        delete config.confirm_text; // Retired card option in older dashboards.
        for (const key of [...Object.keys(DOMAINS), ...BATTERY_FIELDS, ...Object.keys(DEFAULTS)]) {
          // ha-form sends every field. Keep explicit defaults and hidden preferences intact.
          if (value[key] === this._formData[key]) continue;
          if (value[key] == null || value[key] === "" ||
              JSON.stringify(value[key]) === JSON.stringify(DEFAULTS[key])) delete config[key];
          else config[key] = value[key];
        }
        // The native action picker has no direct locking command. Keep the existing
        // action object for YAML and expose the four choices in an HA select.
        const badgeTap = value.badge_tap;
        if (badgeTap && badgeTap !== (this._config.badge_action?.action ?? "more-info")) {
          if (badgeTap === "more-info") delete config.badge_action;
          else config.badge_action = { action: badgeTap };
        }
        if (config.badge_action?.action === "navigate" &&
            (badgeTap !== this._formData.badge_tap || value.badge_path !== this._formData.badge_path)) {
          config.badge_action = { ...config.badge_action, navigation_path: value.badge_path || "" };
        }
        if (config.contact !== old.contact) delete config.contact_battery;
        if (config.lock !== old.lock) {
          delete config.lock_battery;
          delete config.button;
          delete config.confirm;
        }
        if (!config.lock) {
          delete config.button;
          delete config.badge_action;
        }
        if (config.badge_action?.action !== "lock") delete config.badge_hold_action;
        // Choosing the lock first must give the same defaults as choosing the contact first.
        const newTarget = !this._config.contact && (!this._config.lock || config.contact) && !this._config.tap;
        let tap = newTarget ? defaultTap(config) : tapFor({ ...config, tap: value.tap || tapFor(this._config) });
        // A button-only setup is incomplete until the user picks a button.
        // Never save a pending choice as a native open command, even if the
        // lock later gains OPEN support. Keep the previous tap in the meantime.
        const sameDoor = config.lock === old.lock && config.contact === old.contact;
        const previousTap = tapFor(this._config);
        if (this._choosingButton && !sameDoor) tap = tapFor({ ...config, tap: previousTap });
        // A replacement lock must never inherit an old button or silently
        // change its opening command from a button press to lock.open.
        if (old.button && config.lock !== old.lock && tap === "open") tap = "contact";
        const missingOpener = tap === "open" && !config.button &&
          !canOpenDirectly(this._hass.states?.[config.lock]);
        this._choosingButton = missingOpener && sameDoor && !old.button && previousTap !== "open";
        if (this._choosingButton) tap = previousTap;
        else if (missingOpener && (old.button || !sameDoor)) tap = "contact";
        // A previous opt-out of confirmation belongs to that specific opener.
        if (tap === "open" && (tap !== previousTap || !sameDoor ||
            config.button !== old.button)) delete config.confirm;
        if (!sameDoor || config.button !== old.button || tap !== previousTap) {
          if (tap === defaultTap(config)) delete config.tap;
          else config.tap = tap;
        }
        this.setConfig(config);
        emit(this, "config-changed", { config: { ...this._config } });
      });
      this.append(this._form);
    }
    const form = this._form;
    const t = language(this._hass);
    // Let HA's ui_action selector display and reset its own default action.
    const data = { battery_badge: DEFAULTS.battery_badge, confirm: true, handle: DEFAULTS.handle, swing: DEFAULTS.swing,
      opening_mechanism: DEFAULTS.opening_mechanism,
      door_style: DEFAULTS.door_style, view: DEFAULTS.view, side_windows: DEFAULTS.side_windows,
      follow_sun: DEFAULTS.follow_sun, frosted: false, handle_style: DEFAULTS.handle_style, cylinder: false,
      ...this._config, tap: tapFor(this._config),
      badge_tap: this._config.badge_action?.action ?? "more-info",
      badge_path: this._config.badge_action?.navigation_path };
    // Show discovery only in the form. Its change handler compares against
    // this same snapshot, so unrelated edits never pin a detected entity.
    for (const name of BATTERY_FIELDS) {
      if (data[name] || data.battery_badge === "never") continue;
      const reading = batteryReading(this._hass, data, name.split("_")[0]);
      if (reading) data[name] = reading.id;
    }
    if (data.color === DEFAULTS.color) delete data.color;
    const wood = data.door_style === "wood";
    const colorName = wood ? "oak" : DEFAULTS.color;
    const defaultColor = wood ? OAK : this._hass.themes?.darkMode ? ANTHRACITE.dark : ANTHRACITE.light;
    const lock = data.lock ? this._hass.states?.[data.lock] : undefined;
    const code = needsCode(lock);
    const nativeOpen = canOpenDirectly(lock);
    const paired = !!data.contact && !!data.lock;
    const configured = !!data.contact || !!data.lock;
    const needsButton = paired && !code && !nativeOpen && !!lock &&
      lock.state !== "unavailable" && lock.state !== "unknown";
    const offerOpen = paired && !code && (!!data.button || nativeOpen || needsButton);
    if (!needsButton || data.button || data.lock !== form.data?.lock ||
        data.contact !== form.data?.contact) this._choosingButton = false;
    if (this._choosingButton) data.tap = "open";
    // Existing overrides stay editable during outages and even if Open is not selected.
    const showButton = paired && (!!data.button || (needsButton && data.tap === "open"));
    const unavailable = data.tap === "open" && !offerOpen;
    if (unavailable) data.tap = "";
    form.hass = this._hass;
    const lang = this._hass.language || this._hass.locale?.language || "en";
    const key = [lang, data.battery_badge, !!data.contact, data.tap, data.badge_tap, data.lock, defaultColor, data.view,
      data.side_windows === "none", !!data.button, nativeOpen,
      code, showButton, offerOpen].join("/");
    if (this._schemaKey !== key) {
      this._schemaKey = key;
      // The automation picker uses the config translations even on a dashboard.
      if (data.lock && this._translationLanguage !== lang) {
        this._translationLanguage = lang;
        this._hass.loadFragmentTranslation?.("config")?.catch(() => {});
      }
      const action = (name, field) => ({
        name, selector: { ui_action: { actions: INFO_ACTIONS, default_action: "more-info" } },
        context: { entity_id: field },
      });
      const select = (name, values, labels = {}, boxes = false) => ({
        name, required: true, selector: { select: {
          ...(boxes ? { mode: "box", box_max_columns: name === "handle_style" ? 1 : 2 } : { mode: "dropdown" }),
          options: values.map(value => ({
            value, label: labels[value] || t[value + "Info"] || t[value],
            ...(boxes && OPTION_IMAGES[name] ? { image: OPTION_IMAGES[name][value] } : {}),
          })),
        } },
      });
      const boxes = (name, values, labels) => select(name, values, labels, true);
      // YAML stores motion relative to the viewer. Keep inward first in both views.
      const swings = data.view === "outside" ? ["away", "toward"] : ["toward", "away"];
      const taps = [];
      if (offerOpen) taps.push("open");
      if (data.contact) taps.push("contact");
      if (data.lock) taps.push("lock");
      taps.push("none");
      const entity = (name, required) => ({
        name, required, selector: { entity: { filter: { domain: DOMAINS[name] } } },
      });
      const actions = [select("tap", taps)];
      if (showButton) actions.push(entity("button", !data.button));
      if (data.tap === "open" && (nativeOpen || data.button)) {
        actions.push({ name: "confirm", selector: { boolean: {} } });
      }
      if (data.contact) actions.push(action("open_action", "contact"));
      actions.push(action("hold_action", data.contact ? "contact" : "lock"));
      if (data.lock) {
        const choices = ["more-info", "navigate", "none"];
        if (paired && (!code || data.badge_tap === "lock")) choices.splice(1, 0, "lock");
        actions.push(select("badge_tap", choices, { lock: t.lockDoor }));
        if (data.badge_tap === "navigate") {
          actions.push({ name: "badge_path", selector: { navigation: { entity_id: data.lock } } });
        }
        if (data.badge_tap === "lock") actions.push(action("badge_hold_action", "lock"));
      }
      // Match the Map card's intro. The selector supplies the secondary color and
      // its own label margin, so only add the space before the condition controls.
      const conditionLabel = document.createElement("span");
      conditionLabel.textContent = t.neutral_conditions;
      conditionLabel.style.display = "block";
      conditionLabel.style.fontWeight = "var(--ha-font-weight-normal)";
      conditionLabel.style.paddingBlockEnd = "var(--ha-space-3)";
      form.computeLabel = field => {
        if (field.name === "neutral_conditions") return conditionLabel;
        return field.name === "tap" && !data.contact ? t.tapDoor : t[field.name] || field.name;
      };
      form.computeHelper = field => {
        if (field.name === "badge_tap" && data.badge_tap === "lock" && code) return t.lockCode;
        if (field.name === "tap" && unavailable) return code ? t.code : t.noButton;
        if (field.name === "button") {
          if (code) return t.code;
          if (nativeOpen) return t.override;
          return data.button ? "" : t.needsButton;
        }
        if (field.name === "contact" && !data.contact && data.lock) return t.contactHelp;
        if (field.name === "lock" && paired && code) return t.code;
        return "";
      };
      form.schema = [
        entity("contact", !paired && !!data.contact), entity("lock", !paired && !!data.lock),
        { type: "expandable", visible: configured, name: "appearance", icon: "mdi:palette", flatten: true,
          schema: [
            boxes("door_style", STYLES),
            { name: "color", selector: { ui_color: {
              default_color: colorName,
              extra_options: [{ value: colorName, label: t[colorName], display_color: defaultColor }],
            } } },
            boxes("view", ["inside", "outside"]),
            { ...boxes("opening_mechanism", MECHANISMS), visible: !!data.contact },
            { ...boxes("swing", swings, { [swings[0]]: t.inward, [swings[1]]: t.outward }),
              visible: !!data.contact },
            boxes("side_windows", WINDOWS, { none: t.noWindows }),
            { name: "frosted", visible: data.side_windows !== "none", selector: { boolean: {} } },
            boxes("handle_style", HANDLES), boxes("handle", ["left", "right"]),
            { name: "cylinder", selector: { boolean: {} } },
            { name: "follow_sun", selector: { boolean: {} } },
          ] },
        { type: "expandable", visible: configured, name: "interactions", icon: "mdi:gesture-tap",
          flatten: true, schema: actions },
        { type: "expandable", visible: configured, name: "batteries", icon: "mdi:battery",
          flatten: true, schema: [
            select("battery_badge", BATTERY_MODES),
            ...BATTERY_FIELDS.map(name => ({
              name, visible: data.battery_badge !== "never" && !!data[name.split("_")[0]],
              selector: { entity: { filter: [
                { domain: "sensor", device_class: "battery", unit_of_measurement: "%" },
                { domain: "binary_sensor", device_class: "battery" },
              ] } },
            })),
          ] },
        { type: "expandable", visible: !!data.lock, name: "lock_badge", icon: "mdi:lock",
          flatten: true, schema: [{ name: "neutral_conditions", selector: { condition: {} } }] },
      ];
    }
    if (this._last !== this._config || form.data?.tap !== data.tap ||
        BATTERY_FIELDS.some(name => form.data?.[name] !== data[name])) {
      this._formData = form.data = data;
      this._last = this._config;
    }
    for (const update of this._pickers) update();
  }
}

// Match HA's cover viewBox. Only the door assembly uses inset coordinates.
const doorInset = "translate(10 10) scale(.9)";
const grass = Array.from({ length: 20 }, (_, i) =>
  "q4.5 -" + (i % 3 === 1 ? 6 : 4) + " 9 0").join("");
// Dimensions in mm for a 2 m leaf. KFV BS 3700, E92, installation drawing
// p. 17. The cylinder is referenced to the spindle, even for a
// fixed pull. These are illustrative hardware dimensions, not sensor data.
const mm = length => length * 190 / 2000;
const spindle = 200 - mm(1050);
const keyHeight = spindle + mm(92);
const paneLeft = "M14 10H39V190H14Q10 190 10 186V14Q10 10 14 10Z";
const paneRight = "M161 10H186Q190 10 190 14V186Q190 190 186 190H161Z";
// Glazed styles specify their cutouts in door coordinates. All panes share
// one clip so the scenery and tint stay continuous across dividers.
const doorPanes = {
  glass: [[19,21,87,188]],
};
const skyLayers = ["sky","warm","cool"].map(id =>
  '<rect x="10" y="10" width="180" height="180" fill="url(#' + id + ')"/>').join("");
const boards = ["var(--leaf)", "color-mix(in srgb,var(--leaf) 95.5%,white)",
  "color-mix(in srgb,var(--leaf) 96.5%,#101722)", "color-mix(in srgb,var(--leaf) 97.5%,white)",
  "var(--leaf)", "color-mix(in srgb,var(--leaf) 94.5%,white)"];
const pullTop = keyHeight - mm(560);
const scene = `
<svg viewBox="0 0 200 200" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="sky" x2="0" y2="1">
      <stop stop-color="var(--sky-top)"/><stop offset="1" stop-color="var(--sky-bottom)"/>
    </linearGradient>
    <radialGradient id="warm" cx="22%" cy="14%" r="58%">
      <stop stop-color="var(--warm)" stop-opacity=".55"/>
      <stop offset="1" stop-color="var(--warm)" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="cool" cx="82%" cy="92%" r="62%">
      <stop stop-color="var(--cool)" stop-opacity=".45"/>
      <stop offset="1" stop-color="var(--cool)" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="grass" x2="0" y2="1">
      <stop stop-color="var(--grass-top)"/><stop offset="1" stop-color="var(--grass-bottom)"/>
    </linearGradient>
    <linearGradient id="tint" x2="0" y2="1">
      <stop stop-color="var(--tint-top)"/><stop offset=".5" stop-color="var(--tint-mid)"/>
      <stop offset="1" stop-color="var(--tint-bottom)"/>
    </linearGradient>
    <linearGradient id="haze" x2="0" y2="1">
      <stop stop-color="var(--haze-top)"/><stop offset="1" stop-color="var(--haze-bottom)"/>
    </linearGradient>
    <filter id="blur" x="-30%" y="-30%" width="160%" height="160%" color-interpolation-filters="sRGB">
      <feGaussianBlur stdDeviation="7"/>
    </filter>
    <rect id="glazing" x="10" y="10" width="180" height="180" fill="url(#tint)"/>
    <g id="landscape">
      ${skyLayers}
      <path d="M10 190V170${grass}V190Z" fill="url(#grass)" clip-path="url(#lawn)"/>
    </g>
    <g id="garden">
      <use href="#landscape"/>
      <g id="threshold"><path d="M52 168.22H138L148 190H52Z" fill="var(--floor)"/></g>
    </g>
    <g id="hallway">
      <rect x="10" y="10" width="180" height="180" fill="var(--wall)"/>
      <path d="M10 161H190V190H10Z" fill="var(--floor)"/>
    </g>
    <clipPath id="glass-clip"><path id="glass-cut"/></clipPath>
    <clipPath id="opening"><path id="opening-cut" d="M47 10H153V200H47Z"/></clipPath>
    <clipPath id="lawn"><path id="lawn-cut" d="M10 160H53V168.22H135V160H190V190H10Z"/></clipPath>
    <clipPath id="opening-clip"><rect id="inner" y="10" height="180" rx="12"/></clipPath>
    <clipPath id="leaf-clip"><path id="leaf-limit" d="M0 0H200V189H0Z"/></clipPath>
    <clipPath id="panes"><path id="pane-cut"/></clipPath>
  </defs>
  <rect id="frame" height="200" rx="22" fill="var(--frame)"/>
  <g clip-path="url(#opening-clip)">
    <rect x="10" y="10" width="180" height="180" fill="var(--leaf)"/>
    <g id="windows" clip-path="url(#panes)">
      <use id="sidelights" href="#garden"/>
      <use href="#glazing"/>
      <rect id="frost" x="10" y="10" width="180" height="180" fill="url(#haze)"/>
    </g>
    <use id="opening-view" href="#garden" clip-path="url(#opening)"/>
    <g id="jamb-position">
      <path id="jamb" transform="${doorInset}" d="M47 9.6H153.5V200H150.4V10.85H47Z" fill="var(--leaf)"/>
    </g>
  </g>
  <rect id="border" class="opening-edge" x="9.5" y="9.5" width="181" height="181" rx="12.5"
    fill="none" stroke="var(--frame)" stroke-width="3"/>
  <g clip-path="url(#leaf-clip)">
    <g id="assembly">
      <g transform="${doorInset}">
        <path id="edge" fill="var(--edge)"/>
        <path id="face" class="seam" fill="var(--leaf)" stroke="var(--seam,#22292f)" stroke-width="1.3"/>
      </g>
    </g>
    <path id="classic" class="seam" fill="none" stroke="var(--panel-line)" stroke-width=".9"/>
    <g id="wood">
      ${boards.map((fill,i) => `<path id="board-${i}" fill="${fill}"/>`).join("")}
      <path id="seams" class="seam" stroke="var(--panel-line)" stroke-width=".86" fill="none"/>
    </g>
    <g id="glass">
      <g clip-path="url(#glass-clip)">
        <use id="pane" href="#garden"/>
        <use href="#glazing"/>
      </g>
    </g>
    <g id="fittings">
      <g transform="${doorInset}">
        <g id="pull">
          <g id="rail">
            <rect id="grip" class="metal" x="${-mm(15)}" y="${pullTop}" width="${mm(30)}" height="${mm(1000)}" rx=".3"/>
            <rect class="highlight" x="${-mm(15)}" y="${pullTop}" width="${mm(30)}" height="${mm(1000)}" rx=".3"/>
          </g>
        </g>
        <g id="hardware">
          <g id="rose">
            <circle class="metal" cy="${spindle}" r="${mm(26)}"/>
            <g id="lever" stroke-linecap="round" fill="none">
              <path id="arm" stroke="#17263459" stroke-width="${mm(20)+.7}"/>
              <path id="lever-grip" stroke="var(--steel)" stroke-width="${mm(20)}"/>
              <path id="lever-highlight" stroke="var(--steel)" stroke-width="1.7" vector-effect="non-scaling-stroke"/>
            </g>
            <g id="knob">
              <circle class="metal" cy="${spindle}" r="${mm(25)}"/>
              <circle class="highlight" cy="${spindle}" r="${mm(25)}"/>
            </g>
          </g>
          <g id="cylinder" transform="translate(0 ${keyHeight})">
            <circle class="metal" r="${mm(26)}"/>
            <circle cy="-.52" r="1.02" fill="#263039"/>
            <rect x="-.58" y="-.5" width="1.16" height="2.1" rx=".22" fill="#263039"/>
          </g>
        </g>
      </g>
    </g>
  </g>
</svg>`;

// Fraction of the leaf width measured from the edge opposite the handle.
const PIVOT_INSET = 0.20;
const OPEN_ANGLE = 32 * Math.PI / 180;

// Both views use the same physical angle. A longer viewing distance keeps
// the approaching corners close to the frame at dashboard scale.
function positionDoor(parts, fraction, config) {
  const { swing, handle_style: handle, cylinder, door_style: style } = config;
  const away = swing === "away";
  const pivot = config.opening_mechanism === "pivot";
  const angle = fraction * OPEN_ANGLE * (away ? -1 : 1);
  const pivotOffset = pivot && fraction > 0 ? 106 * PIVOT_INSET : 0;
  const c = Math.cos(angle), s = Math.sin(angle);
  const distance = away ? 1100 : 2600, eye = away ? 85 : 105;
  const point = (u, y, z = 0) => {
    const radius = u - pivotOffset;
    const scale = distance / (distance - radius * s - z * c);
    return [100 + (pivotOffset - 53 + radius * c - z * s) * scale, eye + (y - eye) * scale];
  };
  // Keep the illustrated hardware level and the same size throughout a swing.
  const mount = (u, y, z = 0) => [point(u, y, z)[0], y];
  const top = point(106, 10), bottom = point(106, 200);
  const back = away ? bottom : point(106, 200, -6);
  const receding = away && fraction > 0;
  const start = pivotOffset ? "M" + point(0,200) + "L" + point(0,10) : "M47 200V10";
  parts.face.setAttribute("d", start + "L" + top + "L" + bottom + (receding ? "Z" : ""));
  parts.edge.setAttribute("d", away || fraction === 0 ? "" : "M" + top + "L" + point(106,10,-6) + "L" + back + "L" + bottom + "Z");
  const project = (u, y) => {
    const [x, v] = point(u,y);
    return [config.mid + (config.handle === "left" ? -.9 : .9)*(x-100), 10+.9*v];
  };
  // The inside edge of the frame is at y=189. Only the approaching leaf
  // can extend over it. Project the sill line around the same fixed axis.
  let limit = "M0 0H200V189H0Z";
  if (!away && fraction > 0) {
    const sill = (189 - 10) / .9;
    const [axis] = project(pivotOffset, sill);
    const [x, y] = project(106, sill);
    const slope = (y - 189) / (x - axis);
    limit = "M0 0H200V" + (189 + slope*(200-axis)) + "L0," + (189 - slope*axis) + "Z";
  }
  parts["leaf-limit"].setAttribute("d", limit);
  const panes = doorPanes[style];
  if (panes || style === "classic" || style === "wood") {
    // The view through the projected cutouts stays fixed in the world.
    const quad = (a,b,x,y) => "M" + project(a,b) + "L" + project(x,b) +
      "L" + project(x,y) + "L" + project(a,y) + "Z";
    if (style === "classic") {
      const stile = handle === "pull" ? 23 : 15;
      let panels = "";
      for (const x of [stile,56]) {
        for (const [top,bottom] of [[20,53],[60,139],[146,190]]) {
          panels += quad(x,top,x+50-stile,bottom);
        }
      }
      parts.classic.setAttribute("d", panels);
    } else if (style === "wood") {
      const width = 106 / boards.length;
      let seams = "";
      for (let i=0; i<boards.length; i++) {
        const x = i * width;
        parts["board-"+i].setAttribute("d", quad(x,10,x+width,200));
        if (i) seams += "M" + project(x,10) + "L" + project(x,200);
      }
      parts.seams.setAttribute("d", seams);
    }
    if (panes) {
      parts["glass-cut"].setAttribute("d", panes.map(bounds => quad(...bounds)).join(""));
    }
  }
  const narrowStile = style === "glass";
  const lockAxis = 106 - mm(narrowStile ? 55 : 65);
  if (handle === "pull") {
    const rail = lockAxis - mm(narrowStile ? 85 : 100);
    const depth = mm(narrowStile ? 20 : 30);
    parts.rail.setAttribute("transform", "translate(" + mount(rail,spindle,depth)[0] + " 0)");
    if (!cylinder) return;
  }
  const axis = mount(lockAxis,spindle)[0];
  parts.hardware.setAttribute("transform", "translate(" + axis + " 0)");
  if (handle === "lever") {
    // The two round caps add 20 mm to the 115 mm centreline.
    const tip = mount(lockAxis - mm(115),spindle)[0] - axis;
    const d = "M0," + spindle + "H" + tip;
    for (const id of ["arm","lever-grip","lever-highlight"]) parts[id].setAttribute("d", d);
  } else if (handle === "knob") {
    const offset = mount(lockAxis,spindle,mm(10))[0] - axis;
    parts.knob.setAttribute("transform", "translate(" + offset + " 0)");
  }
}

// Match HA frontend 20261125.7, state-control/cover/spring.ts (PercentSpring).
// The cover's internal class isn't a custom-card API. Integrate the same
// critically damped system in percent units, keeping momentum on reversal.
function stepDoor(motion, target, elapsedMs) {
  const goal = 100 * target;
  if (Math.abs(goal - motion.position) < .05 && Math.abs(motion.velocity) < .5) {
    motion.position = goal;
    motion.velocity = 0;
    return false;
  }
  let remaining = Math.min(elapsedMs, 100) / 1000;
  while (remaining > 0) {
    const dt = Math.min(remaining, .016);
    const acceleration = 49 * (goal - motion.position) - 14 * motion.velocity;
    motion.velocity += acceleration * dt;
    motion.position += motion.velocity * dt;
    if (motion.position < 0 || motion.position > 100) {
      motion.position = Math.max(0, Math.min(100, motion.position));
      motion.velocity = 0;
    }
    remaining -= dt;
  }
  return true;
}

function applyAppearance(picture, parts, cfg) {
  const woodDefault = cfg.door_style === "wood" && cfg.color === DEFAULTS.color;
  const custom = woodDefault || cfg.color !== DEFAULTS.color;
  picture.classList.toggle("custom-color", custom);
  const outside = cfg.view === "outside";
  picture.classList.toggle("outside", outside);
  picture.style.removeProperty("--panel-line");
  if (custom) {
    const color = woodDefault ? OAK : cfg.color;
    picture.style.setProperty("--door-color", color.startsWith("#") ? color :
      "var(--" + color + "-color, " + color + ")");
    if (color.startsWith("#")) {
      const hex = color.length === 4 ? color.slice(1).replace(/./g,"$&$&") : color.slice(1);
      const [r,g,b] = hex.match(/../g).map(c => parseInt(c,16));
      const luma = .2126*r + .7152*g + .0722*b;
      picture.style.setProperty("--panel-line", luma < 50 ?
        "color-mix(in srgb,var(--leaf) 90%,white)" :
        "color-mix(in srgb,var(--leaf),#101722 " + Math.min(34,3600/(luma-24)) + "%)");
    }
  } else picture.style.removeProperty("--door-color");

  const left = ["both","left"].includes(cfg.side_windows);
  const right = ["both","right"].includes(cfg.side_windows);
  const frost = cfg.frosted && (left || right);
  for (const [id, visible] of Object.entries({
    pull: cfg.handle_style === "pull", rose: cfg.handle_style !== "pull",
    lever: cfg.handle_style === "lever", knob: cfg.handle_style === "knob",
    cylinder: cfg.cylinder, classic: cfg.door_style === "classic",
    wood: cfg.door_style === "wood", glass: !!doorPanes[cfg.door_style],
    windows: left || right, frost,
  })) parts[id].toggleAttribute("hidden", !visible);
  // The view stays fixed as the door moves. Only the glass adds a tint.
  const background = outside ? "#hallway" : "#garden";
  parts["opening-view"].setAttribute("href", background);
  parts.pane.setAttribute("href", background);
  // Exclude the central path from the blur kernel behind the side frames.
  parts.sidelights.setAttribute("href", frost && !outside ? "#landscape" : background);
  if (frost) parts.sidelights.setAttribute("filter","url(#blur)");
  else parts.sidelights.removeAttribute("filter");

  // Measure both frame anchors in picture units so they also work inside the buttons.
  const mid = cfg.mid = 100 + (Number(left) - Number(right))*19.8;
  const start = mid - (left ? 90 : 56.7);
  const end = mid + (right ? 90 : 56.7);
  for (const [id, overlap] of [["inner",0],["border",.5],["frame",10]]) {
    parts[id].setAttribute("x", start - overlap);
    parts[id].setAttribute("width", end - start + 2*overlap);
  }
  picture.style.setProperty("--badge-position", ((end-2)/2) + "cqi");
  parts.batteryTarget.style.setProperty("--badge-position", ((start+2)/2) + "cqi");
  const inset = "translate(" + (mid-90) + " 10) scale(.9)";
  parts["pane-cut"].setAttribute("d", (left ? paneLeft : "") + (right ? paneRight : ""));
  for (const id of ["pane-cut","opening-cut"]) parts[id].setAttribute("transform",inset);
  const mirror = cfg.handle === "left";
  for (const id of ["jamb-position","assembly","fittings","threshold","lawn-cut"]) {
    if (!mirror && mid === 100) parts[id].removeAttribute("transform");
    else parts[id].setAttribute("transform", mirror ?
      "translate(" + (mid+100) + " 0) scale(-1 1)" : "translate(" + (mid-100) + " 0)");
  }
}

const artworkStyles = `
  .picture {
    --frame:color-mix(in srgb, var(--disabled-color) 20%,
      var(--ha-dialog-surface-background, var(--card-background-color)));
    --leaf:${ANTHRACITE.light}; --steel:#d7dce0; --edge:#252d33;
    /* HA cover fabric and fabric edge. The lighter shade is always the wall. */
    --wall:#e1e1e1; --floor:#bdbdbd;
    /* HA cover slot tint, with stripe/slot or fabric edge/metal for frost. */
    --tint-top:#cfe8fb12; --tint-mid:#cfe8fb14; --tint-bottom:#cfe8fb25;
    --haze-top:#ffffff73; --haze-bottom:#cfe8fb8f;
    --panel-line:color-mix(in srgb,var(--leaf) 66%,#101722);
    --sky-top:#9ed3f6; --sky-bottom:#3f97e6; --warm:#fff; --cool:#2b86d9;
    --grass-top:#a8d49a; --grass-bottom:#7fb071 }
  .dark .picture { --leaf:${ANTHRACITE.dark}; --steel:#c5ccd2; --edge:#2b323a }
  .night .picture {
    --wall:#858e99; --floor:#5a6069;
    --tint-top:#3b5f9614; --tint-mid:#3b5f961c; --tint-bottom:#3b5f9626;
    --haze-top:#858e9966; --haze-bottom:#9aa5b074;
    --sky-top:#1a2140; --sky-bottom:#2c5490; --warm:#3e59a6; --cool:#0a1733;
    --grass-top:#3f6b45; --grass-bottom:#2b4a31 }
  .picture.custom-color, .dark .picture.custom-color {
    --leaf:var(--door-color); --edge:color-mix(in srgb,var(--leaf) 68%,black);
    --seam:color-mix(in srgb,var(--leaf) 50%,#18202a);
    --panel-line:color-mix(in srgb,var(--leaf) 76%,#101722) }
  /* Only tint opacity changes with viewing side. */
  .picture.outside {
    --tint-top:#cfe8fb58; --tint-mid:#cfe8fb38; --tint-bottom:#cfe8fb26 }
  .night .picture.outside {
    --tint-top:#3b5f961c; --tint-mid:#3b5f9619; --tint-bottom:#3b5f9612 }
  /* Match HA's faint cover seams without making the door itself translucent. */
  .seam { stroke-opacity:.5 }
  .metal { fill:var(--steel); stroke:#172634; stroke-opacity:.35; stroke-width:1.15;
    paint-order:stroke; vector-effect:non-scaling-stroke }
  .highlight { fill:none; stroke:var(--steel); stroke-width:.4; vector-effect:non-scaling-stroke }
`;

const template = document.createElement("template");
template.innerHTML = `
<style>
  :host { display:block }
  ha-card { overflow:clip; container:door-card / inline-size }
  .card-content { pointer-events:none }
  .surface { display:flex; justify-content:center; align-items:center }
  /* Match ha-state-control-cover. Let the graphic size an automatic row. */
  .picture { position:relative; flex:none; width:clamp(200px,45vh,300px); max-width:100%;
    aspect-ratio:1; container-type:inline-size; }
  ${artworkStyles}
  /* Only an explicit Sections row count gives us a definite height. */
  :host([fixed-rows]), :host([fixed-rows]) ha-card, :host([fixed-rows]) .card-content,
  :host([fixed-rows]) .surface { height:100%; box-sizing:border-box }
  :host([fixed-rows]) ha-card, :host([fixed-rows]) .surface { container-type:size }
  :host([fixed-rows]) .picture { max-width:min(100%,100cqh) }
  svg { display:block; width:100%; height:100%; overflow:visible }
  #door { position:absolute; inset:0; touch-action:manipulation; user-select:none;
    -webkit-user-select:none; border-radius:inherit }
  #door[tabindex] { cursor:pointer }
  #door:focus-visible { outline:var(--ha-border-width-md) solid var(--primary-color); outline-offset:calc(-1 * var(--ha-border-width-md)) }
  /* A disabled badge must never pass its tap through to the unlatch action. */
  .badge-target { pointer-events:auto; position:absolute; display:flex;
    --badge-x:var(--badge-position,94cqi); --badge-y:7cqi;
    left:var(--badge-x); top:var(--badge-y); transform:translate(-50%,-50%) }
  /* Scale both visible badges with the picture independently of the tap targets. */
  /* Let the browser resolve both theme colors, including nested variables. */
  .picture { --badge-dark:var(--ha-color-neutral-05,#141414); --badge-light:var(--ha-color-neutral-95,#f3f3f3) }
  #badgePalette { color:var(--badge-dark); background:var(--badge-light) }
  .door-badge { display:grid; place-items:center; box-sizing:border-box; border-radius:50%;
    --badge-min-size:var(--ha-space-7);
    width:clamp(var(--badge-min-size),17cqi,var(--ha-space-12)); aspect-ratio:1;
    background:var(--status); color:var(--badge-dark);
    border:clamp(var(--ha-border-width-sm),1.5cqi,var(--ha-border-width-md)) solid var(--ha-card-background,var(--card-background-color));
    container-type:inline-size; line-height:0 }
  .door-badge.light-icon { color:var(--badge-light) }
  /* Match the HA tile icon ratio using the circle inside the border. */
  .door-badge ha-state-icon { --mdc-icon-size:calc(100cqi * 2 / 3) }
  /* Keep the door visible in narrow cards and single rows. */
  @container door-card (width < 8.25rem) or (height < 5rem) {
    .card-content { padding:var(--ha-space-1) }
    /* Keep each native button in its half. Offset only the circle back to
       the frame, leaving room for its minimum size at rounded corners. */
    .badge-target {
      --half:calc(var(--ha-icon-button-size,48px) / 2);
      --inset:calc(var(--half) - var(--ha-space-1));
      --target-x:clamp(50cqi + var(--half),var(--badge-x),100cqi - var(--inset));
      --target-y:max(var(--inset),var(--badge-y));
      left:var(--target-x); top:var(--target-y)
    }
    #batteryTarget { --target-x:clamp(var(--inset),var(--badge-x),50cqi - var(--half)) }
    .door-badge {
      --badge-min-size:var(--ha-space-4);
      --limit:calc(var(--half) - max(50%,var(--ha-space-2) + var(--ha-border-width-md)));
      transform:translate(
        clamp(-1 * var(--limit),var(--badge-x) - var(--target-x),var(--limit)),
        max(-1 * var(--limit),var(--badge-y) - var(--target-y)))
    }
  }
  /* Size the native buttons against the picture, including on wide one-row
     cards. Each corner has half the square plus one spacing unit. */
  @container (width < 6.5rem) {
    .badge-target {
      --ha-icon-button-size:min(var(--ha-space-11),calc(50cqi + var(--ha-space-1)));
      --ha-icon-button-padding-inline:0;
    }
  }
  .unknown svg { opacity:.4 }
  [hidden] { display:none !important }
</style>
<hui-warning id="entityWarning" hidden></hui-warning>
<ha-card>
  <div id="door" role="button"><ha-ripple></ha-ripple></div>
  <div class="card-content"><div class="surface"><div class="picture">
    ${scene}
    <span id="badgePalette" hidden></span>
    <div class="badge-target"><ha-icon-button><span id="badge" class="door-badge"><ha-state-icon aria-hidden="true"></ha-state-icon></span></ha-icon-button></div>
    <div id="batteryTarget" class="badge-target" hidden><ha-icon-button><span id="batteryBadge" class="door-badge"><ha-state-icon aria-hidden="true"></ha-state-icon></span></ha-icon-button></div>
  </div></div></div>
  <ha-alert id="setup" alert-type="info" hidden></ha-alert>
</ha-card>`;

const WARNING_DELAY = 3000;
const REQUEST_WINDOW = 60000;
const PRESS_COOLDOWN = 5000;
const MOVING = new Set(["locking", "unlocking", "opening"]);
const CONFIRMED = new Set(["locked", "unlocked"]);
const activePresses = new WeakMap();
const pressChanges = new EventTarget();

// Relative luminance of a computed sRGB color, including the WCAG contrast
// offset so we can compare the two ratios directly.
function contrastValue(color) {
  const rgb = /^rgb\((\d+),\s*(\d+),\s*(\d+)\)$/.exec(color);
  if (!rgb) return NaN;
  const linear = channel => {
    const v = channel / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.05 + 0.2126 * linear(rgb[1]) + 0.7152 * linear(rgb[2]) + 0.0722 * linear(rgb[3]);
}

function updateBadgeContrast({ badgePalette, badge, batteryBadge }) {
  const visible = [badge, batteryBadge].filter(el => !el.closest(".badge-target").hidden);
  if (!visible.length) return;
  const palette = getComputedStyle(badgePalette);
  const dark = contrastValue(palette.color), light = contrastValue(palette.backgroundColor);
  const backgrounds = visible.map(el => contrastValue(getComputedStyle(el).backgroundColor));
  visible.forEach((el, i) => {
    const contrast = value => Math.max(value, backgrounds[i]) / Math.min(value, backgrounds[i]);
    el.classList.toggle("light-icon", contrast(light) > contrast(dark));
  });
}

// Match Core's lock/icons.json without waiting for frontend/get_icons on reconnect.
function lockIcon(state, override) {
  if (state === "unknown" || state === "unavailable") return "mdi:lock-question";
  if (override) return override;
  if (state === "locked") return "mdi:lock";
  if (state === "unlocked" || state === "open") return "mdi:lock-open-variant";
  if (MOVING.has(state)) return "mdi:lock-clock";
  if (state === "jammed") return "mdi:lock-alert";
  return "mdi:lock-question";
}

function lockColor(lock) {
  if (!CONFIRMED.has(lock) && !MOVING.has(lock) && lock !== "jammed" && lock !== "open") {
    return "var(--state-unavailable-color)";
  }
  const active = lock === "locked" ? "inactive" : "active";
  return `var(--state-lock-${lock}-color, var(--state-lock-${active}-color, var(--state-${active}-color)))`;
}

function connected(hass) {
  return !!hass && hass.connected !== false && hass.connection?.connected !== false;
}

// Core treats an empty AND as true, including while editing a new group.
// Require a populated rule before allowing the unlocked color to change.
function populatedConditions(rows) {
  if (!Array.isArray(rows)) return false;
  const active = rows.filter(row => row?.enabled !== false);
  return active.length > 0 && active.every(row => {
    if (!row) return false;
    if (!["and", "or", "not"].includes(row.condition)) return true;
    return populatedConditions(Array.isArray(row.conditions) ? row.conditions : [row.conditions]);
  });
}

function hasInfoAction(action, id) {
  return action.action === "more-info" ? !!(action.entity || id) :
    action.action === "navigate" && !!action.navigation_path;
}

function readState(hass, config) {
  const online = connected(hass);
  const state = id => hass.states?.[id]?.state ?? "unavailable";
  const contact = config.contact ? state(config.contact) : undefined;
  const lock = state(config.lock);
  // A stateless button is "unknown" until its first press.
  const button = state(config.button);
  const known = contact === "on" || contact === "off";
  const lockObj = config.lock ? hass.states?.[config.lock] : undefined;
  const primary = config.contact || config.lock;
  const missing = !!primary && !hass.states?.[primary];
  const icon = lockIcon(lock, hass.entities?.[config.lock]?.icon || lockObj?.attributes?.icon);
  // Choose by configuration, never by availability. No automatic retry.
  const protectedLock = config.tap === "open" && needsCode(lockObj);
  const available = config.tap === "open" && !protectedLock &&
    (config.button ? button !== "unavailable" : canOpenDirectly(lockObj));
  const canPress = online && contact === "off" && CONFIRMED.has(lock) && available;
  const canLock = online && !!config.contact && !!config.lock && contact === "off" &&
    lock === "unlocked" && config.badge_action.action === "lock";
  return { contact, lock, lockObj, icon, missing, button, known, online, canPress, protectedLock, canLock };
}

class NativeDoorCard extends HTMLElement {
  static getConfigElement() { return document.createElement(EDITOR); }
  static getStubConfig(hass, unused, used) {
    // Respect explicit empty lists from HA. Only scan states if neither list was supplied.
    const first = unused ?? (used === undefined ? Object.keys(hass?.states ?? {}) : []);
    return pickerExample(hass, first) ?? pickerExample(hass, used ?? []) ?? {};
  }
  getGridOptions() { return { columns: 6, rows: "auto", min_columns: 2, min_rows: 1 }; }
  getCardSize() { return Math.ceil(this.getBoundingClientRect().height / 50) || 4; }
  set layout(value) { this._layout = value; this._syncRows(); }
  get layout() { return this._layout; }
  _syncRows() {
    const rows = this._config?.grid_options?.rows ?? this._config?.layout_options?.grid_rows;
    this.toggleAttribute("fixed-rows", this.layout === "grid" && Number.isFinite(rows) && rows > 0);
  }
  set preview(value) { this._preview = !!value; this._render(); }
  get preview() { return this._preview; }
  set editMode(value) { this._editMode = !!value; this._render(); }
  get editMode() { return this._editMode; }

  constructor() {
    super();
    const root = this.attachShadow({ mode: "open" });
    root.append(template.content.cloneNode(true));
    this._parts = Object.fromEntries([...root.querySelectorAll("[id]")].map(el => [el.id, el]));
    this._card = root.querySelector("ha-card");
    this._refresh = () => this._render();
    this._batteryButton = this._parts.batteryTarget.querySelector("ha-icon-button");
    this._batteryButton.ariaHasPopup = "dialog";
    this._batteryButton.addEventListener("click", event => {
      event.stopPropagation();
      this._showBatteries();
    });
    this._button = root.querySelector("ha-icon-button");
    this._button.addEventListener("click", event => event.stopPropagation());
    this._button.addEventListener("keydown", event => {
      if (event.repeat) event.stopImmediatePropagation();
    });
    this._button.addEventListener("action", event => {
      event.stopPropagation();
      if (!this._interactive() || !this._config.lock) return;
      const direct = this._config.badge_action.action === "lock";
      if (event.detail.action === "hold") {
        if (direct) this._info("badge_hold_action", "lock");
        return;
      }
      if (event.detail.action !== "tap") return;
      if (!direct) return this._info("badge_action", "lock");
      void this._command("lock");
    });
    this._parts.door.addEventListener("action", event => {
      event.stopPropagation();
      if (!this._interactive()) return;
      if (event.detail.action === "hold") this._info("hold_action", this._config.contact ? "contact" : "lock");
      if (event.detail.action === "tap") this._tap();
    });
    this.addEventListener("ll-custom", event => {
      // HA returns the very same fire-dom-event action only after confirmation.
      if (!this._pending || event.detail !== this._pending.action) return;
      event.stopPropagation();
      const request = this._pending;
      this._pending = undefined;
      if (!this._interactive()) return;
      if (performance.now() - request.at > REQUEST_WINDOW || request.stale ||
          request.connection !== this._hass.connection || request.user !== this._hass.user?.id) {
        this._toast(language(this._hass).changed);
        return;
      }
      void this._command("open");
    });
    this._parts.door.addEventListener("keydown", event => {
      if (event.repeat) event.stopImmediatePropagation();
    });
  }

  setConfig(config) {
    this._closeBatteries();
    this._pending = undefined;
    this._config = undefined;
    cancelAnimationFrame(this._animation);
    this._clearWarning();
    const normalized = normalizeConfig(config);
    const cfg = { ...DEFAULTS, ...normalized, tap: normalized.tap ?? defaultTap(normalized) };
    try {
      validate(cfg);
    } catch (error) {
      this._stopBadgeWatch();
      throw error;
    }
    const conditions = cfg.neutral_conditions;
    this._badgeRule = cfg.lock && populatedConditions(conditions)
      ? JSON.stringify([cfg.lock, conditions]) : undefined;
    cfg.tap = tapFor(cfg);
    this._config = cfg;
    if (!cfg.follow_sun) this._night = undefined;
    this._parts.setup.hidden = !!(cfg.contact || cfg.lock);
    this._button.parentElement.hidden = !cfg.lock;
    applyAppearance(this.shadowRoot.querySelector(".picture"), this._parts, cfg);
    this._motion = undefined;
    this._syncRows();
    this._display = undefined;
    this._last = undefined;
    this._render();
  }
  set hass(value) {
    if (!value || this._hass?.connection !== value.connection || this._hass?.user?.id !== value.user?.id) {
      this._closeBatteries();
    }
    if (this._hass?.user?.id !== value?.user?.id) {
      this._display = undefined;
      this._night = undefined;
      this._last = undefined;
      this._clearWarning();
    }
    if (!value) {
      this._stopBadgeWatch();
      this._parts.batteryTarget.hidden = true;
      this._batteryKey = undefined;
    }
    if (!connected(value) || (this._pending && (this._pending.connection !== value?.connection ||
        this._pending.user !== value?.user?.id))) {
      this._pending = undefined;
    }
    this._hass = value;
    this._render();
  }
  connectedCallback() {
    pressChanges.addEventListener("change", this._refresh);
    // HA applies themes as inline variables at the document, view or section.
    // A scoped theme can change without a new entity state or dark-mode flag.
    this._themeObserver = new MutationObserver(() => this._scheduleContrast());
    // By card embeds the element directly without setting HA's preview flag.
    this._inPicker = false;
    for (let node = this; node; node = node.parentElement ?? node.getRootNode().host) {
      if (node.localName === "hui-card-picker") this._inPicker = true;
      this._themeObserver.observe(node, { attributes: true, attributeFilter: ["style"] });
    }
    this._scheduleContrast();
    this._bind();
    this._render();
  }
  disconnectedCallback() {
    this._closeBatteries();
    this._pending = undefined;
    this._stopBadgeWatch();
    this._clearWarning();
    this._display = undefined;
    this._last = undefined;
    this._motion = undefined;
    cancelAnimationFrame(this._animation);
    this._themeObserver.disconnect();
    cancelAnimationFrame(this._contrastFrame);
    this._contrastFrame = undefined;
    pressChanges.removeEventListener("change", this._refresh);
  }

  _scheduleContrast() {
    if (this._contrastFrame !== undefined) return;
    this._contrastFrame = requestAnimationFrame(() => {
      this._contrastFrame = undefined;
      updateBadgeContrast(this._parts);
    });
  }

  _renderBatteries(t, online) {
    const rows = online ? visibleBatteries(this._hass, this._config) : [];
    const key = JSON.stringify([this._interactive(), t.batteries, this._config.battery_badge,
      ...rows.map(row => [row.field, row.id, row.low, row.level, row.state.state])]);
    if (this._batteryKey === key) return;
    this._batteryKey = key;
    this._closeBatteries();
    const button = this._batteryButton;
    button.parentElement.hidden = !rows.length;
    button.inert = !rows.length || !this._interactive();
    if (!rows.length) return;
    const first = rows[0];
    const badge = this._parts.batteryBadge;
    const always = this._config.battery_badge === "always";
    badge.style.setProperty("--status", always ? batteryColor(first) : "var(--warning-color)");
    this._scheduleContrast();
    badge.querySelector("ha-state-icon").icon = always ? batteryIcon(first) : "mdi:battery-alert";
    button.label = [first.low ? t.lowBattery : t.batteries,
      ...rows.map(row => t[row.field] + " " + batteryText(this._hass, row))].join(" · ");
    button.setAttribute("label", button.label);
  }

  _closeBatteries() {
    this._waitingForBatteries = undefined;
    const dialog = this._batteryDialog;
    if (!dialog) return;
    this._batteryDialog = undefined;
    dialog.open = false;
    dialog.remove();
  }

  async _showBatteries() {
    if (!this._interactive() || this._batteryDialog || this._waitingForBatteries) return;
    const rows = visibleBatteries(this._hass, this._config);
    if (!rows.length) return;
    if (rows.length === 1) return emit(this, "hass-more-info", { entityId: rows[0].id });

    // HA preloads both components with More Info after the initial render.
    // An early tap can arrive while that import is still in flight.
    const components = ["ha-adaptive-dialog", "ha-list-item-button"];
    if (components.some(tag => !customElements.get(tag))) {
      const ready = Promise.all(components.map(tag => customElements.whenDefined(tag)));
      this._waitingForBatteries = ready;
      await ready;
      if (this._waitingForBatteries !== ready) return;
      this._waitingForBatteries = undefined;
      return this._showBatteries();
    }
    const t = language(this._hass);
    const dialog = document.createElement("ha-adaptive-dialog");
    dialog.headerTitle = this._config.battery_badge === "always" ? t.batteries : t.lowBattery;
    dialog.width = "small";
    dialog.allowModeChange = true;
    let selected;
    for (const row of rows) {
      const { field, id, state } = row;
      const item = document.createElement("ha-list-item-button");
      item.headline = t[field];
      item.tabIndex = 0;
      const icon = document.createElement("ha-state-icon");
      icon.slot = "start";
      icon.stateObj = state;
      icon.icon = batteryIcon(row);
      if (row.low && this._config.battery_badge === "always") item.supportingText = t.lowBattery;
      const level = document.createElement("span");
      level.slot = "end";
      level.textContent = batteryText(this._hass, row);
      const arrow = document.createElement("ha-icon");
      arrow.icon = "mdi:chevron-right";
      arrow.slot = "end";
      item.append(icon, level, arrow);
      item.addEventListener("click", event => {
        event.stopPropagation();
        if (!dialog.open) return;
        selected = id;
        dialog.open = false;
      });
      dialog.append(item);
    }
    dialog.addEventListener("closed", () => {
      if (this._batteryDialog !== dialog) return;
      this._closeBatteries();
      if (selected && this._interactive() &&
          visibleBatteries(this._hass, this._config).some(row => row.id === selected)) {
        emit(this, "hass-more-info", { entityId: selected });
      }
    });
    this._batteryDialog = dialog;
    this.shadowRoot.append(dialog);
    dialog.open = true;
  }

  _stopBadgeWatch() {
    const watch = this._badgeWatch;
    this._badgeWatch = undefined;
    // The card can disappear before Core acknowledges the subscription.
    watch?.subscription?.then(unsubscribe => unsubscribe?.()).catch(() => {});
  }

  // Use the same Core subscription as HA's automation editor. No client-side
  // timers or template evaluation. Only a current, error-free true can mute red.
  _syncBadgeWatch(live) {
    const { connection, user } = this._hass;
    const rule = live.online && !live.missing && live.lock === "unlocked" && this._badgeRule;
    if (!rule || !connection?.subscribeMessage) {
      this._stopBadgeWatch();
      return;
    }
    const current = this._badgeWatch;
    if (current?.rule === rule && current.connection === connection && current.user === user?.id) return;
    this._stopBadgeWatch();
    const watch = { connection, user: user?.id, rule, neutral: false };
    this._badgeWatch = watch;
    watch.subscription = this._subscribeBadge(watch);
  }

  async _subscribeBadge(watch) {
    try {
      return await watch.connection.subscribeMessage(message => {
        if (this._badgeWatch !== watch) return;
        watch.neutral = message.result === true && message.error === undefined && !message.template_errors?.length;
        this._render();
      }, {
        type: "subscribe_condition",
        condition: { condition: "and", conditions: this._config.neutral_conditions },
      });
    } catch {
      // Unsupported or incomplete conditions retain the normal badge until edited.
      if (this._badgeWatch === watch && watch.neutral) {
        watch.neutral = false;
        this._render();
      }
    }
  }

  async _bind() {
    if (this._bound) return;
    if (!customElements.get("action-handler")) {
      // The gesture controller can be lazy-loaded with HA's button card.
      const helpers = await window.loadCardHelpers?.();
      if (!customElements.get("action-handler")) helpers?.createCardElement({ type: "button" });
      await customElements.whenDefined("action-handler");
    }
    if (this._bound || !this.isConnected) return;
    const body = this.ownerDocument.body;
    let handler = body.querySelector("action-handler");
    if (!handler) {
      handler = document.createElement("action-handler");
      body.append(handler);
    }
    // A long press must never fall back to a tap that opens the door.
    handler.bind(this._parts.door, { hasHold: true });
    handler.bind(this._button, { hasHold: true });
    this._bound = true;
  }
  _interactive() {
    return this.isConnected && !this._card.hidden && !!(this._config?.contact || this._config?.lock) &&
      connected(this._hass) && !this._inPicker && !this.preview && !this.editMode;
  }
  _toast(message) { emit(this, "hass-notification", { message }); }
  _info(field, source) {
    const id = this._config[source];
    const action = field ? this._config[field] : { action: "more-info" };
    if (action.action === "none") return;
    if (!id && action.action === "more-info") return this._toast(language(this._hass).setup);
    emit(this, "hass-action", { config: { entity: id, tap_action: action }, action: "tap" });
  }
  _tap() {
    const cfg = this._config, t = language(this._hass);
    const state = readState(this._hass, cfg);
    if (state.contact === "on") return this._info("open_action", "contact");
    if (cfg.tap === "none") return;
    if (cfg.tap !== "open") return this._info(null, cfg.tap);
    if (!state.online) return this._toast(t.offline);
    if (!cfg.contact || !cfg.lock) return this._toast(t.setup);
    if (this._busy()) return this._toast(t.busy);
    if (!state.known || !CONFIRMED.has(state.lock)) return this._toast(t.unsafe);
    // Let HA own code entry, including configured default codes and validation.
    if (state.protectedLock) return this._info(null, "lock");
    if (!state.canPress) return this._toast(t.noButton);
    if (!cfg.confirm) return void this._command("open");
    const at = performance.now();
    if (this._pending && at - this._pending.at < 500) return;
    const name = this._hass.states[cfg.lock].attributes?.friendly_name?.trim();
    // Preserve distinct lock names for households with several entrances.
    const title = !name || /^(entrance|front door|haustür)$/i.test(name) ? t.title : name;
    const action = { action: "fire-dom-event", confirmation: {
      title,
      text: state.lock === "locked" ? t.askLocked : t.askUnlocked,
      confirm_text: t.yes,
    }};
    this._pending = { at, action, state, connection: this._hass.connection, user: this._hass.user?.id };
    emit(this, "hass-action", { config: { entity: cfg.lock, tap_action: action }, action: "tap" });
  }
  _busy() {
    const pending = activePresses.get(this._hass.connection || this);
    return pending?.get(this._config.lock) ||
      (this._config.tap === "open" && pending?.get(this._config.button)) || "";
  }
  async _command(command) {
    const cfg = this._config, hass = this._hass, t = language(hass);
    if (!this._interactive() || this._busy()) return;
    const state = readState(hass, cfg);
    if (command === "lock") {
      if (!state.canLock) return;
      if (needsCode(state.lockObj)) return this._info(null, "lock");
      this._pending = undefined;
    } else if (command !== "open" || !state.canPress) return this._toast(t.changed);
    const owner = hass.connection || this;
    let pending = activePresses.get(owner);
    if (!pending) activePresses.set(owner, pending = new Map());
    // Two cards can control one physical door using different services.
    const targets = command === "open" && cfg.button ? [cfg.lock, cfg.button] : [cfg.lock];
    for (const id of targets) pending.set(id, command);
    pressChanges.dispatchEvent(new Event("change"));
    let failed = false;
    try {
      if (command === "lock") {
        await hass.callService("lock", "lock", {}, { entity_id: cfg.lock });
      } else if (!cfg.button) {
        await hass.callService("lock", "open", {}, { entity_id: cfg.lock });
      } else {
        await hass.callService("button", "press", {}, { entity_id: cfg.button });
      }
    } catch {
      failed = true;
      if (this.isConnected) this._toast(command === "lock" ? t.lockFailed : t.failed);
    } finally {
      // Keep the interlock after service acceptance while the physical lock moves.
      const finish = () => {
        for (const id of targets) pending.delete(id);
        pressChanges.dispatchEvent(new Event("change"));
      };
      if (failed) finish();
      else setTimeout(finish, PRESS_COOLDOWN);
    }
  }
  _clearWarning() {
    clearTimeout(this._warningTimer);
    this._warningTimer = undefined;
    this._warning = false;
  }
  _render() {
    if (!this.isConnected || !this._hass || !this._config) return;
    const hass = this._hass, cfg = this._config, t = language(hass);
    if (!this._parts.setup.hidden) this._parts.setup.textContent = t.setup;
    const live = readState(hass, cfg);
    // Keep only the presentation across reconnects. Actions always read live HA state.
    if (live.online) this._display = live;
    const s = live.online || !this._display ? live :
      { ...this._display, online: false, canPress: false, canLock: false };
    // Like HA's Tile card, distinguish an absent entity from an unavailable state.
    const warning = this._parts.entityWarning;
    if (this._card.hidden !== s.missing) {
      this._card.hidden = s.missing;
      warning.hidden = !s.missing;
    }
    if (s.missing) {
      const starting = hass.config?.state === "NOT_RUNNING";
      const message = starting
        ? hass.localize?.("ui.panel.lovelace.warning.starting") || t.starting
        : hass.localize?.("ui.card.common.entity_not_found") || t.missing;
      if (warning.textContent !== message) warning.textContent = message;
    }
    this._renderBatteries(t, live.online && !s.missing);
    if (this._badgeRule || this._badgeWatch) this._syncBadgeWatch(live);
    const neutral = this._badgeWatch?.neutral === true;
    if (!this._interactive()) this._pending = undefined;
    const pending = this._pending;
    if (pending && (this._busy() || !s.canPress || s.lock !== pending.state.lock || s.button !== pending.state.button)) {
      pending.stale = true;
    }
    if (s.contact !== "on" || s.lock !== "locked") this._clearWarning();
    else if (!s.online) {
      clearTimeout(this._warningTimer);
      this._warningTimer = undefined;
    } else if (!this._warning && this._warningTimer === undefined) {
      this._warningTimer = setTimeout(() => {
        this._warningTimer = undefined;
        this._warning = true;
        this._render();
      }, WARNING_DELAY);
    }
    const command = this._busy(), busy = !!command;
    const locking = command === "lock" && s.lock === "unlocked" && s.contact === "off";
    const direct = cfg.badge_action.action === "lock";
    const code = needsCode(s.lockObj);
    const dark = !!hass.themes?.darkMode;
    // Match HA covers by default. In solar mode keep the last valid sky
    // through reconnects and use the theme until the first observation.
    if (cfg.follow_sun && live.online) {
      const sun = hass.states?.["sun.sun"]?.state;
      if (sun === "above_horizon" || sun === "below_horizon") {
        this._night = sun === "below_horizon";
      }
    }
    const night = this._night ?? dark;
    const name = s.lockObj?.attributes?.friendly_name || t.door;
    const interactive = this._interactive();
    const key = [s.missing, s.contact, s.lock, s.icon, s.button, s.online, s.canPress,
      s.protectedLock, code, command, this._warning, neutral, dark, night, name, hass.language, t.door, interactive].join("|");
    if (key === this._last) return;
    this._last = key;
    this._card.classList.toggle("dark", dark);
    this._card.classList.toggle("night", night);
    this._card.classList.toggle("unknown", !!cfg.contact && !s.known);
    // Never present a green "safe" badge during the short synchronization window.
    const conflict = s.contact === "on" && s.lock === "locked";
    const { door, badge } = this._parts;
    const icon = badge.querySelector("ha-state-icon");
    icon.stateObj = s.lockObj;
    icon.icon = this._warning ? "mdi:lock-alert" : conflict || locking ? "mdi:lock-clock" :
      s.icon;
    badge.style.setProperty("--status", this._warning ? "var(--warning-color)" :
      conflict || locking ? "var(--disabled-color)" :
      neutral ? "var(--state-inactive-color)" : lockColor(s.lock));
    this._scheduleContrast();
    const canTap = interactive && (s.contact === "on" ? hasInfoAction(cfg.open_action, cfg.contact) :
      cfg.tap === "open" ? !busy && (s.canPress ||
        (s.protectedLock && s.known && CONFIRMED.has(s.lock))) : cfg.tap !== "none" && !!cfg[cfg.tap]);
    const canHold = interactive && hasInfoAction(cfg.hold_action, cfg.contact || cfg.lock);
    if (canTap) door.tabIndex = 0;
    else door.removeAttribute("tabindex");
    door.setAttribute("aria-disabled", String(!canTap && !canHold));
    door.inert = !canTap && !canHold;
    door.querySelector("ha-ripple").disabled = !canTap;
    // A native disabled button fades the status icon even in a read-only preview.
    const badgeTap = direct ? s.canLock && !busy : hasInfoAction(cfg.badge_action, cfg.lock);
    const badgeHold = direct && hasInfoAction(cfg.badge_hold_action, cfg.lock);
    this._button.inert = !cfg.lock || !interactive || (!badgeTap && !badgeHold);
    this._button.ariaHasPopup = cfg.badge_action.action === "more-info" ||
      (direct && code && badgeTap) ? "dialog" : undefined;
    const label = (id, value) => {
      const obj = hass.states?.[id];
      return (obj && s.online && hass.formatEntityState?.(obj)) || t[value] || value;
    };
    const lockLabel = !cfg.lock ? "" : this._warning ? t.warning : name + " · " + label(cfg.lock, s.lock);
    const badgeLabel = [lockLabel, locking ? t.locking : direct && badgeTap ? (code ? t.lockInfo : t.lockDoor) : "",
      badgeHold && cfg.badge_hold_action.action === "more-info" ? t.holdInfo : ""].filter(Boolean).join(" · ");
    this._button.label = badgeLabel;
    this._button.setAttribute("label", badgeLabel);
    const title = !s.online ? t.offline : !cfg.contact ? lockLabel || t.setup :
      [!cfg.lock && hass.states?.[cfg.contact]?.attributes?.friendly_name,
        label(cfg.contact, s.contact), lockLabel, busy ? (command === "open" ? t.busy : locking ? t.locking : "") :
        s.canPress ? t.open : s.protectedLock ? t.lockInfo : ""].filter(Boolean).join(" · ");
    door.setAttribute("aria-label", title);
    door.setAttribute("aria-busy", String(busy));
    door.title = title;
    this._move(!cfg.contact ? 0 : s.known ? Number(s.contact === "on") : undefined);
  }
  _move(target) {
    if (this._motion && target === this._target) return;
    this._target = target;
    const motion = this._motion;
    const preference = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (target === undefined || !motion || preference?.matches) {
      cancelAnimationFrame(this._animation);
      this._motion = target === undefined ? undefined : { position: target * 100, velocity: 0 };
      positionDoor(this._parts, target ?? 0, this._config);
      return;
    }
    // A reversal changes the goal of the existing loop without losing time
    // since its last frame or discarding the current velocity.
    if (motion.running) return;
    motion.running = true;
    let last = performance.now();
    const tick = now => {
      if (!this.isConnected) return;
      const goal = this._target;
      motion.running = false;
      if (preference?.matches) {
        motion.position = goal * 100;
        motion.velocity = 0;
      } else if (stepDoor(motion, goal, now - last)) {
        motion.running = true;
        this._animation = requestAnimationFrame(tick);
      }
      last = now;
      positionDoor(this._parts, motion.position / 100, this._config);
    };
    this._animation = requestAnimationFrame(tick);
  }
}

if (!customElements.get(EDITOR)) customElements.define(EDITOR, NativeDoorEditor);
if (!customElements.get(TAG)) customElements.define(TAG, NativeDoorCard);
window.customCards ??= [];
if (!window.customCards.some(card => card.type === TAG)) {
  window.customCards.push({ type: TAG, name: "Native Door Card", preview: true, getEntitySuggestion,
    description: "Show a door contact, opening sensor or smart lock. Tap the lock badge for controls." });
}
