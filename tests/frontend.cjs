// Use a local Home Assistant frontend checkout with its dependencies installed.
// Exercise the real form, selector wrappers, button and action dispatcher.
// Include HA’s actual select boxes, switches and condition editor. Other lazy pickers stay outside this DOM test.
const {JSDOM}=require("jsdom");
const esbuild=require("esbuild");
if(!process.argv[2]) throw Error("Pass the HA frontend directory as the first argument");
const root=require("node:path").resolve(process.argv[2]);
(async()=>{
const src=`
import './components/ha-card';
import {generateCardSuggestions} from './panels/lovelace/card-suggestions';
import {getCardStubConfig} from './panels/lovelace/editor/get-card-stub-config';
import {tryCreateCardElement} from './panels/lovelace/create-element/create-card-element';
Object.assign(window,{generateCardSuggestions,getCardStubConfig,tryCreateCardElement});
import {batteryLevelIcon} from './common/entity/battery_icon';
import {batteryStateColorProperty} from './common/entity/color/battery_color';
window.batteryStateColorProperty=batteryStateColorProperty;
window.batteryLevelIcon=batteryLevelIcon;
import './components/ha-alert';
import './components/ha-adaptive-dialog';
import './components/item/ha-list-item-button';
import './components/ha-selector/ha-selector-select';
import './components/ha-selector/ha-selector-boolean';
import './components/ha-selector/ha-selector-condition';
import './components/ha-selector/ha-selector-template';
import * as contexts from './data/context';
window.contexts=contexts;
import './components/ha-form/ha-form';
import './components/ha-form/ha-form-expandable';
import './components/ha-icon-button';
import './components/ha-state-icon';
import {createEntityNotFoundWarning} from './panels/lovelace/components/hui-warning';
import {STATE_NOT_RUNNING} from 'home-assistant-js-websocket';
Object.assign(window,{createEntityNotFoundWarning,STATE_NOT_RUNNING});
import './components/ha-ripple';
import './panels/lovelace/common/directives/action-handler-directive';
import {handleAction} from './panels/lovelace/common/handle-action';
window.handleAction=handleAction;
`;
const bundle=await esbuild.build({stdin:{contents:src,resolveDir:root+'/src',loader:'ts'},bundle:true,tsconfig:root+'/tsconfig.json',format:'iife',target:'es2022',write:false,conditions:['ha-source'],logLimit:5,
define:{__BACKWARDS_COMPAT__:'false',__HASS_URL__:'null',__STATIC_PATH__:'"/static/"',__DEV__:'false',__DEMO__:'false',__BUILD__:'"latest"',__VERSION__:'"2026.12"'},
plugins:[{name:'no-split',setup(build){
 // jsdom has no IndexedDB. Keep HA's actual icon lookup and SVG rendering.
 build.onResolve({filter:/^idb-keyval$/},args=>args.importer.endsWith("/data/iconsets.ts")?
   {path:"memory",namespace:"icon-cache"}:undefined);
 build.onLoad({filter:/.*/,namespace:"icon-cache"},()=>({contents:`
   export const createStore=()=>{
     const data=new Map();
     return (mode,run)=>run({get:k=>data.get(k),put:(v,k)=>data.set(k,v),clear:()=>data.clear()});
   };
   export const get=(k,s)=>s("readonly",db=>db.get(k));
   export const set=(k,v,s)=>s("readwrite",db=>db.put(v,k));
   export const clear=s=>s("readwrite",db=>db.clear());
   export const promisifyRequest=async value=>value;
 `}));
 build.onResolve({filter:/.*/},args=>args.kind==='dynamic-import' && !args.path.includes('sortable') && !args.path.includes('resources/codemirror')?{path:'stub',namespace:'lazy'}:null);
 build.onLoad({filter:/.*/,namespace:'lazy'},()=>({contents:'export default {}'}));}}]});
const fs=require('fs'), assert=require('node:assert/strict');
const dom=new JSDOM('<!doctype html><body></body>',{runScripts:"outside-only",pretendToBeVisual:true,url:"http://localhost/"});
const w=dom.window,d=w.document;
w.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){}});
w.ResizeObserver=w.IntersectionObserver=class{observe(){} unobserve(){} disconnect(){}};
// jsdom lacks the Web Animations API used by the native ripple on tap.
w.Element.prototype.animate ??= ()=>({finished:Promise.resolve(),cancel(){},finish(){}});
// jsdom has no layout engine. CodeMirror measures the cursor with a Range.
w.Range.prototype.getClientRects=()=>[];
w.Range.prototype.getBoundingClientRect=()=>new w.DOMRect();
// Resolve the HA icon chunk locally, without a running Home Assistant server.
const mdi=require(require.resolve("@mdi/js",{paths:[root]}));
w.fetch=async url=>{
  assert.match(url,/^\/static\/mdi\//);
  return {json:async()=>({lock:mdi.mdiLock,"lock-alert":mdi.mdiLockAlert,"lock-clock":mdi.mdiLockClock,"lock-question":mdi.mdiLockQuestion,"lock-open-variant":mdi.mdiLockOpenVariant})};
};
w.CSS={supports:()=>false,escape:s=>s};
Object.assign(w.ElementInternals.prototype,{setValidity(){}, setFormValue(){}, validity:{valid:true}, checkValidity(){return true},reportValidity(){return true}});
w.eval(bundle.outputFiles[0].text);
w.eval(fs.readFileSync(require.resolve('../native-door-card.js'),'utf8'));
const hass={language:'de',states:{'lock.test':{entity_id:'lock.test',attributes:{friendly_name:"Haustür"},state:'locked'},'binary_sensor.test':{state:'off'},'button.test':{state:'unknown'}},callService(...args){calls.push(args)},user:{id:"test"}};
// Supply the same Lit contexts as the HA shell to the real condition picker.
const i18n={translationMetadata:{translations:{de:{isRTL:false}}},language:'de',locale:{language:'de'},localize:key=>key,loadFragmentTranslation:async()=>{},loadBackendTranslation:async()=>{}};
Object.assign(hass,i18n,{auth:{},devices:{},areas:{},entities:{},config:{time_zone:"Europe/Berlin"}});
const providers=new Map(Object.entries({
  internationalizationContext:i18n,configContext:hass,statesContext:hass.states,
  areasContext:{},devicesContext:{},entitiesContext:{},conditionDescriptionsContext:{},
}).map(([name,value])=>[w.contexts[name],value]));
d.addEventListener("context-request",ev=>{
  if(providers.has(ev.context))ev.callback(providers.get(ev.context));
});
const cfg={contact:'binary_sensor.test',lock:'lock.test',button:'button.test'};
let calls=[],dialogs=[],details=[];
d.body.addEventListener('hass-action',e=>w.handleAction(e.composedPath()[0],hass,e.detail.config,e.detail.action));
d.body.addEventListener('show-dialog',e=>dialogs.push(e.detail.dialogParams));
d.body.addEventListener('hass-more-info',e=>details.push(e.detail.entityId));
// Run both dashboard entry points through the actual HA picker helpers.
const type='custom:native-door-card';
const pickerHass={...hass,states:{...hass.states,
  [cfg.contact]:{entity_id:cfg.contact,state:'on',attributes:{device_class:'door'}},
  [cfg.button]:{entity_id:cfg.button,state:'2026-01-01',attributes:{}}
}};
for(const field of ['contact','lock']){
  const id=cfg[field], expected={type,[field]:id};
  const stub=await w.getCardStubConfig(pickerHass,type,[id],[]);
  assert.deepEqual({...stub},expected);
  const {custom}=w.generateCardSuggestions(pickerHass,id);
  assert.equal(custom.length,1);
  assert.deepEqual({...custom[0].config},expected);
  const picked=w.tryCreateCardElement(custom[0].config);
  picked.hass=pickerHass;
  d.body.append(picked);
  picked.shadowRoot.querySelector('#door').click();
  assert.deepEqual(details,[id]);
  assert(!calls.length&&!dialogs.length);
  details.length=0;
  picked.remove();
}
assert.equal(w.generateCardSuggestions(pickerHass,cfg.button).custom.length,0);
console.log("HA By card and By entity discovery OK");
const card=d.createElement('native-door-card');card.setConfig(cfg);card.hass=hass;
d.body.append(card);
const door=card.shadowRoot.querySelector('#door'), badge=card.shadowRoot.querySelector('ha-icon-button');
const delay=(ms=10)=>new Promise(r=>setTimeout(r,ms));

await delay();
assert(card.shadowRoot.querySelector('ha-card').shadowRoot);
assert(badge.shadowRoot);
const stateIcon=badge.querySelector("ha-state-icon");
assert(stateIcon.shadowRoot);
assert.equal(stateIcon.stateObj,hass.states[cfg.lock]);
// Check the actual HA icon path, including recovery of an entity icon override.
const originalLock=hass.states[cfg.lock];
const badgePath=(el=stateIcon)=>el.shadowRoot.querySelector("ha-icon")?.shadowRoot
  .querySelector("ha-svg-icon")?.shadowRoot.querySelector("path")?.getAttribute("d");
assert(mdi.mdiLockQuestion);
for(const state of ["unavailable","unknown",null,"unlocked"]){
  if(state===null) delete hass.states[cfg.lock];
  else hass.states[cfg.lock]={...originalLock,state,attributes:{...originalLock.attributes,icon:"mdi:lock-open-variant"}};
  card.hass=hass;await delay();
  assert.equal(badgePath(),state==="unlocked"?mdi.mdiLockOpenVariant:mdi.mdiLockQuestion);
}
hass.states[cfg.lock]=originalLock;card.hass=hass;await delay();
assert.equal(badgePath(),mdi.mdiLock);
assert.equal(stateIcon.stateObj,originalLock);
assert.equal(calls.length,0);
console.log("HA lock question SVG, missing entity and icon recovery OK");

// Give both the door and an unmodified HA state icon the same live contexts.
// The control proves that the delayed and rejected lookup really takes place.
{
  const requests=[];
  let rejectIcons;
  const pending=new Promise((_,reject)=>{rejectIcons=reject});
  const boot={...hass,states:{},user:{...hass.user,is_admin:true},
    config:{...hass.config,components:["lock"],state:w.STATE_NOT_RUNNING},
    connection:{connected:true,sendMessagePromise(msg){requests.push(msg);return pending}}};
  providers.set(w.contexts.configContext,boot);
  providers.set(w.contexts.connectionContext,boot);
  const restart=d.createElement("native-door-card");
  restart.setConfig(cfg);restart.hass=boot;d.body.append(restart);
  const panel=restart.shadowRoot.querySelector("ha-card");
  const warning=restart.shadowRoot.querySelector("hui-warning");
  const lock=restart.shadowRoot.querySelector("#badge ha-state-icon");
  await delay();
  const errorCard=warning.shadowRoot.querySelector("hui-error-card");
  assert.equal(errorCard.severity,"warning");
  assert(errorCard.shadowRoot.querySelector("ha-card.warning"));
  for(const state of [w.STATE_NOT_RUNNING,"RUNNING",w.STATE_NOT_RUNNING]){
    boot.config.state=state;restart.hass=boot;
    assert(panel.hidden && !warning.hidden);
    assert.equal(warning.textContent,w.createEntityNotFoundWarning(boot.localize,boot.config));
  }
  boot.states[cfg.contact]=hass.states[cfg.contact];restart.hass=boot;await delay();
  assert(!panel.hidden && warning.hidden);
  assert.equal(badgePath(lock),mdi.mdiLockQuestion);
  const control=d.createElement("ha-state-icon");
  control.stateObj={...originalLock,state:"unlocked"};
  d.body.append(control);
  boot.states[cfg.lock]=control.stateObj;restart.hass=boot;await delay();
  assert.deepEqual(requests.map(m=>[m.type,m.category]),[["frontend/get_icons","entity_component"]]);
  assert.equal(badgePath(control),undefined);
  assert.equal(badgePath(lock),mdi.mdiLockOpenVariant);
  rejectIcons(new Error("simulated reconnect during icon lookup"));
  await delay();
  assert.equal(badgePath(lock),mdi.mdiLockOpenVariant);
  boot.config.state="RUNNING";
  for(const [state,path] of [["locked",mdi.mdiLock],["unlocking",mdi.mdiLockClock],
    ["jammed",mdi.mdiLockAlert],["unavailable",mdi.mdiLockQuestion],["unlocked",mdi.mdiLockOpenVariant]]){
    boot.states[cfg.lock]={...originalLock,state};restart.hass=boot;await delay();
    assert.equal(badgePath(lock),path,state);
  }
  assert.equal(requests.length,1);
  assert.equal(calls.length,0);
  control.remove();restart.remove();
  providers.delete(w.contexts.connectionContext);
  providers.set(w.contexts.configContext,hass);
  console.log("HA native restart warning and lock SVGs during delayed and rejected icon lookup OK");
}
card.preview=true;await delay();
assert(badge.inert);assert(!badge.disabled);
assert(!badge.shadowRoot.querySelector("ha-button").disabled);
card.preview=false;await delay();
const press=(type)=>door.dispatchEvent(new w.MouseEvent(type,{bubbles:true,cancelable:true,composed:true}));
press('mousedown');press('click');await delay();
assert.equal(dialogs.length,1);
assert.equal(dialogs[0].title,'Haustür');
assert.equal(dialogs[0].confirmText,'Öffnen');
assert.equal(dialogs[0].text,'Möchtest du die Tür aufschließen und öffnen?');
dialogs[0].cancel();await delay();
assert.equal(calls.length,0);
badge.click();await delay();
assert.deepEqual(details,['lock.test']);
press('mousedown');await delay(540);press('click');await delay();
assert.deepEqual(details,['lock.test','binary_sensor.test']);
press('mousedown');press('click');await delay();
hass.states[cfg.lock].state='unlocked';card.hass=hass;
dialogs[1].confirm();await delay();
assert.equal(calls.length,0);
await delay(510);
press('mousedown');press('click');await delay();
assert.equal(dialogs[2].title,'Haustür');
assert.equal(dialogs[2].text,'Möchtest du die Tür öffnen?');
dialogs[2].confirm();await delay();
assert.equal(calls.length,1);
console.log("HA card, icon button, gesture, action and confirmation pipeline OK",JSON.stringify(calls));
const editor=card.constructor.getConfigElement();
editor.hass=hass;editor.setConfig(cfg);d.body.append(editor);await delay(50);
const form=editor.querySelector('ha-form');
const fields=form.shadowRoot.querySelectorAll('ha-selector');
assert.equal(fields.length,2);
assert.equal(fields[0].label,'Türkontakt');
const section=name=>[...form.shadowRoot.querySelectorAll('ha-form-expandable')].find(x=>x.schema.name===name);
const exp=section('interactions');
assert(exp);
assert.deepEqual(Array.from(exp.schema.schema,x=>x.name),["tap","button","confirm","open_action","hold_action","badge_tap"]);
assert.equal(form.data.confirm,true);
console.log('Native HA form fields:',[...fields].map(x=>x.label),exp.schema.schema.map(x=>x.name));
let updated;
editor.addEventListener('config-changed',ev=>updated=ev.detail.config);
fields[1].dispatchEvent(new w.CustomEvent('value-changed',{detail:{value:'lock.other'},bubbles:true,composed:true}));
await delay();
assert.equal(updated.lock,'lock.other');
console.log("HA field -> ha-form -> config-changed OK");
// Simulate an independent lock which supports native opening.
const nativeLock='lock.side';
hass.states[nativeLock]={entity_id:nativeLock,state:'locked',attributes:{friendly_name:"Seitentür",supported_features:1}};
editor.setConfig({...cfg,lock:nativeLock});await delay(40);
const choices=()=>Array.from(form.schema.find(s=>s.name==="interactions").schema[0].selector.select.options,o=>o.label);
assert.deepEqual(choices(),["Tür öffnen","Details zum Türkontakt","Details zum Schloss","Keine Aktion"]);
editor.setConfig({contact:cfg.contact,lock:nativeLock});await delay(40);
assert.equal(choices()[0],"Tür öffnen");
const field=(panel,index)=>section(panel).shadowRoot.querySelector('ha-form').shadowRoot.querySelectorAll('ha-selector')[index];
const change=async(el,value)=>{
  el.dispatchEvent(new w.CustomEvent('value-changed',{detail:{value},bubbles:true,composed:true}));
  await delay(30);
};
assert.equal(form.data.tap,'contact');
assert.equal(form.shadowRoot.querySelectorAll('ha-selector').length,2);
const appearancePanel=section('appearance');
const interactionsPanel=section('interactions');
const refreshFeature=async flags=>{
  hass.states[nativeLock].attributes.supported_features=flags;
  editor.hass={...hass};
  await delay(40);
  assert.equal(appearancePanel,section('appearance'));
  assert.equal(interactionsPanel,section('interactions'));
};
const interaction=name=>[...section("interactions").shadowRoot.querySelector("ha-form").shadowRoot.querySelectorAll("ha-selector")].find(el=>el.schema.name===name);
await refreshFeature(0);
assert(section('lock_badge'));
assert.equal(form.shadowRoot.querySelectorAll('ha-selector').length,2);
assert(!interaction('button'));
await change(interaction('tap'),'open');
assert.equal(interaction('button').label,'Taste zum Öffnen');
assert(interaction('button').required);
assert(!interaction('confirm'));
assert(!updated.tap);
await change(interaction('button'),cfg.button);
assert.equal(updated.button,cfg.button);
assert.equal(form.data.tap,'open');
assert.equal(interaction('button').value,cfg.button);
assert(interaction('confirm'));
await refreshFeature(1);
assert(section('lock_badge'));
assert.equal(interaction('button').value,cfg.button);
await change(interaction('tap'),'contact');
assert.equal(updated.tap,'contact');
assert.equal(interaction('button').value,cfg.button);
assert(!('lock_badge' in updated));
await change(interaction('tap'),'open');
await change(interaction('confirm'),false);
assert.equal(updated.confirm,false);
await change(interaction('button'),undefined);
assert(!updated.button && !('lock_badge' in updated));
assert(!interaction('button'));
assert.equal(updated.tap,'open');
assert.equal(form.data.confirm,true);
await change(interaction('tap'),'contact');
assert.equal(form.data.tap,'contact');
assert.equal(calls.length,1);
console.log("HA conditional button, clearing and confirmation reset OK");
const appearance=name=>[...section('appearance').shadowRoot.querySelector('ha-form').shadowRoot.querySelectorAll('ha-selector')].find(el=>el.schema.name===name);
const box=name=>appearance(name).shadowRoot.querySelector('ha-selector-select').shadowRoot.querySelector('ha-select-box');
for (const index of ["door_style","view","opening_mechanism","swing","handle_style","handle","side_windows"]){
  const el=box(index);
  assert(el);
  const illustrated = ['door_style','handle_style','side_windows'].includes(appearance(index).schema.name);
  assert.equal(el.shadowRoot.querySelectorAll('img').length,illustrated ? el.options.length : 0);
  assert.equal(el.shadowRoot.querySelectorAll('.selected').length,1);
  assert.equal(el.value,appearance(index).value);
}
assert.equal(appearance('color').label,'Türfarbe');
assert(!appearance('color').helper);
const palette=appearance('color').selector.ui_color;
assert.equal(palette.default_color,'anthracite');
assert.equal(palette.extra_options.find(o=>o.value===palette.default_color).label,'Anthrazit');
assert.equal(appearance('color').value,undefined);
await change(appearance('color'),'blue-grey');
assert(!appearance('color').helper);
await change(appearance('handle'),'left');
const directions=()=>Array.from(appearance('swing').selector.select.options,o=>o.label);
const selectedDirection=()=>appearance('swing').selector.select.options.find(o=>o.value===appearance('swing').value).label;
assert.deepEqual(directions(),['Nach innen','Nach außen']);
assert.equal(selectedDirection(),'Nach innen');
await change(appearance('swing'),'away');
assert.equal(selectedDirection(),'Nach außen');
assert.equal(appearance('handle_style').label,'Griffart');
assert.deepEqual(Array.from(appearance('handle_style').selector.select.options,o=>o.value),['pull','lever','knob']);
await change(appearance('handle_style'),'lever');
assert.equal(appearance('cylinder').label,'Schließzylinder');
await change(appearance('cylinder'),true);
assert.equal(appearance('door_style').label,'Türstil');
await change(appearance('door_style'),'wood');
assert.equal(appearance('color').selector.ui_color.default_color,'oak');
// Drive the same HA radio group and the same preview instance in both directions.
const preview=d.createElement('native-door-card');
preview.preview=true;preview.hass=hass;d.body.append(preview);
const renderPreview=ev=>preview.setConfig(ev.detail.config);
editor.addEventListener("config-changed",renderPreview);
for (const style of ['modern','classic','modern','classic','glass']){
  const group=box('door_style').shadowRoot.querySelector('ha-radio-group');
  group.value=style;
  group.dispatchEvent(new w.Event('change',{bubbles:true,composed:true}));
  await delay(30);
  assert.equal(updated.door_style??'modern',style);
  assert.equal(box('door_style').value,style);
  const classic=preview.shadowRoot.querySelector('#classic');
  assert.equal(classic.hasAttribute("hidden"),style!=='classic');
  if(style==='classic'){
    assert.equal(classic.getAttribute('d').match(/Z/g).length,6);
    assert.equal(classic.getAttribute('fill'),'none');
  }
}
assert.equal(appearance('opening_mechanism').label,'Öffnungsart');
assert.equal(box('opening_mechanism').value,'hinged');
await change(appearance('opening_mechanism'),'pivot');
assert.equal(updated.opening_mechanism,'pivot');
assert.equal(box('opening_mechanism').value,'pivot');
const previewScene=id=>preview.shadowRoot.getElementById(id).getAttribute("href");
assert.equal(previewScene("pane"),"#garden");
await change(appearance('side_windows'),'left');
await change(appearance('frosted'),true);
assert.equal(appearance('follow_sun').label,'Sonnenstand folgen');
assert.equal(appearance('follow_sun').value,false);
await change(appearance('follow_sun'),true);
assert.equal(updated.follow_sun,true);
const beforeView=JSON.parse(JSON.stringify(updated));
await change(appearance('view'),'outside');
assert.deepEqual(JSON.parse(JSON.stringify(updated)),{...beforeView,view:'outside'});
for(const id of ["opening-view","pane","sidelights"])assert.equal(previewScene(id),"#hallway");
assert.equal(preview.shadowRoot.querySelector("#sidelights").getAttribute("filter"),"url(#blur)");
assert.equal(updated.side_windows,'left');
assert.equal(updated.opening_mechanism,'pivot');
assert.equal(updated.follow_sun,true);
await change(appearance('follow_sun'),false);
assert(!('follow_sun' in updated));
assert.equal(updated.frosted,true);
assert.equal(updated.door_style,'glass');
assert.deepEqual(directions(),['Nach innen','Nach außen']);
assert.equal(selectedDirection(),'Nach innen');
assert.equal(updated.swing,'away');
await change(appearance('view'),'inside');
assert.equal(previewScene("pane"),"#garden");
assert.equal(previewScene("opening-view"),"#garden");
assert.equal(previewScene("sidelights"),"#landscape");
assert.equal(updated.opening_mechanism,'pivot');
await change(appearance('opening_mechanism'),'hinged');
assert(!('opening_mechanism' in updated));
editor.removeEventListener("config-changed",renderPreview);
preview.remove();
console.log('HA style, viewing side and frosted window preview round trip OK');
assert.equal(selectedDirection(),'Nach außen');
assert.equal(updated.side_windows,'left');
assert.equal(updated.frosted,true);
await change(field('interactions',0),'open');
assert.equal(updated.tap,'open');
assert.equal(updated.color,'blue-grey');
assert.equal(updated.handle,'left');
assert.equal(updated.swing,'away');
assert.equal(updated.handle_style,'lever');
assert.equal(updated.cylinder,true);
card.setConfig(updated);await delay();
press('mousedown');press('click');await delay();
assert.equal(dialogs.at(-1).title,'Seitentür');
assert.equal(calls.length,1);
dialogs.at(-1).confirm();await delay();
assert.deepEqual(JSON.parse(JSON.stringify(calls[1])),['lock','open',{},{entity_id:nativeLock}]);
await change(form.shadowRoot.querySelectorAll('ha-selector')[1],undefined);
assert(!updated.lock && !updated.button && !updated.tap);
assert.equal(form.shadowRoot.querySelectorAll('ha-selector').length,2);
card.setConfig(updated);await delay();
assert(badge.parentElement.hidden);
press('mousedown');press('click');await delay();
assert.equal(details.at(-1),cfg.contact);
assert.equal(calls.length,2);
console.log("HA appearance, native open confirmation, sensor-only details OK");
// Run the badge through HA's real action handler, including a long press
// on a nested icon and a touch release. Use an isolated, simulated lock.
const third="lock.badge";
hass.states[third]={entity_id:third,state:"unlocked",attributes:{friendly_name:"Badge test"}};
hass.states["button.badge"]={state:"unknown"};
editor.setConfig({...cfg,lock:third,button:"button.badge"});await delay(40);
await change(interaction("badge_tap"),"lock");
assert.equal(updated.badge_action.action,"lock");
assert(!interaction("badge_tap").helper);
assert.equal(interaction("badge_hold_action").label,"Schlosssymbol gedrückt halten");
assert.equal(form.data.confirm,true);
card.setConfig(updated);await delay();
const pressBadge=type=>stateIcon.dispatchEvent(new w.MouseEvent(type,{bubbles:true,cancelable:true,composed:true}));
pressBadge("mousedown");await delay(545);pressBadge("click");await delay();
assert.equal(details.at(-1),third);assert.equal(calls.length,2);
pressBadge("mousedown");pressBadge("click");await delay();
assert.deepEqual(JSON.parse(JSON.stringify(calls[2])),["lock","lock",{},{entity_id:third}]);
assert.equal(stateIcon.icon,"mdi:lock-clock");
hass.states[third].state="locked";card.hass=hass;
assert.equal(stateIcon.icon,"mdi:lock");
assert.equal(stateIcon.stateObj.state,"locked");
const touchLock="lock.touch";
hass.states[touchLock]={entity_id:touchLock,state:"unlocked",attributes:{}};
card.setConfig({...updated,lock:touchLock});await delay();
const touch=type=>badge.dispatchEvent(new w.Event(type,{bubbles:true,cancelable:true,composed:true}));
touch("touchstart");await delay(550);touch("touchend");await delay();
assert.equal(details.at(-1),touchLock);assert.equal(calls.length,3);
touch("touchstart");touch("touchcancel");touch("touchend");await delay();assert.equal(calls.length,3);
touch("touchstart");touch("touchend");await delay();
assert.deepEqual(JSON.parse(JSON.stringify(calls[3])),["lock","lock",{},{entity_id:touchLock}]);
assert.equal(calls.length,4);
console.log("HA lock editor, nested badge click, touch, hold, cancellation and state update OK");
// Start with an unconfigured card and exercise the real HA editor as it
// moves between lock-only, paired, and lock-only again.
editor.setConfig({});card.setConfig({});await delay(40);
const primary=()=>[...form.shadowRoot.querySelectorAll('ha-selector')];
const panels=()=>[...form.shadowRoot.querySelectorAll('ha-form-expandable')].map(e=>e.schema.name);
assert.equal(primary().length,2);
assert.deepEqual(panels(),[]);
assert(!card.shadowRoot.querySelector("ha-alert").hidden);
assert(card.shadowRoot.querySelector("ha-alert").shadowRoot);
await change(primary()[1],nativeLock);
assert.equal(updated.lock,nativeLock);
assert.deepEqual(panels(),["appearance","interactions","batteries","lock_badge"]);
assert.equal(form.data.tap,"lock");
assert(!appearance('opening_mechanism'));assert(!appearance('swing'));
assert.equal(field('interactions',0).label,'Tür antippen');
assert.deepEqual(choices(),["Details zum Schloss","Keine Aktion"]);
assert.equal(field('interactions',1).label,'Tür gedrückt halten');
assert.equal(field('interactions',2).label,'Schlosssymbol antippen');
assert.equal(field('interactions',3),undefined);
card.setConfig(updated);await delay();
const previousDialogs=dialogs.length, previousDetails=details.length;
press("mousedown");press("click");await delay();
badge.click();await delay();
assert.deepEqual(details.slice(previousDetails),[nativeLock,nativeLock]);
assert.equal(dialogs.length,previousDialogs);
await change(primary()[0],cfg.contact);
assert.equal(form.data.tap,"contact");
assert.deepEqual(panels(),["appearance","interactions","batteries","lock_badge"]);
assert(appearance('opening_mechanism'));assert(appearance('swing'));
await change(field('interactions',0),'open');
await change(field('interactions',1),false);
await change(field('interactions',4),'lock');
assert.equal(updated.confirm,false);
assert.equal(updated.badge_action.action,'lock');
await change(primary()[0],undefined);
assert.deepEqual(panels(),["appearance","interactions","batteries","lock_badge"]);
assert(!appearance('opening_mechanism'));assert(!appearance('swing'));assert(!updated.confirm && !updated.badge_action && !updated.contact);
assert.equal(form.data.tap,'lock');
assert.equal(form.data.badge_tap,'more-info');
assert.equal(calls.length,4);
assert(!appearance("neutral_conditions"));
const lockPanel=section("lock_badge").shadowRoot.querySelector("ha-expansion-panel");
assert.equal(lockPanel.expanded,false);
assert.equal(lockPanel.querySelector('[slot="header"]').textContent.trim(),"Schlosssymbol");
lockPanel.expanded=true;
await delay(30);
assert(!lockPanel.querySelector("ha-form").shadowRoot.querySelector("ha-form-constant"));
const conditionField=()=>field("lock_badge",0).shadowRoot.querySelector("ha-selector-condition");
const nativeConditions=()=>conditionField().shadowRoot.querySelector("ha-automation-condition");
const conditionIntro=()=>conditionField().shadowRoot.querySelector("label");
assert.equal(conditionIntro().textContent,"Entriegeltes Schloss grau anzeigen, wenn");
assert.equal(conditionIntro().firstElementChild.style.paddingBlockEnd,"var(--ha-space-3)");
assert.equal(conditionIntro().firstElementChild.style.fontWeight,"var(--ha-font-weight-normal)");
w.HTMLElement.prototype.scrollIntoView=()=>{};
nativeConditions().shadowRoot.querySelector(".buttons ha-button").click();
assert.equal(dialogs.at(-1).type,"condition");
dialogs.at(-1).add("template");
await delay(60);
assert.equal(updated.neutral_conditions[0].condition,"template");
assert.equal(updated.neutral_conditions[0].value_template,"");
const rules=[{condition:"template",value_template:"{{ true }}"}];
const templateInput=["ha-automation-condition-row","ha-automation-condition-editor",
  "ha-automation-condition-template","ha-form","ha-selector"].reduce((el,tag)=>{
    const child=el.shadowRoot.querySelector(tag);
    assert(child,tag);
    return child;
  },nativeConditions());
assert(templateInput.selector.template);
const jinja=templateInput.shadowRoot.querySelector("ha-selector-template").shadowRoot.querySelector("ha-code-editor");
assert.equal(jinja.getAttribute("mode"),"jinja2");
assert(jinja.hasTest);
assert(jinja.shadowRoot.querySelector(".cm-content"));
assert(!("lock_badge" in updated));
jinja.codemirror.dispatch({changes:{from:0,insert:rules[0].value_template}});
await delay(60);
assert.deepEqual(JSON.parse(JSON.stringify(updated.neutral_conditions)),rules);
assert.equal(nativeConditions().conditions.length,1);
const row=nativeConditions().shadowRoot.querySelector("ha-automation-condition-row");
const toggleYaml=async()=>{
  const menu=row.shadowRoot.querySelector("ha-dropdown");
  const item=menu.querySelector('ha-dropdown-item[value="toggle_yaml_mode"]');
  assert(item);
  menu.dispatchEvent(new w.CustomEvent("wa-select",{detail:{item},bubbles:true,composed:true}));
  await delay(50);
};
await toggleYaml();
const conditionEditor=()=>row.shadowRoot.querySelector("ha-automation-condition-editor").shadowRoot;
assert(conditionEditor().querySelector("ha-yaml-editor"));
await toggleYaml();
assert(conditionEditor().querySelector("ha-automation-condition-template"));
assert.deepEqual(JSON.parse(JSON.stringify(updated.neutral_conditions)),rules);
assert(lockPanel.expanded);
assert.equal(conditionIntro().textContent,"Entriegeltes Schloss grau anzeigen, wenn");
console.log("HA lock badge conditions, Jinja code editor and per-condition YAML toggle OK");
await change(appearance("view"),"outside");
assert.deepEqual(JSON.parse(JSON.stringify(updated.neutral_conditions)),rules);
const configured={...cfg,view:"inside",handle:"right",handle_style:"knob",other_handle:"lever",
  opening_mechanism:"pivot",swing:"away",side_windows:"left",frosted:true,door_style:"glass",
  color:"blue-grey",follow_sun:true,cylinder:true,confirm:false,neutral_conditions:rules,
  badge_action:{action:"lock"},badge_hold_action:{action:"none"},grid_options:{columns:6}};
editor.setConfig(structuredClone(configured));await delay(60);
const selectBox=async(name,value)=>{
  const group=box(name).shadowRoot.querySelector('ha-radio-group');
  group.value=value;
  group.dispatchEvent(new w.Event('change',{bubbles:true,composed:true}));
  await delay(30);
  assert.equal(box(name).value,value);
};
const snapshot=()=>JSON.parse(JSON.stringify(updated));
await selectBox("view","outside");
assert.deepEqual(snapshot(),{...configured,view:"outside"});
assert.equal(selectedDirection(),"Nach innen");
await selectBox("swing","toward");
assert.equal(selectedDirection(),"Nach außen");
assert(!("swing" in updated));
await selectBox("swing","away");
assert.deepEqual(snapshot(),{...configured,view:"outside"});
await selectBox("side_windows","none");
assert(!appearance("frosted"));
assert.deepEqual(snapshot(),{...configured,view:"outside",side_windows:"none"});
await selectBox("side_windows","left");
assert.equal(appearance("frosted").value,true);
await selectBox("view","inside");
assert.deepEqual({view:"inside",...snapshot()},configured);
await change(nativeConditions(),[]);
assert(!("neutral_conditions" in updated));
const {view,neutral_conditions,...remaining}=configured;
assert.deepEqual(snapshot(),remaining);
editor.setConfig({contact:cfg.contact});
await delay(40);
assert.deepEqual(panels(),["appearance","interactions","batteries"]);
assert(!section("lock_badge"));
assert.equal(calls.length,4);
console.log("HA native condition selector, nested event, unrelated edit and clearing OK");
console.log("HA empty setup, lock-only controls, panel ordering and safe contact removal OK");
const batteryPanel=()=>section("batteries").shadowRoot.querySelector("ha-expansion-panel");
batteryPanel().expanded=true;
await delay(30);
assert.equal(batteryPanel().querySelector('[slot="header"]').textContent.trim(),"Batterien");
assert.equal(field("batteries",0).value,"low");
assert.equal(field("batteries",1).schema.name,"contact_battery");
assert(!field("batteries",2));
editor.setConfig({...cfg,contact_battery:"sensor.a",lock_battery:"sensor.b",neutral_conditions:rules});
await delay(40);
assert.equal(field("batteries",2).schema.name,"lock_battery");
assert(!batteryPanel().querySelector("p"));
assert.deepEqual(Array.from(field("batteries",0).schema.selector.select.options,x=>x.value),["low","always","never"]);
await change(field("batteries",0),"never");
assert(!field("batteries",1));assert(!batteryPanel().querySelector("p"));
assert.equal(updated.battery_badge,"never");
assert.equal(updated.contact_battery,"sensor.a");assert.equal(updated.lock_battery,"sensor.b");
await change(appearance("view"),"outside");
await change(field("batteries",0),"always");
assert.equal(updated.battery_badge,"always");
assert.equal(field("batteries",1).value,"sensor.a");assert.equal(field("batteries",2).value,"sensor.b");
assert.deepEqual(JSON.parse(JSON.stringify(updated.neutral_conditions)),rules);
await change(field("batteries",0),"low");
assert(!("battery_badge" in updated));assert(!("batteries" in updated));
assert.equal(updated.view,"outside");
console.log("HA battery visibility dropdown, hidden overrides and lock badge conditions OK");
// Exercise the real HA dialog, list rows, badge and native More Info event.
w.HTMLElement.prototype.getAnimations=()=>[];
w.HTMLElement.prototype.animate=()=>({finished:Promise.resolve(),cancel(){},addEventListener(){}});
w.HTMLDialogElement.prototype.showModal=function(){this.open=true};
w.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new w.Event('close'))};
const batteryCard=d.createElement("native-door-card");
batteryCard.layout="grid";
const smallest={...cfg,grid_options:{columns:2,rows:1}};
batteryCard.setConfig(smallest);
assert(batteryCard.hasAttribute("fixed-rows"));
const batteryHass={...hass,states:{...hass.states},entities:{},formatEntityState:s=>s.state+" %"};
for(const [field,level] of [["contact","12"],["lock","96"]]){
  const id="sensor."+field;
  batteryHass.entities[cfg[field]]={device_id:field};
  batteryHass.entities[id]={device_id:field};
  batteryHass.states[id]={entity_id:id,state:level,attributes:{device_class:"battery",unit_of_measurement:"%"}};
}
editor.setConfig(cfg);
editor.hass=batteryHass;await delay(40);
assert.equal(field("batteries",1).value,"sensor.contact");
assert.equal(field("batteries",2).value,"sensor.lock");
await change(field("batteries",0),"always");
assert(!("lock_battery" in updated || "contact_battery" in updated));
await change(field("batteries",1),"sensor.lock");
assert.equal(updated.contact_battery,"sensor.lock");
assert(!("lock_battery" in updated));
await change(field("batteries",1),undefined);
assert.equal(field("batteries",1).value,"sensor.contact");
assert(!("contact_battery" in updated));
await change(field("batteries",2),undefined);
assert.equal(field("batteries",2).value,"sensor.lock");
assert(!("lock_battery" in updated));
console.log("HA native form shows discovered batteries and restores them on clear without pinning IDs");
batteryCard.hass=batteryHass;d.body.append(batteryCard);await delay();
const batteryButton=batteryCard.shadowRoot.querySelector("#batteryTarget ha-icon-button");
assert(!batteryButton.parentElement.hidden);
for(const grid_options of [{columns:6,rows:"auto"},smallest.grid_options]){
  batteryCard.setConfig({...cfg,grid_options});
  assert.equal(batteryCard.hasAttribute("fixed-rows"),grid_options.rows===1);
  assert.equal(batteryCard.shadowRoot.querySelector("#batteryTarget ha-icon-button"),batteryButton);
}
batteryButton.click();assert.equal(details.at(-1),"sensor.contact");
batteryHass.states["sensor.lock"].state="16";batteryCard.hass=batteryHass;
for(const mobile of [false,true]){
  w.matchMedia=query=>({matches:mobile&&query.includes("max-width"),addListener(){},removeListener(){},addEventListener(){},removeEventListener(){}});
  batteryButton.click();await delay(60);
  const chooser=batteryCard.shadowRoot.querySelector("ha-adaptive-dialog");
  assert.equal(chooser.mode,mobile?"bottom-sheet":"dialog");
  assert.equal(chooser.children.length,2);
  assert.equal(chooser.firstElementChild.textContent,"12 %");
  assert.equal(chooser.lastElementChild.textContent,"16 %");
  const count=details.length;
  chooser.lastElementChild.activate();await delay(30);
  assert(!chooser.open);
  // jsdom has no transition engine. Finish the Web Awesome hide animation.
  if(chooser.isConnected){
    const sheet=chooser.shadowRoot.querySelector(mobile?"ha-bottom-sheet":"ha-dialog");
    sheet.shadowRoot.querySelector(mobile?"wa-drawer":"wa-dialog").dispatchEvent(new w.Event("wa-after-hide"));
  }
  assert(!chooser.isConnected);assert.equal(details.length,count+1);assert.equal(details.at(-1),"sensor.lock");
}
batteryHass.states["sensor.lock"].state="80";batteryHass.states["sensor.contact"].state="81";
batteryCard.hass=batteryHass;assert(batteryButton.parentElement.hidden);
assert.equal(calls.length,4);
batteryCard.setConfig({...cfg,battery_badge:"always"});
assert(!batteryButton.parentElement.hidden);
for(const value of [0,5,6,10,15,20,20.1,35,45,65,69.9,70,75,90,95,96,100]){
  batteryHass.states["sensor.contact"].state="100";
  batteryHass.states["sensor.lock"].state=String(value);
  batteryCard.hass=batteryHass;
  assert.equal(batteryButton.querySelector("ha-state-icon").icon,w.batteryLevelIcon(value));
  assert.equal(batteryCard.shadowRoot.querySelector("#batteryBadge").style.getPropertyValue("--status"),
    "var("+w.batteryStateColorProperty(String(value))+")");
}
batteryHass.states["sensor.lock"].state="5";batteryCard.hass=batteryHass;
batteryButton.click();await delay(60);
const both=batteryCard.shadowRoot.querySelector("ha-adaptive-dialog");
assert.equal(both.headerTitle,"Batterien");
assert.equal(both.firstElementChild.headline,"Schloss");
assert.equal(both.firstElementChild.supportingText,"Niedriger Batteriestand");
assert.equal(both.firstElementChild.textContent,"5 %");
assert.equal(both.lastElementChild.textContent,"100 %");
batteryCard.setConfig({...cfg,battery_badge:"never"});
assert(!both.isConnected&&batteryButton.parentElement.hidden);
assert.equal(calls.length,4);
console.log("HA native battery icons, priority and visibility modes OK");
console.log("HA battery More Info, desktop dialog, mobile bottom sheet and recovery OK");
w.close()
})().catch(err=>{console.error(err);process.exit(1)});
