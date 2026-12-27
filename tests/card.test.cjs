const {test} = require("node:test");
const assert = require("node:assert/strict");
const {readFileSync} = require("node:fs");
const {JSDOM} = require("jsdom");
const source = readFileSync(require.resolve("../native-entrance-card.js"), "utf8");
const config = {type:"custom:entrance-card",contact:"binary_sensor.door",lock:"lock.door",button:"button.release"};

function fixture(t, options = {}) {
  const dom = new JSDOM("<!doctype html><body></body>", {runScripts:"outside-only",pretendToBeVisual:true});
  const w = dom.window, d=w.document;
  t.after(() => w.close());
  let clock=0, seq=0;
  const timers=new Map();
  w.setTimeout=(fn,ms)=>{timers.set(++seq,{at:clock+ms,fn});return seq;};
  w.clearTimeout=id=>timers.delete(id);
  w.requestAnimationFrame=fn=>w.setTimeout(()=>fn(clock),16);
  w.cancelAnimationFrame=w.clearTimeout;
  w.performance.now=()=>clock;
  w.matchMedia=()=>({matches:true});
  const advance=ms=>{
    const end=clock+ms;
    for(;;) {
      const job=[...timers].filter(([,v])=>v.at<=end).sort((a,b)=>a[1].at-b[1].at)[0];
      if(!job)break;
      timers.delete(job[0]);clock=job[1].at;job[1].fn();
    }
    clock=end;
  };
  w.customElements.define("action-handler",class extends w.HTMLElement{
    bind(el,opts){assert.equal(opts.hasHold,true);el.addEventListener("click",()=>gesture("tap",el));}
  });
  w.eval(source);
  const calls=[],actions=[],toasts=[];
  const event=(el,name,detail)=>el.dispatchEvent(new w.CustomEvent(name,{detail,bubbles:true,composed:true}));
  d.body.addEventListener("hass-action",e=>actions.push(e.detail.config));
  d.body.addEventListener("hass-notification",e=>toasts.push(e.detail.message));
  const hass={connected:true,connection:{connected:true},language:"de",themes:{darkMode:false},user:{id:"u"},
    states:{[config.contact]:{state:"off"},[config.lock]:{state:"locked",attributes:{friendly_name:"Haustür"}},
      [config.button]:{state:"unknown"}},callService:async(...a)=>calls.push(a)};
  const add=()=>{const c=d.createElement("entrance-card");c.hass=hass;c.setConfig({...config,...options});d.body.append(c);return c;};
  const card=add(), root=card.shadowRoot, find=s=>root.querySelector(s);
  function gesture(action,el=find("#door")){event(el,"action",{action});}
  const tap=()=>find("#door").click();
  const confirm=(action=actions.at(-1)?.tap_action,c=card)=>event(c,"ll-custom",action);
  const update=(contact,lock,button)=>{
    for (const [k,v] of Object.entries({contact,lock,button})) if(v!==undefined)hass.states[config[k]].state=v;
    card.hass=hass;
  };
  const icon=()=>find("#badge ha-state-icon").icon ?? find("#badge ha-state-icon").stateObj.state;
  const face=()=>find("#face").getAttribute("d");
  return {w,d,card,hass,find,add,gesture,tap,confirm,update,icon,face,actions,calls,toasts,event,advance};
}

test("all four states and warning delay with no optimistic animation",t=>{
  const {face,icon,update,advance}=fixture(t);
  const closed=face();
  assert.equal(icon(),"locked");
  update("off","unlocked");assert.equal(icon(),"unlocked");assert.equal(face(),closed);
  update("on");const open=face();assert.notEqual(open,closed);
  update("on","locked");advance(2999);assert.equal(icon(),"mdi:lock-clock");
  update("off");advance(100);assert.equal(icon(),"locked");
  update("on");advance(3000);assert.equal(icon(),"mdi:lock-alert");assert.equal(face(),open);
  update("on","unlocked");assert.equal(icon(),"unlocked");
});

