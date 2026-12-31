const {test} = require("node:test");
const assert = require("node:assert/strict");
const {readFileSync} = require("node:fs");
const {JSDOM} = require("jsdom");
const source = readFileSync(require.resolve("../native-door-card.js"), "utf8");
const config = {type:"custom:native-door-card",contact:"binary_sensor.door",lock:"lock.door",button:"button.release"};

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
  const add=()=>{const c=d.createElement("native-door-card");c.hass=hass;c.setConfig({...config,...options});d.body.append(c);return c;};
  const card=add(), root=card.shadowRoot, find=s=>root.querySelector(s);
  function gesture(action,el=find("#door")){event(el,"action",{action});}
  const tap=()=>find("#door").click();
  const confirm=(action=actions.at(-1)?.tap_action,c=card)=>event(c,"ll-custom",action);
  const update=(contact,lock,button)=>{
    for (const [k,v] of Object.entries({contact,lock,button})) if(v!==undefined)hass.states[config[k]].state=v;
    card.hass=hass;
  };
  const icon=()=>find("#badge ha-state-icon").icon;
  const face=()=>find("#face").getAttribute("d");
  return {w,d,card,hass,find,add,gesture,tap,confirm,update,icon,face,actions,calls,toasts,event,advance};
}

test("the picker, editor and Marketplace use only the Native Door Card identity", t=>{
  const {w,card}=fixture(t);
  const manifest=require("../hacs.json");
  assert.equal(manifest.name,"Native Door Card");
  assert.equal(manifest.filename,"native-door-card.js");
  assert.equal(w.customCards.length,1);
  assert.equal(w.customCards[0].name,manifest.name);
  assert.equal(w.customCards[0].type,card.localName);
  assert.equal(config.type,"custom:"+card.localName);
  assert.equal(card.constructor.getConfigElement().localName,"native-door-card-editor");
  assert.equal(w.customElements.get("entrance-card"),undefined);
  assert.equal(w.customElements.get("entrance-card-editor"),undefined);
});

