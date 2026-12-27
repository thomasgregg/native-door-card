/**
 * Native Entrance Card · 0.1.0
 * https://github.com/thomasgregg/native-entrance-card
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
const TAG = "entrance-card";
const EDITOR = TAG + "-editor";
const ANTHRACITE = { light: "#373f45", dark: "#424b53" };
const DEFAULTS = {
  confirm: true, handle: "right", swing: "toward", color: "anthracite",
  hold_action: { action: "more-info" }, badge_action: { action: "more-info" },
  open_action: { action: "more-info" }, badge_hold_action: { action: "more-info" },
};
const DOMAINS = { contact: "binary_sensor", lock: "lock", button: "button" };
const INFO_ACTIONS = ["more-info", "navigate", "none"];
const OPTIONS = ["open", "contact", "lock", "none"];
// Home Assistant LockEntityFeature.OPEN. Unlocking alone never releases the latch.
const supportsOpen = obj => !!(obj?.attributes?.supported_features & 1);
const canOpenDirectly = lock => supportsOpen(lock) && !lock.attributes.code_format;
function normalizeConfig(config) {
  // Beta 7 explicitly targeted the lock even when an unused button was saved.
  if (config.tap !== "lock.open") return { ...config };
  const migrated = { ...config, tap: "open" };
  delete migrated.button;
  return migrated;
}
const defaultTap = cfg => cfg.lock && cfg.button ? "open" : "contact";
function tapFor(cfg) {
  if (!cfg.lock && (cfg.tap === "open" || cfg.tap === "lock")) return "contact";
  return cfg.tap ?? defaultTap(cfg);
}

const en = {
  contact: "Door contact", lock: "Lock", button: "Unlatch button",
  interactions: "Interactions", tap: "Tap a closed door", open_action: "Tap an open door",
  hold_action: "Hold the door", badge_tap: "Tap the lock badge", badge_hold_action: "Hold the lock badge",
  lockDoor: "Lock door", "more-info": "More info", navigate: "Navigate", badge_path: "Navigation path",
  lockHelp: "Only locks a closed door. Tapping again never unlocks it.",
  holdInfo: "Hold for more info", locking: "Locking", lockFailed: "Could not lock the door. Check the lock.",
  lockCode: "Use the lock controls to enter your code.",
  open: "Open door", none: "No action", confirm: "Confirm before opening",
  title: "Front door", yes: "Open",
  askLocked: "Do you want to unlock and open the door?",
  askUnlocked: "Do you want to open the door?",
  appearance: "Appearance", color: "Door color", anthracite: "Anthracite",
  handle: "Handle position", right: "Right", left: "Left",
  swing: "Opening direction", toward: "Toward you", away: "Away from you",
  code: "Use the lock controls to enter a code and open the door.",
  failed: "Could not open the door. Check the lock and try again.",
  unavailable: "Unavailable", unknown: "Unknown", door: "Door",
  setup: "Select a door contact in the editor.",
  needsButton: "Select a button to enable Open door.",
  select: "Optional. Leave empty to use the lock’s built-in opening function.",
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
  lockHelp: "Nur bei geschlossener Tür. Erneutes Tippen entriegelt sie nicht.",
  holdInfo: "Für Details gedrückt halten", locking: "Wird verriegelt", lockFailed: "Tür konnte nicht abgeschlossen werden. Bitte Schloss prüfen.",
  lockCode: "Gib den Code in den Schlossdetails ein.",
  open: "Tür öffnen", none: "Keine Aktion", confirm: "Öffnen bestätigen",
  title: "Haustür", yes: "Öffnen",
  askLocked: "Möchtest du die Tür aufschließen und öffnen?",
  askUnlocked: "Möchtest du die Tür öffnen?",
  appearance: "Darstellung", color: "Türfarbe", anthracite: "Anthrazit",
  handle: "Griffposition", right: "Rechts", left: "Links",
  swing: "Öffnungsrichtung", toward: "Zu dir hin", away: "Von dir weg",
  code: "Öffne die Tür über die Schlossdetails mit Codeeingabe.",
  failed: "Tür konnte nicht geöffnet werden. Bitte das Schloss prüfen.",
  unavailable: "Nicht verfügbar", unknown: "Unbekannt", door: "Tür",
  setup: "Türkontakt im Editor auswählen.",
  needsButton: "Wähle eine Taste, um „Tür öffnen“ zu aktivieren.",
  select: "Optional. Leer lassen, um die Öffnungsfunktion des Schlosses zu verwenden.",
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
  if (!OPTIONS.includes(config.tap) || typeof config.confirm !== "boolean") throw new Error("Invalid entrance card options");
  if (!["right", "left"].includes(config.handle) || !["toward", "away"].includes(config.swing)) {
    throw new Error("Invalid handle position or opening direction");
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

// All spacing, fields and expansion panels in the editor belong to ha-form.
class EntranceEditor extends HTMLElement {
  setConfig(config) { this._config = normalizeConfig(config); this._sync(); }
  set hass(hass) { this._hass = hass; this._sync(); }
  connectedCallback() { this._sync(); }
  _sync() {
    if (!this.isConnected || !this._config || !this._hass) return;
    if (!this._form) {
      this._form = document.createElement("ha-form");
      this._form.addEventListener("value-changed", event => {
        event.stopPropagation();
        const value = event.detail.value;
        const config = { ...this._config };
        delete config.confirm_text; // Retired card option in older dashboards.
        for (const key of [...Object.keys(DOMAINS), ...Object.keys(DEFAULTS)]) {
          if (value[key] == null || value[key] === "" ||
              JSON.stringify(value[key]) === JSON.stringify(DEFAULTS[key])) delete config[key];
          else config[key] = value[key];
        }
        // The native action picker has no lock-only command. Keep the existing
        // action object for YAML and expose the four choices in an HA select.
        const badgeTap = value.badge_tap;
        if (badgeTap && badgeTap !== (this._config.badge_action?.action ?? "more-info")) {
          if (badgeTap === "more-info") delete config.badge_action;
          else config.badge_action = { action: badgeTap };
        }
        if (config.badge_action?.action === "navigate") {
          config.badge_action = { ...config.badge_action, navigation_path: value.badge_path || "" };
        }
        if (!config.lock) {
          delete config.button;
          delete config.badge_action;
        }
        if (config.badge_action?.action !== "lock") delete config.badge_hold_action;
        // Keep a saved action during a transient capability loss. If the
        // opener is deliberately removed, only keep Open for capable locks.
        let tap = tapFor({ ...config, tap: value.tap || tapFor(this._config) });
        if (tap === "open" && !config.button &&
            (this._config.button || config.lock !== this._config.lock) &&
            !canOpenDirectly(this._hass.states?.[config.lock])) tap = "contact";
        // A previous opt-out of confirmation belongs to that specific opener.
        if (tap === "open" && (tap !== tapFor(this._config) ||
            config.lock !== this._config.lock || config.contact !== this._config.contact ||
            config.button !== this._config.button)) delete config.confirm;
        if (tap === defaultTap(config)) delete config.tap;
        else config.tap = tap;
        this.setConfig(config);
        emit(this, "config-changed", { config });
      });
      this.append(this._form);
    }
    const form = this._form;
    const t = language(this._hass);
    // Let HA's ui_action selector display and reset its own default action.
    const data = { confirm: true, handle: DEFAULTS.handle, swing: DEFAULTS.swing,
      ...this._config, tap: tapFor(this._config),
      badge_tap: this._config.badge_action?.action ?? "more-info",
      badge_path: this._config.badge_action?.navigation_path };
    if (data.color === DEFAULTS.color) delete data.color;
    const defaultColor = this._hass.themes?.darkMode ? ANTHRACITE.dark : ANTHRACITE.light;
    const lock = data.lock ? this._hass.states?.[data.lock] : undefined;
    const nativeOpen = canOpenDirectly(lock);
    const offerOpen = !!data.lock && (!!data.button || nativeOpen);
    const unavailable = data.tap === "open" && !offerOpen;
    if (unavailable) data.tap = "";
    form.hass = this._hass;
    const key = [t.door, data.tap, data.badge_tap, data.lock, defaultColor, !!data.button, nativeOpen,
      !!lock?.attributes.code_format].join("/");
    if (this._schemaKey !== key) {
      this._schemaKey = key;
      const action = (name, field) => ({
        name, selector: { ui_action: { actions: INFO_ACTIONS, default_action: "more-info" } },
        context: { entity_id: field },
      });
      const select = (name, values) => ({ name, required: true, selector: { select: {
        mode: "dropdown", options: values.map(value => ({ value,
          label: name === "badge_tap" && value === "lock" ? t.lockDoor : t[value + "Info"] || t[value] })) } } });
      const taps = ["contact", "none"];
      if (data.lock) {
        taps.splice(1, 0, "lock");
        if (offerOpen) taps.unshift("open");
      }
      const actions = [select("tap", taps)];
      if (data.tap === "open") {
        actions.push({ name: "confirm", selector: { boolean: {} } });
      }
      actions.push(action("open_action", "contact"), action("hold_action", "contact"));
      if (data.lock) {
        const choices = ["more-info", "navigate", "none"];
        if (!lock?.attributes.code_format || data.badge_tap === "lock") choices.splice(1, 0, "lock");
        actions.push(select("badge_tap", choices));
        if (data.badge_tap === "navigate") {
          actions.push({ name: "badge_path", selector: { navigation: { entity_id: data.lock } } });
        }
        if (data.badge_tap === "lock") actions.push(action("badge_hold_action", "lock"));
      }
      form.computeLabel = field => t[field.name] || field.name;
      form.computeHelper = field => {
        if (field.name === "badge_tap" && data.badge_tap === "lock") {
          return lock?.attributes.code_format ? t.lockCode : t.lockHelp;
        }
        if (field.name === "tap" && unavailable) return t.noButton;
        if (field.name === "button") return nativeOpen ? t.select : !data.button ? t.needsButton : "";
        if (field.name === "lock" && !data.button && lock?.attributes.code_format) return t.code;
        return "";
      };
      form.schema = [
        ...Object.entries(DOMAINS).filter(([name]) => name !== "button" || data.lock).map(([name, domain]) => ({
          name, required: name === "contact",
          selector: { entity: { filter: { domain } } },
        })),
        { type: "expandable", name: "interactions", icon: "mdi:gesture-tap",
          flatten: true, schema: actions },
        { type: "expandable", name: "appearance", icon: "mdi:palette", flatten: true,
          schema: [
            { name: "color", selector: { ui_color: {
              default_color: DEFAULTS.color,
              extra_options: [{ value: DEFAULTS.color, label: t.anthracite, display_color: defaultColor }],
            } } },
            select("handle", ["left", "right"]), select("swing", ["toward", "away"]),
          ] },
      ];
    }
    if (this._last !== this._config || form.data?.tap !== data.tap) { form.data = data; this._last = this._config; }
  }
}

// Match HA's cover viewBox. Only the door assembly uses inset coordinates.
const doorInset = "translate(10 10) scale(.9)";
const grass = Array.from({ length: 20 }, (_, i) =>
  "q4.5 -" + (i % 3 === 1 ? 6 : 4) + " 9 0").join("");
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
    <linearGradient id="walk" x2="0" y2="1">
      <stop stop-color="var(--path-top)"/><stop offset="1" stop-color="var(--path-bottom)"/>
    </linearGradient>
    <linearGradient id="lit">
      <stop stop-color="var(--leaf)"/><stop offset="1" stop-color="var(--leaf-light)"/>
    </linearGradient>
    <linearGradient id="recess">
      <stop stop-color="#071a28" stop-opacity=".23"/>
      <stop offset=".35" stop-color="#071a28" stop-opacity=".05"/>
      <stop offset=".7" stop-color="#071a28" stop-opacity="0"/>
      <stop offset="1" stop-color="#071a28" stop-opacity=".18"/>
    </linearGradient>
    <clipPath id="lawn"><path id="lawn-cut" d="M10 160H53V168.22H135V160H190V190H10Z"/></clipPath>
    <clipPath id="opening-clip"><rect x="10" y="10" width="180" height="180" rx="12"/></clipPath>
    <clipPath id="panes"><path transform="${doorInset}" d="M14 10H39V190H14Q10 190 10 186V14Q10 10 14 10Z
      M47 10H153V200H47Z M161 10H186Q190 10 190 14V186Q190 190 186 190H161Z"/></clipPath>
  </defs>
  <rect width="200" height="200" rx="22" fill="var(--frame)"/>
  <g clip-path="url(#opening-clip)">
    <rect x="10" y="10" width="180" height="180" fill="var(--leaf)"/>
    <g clip-path="url(#panes)">
      ${["sky","warm","cool"].map(id =>
        '<rect x="10" y="10" width="180" height="180" fill="url(#' + id + ')"/>').join("")}
      <path d="M10 190V170${grass}V190Z" fill="url(#grass)" clip-path="url(#lawn)"/>
      <g id="threshold">
        <path d="M53 168.22H135L148 190H53Z" fill="url(#walk)"/>
        <rect id="shade" transform="${doorInset}" y="10" height="190" fill="url(#recess)"/>
      </g>
    </g>
    <g id="assembly">
      <g transform="${doorInset}">
        <path d="M125 9.6H153V200H150.4V12.6H125Z" fill="var(--edge)"/>
        <path id="soffit" fill="var(--edge)"/>
        <path id="edge" fill="var(--edge)"/>
        <path id="bolt" stroke="#9aa5b0" stroke-width="2" stroke-linecap="round"/>
        <path id="face" fill="var(--leaf)" stroke="var(--seam,#22292f)" stroke-width="1.3" stroke-linejoin="round"/>
        <g id="lighting">
          <path id="reflection" fill="url(#lit)"/>
          <path id="rim" stroke="var(--rim)" stroke-width=".75"/>
        </g>
        <path id="supports" stroke="#a2adb6" stroke-width="4" stroke-linecap="round"/>
        <path id="grip-outline" stroke="var(--grip-outline,none)" stroke-width="7.5" stroke-linecap="round"/>
        <path id="grip" stroke="var(--steel)" stroke-width="6" stroke-linecap="round"/>
      </g>
    </g>
  </g>
  <rect class="opening-edge" x="9.5" y="9.5" width="181" height="181" rx="12.5"
    fill="none" stroke="var(--frame)" stroke-width="3"/>
</svg>`;

// The projection's horizon sits on the baseline. Even mid-animation the
// panel and the two sidelights end at the same coordinate, without a sill.
function positionDoor(parts, fraction, swing) {
  const away = swing === "away";
  const angle = fraction * (away ? -40 : 40) * Math.PI / 180;
  const c = Math.cos(angle), s = Math.sin(angle);
  const point = (u, y, z = 0) => {
    const scale = 2150 / (2150 - u * s - z * c);
    return [100 + (-53 + u * c - z * s) * scale, 200 + (y - 200) * scale];
  };
  const top = point(106, 10), bottom = point(106, 200);
  const back = away ? bottom : point(106, 200, -6);
  // The far side of the panel disappears behind its face when pushed away.
  parts.soffit.setAttribute("d", away ? "M47 10H153V" + top[1] + "H47Z" : "");
  parts.shade.setAttribute("x", back[0] - 0.5);
  parts.shade.setAttribute("width", Math.max(0, 153.5 - back[0]));
  parts.face.setAttribute("d", "M47 200V10L" + top + "L" + bottom);
  parts.edge.setAttribute("d", away ? "" : "M" + top + "L" + point(106,10,-6) + "L" + back + "L" + bottom + "Z");
  parts.bolt.setAttribute("d", away || fraction === 0 ? "" : "M" + point(106,92,-3) + "L" + point(106,104,-3));
  parts.lighting.setAttribute("opacity", fraction);
  parts.reflection.setAttribute("d","M47.7 200V10.7L" + point(105,10.7) + "L" + point(105,200) + "Z");
  parts.rim.setAttribute("d", "M" + point(104.7,11) + "L" + point(104.7,200));
  parts.supports.setAttribute("d", [71,129].map(y => "M" + point(89,y) + "L" + point(89,y,5)).join(""));
  parts.grip.setAttribute("d", "M" + point(89,64,5) + "L" + point(89,136,5));
  parts["grip-outline"].setAttribute("d", parts.grip.getAttribute("d"));
}

const template = document.createElement("template");
template.innerHTML = `
<style>
  :host { display:block }
  ha-card { overflow:clip }
  .card-content { pointer-events:none }
  .surface { display:flex; justify-content:center; align-items:center }
  /* Match ha-state-control-cover. Let the graphic size an automatic row. */
  .picture { position:relative; flex:none; width:clamp(200px,45vh,300px); max-width:100%;
    aspect-ratio:1; container-type:inline-size;
    --frame:color-mix(in srgb, var(--disabled-color) 20%,
      var(--ha-dialog-surface-background, var(--card-background-color)));
    --leaf:${ANTHRACITE.light}; --steel:#d7dce0; --edge:#252d33;
    --leaf-light:#444e56; --rim:#56616b; --path-top:#d7dcdf; --path-bottom:#aeb7bd;
    --sky-top:#9ed3f6; --sky-bottom:#3f97e6; --warm:#fff; --cool:#2b86d9;
    --grass-top:#a8d49a; --grass-bottom:#7fb071 }
  .dark .picture { --leaf:${ANTHRACITE.dark}; --steel:#c5ccd2; --edge:#2b323a;
    --leaf-light:#515c66; --rim:#63707b; --path-top:#89929c; --path-bottom:#606974;
    --sky-top:#1a2140; --sky-bottom:#2c5490; --warm:#3e59a6; --cool:#0a1733;
    --grass-top:#3f6b45; --grass-bottom:#2b4a31 }
  .picture.custom-color, .dark .picture.custom-color {
    --leaf:var(--door-color); --edge:color-mix(in srgb,var(--leaf) 68%,black);
    --seam:color-mix(in srgb,var(--leaf) 50%,#18202a);
    --leaf-light:color-mix(in srgb,var(--leaf) 88%,white);
    --rim:color-mix(in srgb,var(--leaf) 72%,white);
    --grip-outline:#344250 }
  /* Only an explicit Sections row count gives us a definite height. */
  :host([fixed-rows]), :host([fixed-rows]) ha-card, :host([fixed-rows]) .card-content,
  :host([fixed-rows]) .surface { height:100%; box-sizing:border-box }
  :host([fixed-rows]) .surface { container-type:size }
  :host([fixed-rows]) .picture { max-width:min(100%,100cqh) }
  svg { display:block; width:100%; height:100%; overflow:visible }
  #door { position:absolute; inset:0; touch-action:manipulation; user-select:none;
    -webkit-user-select:none; border-radius:inherit }
  #door[tabindex] { cursor:pointer }
  #door:focus-visible { outline:var(--ha-border-width-md) solid var(--primary-color); outline-offset:calc(-1 * var(--ha-border-width-md)) }
  /* A disabled badge must never pass its tap through to the unlatch action. */
  .badge-target { pointer-events:auto; position:absolute; left:94%; top:7%; transform:translate(-50%,-50%); display:flex }
  #badge { display:grid; place-items:center; box-sizing:border-box; border-radius:50%;
    width:clamp(var(--ha-space-7),17cqi,var(--ha-space-12)); aspect-ratio:1;
    background:var(--status); color:var(--ha-color-neutral-05,#101310);
    border:var(--ha-border-width-md) solid var(--ha-card-background,var(--card-background-color));
    --mdc-icon-size:clamp(var(--ha-space-4),11cqi,var(--ha-space-7)) }
  .unknown svg { opacity:.4 }
  [hidden] { display:none !important }
</style>
<ha-card>
  <div id="door" role="button"><ha-ripple></ha-ripple></div>
  <div class="card-content"><div class="surface"><div class="picture">
    ${scene}
    <div class="badge-target"><ha-icon-button><span id="badge"><ha-state-icon aria-hidden="true"></ha-state-icon></span></ha-icon-button></div>
  </div></div></div>
</ha-card>`;

const WARNING_DELAY = 3000;
const REQUEST_WINDOW = 60000;
const PRESS_COOLDOWN = 5000;
const MOVING = new Set(["locking", "unlocking", "opening"]);
const CONFIRMED = new Set(["locked", "unlocked"]);
const activePresses = new WeakMap();
const pressChanges = new EventTarget();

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

function hasInfoAction(action, id) {
  return action.action === "more-info" ? !!(action.entity || id) :
    action.action === "navigate" && !!action.navigation_path;
}

function readState(hass, config) {
  const online = connected(hass);
  const state = id => hass.states?.[id]?.state ?? "unavailable";
  const contact = state(config.contact), lock = state(config.lock);
  // A stateless button is "unknown" until its first press.
  const button = state(config.button);
  const known = contact === "on" || contact === "off";
  const lockObj = config.lock ? hass.states?.[config.lock] : undefined;
  // Choose by configuration, never by availability. No automatic retry.
  const protectedLock = config.tap === "open" && !config.button &&
    supportsOpen(lockObj) && !!lockObj.attributes.code_format;
  const available = config.tap === "open" &&
    (config.button ? button !== "unavailable" : canOpenDirectly(lockObj));
  const canPress = online && contact === "off" && CONFIRMED.has(lock) && available;
  const canLock = online && !!config.contact && !!config.lock && contact === "off" &&
    lock === "unlocked" && config.badge_action.action === "lock";
  return { contact, lock, lockObj, button, known, online, canPress, protectedLock, canLock };
}

class EntranceCard extends HTMLElement {
  static getConfigElement() { return document.createElement(EDITOR); }
  static getStubConfig() { return {}; }
  getGridOptions() { return { columns: 6, rows: "auto", min_columns: 4, min_rows: 2 }; }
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
      if (event.detail.action === "hold") this._info("hold_action", "contact");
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
    this._pending = undefined;
    this._config = undefined;
    cancelAnimationFrame(this._animation);
    this._clearWarning();
    const normalized = normalizeConfig(config);
    const cfg = validate({ ...DEFAULTS, ...normalized, tap: normalized.tap ?? defaultTap(normalized) });
    cfg.tap = tapFor(cfg);
    this._config = cfg;
    this._button.parentElement.hidden = !cfg.lock;
    this._applyAppearance(cfg);
    this._syncRows();
    this._display = undefined;
    this._last = undefined;
    this._render();
  }
  set hass(value) {
    if (this._hass?.user?.id !== value?.user?.id) {
      this._display = undefined;
      this._last = undefined;
      this._clearWarning();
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
    this._bind();
    this._render();
  }
  disconnectedCallback() {
    this._pending = undefined;
    this._clearWarning();
    this._display = undefined;
    this._last = undefined;
    this._fraction = undefined;
    cancelAnimationFrame(this._animation);
    pressChanges.removeEventListener("change", this._refresh);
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
    return this.isConnected && this._config && connected(this._hass) && !this.preview && !this.editMode;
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
      if (state.lockObj.attributes?.code_format) return this._info(null, "lock");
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
    const live = readState(hass, cfg);
    // Keep only the presentation across reconnects. Actions always read live HA state.
    if (live.online) this._display = live;
    const s = live.online || !this._display ? live :
      { ...this._display, online: false, canPress: false, canLock: false };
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
    const code = !!s.lockObj?.attributes?.code_format;
    const dark = !!hass.themes?.darkMode;
    const name = s.lockObj?.attributes?.friendly_name || t.door;
    const interactive = this._interactive();
    const key = [s.contact, s.lock, s.lockObj?.attributes?.icon, s.button, s.online, s.canPress,
      s.protectedLock, code, command, this._warning, dark, name, hass.language, t.door, interactive].join("|");
    if (key === this._last) return;
    this._last = key;
    this._card.classList.toggle("dark", dark);
    this._card.classList.toggle("unknown", !s.known);
    // Never present a green "safe" badge during the short synchronization window.
    const conflict = s.contact === "on" && s.lock === "locked";
    const { door, badge } = this._parts;
    const icon = badge.querySelector("ha-state-icon");
    icon.stateObj = s.lockObj;
    icon.icon = this._warning ? "mdi:lock-alert" : conflict || locking ? "mdi:lock-clock" :
      s.lockObj ? undefined : "mdi:lock";
    badge.style.setProperty("--status", this._warning ? "var(--warning-color)" :
      conflict || locking ? "var(--disabled-color)" : lockColor(s.lock));
    const canTap = interactive && (s.contact === "on" ? hasInfoAction(cfg.open_action, cfg.contact) :
      cfg.tap === "open" ? !busy && (s.canPress ||
        (s.protectedLock && s.known && CONFIRMED.has(s.lock))) : cfg.tap !== "none" && !!cfg[cfg.tap]);
    const canHold = interactive && hasInfoAction(cfg.hold_action, cfg.contact);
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
    const title = !cfg.contact ? t.setup : !s.online ? t.offline :
      [!cfg.lock && hass.states?.[cfg.contact]?.attributes?.friendly_name,
        label(cfg.contact, s.contact), lockLabel, busy ? (command === "open" ? t.busy : locking ? t.locking : "") :
        s.canPress ? t.open : s.protectedLock ? t.lockInfo : ""].filter(Boolean).join(" · ");
    door.setAttribute("aria-label", title);
    door.setAttribute("aria-busy", String(busy));
    door.title = title;
    this._move(s.known ? Number(s.contact === "on") : undefined);
  }
  _applyAppearance(cfg) {
    const picture = this.shadowRoot.querySelector(".picture");
    const custom = cfg.color !== DEFAULTS.color;
    picture.classList.toggle("custom-color", custom);
    if (custom) {
      const color = cfg.color.startsWith("#") ? cfg.color :
        "var(--" + cfg.color + "-color, " + cfg.color + ")";
      picture.style.setProperty("--door-color", color);
    } else picture.style.removeProperty("--door-color");
    // Keep the sky, grass, lock badge and outer frame in HA coordinates.
    for (const id of ["assembly", "threshold", "lawn-cut"]) {
      if (cfg.handle === "left") this._parts[id].setAttribute("transform", "translate(200 0) scale(-1 1)");
      else this._parts[id].removeAttribute("transform");
    }
    this._fraction = undefined;
  }
  _move(target) {
    if (target === this._target && this._fraction !== undefined) return;
    this._target = target;
    cancelAnimationFrame(this._animation);
    const start = this._fraction;
    if (target === undefined || start === undefined || start === target ||
        window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      this._fraction = target;
      positionDoor(this._parts, target || 0, this._config.swing);
      return;
    }
    const began = performance.now();
    const tick = now => {
      if (!this.isConnected) return;
      const progress = Math.max(0, Math.min(1, (now - began) / 320));
      this._fraction = start + (target - start) * progress * progress * (3 - 2 * progress);
      positionDoor(this._parts, this._fraction, this._config.swing);
      if (progress < 1) this._animation = requestAnimationFrame(tick);
    };
    this._animation = requestAnimationFrame(tick);
  }
}

if (!customElements.get(EDITOR)) customElements.define(EDITOR, EntranceEditor);
if (!customElements.get(TAG)) customElements.define(TAG, EntranceCard);
window.customCards ??= [];
if (!window.customCards.some(card => card.type === TAG)) {
  window.customCards.push({ type: TAG, name: "Native Entrance Card", preview: true,
    description: "See your door move with its contact sensor. Add a smart lock for status and controls." });
}