test("press only after HA confirms the exact request, once, and only on the configured button",async t=>{
  const {tap,actions,calls,confirm,face,advance,update}=fixture(t);
  const closed=face();tap();tap();assert.equal(actions.length,1);assert.equal(calls.length,0);
  const token=actions[0].tap_action;
  assert.equal(token.confirmation.text,"Möchtest du die Tür aufschließen und öffnen?");
  confirm({...token});assert.equal(calls.length,0);
  confirm(token);confirm(token);tap();assert.equal(calls.length,1);assert.equal(actions.length,1);
  assert.deepEqual(JSON.parse(JSON.stringify(calls[0])),["button","press",{},{entity_id:"button.release"}]);
  await new Promise(setImmediate);assert.equal(face(),closed);update("off","unlocked");assert.equal(face(),closed);
  advance(5000);tap();assert.equal(actions.length,2);
});
test("open tap, hold and badge isolate their targets",t=>{
  const {tap,find,gesture,actions,calls,update}=fixture(t);
  gesture("hold");find("ha-icon-button").click();update("on");tap();
  assert.deepEqual(actions.map(v=>v.entity),[config.contact,config.lock,config.contact]);
  assert(actions.every(a=>a.tap_action.action==="more-info"));assert.equal(calls.length,0);
});
test("preview, missing contact, unavailable lock, jam and transient lock states never unlatch",t=>{
  const {card,hass,tap,update,calls,toasts}=fixture(t,{confirm:false});
  card.preview=true;tap();card.preview=false;card.editMode=true;tap();card.editMode=false;
  for(const s of ["unknown","unavailable","opening","unlocking","locking","open","jammed"]){update("off",s);tap();}
  for(const s of ["on","unknown","unavailable"]){update(s,"unlocked");tap();}
  update("off","locked","unavailable");tap();update("off","locked","unknown");
  hass.connected=false;card.hass=hass;tap();hass.connected=true;delete hass.states[config.contact];card.hass=hass;tap();
  assert.equal(calls.length,0);assert(toasts.length>0);
});
for (const reason of ["opened","offline","changed","reconnected","reconfigured","detached","expired","another user"]) {
  test("invalidates old confirmation when "+reason,t=>{
    const {tap,confirm,actions,calls,card,hass,d,update,advance}=fixture(t);
    tap();const action=actions[0].tap_action;
    if(reason==="opened"){update("on");update("off");}
    if(reason==="offline"){hass.connected=false;update();hass.connected=true;update();}
    if(reason==="changed")update("off","unlocked");
    if(reason==="reconnected"){hass.connection={};update();}
    if(reason==="reconfigured")card.setConfig({...config,button:"button.different"});
    if(reason==="detached"){card.remove();d.body.append(card);}
    if(reason==="expired")advance(61000);
    if(reason==="another user"){card.hass={...hass,user:{id:"other"}};}
    confirm(action);assert.equal(calls.length,0);
  });
}
test("a second card shares the same button interlock",async t=>{
  const {tap,add,calls,advance}=fixture(t,{confirm:false});
  const other=add().shadowRoot.querySelector("#door");
  tap();other.click();assert.equal(calls.length,1);assert.equal(other.getAttribute("aria-busy"),"true");
  await new Promise(setImmediate);advance(5000);assert.equal(other.getAttribute("aria-busy"),"false");
  other.click();assert.equal(calls.length,2);
});
test("rejected service surfaces a native notification and re-enables taps",async t=>{
  const {hass,tap,toasts,find}=fixture(t,{confirm:false});
  hass.callService=async()=>{throw Error("denied")};tap();await new Promise(setImmediate);
  assert.match(toasts[0],/nicht geöffnet/);assert.equal(find("#door").getAttribute("aria-busy"),"false");
});
test("fast reversal, dark mode and unknown contact",t=>{
  const {w,hass,card,face,update,advance,find}=fixture(t);
  w.matchMedia=()=>({matches:false});const closed=face();
  update("on");advance(128);assert.notEqual(face(),closed);update("off");advance(480);assert.equal(face(),closed);
  hass.themes.darkMode=true;update("unknown");assert(find("ha-card").classList.contains("dark"));
  assert.equal(find("#notice"),null);
  update("on","locked");card.remove();advance(4000);
  assert.equal(find("#badge ha-state-icon").icon ?? find("#badge ha-state-icon").stateObj.state,"mdi:lock-clock");
});
test("native editor preserves layout, visibility and clears removed fields",t=>{
  const {card,hass,d,event}=fixture(t);
  const e=card.constructor.getConfigElement();e.hass=hass;e.setConfig({...config,grid_options:{columns:6},visibility:[{condition:"state"}]});d.body.append(e);
  const form=e.querySelector("ha-form");
  assert.equal(form.computeLabel(form.schema[0]),"Türkontakt");
  assert.deepEqual(Array.from(form.schema.slice(0,3),v=>v.selector.entity.filter.domain),["binary_sensor","lock","button"]);
  let saved;e.addEventListener("config-changed",ev=>saved=ev.detail.config);
  event(form,"value-changed",{value:{...form.data,button:undefined,tap:"contact",confirm:false}});
  assert.equal(saved.grid_options.columns,6);assert.equal(saved.visibility.length,1);assert.equal(saved.confirm,false);
  assert(!("button" in saved));assert.equal(form.schema[2].required,false);
  assert(!form.schema[3].schema.some(v=>v.name==="confirm"));
  e.hass={...hass,language:"fr"};assert.equal(form.computeLabel(form.schema[0]),"Door contact");
});
test("invalid inputs do not become commands",t=>{
  const {card,tap,calls}=fixture(t);
  for(const props of [{button:"switch.x"},{button:"button.x,button.y"},{contact:"lock.x"},{confirm:"false"},{badge_action:{action:"toggle"}}]){
    assert.throws(()=>card.setConfig({...config,...props}));tap();
  }
  assert.equal(calls.length,0);
});
test("custom actions, translation and two independent resources",t=>{
  const {w,card,hass,actions,find,tap,gesture,update}=fixture(t,{tap:"lock",badge_action:{action:"none"},open_action:{action:"navigate",navigation_path:"/home"},hold_action:{action:"none"}});
  w.eval(source);assert.equal(w.customCards.length,1);
  hass.language="en";update();tap();find("ha-icon-button").click();gesture("hold");
  update("on");tap();assert.equal(actions.length,2);assert.equal(actions[0].entity,config.lock);
  assert.equal(actions[1].tap_action.navigation_path,"/home");
  assert.equal(card.getGridOptions().rows,"auto");
});
test("an open door never triggers a press, even when confirmation is disabled",t=>{
  const {tap,update,advance,icon,actions,calls}=fixture(t,{confirm:false});
  update("on","locked");advance(3001);tap();
  assert.equal(icon(),"mdi:lock-alert");
  assert.equal(actions[0].entity,config.contact);
  assert.equal(calls.length,0);
});
test("confirming a second time on another copy cannot reuse the first confirmation",async t=>{
  const {tap,confirm,add,actions,calls,advance}=fixture(t);
  const c=add();tap();c.shadowRoot.querySelector("#door").click();
  confirm(actions[0].tap_action);await new Promise(setImmediate);advance(6000);
  confirm(actions[1].tap_action,c);
  assert.equal(calls.length,1);
});
test("the editor shows only the confirmation switch and retires legacy text on edit",t=>{
  const legacy={...config,confirm_text:"Haustür öffnen?"};
  const {card,hass,d,tap,actions,event,calls}=fixture(t,legacy);
  tap();
  assert.equal(actions[0].tap_action.confirmation.text,"Möchtest du die Tür aufschließen und öffnen?");
  assert.equal(calls.length,0);
  const editor=card.constructor.getConfigElement();editor.hass=hass;
  editor.setConfig(legacy);d.body.append(editor);
  const form=editor.querySelector("ha-form");
  const controls=()=>Array.from(form.schema[3].schema,v=>v.name).filter(k=>k.startsWith("confirm"));
  assert.deepEqual(controls(),["confirm"]);
  assert.equal(form.data.confirm,true);
  let saved;
  editor.addEventListener("config-changed",e=>saved=e.detail.config);
  for(const enabled of [false,true]){
    event(form,"value-changed",{value:{...form.data,confirm:enabled}});
    assert.deepEqual(controls(),["confirm"]);
    assert.equal(form.data.confirm,enabled);
    assert.equal(saved.confirm??true,enabled);
    assert(!("confirm_text" in saved));
  }
  assert.equal(legacy.confirm_text,"Haustür öffnen?");
});
for(const [lang, lock, expected, title, button] of [
  ["de-DE","locked","Möchtest du die Tür aufschließen und öffnen?","Haustür","Öffnen"],
  ["de","unlocked","Möchtest du die Tür öffnen?","Haustür","Öffnen"],
  ["en","locked","Do you want to unlock and open the door?","Front door","Open"],
  ["en","unlocked","Do you want to open the door?","Front door","Open"],
  ["fr","unlocked","Do you want to open the door?","Front door","Open"],
]){
  test(lang+" "+lock+" native confirmation",t=>{
    const f=fixture(t);
    f.hass.language=lang;
    f.hass.states[config.lock].attributes.friendly_name="Entrance";
    f.update("off",lock);f.tap();
    const dialog=f.actions[0].tap_action.confirmation;
    assert.equal(dialog.title,title);
    assert.equal(dialog.text,expected);
    assert.equal(dialog.confirm_text,button);
    assert.equal(f.calls.length,0);
  });
}
test("a named side door retains its own title",t=>{
  const f=fixture(t);
  f.hass.states[config.lock].attributes.friendly_name="Gartentür";
  f.tap();assert.equal(f.actions[0].tap_action.confirmation.title,"Gartentür");
});
test("shared baseline and finite geometry during the full transition",t=>{
  const f=fixture(t);
  f.w.matchMedia=()=>({matches:false});
  f.update("on","unlocked");
  for(let i=0;i<21;i++){
    assert.match(f.face(),/^M47 200V10L[\d.]+,[\d.]+L[\d.]+,200$/);
    assert.doesNotMatch(f.find("svg").outerHTML,/NaN|Infinity|undefined/);
    f.advance(16);
  }
  assert.match(f.face(),/L129\.\d+,200$/);
});
test("HA opening, sky and grass stay in cover coordinates in both modes and door states",t=>{
  const f=fixture(t);
  const attrs=(el,...names)=>names.map(n=>Number(el.getAttribute(n)));
  const edge=f.find(".opening-edge");
  assert.deepEqual(attrs(edge,"x","y","width","height","rx","stroke-width"),[9.5,9.5,181,181,12.5,3]);
  assert.equal(edge.getAttribute("stroke"),"var(--frame)");
  assert.deepEqual(attrs(f.find("#opening-clip rect"),"x","y","width","height","rx"),[10,10,180,180,12]);
  for(const dark of [false,true])for(const state of ["on","off"]){
    f.hass.themes.darkMode=dark;
    f.update(state,"unlocked");
    const sky=f.find('rect[fill="url(#sky)"]'), grass=f.find('path[fill="url(#grass)"]');
    assert.deepEqual(attrs(sky,"x","y","width","height"),[10,10,180,180]);
    assert.match(grass.getAttribute("d"),/^M10 190V170(q4\.5 -[46] 9 0){20}V190Z$/);
    for(const el of [sky,grass,edge])assert.equal(el.closest("[transform]"),null);
    const inset=f.find("#face").closest("[transform]").getAttribute("transform");
    assert.equal(f.find("#panes path").getAttribute("transform"),inset);
    assert.equal(f.find("#shade").getAttribute("transform"),inset);
    assert.equal(f.calls.length,0);
  }
});

