// Use a local Home Assistant frontend checkout with its dependencies installed.
// Exercise the real form, selector wrappers, button and action dispatcher.
// Split chunks (picker interiors and dialog rendering) stay outside this DOM test.
const {JSDOM}=require("jsdom");
const esbuild=require("esbuild");
if(!process.argv[2]) throw Error("Pass the HA frontend directory as the first argument");
const root=require("node:path").resolve(process.argv[2]);
(async()=>{
const src=`
import './components/ha-card';
import './components/ha-form/ha-form';
import './components/ha-form/ha-form-expandable';
import './components/ha-icon-button';
import './components/ha-state-icon';
import './components/ha-ripple';
import './panels/lovelace/common/directives/action-handler-directive';
import {handleAction} from './panels/lovelace/common/handle-action';
window.handleAction=handleAction;
`;
const bundle=await esbuild.build({stdin:{contents:src,resolveDir:root+'/src',loader:'ts'},bundle:true,tsconfig:root+'/tsconfig.json',format:'iife',target:'es2022',write:false,conditions:['ha-source'],logLimit:5,
define:{__STATIC_PATH__:'"/static/"',__DEV__:'false',__DEMO__:'false',__BUILD__:'"latest"',__VERSION__:'"2026.12"'},
plugins:[{name:'no-split',setup(build){
 build.onResolve({filter:/.*/},args=>args.kind==='dynamic-import'?{path:'stub',namespace:'lazy'}:null);
 build.onLoad({filter:/.*/,namespace:'lazy'},()=>({contents:'export default {}'}));}}]});
const fs=require('fs'), assert=require('node:assert/strict');
const dom=new JSDOM('<!doctype html><body></body>',{runScripts:"outside-only",pretendToBeVisual:true,url:"http://localhost/"});
const w=dom.window,d=w.document;
w.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){}});
w.ResizeObserver=w.IntersectionObserver=class{observe(){} unobserve(){} disconnect(){}};
// Resolve the HA icon chunk locally, without a running Home Assistant server.
const mdi=require(require.resolve("@mdi/js",{paths:[root]}));
w.fetch=async url=>{
  assert.match(url,/^\/static\/mdi\//);
  return {json:async()=>({lock:mdi.mdiLock,"lock-alert":mdi.mdiLockAlert,"lock-clock":mdi.mdiLockClock})};
};
w.CSS={supports:()=>false,escape:s=>s};
Object.assign(w.ElementInternals.prototype,{setValidity(){}, setFormValue(){}, validity:{valid:true}, checkValidity(){return true},reportValidity(){return true}});
w.eval(bundle.outputFiles[0].text);
w.eval(fs.readFileSync(require.resolve('../entrance-card.js'),'utf8'));
const hass={language:'de',states:{'lock.test':{entity_id:'lock.test',attributes:{friendly_name:"Haustür"},state:'locked'},'binary_sensor.test':{state:'off'},'button.test':{state:'unknown'}},callService(...args){calls.push(args)},user:{id:"test"}};
const cfg={contact:'binary_sensor.test',lock:'lock.test',button:'button.test'};
let calls=[],dialogs=[],details=[];
const card=d.createElement('entrance-card');card.setConfig(cfg);card.hass=hass;
d.body.addEventListener('hass-action',e=>w.handleAction(e.composedPath()[0],hass,e.detail.config,e.detail.action));
d.body.addEventListener('show-dialog',e=>dialogs.push(e.detail.dialogParams));
d.body.addEventListener('hass-more-info',e=>details.push(e.detail.entityId));
d.body.append(card);
const door=card.shadowRoot.querySelector('#door'), badge=card.shadowRoot.querySelector('ha-icon-button');
const delay=(ms=10)=>new Promise(r=>setTimeout(r,ms));

await delay();
assert(card.shadowRoot.querySelector('ha-card').shadowRoot);
assert(badge.shadowRoot);
const stateIcon=badge.querySelector("ha-state-icon");
assert(stateIcon.shadowRoot);
assert.equal(stateIcon.stateObj,hass.states[cfg.lock]);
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
assert.equal(fields.length,3);
assert.equal(fields[0].label,'Türkontakt');
const exp=form.shadowRoot.querySelector('ha-form-expandable');
assert(exp);
assert.deepEqual(Array.from(exp.schema.schema,x=>x.name),["tap","confirm","open_action","hold_action","badge_action"]);
assert.equal(form.data.confirm,true);
console.log('Native HA form fields:',[...fields].map(x=>x.label),exp.schema.schema.map(x=>x.name));
let updated;
editor.addEventListener('config-changed',ev=>updated=ev.detail.config);
fields[1].dispatchEvent(new w.CustomEvent('value-changed',{detail:{value:'lock.other'},bubbles:true,composed:true}));
await delay();
assert.equal(updated.lock,'lock.other');
console.log("HA field -> ha-form -> config-changed OK");
w.close()
})().catch(err=>{console.error(err);process.exit(1)});