test("all four states and warning delay with no optimistic animation",t=>{
  const {face,icon,update,advance}=fixture(t);
  const closed=face();
  assert.equal(icon(),"mdi:lock");
  update("off","unlocked");assert.equal(icon(),"mdi:lock-open-variant");assert.equal(face(),closed);
  update("on");const open=face();assert.notEqual(open,closed);
  update("on","locked");advance(2999);assert.equal(icon(),"mdi:lock-clock");
  update("off");advance(100);assert.equal(icon(),"mdi:lock");
  update("on");advance(3000);assert.equal(icon(),"mdi:lock-alert");assert.equal(face(),open);
  update("on","unlocked");assert.equal(icon(),"mdi:lock-open-variant");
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
  update("on");advance(128);assert.notEqual(face(),closed);update("off");advance(2000);assert.equal(face(),closed);
  hass.themes.darkMode=true;update("unknown");assert(find("ha-card").classList.contains("dark"));
  assert.equal(find("#notice"),null);
  update("on","locked");card.remove();advance(4000);
  assert.equal(find("#badge ha-state-icon").icon,"mdi:lock-clock");
});
test("native editor preserves layout, visibility and clears removed fields",t=>{
  const {card,hass,d,event}=fixture(t);
  const e=card.constructor.getConfigElement();e.hass=hass;e.setConfig({...config,grid_options:{columns:6},visibility:[{condition:"state"}]});d.body.append(e);
  const form=e.querySelector("ha-form");
  assert.equal(form.computeLabel(form.schema[0]),"Türkontakt");
  assert.deepEqual(Array.from(form.schema.slice(0,2),v=>v.selector.entity.filter.domain),["binary_sensor","lock"]);
  let saved;e.addEventListener("config-changed",ev=>saved=ev.detail.config);
  event(form,"value-changed",{value:{...form.data,button:undefined,tap:"contact",confirm:false}});
  assert.equal(saved.grid_options.columns,6);assert.equal(saved.visibility.length,1);assert.equal(saved.confirm,false);
  assert(!("button" in saved));assert(!form.schema.some(s=>s.name==="button"));assert(!("lock_badge" in saved));
  assert(!form.schema.find(s=>s.name==="interactions").schema.some(v=>v.name==="confirm"));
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
  const controls=()=>Array.from(form.schema.find(s=>s.name==="interactions").schema,v=>v.name).filter(k=>k.startsWith("confirm"));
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
test("the approaching door projects equally above and below the opening during motion",t=>{
  const f=fixture(t);
  f.w.matchMedia=()=>({matches:false});
  f.update("on","unlocked");
  for(let i=0;i<125;i++){
    const [,x,top,bottom]=f.face().match(/^M47 200V10L([\d.]+),([\d.]+)L\1,([\d.]+)$/).map(Number);
    assert(x>137 && x<154);
    assert(top<=10 && bottom>=200);
    assert(Math.abs(10-top-(bottom-200))<1e-9);
    assert.doesNotMatch(f.find("svg").outerHTML,/NaN|Infinity|undefined/);
    f.advance(16);
  }
  const bottom=Number(f.face().split(",").at(-1));
  assert(bottom>202 && bottom<203);
});
test("both mechanisms open 32 degrees from either view and close flush with the sill",t=>{
  const f=fixture(t);
  const limit=()=>f.find("#leaf-limit").getAttribute("d");
  const closed=f.face(), flat=limit();
  for(const opening_mechanism of ["hinged","pivot"])for(const view of ["inside","outside"])
  for(const swing of ["away","toward"])for(const handle of ["left","right"])
  for(const side_windows of ["left","right","none","both"]){
    f.card.setConfig({...config,opening_mechanism,view,swing,handle,side_windows});
    f.update("on","unlocked");
    const [x,top,,bottom]=f.face().match(/[\d.]+/g).slice(-4).map(Number);
    const axis=opening_mechanism==="pivot"?21.2:0;
    const scale=(bottom-top)/190;
    const width=(x-100)/scale+53-axis;
    assert(Math.abs(Math.acos(width/(106-axis))*180/Math.PI-32)<1e-8);
    assert.equal(f.find("#jamb-position").getAttribute("transform"),f.find("#assembly").getAttribute("transform"));
    if(swing==="toward"){
      const [,right,left]=limit().match(/V([\d.]+)L0,([\d.]+)Z/).map(Number);
      const mid={left:119.8,right:80.2,both:100,none:100}[side_windows];
      const at=u=>left+(right-left)*(mid+(handle==="left"?-.9:.9)*(u-100))/200;
      assert(Math.abs(at(47+axis)-189)<1e-8);
      assert(at(x)>190 && at(x)<192);
    }else assert.equal(limit(),flat);
    f.update("off","unlocked");
    assert.equal(limit(),flat);
    assert.equal(f.face(),closed);
  }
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
    assert.equal(f.find("#shade, #head"),null);
    assert.equal(f.calls.length,0);
  }
});

test("Sections allows 2 × 1 without changing the default or forcing a height on auto rows", t=>{
  const {card,find}=fixture(t);
  assert.deepEqual({...card.getGridOptions()},{columns:6,rows:"auto",min_columns:2,min_rows:1});
  const css=find("style").textContent;
  assert.match(css,/width:clamp\(200px,45vh,300px\)/);
  assert.doesNotMatch(css,/10\s*\/\s*7/);
  card.layout="grid";
  assert(!card.hasAttribute("fixed-rows"));
  for(const columns of [2,3,4,6,12]){
    for(const rows of [1,2,3,"auto"]){
      card.setConfig({...config,grid_options:{columns,rows}});
      assert.equal(card.hasAttribute("fixed-rows"),rows!=="auto");
    }
  }
  card.setConfig({...config,grid_options:{columns:2,rows:1}});
  card.layout="masonry";
  assert(!card.hasAttribute("fixed-rows"));
  card.layout="grid";
  assert(card.hasAttribute("fixed-rows"));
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
  const actions=form.schema.find(s=>s.name==="interactions").schema.filter(field=>field.selector.ui_action);
  assert.equal(actions.length,2);
  assert.equal(form.data.badge_tap,"more-info");
  assert(actions.every(field=>field.selector.ui_action.default_action==="more-info"));
  assert(!("badge_action" in form.data));
  let saved;e.addEventListener("config-changed",ev=>saved=ev.detail.config);
  event(form,"value-changed",{value:{...form.data,hold_action:undefined}});
  assert(!("hold_action" in saved));assert.equal(saved.confirm,false);
});

test("a missing primary entity follows HA startup and running warnings even without a state change",t=>{
  for(const cfg of [config,{contact:config.contact},{lock:config.lock}]){
    const f=fixture(t);
    const primary=cfg.contact || cfg.lock;
    f.hass.config={state:"NOT_RUNNING"};
    f.hass.localize=key=>f.hass.language+" "+key;
    const entity=f.hass.states[primary];
    delete f.hass.states[primary];
    f.card.setConfig(cfg);
    const warning=f.find("hui-warning"), card=f.find("ha-card");
    assert(card.hidden && !warning.hidden);
    assert.equal(warning.textContent,"de ui.panel.lovelace.warning.starting");
    f.hass.config.state="RUNNING";f.update();
    assert.equal(warning.textContent,"de ui.card.common.entity_not_found");
    f.hass.language="fr";f.update();
    assert.equal(warning.textContent,"fr ui.card.common.entity_not_found");
    f.hass.states[primary]=entity;
    for(const state of ["unavailable","unknown",cfg.contact?"on":"unlocked"]){
      entity.state=state;f.update();
      assert(!card.hidden && warning.hidden);
      if(cfg.contact) assert.equal(card.classList.contains("unknown"),state!=="on");
      else assert.equal(f.icon(),state==="unlocked"?"mdi:lock-open-variant":"mdi:lock-question");
    }
    delete f.hass.states[primary];f.update();
    assert(card.hidden && !warning.hidden);
    f.card.setConfig({});
    assert(!card.hidden && warning.hidden && !f.find("#setup").hidden);
  }
});

test("reconnect discards confirmations, blocks hidden controls and recovers when the contact returns first",t=>{
  const f=fixture(t,{badge_action:{action:"lock"}});
  f.update("off","unlocked");f.tap();
  const request=f.actions[0].tap_action, states=f.hass.states;
  f.hass.config={state:"NOT_RUNNING"};
  f.hass.states={};f.update();
  assert(f.find("ha-card").hidden);
  assert(f.find("#door").inert && f.find("ha-icon-button").inert);
  f.tap();f.gesture("hold");f.find("ha-icon-button").click();
  f.gesture("hold",f.find("ha-icon-button"));
  assert.equal(f.actions.length,1);
  f.hass.states[config.contact]=states[config.contact];f.update();
  assert(!f.find("ha-card").hidden);
  assert(f.find("hui-warning").hidden);
  assert.equal(f.icon(),"mdi:lock-question");
  f.tap();f.find("ha-icon-button").click();
  f.hass.states=states;f.update();f.confirm(request);
  assert.equal(f.icon(),"mdi:lock-open-variant");
  assert.equal(f.calls.length,0);assert.equal(f.actions.length,1);
  f.tap();assert.equal(f.actions.length,2);
});

test("user icon overrides update without a state change and never mask unknown or conflicting states",t=>{
  const f=fixture(t);
  const attrs=f.hass.states[config.lock].attributes;
  attrs.icon="mdi:key";f.update();
  assert.equal(f.icon(),"mdi:key");
  f.hass.entities={[config.lock]:{icon:"mdi:shield-lock"}};f.update();
  assert.equal(f.icon(),"mdi:shield-lock");
  f.update("on","locked");assert.equal(f.icon(),"mdi:lock-clock");
  f.advance(3000);assert.equal(f.icon(),"mdi:lock-alert");
  f.update("off","unavailable");assert.equal(f.icon(),"mdi:lock-question");
  f.update("off","unlocked");assert.equal(f.icon(),"mdi:shield-lock");
  delete f.hass.entities[config.lock].icon;f.update();assert.equal(f.icon(),"mdi:key");
  delete attrs.icon;f.update();assert.equal(f.icon(),"mdi:lock-open-variant");
  assert.match(f.find("#badge").style.getPropertyValue("--status"),/state-lock-unlocked/);
});

test("a disconnect keeps the last image, blocks actions and discards a pending confirmation",t=>{
  const {hass,card,tap,confirm,actions,calls,find,face,icon,update}=fixture(t);
  tap();const action=actions[0].tap_action;
  const states=hass.states, closed=face();
  hass.connection.connected=false;hass.states={};card.hass=hass;
  assert.equal(face(),closed);assert.equal(icon(),"mdi:lock");
  assert(!find("ha-card").classList.contains("unknown"));
  assert(find("ha-icon-button").inert);assert(find("#door").inert);
  tap();find("ha-icon-button").click();assert.equal(actions.length,1);
  hass.connection.connected=true;hass.states=states;update();
  confirm(action);assert.equal(calls.length,0);
  update("on","unlocked");const opened=face();assert.notEqual(opened,closed);
  hass.connected=false;hass.states={};card.hass=hass;
  assert.equal(face(),opened);assert.equal(icon(),"mdi:lock-open-variant");
  hass.connected=true;hass.states=states;update("off","unknown");
  assert.equal(face(),closed);assert.equal(icon(),"mdi:lock-question");
  assert(!find("ha-card").classList.contains("unknown"));
  assert.equal(find("#badge ha-state-icon").stateObj.state,"unknown");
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
  assert.deepEqual(Array.from(section("appearance"),s=>s.name),["door_style","color","view","opening_mechanism","swing","side_windows","frosted","handle_style","handle","cylinder","follow_sun"]);
  assert.deepEqual(Array.from(section("lock_badge"),s=>s.name),["neutral_conditions"]);
  assert.deepEqual(Array.from(section("batteries"),s=>s.name),["battery_badge","contact_battery","lock_battery"]);
  assert.equal(section("appearance")[1].selector.ui_color.default_color,"anthracite");
  assert(!form.data.color);
  assert(!form.schema.some(s=>s.name==="button" && s.visible!==false));
  edit({lock:config.lock});assert(choices().includes("open"));
  setFeature(f,1,".+");e.hass=f.hass;assert(!choices().includes("open"));
  setFeature(f,1);e.hass=f.hass;assert(choices().includes("open"));
  edit({tap:"open",color:"#446677",handle:"left",swing:"away",handle_style:"lever",cylinder:true});
  assert.equal(cfg.handle_style,"lever");assert.equal(cfg.cylinder,true);
  assert.equal(cfg.tap,"open");assert.equal(cfg.handle,"left");assert.equal(cfg.swing,"away");
  assert(section("interactions").some(v=>v.name==="confirm"));
  edit({button:config.button});assert.equal(form.data.tap,"open");assert.equal(cfg.button,config.button);
  edit({lock:undefined});
  for(const k of ["tap","lock","button","badge_action"])assert(!(k in cfg));
  assert.equal(cfg.color,"#446677");
  edit({color:"anthracite",handle:"right",swing:"toward",handle_style:"pull",cylinder:false});
  assert.deepEqual(Object.keys(cfg),["contact"]);
});
test("hinged is the default and pivot only affects the moving door",t=>{
  const f=fixture(t);
  const svg=()=>f.find("svg").outerHTML;
  for(const door_style of ["modern","wood","classic","glass"]){
    const base={...config,door_style};
    f.card.setConfig(base);
    f.update("off","unlocked");
    const closed=svg();
    f.update("on");
    const hinged=svg();
    f.card.setConfig({...base,opening_mechanism:"hinged"});
    assert.equal(svg(),hinged);
    f.card.setConfig({...base,opening_mechanism:"pivot"});
    assert.notEqual(svg(),hinged);
    f.update("off");
    assert.equal(svg(),closed);
    f.update("on");
    f.card.setConfig(base);
    assert.equal(svg(),hinged);
  }
  for(const bad of ["unknown",false,20,null,{}])
    assert.throws(()=>f.card.setConfig({...config,opening_mechanism:bad}),/Invalid opening mechanism/);
  assert.deepEqual(f.calls,[]);
});

test("pivot keeps a fixed axis one fifth of the way across the leaf during both swings",t=>{
  for(const swing of ["away","toward"])for(const handle of ["left","right"]){
    const f=fixture(t,{opening_mechanism:"pivot",swing,handle,side_windows:"left",door_style:"glass"});
    f.w.matchMedia=()=>({matches:false});
    const closed=f.face(), pane=()=>f.find("#glass-cut").getAttribute("d");
    const glass=pane(), rail=f.find("#rail").getAttribute("transform");
    const backdrop=f.find("#garden").outerHTML;
    const axis=47+106*.2;
    const check=()=>{
      const coords=f.face().match(/-?[\d.]+/g).map(Number);
      assert.equal(coords.length,8);
      const [x0,,x1,y1,x2,y2,x3]=coords;
      assert.equal(x0,x1);assert.equal(x2,x3);
      assert(x1<axis && axis<x2);
      // The top edge always crosses the rotation axis at its closed height.
      const y=y1+(axis-x1)*(y2-y1)/(x2-x1);
      assert(Math.abs(y-10)<1e-8);
      assert(swing==="away"?y1<10 && y2>10:y1>10 && y2<10);
      assert.equal(f.find("#garden").outerHTML,backdrop);
      assert.equal(f.find("#assembly").getAttribute("transform"),f.find("#fittings").getAttribute("transform"));
      return [x1,x2];
    };
    f.update("on","unlocked");
    for(let i=0;i<30;i++){f.advance(16);check();}
    f.update("off");f.advance(80);check();
    f.update("on");f.advance(2500);
    const [left,right]=check();
    assert(left>47 && right<153 && left-47<153-right);
    assert.notEqual(pane(),glass);
    assert.notEqual(f.find("#rail").getAttribute("transform"),rail);
    f.update("unavailable");
    assert.equal(f.face(),closed);assert.equal(pane(),glass);
    f.update("on");check();
    f.update("off");f.advance(2500);
    assert.equal(f.face(),closed);assert.equal(pane(),glass);
    assert.deepEqual(f.calls,[]);
  }
});

test("both swings and handle sides keep their pivot, scene and badge placement",t=>{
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
    const bottom=Number(f.face().match(/,([\d.]+)Z?$/)[1]);
    assert(swing==="away"?top>10 && bottom<200:top<10 && bottom>200);
    for(const id of ["assembly","lawn-cut","threshold"])assert.equal(f.find("#"+id).hasAttribute("transform"),handle==="left");
    assert.equal(f.find("#sky").outerHTML,sky);
    assert(!f.find("#badge").closest("[transform]"));
    assert.doesNotMatch(f.find("svg").outerHTML,/NaN|Infinity|undefined/);
  }
  f.card.setConfig(config);assert.equal(f.face(),initial);
  assert(!f.find(".picture").classList.contains("custom-color"));
  for (const bad of [{handle:"up"},{handle_style:"unknown"},{cylinder:"true"},{swing:90},{color:"url(https://example.com)"},{color:"#12345"}])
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
  setFeature(f,0);e.hass=f.hass;assert.deepEqual(choices(),expected);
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
  f.update("off","locked");assert.equal(f.icon(),"mdi:lock");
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
  assert.equal(f.actions.length,0);
  f.card.setConfig({...config,...directBadge,contact:undefined});tap();
  assert.equal(f.actions.length,1);
  assert.equal(f.actions[0].entity,config.lock);
  assert.equal(f.actions[0].tap_action.action,"more-info");
  f.actions.length=0;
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
  assert.equal(f.icon(),"mdi:lock-open-variant");f.confirm(request);assert.equal(f.calls.length,1);
  f.tap();f.confirm();other.shadowRoot.querySelector("ha-icon-button").click();
  assert.deepEqual(f.calls.map(c=>c[1]),["lock","press"]);
});
test("direct lock works without an opener, and failures release the interlock",async t=>{
  const f=fixture(t,{...directBadge,button:undefined});f.update("off","unlocked");
  f.hass.callService=async(...args)=>{f.calls.push(args);throw Error("denied")};
  f.find("ha-icon-button").click();await new Promise(setImmediate);
  assert.match(f.toasts.at(-1),/nicht abgeschlossen/);assert.equal(f.icon(),"mdi:lock-open-variant");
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
  const badgeHelp=()=>form.computeHelper({name:"badge_tap"});
  assert.equal(badgeHelp(),"");
  f.hass.states[config.lock].attributes.code_format="number";
  e.hass=f.hass;
  assert.equal(badgeHelp(),"Gib den Code in den Schlossdetails ein.");
  e.hass={...f.hass,language:"en"};
  assert.equal(badgeHelp(),"Use the lock controls to enter your code.");
  delete f.hass.states[config.lock].attributes.code_format;
  e.hass=f.hass;
  assert.equal(badgeHelp(),"");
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
  const picker=()=>form.schema.find(s=>s.name==="appearance").schema.find(s=>s.name==="color").selector.ui_color;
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

test("the receding panel fits the frame and projects both edges from the same hinge",t=>{
  for (const handle of ["right","left"]) {
    const f=fixture(t,{handle,swing:"away"});
    f.w.matchMedia=()=>({matches:false});
    const jamb=f.find("#jamb").getAttribute("d");
    const underside=Number(jamb.match(/V([\d.]+)H47Z$/)[1]);
    const halfSeam=Number(f.find("#face").getAttribute("stroke-width"))/2;
    const closed="M47 200V10L153,10L153,200";
    assert.equal(f.face(),closed);
    for(const direction of ["on","off"]){
      f.update(direction,"unlocked");
      let last=direction==="on"?153:0;
      for(let i=1;i<=125;i++){
        f.advance(16);
        assert.equal(f.find("#jamb").getAttribute("d"),jamb);
        if(f.face()===closed){
          assert.equal(f.find("#cast, #lighting"),null);
          continue;
        }
        const [,x,top,bottom]=f.face().match(/^M47 200V10L([\d.]+),([\d.]+)L\1,([\d.]+)Z$/).map(Number);
        assert(direction==="on"?x<=last:x>=last);
        last=x;
        assert(top>10 && top<14);
        // Keep a narrow, flat frame. The gap reveals the scene as the leaf recedes.
        assert(underside>10 && underside<11);
        assert.equal(f.find("#jamb").getAttribute("fill"),"var(--leaf)");
        if (x<140) assert(top-halfSeam>underside);
        assert(bottom<200 && bottom>194);
        assert(Math.abs((top-10)/75-(200-bottom)/115)<1e-10);
        // Undo the perspective and recover the physical width at every frame.
        const k=(bottom-top)/190;
        const width=Math.hypot((x-100)/k+53,1100*(1/k-1));
        assert(Math.abs(width-106)<1e-9);
        assert.equal(f.find("#cast, #lighting, #rim, #reflection"),null);
      }
      if(direction==="on")assert(last>135 && last<136);
      else assert.equal(f.face(),closed);
    }
  }
});

test("the pull bar keeps its height during either swing without visible mounts or latch",t=>{
  for (const handle of ["right","left"]) for(const swing of ["away","toward"]){
    const f=fixture(t,{handle,swing});
    f.w.matchMedia=()=>({matches:false});
    const grip=f.find("#grip");
    const mm=x=>x*190/2000;
    const top=200-mm(1050)+mm(92)-mm(560);
    for(const direction of ["on","off"]){
      f.update(direction,"unlocked");
      for(let i=0;i<125;i++){
        f.advance(16);
        assert.equal(+grip.getAttribute("y"),top);
        assert.equal(+grip.getAttribute("height"),mm(1000));
        assert.equal(+grip.getAttribute("width"),mm(30));
        assert.equal(f.find("#supports, #bolt"),null);
      }
    }
  }
});

test("round cylinder follows the E92 spindle datum for all three handles",t=>{
  const f=fixture(t);
  const mm=x=>x*190/2000;
  const spindle=200-mm(1050);
  const near=(a,b)=>assert(Math.abs(a-b)<1e-8);
  assert(f.find("#cylinder").hasAttribute("hidden"));
  for (const handle of ["right","left"]) for (const handle_style of ["pull","lever","knob"]) {
    f.card.setConfig({...config,handle,handle_style,cylinder:true});
    f.update("on","unlocked");
    assert.equal(f.find("#bolt, #supports"),null);
    const key=f.find("#cylinder");
    assert(!key.hasAttribute("hidden"));
    near(Number(key.getAttribute("transform").match(/0 ([\d.]+)/)[1]),spindle+mm(92));
    assert.equal(f.find("#rose").hasAttribute("hidden"),handle_style==="pull");
    assert.equal(f.find("#pull").hasAttribute("hidden"),handle_style!=="pull");
    assert.equal(f.find("#lever").hasAttribute("hidden"),handle_style!=="lever");
    assert.equal(f.find("#knob").hasAttribute("hidden"),handle_style!=="knob");
    near(+f.find("#rose circle").getAttribute("cy"),spindle);
    near(+f.find("#knob circle").getAttribute("r"),mm(25));
    f.update("off");
    if(handle_style==="lever") near(-Number(f.find("#arm").getAttribute("d").split("H")[1])+mm(20),mm(135));
    f.card.setConfig({...config,handle,handle_style,swing:"away"});
    f.update("on","unlocked");assert.equal(f.find("#bolt, #supports"),null);
  }
});

test("default scenery tracks the HA theme even when the sun disagrees",t=>{
  const f=fixture(t);
  for(const dark of [true,false,true])for(const state of ["above_horizon","below_horizon","unknown"]){
    f.hass.themes.darkMode=dark;
    f.hass.states["sun.sun"]={state};
    f.update();
    assert.equal(f.find("ha-card").classList.contains("night"),dark);
    assert.equal(f.find("ha-card").classList.contains("dark"),dark);
  }
  assert.equal(f.calls.length,0);
});

test("disabling solar mode clears the cached observation and restores the theme immediately",t=>{
  const f=fixture(t,{follow_sun:true});
  const night=()=>f.find("ha-card").classList.contains("night");
  f.hass.states["sun.sun"]={state:"below_horizon"};f.update();assert(night());
  f.hass.connected=false;
  f.hass.states["sun.sun"]={state:"above_horizon"};f.update();assert(night());
  f.card.setConfig({...config,follow_sun:false});assert(!night());
  delete f.hass.states["sun.sun"];
  f.card.setConfig({...config,follow_sun:true});assert(!night());
  f.hass.connected=true;f.hass.themes.darkMode=true;f.update();assert(night());
  f.hass.states["sun.sun"]={state:"above_horizon"};f.update();assert(!night());
  delete f.hass.states["sun.sun"];
  f.card.hass={...f.hass,user:{id:"another-user"}};assert(night());
  assert.equal(f.calls.length,0);
});

test("sun controls the sky independently of theme, retaining valid observations across outages",t=>{
  const f=fixture(t,{follow_sun:true});
  const night=()=>f.find("ha-card").classList.contains("night");
  const sky=f.find("#sky"), css=f.find("style").textContent;
  assert.match(css,/--frame:color-mix\(in srgb, var\(--disabled-color\) 20%,\s*var\(--ha-dialog-surface-background, var\(--card-background-color\)\)\)/);
  assert.match(css,/\.night \.picture [^}]*#1a2140[^}]*#2c5490[^}]*#3e59a6[^}]*#0a1733[^}]*#3f6b45[^}]*#2b4a31/);
  assert(!night());
  f.hass.themes.darkMode=true;f.update();assert(night());
  for(const dark of [false,true])for(const state of ["above_horizon","below_horizon"]){
    f.hass.themes.darkMode=dark;
    f.hass.states["sun.sun"]={state};
    f.update();
    assert.equal(night(),state==="below_horizon");
    assert.equal(f.find("ha-card").classList.contains("dark"),dark);
    assert.equal(f.find("#sky"),sky);
    assert.equal(f.find("#night-sky, #glow"),null);
    const scene=f.find("#landscape");
    assert.deepEqual(Array.from(scene.children,el=>el.getAttribute("fill")),
      ["url(#sky)","url(#warm)","url(#cool)","url(#grass)"]);
    assert.equal(f.find("#warm stop").getAttribute("stop-opacity"),".55");
    assert.equal(f.find("#cool stop").getAttribute("stop-opacity"),".45");
    f.hass.states["sun.sun"].state="unavailable";f.update();
    assert.equal(night(),state==="below_horizon");
  }
  assert.equal(f.calls.length,0);
});

test("HA spring preserves momentum across reversal, responds to reduced motion and skips unknown states",t=>{
  const f=fixture(t,{follow_sun:true});
  const pref={matches:false};
  f.w.matchMedia=()=>pref;
  const closed=f.face();
  f.update("on","unlocked");f.advance(16);
  const motion=f.card._motion;
  assert.equal(motion.velocity,78.4);
  assert.equal(motion.position,78.4*.016);
  f.hass.states["sun.sun"]={state:"below_horizon"};f.update();
  assert.equal(f.card._motion,motion);
  f.update("off");f.advance(16);assert(motion.velocity>0);
  pref.matches=true;f.advance(16);assert.equal(f.face(),closed);
  pref.matches=false;f.update("on");f.advance(256);f.update("unavailable");
  assert.equal(f.face(),closed);
  f.update("on");const open=f.face();assert.notEqual(open,closed);
  f.advance(2000);assert.equal(f.face(),open);
  f.update("off");f.advance(160);f.card.remove();const frozen=f.face();
  f.advance(2000);assert.equal(f.face(),frozen);
  f.d.body.append(f.card);assert.equal(f.face(),closed);
});

test("view edits keep hardware, direction and windows, even when frosting is temporarily hidden",t=>{
  const f=fixture(t), e=f.card.constructor.getConfigElement();
  const base={...config,badge_action:{action:"lock"},side_windows:"left",frosted:true,color:"#dddddd",other_handle:"pull"};
  e.hass=f.hass;e.setConfig(base);f.d.body.append(e);
  const form=e.querySelector("ha-form");
  const field=name=>form.schema.find(s=>s.name==="appearance").schema.find(s=>s.name===name);
  let saved;
  e.addEventListener("config-changed",ev=>saved=JSON.parse(JSON.stringify(ev.detail.config)));
  const edit=props=>f.event(form,"value-changed",{value:{...form.data,...props}});
  edit({view:"outside"});
  assert.deepEqual(saved,{...base,view:"outside"});
  edit({view:"inside"});assert.deepEqual(saved,base);
  edit({handle_style:"knob"});edit({view:"outside"});
  assert.equal(saved.handle_style,"knob");edit({view:"inside"});
  assert.equal(saved.handle_style,"knob");assert.equal(saved.other_handle,"pull");
  assert.equal(saved.badge_action.action,"lock");assert.equal(form.data.confirm,true);
  edit({side_windows:"none"});assert.equal(field("frosted").visible,false);assert(saved.frosted);
  assert(field("follow_sun"));assert.equal(form.data.follow_sun,false);
  edit({follow_sun:true});assert.equal(saved.follow_sun,true);
  edit({side_windows:"both"});assert.equal(field("frosted").visible,true);assert(form.data.frosted);
  assert.equal(saved.follow_sun,true);
  edit({follow_sun:false});assert(!("follow_sun" in saved));assert.equal(saved.badge_action.action,"lock");
  edit({door_style:"wood",color:undefined});assert.equal(field("color").selector.ui_color.default_color,"oak");
  edit({door_style:"modern"});assert.equal(field("color").selector.ui_color.default_color,"anthracite");
});
test("faint seams apply to the outline, Classic panels and wood joints",t=>{
  const f=fixture(t);
  f.update("on","unlocked");
  const svg=f.find("svg");
  assert.deepEqual([...svg.querySelectorAll(".seam")].map(el=>el.id),["face","classic","seams"]);
  assert.match(f.find("style").textContent,/\.seam\s*\{\s*stroke-opacity:\s*0?\.5\s*;?\s*\}/);
  assert.equal(svg.querySelector("#glass > path, #glass [stroke], #seal"),null);
  assert.equal(f.find("#border").getAttribute("stroke"),"var(--frame)");
});
test("Classic keeps the six outlined panels from beta 7 without a contact or state change",t=>{
  const f=fixture(t);
  f.card.preview=true;
  const panel=f.find("#classic");
  for(const color of ["anthracite","#fff","#101722","blue-grey"]){
    for(const handle_style of ["pull","lever","knob"]){
      const base={lock:config.lock,color,handle_style};
      f.card.setConfig({...base,door_style:"classic"});
      assert(!panel.hasAttribute("hidden"));
      assert(panel.classList.contains("seam"));
      assert.equal(panel.getAttribute("fill"),"none");
      assert.equal(panel.getAttribute("d").match(/Z/g).length,6);
      f.card.setConfig(base);
      assert(panel.hasAttribute("hidden"));
    }
  }
  assert.equal(f.calls.length,0);
});

test("the path stays aligned behind the moving pane and the open doorway",t=>{
  const f=fixture(t);
  for(const handle of ["left","right"])for(const swing of ["away","toward"])
  for(const side_windows of ["none","left","right","both"]){
    f.update("off","unlocked");
    f.card.setConfig({...config,door_style:"glass",side_windows,handle,swing});
    const scene=f.find("#pane").getAttribute("href");
    assert.equal(scene,f.find("#opening-view").getAttribute("href"));
    assert(f.find(scene+' use[href="#landscape"]'));
    const path=f.find(scene+' #threshold path[fill="var(--floor)"]');
    assert.ok(path);
    const alignment=()=>[path.parentElement,f.find("#lawn-cut")].map(el=>el.getAttribute("transform"));
    const transform=f.find("#assembly").getAttribute("transform");
    const cut=()=>f.find("#glass-cut").getAttribute("d");
    const closed=cut();
    assert.deepEqual(alignment(),[transform,transform]);
    f.update("on");
    assert.notEqual(cut(),closed);
    assert.deepEqual(alignment(),[transform,transform]);
  }
});

test("both views share the solar palette and frost but keep their own tint opacity",t=>{
  const f=fixture(t);
  // Resolve the card stylesheet in the document because jsdom skips shadow styles.
  f.d.head.append(f.find("style").cloneNode(true));
  const wrapper=f.d.createElement("div"), picture=f.d.createElement("div");
  wrapper.append(picture);
  f.d.body.append(wrapper);
  const names=["wall","floor","tint-top","tint-mid","tint-bottom","haze-top","haze-bottom"];
  for(const view of ["inside","outside","inside"]){
    f.card.setConfig({...config,view,frosted:true,follow_sun:true});
    for(const night of [true,false]){
      f.hass.themes.darkMode=!night;
      f.hass.states["sun.sun"]={state:night?"below_horizon":"above_horizon"};
      f.update();
      wrapper.className=f.find("ha-card").className;
      picture.className=f.find(".picture").className;
      const style=f.w.getComputedStyle(picture);
      const outside=night ? ["#3b5f961c","#3b5f9619","#3b5f9612"] : ["#cfe8fb58","#cfe8fb38","#cfe8fb26"];
      const inside=night ? ["#3b5f9614","#3b5f961c","#3b5f9626"] : ["#cfe8fb12","#cfe8fb14","#cfe8fb25"];
      const frost=night ? ["#858e9966","#9aa5b074"] : ["#ffffff73","#cfe8fb8f"];
      assert.deepEqual(names.map(name=>style.getPropertyValue("--"+name).trim()),
        [night?"#858e99":"#e1e1e1",night?"#5a6069":"#bdbdbd",...(view==="outside"?outside:inside),...frost]);
    }
  }
});

test("clear panes and side windows share the open view and only the glass is tinted",t=>{
  const f=fixture(t);
  const href=id=>f.find("#"+id).getAttribute("href");
  const wall=f.find('#hallway rect[fill="var(--wall)"]');
  assert.deepEqual(["x","y","width","height"].map(k=>Number(wall.getAttribute(k))),[10,10,180,180]);
  assert(f.find('#hallway path[fill="var(--floor)"]'));
  assert(f.find('rect#glazing[fill="url(#tint)"]'));
  assert.equal(f.find("#glass path, #windows path"),null);
  assert(f.find('#windows use[href="#glazing"]'));
  assert(f.find('#glass use[href="#glazing"]'));
  assert.equal(f.find('#opening-view').getAttribute("clip-path"),"url(#opening)");
  for(const view of ["outside","inside","outside"])for(const frosted of [true,false]){
    f.card.setConfig({...config,door_style:"glass",side_windows:"both",view,frosted,follow_sun:true});
    for(const state of ["above_horizon","below_horizon"])for(const contact of ["on","off"]){
      f.hass.states["sun.sun"]={state};
      f.update(contact,"unlocked");
      const scene=view==="outside"?"#hallway":"#garden";
      assert.equal(href("opening-view"),scene);
      assert.equal(href("pane"),scene);
      assert.equal(href("sidelights"),frosted && view==="inside"?"#landscape":scene);
      assert.equal(f.find("#sidelights").getAttribute("filter"),frosted?"url(#blur)":null);
      assert(!f.find("#pane").hasAttribute("filter"));
      assert(!f.find("#opening-view").hasAttribute("filter"));
      assert(!f.find(scene+' use[href="#glazing"]'));
      assert(!f.find("#hallway").hasAttribute("transform"));
      assert.equal(f.find("ha-card").classList.contains("night"),state==="below_horizon");
    }
  }
});

test("all scenes retain the same door clearance, scene clipping and badge anchor",t=>{
  const f=fixture(t);
  const visible=id=>!f.find("#"+id).hasAttribute("hidden");
  const near=(a,b)=>assert(Math.abs(a-b)<1e-8);
  f.update("on","unlocked");
  for(const view of ["inside","outside"])for(const handle of ["left","right"])
  for(const swing of ["away","toward"])for(const side_windows of ["none","left","right","both"])
  for(const door_style of ["modern","wood","classic","glass"]){
    f.card.setConfig({...config,view,side_windows,handle,swing,door_style,frosted:true,cylinder:true});
    const picture=f.find(".picture");
    const width={none:113.4,left:146.7,right:146.7,both:180}[side_windows];
    const x=Number(f.find("#inner").getAttribute("x"));
    near(Number(f.find("#inner").getAttribute("width")),width);
    for(const [element,anchor] of [[picture,x+width-2],[f.find("#batteryTarget"),x+2]]){
      const position=element.style.getPropertyValue("--badge-position");
      assert(position.endsWith("cqi"));
      near(parseFloat(position),anchor/2);
    }
    assert.equal(picture.classList.contains("outside"),view==="outside");
    assert.equal(visible("windows"),side_windows!=="none");
    assert.equal(visible("frost"),side_windows!=="none");
    assert.equal(f.find("#sidelights").hasAttribute("filter"),side_windows!=="none");
    assert.equal(f.find("#opening-cut").getAttribute("transform"),f.find("#pane-cut").getAttribute("transform"));
    for(const style of ["wood","classic","glass"])assert.equal(visible(style),style===door_style);
    if(door_style==="wood")assert.equal(picture.style.getPropertyValue("--door-color"),"#9c6037");
    if(door_style==="classic")assert.equal(f.find("#classic").getAttribute("d").match(/Z/g).length,6);
    if(door_style==="glass")assert.match(f.find("#glass-cut").getAttribute("d"),/^M.+Z$/);
    assert.doesNotMatch(f.find("svg").outerHTML,/NaN|undefined|Infinity/);
    assert.equal(f.find("#fittings").getAttribute("transform"),f.find("#assembly").getAttribute("transform"));
  }
  f.card.setConfig(config);
  assert(!visible("frost"));assert(!f.find("#sidelights").hasAttribute("filter"));
  assert.equal(f.calls.length,0);
  for(const invalid of [{door_style:"bogus"},{other_handle:"bar"},{side_windows:"all"},{frosted:1},{follow_sun:"false"},{view:"garden"}])
    assert.throws(()=>f.card.setConfig({...config,...invalid}));
});

test("appearance choices use HA select boxes, with a matching selection after every change",t=>{
  const f=fixture(t), e=f.card.constructor.getConfigElement();
  e.hass=f.hass;e.setConfig(config);f.d.body.append(e);
  const form=e.querySelector("ha-form");
  const section=name=>form.schema.find(s=>s.name===name).schema;
  const choices=()=>section("appearance").filter(s=>s.selector.select);
  assert.deepEqual(Array.from(choices(),s=>s.name),["door_style","view","opening_mechanism","swing","side_windows","handle_style","handle"]);
  assert.equal(section("interactions")[0].selector.select.mode,"dropdown");
  f.card.preview=true;
  e.addEventListener("config-changed",ev=>f.card.setConfig(ev.detail.config));
  for (const language of ["en","de"]) {
    e.hass={...f.hass,language};
    for (const field of choices()) {
      const selector=field.selector.select;
      assert.equal(selector.mode,"box");
      assert(selector.options.some(item=>item.value===form.data[field.name]));
      for (const option of selector.options) {
        assert(option.label);
        f.event(form,"value-changed",{value:{...form.data,[field.name]:option.value}});
        assert.equal(form.data[field.name],option.value);
        assert.equal(f.card._config[field.name],option.value);
      }
    }
  }
  assert.equal(f.calls.length,0);
});

test("preview renders all appearance combinations on the same card without sending actions",t=>{
  const f=fixture(t);
  f.card.preview=true;
  const ids=["door","face","edge","fittings","windows","frost","pull","knob","lever","cylinder",
    "wood","classic","glass","sidelights","pane","pane-cut","glass-cut","assembly","grip","rail","seams","arm"];
  const parts=Object.fromEntries(ids.map(id=>[id,f.find("#"+id)]));
  const shown=id=>!parts[id].hasAttribute("hidden");
  const classes=f.find("ha-card").classList, badge=f.find("ha-icon-button");
  const closed=f.face(), bool=[false,true];
  let total=0;
  for(const opening_mechanism of ["hinged","pivot"])
  for(const view of ["inside","outside"])for(const swing of ["away","toward"])
  for(const handle of ["left","right"])for(const handle_style of ["pull","lever","knob"])
  for(const door_style of ["modern","wood","classic","glass"])for(const cylinder of bool)
  for(const side_windows of ["none","left","right","both"])
  for(const frosted of side_windows==="none"?[false]:bool)for(const follow_sun of bool){
    f.card.setConfig({...config,view,opening_mechanism,swing,handle,handle_style,door_style,cylinder,side_windows,frosted,follow_sun});
    assert.equal(shown("windows"),side_windows!=="none");
    assert.equal(shown("frost"),frosted);
    assert.equal(parts.sidelights.hasAttribute("filter"),frosted);
    assert.equal(shown("cylinder"),cylinder);
    for(const style of ["wood","classic","glass"])assert.equal(shown(style),door_style===style);
    for(const type of ["pull","lever","knob"])assert.equal(shown(type),type===handle_style);
    const scene=view==="inside"?"#garden":"#hallway";
    assert.equal(parts.pane.getAttribute("href"),scene);
    assert.equal(parts.sidelights.getAttribute("href"),frosted && view==="inside"?"#landscape":scene);
    assert.equal(parts.assembly.getAttribute("transform"),parts.fittings.getAttribute("transform"));
    assert.equal(!!parts.assembly.getAttribute("transform")?.includes("scale(-1 1)"),handle==="left");
    for(const open of bool){
      f.update(open?"on":"off","unlocked");
      const face=parts.face.getAttribute("d");
      assert.equal(face!==closed,open);
      assert.equal(!!parts.edge.getAttribute("d"),open&&swing==="toward");
      assert.doesNotMatch(face,/NaN|undefined|Infinity/);
      if(door_style!=="modern"){
        const panel={wood:"seams",classic:"classic",glass:"glass-cut"}[door_style];
        const d=parts[panel].getAttribute("d");
        assert(d?.startsWith("M"));assert.doesNotMatch(d,/NaN|undefined|Infinity/);
      }
      f.gesture("tap");f.gesture("tap",badge);
      for(const dark of bool)for(const night of bool){
        f.hass.themes.darkMode=dark;
        f.hass.states["sun.sun"]={state:night?"below_horizon":"above_horizon"};
        f.update();
        assert.equal(classes.contains("dark"),dark);
        assert.equal(classes.contains("night"),follow_sun?night:dark);
        assert.equal(parts.face.getAttribute("d"),face);
        assert(parts.door.inert && badge.inert);
        total++;
      }
    }
  }
  assert.equal(total,43008);
  assert.deepEqual(f.calls,[]);assert.deepEqual(f.actions,[]);
});

test("only styles and side windows get monochrome icons, independent of the live preview",t=>{
  const f=fixture(t), e=f.card.constructor.getConfigElement();
  e.hass=f.hass; e.setConfig(config); f.d.body.append(e);
  const parser=new f.w.DOMParser(), form=e.querySelector("ha-form");
  const fields=()=>form.schema.find(s=>s.name==="appearance").schema.filter(s=>s.selector.select);
  const icons=new Map();
  for(const field of fields()){
    const illustrated=["door_style","handle_style","side_windows"].includes(field.name);
    for(const option of field.selector.select.options){
      if(!illustrated){
        assert(!("image" in option),field.name);
        continue;
      }
      const {value,image}=option;
      const key=field.name+"/"+value;
      icons.set(key,image);
      let geometry;
      for(const uri of [image.src,image.src_dark]){
        assert(uri.startsWith("data:image/svg+xml;"));
        const text=decodeURIComponent(uri.slice(uri.indexOf(",")+1));
        assert.doesNotMatch(text,/undefined|NaN|Infinity|<script|<style|href=|binary_sensor|lock\.door|button\.release/);
        const doc=parser.parseFromString(text,"image/svg+xml");
        assert.equal(doc.querySelector("parsererror"),null);
        const svg=doc.documentElement;
        assert.equal(svg.getAttribute("viewBox"),"0 0 24 24");
        const size=field.name==="handle_style"?"20":"36";
        assert.equal(svg.getAttribute("width"),size);
        assert.equal(svg.getAttribute("height"),size);
        assert.equal(svg.getAttribute("fill"),uri===image.src?"#363636":"#e6e6e6");
        assert(svg.children.length>0);
        assert.equal(svg.querySelector("[fill],[opacity],[fill-opacity]"),null);
        if(geometry)assert.equal(svg.innerHTML,geometry);
        geometry=svg.innerHTML;
        if(key==="handle_style/pull"){
          assert.equal(svg.children.length,1);
          assert.equal(svg.firstElementChild.localName,"rect");
        }
      }
    }
  }
  assert.equal(icons.size,11);
  assert.equal(new Set([...icons.values()].flatMap(image=>[image.src,image.src_dark])).size,22);
  for(const view of ["inside","outside"])for(const handle of ["left","right"])
  for(const handle_style of ["pull","lever","knob"])for(const door_style of ["modern","wood","classic","glass"]){
    e.setConfig({...config,view,handle,handle_style,door_style,side_windows:handle});
    for(const field of fields())for(const {value,image} of field.selector.select.options){
      assert.equal(image,icons.get(field.name+"/"+value));
    }
  }
  assert.equal(f.calls.length,0);
});

test("unlatch lives only under Interactions and is shown for an existing override or a required button",t=>{
  const f=fixture(t), editor=f.card.constructor.getConfigElement();
  editor.hass=f.hass;editor.setConfig({contact:config.contact});f.d.body.append(editor);
  const form=editor.querySelector("ha-form");
  const check=(show,open,required=false)=>{
    assert(!form.schema.some(s=>s.name==="button" || (s.name==="lock_badge" && s.schema.some(v=>v.name==="button"))));
    const actions=form.schema.find(s=>s.name==="interactions").schema;
    const buttons=actions.filter(s=>s.name==="button");
    assert.equal(buttons.length,show?1:0);
    if(show){
      assert.equal(actions[1],buttons[0]);
      assert.equal(buttons[0].required,required);
      assert.equal(buttons[0].selector.entity.filter.domain,"button");
    }
    const taps=actions[0].selector.select.options;
    assert.equal(taps.filter(o=>o.value==="open").length,open?1:0);
  };
  check(false,false);
  for(const language of ["en","de"]){
    f.hass.language=language;
    for(const flags of [0,2,1,5,0,1]){
      setFeature(f,flags);editor.hass=f.hass;
      editor.setConfig({contact:config.contact,lock:config.lock});
      check(false,true);
      assert.equal(form.data.tap,"contact");
      editor.setConfig({...config,...native});check(!(flags&1),true,!(flags&1));
      editor.setConfig({...config,tap:"contact"});check(true,true);
      editor.setConfig(config);check(true,true);
      editor.setConfig({lock:config.lock});check(false,false);
    }
    setFeature(f,1,"[0-9]+");editor.hass=f.hass;
    editor.setConfig({...config,...native});check(false,false);
    editor.setConfig(config);check(true,false);
    assert.equal(form.data.button,config.button);
  }
  assert.deepEqual(f.calls,[]);
});

test("incomplete button selection never activates a command on reconnect or a capability change",t=>{
  const f=fixture(t),e=f.card.constructor.getConfigElement();
  setFeature(f,0);e.hass=f.hass;e.setConfig({contact:config.contact,lock:config.lock,tap:"none"});f.d.body.append(e);
  const form=e.querySelector("ha-form"), actions=()=>form.schema.find(s=>s.name==="interactions").schema;
  const edit=props=>f.event(form,"value-changed",{value:{...form.data,...props}});
  let saved;e.addEventListener("config-changed",ev=>{saved=ev.detail.config;f.card.setConfig(saved)});
  edit({tap:"open"});assert.equal(form.data.tap,"open");assert.equal(saved.tap,"none");
  assert(actions().some(s=>s.name==="button"&&s.required));assert(!actions().some(s=>s.name==="confirm"));
  edit({color:"teal"});assert.equal(saved.tap,"none");assert.equal(saved.color,"teal");
  setFeature(f,1);e.hass=f.hass;f.tap();
  assert.equal(form.data.tap,"none");assert(!actions().some(s=>s.name==="button"));
  assert.equal(f.actions.length,0);assert.equal(f.calls.length,0);
  setFeature(f,0);e.hass=f.hass;edit({tap:"open"});edit({button:config.button});
  assert.equal(form.data.confirm,true);assert.equal(form.data.tap,"open");
  assert.equal(saved.button,config.button);assert(actions().some(s=>s.name==="confirm"));
  f.tap();assert(f.actions.at(-1).tap_action.confirmation);assert.equal(f.calls.length,0);
  edit({button:undefined});assert.equal(form.data.tap,"contact");assert(!saved.button);
  f.hass.states["lock.other"]={state:"locked",attributes:{supported_features:1}};
  edit({tap:"open"});edit({lock:"lock.other"});assert.equal(form.data.tap,"contact");
  assert.notEqual(saved.tap,"open");
  assert(!actions().some(s=>s.name==="button"));
});

test("reconnecting and unrelated edits preserve the chosen button and never change the opener",t=>{
  const f=fixture(t), editor=f.card.constructor.getConfigElement();
  setFeature(f,1);editor.hass=f.hass;editor.setConfig({...config,confirm:false});f.d.body.append(editor);
  const form=editor.querySelector("ha-form"),saved=[];
  editor.addEventListener("config-changed",ev=>saved.push(ev.detail.config));
  const lock=f.hass.states[config.lock];
  for(const state of [undefined,{state:"unavailable",attributes:{}},{state:"unknown",attributes:{}},lock]){
    f.hass.states[config.lock]=state;
    const count=saved.length;
    editor.hass=f.hass;
    assert.equal(saved.length,count);
    assert(form.schema.find(s=>s.name==="interactions").schema.some(s=>s.name==="button"));
    f.event(form,"value-changed",{value:{...form.data,handle:"left"}});
    assert.equal(saved.at(-1).button,config.button);
    assert.equal(saved.at(-1).confirm,false);
    assert.equal(form.data.tap,"open");
    assert(!("lock_badge" in saved.at(-1)));
  }
  f.event(form,"value-changed",{value:{...form.data,button:undefined}});
  assert(!("button" in saved.at(-1)));
  assert.equal(saved.at(-1).tap,"open");
  assert.equal(form.data.confirm,true);
  assert.deepEqual(f.calls,[]);
});

test("a PIN prompt blocks a configured button and invalidates a pending approval",t=>{
  const f=fixture(t);
  setFeature(f,1);f.tap();
  const request=f.actions[0].tap_action;
  setFeature(f,1,"[0-9]+");f.confirm(request);
  f.tap();
  assert.equal(f.actions.at(-1).entity,config.lock);
  assert.equal(f.actions.at(-1).tap_action.action,"more-info");
  setFeature(f,1);f.confirm(request);
  assert.deepEqual(f.calls,[]);
});

test("lock alone is static and routes door and badge to HA for every lock state",t=>{
  const f=fixture(t);
  f.update("on","unlocked");
  const open=f.face();
  f.card.setConfig({lock:config.lock});
  const still=f.face();
  assert.notEqual(open,still);
  assert(!f.find(".badge-target").hidden);
  assert(!f.find("ha-card").classList.contains("unknown"));
  for (const state of ["locked","unlocking","unlocked","opening","open","locking","jammed","unknown","unavailable"]) {
    f.update("on",state);f.advance(3100);
    assert.equal(f.face(),still);
    assert.equal(f.icon(),{
      locked:"mdi:lock",unlocked:"mdi:lock-open-variant",open:"mdi:lock-open-variant",
      locking:"mdi:lock-clock",unlocking:"mdi:lock-clock",opening:"mdi:lock-clock",
      jammed:"mdi:lock-alert",unknown:"mdi:lock-question",unavailable:"mdi:lock-question"
    }[state]);
    assert.doesNotMatch(f.find("#door").title,/Offen|Geschlossen|Türkontakt|offen/);
    const n=f.actions.length;
    f.tap();f.gesture("hold");f.find("ha-icon-button").click();
    assert.equal(f.actions.length,n+3);
  }
  assert(f.actions.every(a=>a.entity===config.lock && a.tap_action.action==="more-info"));
  delete f.hass.states[config.lock];f.update();
  assert.equal(f.face(),still);assert.match(f.find("#door").title,/Nicht verfügbar/);
  assert.equal(f.calls.length,0);
});

test("stale open, badge lock and old confirmations cannot operate a lock without a contact",t=>{
  const f=fixture(t);
  setFeature(f,1);f.tap();const request=f.actions[0].tap_action;
  for (const tap of ["open","lock.open","contact",undefined]) {
    f.card.setConfig({lock:config.lock,button:config.button,tap,confirm:false,...directBadge});
    f.confirm(request);f.update("off","unlocked");
    f.tap();f.find("ha-icon-button").click();
    assert.equal(f.actions.at(-1).tap_action.action,"more-info");
    assert.equal(f.actions.at(-1).entity,config.lock);
    assert.equal(f.calls.length,0);
  }
  assert.equal(f.actions.filter(a=>a.tap_action.confirmation).length,1);
});

test("lock-only respects custom actions, preview, offline state and changes to a paired card",t=>{
  const f=fixture(t);
  f.card.setConfig({lock:config.lock,tap:"none",hold_action:{action:"none"},badge_action:{action:"navigate",navigation_path:"/home"}});
  f.tap();f.gesture("hold");assert.equal(f.actions.length,0);
  f.find("ha-icon-button").click();assert.equal(f.actions.at(-1).tap_action.navigation_path,"/home");
  f.card.setConfig({lock:config.lock});f.card.preview=true;f.tap();f.find("ha-icon-button").click();
  f.card.preview=false;f.hass.connected=false;f.update();f.tap();f.gesture("hold");f.find("ha-icon-button").click();
  assert.equal(f.actions.length,1);
  f.hass.connected=true;f.update();setFeature(f,1,".+");f.tap();
  assert.equal(f.actions.at(-1).entity,config.lock);
  f.card.setConfig({...config,...directBadge});
  delete f.hass.states[config.contact];f.update(undefined,"unlocked");
  assert(f.find("ha-card").classList.contains("unknown"));
  f.tap();f.find("ha-icon-button").click();assert.equal(f.actions.length,2);
  assert.equal(f.calls.length,0);
});

test("empty setup requires an entity and the first selection sets the right tap target",t=>{
  for (const key of ["lock","contact"]) {
    const f=fixture(t), e=f.card.constructor.getConfigElement();
    f.card.setConfig({});e.hass=f.hass;e.setConfig({});f.d.body.append(e);
    const form=e.querySelector("ha-form");
    assert(!f.find("#setup").hidden);
    assert.match(f.find("#setup").textContent,/Türkontakt.*Schloss/);
    f.tap();f.gesture("hold");f.find("ha-icon-button").click();assert.equal(f.actions.length,0);
    assert.deepEqual(Array.from(form.schema.filter(s=>s.visible!==false),s=>s.name),["contact","lock"]);
    e.addEventListener("config-changed",ev=>f.card.setConfig(ev.detail.config));
    f.event(form,"value-changed",{value:{...form.data,[key]:config[key]}});
    assert.equal(form.data.tap,key);assert(f.find("#setup").hidden);
    assert(form.schema.find(s=>s.name===key).required);
    f.tap();assert.equal(f.actions.at(-1).entity,config[key]);assert.equal(f.calls.length,0);
  }
});

test("editor keeps HA panel order and removes direct commands only on deliberate contact removal",t=>{
  const f=fixture(t), e=f.card.constructor.getConfigElement();setFeature(f,1);
  const old={...config,...directBadge,confirm:false,grid_options:{columns:6},open_action:{action:"none"}};
  e.hass=f.hass;e.setConfig(old);f.d.body.append(e);
  const form=e.querySelector("ha-form"),visible=fields=>Array.from(fields.filter(s=>s.visible!==false),s=>s.name);
  const section=name=>form.schema.find(s=>s.name===name).schema;
  const edit=props=>f.event(form,"value-changed",{value:{...form.data,...props}});
  let saved;e.addEventListener("config-changed",ev=>saved=ev.detail.config);
  assert.deepEqual(visible(form.schema),["contact","lock","appearance","interactions","batteries","lock_badge"]);
  assert(!form.schema[0].required && !form.schema[1].required);
  delete f.hass.states[config.contact];e.hass=f.hass;
  edit({door_style:"glass"});assert.equal(saved.button,config.button);assert.equal(saved.confirm,false);
  assert.equal(saved.badge_action.action,"lock");
  edit({contact:undefined});
  assert.deepEqual(visible(form.schema),["contact","lock","appearance","interactions","batteries","lock_badge"]);
  assert(!visible(section("appearance")).includes("swing"));
  assert.deepEqual(visible(section("interactions")),["tap","hold_action","badge_tap"]);
  assert.equal(section("interactions")[1].context.entity_id,"lock");
  assert.deepEqual(Array.from(section("interactions")[0].selector.select.options,o=>o.value),["lock","none"]);
  assert(!section("interactions")[2].selector.select.options.some(o=>o.value==="lock"));
  assert.equal(form.data.tap,"lock");assert.equal(form.data.badge_tap,"more-info");
  for (const k of ["button","confirm","open_action","badge_action","badge_hold_action","contact"]) assert(!(k in saved),k);
  assert.equal(saved.door_style,"glass");assert.equal(saved.grid_options.columns,6);
  edit({contact:config.contact});assert(visible(section("appearance")).includes("swing"));
  assert.notEqual(form.data.tap,"open");assert(form.data.confirm);assert.equal(form.data.badge_tap,"more-info");
  assert.equal(old.confirm,false);assert.equal(old.badge_action.action,"lock");
});

test("opening labels describe the physical direction while preserving viewer-relative YAML",t=>{
  const f=fixture(t), editor=f.card.constructor.getConfigElement();
  editor.hass=f.hass;editor.setConfig(config);f.d.body.append(editor);
  const form=editor.querySelector("ha-form");
  const field=()=>form.schema.find(s=>s.name==="appearance").schema.find(s=>s.name==="swing");
  const flip=view=>f.event(form,"value-changed",{value:{...form.data,view}});
  let saved;
  editor.addEventListener("config-changed",e=>saved=e.detail.config);
  for(const language of ["en","de","fr"]){
    editor.hass={...f.hass,language};
    const labels=language==="de"?["Nach innen","Nach außen"]:["Opens inward","Opens outward"];
    const check=swing=>{
      const options=field().selector.select.options;
      assert.deepEqual(Array.from(options,o=>o.value),form.data.view==="inside"?["toward","away"]:["away","toward"]);
      assert.deepEqual(Array.from(options,o=>o.label),labels);
      assert.equal(form.data.swing,swing);
    };
    for(const view of ["inside","outside"])for(const swing of ["toward","away"]){
      editor.setConfig({...config,view,swing,handle:"left",badge_action:{action:"lock"}});
      check(swing);
      flip(view==="inside"?"outside":"inside");
      check(swing);
      assert.equal(saved.handle,"left");
      assert.equal(saved.badge_action.action,"lock");
      flip(view);
      check(swing);
      assert.equal(saved.swing??"toward",swing);
      assert.equal(saved.view??"inside",view);
      assert.equal(saved.handle,"left");
    }
  }
  assert.equal(f.calls.length,0);
});

test("only compact layouts lower the minimum size of both badge circles",t=>{
  const f=fixture(t);
  const styles=f.find("style").textContent;
  for(const id of ["#badge","#batteryBadge"]) {
    assert(f.find(id).matches(".picture .door-badge"));
    assert(f.find(id+" ha-state-icon"));
  }
  // jsdom has no layout engine. Compact rules must preserve the shared width.
  const sheet=new f.w.CSSStyleSheet();
  sheet.replaceSync(styles);
  const widths=[...sheet.cssRules].flatMap(rule=>[rule,...(rule.cssRules ?? [])])
    .filter(rule=>rule.selectorText===".door-badge" && rule.style.width);
  assert.equal(widths.length,1);
  assert.equal(widths[0].style.width.replaceAll(" ",""),"clamp(var(--badge-min-size),17cqi,var(--ha-space-12))");
  assert.equal(widths[0].style.getPropertyValue("--badge-min-size"),"var(--ha-space-7)");
  const overrides=[...sheet.cssRules].filter(rule=>rule instanceof f.w.CSSContainerRule &&
    rule.cssText.includes("--badge-min-size:"));
  assert.equal(overrides.length,1);
  assert.match(overrides[0].conditionText,/door-card .*width < 8\.25rem.* or .*height < 5rem/);
  const compact=[...overrides[0].cssRules].find(rule=>rule.selectorText===".door-badge");
  assert.equal(compact.style.getPropertyValue("--badge-min-size"),"var(--ha-space-4)");
  assert.match(widths[0].style.border,/cqi/);
});

test("compact buttons keep both circles aligned to the frame independently of the tap areas",t=>{
  const f=fixture(t);
  const sheet=new f.w.CSSStyleSheet();
  sheet.replaceSync(f.find("style").textContent);
  const compact=[...sheet.cssRules].find(rule=>rule.conditionText?.startsWith("door-card"));
  const style=selector=>[...compact.cssRules].find(rule=>rule.selectorText===selector).style;
  for(const selector of [".badge-target","#batteryTarget"]){
    assert.match(style(selector).getPropertyValue("--target-x"),/var\(--badge-x\)/);
  }
  const offset=style(".door-badge").transform;
  for(const axis of ["x","y"]){
    assert(offset.includes(`var(--badge-${axis}) - var(--target-${axis})`));
  }
});

test("all lock states share the inner badge sizing and the original HA button",t=>{
  const f=fixture(t);
  const button=f.find("ha-icon-button"), icon=f.find("#badge ha-state-icon");
  const styles=f.find("style").textContent;
  assert.match(styles,/\.door-badge\s*\{[^}]*container-type:\s*inline-size/);
  assert.match(styles,/\.door-badge ha-state-icon\s*\{\s*--mdc-icon-size:\s*calc\(100cqi \* 2 \/ 3\)/);
  // Only a narrow picture can override the native button dimensions.
  const sheet=new f.w.CSSStyleSheet();
  sheet.replaceSync(styles);
  const overrides=[...sheet.cssRules].filter(rule=>rule.cssText.includes("--ha-icon-button-size:"));
  assert.equal(overrides.length,1);
  assert(overrides[0] instanceof f.w.CSSContainerRule);
  assert.match(overrides[0].conditionText,/width </);
  assert.match(overrides[0].cssText,/50cqi/);
  for(const state of ["unlocked","locked","locking","unlocking","jammed","unknown","unavailable"]){
    f.update("off",state);
    assert.equal(f.find("ha-icon-button"),button);
    assert.equal(f.find("#badge ha-state-icon"),icon);
    assert(button.contains(icon));
  }
  assert.equal(f.calls.length,0);
});

test("unknown, unavailable and missing locks use the neutral question badge until recovery",t=>{
  const f=fixture(t,{badge_action:{action:"lock"}});
  const lock=f.hass.states[config.lock];
  const button=f.find("ha-icon-button");
  const badge=f.find("#badge");
  for (const [state,label] of [["unknown","Unbekannt"],["unavailable","Nicht verfügbar"],[null,"Nicht verfügbar"]]) {
    f.update("off","unlocked");
    if(state===null) {delete f.hass.states[config.lock];f.update();}
    else f.update("off",state);
    assert.equal(f.icon(),"mdi:lock-question");
    assert.equal(badge.style.getPropertyValue("--status"),"var(--state-unavailable-color)");
    assert(button.label.includes(label));
    f.tap();button.click();
    f.hass.states[config.lock]=lock;
    f.update("off","locked");
    assert.equal(f.icon(),"mdi:lock");
    assert.match(badge.style.getPropertyValue("--status"),/state-lock-locked-color/);
  }
  assert.equal(f.actions.length,0);assert.equal(f.calls.length,0);
});

test("lock outage clears conflict warnings and does not confuse a missing contact with a missing lock",t=>{
  const f=fixture(t);
  f.update("on","locked");f.advance(3100);assert.equal(f.icon(),"mdi:lock-alert");
  f.update("on","unavailable");assert.equal(f.icon(),"mdi:lock-question");
  f.update("on","locked");assert.equal(f.icon(),"mdi:lock-clock");
  f.update("on","unknown");f.advance(3100);assert.equal(f.icon(),"mdi:lock-question");
  f.update("unavailable","unlocked");assert.equal(f.icon(),"mdi:lock-open-variant");
  f.update("unknown","locked");assert.equal(f.icon(),"mdi:lock");
  f.card.setConfig({contact:config.contact});assert(f.find(".badge-target").hidden);
  assert.equal(f.calls.length,0);
});

const neutralRules = [{condition:"or",conditions:[
  {condition:"numeric_state",entity_id:"zone.home",above:0},
  {condition:"time",after:"06:00:00",before:"22:00:00"},
]}];

test("each appearance and interaction edit preserves every unrelated setting",t=>{
  const f=fixture(t), editor=f.card.constructor.getConfigElement();
  editor.hass=f.hass;
  f.d.body.append(editor);
  let saved;
  editor.addEventListener("config-changed",e=>saved=JSON.parse(JSON.stringify(e.detail.config)));
  const base={...config,view:"inside",door_style:"glass",side_windows:"left",frosted:true,
    color:"#373f45",handle:"left",handle_style:"knob",other_handle:"lever",cylinder:true,
    opening_mechanism:"pivot",swing:"away",follow_sun:true,neutral_conditions:neutralRules,
    tap:"open",confirm:false,badge_action:{action:"lock"},badge_hold_action:{action:"none"},
    hold_action:{action:"navigate",navigation_path:"/home"},open_action:{action:"none"},
    grid_options:{columns:6,rows:"auto"},visibility:[{condition:"user",users:["u"]}]};
  const form=()=>editor.querySelector("ha-form");
  const edit=patch=>f.event(form(),"value-changed",{value:{...form().data,...patch}});
  const variants={
    color:["teal","#123456",undefined],neutral_conditions:[[{condition:"template",value_template:"{{ true }}"}],[]],
    confirm:[true],open_action:[{action:"navigate",navigation_path:"/garden"}],
    hold_action:[{action:"none"}],badge_hold_action:[{action:"navigate",navigation_path:"/door"}],
    tap:["none","contact","lock"],
  };
  const defaults={door_style:"modern",side_windows:"both",view:"inside",opening_mechanism:"hinged",
    swing:"toward",handle_style:"pull",handle:"right",cylinder:false,frosted:false,follow_sun:false,confirm:true};
  editor.setConfig(structuredClone(base));
  for(const field of form().schema.find(s=>s.name==="appearance").schema){
    const choices=field.selector.select?.options.map(o=>o.value) ??
      (field.selector.boolean ? [true,false] : variants[field.name]);
    assert(choices,field.name);
    variants[field.name]=choices;
  }
  for(const [key,choices] of Object.entries(variants))for(const choice of choices){
    if(choice===base[key]) continue;
    editor.setConfig(structuredClone(base));
    saved=undefined;
    edit({[key]:choice});
    const expected={...base,[key]:choice};
    if(choice===defaults[key] || choice?.length===0) delete expected[key];
    assert.deepEqual(saved,expected,key+" "+JSON.stringify(choice));
    editor.setConfig(saved);
    assert.deepEqual(JSON.parse(JSON.stringify(form().data[key]??[])),choice??[],key);
  }
  assert.equal(f.calls.length,0);
});

test("every viewing side change keeps selected geometry and hardware across repeated edits",t=>{
  const f=fixture(t), editor=f.card.constructor.getConfigElement();
  editor.hass=f.hass; f.d.body.append(editor);
  let saved;
  editor.addEventListener("config-changed",ev=>saved=JSON.parse(JSON.stringify(ev.detail.config)));
  for(const view of ["inside","outside"])for(const handle of ["left","right"])
  for(const handle_style of ["knob","lever","pull"])for(const swing of ["away","toward"])
  for(const opening_mechanism of ["pivot","hinged"])for(const side_windows of ["left","right","none","both"])
  for(const door_style of ["wood","classic","glass","modern"]){
    const initial={...config,door_style,handle,handle_style,swing,opening_mechanism,side_windows,frosted:true,
      neutral_conditions:neutralRules,confirm:false};
    editor.setConfig({...initial,view});
    const form=editor.querySelector("ha-form");
    for(const next of [view==="inside"?"outside":"inside",view]){
      f.event(form,"value-changed",{value:{...form.data,view:next}});
      assert.deepEqual({view:"inside",...saved},{...initial,view:next});
    }
  }
  assert.equal(f.calls.length,0);
});

test("neutral conditions are optional, localised, lock-specific and independent of dashboard visibility",t=>{
  const f=fixture(t), editor=f.card.constructor.getConfigElement();
  editor.hass=f.hass; editor.setConfig({contact:config.contact}); f.d.body.append(editor);
  const form=editor.querySelector("ha-form");
  const lockPanel=()=>form.schema.find(s=>s.name==="lock_badge");
  const field=()=>lockPanel().schema.find(s=>s.name==="neutral_conditions");
  assert.equal(lockPanel().visible,false);
  assert(!lockPanel().expanded);
  assert(lockPanel().flatten);
  const visibility=[{condition:"user",users:["u"]}];
  editor.setConfig({lock:config.lock,visibility});
  assert.equal(lockPanel().visible,true);
  assert.equal(form.computeLabel(lockPanel()),"Schlosssymbol");
  assert.equal(form.computeHelper(field()),"");
  assert(field().selector.condition);
  const label=form.computeLabel(field());
  assert.match(label.textContent,/grau/);
  assert.equal(label.style.fontWeight,"var(--ha-font-weight-normal)");
  assert.equal(label.style.paddingBlockEnd,"var(--ha-space-3)");
  assert.equal(label.style.color,"");
  editor.hass={...f.hass,language:"fr"};
  assert.match(form.computeLabel(field()).textContent,/gray/);
  assert.equal(form.computeLabel(lockPanel()),"Lock badge");
  assert.equal(form.computeHelper(field()),"");
  let saved;
  editor.addEventListener("config-changed",e=>saved=e.detail.config);
  for(const value of [neutralRules,[]]){
    f.event(form,"value-changed",{value:{...form.data,neutral_conditions:value}});
    assert.equal(saved.neutral_conditions,value.length?value:undefined);
    assert(!("lock_badge" in saved));
    assert.equal(saved.visibility,visibility);
    assert.equal(saved.lock,config.lock);
    assert.equal(form.data.tap,"lock");
  }
});

test("the native condition subscription only changes the unlocked color, never controls or warnings",async t=>{
  const f=fixture(t,{neutral_conditions:neutralRules,...directBadge});
  const subs=[];
  f.hass.connection.subscribeMessage=async (send,message)=>{
    const sub={send,message,stops:0};subs.push(sub);return ()=>sub.stops++;
  };
  const status=()=>f.find("#badge").style.getPropertyValue("--status");
  const badge=f.find("ha-icon-button");
  f.update();assert.equal(subs.length,0);
  f.update("off","unlocked");
  await new Promise(setImmediate);
  const sub=subs[0],label=badge.label;
  assert.deepEqual(JSON.parse(JSON.stringify(sub.message)),{type:"subscribe_condition",
    condition:{condition:"and",conditions:neutralRules}});
  assert.match(status(),/state-lock-unlocked/);
  for(const msg of [{result:false},{result:"true"},{},{result:true,error:"invalid"},
    {result:true,template_errors:["undefined variable"]}]){
    sub.send({result:true});assert.equal(status(),"var(--state-inactive-color)");
    assert.equal(f.icon(),"mdi:lock-open-variant");assert.equal(badge.label,label);
    assert.equal(badge.inert,false);
    sub.send(msg);assert.match(status(),/state-lock-unlocked/);
  }
  sub.send({result:true});
  f.card.setConfig({...config,...directBadge,neutral_conditions:structuredClone(neutralRules),view:"outside"});
  f.hass.themes.darkMode=true;f.update();
  assert.equal(subs.length,1);assert.equal(status(),"var(--state-inactive-color)");
  assert.equal(f.calls.length,0);badge.click();assert.equal(f.calls[0][1],"lock");
  assert.equal(f.icon(),"mdi:lock-clock");assert.equal(status(),"var(--disabled-color)");
  f.update("on","locked");f.advance(3000);assert.equal(status(),"var(--warning-color)");
  await new Promise(setImmediate);assert.equal(sub.stops,1);
  for(const state of ["open","locked","jammed","locking","unlocking","opening","unknown","unavailable"]){
    f.update("off",state);sub.send({result:true});
    assert(status().includes(["unknown","unavailable"].includes(state)?"state-unavailable":"state-lock-"+state));
  }
  assert.equal(subs.length,1);
  assert.equal(f.calls.length,1);
});

test("late condition results and pending subscriptions cannot cross edits, users, connections or removal",async t=>{
  const f=fixture(t,{neutral_conditions:neutralRules});
  const subs=[];
  const subscribeMessage=send=>new Promise(resolve=>{
    const sub={send,stops:0,finish:()=>resolve(()=>sub.stops++)};subs.push(sub);
  });
  const neutral=()=>f.find("#badge").style.getPropertyValue("--status")==="var(--state-inactive-color)";
  f.hass.connection.subscribeMessage=subscribeMessage;
  f.update("off","unlocked");
  const rule=[{condition:"template",value_template:"{{ true }}"}];
  for(const change of [
    ()=>f.card.setConfig({...config,neutral_conditions:rule}),
    ()=>{f.hass.user={id:"another"};f.update()},
    ()=>{f.hass.connection={connected:true,subscribeMessage};f.update()},
    ()=>{f.hass.connected=false;f.update();assert(!neutral());f.hass.connected=true;f.update()},
    ()=>{f.card.remove();f.d.body.append(f.card)},
    ()=>{f.update("off","locked");f.update("off","unlocked")},
    ()=>f.card.setConfig(config),
  ]){
    const old=subs.at(-1);
    old.send({result:true});assert(neutral());
    change();assert(!neutral());
    old.send({result:true});assert(!neutral());
    old.finish();await new Promise(setImmediate);assert.equal(old.stops,1);
  }
  assert.equal(subs.length,7);
  assert.equal(f.calls.length,0);
});

test("empty, disabled, unavailable or rejected rules keep the regular badge without retry loops",async t=>{
  const f=fixture(t);
  let attempts=0;
  f.hass.connection.subscribeMessage=async()=>{attempts++;throw Error("unsupported")};
  f.update("off","unlocked");
  const disabled={condition:"template",value_template:"{{ true }}",enabled:false};
  for(const neutral_conditions of [null,{},[],[disabled],[null],[{condition:"and",conditions:[]}],
    [{condition:"or",conditions:[{condition:"and",conditions:[disabled]}]}]]){
    f.card.setConfig({...config,neutral_conditions});
    assert.equal(attempts,0);
  }
  f.card.setConfig({...config,neutral_conditions:neutralRules});
  await new Promise(setImmediate);
  for(let i=0;i<10;i++)f.update();
  assert.equal(attempts,1);
  assert.match(f.find("#badge").style.getPropertyValue("--status"),/state-lock-unlocked/);
  assert.equal(f.calls.length,0);
});

function batteryFixture(t) {
  const f=fixture(t), {hass,card,w}=f;
  hass.entities={[config.contact]:{device_id:"contact"},[config.lock]:{device_id:"lock"}};
  const add=(id,value,device="lock",kind="battery",unit="%")=>{
    hass.entities={...hass.entities,[id]:{device_id:device}};
    hass.states[id]={entity_id:id,state:value,attributes:{device_class:kind,unit_of_measurement:unit}};
  };
  const details=[];
  card.addEventListener("hass-more-info",e=>details.push(e.detail.entityId));
  const target=f.find("#batteryTarget"),button=target.querySelector("ha-icon-button");
  const refresh=()=>{card.hass={...hass}};
  const set=(id,value)=>{hass.states[id].state=value;refresh()};
  return {...f,details,add,refresh,set,target,button};
}

function pickerFixture(t) {
  const f=batteryFixture(t);
  f.add(config.contact,"off","front","door");
  f.add("binary_sensor.opening","on","front","opening");
  f.add(config.lock,"locked","front","lock");
  f.hass.states[config.lock].attributes.supported_features=1;
  f.add(config.button,"2026-01-01","front","button");
  f.add("sensor.level","5","front");
  return {...f,suggest:f.w.customCards[0].getEntitySuggestion,stub:f.card.constructor.getStubConfig};
}

test("By entity starts with only the selected contact or lock and opens its More Info",t=>{
  const f=pickerFixture(t);
  for(const [field,id] of [["contact",config.contact],["contact","binary_sensor.opening"],["lock",config.lock]]){
    const suggested=f.suggest(f.hass,id);
    assert.deepEqual({...suggested.config},{type:config.type,[field]:id});
    f.card.setConfig(suggested.config);
    assert(f.find("#setup").hidden);
    assert.equal(f.find(".badge-target").hidden,field!=="lock");
    f.card.preview=true;f.tap();assert(!f.actions.length);
    f.card.preview=false;f.tap();
    const action=f.actions.pop();
    assert.equal(action.entity,id);
    assert.equal(action.tap_action.action,"more-info");
  }
  assert(!f.calls.length&&!f.actions.length);
});

test("By card honors HA ordering, exclusions, omitted lists and explicit empty lists",t=>{
  const {hass,stub,suggest,card,find}=pickerFixture(t);
  const {contact,lock}=config;
  assert.deepEqual({...stub(hass,[lock,contact],[])},{lock});
  assert.deepEqual({...stub(hass,[contact],[lock])},{contact});
  assert.deepEqual({...stub(hass,undefined,[lock])},{lock});
  assert.deepEqual({...stub(hass)},{contact});
  assert.deepEqual({...stub()},{});
  for(const entry of [{hidden:true},{disabled_by:"user"},{entity_category:"diagnostic"},
    {platform:"group"},{capabilities:{group_entities:[lock]}}]){
    hass.entities[contact]=entry;
    assert.deepEqual({...stub(hass,[contact],[lock])},{lock});
    assert.equal(suggest(hass,contact).config.contact,contact);
  }
  const empty=stub(hass,[],[]);
  assert.deepEqual({...empty},{});
  card.setConfig(empty);assert(!find("#setup").hidden);
});

test("both pickers skip unrelated, missing, malformed and stale entities",t=>{
  const {add,hass,stub,suggest}=pickerFixture(t);
  for(const kind of ["motion","window","garage_door","battery","lock"])
    add("binary_sensor."+kind,"on","front",kind);
  add("lock.invalid.id","locked");
  for(const id of [...Object.keys(hass.states),null,"lock.missing"]){
    if([config.contact,"binary_sensor.opening",config.lock].includes(id))continue;
    assert.equal(suggest(hass,id),null,id);
    assert.deepEqual({...stub(hass,[id],[])},{});
  }
  for(const id of [config.contact,config.lock]){
    const state=hass.states[id];
    for(const override of [{state:"unknown"},{state:"unavailable"},{entity_id:"lock.other"},
      {attributes:undefined},{attributes:{...state.attributes,restored:true}}]){
      hass.states[id]={...state,...override};
      assert.equal(suggest(hass,id),null);
      assert.deepEqual({...stub(hass,[id],[])},{});
    }
  }
});

test("By card previews stay inert without a preview flag and re-enable on the dashboard",t=>{
  const f=pickerFixture(t), picker=f.d.createElement("hui-card-picker");
  f.d.body.append(picker);
  picker.attachShadow({mode:"open"}).append(f.card);
  f.card.setConfig(f.stub(f.hass,[config.lock],[]));
  assert(!f.target.hidden);
  const lockButton=f.find(".badge-target ha-icon-button");
  assert(f.find("#door").inert&&lockButton.inert&&f.button.inert);
  f.tap();lockButton.click();f.button.click();
  assert(!f.calls.length&&!f.actions.length&&!f.details.length);
  f.d.body.append(f.card);
  assert(!f.find("#door").inert&&!lockButton.inert&&!f.button.inert);
  f.tap();assert.equal(f.actions[0].entity,config.lock);
});

test("resizing with both badges keeps their taps separate from the open confirmation",t=>{
  const f=batteryFixture(t);
  f.add("sensor.level","12");f.refresh();
  f.card.layout="grid";
  const lock=f.find("#badge").closest("ha-icon-button");
  for(const [columns,rows] of [[2,1],[2,2],[3,1],[3,2],[4,2],[6,"auto"],[2,1]]){
    f.card.setConfig({...config,grid_options:{columns,rows}});
    assert(!f.target.hidden && !lock.parentElement.hidden);
    const count=f.actions.length;
    f.button.click();
    assert.equal(f.details.at(-1),"sensor.level");
    assert.equal(f.actions.length,count);
    lock.click();
    assert.equal(f.actions.at(-1).entity,config.lock);
    f.tap();
    assert(f.actions.at(-1).tap_action.confirmation);
    assert.equal(f.actions.length,count+2);
    assert.equal(f.calls.length,0);
  }
});

test("battery thresholds use valid readings, device class and the manufacturer's low flag",t=>{
  const f=batteryFixture(t),id="sensor.level",flag="binary_sensor.low";
  f.add(id,"21");f.add("binary_sensor.charging","on","lock","battery_charging");
  f.refresh();assert(f.target.hidden);
  for(const value of ["20","0","19.5"]){f.set(id,value);assert(!f.target.hidden)}
  for(const value of ["unknown","unavailable",""," ","-1","1%","101","20.01"]){
    f.set(id,value);assert(f.target.hidden,value);
  }
  f.add(flag,"off");f.set(id,"10");assert(f.target.hidden);
  f.set(flag,"unknown");assert(!f.target.hidden);
  f.set(flag,"on");f.set(id,"38");f.button.click();
  f.set(id,"unavailable");f.button.click();
  assert.deepEqual(f.details,[id,flag]);
  f.set(flag,"unavailable");assert(f.target.hidden);
  f.add(id,"2","lock","battery","V");f.refresh();assert(f.target.hidden);
  assert(!f.actions.length&&!f.calls.length);
});

test("only unique visible device batteries are automatic and explicit choices never switch targets",t=>{
  const f=batteryFixture(t);
  f.add("sensor.outside","1","other");f.add("sensor.level","4");
  f.hass.entities["sensor.level"].hidden=true;f.refresh();assert(f.target.hidden);
  f.hass.entities["sensor.level"].hidden=false;f.refresh();assert(!f.target.hidden);
  f.add("sensor.keypad","unavailable");f.refresh();assert(f.target.hidden);
  f.card.setConfig({...config,lock_battery:"sensor.outside"});f.button.click();
  assert.deepEqual(f.details,["sensor.outside"]);
  f.set("sensor.outside","unknown");assert(f.target.hidden);
  f.card.setConfig({...config,lock_battery:"sensor.level"});f.button.click();
  assert.equal(f.details.at(-1),"sensor.level");
  f.card.setConfig({...config,lock_battery:"sensor.missing"});assert(f.target.hidden);
  assert.throws(()=>f.card.setConfig({...config,lock_battery:config.lock}),/battery sensor/);
});

test("a shared device opens one More Info and both single-entity setups keep independent controls",t=>{
  const f=batteryFixture(t);
  f.hass.entities[config.contact].device_id="lock";
  f.add("sensor.shared","8");f.refresh();
  for(const cfg of [config,{contact:config.contact},{lock:config.lock}]){
    f.card.setConfig(cfg);f.button.click();assert(!f.target.hidden);
    assert.equal(f.find("#badge").closest(".badge-target").hidden,!cfg.lock);
  }
  assert.deepEqual(f.details,Array(3).fill("sensor.shared"));
  assert.equal(f.target.style.getPropertyValue("--badge-position"),"6cqi");
  assert(!f.calls.length&&!f.actions.length);
});

test("two low batteries use native rows, close before More Info and discard stale selections",t=>{
  const f=batteryFixture(t);
  for(const tag of ["ha-adaptive-dialog","ha-list-item-button"]){
    f.w.customElements.define(tag,class extends f.w.HTMLElement{});
  }
  f.hass.formatEntityState=s=>s.state+" %";
  f.add("sensor.contact","12","contact");f.add("sensor.lock","16");f.refresh();
  const open=()=>{f.button.click();return f.find("ha-adaptive-dialog")};
  const dialog=open();assert(dialog.open);assert.equal(dialog.headerTitle,"Niedriger Batteriestand");
  assert.deepEqual(Array.from(dialog.children,item=>item.headline),["Türkontakt","Schloss"]);
  assert.deepEqual(Array.from(dialog.children,item=>item.textContent),["12 %","16 %"]);
  dialog.lastElementChild.click();assert(!dialog.open);assert(!f.details.length);
  f.event(dialog,"closed");assert.deepEqual(f.details,["sensor.lock"]);
  const stale=open();stale.firstElementChild.click();f.set("sensor.contact","95");
  f.event(stale,"closed");assert(!stale.isConnected);assert.equal(f.details.length,1);
  f.set("sensor.contact","10");const next=open();f.card.remove();assert(!next.isConnected);
  assert(!f.calls.length&&!f.actions.length);
});

test("battery badge is inert in previews and offline, with no changes to lock actions",t=>{
  const f=batteryFixture(t);f.add("sensor.level","5");f.refresh();
  for(const key of ["preview","editMode"]){
    f.card[key]=true;assert(f.button.inert);f.button.click();f.card[key]=false;
  }
  f.hass.connected=false;f.refresh();f.button.click();assert(f.target.hidden);
  f.hass.connected=true;f.refresh();assert(!f.target.hidden);assert(!f.details.length);
  f.button.click();assert.deepEqual(f.details,["sensor.level"]);
  f.find("#badge").closest("ha-icon-button").click();
  assert.equal(f.actions.length,1);assert.equal(f.actions[0].entity,config.lock);assert(!f.calls.length);
});

test("battery fields track discovery without saving detected values or replacing manual choices",t=>{
  const f=batteryFixture(t),editor=f.card.constructor.getConfigElement();
  const refresh=()=>{editor.hass={...f.hass}};
  refresh();editor.setConfig(config);f.d.body.append(editor);
  const form=editor.querySelector("ha-form");
  const change=props=>f.event(form,"value-changed",{value:{...form.data,...props}});
  const edits=[];
  editor.addEventListener("config-changed",e=>edits.push(e.detail.config));
  assert(!form.data.lock_battery);
  f.add("sensor.nuki","96");f.add("binary_sensor.critical","off");
  f.add("sensor.somfy","100","other");refresh();
  assert.equal(form.data.lock_battery,"sensor.nuki");assert(!form.data.contact_battery);
  assert.equal(edits.length,0);
  const snapshot=form.data;
  f.set("sensor.nuki","95");refresh();assert.equal(form.data,snapshot);
  change({contact_battery:"sensor.somfy"});change({view:"outside"});
  assert.equal(edits.at(-1).contact_battery,"sensor.somfy");
  assert(!("lock_battery" in edits.at(-1)));
  change({lock_battery:"binary_sensor.critical"});
  assert.equal(edits.at(-1).lock_battery,"binary_sensor.critical");
  change({lock_battery:""});
  assert.equal(form.data.lock_battery,"sensor.nuki");
  assert(!("lock_battery" in edits.at(-1)));
  f.add("sensor.second","75");refresh();assert(!form.data.lock_battery);
  f.add("sensor.contact","50","contact");refresh();
  assert.equal(form.data.contact_battery,"sensor.somfy");
  change({contact_battery:undefined});assert.equal(form.data.contact_battery,"sensor.contact");
  assert(!("contact_battery" in edits.at(-1)));
  change({battery_badge:"never"});change({battery_badge:"always"});
  assert.equal(form.data.contact_battery,"sensor.contact");
  assert(!("contact_battery" in edits.at(-1)));
  assert(!f.actions.length&&!f.calls.length);
});

test("replacing a lock clears its opener, confirmation opt-out and battery without changing other choices",t=>{
  const f=fixture(t),editor=f.card.constructor.getConfigElement();
  f.hass.states["lock.new"]={state:"locked",attributes:{supported_features:1}};
  editor.hass=f.hass;
  editor.setConfig({...config,confirm:false,tap:"open",contact_battery:"sensor.c",lock_battery:"sensor.l",view:"outside"});
  f.d.body.append(editor);const form=editor.querySelector("ha-form");
  const change=props=>f.event(form,"value-changed",{value:{...form.data,...props}});
  change({lock:"lock.new"});
  assert.equal(form.data.tap,"contact");assert.equal(form.data.confirm,true);
  assert(!form.data.button&&!form.data.lock_battery);assert.equal(form.data.contact_battery,"sensor.c");
  assert.equal(form.data.view,"outside");
  change({lock_battery:"sensor.new"});change({contact:"binary_sensor.other"});
  assert(!form.data.contact_battery);assert.equal(form.data.lock_battery,"sensor.new");
  change({lock_battery:""});assert(!editor._config.lock_battery);
  assert(!f.calls.length&&!f.actions.length);
});

test("picker suggestions stay local, preserve manual options and never assign a target",t=>{
  const f=batteryFixture(t),editor=f.card.constructor.getConfigElement();
  f.add("binary_sensor.open","off","lock","opening");
  f.add("binary_sensor.other","off","other","door");
  f.add("binary_sensor.flag","on");f.add("button.release","unknown","lock",undefined);
  f.add("button.restart","unknown","lock","restart");f.add("button.other","2026","other","button");
  f.add("lock.another","locked","contact","lock");
  editor.hass=f.hass;editor.setConfig({lock:config.lock,contact:config.contact});f.d.body.append(editor);
  const changes=[];editor.addEventListener("config-changed",e=>changes.push(e));
  function subscribe(name){
    const picker=f.d.createElement("ha-selector");picker.schema={name};editor.append(picker);
    const results=[];
    picker.dispatchEvent(Object.assign(new f.w.Event("context-request",{bubbles:true,composed:true}),{
      context:"related",subscribe:true,callback:value=>results.push(Array.from(value?.entities||[]))
    }));
    return results;
  }
  const contacts=subscribe("contact");
  assert.deepEqual(contacts,[["binary_sensor.open"]]);
  assert.deepEqual(subscribe("lock"),[["lock.another"]]);
  assert.deepEqual(subscribe("button"),[["button.release"]]);
  assert.deepEqual(subscribe("lock_battery"),[]);
  f.hass.states["binary_sensor.open"].state="unavailable";editor.hass=f.hass;
  assert.deepEqual(contacts.at(-1),["binary_sensor.other"]);
  assert(!editor._config.button&&!changes.length&&!f.calls.length);
  editor.remove();assert.equal(editor._pickers.size,0);
});


test("early taps wait for the native More Info components once and never open a stale chooser",async t=>{
  for(const cancelled of [false,true]){
    const f=batteryFixture(t);
    f.add("sensor.contact","12","contact");f.add("sensor.lock","16");f.refresh();
    f.button.click();f.button.click();
    assert(!f.find("ha-adaptive-dialog")&&!f.toasts.length);
    f.w.customElements.define("ha-adaptive-dialog",class extends f.w.HTMLElement{});
    await new Promise(setImmediate);assert(!f.find("ha-adaptive-dialog"));
    if(cancelled)f.set("sensor.contact","98");
    f.w.customElements.define("ha-list-item-button",class extends f.w.HTMLElement{});
    await new Promise(setImmediate);
    assert.equal(f.card.shadowRoot.querySelectorAll("ha-adaptive-dialog").length,cancelled?0:1);
    assert(!f.details.length&&!f.actions.length&&!f.calls.length&&!f.toasts.length);
    f.card.hass=undefined;assert(f.target.hidden);assert(!f.find("ha-adaptive-dialog"));
    f.refresh();assert(!f.target.hidden);
  }
});

test("lock-first recovery restores the current theme and battery and waits for fresh badge conditions",t=>{
  const f=batteryFixture(t);
  f.d.head.append(f.find("style").cloneNode(true));
  const panel=f.find("ha-card"), warning=f.find("hui-warning"), badge=f.find("#badge");
  const contact=f.hass.states[config.contact], subscriptions=[];
  f.hass.connection.subscribeMessage=async send=>{subscriptions.push(send);return ()=>{}};
  f.hass.config={state:"NOT_RUNNING"};
  f.card.setConfig({...config,neutral_conditions:neutralRules});
  f.add("sensor.level","5");
  f.update("off","unlocked");
  for(const dark of [true,false]){
    const previous=subscriptions.at(-1), count=subscriptions.length;
    previous({result:true});
    assert.equal(badge.style.getPropertyValue("--status"),"var(--state-inactive-color)");
    delete f.hass.states[config.contact];
    f.hass.themes.darkMode=dark;
    f.d.documentElement.style.setProperty("--state-lock-unlocked-color",dark?"#551414":"#ffaaaa");
    f.refresh();f.advance(17);
    assert(panel.hidden && !warning.hidden && f.target.hidden);
    assert.equal(f.w.getComputedStyle(panel).display,"none");
    assert.equal(subscriptions.length,count);
    f.button.click();assert.equal(f.details.length,0);
    f.hass.states[config.contact]=contact;f.refresh();f.advance(17);
    previous({result:true});
    assert(!panel.hidden && warning.hidden && !f.target.hidden);
    assert.equal(f.w.getComputedStyle(warning).display,"none");
    assert.equal(subscriptions.length,count+1);
    assert.equal(panel.classList.contains("dark"),dark);
    assert.equal(badge.classList.contains("light-icon"),dark);
    assert.equal(f.icon(),"mdi:lock-open-variant");
    assert.match(badge.style.getPropertyValue("--status"),/state-lock-unlocked/);
  }
  assert(!f.actions.length && !f.calls.length);
});

test("badge icons track scoped theme changes independently without new sensor states",async t=>{
  const f=batteryFixture(t);
  // jsdom needs a document copy of the shadow stylesheet to resolve colors.
  f.d.head.append(f.find("style").cloneNode(true));
  const section=f.d.createElement("section");
  f.d.body.append(section);section.append(f.card);
  const style=section.style;
  style.setProperty("--ha-color-neutral-05","#0c3363");
  style.setProperty("--ha-color-neutral-95","#f3f3f3");
  style.setProperty("--warning-color","#754e02");
  style.setProperty("--state-lock-locked-color","#4caf50");
  f.add("sensor.level","5");f.refresh();
  const colors=async()=>{
    await Promise.resolve();f.advance(17);
    return ["#badge","#batteryBadge"].map(id=>f.w.getComputedStyle(f.find(id)).color);
  };
  const light="rgb(243, 243, 243)",dark="rgb(12, 51, 99)";
  assert.deepEqual(await colors(),[dark,light]);
  style.setProperty("--warning-color","#ffa600");
  style.setProperty("--state-lock-locked-color","#183516");
  assert.deepEqual(await colors(),[light,dark]);
  f.card.remove();
  style.setProperty("--warning-color","#754e02");
  await Promise.resolve();
  assert.equal(f.card._contrastFrame,undefined);
  section.append(f.card);
  assert.deepEqual(await colors(),[light,light]);
  assert.equal(f.find("#batteryBadge").style.getPropertyValue("--status"),"var(--warning-color)");
  assert(!f.actions.length&&!f.calls.length);
});

test("pending, warning, unavailable and battery transitions keep contrasting icons",t=>{
  const f=batteryFixture(t);
  f.d.head.append(f.find("style").cloneNode(true));
  const style=f.d.documentElement.style;
  for(const [key,value] of Object.entries({
    "disabled-color":"#464646","warning-color":"#ffa600","state-unavailable-color":"#40454e",
    "state-sensor-battery-high-color":"#4caf50","state-sensor-battery-low-color":"#551414",
    "state-inactive-color":"#515862"
  }))style.setProperty("--"+key,value);
  f.card.setConfig({...config,battery_badge:"always"});
  f.add("sensor.level","96");f.update("on","locked");
  const icons=()=>{
    f.advance(17);
    return ["#badge","#batteryBadge"].map(id=>f.find(id).classList.contains("light-icon"));
  };
  assert.deepEqual(icons(),[true,false]);
  f.advance(3000);assert.deepEqual(icons(),[false,false]);
  f.set("sensor.level","10");assert.deepEqual(icons(),[false,true]);
  f.update("off","unavailable");assert.deepEqual(icons(),[true,true]);
  f.set("sensor.level","unknown");assert.deepEqual(icons(),[true,true]);
  f.set("sensor.level","96");assert.deepEqual(icons(),[true,false]);
  f.refresh();assert.equal(f.card._contrastFrame,undefined);
  assert(!f.calls.length&&!f.actions.length);
});

test("Always shows the most urgent battery in either order and keeps lock color independent",t=>{
  const f=batteryFixture(t),badge=f.find("#batteryBadge");
  const lockColor=f.find("#badge").style.getPropertyValue("--status");
  f.card.setConfig({...config,battery_badge:"always"});
  assert(f.target.hidden);
  f.add("sensor.contact","100","contact");f.add("sensor.lock","100");
  for(const [contact,lock,icon,color] of [
    ["100","5","alert-variant-outline","low"],["5","100","alert-variant-outline","low"],
    ["80","40","40","medium"],["15","10","10","low"],["0","unknown","alert-variant-outline","low"],
    ["unknown","90","90","high"],["unavailable","5","alert-variant-outline","low"],
    ["unknown","unavailable","unknown",null],["100","96","","high"],["40","20","20","low"]
  ]){
    f.set("sensor.contact",contact);f.set("sensor.lock",lock);
    assert(!f.target.hidden);
    assert.equal(badge.querySelector("ha-state-icon").icon,"mdi:battery"+(icon?"-"+icon:""));
    assert.equal(badge.style.getPropertyValue("--status"),color?
      "var(--state-sensor-battery-"+color+"-color)":"var(--state-inactive-color)");
    assert.equal(f.find("#badge").style.getPropertyValue("--status"),lockColor);
  }
  assert(!f.actions.length&&!f.calls.length);
});

test("Always puts warnings before healthy readings and opens either sensor after selection",t=>{
  const f=batteryFixture(t);
  for(const tag of ["ha-adaptive-dialog","ha-list-item-button"]){
    f.w.customElements.define(tag,class extends f.w.HTMLElement{});
  }
  f.card.setConfig({...config,battery_badge:"always"});
  f.add("sensor.contact","100","contact");f.add("sensor.lock","5");f.refresh();
  const open=()=>{f.button.click();return f.find("ha-adaptive-dialog")};
  let chooser=open();
  assert.equal(chooser.headerTitle,"Batterien");
  assert.deepEqual(Array.from(chooser.children,row=>row.headline),["Schloss","Türkontakt"]);
  assert.equal(chooser.firstElementChild.supportingText,"Niedriger Batteriestand");
  assert.equal(chooser.lastElementChild.supportingText,undefined);
  chooser.lastElementChild.click();f.event(chooser,"closed");
  assert.deepEqual(f.details,["sensor.contact"]);
  f.set("sensor.lock","90");chooser=open();assert.equal(chooser.children.length,2);
  f.set("sensor.contact","unknown");assert(!chooser.isConnected);
  chooser=open();assert.equal(chooser.lastElementChild.textContent,"Unbekannt");
  f.card.setConfig({...config,battery_badge:"never"});assert(!chooser.isConnected);
  assert(!f.actions.length&&!f.calls.length);
});

test("Always keeps manufacturer flags authoritative and handles a single binary battery",t=>{
  const f=batteryFixture(t);
  f.card.setConfig({lock:config.lock,battery_badge:"always"});
  const icon=()=>f.find("#batteryBadge ha-state-icon").icon;
  f.add("binary_sensor.low","on");f.refresh();assert.equal(icon(),"mdi:battery-alert");
  f.button.click();assert.deepEqual(f.details,["binary_sensor.low"]);
  f.set("binary_sensor.low","off");assert.equal(icon(),"mdi:battery");
  f.set("binary_sensor.low","unavailable");assert.equal(icon(),"mdi:battery-unknown");
  f.add("sensor.level","31");f.set("binary_sensor.low","on");
  assert.equal(icon(),"mdi:battery-alert");
  assert.equal(f.find("#batteryBadge").style.getPropertyValue("--status"),"var(--state-sensor-battery-low-color)");
  f.set("binary_sensor.low","off");f.set("sensor.level","15");
  assert.equal(f.find("#batteryBadge").style.getPropertyValue("--status"),"var(--state-sensor-battery-low-color)");
  f.card.setConfig({lock:config.lock});assert(f.target.hidden);
  f.set("binary_sensor.low","unknown");
  assert(!f.target.hidden);
  assert.equal(f.find("#batteryBadge").style.getPropertyValue("--status"),"var(--warning-color)");
});

test("Never suppresses battery interactions, returning to low shows only the affected sensor",t=>{
  const f=batteryFixture(t);
  f.add("sensor.contact","95","contact");f.add("sensor.lock","2");f.refresh();
  f.card.setConfig({...config,battery_badge:"never"});
  assert(f.target.hidden&&f.button.inert);f.button.click();assert(!f.details.length);
  f.card.setConfig(config);assert(!f.target.hidden);
  f.button.click();assert.deepEqual(f.details,["sensor.lock"]);
  f.set("sensor.lock","90");assert(f.target.hidden);
  assert.throws(()=>f.card.setConfig({...config,battery_badge:"invalid"}),/battery badge mode/);
});