test("the cover's natural square sizes auto rows, only explicit Sections rows constrain height", t=>{
  const {card,find}=fixture(t);
  const css=find("style").textContent;
  assert.match(css,/width:clamp\(200px,45vh,300px\)/);
  assert.doesNotMatch(css,/10\s*\/\s*7/);
  card.layout="grid";
  assert(!card.hasAttribute("fixed-rows"));
  card.setConfig({...config,grid_options:{columns:6,rows:3}});
  assert(card.hasAttribute("fixed-rows"));
  card.layout="masonry";
  assert(!card.hasAttribute("fixed-rows"));
  card.layout="grid";
  card.setConfig({...config,grid_options:{columns:6,rows:"auto"}});
  assert(!card.hasAttribute("fixed-rows"));
});

test("each lock state follows its own HA theme token", t=>{
  const {find,update}=fixture(t);
  for(const state of ["locked","unlocked","open","jammed","opening","locking","unlocking","unknown","unavailable"]){
    update("off",state);
    const token=["unknown","unavailable"].includes(state)?"--state-unavailable-color":"--state-lock-"+state+"-color";
    assert(find("#badge").style.getPropertyValue("--status").includes(token),state);
  }
  update("unavailable","locked");
  assert(find("ha-card").classList.contains("unknown"));
  assert.match(find("style").textContent,/\.unknown svg \{ opacity:\.4/);
  assert.equal(find("#notice"),null);
});

test("disabled actions and preview do not advertise interactive tap targets",t=>{
  const {card,find,update,actions,calls,tap}=fixture(t,{tap:"none",hold_action:{action:"none"},badge_action:{action:"none"}});
  const door=find("#door"),button=find("ha-icon-button");
  assert(!door.hasAttribute("tabindex"));assert(door.inert);assert(button.inert);assert(!button.disabled);
  assert(find("ha-ripple").disabled);
  tap();button.click();assert.equal(actions.length,0);assert.equal(calls.length,0);
  update("on","unlocked");
  assert.equal(door.tabIndex,0);assert(!door.inert);
  card.preview=true;assert(door.inert);assert(button.inert);assert(!button.disabled);
  card.preview=false;assert(!door.inert);
  card.setConfig(config);assert.equal(button.inert,false);
  update("off","jammed");assert(!door.hasAttribute("tabindex"));assert(find("ha-ripple").disabled);
  update("off","locked");assert.equal(door.tabIndex,0);
});

test("HA action defaults restore more-info without changing the open confirmation",t=>{
  const {card,hass,d,event}=fixture(t);
  const e=card.constructor.getConfigElement();e.hass=hass;
  e.setConfig({...config,confirm:false,hold_action:{action:"none"}});
  d.body.append(e);const form=e.querySelector("ha-form");
  const actions=form.schema[3].schema.filter(field=>field.selector.ui_action);
  assert.equal(actions.length,2);
  assert.equal(form.data.badge_tap,"more-info");
  assert(actions.every(field=>field.selector.ui_action.default_action==="more-info"));
  assert(!("badge_action" in form.data));
  let saved;e.addEventListener("config-changed",ev=>saved=ev.detail.config);
  event(form,"value-changed",{value:{...form.data,hold_action:undefined}});
  assert(!("hold_action" in saved));assert.equal(saved.confirm,false);
});

test("a disconnect keeps the last image, blocks actions and discards a pending confirmation",t=>{
  const {hass,card,tap,confirm,actions,calls,find,face,icon,update}=fixture(t);
  tap();const action=actions[0].tap_action;
  const states=hass.states, closed=face();
  hass.connection.connected=false;hass.states={};card.hass=hass;
  assert.equal(face(),closed);assert.equal(icon(),"locked");
  assert(!find("ha-card").classList.contains("unknown"));
  assert(find("ha-icon-button").inert);assert(find("#door").inert);
  tap();find("ha-icon-button").click();assert.equal(actions.length,1);
  hass.connection.connected=true;hass.states=states;update();
  confirm(action);assert.equal(calls.length,0);
  update("on","unlocked");const opened=face();assert.notEqual(opened,closed);
  hass.connected=false;hass.states={};card.hass=hass;
  assert.equal(face(),opened);assert.equal(icon(),"unlocked");
  hass.connected=true;hass.states=states;update("off","unknown");
  assert.equal(face(),closed);assert.equal(icon(),"unknown");
  assert(!find("ha-card").classList.contains("unknown"));
  assert.equal(find("#badge ha-state-icon").icon,undefined);
  assert(!find("#notice"));
});
test("the overview keeps the contact action and the preview keeps an opaque inert badge",t=>{
  const {card,find,tap,actions,calls}=fixture(t,{tap:"contact"});
  card.preview=true;
  const badge=find("ha-icon-button");
  assert(badge.inert);assert(!badge.disabled);badge.click();tap();
  assert.equal(actions.length,0);card.preview=false;tap();
  assert.equal(actions[0].entity,config.contact);
  assert.equal(actions[0].tap_action.action,"more-info");assert.equal(calls.length,0);
});

const native = {tap:"open",button:undefined};
function setFeature(f, features, code) {
  Object.assign(f.hass.states[config.lock].attributes,{supported_features:features, code_format:code});
  f.update();
}
test("a contact alone has no lock badge or opening action, even with stale controls",t=>{
  const f=fixture(t);
  f.card.setConfig({contact:config.contact});
  const closed=f.face();
  assert(f.find(".badge-target").hidden);
  assert(f.find("ha-icon-button").inert);
  assert.equal(f.find("#door").title,"Geschlossen");
  f.tap();f.find("ha-icon-button").click();f.update("on");f.tap();
  assert.notEqual(f.face(),closed);
  assert.deepEqual(f.actions.map(a=>a.entity),[config.contact,config.contact]);
  f.card.setConfig({...config,lock:undefined,tap:"open",confirm:false});
  f.update("off");f.tap();assert.equal(f.calls.length,0);
  assert.equal(f.actions.at(-1).entity,config.contact);
  f.card.setConfig(config);assert(!f.find(".badge-target").hidden);
  f.update("unknown");assert(f.find("ha-card").classList.contains("unknown"));
});
test("an existing display never gains an opening action with a feature update",t=>{
  const f=fixture(t,{button:undefined,confirm:false});
  setFeature(f,1);f.tap();
  assert.equal(f.actions[0].entity,config.contact);
  assert.equal(f.calls.length,0);
});
for(const lock of ["locked","unlocked"]){
  test("native lock.open from "+lock+" needs confirmation and waits for contact",t=>{
    const f=fixture(t,native);setFeature(f,5);f.update("off",lock);
    const closed=f.face();f.tap();
    assert.equal(f.calls.length,0);
    assert.equal(f.actions[0].tap_action.confirmation.text,
      lock==="locked"?"Möchtest du die Tür aufschließen und öffnen?":"Möchtest du die Tür öffnen?");
    f.confirm();f.confirm();f.tap();
    assert.deepEqual(JSON.parse(JSON.stringify(f.calls)),[["lock","open",{},{entity_id:config.lock}]]);
    f.update("off","open");assert.equal(f.face(),closed);
    f.update("on","unlocked");assert.notEqual(f.face(),closed);
  });
}
test("unsupported, missing, unavailable and protected locks never fall back to another service",t=>{
  const f=fixture(t,{tap:"lock.open",confirm:false});
  for(const flags of [0,2,undefined]){setFeature(f,flags);f.tap();}
  setFeature(f,1,"[0-9]+");f.tap();
  assert.equal(f.actions.length,1);assert.equal(f.actions[0].entity,config.lock);
  assert.equal(f.actions[0].tap_action.action,"more-info");
  setFeature(f,1);
  for(const s of ["unknown","unavailable","opening","unlocking","locking","open","jammed"]) {
    f.update("off",s);f.tap();
  }
  for(const s of ["unknown","unavailable","on"]) {f.update(s,"unlocked");f.tap();}
  f.update("off","locked");f.card.preview=true;f.tap();f.card.preview=false;
  delete f.hass.states[config.lock];f.update();f.tap();
  assert.equal(f.calls.length,0);
});
test("feature and protection changes invalidate even a transient pending request",t=>{
  const f=fixture(t,native);setFeature(f,1);
  f.tap();setFeature(f,0);setFeature(f,1);f.confirm();
  f.advance(1000);f.tap();setFeature(f,1,".+");setFeature(f,1);f.confirm();
  f.advance(1000);f.tap();f.update("on");f.update("off");f.confirm();
  assert.equal(f.calls.length,0);
});
test("button and native paths share an interlock without switching the requested service",async t=>{
  const f=fixture(t,{confirm:false});setFeature(f,1);
  const c=f.add();c.setConfig({...config,tap:"lock.open",confirm:false});
  f.tap();c.shadowRoot.querySelector("#door").click();
  assert.deepEqual(f.calls.map(c=>c[0]),["button"]);
  await new Promise(setImmediate);f.advance(5001);
  f.update("off","locked","unavailable");c.hass=f.hass;
  c.shadowRoot.querySelector("#door").click();f.update("off","locked","unknown");f.tap();
  assert.deepEqual(f.calls.map(c=>c[0]),["button","lock"]);
});
test("unavailable button never falls back to native open",t=>{
  const f=fixture(t,{confirm:false});setFeature(f,1);
  f.update("off","locked","unavailable");f.tap();
  assert.equal(f.calls.length,0);
});
test("native editor changes options with capability and clears lock-only fields",t=>{
  const f=fixture(t);const e=f.card.constructor.getConfigElement();
  e.hass=f.hass;e.setConfig({contact:config.contact});f.d.body.append(e);
  const form=e.querySelector("ha-form");
  const section=name=>form.schema.find(s=>s.name===name).schema;
  const choices=()=>Array.from(section("interactions")[0].selector.select.options,v=>v.value);
  const edit=props=>f.event(form,"value-changed",{value:{...form.data,...props}});
  let cfg;e.addEventListener("config-changed",e=>cfg=e.detail.config);
  assert.deepEqual(choices(),["contact","none"]);
  assert.deepEqual(Array.from(section("appearance"),s=>s.name),["color","handle","swing"]);
  assert.equal(section("appearance")[0].selector.ui_color.default_color,"anthracite");
  assert(!form.data.color);
  assert(!form.schema.some(s=>s.name==="button"));
  edit({lock:config.lock});assert(!choices().includes("open"));
  setFeature(f,1,".+");e.hass=f.hass;assert(!choices().includes("open"));
  setFeature(f,1);e.hass=f.hass;assert(choices().includes("open"));
  edit({tap:"open",color:"#446677",handle:"left",swing:"away"});
  assert.equal(cfg.tap,"open");assert.equal(cfg.handle,"left");assert.equal(cfg.swing,"away");
  assert(section("interactions").some(v=>v.name==="confirm"));
  edit({button:config.button});assert.equal(form.data.tap,"open");assert.equal(cfg.button,config.button);
  edit({lock:undefined});
  for(const k of ["tap","lock","button","badge_action"])assert(!(k in cfg));
  assert.equal(cfg.color,"#446677");
  edit({color:"anthracite",handle:"right",swing:"toward"});
  assert.deepEqual(Object.keys(cfg),["contact"]);
});
test("both swings and handle sides keep their baseline, scene and badge placement",t=>{
  const f=fixture(t);
  f.update("on","unlocked");
  const initial=f.face(), sky=f.find('#sky').outerHTML;
  for(const handle of ["left","right"])for(const swing of ["away","toward"]){
    f.card.setConfig({...config,handle,swing,color:"#965839"});
    assert.equal(f.find(".picture").style.getPropertyValue("--door-color"),"#965839");
    // The projected panel always pivots at the jamb opposite the handle.
    assert.match(f.face(),/^M47 200V10L/);
    assert.equal(f.find("#assembly").getAttribute("transform"),
      handle==="left"?"translate(200 0) scale(-1 1)":null);
    const top=Number(f.face().match(/V10L[^,]+,([\d.]+)/)[1]);
    assert(swing==="away"?top>10:top<10);assert.match(f.face(),/,200$/);
    for(const id of ["assembly","lawn-cut","threshold"])assert.equal(f.find("#"+id).hasAttribute("transform"),handle==="left");
    assert.equal(f.find("#sky").outerHTML,sky);
    assert(!f.find("#badge").closest("[transform]"));
    assert.doesNotMatch(f.find("svg").outerHTML,/NaN|Infinity|undefined/);
  }
  f.card.setConfig(config);assert.equal(f.face(),initial);
  assert(!f.find(".picture").classList.contains("custom-color"));
  for (const bad of [{handle:"up"},{swing:90},{color:"url(https://example.com)"},{color:"#12345"}])
    assert.throws(()=>f.card.setConfig({...config,...bad}));
});
test("changing the configured opener restores confirmation and preserves one action",t=>{
  const f=fixture(t);setFeature(f,1);
  const e=f.card.constructor.getConfigElement();
  e.hass=f.hass;e.setConfig({...config,confirm:false});f.d.body.append(e);
  const form=e.querySelector("ha-form");
  const edit=props=>f.event(form,"value-changed",{value:{...form.data,...props}});
  edit({handle:"left"});assert.equal(form.data.confirm,false);
  edit({button:undefined});assert.equal(form.data.confirm,true);assert.equal(form.data.tap,"open");
  edit({confirm:false});assert.equal(form.data.confirm,false);
  edit({button:config.button});assert.equal(form.data.confirm,true);assert.equal(form.data.tap,"open");
  setFeature(f,0);e.hass=f.hass;
  edit({button:undefined});assert.equal(form.data.tap,"contact");
  assert(!form.data.button);
});
test("one Open door option regardless of whether one or both methods exist",t=>{
  const f=fixture(t);const e=f.card.constructor.getConfigElement();
  f.hass.language="en";e.hass=f.hass;e.setConfig(config);f.d.body.append(e);
  const form=e.querySelector("ha-form");
  const choices=()=>Array.from(form.schema.find(s=>s.name==="interactions").schema[0].selector.select.options,o=>o.label);
  const expected=["Open door","Door contact details","Lock details","No action"];
  assert.deepEqual(choices(),expected);
  setFeature(f,1);e.hass=f.hass;assert.deepEqual(choices(),expected);
  e.setConfig({...config,...native});assert.deepEqual(choices(),expected);
  setFeature(f,0);e.hass=f.hass;assert.deepEqual(choices(),expected.slice(1));
  f.event(form,"value-changed",{value:{...form.data,color:"teal"}});
  setFeature(f,1);e.hass=f.hass;assert.equal(form.data.tap,"open");
  assert.equal(form.data.color,"teal");
});
test("Open door prefers an explicit button even with a capable lock",t=>{
  const f=fixture(t,{tap:"open"});setFeature(f,1);f.tap();
  assert.equal(f.calls.length,0);f.confirm();
  assert.deepEqual(JSON.parse(JSON.stringify(f.calls)),[["button","press",{},{entity_id:config.button}]]);
});
test("Beta 7 explicit native target survives appearance changes and ignores the old unused button",t=>{
  const f=fixture(t);setFeature(f,1);
  const e=f.card.constructor.getConfigElement();
  const old={...config,tap:"lock.open"};
  e.hass=f.hass;e.setConfig(old);f.d.body.append(e);
  const form=e.querySelector("ha-form");
  assert.equal(form.data.tap,"open");assert(!form.data.button);
  let saved;e.addEventListener("config-changed",ev=>saved=ev.detail.config);
  f.event(form,"value-changed",{value:{...form.data,handle:"left"}});
  assert.equal(saved.tap,"open");assert(!saved.button);assert.equal(old.button,config.button);
  f.card.setConfig(saved);f.tap();f.confirm();
  assert.deepEqual(JSON.parse(JSON.stringify(f.calls)),[["lock","open",{},{entity_id:config.lock}]]);
});
test("a missing or failing button never causes a second lock command",async t=>{
  const f=fixture(t,{tap:"open",confirm:false});setFeature(f,1);
  delete f.hass.states[config.button];f.update();f.tap();assert.equal(f.calls.length,0);
  f.hass.states[config.button]={state:"unknown"};f.update();
  f.hass.callService=async(...args)=>{f.calls.push(args);throw Error("failed")};
  f.tap();await new Promise(setImmediate);assert.deepEqual(f.calls.map(c=>c[0]),["button"]);
});
const directBadge={badge_action:{action:"lock"}};
test("badge sends a lock-only command and never predicts a locked state",async t=>{
  const f=fixture(t,directBadge),badge=f.find("ha-icon-button");
  badge.click();assert.equal(f.calls.length,0);
  f.update("off","unlocked");assert.match(badge.label,/Tür abschließen/);
  const closed=f.face();badge.click();badge.click();f.tap();
  assert.equal(f.actions.length,0);
  assert.deepEqual(JSON.parse(JSON.stringify(f.calls)),[["lock","lock",{},{entity_id:config.lock}]]);
  assert.equal(f.icon(),"mdi:lock-clock");assert.equal(f.face(),closed);
  assert.doesNotMatch(f.find("#door").title,/Öffnen angefordert/);
  assert.match(f.find("#badge").style.getPropertyValue("--status"),/disabled/);
  f.update("off","locked");assert.equal(f.icon(),"locked");
  await new Promise(setImmediate);f.advance(6000);badge.click();
  assert.equal(f.calls.length,1);assert.equal(f.actions.length,0);
});
test("badge tap refuses open, missing, ambiguous or disconnected states and preview",t=>{
  const f=fixture(t,directBadge),tap=()=>f.find("ha-icon-button").click();
  for(const s of ["on","unknown","unavailable"]) {f.update(s,"unlocked");tap();}
  for(const s of ["locked","jammed","locking","unlocking","opening","open","unknown","unavailable"]){f.update("off",s);tap();}
  f.update("off","unlocked");f.card.preview=true;tap();f.card.preview=false;
  f.card.editMode=true;tap();f.card.editMode=false;
  f.hass.connected=false;f.update();tap();f.hass.connected=true;f.update();
  delete f.hass.states[config.contact];f.update();tap();
  f.card.setConfig({...config,...directBadge,contact:undefined});tap();
  f.card.setConfig({contact:config.contact,...directBadge});tap();
  assert.equal(f.calls.length,0);assert.equal(f.actions.length,0);
});
test("badge hold is exclusively informational even when locking is blocked",t=>{
  const f=fixture(t,directBadge);
  for (const [door,lock] of [["off","unlocked"],["on","unlocked"],["off","locked"],["unknown","jammed"]]){
    f.update(door,lock);f.gesture("hold",f.find("ha-icon-button"));
  }
  assert.equal(f.calls.length,0);assert.equal(f.actions.length,4);
  assert(f.actions.every(a=>a.tap_action.action==="more-info" && a.entity===config.lock));
  f.card.setConfig({...config,...directBadge,badge_hold_action:{action:"none"}});
  f.gesture("hold",f.find("ha-icon-button"));assert.equal(f.actions.length,4);
  assert.throws(()=>f.card.setConfig({...config,...directBadge,badge_hold_action:{action:"lock"}}));
});
test("a protected lock opens HA controls for code entry, never calls a raw service",t=>{
  const f=fixture(t,directBadge);f.update("off","unlocked");setFeature(f,0,"[0-9]+");
  f.find("ha-icon-button").click();assert.equal(f.calls.length,0);
  assert.equal(f.actions.length,1);assert.equal(f.actions[0].entity,config.lock);
  assert.equal(f.actions[0].tap_action.action,"more-info");
});
test("shared lock interlock invalidates pending opening confirmations on all copies",async t=>{
  const f=fixture(t,directBadge);f.update("off","unlocked");
  const other=f.add();f.tap();const request=f.actions[0].tap_action;
  other.shadowRoot.querySelector("ha-icon-button").click();
  f.find("ha-icon-button").click();f.tap();
  assert.equal(f.calls.length,1);assert.equal(f.actions.length,1);
  await new Promise(setImmediate);f.advance(5500);
  assert.equal(f.icon(),"unlocked");f.confirm(request);assert.equal(f.calls.length,1);
  f.tap();f.confirm();other.shadowRoot.querySelector("ha-icon-button").click();
  assert.deepEqual(f.calls.map(c=>c[1]),["lock","press"]);
});
test("direct lock works without an opener, and failures release the interlock",async t=>{
  const f=fixture(t,{...directBadge,button:undefined});f.update("off","unlocked");
  f.hass.callService=async(...args)=>{f.calls.push(args);throw Error("denied")};
  f.find("ha-icon-button").click();await new Promise(setImmediate);
  assert.match(f.toasts.at(-1),/nicht abgeschlossen/);assert.equal(f.icon(),"unlocked");
  f.find("ha-icon-button").click();await new Promise(setImmediate);
  assert.deepEqual(f.calls.map(c=>c[1]),["lock","lock"]);
});
test("editor opts into direct locking, leaves the opener alone, and supports navigation and reset",t=>{
  const f=fixture(t);const e=f.card.constructor.getConfigElement();
  e.hass=f.hass;e.setConfig({...config,grid_options:{columns:6},confirm:false});
  f.d.body.append(e);const form=e.querySelector("ha-form");
  const fields=()=>form.schema.find(s=>s.name==="interactions").schema;
  const edit=props=>f.event(form,"value-changed",{value:{...form.data,...props}});
  let cfg;e.addEventListener("config-changed",ev=>cfg=ev.detail.config);
  assert.equal(form.data.badge_tap,"more-info");
  assert(!fields().some(v=>v.name==="badge_hold_action"));
  edit({badge_tap:"lock"});
  assert.equal(cfg.badge_action.action,"lock");assert.equal(cfg.confirm,false);
  assert.equal(cfg.button,config.button);assert.equal(cfg.grid_options.columns,6);
  assert(!cfg.badge_tap);assert(!cfg.badge_hold_action);
  assert(fields().some(v=>v.name==="badge_hold_action"));
  edit({badge_hold_action:{action:"none"}});assert.equal(cfg.badge_hold_action.action,"none");
  edit({badge_tap:"navigate"});edit({badge_path:"/home"});
  assert(!cfg.badge_hold_action);assert.equal(cfg.badge_action.navigation_path,"/home");
  f.card.setConfig(cfg);f.find("ha-icon-button").click();assert.equal(f.actions[0].tap_action.navigation_path,"/home");
  edit({badge_tap:"more-info"});assert(!cfg.badge_action);
  edit({badge_tap:"lock"});edit({lock:undefined});assert(!cfg.badge_action);
  assert(!fields().some(v=>v.name.startsWith("badge")));
});
test("HA picker resolves the theme-aware default to a localized swatch without helper text",t=>{
  const f=fixture(t);const e=f.card.constructor.getConfigElement();e.hass=f.hass;
  e.setConfig({...config,color:"anthracite"});f.d.body.append(e);
  const form=e.querySelector("ha-form");
  const picker=()=>form.schema.find(s=>s.name==="appearance").schema[0].selector.ui_color;
  const helper=()=>form.computeHelper({name:"color"});
  assert.equal(picker().default_color,"anthracite");assert(!form.data.color);
  const option=()=>picker().extra_options.find(o=>o.value===picker().default_color);
  assert.equal(option().label,"Anthrazit");
  assert.equal(option().display_color,"#373f45");assert.equal(helper(),"");
  f.hass.themes.darkMode=true;e.hass=f.hass;
  assert.equal(option().display_color,"#424b53");assert.equal(helper(),"");
  f.hass.language="en";e.hass=f.hass;
  assert.equal(option().label,"Anthracite");assert(!form.data.color);
});
test("editing another field preserves the default, clearing an explicit hex restores it",t=>{
  const f=fixture(t), e=f.card.constructor.getConfigElement();
  f.hass.language="en";e.hass=f.hass;e.setConfig(config);f.d.body.append(e);
  const form=e.querySelector("ha-form");
  const edit=props=>f.event(form,"value-changed",{value:{...form.data,...props}});
  const helper=()=>form.computeHelper({name:"color"});
  let saved;e.addEventListener("config-changed",ev=>saved=ev.detail.config);
  edit({handle:"left"});assert(!("color" in saved));
  edit({color:"#373f45"});assert.equal(helper(),"");
  f.hass.themes.darkMode=true;e.hass=f.hass;
  assert.equal(form.data.color,"#373f45");assert.equal(helper(),"");
  edit({color:undefined});assert(!("color" in saved));
  assert.equal(helper(),"");assert(!form.data.color);
  assert.equal(saved.handle,"left");
});
