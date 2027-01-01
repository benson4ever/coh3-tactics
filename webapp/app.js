'use strict';
const VERSION='2.7.0';
// The public version has no login. Plans live in this browser until they are brought into a session.
const PUB=document.documentElement.classList.contains('public'),solo=()=>PUB&&!room&&!viewing;
const $=id=>document.getElementById(id), MAPS=window.MAPS, MODES=['1v1','2v2','3v3','4v4'];
// Player colours as in the game: our team, then the enemy team. The shades are matched by eye.
const PALETTE=[['Us',[['#ffd91a','Yellow'],['#3fd02f','Green'],['#2f7bff','Blue'],['#1fe0d0','Turquoise']]],['Enemy',[['#f0261e','Red'],['#ff8a12','Orange'],['#ff6fc4','Pink'],['#a24bff','Purple']]],['',[['#ffffff','White']]]];
const COLORS=PALETTE.flatMap(g=>g[1]);
const TOOLS=[['select','Select','V','. Drag a box around several drawings, or hold Shift and click them, to mark more than one'],['circle','Circle','C'],['ring','Ring','R'],['line','Line','L'],['arrow','Arrow','A'],['free','Freehand','F'],['pan','Pan','H'],['ping','Ping','P','. P pings where the mouse is, with any tool'],['text','Text','T','. Click the map and type'],['icon','Icon','I','. For MG and AT, press where the gun stands and drag to aim']];
const digit=i=>(i+1)%10;
// MG and AT are a name with the 45 degree cone they cover: pts holds where the gun stands and how far it reaches. Mines are a small dot.
const ICONS={mg:'MG',at:'AT',mines:'Mines'},REACH=130;
const STYLES=[['solid','Solid'],['dash','Dashed'],['two','Two-colour']];
const FONT='"Segoe UI",Arial,sans-serif',isText=s=>s.type==='text',isMark=s=>isText(s)||s.type==='icon',isGun=s=>s.type==='icon'&&s.ic!=='mines';
const TYPES=['circle','line','arrow','free','text','icon'], KINDS={victory:'Victory',fuel:'Fuel',munitions:'Munitions',strategic:'Manpower'};
const SCALE={extra_low:.8,low:.9,medium:1.05,extra_medium:1.1,high:1.2}, TEAM=['#2f7fd1','#c93c37'];
const KEY='coh3-tactics-v1';
// The game's lobby shows these maps turned 90 degrees counter-clockwise compared with the source data.
for(const m of MAPS)if(['mammut_8p','turin_8p'].includes(m.id)){m.rot=true;[m.w,m.h]=[m.h,m.w];for(const p of m.points)[p.x,p.y]=[p.y,1-p.x];m.sectors=m.sectors.map(r=>r.map(([x,y])=>[y,1-x]))}

let db={maps:{},last:null}; try{const s=JSON.parse(localStorage.getItem(KEY)); if(s&&s.maps)db=s}catch{}
const opt=Object.assign({mode:'4v4',tool:'select',color:COLORS[0][0],color2:COLORS[3][0],icon:'mg',custom:[],hide:[],style:'solid',width:4,icons:true,sectors:false,values:false,live:true,trail:true},db.opt);
if(!Object.hasOwn(ICONS,opt.icon))opt.icon='mg';
opt.tool='select'; // Always start here, so a stray click never draws.
// Settings saved with the first palette move to the matching new colour.
for(const k of['color','color2'])opt[k]={'#00ff00':'#3fd02f','#ffff00':'#ffd91a','#00ffff':'#1fe0d0','#0000ff':'#2f7bff','#ff3030':'#f0261e'}[opt[k]]||opt[k];
let all=[],map,plan,sel=[],drag=null,wide=null,vers=null,peek=null,img=null,view={x:0,y:0,s:1},hist=new Map(),space=false,fitted=true,ptrs=new Map(),pinch=null;
const cv=$('cv'),ctx=cv.getContext('2d'),icons={};
for(const k in KINDS){icons[k]=new Image();icons[k].onload=()=>draw();icons[k].src=`icons/${k}.webp`}

const el=(t,p={},...c)=>{const e=document.createElement(t);for(const k in p)k.includes('-')?e.setAttribute(k,p[k]):e[k]=p[k];e.append(...c);return e};
let msgT; const say=(t,go)=>{$('msg').replaceChildren(t,...(go?[el('button',{className:'btn',textContent:'Go there',onclick:()=>{$('msg').textContent='';go()}})]:[]));clearTimeout(msgT);msgT=setTimeout(()=>$('msg').textContent='',go?10000:5000)};
const save=()=>{if(viewing)return;stamp();keep();db.opt=opt;db.last=map&&map.id;try{localStorage.setItem(KEY,JSON.stringify(db))}catch{say('Could not save: browser storage is full or blocked')}};
// Map space: the longer side is 1000 units.
const dims=m=>{const u=1000/Math.max(m.w,m.h);return[m.w*u,m.h*u]};

/* ---------- plans ----------
   A plan with an id is saved on the server and shared. Without one it is a draft: it survives a refresh, not closing the tab. */
let DRAFTS='coh3-tactics-drafts';localStorage.removeItem('coh3-tactics-team');
const uid=()=>Array.from(crypto.getRandomValues(new Uint8Array(12)),b=>b.toString(16).padStart(2,'0')).join('');
const dirty=p=>p.id?JSON.stringify(p.shapes)!==p.base:p.shapes.length>0||p.steps?.length>0;
/* Every drawing carries an id and who added it. That is what lets people be shown or hidden, and two people save the same plan. */
let me=null,users=[];
// room: the session this page is in, if any. viewing: the token of a view-only link.
let room=null,viewing=null;
const ro=()=>!!(viewing||room&&room.locked&&room.host!==me?.id);
const visible=s=>solo()||!opt.hide.includes(s.by||'');
const nameOf=id=>(users.find(u=>u.id===id)?.name||(id?'Someone':me?'Unknown':'You'))+(me&&id===me.id?' (you)':'');
function stamp(){for(const p of all)if(dirty(p))for(const s of p.shapes){s.id||=uid();if(!s.by&&me)s.by=me.id}}
// Only your own drawings can be changed. Copies you make are yours.
const own=s=>!ro()&&(!s.by||!!me&&s.by===me.id);
const copies=a=>a.map(({id,by,...s})=>({...s,id:uid()}));
const showMe=()=>{opt.hide=opt.hide.filter(h=>h!==(me?me.id:''))};
// Three-way merge by drawing: both people's additions, moves and deletions are kept. If both changed the same drawing, mine wins.
function merge(base,own,theirs){const by=a=>new Map(a.map(s=>[s.id,s])),B=by(base),M=by(own),T=by(theirs),j=JSON.stringify,out=[];
  for(const t of theirs){const b=B.get(t.id),m=M.get(t.id);if(!b)out.push(m||t);else if(!m){if(j(t)!==j(b))out.push(t)}else out.push(j(m)!==j(b)?m:t)}
  for(const m of own)if(!T.has(m.id)){const b=B.get(m.id);if(!b||j(m)!==j(b))out.push(m)}return out}
const keep=()=>{if(solo())return store();try{sessionStorage.setItem(DRAFTS,JSON.stringify(all.filter(dirty)))}catch{}};
const draft=(m,name,shapes=[],steps=[],turn=false)=>{const p={key:uid(),map:m.id,name:name.slice(0,40),shapes,steps:steps.map(s=>({...s})),made:Date.now(),...(turn?{turn:true}:{})};all.push(p);return p};
const mine=m=>all.filter(p=>p.map===m.id);
function nextName(m){const used=new Set(mine(m).map(p=>p.name));let n=1;while(used.has('Plan '+n))n++;return'Plan '+n}
// Starred first, then the most recently saved, then drafts.
const tabs=m=>{const a=mine(m);if(solo())return a.sort((x,y)=>!!y.star-!!x.star||x.made-y.made);return[...a.filter(p=>p.id).sort((x,y)=>y.star-x.star||y.updated-x.updated),...a.filter(p=>!p.id)]};
const dropLegacy=p=>{for(const k in db.maps)db.maps[k]=db.maps[k].filter(q=>q.k!==p.key)};
/* ---------- plans in this browser (public version) ----------
   One entry per plan, so two open tabs do not overwrite each other's plans. */
const STORE='coh3-tactics-plan-',kept=new Map();let full=false;
const body=p=>({map:p.map,name:p.name,steps:stepsOf(p),shapes:p.shapes,...(p.turn?{turn:true}:{})}),entry=p=>({key:p.key,star:!!p.star,made:p.made,...body(p),...(p.share?{share:p.share}:{})});
const known=p=>kept.set(p.key,{t:JSON.stringify(entry(p)),c:JSON.stringify(body(p))});
function store(){let fresh=false,failed=false;for(const p of all){const old=kept.get(p.key);if(!old&&!dirty(p)&&!p.turn)continue;if(old&&p.share&&old.c!==JSON.stringify(body(p))){p.share.due=true;reshare(p)}
    const t=JSON.stringify(entry(p));if(old?.t===t)continue;try{localStorage.setItem(STORE+p.key,t);known(p);fresh||=!old}catch{failed=true}}
  if(failed&&!full)notice('Your plan could not be saved','The storage of this browser is full or blocked. Use Save file to keep the plan, or delete plans you no longer need.',[['OK',()=>document.querySelector('dialog.notice').remove()]]);full=failed;
  if(fresh&&map){if(!db.hint){db.hint=true;say('Saved in this browser. Use Save file to keep a copy on your computer');if(!/Firefox/.test(navigator.userAgent))navigator.storage?.persist?.().catch(()=>{})}list()}}
function unpack(t){try{const d=JSON.parse(t),m=MAPS.find(m=>m.id===d.map);if(!m||typeof d.key!=='string'||!Array.isArray(d.shapes))return null;const st=cleanSteps(d.steps),ids=new Set(st.map(s=>s.id));
  return{key:d.key,map:m.id,name:String(d.name||'Plan').slice(0,40),star:!!d.star,made:+d.made||0,turn:d.turn===true,steps:st,shapes:d.shapes.map(s=>({...clean(s,ids),id:s.id||uid()})),...(typeof d.share?.token==='string'?{share:d.share}:{})}}catch{return null}}
function loadStore(){all=[];for(const k of Object.keys(localStorage))if(k.startsWith(STORE)){const p=unpack(localStorage.getItem(k));if(p){all.push(p);known(p);if(p.share?.due)reshare(p)}}}
const forget=p=>{localStorage.removeItem(STORE+p.key);kept.delete(p.key);hist.delete(p);all.splice(all.indexOf(p),1);if(p===plan)pickFirst()};
// Another tab of this browser changed a plan.
addEventListener('storage',e=>{if(!solo()||!map||!e.key?.startsWith(STORE))return;let p=all.find(p=>STORE+p.key===e.key);
  if(e.newValue===null){if(p){if(p===plan){sel=[];drag=null}forget(p)}}else{const n=unpack(e.newValue);if(!n)return;if(p===plan){sel=[];drag=null;wide=null}if(p){delete p.share;Object.assign(p,n);hist.delete(p)}else all.push(p=n);known(p)}bar();list()});
// A view-only link shows a copy on the server, which follows the plan a moment later.
const waiting=new Map();function reshare(p,ms=1500){clearTimeout(waiting.get(p));waiting.set(p,setTimeout(async()=>{waiting.delete(p);const s=p.share;if(!s||!all.includes(p))return;const c=JSON.stringify(body(p));
  try{await call('POST','share',{token:s.token,key:s.key,plan:body(p)});if(p.share===s&&c===JSON.stringify(body(p))){delete s.due;save()}}
  catch(e){if(e.status===404){delete p.share;save();bar();say(`The view-only link for "${p.name}" no longer exists`)}else if(!e.status||e.status===429||e.status>=500)reshare(p,15000);else say(`The view-only link for "${p.name}" could not be updated: ${e.message}`)}},ms))}
function loadLocal(){if(solo())return loadStore();try{all=JSON.parse(sessionStorage.getItem(DRAFTS))||[]}catch{all=[]}
  for(const p of all)if(p.id&&JSON.parse(p.base).some(s=>!s.id)){delete p.id;delete p.base;p.std=p.star=false;p.key=uid();p.name=(p.name+' (mine)').slice(0,40)}
  for(const p of all)if(!p.id)p.shapes=copies(p.shapes);
  // Plans from before sharing existed were kept in this browser: show them as drafts until saved or discarded.
  if(!room)for(const k in db.maps)for(const q of db.maps[k])if(q.shapes.length){q.k||=uid();if(!all.some(p=>p.key===q.k))all.push({key:q.k,map:k,name:q.name,shapes:JSON.parse(JSON.stringify(q.shapes))})}}
function take(s,p){if(p&&s.rev<p.rev)return p;const base=JSON.stringify(s.shapes);if(!p){p={key:s.id,id:s.id,map:s.map};all.push(p)}
  Object.assign(p,{name:s.name,star:s.star,std:s.std,updated:s.updated,savedBy:s.savedBy,steps:s.steps||[],turn:!!s.turn});if(p.base===base){p.rev=s.rev;return p}
  const here=p===plan,held=here&&drag&&drag.m,find=id=>p.shapes.find(q=>q.id===id)||null;
  p.shapes=p.base!==undefined&&dirty(p)?merge(JSON.parse(p.base),p.shapes,s.shapes):s.shapes;p.base=base;p.rev=s.rev;
  if(here){sel=sel.map(s=>find(s.id)).filter(Boolean);if(held){drag.m=held.map(({s,o})=>({s:find(s.id),o})).filter(x=>x.s);const O=new Map(drag.m.map(x=>[x.s.id,x.o]));if(O.size)drag.before=JSON.stringify(p.shapes.map(q=>O.get(q.id)||q));else drag=null}} // Someone else's change must not interrupt what I am moving.
  return p}
// Plans and live messages go to the session when in one. A path from the root always means the team.
const inSpace=path=>path[0]==='/'?path.slice(1):(room&&/^(plans|live|room|events)/.test(path)?`s/${room.id}/`:'')+path;
async function call(method,path,body){const r=await fetch('api/'+inSpace(path),{method,headers:{'content-type':'application/json'},body:body&&JSON.stringify(body),cache:'no-store'});let j={};try{j=await r.json()}catch{}
  if(!r.ok)throw Object.assign(Error(j.error||'The server did not answer'),{status:r.status,plan:j.plan});return j}
async function api(method,id,body){try{return await call(method,'plans'+(id?'/'+id:''),body)}catch(e){if(e.status!==401)throw e;room?over('ended'):toLogin();return null}}
// The start page shows the login when nobody is signed in. Unsaved work is kept in this tab meanwhile.
let leaving=false;function toLogin(){if(leaving)return;leaving=true;save();location.href='/login.html'+location.hash}
// Another space, or back to the team: start the page afresh there.
function jump(hash){leaving=true;save();history.replaceState(null,'','/'+hash);location.reload()}
const leave=p=>{if(dirty(p)){p.shapes=copies(p.shapes);hist.delete(p);if(p===plan){sel=[];drag=null}delete p.id;delete p.base;p.std=p.star=false}else{all.splice(all.indexOf(p),1);if(p===plan)plan=null}};
async function sync(first){if(solo()||drag||busy||viewing||leaving)return;let l;try{const j=await api('GET');if(!j)return;l=j.plans;if(!Array.isArray(l))throw 0;if(drag||busy)return;users=j.users||[];setMe(j.me);if(room)setRoom(j)}catch{if(first)say('Shared plans could not be loaded');return}
  const ids=new Set(l.map(s=>s.id));for(const s of l)take(s,all.find(p=>p.id===s.id));
  for(const p of all.filter(p=>p.id&&!ids.has(p.id)))leave(p);
  if(map){if(!plan)pickFirst();save();bar();list()}}
/* Live: the server sends every change at once. Changes that arrive during a save of my own wait until it is done. */
let inbox=[];
function drain(){if(busy||wide||!inbox.length)return;const got=inbox;inbox=[];let fresh=false;
  for(const m of got){const p=all.find(p=>p.id===(m.gone||m.plan.id));if(m.gone){if(p){leave(p);fresh=true}continue}
    const rev=p&&p.rev,turn=!!p?.turn;fresh||=!p;take(m.plan,p);if(p&&p===plan&&p.turn!==turn)say(`Start position is now ${SPOTS[+p.turn]}: blue and red changed places`);if(p&&p===plan&&m.plan.rev>rev&&m.plan.savedBy&&m.plan.savedBy!==me?.id)say('Updated by '+nameOf(m.plan.savedBy))}
  if(!map)return;if(!plan){drag=null;pickFirst()}
  // An untouched empty plan gives way to the first real one on this map, so everyone lands in the same plan.
  if(fresh&&plan.auto&&!plan.id&&!dirty(plan)&&!drag&&(room||mine(map).filter(p=>p.id).length===1)){const t=tabs(map)[0];if(t.id){plan=t;sel=[];say(`${nameOf(t.savedBy)} started "${t.name}"`)}}save();bar();if(fresh)list()}
function connect(){const es=new EventSource('api/'+inSpace('events'));let was=false;es.onopen=()=>{if(was)sync();was=true;places.clear();lastWhere='';where()};
  es.onmessage=e=>{try{inbox.push(JSON.parse(e.data))}catch{return}drain()};es.addEventListener('live',e=>{try{hear(JSON.parse(e.data))}catch{}});es.addEventListener('room',e=>{try{setRoom(JSON.parse(e.data))}catch{}});es.addEventListener('over',e=>{es.close();let w;try{w=JSON.parse(e.data).why}catch{}over(w)});
  es.onerror=()=>{if(es.readyState===2&&!leaving){sync();setTimeout(()=>leaving||connect(),10000)}}}
// Shared plans save themselves while signed in. New plans stay private until Save is pressed.
let saveT;const autosave=(ms=150)=>{clearTimeout(saveT);saveT=setTimeout(async()=>{const p=me&&!ro()&&all.find(p=>(p.id||room)&&dirty(p));if(!p)return;const fresh=!p.id;if(busy)return autosave();
  busy=true;let ok=false;try{ok=await push(p)}catch(e){say(e.status?e.message:'No contact with the server. Trying again')}busy=false;save();bar();if(fresh)list();drain();if(me&&!ro()&&all.some(p=>(p.id||room)&&dirty(p)))autosave(ok?150:5000)},ms)};

/* ---------- login ---------- */
function setMe(u){me=u||null;if(room)return;$('user').textContent=me?me.name:'Account';$('user').title='Your account'}
// A small form. submit() may throw an Error, which is shown in the form.
function sheet({title,text,fields=[],ok,extra=[],submit}){return new Promise(done=>{let out=null;const err=el('p',{className:'err',role:'alert'}),go=el('button',{className:'btn primary',textContent:ok});
  const ins=fields.map(f=>el('input',{name:f.name,type:f.type,value:f.value||'',autocomplete:f.auto,required:true,maxLength:200}));
  const d=el('dialog',{},el('form',{onsubmit:async e=>{e.preventDefault();err.textContent='';go.disabled=true;try{out=await submit(Object.fromEntries(ins.map(i=>[i.name,i.value])));d.close()}catch(x){err.textContent=x.status||x.own?x.message:'No contact with the server';go.disabled=false}}},
    el('h2',{textContent:title}),el('p',{textContent:text}),...fields.map((f,i)=>el('label',{className:'field'},f.label,ins[i])),err,
    el('div',{className:'group'},...extra.map(([t,fn])=>el('button',{className:'btn',type:'button',textContent:t,onclick:()=>{d.close();fn()}})),el('button',{className:'btn',type:'button',textContent:'Cancel',onclick:()=>d.close()}),go)));
  d.onclose=()=>{d.remove();done(out)};document.body.append(d);d.showModal();(ins.find(i=>!i.value)||ins[0])?.focus()})}
const changePassword=async()=>{const j=await sheet({title:'Change password',text:'Your other devices will be signed out.',ok:'Save password',
    fields:[{name:'password',label:'Current password',type:'password',auto:'current-password'},{name:'next',label:'New password (at least 8 characters)',type:'password',auto:'new-password'},{name:'again',label:'New password again',type:'password',auto:'new-password'}],
    submit:x=>{if(x.next!==x.again)throw Object.assign(Error('The two passwords are not the same'),{own:true});return call('POST','password',{email:me.email,password:x.password,next:x.next})}});
  if(j)say('Password saved')};
$('user').onclick=async()=>{if(!me)return toLogin();const n=all.filter(p=>!p.id&&dirty(p)).length;
  if(await sheet({title:'Signed in as '+me.name,text:n?`You have ${n} new plan${n>1?'s':''} not saved for everyone. Save first if you want to keep ${n>1?'them':'it'}.`:'What you draw is marked with your name.',ok:'Sign out',extra:[['Change password',changePassword]],submit:()=>call('POST','logout',{})}))toLogin()};

let busy=false;
async function run(fn){if(busy)return;busy=true;try{await fn()}catch(e){say(e.status?e.message:'No contact with the server. Nothing was changed')}busy=false;save();ui();list();drain()}
const pickFirst=()=>{const t=tabs(map);if(!t.some(p=>!p.id)){const p=draft(map,nextName(map));p.auto=true;t.push(p)}plan=t[0];sel=[]};
const savePlan=()=>solo()?say(full?'Could not save: browser storage is full or blocked':'Your plans save themselves in this browser. Save file keeps a copy on your computer'):run(async()=>{const p=plan;if(p.id&&!dirty(p))return;stamp();
  if(!p.id&&!room){const n=await ask({title:'Save plan for everyone',text:'Name',value:p.name,ok:'Save'});if(!n)return;p.name=n.trim().slice(0,40)||p.name}
  if(await push(p))say(room?'Saved for this session':'Saved for everyone. Changes to it are now shared live')});
async function push(p){for(let n=0;n<6;n++){const sent=JSON.stringify(p.shapes);
    try{const j=await api('PUT',p.id||p.key,{map:p.map,name:p.name,shapes:p.shapes,steps:p.steps||[],turn:!!p.turn,rev:p.id?p.rev:0,keep:!!p.keep});if(!j)return false;delete p.keep;dropLegacy(p);p.id=j.plan.id;p.base=sent;p.rev=0;take(j.plan,p);return true}
    catch(e){if(e.status===409){if(!p.id){p.id=e.plan.id;p.base='[]';p.rev=0}take(e.plan,p)} // Someone saved in the meantime: merge and try again.
      else if(e.status===410){p.shapes=copies(p.shapes);hist.delete(p);if(p===plan){sel=[];drag=null}delete p.id;delete p.base;p.std=p.star=false;say('This plan was deleted by someone else. Yours is now a draft');return false}else throw e}}
  return false}
const star=async p=>{if(busy)return;if(solo()){if(!dirty(p)&&!kept.has(p.key))return say('Draw something first, then you can star it');p.star=!p.star;save();return bar()}
  if(!p.id){if(!p.shapes.length)return say('Draw something first, then you can star it');plan=p;sel=[];ui();await savePlan();if(!p.id)return}
  await run(async()=>{const j=await api('PATCH',p.id,{star:!p.star});if(j){p.star=j.plan.star;say(p.star?'Starred for everyone':'Star removed')}})};
// The tabs are rebuilt on every click, so a double-click is recognised here rather than by the browser.
let tapped={};
function tap(p){const t=performance.now(),twice=tapped.p===p&&t-tapped.t<450;tapped=twice?{}:{p,t};if(p!==plan){plan=p;sel=[];ui()}if(twice&&!busy&&!ro())rename()}
const rename=async()=>{const p=plan,n=await ask({title:'Rename plan',text:'Name',value:p.name,ok:'Rename'});if(!n||!n.trim())return;const name=n.trim().slice(0,40);
  if(p.id)run(async()=>{const j=await api('PATCH',p.id,{name});if(j)p.name=j.plan.name});else{p.name=name;save();ui()}};
async function discard(){const p=plan;if(!await ask({title:p.id?'Discard your changes?':'Discard this draft?',text:p.id?'The plan goes back to the saved version.':`"${p.name}" has not been saved and will be gone.`,type:null,ok:'Discard'}))return;
  sel=[];hist.delete(p);if(p.id){p.shapes=JSON.parse(p.base)}else{dropLegacy(p);all.splice(all.indexOf(p),1);pickFirst()}save();ui();list();sync()}
async function removePlan(){const p=plan;if(solo()){if(!await ask({title:'Delete this plan?',text:`"${p.name}" is only kept in this browser, so it cannot be brought back.${p.share?' Its view-only link stops working too.':''}`,type:null,ok:'Delete'})||!all.includes(p))return;
    if(p.share)try{await call('POST','share',{token:p.share.token,key:p.share.key,off:true})}catch(e){if(e.status!==404)return say('Not deleted, because the view-only link could not be turned off. Try again in a moment')}
    sel=[];drag=null;forget(p);save();ui();list();return say('Plan deleted')}
  if(!await ask({title:'Delete this plan for everyone?',text:`"${p.name}" will be removed from the shared list.`,type:null,ok:'Delete'}))return;
  run(async()=>{const j=await api('DELETE',p.id);if(j){all.splice(all.indexOf(p),1);pickFirst();say('Plan deleted')}})}
function ask({title,text,value='',type='text',ok,max=40}){return new Promise(done=>{const inp=type&&el('input',{type,value,maxLength:type==='text'?max:200,'aria-label':text});
  const d=el('dialog',{},el('form',{method:'dialog'},el('h2',{textContent:title}),el('p',{textContent:text}),...(inp?[inp]:[]),el('div',{className:'group'},el('button',{className:'btn',type:'button',textContent:'Cancel',onclick:()=>d.close()}),el('button',{className:'btn primary',textContent:ok,value:'ok'}))));
  d.onclose=()=>{d.remove();done(d.returnValue==='ok'?(inp?inp.value:true):null)};document.body.append(d);d.showModal();if(inp)inp.select()})}

/* ---------- steps ----------
   A plan can be split into steps. A drawing belongs to one step (st), or to none and then it shows in every step.
   Each person looks at the step they like; which one is not part of the plan. */
const at=new Map(),stepsOf=p=>p.steps||[];
const cur=()=>{const a=stepsOf(plan);if(!at.has(plan))at.set(plan,a[0]?.id||null);const id=at.get(plan);return a.some(s=>s.id===id)?id:null};
const stepNo=(p,id)=>stepsOf(p).findIndex(s=>s.id===id);
const stepName=(p,id)=>{const i=stepNo(p,id);return i<0?'':p.steps[i].name?`${i+1}. ${p.steps[i].name}`:`Step ${i+1}`};
// Can be picked and changed now: drawings of this step, and those that show in every step.
const active=s=>{const c=cur();return!c||stepNo(plan,s.st)<0||s.st===c};
const passed=s=>{const c=cur(),i=stepNo(plan,s.st);return!!c&&i>=0&&i<stepNo(plan,c)};
function goStep(id){if(drag)return;at.set(plan,id);sel=[];ui()}
const nudge=d=>{const a=stepsOf(plan);if(!a.length)return;const i=stepNo(plan,cur())+d;if(i>=0&&i<a.length)goStep(a[i].id)};
const sid=()=>Array.from(crypto.getRandomValues(new Uint8Array(8)),b=>'abcdefghijklmnopqrstuvwxyz234567'[b&31]).join('');
// Steps of a shared plan change on the server, so two people adding one at the same time both keep theirs.
async function changeSteps(op){const p=plan;const near=op.del&&stepsOf(p)[Math.max(0,stepNo(p,op.del)-1)]?.id;for(let n=0;busy&&n<100;n++)await new Promise(r=>setTimeout(r,50));if(!all.includes(p))return;
  if(p.id)await run(async()=>{if(dirty(p)&&!await push(p))return;const j=await api('PATCH',p.id,{step:op});if(!j)return;take(j.plan,p);if(op.add)at.set(p,op.add.id);if(op.del){hist.delete(p);at.set(p,near)}});
  else{const a=stepsOf(p);if(op.add){const i=a.findIndex(s=>s.id===op.add.after);a.splice(i<0?a.length:i+1,0,{id:op.add.id,name:''});p.steps=a;at.set(p,op.add.id)}
    if(op.name)a.find(s=>s.id===op.name.id).name=op.name.name;if(op.del){p.steps=a.filter(s=>s.id!==op.del);p.shapes=p.shapes.filter(s=>s.st!==op.del);hist.delete(p);at.set(p,near)}save();ui();autosave()}}
function addStep(){if(peek)return;if(stepsOf(plan).length>=12)return say('A plan can have 12 steps');sel=[];const first=!stepsOf(plan).length&&plan.shapes.length;changeSteps({add:{id:sid(),after:cur()}}).then(()=>first&&say('Step 1 made. What you had drawn shows in every step. Mark a drawing to move it into one'))}
async function renameStep(){const id=cur(),p=plan;if(!id)return;const n=await ask({title:'Name this step',text:'For example: Take the middle fuel',value:p.steps[stepNo(p,id)].name,ok:'OK'});if(n!==null&&p===plan&&stepNo(p,id)>=0)changeSteps({name:{id,name:n.trim().slice(0,40)}})}
async function deleteStep(){const id=cur(),p=plan;if(!id)return;const a=p.shapes.filter(s=>s.st===id);if(!a.every(own))return say('Others have drawn in this step, so it cannot be deleted');
  if(!a.length||await ask({title:`Delete "${stepName(p,id)}"?`,text:`Your ${a.length===1?'drawing':a.length+' drawings'} in it will be deleted too. This cannot be undone.`,type:null,ok:'Delete'}))if(p===plan&&stepNo(p,id)>=0)changeSteps({del:id})}
let stepTap={};
function stepBar(){const box=$('steps'),a=stepsOf(plan),c=cur();box.hidden=!a.length;if(!a.length)return;const old=box.querySelector('.tabs')?.scrollLeft||0,mineSel=sel.filter(own);
  const chip=(id,t,title)=>el('button',{className:'btn','aria-pressed':c===id,title,onclick:()=>{const now=performance.now(),twice=id&&stepTap.id===id&&now-stepTap.t<450;stepTap=twice?{}:{id,t:now};if(c!==id)goStep(id);if(twice&&!ro())renameStep()}},t);
  const from=new Set(mineSel.map(s=>stepNo(plan,s.st)<0?'':s.st)),pick=el('select',{'aria-label':'Show marked drawings in',onchange:e=>{const v=e.target.value;edit(()=>{for(const s of mineSel)if(v)s.st=v;else delete s.st});sel=sel.filter(active);ui()}},
    ...(from.size>1?[el('option',{textContent:'Several steps',value:'-',selected:true,disabled:true})]:[]),el('option',{textContent:'Every step',value:'',selected:from.size===1&&from.has('')}),...a.map(s=>el('option',{textContent:stepName(plan,s.id),value:s.id,selected:from.size===1&&from.has(s.id)})));
  box.replaceChildren(el('div',{className:'tabs'},chip(null,'All steps','See everything at once. What you draw here shows in every step'),...a.map(s=>chip(s.id,stepName(plan,s.id),'Double-click to name it. The arrow keys go to the next or previous step')),...(ro()?[]:[el('button',{className:'btn',textContent:'+ Step',title:'Add a step after this one',disabled:busy,onclick:addStep})])),
    el('div',{className:'group'},...(mineSel.length?[el('label',{className:'move'},'Show marked in ',pick)]:[]),
      ...(c?[el('label',{className:'chk',title:'Show the drawings of earlier steps, faded'},el('input',{type:'checkbox',checked:opt.trail,onchange:e=>{opt.trail=e.target.checked;save();draw()}}),'Earlier steps'),...(ro()?[]:[el('button',{className:'btn',textContent:'Name step',onclick:renameStep}),el('button',{className:'btn',textContent:'Delete step',onclick:deleteStep})])]:[])));
  box.querySelector('.tabs').scrollLeft=old}

/* ---------- start position ----------
   You are always blue. In position A you have the start at the bottom of the map as it comes, in B the other one (turn).
   Only the colours of the starts change. Everyone in the plan has the same position. */
const SPOTS=['A','B'];
// The team at the bottom. Where both start at the same height, the one on the left.
function lower(m){const a=[0,1].map(t=>{const q=m.points.filter(p=>p.k==='starting_position'&&p.s%2===t);return q.length?['x','y'].map(k=>q.reduce((n,p)=>n+p[k],0)/q.length):null});if(!a[0]||!a[1])return 0;
  return+(Math.abs(a[0][1]-a[1][1])<.2?a[1][0]<a[0][0]:a[1][1]>a[0][1])}
async function pickSpot(i){const p=plan,turn=i===1;if(ro()||drag||!!p.turn===turn)return;for(let n=0;busy&&n<100;n++)await new Promise(r=>setTimeout(r,50));if(!all.includes(p))return;
  if(p.id)await run(async()=>{const j=await api('PATCH',p.id,{turn});if(j)p.turn=!!j.plan.turn});else{p.turn=turn;save();ui()}}
function sideBar(){const now=+!!plan.turn,lock=ro();$('side').hidden=!!viewing;$('side').replaceChildren(el('span',{textContent:'Start position'}),...SPOTS.map((n,i)=>
  el('button',{textContent:n,'aria-pressed':now===i,disabled:lock,title:(now===i?'You start where blue is':'Blue and red change places')+(plan.id?'. The same for everyone in this plan':''),onclick:()=>pickSpot(i)})))}

/* ---------- rotating the map ----------
   Each person turns their own view, like zooming. It is remembered per map in this browser and changes nothing in the plan.
   Words and symbols stay upright. spin is in degrees, clockwise. */
let spin=0;const rad=()=>spin*Math.PI/180,middle=()=>dims(map).map(v=>v/2);
const around=([x,y],[a,b],t)=>{if(!t)return[x,y];const c=Math.cos(t),s=Math.sin(t);x-=a;y-=b;return[a+x*c-y*s,b+x*s+y*c]};
const spun=p=>around(p,middle(),rad()),unspun=p=>around(p,middle(),-rad());
const turnCanvas=c=>{if(spin){const[a,b]=middle();c.translate(a,b);c.rotate(rad());c.translate(-a,-b)}};
const upright=(c,x,y)=>{if(spin){c.translate(x,y);c.rotate(-rad());c.translate(-x,-y)}};
const onScreen=p=>{const[x,y]=spun(p);return[x*view.s+view.x,y*view.s+view.y]};
// How much room the turned map takes.
const room2=()=>{const[W,Hh]=dims(map),c=Math.abs(Math.cos(rad())),s=Math.abs(Math.sin(rad()));return[W*c+Hh*s,W*s+Hh*c]};
const straight=d=>{d=Math.round(d)%360;return d>180?d-360:d<=-180?d+360:d};
function turnTo(d,c=[cv.clientWidth/2,cv.clientHeight/2]){d=straight(d);if(d===spin)return;const keepAt=toMap(c),m=mouse&&onScreen(mouse);spin=d;
  if(fitted)fit();else{const q=onScreen(keepAt);view.x+=c[0]-q[0];view.y+=c[1]-q[1]}
  if(m)mouse=toMap(m);(opt.spins||={})[map.id]=spin;if(!spin)delete opt.spins[map.id];showSpin();draw()}
const turnStep=n=>{turnTo((n>0?Math.floor(spin/45)+1:Math.ceil(spin/45)-1)*45);save()};
function showSpin(){$('spin').value=spin;$('spin0').textContent=spin+'°';$('spin0').disabled=!spin}
$('spin').oninput=e=>{if(drag)return;turnTo(Math.abs(e.target.value)<4?0:+e.target.value)};$('spin').onchange=()=>{showSpin();save()};
$('spinl').onclick=()=>turnStep(-1);$('spinr').onclick=()=>turnStep(1);$('spin0').onclick=()=>{turnTo(0);save()};

/* ---------- drawing ---------- */
// Text is sized by the same slider as line width. frame() is the box around it: left, top, width, height.
const fontOf=s=>`700 ${12+s.w*4.5}px ${FONT}`;
const ruler=document.createElement('canvas').getContext('2d');
const small=s=>`700 ${9+s.w*1.6}px ${FONT}`,mineR=s=>(10+s.w*3)*.186,aim=s=>s.pts[1]||around([s.pts[0][0],s.pts[0][1]-REACH],s.pts[0],-rad());
function frame(s){const[x,y]=s.pts[0];if(s.type==='icon'&&!isGun(s)){const d=mineR(s);return[x-d,y-d,d*2,d*2]}if(isGun(s)){ruler.font=small(s);const w=ruler.measureText(ICONS[s.ic]).width+6,h=(9+s.w*1.6)*1.2;return[x-w/2,y-h/2,w,h]}ruler.font=fontOf(s);const w=ruler.measureText(s.txt||' ').width+12,h=(12+s.w*4.5)*1.25;return[x-w/2,y-h/2,w,h]}
function letters(c,s){const[x,y]=s.pts[0];c.save();upright(c,x,y);c.font=fontOf(s);c.textAlign='center';c.textBaseline='middle';c.lineJoin='round';c.lineWidth=4+s.w*.6;c.strokeStyle='rgba(0,0,0,.85)';c.strokeText(s.txt,x,y);c.fillStyle=s.c;c.fillText(s.txt,x,y);c.restore()}
const box=s=>{const p=new Path2D(),q=new Path2D(),[x,y]=s.pts[0];q.roundRect(...frame(s),4);p.addPath(q,new DOMMatrix().translate(x,y).rotate(-spin).translate(-x,-y));return p};
function cone(s){const[x,y]=s.pts[0],[u,v]=aim(s),t=Math.atan2(v-y,u-x),p=new Path2D();p.moveTo(x,y);p.arc(x,y,Math.hypot(u-x,v-y),t-Math.PI/8,t+Math.PI/8);p.closePath();return p}
function emblem(c,s,bare){const[x,y]=s.pts[0];c.save();c.lineJoin='round';
  if(isGun(s)){const p=cone(s),w=1.2+s.w*.45,a=c.globalAlpha;c.globalAlpha=a*.14;c.fillStyle=s.c;c.fill(p);c.globalAlpha=a;c.lineWidth=w;c.strokeStyle=s.c;if(s.ic==='mg'){c.lineCap='round';c.setLineDash([.01,w*2.4])}c.stroke(p);c.setLineDash([]);
    if(!bare){upright(c,x,y);c.font=small(s);c.textAlign='center';c.textBaseline='middle';c.lineWidth=3+s.w*.4;c.strokeStyle='rgba(0,0,0,.85)';c.strokeText(ICONS[s.ic],x,y);c.fillStyle=s.c;c.fillText(ICONS[s.ic],x,y)}}
  else{const d=mineR(s);c.translate(x,y);c.scale(d/10,d/10);c.beginPath();c.arc(0,0,9.2,0,7);c.fillStyle='#e0221b';c.fill();c.lineWidth=1.6;c.strokeStyle='#111';c.stroke();
    c.fillStyle=c.strokeStyle='#ffd91a';c.beginPath();c.arc(0,0,3.6,0,7);c.fill();c.lineWidth=1.7;c.lineCap='round';c.beginPath();for(let i=0;i<8;i++){const t=i*Math.PI/4;c.moveTo(0,0);c.lineTo(Math.cos(t)*6,Math.sin(t)*6)}c.stroke()}
  c.restore()}
function path(s){const p=new Path2D(),a=s.pts;
  if(isMark(s)){p.addPath(box(s));if(isGun(s))p.addPath(cone(s))}
  else if(s.type==='circle')p.arc(a[0][0],a[0][1],s.r,0,7);
  else if(s.type==='free'&&a.length>2){p.moveTo(...a[0]);for(let i=1;i<a.length-1;i++)p.quadraticCurveTo(a[i][0],a[i][1],(a[i][0]+a[i+1][0])/2,(a[i][1]+a[i+1][1])/2);p.lineTo(...a.at(-1))}
  else{p.moveTo(...a[0]);let e=a.at(-1);
    if(s.type==='arrow'){const L=Math.hypot(e[0]-a[0][0],e[1]-a[0][1])||1,b=Math.min(head(s)*.8,L);e=[e[0]-(e[0]-a[0][0])/L*b,e[1]-(e[1]-a[0][1])/L*b]}
    p.lineTo(...e)}
  return p}
const head=s=>10+s.w*3;
function shape(c,s){if(isText(s))return letters(c,s);if(s.type==='icon')return void(ICONS[s.ic]&&emblem(c,s));const p=path(s);c.save();c.lineWidth=s.w;c.strokeStyle=s.c;c.lineJoin='round';
  let d=[Math.max(9,s.w*2.6),Math.max(7,s.w*2)];
  if(s.style==='two')d=[d[0],d[0]];
  if(s.type==='circle'&&s.style!=='solid'){const len=2*Math.PI*s.r,n=Math.max(4,Math.round(len/(d[0]+d[1])));d=d.map(v=>v/(d[0]+d[1])*len/n)}
  c.lineCap=s.style==='solid'?'round':'butt';
  if(s.style!=='solid')c.setLineDash(d);
  c.stroke(p);
  if(s.style==='two'){c.strokeStyle=s.c2;c.lineDashOffset=d[0];c.stroke(p)}
  if(s.type==='arrow'){const[a,b]=s.pts,t=Math.atan2(b[1]-a[1],b[0]-a[0]),h=head(s);c.setLineDash([]);c.fillStyle=s.c;c.translate(...b);c.rotate(t);c.beginPath();c.moveTo(0,0);c.lineTo(-h,h*.5);c.lineTo(-h,-h*.5);c.fill()}
  c.restore()}
function scene(c){const[W,H]=dims(map),us=lower(map)^(plan.turn?1:0);
  c.fillStyle='#4a4038';c.fillRect(0,0,W,H);
  if(img&&img.complete&&img.naturalWidth){c.imageSmoothingQuality='high';if(map.rot){c.save();c.translate(0,H);c.rotate(-Math.PI/2);c.drawImage(img,0,0,H,W);c.restore()}else c.drawImage(img,0,0,W,H)}
  if(opt.sectors){c.save();c.lineWidth=2;c.strokeStyle='rgba(255,255,255,.75)';c.shadowColor='#000';c.shadowBlur=3;c.beginPath();for(const r of map.sectors){r.forEach(([x,y],i)=>i?c.lineTo(x*W,y*H):c.moveTo(x*W,y*H));c.closePath()}c.stroke();c.restore()}
  if(opt.icons)for(const p of [...map.points].sort((a,b)=>(a.k==='victory')-(b.k==='victory'))){const x=p.x*W,y=p.y*H;
    c.save();upright(c,x,y);c.textAlign='center';c.textBaseline='middle';
    if(p.k==='starting_position'){c.beginPath();c.arc(x,y,19,0,7);c.fillStyle=TEAM[p.s%2===us?0:1];c.fill();c.lineWidth=1.5;c.strokeStyle='#fff';c.stroke();c.fillStyle='#fff';c.font='700 21px "Segoe UI",Arial,sans-serif';c.fillText((p.s>>1)+1,x,y+1)}
    else{const i=icons[p.k],z=(p.k==='victory'?50:42)*(SCALE[p.t]||1);
      if(i.naturalWidth){c.shadowColor='#000';c.shadowBlur=6;const q=z/Math.max(i.naturalWidth,i.naturalHeight);c.drawImage(i,x-i.naturalWidth*q/2,y-i.naturalHeight*q/2,i.naturalWidth*q,i.naturalHeight*q);c.shadowBlur=0}
      if(opt.values&&p.i){c.font='700 17px "Segoe UI",Arial,sans-serif';c.lineWidth=4;c.strokeStyle='#000';c.fillStyle='#fff';c.lineJoin='round';const t='+'+Math.round(p.i);c.strokeText(t,x,y+z*.62);c.fillText(t,x,y+z*.62)}}
    c.restore()}
  c.save();c.beginPath();c.rect(0,0,W,H);c.clip();for(const s of shown().filter(visible)){if(active(s))shape(c,s);else if(opt.trail&&passed(s)){c.globalAlpha=.32;shape(c,s);c.globalAlpha=1}}if(drag&&drag.neu)shape(c,drag.neu);c.restore()}
const shown=()=>peek?peek.shapes:plan.shapes; // An older version while it is being looked at.
const handles=s=>s.type==='circle'?[[s.pts[0][0]+s.r,s.pts[0][1]]]:isGun(s)?[aim(s)]:s.type==='free'||isMark(s)?[]:s.pts;
let raf=0;function draw(){if(!raf)raf=requestAnimationFrame(()=>{raf=0;paint()})}
function paint(){if(!map)return;paintLive();const r=devicePixelRatio||1,w=cv.clientWidth,h=cv.clientHeight;
  if(cv.width!==Math.round(w*r)||cv.height!==Math.round(h*r)){cv.width=Math.round(w*r);cv.height=Math.round(h*r)}
  ctx.setTransform(r,0,0,r,0,0);ctx.clearRect(0,0,w,h);ctx.translate(view.x,view.y);ctx.scale(view.s,view.s);ctx.save();turnCanvas(ctx);scene(ctx);ctx.restore();
  const k=1/view.s;if(drag&&drag.box){const[a,b]=[drag.box,drag.to].map(spun);ctx.save();ctx.lineWidth=1.5*k;ctx.setLineDash([6*k,4*k]);ctx.strokeStyle='#fff';ctx.fillStyle='rgba(116,192,252,.15)';ctx.beginPath();ctx.rect(a[0],a[1],b[0]-a[0],b[1]-a[1]);ctx.fill();ctx.stroke();ctx.restore()}
  if(sel.length){ctx.save();turnCanvas(ctx);ctx.globalAlpha=sel.length>1?.55:.35;ctx.strokeStyle='#fff';for(const s of sel){ctx.lineWidth=isMark(s)?3*k:s.w+6*k;ctx.stroke(path(s))}ctx.globalAlpha=1;for(const p of sel.length===1&&own(sel[0])?handles(sel[0]):[]){ctx.beginPath();ctx.arc(p[0],p[1],6*k,0,7);ctx.fillStyle='#fff';ctx.fill();ctx.lineWidth=2*k;ctx.strokeStyle='#1971c2';ctx.stroke()}ctx.restore()}}
function fit(){const[W,H]=dims(map),[bw,bh]=room2(),w=cv.clientWidth,h=cv.clientHeight,s=Math.max(.05,Math.min((w-24)/bw,(h-24)/bh));view={s,x:(w-W*s)/2,y:(h-H*s)/2};fitted=true;draw()}
function zoom(f,x=cv.clientWidth/2,y=cv.clientHeight/2){fitted=false;const s=Math.min(8,Math.max(.15,view.s*f));f=s/view.s;view={s,x:x-(x-view.x)*f,y:y-(y-view.y)*f};draw()}

/* ---------- history ---------- */
const H=()=>{if(!hist.has(plan))hist.set(plan,{u:[],r:[]});return hist.get(plan)};
const snap=()=>JSON.stringify(plan.shapes);
// Undo takes back my own change only, and leaves what others added since.
function swap(from,to){from=from.filter(own);to=to.filter(own);const F=new Map(from.map(s=>[s.id,JSON.stringify(s)])),T=new Map(to.map(s=>[s.id,s]));let a=plan.shapes.filter(s=>!F.has(s.id)||T.has(s.id));
  for(const[id,s]of T)if(F.get(id)!==JSON.stringify(s)){const i=a.findIndex(q=>q.id===id);if(i<0)a.push(s);else a[i]=s}return a}
function commit(before){const h=H(),after=snap();if(before===after)return;h.u.push([before,after]);if(h.u.length>200)h.u.shift();h.r=[];save();ui();autosave()}
function step(a,b){const h=H();if(!h[a].length||drag||ro())return;peek=null;const e=h[a].pop(),[x,y]=e.map(v=>JSON.parse(v));h[b].push(e);plan.shapes=a==='u'?swap(y,x):swap(x,y);sel=[];save();ui();autosave()}
function edit(fn){peek=null;const b=snap();fn();commit(b);draw()}
const remove=()=>{if(sel.some(own)&&!drag)edit(()=>{plan.shapes=plan.shapes.filter(s=>!(own(s)&&sel.includes(s)));sel=[]})};

/* ---------- copy and paste ----------
   Works between steps, plans and maps in this tab. What is pasted is yours. */
const CLIP='coh3-tactics-clip';let pasted={};
function copySel(){try{sessionStorage.setItem(CLIP,JSON.stringify(sel.map(({id,by,st,...s})=>s)))}catch{return say('Too much to copy at once')}pasted={};say(sel.length===1?'Copied':sel.length+' drawings copied')}
function paste(){if(ro()||drag)return;let a;try{a=JSON.parse(sessionStorage.getItem(CLIP))||[]}catch{a=[]}if(!a.length)return say('Nothing copied yet. Mark a drawing first');if(plan.shapes.length+a.length>500)return say('A plan can have 500 drawings');
  // The middle of the drawings goes to the mouse. Pasting again in the same spot moves on a little.
  const e=a.flatMap(s=>reach(s)),mid=i=>(Math.min(...e.map(p=>p[i]))+Math.max(...e.map(p=>p[i])))/2,to=mouse||[mid(0)+25,mid(1)+25],key=String(to);pasted=pasted.key===key&&pasted.plan===plan?{...pasted,n:pasted.n+1}:{key,plan,n:0};
  const d=[0,1].map(i=>to[i]-mid(i)+pasted.n*25),got=a.map(s=>({...s,id:uid(),...(me?{by:me.id}:{}),...(cur()?{st:cur()}:{}),pts:s.pts.map(p=>p.map((v,i)=>Math.round((v+d[i])*10)/10))}));
  showMe();opt.tool='select';edit(()=>{plan.shapes.push(...got);sel=got})}

/* ---------- pointer ---------- */
function place(s){s.pts=s.pts.map(a=>a.map(Math.round));s.r=Math.round(s.r);s.id=uid();if(me)s.by=me.id;if(cur())s.st=cur();showMe();edit(()=>plan.shapes.push(s))}
// The plan can change while the box is open, so it is looked up again afterwards.
const words=(title,value)=>ask({title,text:'Text',value,ok:'OK',max:60}).then(t=>t&&t.replace(/\s+/g,' ').trim());
async function write(s){const p=plan,t=await words('Text on the map','');if(t&&p===plan){s.txt=t;place(s)}}
async function retype(f){const p=plan,t=await words('Change the text',f.txt),s=p===plan&&p.shapes.find(s=>s.id===f.id);if(t&&s&&own(s))edit(()=>{s.txt=t;sel=[]})}
const pos=e=>{const b=cv.getBoundingClientRect();return[e.clientX-b.left,e.clientY-b.top]};
const toMap=([x,y])=>unspun([(x-view.x)/view.s,(y-view.y)/view.s]);
// The direction from the middle of the screen, in degrees.
const facing=([x,y])=>Math.atan2(y-cv.clientHeight/2,x-cv.clientWidth/2)*180/Math.PI;
const slant=(a,b)=>Math.atan2(b[1]-a[1],b[0]-a[0])*180/Math.PI;
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
// Your own drawings are picked before someone else's in the same spot.
function hit(p){ctx.save();ctx.setTransform(1,0,0,1,0,0);let f=null;const a=[...plan.shapes.filter(s=>!own(s)),...plan.shapes.filter(own)];for(let i=a.length-1;i>=0&&!f;i--){const s=a[i];if(!visible(s)||!active(s))continue;ctx.lineWidth=(isMark(s)?0:s.w)+14/view.s;const o=path(s);if(ctx.isPointInStroke(o,...p)||isMark(s)&&ctx.isPointInPath(box(s),...p))f=s}ctx.restore();return f}
// The toolbar shows the look of the drawing you picked.
const adopt=s=>{Object.assign(opt,{color:s.c,width:s.w});if(s.type==='icon')opt.icon=s.ic;if(!isMark(s)){opt.style=s.style;if(s.c2)opt.color2=s.c2}};
function reach(s,at=p=>p){if(isMark(s)){const[x,y,w,h]=frame(s),o=s.pts[0],q=at(o),dx=q[0]-o[0],dy=q[1]-o[1];return[[x+dx,y+dy],[x+w+dx,y+h+dy],...(isGun(s)?[at(aim(s))]:[])]}const d=s.type==='circle'?s.r:0;return s.pts.map(at).flatMap(p=>[[p[0]-d,p[1]-d],[p[0]+d,p[1]+d]])}
const inside=(s,a,b)=>([a,b]=[spun(a),spun(b)],reach(s,spun)).every(p=>[0,1].every(i=>p[i]>=Math.min(a[i],b[i])&&p[i]<=Math.max(a[i],b[i])));
const cancelDrag=()=>{if(drag&&drag.m){plan.shapes=JSON.parse(drag.before);sel=[]}drag=null};
cv.onpointerdown=e=>{const q=pos(e),p=toMap(q);cv.setPointerCapture(e.pointerId);ptrs.set(e.pointerId,q);
  if(ptrs.size===2){cancelDrag();const[a,b]=[...ptrs.values()];pinch={d:dist(a,b),m:[(a[0]+b[0])/2,(a[1]+b[1])/2],t:slant(a,b)};return draw()}
  if(ptrs.size>2)return;
  if(e.altKey&&!e.button){e.preventDefault();drag={spin:facing(q),from:spin};return}
  if(opt.tool==='ping'&&!e.button&&!space)return ping(p);
  if(e.button===1||space||opt.tool==='pan'||(peek||viewing)&&!e.button){e.preventDefault();drag={pan:q,v:{...view}};return}
  if(e.button)return;
  if(opt.tool==='select'){
    // Shift adds or removes one. Dragging from an empty spot draws a box that marks everything inside it.
    const add=e.shiftKey||e.ctrlKey||e.metaKey,i=!add&&sel.length===1&&own(sel[0])?handles(sel[0]).findIndex(h=>dist(h,p)<12/view.s):-1;let one=null;
    if(i<0){const f=hit(p);
      if(f&&!own(f)){if(!add)sel=[f];say(`Added by ${nameOf(f.by)}. Only they can change it, but you can hide it under Added by`);ui();return draw()}
      if(add)sel=sel.filter(own);
      if(!f){if(!add)sel=[];drag={box:p,to:p,q,keep:new Set(sel.map(s=>s.id))};ui();return draw()}
      if(add&&sel.includes(f)){sel=sel.filter(s=>s!==f);ui();return draw()}
      if(add)sel=[...sel,f];else if(sel.includes(f))one=f;else sel=[f];adopt(f)}
    drag={m:sel.map(s=>({s,o:JSON.parse(JSON.stringify(s))})),i,p,q,one:one&&one.id,before:snap()};ui();return draw()}
  if(ro()){say('The host has locked drawing');drag={pan:q,v:{...view}};return}
  sel=[];const ring=opt.tool==='ring';
  if(opt.tool==='text'){const f=hit(p);if(f&&isText(f)&&own(f)){e.preventDefault();return void setTimeout(()=>retype(f))}
    drag={p,q,neu:{type:'text',c:opt.color,c2:opt.color2,w:opt.width,style:'solid',pts:[p],r:0,txt:'Text'}};return draw()}
  if(opt.tool==='icon'){drag={p,q,neu:{type:'icon',ic:opt.icon,c:opt.color,c2:opt.color2,w:opt.width,style:'solid',pts:[p],r:0}};return draw()}
  drag={p,q,neu:{type:ring?'circle':opt.tool,c:opt.color,c2:opt.color2,w:opt.width,style:ring&&opt.style==='solid'?'dash':opt.style,pts:opt.tool==='line'||opt.tool==='arrow'?[p,p]:[p],r:ring?38:0}};draw()};
cv.onpointermove=e=>{const q=pos(e);if(ptrs.has(e.pointerId))ptrs.set(e.pointerId,q);
  if(pinch&&ptrs.size===2){const[a,b]=[...ptrs.values()],d=dist(a,b),m=[(a[0]+b[0])/2,(a[1]+b[1])/2];view.x+=m[0]-pinch.m[0];view.y+=m[1]-pinch.m[1];zoom(d/(pinch.d||1),...m);
    // Two fingers also turn the map, once they have clearly been twisted.
    let{t,from}=pinch;if(from===undefined&&Math.abs(straight(slant(a,b)-t))>12){t=slant(a,b);from=spin}if(from!==undefined)turnTo(from+slant(a,b)-t,m);pinch={d,m,t,from};return}
  if(!drag)return;if('spin'in drag)return turnTo(drag.from+facing(q)-drag.spin);const p=toMap(q);
  if(drag.pan){fitted=false;view={...drag.v,x:drag.v.x+q[0]-drag.pan[0],y:drag.v.y+q[1]-drag.pan[1]}}
  else if(drag.neu){const s=drag.neu;
    if(isGun(s)){if(dist(q,drag.q)>5)s.pts=[s.pts[0],aimed(s.pts[0],e.shiftKey?snap45(s.pts[0],p):p)]}
    else if(isMark(s))s.pts=[p];
    else if(s.type==='circle'){if(dist(q,drag.q)>5)s.r=Math.max(8,dist(p,s.pts[0]))}
    else if(s.type==='free'){for(const v of e.getCoalescedEvents?.()||[e]){const t=toMap(pos(v));if(dist(t,s.pts.at(-1))>4)s.pts.push(t)}}
    else s.pts[1]=e.shiftKey?snap45(s.pts[0],p):p}
  else if(drag.box){drag.to=p;sel=plan.shapes.filter(s=>own(s)&&visible(s)&&active(s)&&(drag.keep.has(s.id)||inside(s,drag.box,p)))}
  else{if(!drag.moved&&dist(q,drag.q)<3)return;drag.moved=true;const{i}=drag,{s}=drag.m[0],dx=p[0]-drag.p[0],dy=p[1]-drag.p[1];
    if(i<0)for(const{s,o}of drag.m)s.pts=o.pts.map(a=>[a[0]+dx,a[1]+dy]);
    else if(s.type==='circle')s.r=Math.max(8,dist(p,s.pts[0]));else if(isGun(s))s.pts=[s.pts[0],aimed(s.pts[0],e.shiftKey?snap45(s.pts[0],p):p)];else s.pts[i]=p}
  draw()};
// A cone never gets so short that it hides under its name.
const aimed=(a,b)=>{const l=dist(a,b);return l>=40?b:l?[a[0]+(b[0]-a[0])/l*40,a[1]+(b[1]-a[1])/l*40]:[a[0],a[1]-40]};
const snap45=(a,b)=>{const t=Math.round((Math.atan2(b[1]-a[1],b[0]-a[0])+rad())/(Math.PI/4))*Math.PI/4-rad(),l=dist(a,b);return[a[0]+Math.cos(t)*l,a[1]+Math.sin(t)*l]};
cv.onpointerup=e=>{ptrs.delete(e.pointerId);if(pinch){if(!ptrs.size){pinch=null;save()}return draw()}
  const d=drag;drag=null;if(d&&'spin'in d)save();if(!d||d.pan||'spin'in d)return draw();
  if(d.neu){const s=d.neu;if(s.type==='text'){write(s);return draw()}if(isGun(s))s.pts=[s.pts[0],aim(s)];else if(s.type==='icon');else if(s.type==='circle'){if(!s.r)s.r=112}else if(s.type==='free'?s.pts.length<2:dist(...s.pts)<6)return draw();
    place(s)}
  else if(d.box){if(sel.length===1)adopt(sel[0]);ui()}
  else if(!d.moved){if(d.one){sel=plan.shapes.filter(s=>s.id===d.one);ui()}}
  else{const o=v=>Math.round(v*10)/10;for(const{s}of d.m){s.pts=s.pts.map(a=>a.map(o));s.r=o(s.r)}commit(d.before)}draw()};
cv.ondblclick=e=>{if(opt.tool!=='select'||peek)return;const f=hit(toMap(pos(e)));if(f&&f.type==='text'&&own(f))retype(f)};
cv.onpointercancel=e=>{ptrs.delete(e.pointerId);if(!ptrs.size)pinch=null;cancelDrag();draw()};
cv.onauxclick=e=>e.preventDefault();
cv.addEventListener('wheel',e=>{e.preventDefault();if(!drag)zoom(Math.exp(-Math.max(-100,Math.min(100,e.deltaY))*.002),...pos(e))},{passive:false});
addEventListener('keydown',e=>{if(document.querySelector('dialog')||e.target.matches('input:not([type=range]):not([type=checkbox]),select'))return;const k=e.key.toLowerCase();
  if(e.ctrlKey||e.metaKey){if(k==='s'){e.preventDefault();if(!ro())savePlan()}else if(k==='z'){e.preventDefault();e.shiftKey?step('r','u'):step('u','r')}else if(k==='y'){e.preventDefault();step('r','u')}else if(k==='c'){if(sel.length&&!String(getSelection())){e.preventDefault();copySel()}}else if(k==='v'){e.preventDefault();if(!e.repeat)paste()}else if(k==='a'){e.preventDefault();if(!drag&&!peek){setTool('select');sel=plan.shapes.filter(s=>own(s)&&visible(s)&&active(s));ui()}}return}
  if(k===' '&&!e.target.matches('button,input')){space=true;e.preventDefault()}
  else if((k==='arrowleft'||k==='arrowright')&&!e.altKey){if(!e.target.matches('input')&&stepsOf(plan).length){e.preventDefault();nudge(k==='arrowleft'?-1:1)}}
  else if(k==='delete'||k==='backspace')remove();
  else if(k==='escape'){cancelDrag();sel=[];if(vers)closeVersions();ui()}
  else if((k==='q'||k==='e')&&!e.altKey){if(!drag)turnStep(k==='q'?-1:1)}
  else if(k==='p'&&!e.altKey&&mouse){if(!e.repeat)ping(mouse)}
  else if(!e.altKey){const n=/^(?:Digit|Numpad)([0-9])$/.exec(e.code),t=n?TOOLS[(+n[1]+9)%10]:TOOLS.find(t=>t[2].toLowerCase()===k);if(t&&!drag)setTool(t[0])}});
addEventListener('keyup',e=>{if(e.key===' ')space=false;if(e.key==='Alt')e.preventDefault()});addEventListener('blur',()=>space=false);

/* ---------- live pointers and pings ----------
   Positions go to the others looking at the same saved plan. Nothing is stored. Everyone has the same colour on every screen. */
const HUES=['#19c8ff','#ff5fa8','#b6f23c','#ffa531','#b794ff','#ff6b5e'],hue=id=>{const i=users.findIndex(u=>u.id===id);return HUES[(users[i]?.h??Math.max(0,i))%HUES.length]};
const dot=id=>{const i=el('i',{className:'dot',title:'Colour of the mouse pointer'});i.style.background=hue(id);return i};
const lv=$('live'),lx=lv.getContext('2d'),mates=new Map();let pings=[],mouse=null,lastSent='',sentAt=0,pointT=0,inFlight=false,alone=false,liveRaf=0;
function point(){if(!me||pointT||inFlight)return;const want=()=>opt.live&&mouse&&plan&&plan.id?{plan:plan.id,x:mouse[0],y:mouse[1]}:{off:true};
  if(JSON.stringify(want())===lastSent||!lastSent&&want().off)return;
  // With nobody else there, only a sign of life every few seconds.
  pointT=setTimeout(async()=>{pointT=0;const w=want(),j=JSON.stringify(w);if(j===lastSent)return;inFlight=true;sentAt=performance.now();lastSent=j;try{alone=!(await call('POST','live',w)).n}catch{alone=true}inFlight=false;point()},Math.max(0,(alone?3000:70)-(performance.now()-sentAt)))}
cv.addEventListener('pointermove',e=>{mouse=toMap(pos(e));point()});cv.addEventListener('pointerleave',()=>{mouse=null;point()});
document.addEventListener('visibilitychange',()=>{if(document.hidden){mouse=null;point()}});
async function ping(p){if(solo()){pings.push({by:null,plan,x:p[0],y:p[1],t:performance.now()});paintLive();return say('In a session your friends see your pings')}if(!me)return;pings.push({by:me.id,plan,x:p[0],y:p[1],t:performance.now()});paintLive();
  if(!plan.id)return say(room?'Only you see this ping. Press Save first, then others can see this plan':'Only you see this ping. Save the plan first, then others can see it');
  try{if(!(await call('POST','live',{plan:plan.id,x:p[0],y:p[1],ping:true})).n)say('Nobody else is here to see the ping right now')}catch(e){say(e.status?e.message:'No contact with the server')}}
function hear(m){if('where'in m){if(m.where)places.set(m.by,m.where);else places.delete(m.by);if(map&&plan)people();if(!m.off)return}if(m.off){mates.delete(m.by);return paintLive()}const p=all.find(p=>p.id===m.plan),now=performance.now();if(!p)return;
  if(m.ping){pings.push({by:m.by,plan:p,x:m.x,y:m.y,t:now});if(p!==plan){const mp=MAPS.find(x=>x.id===p.map);if(mp)say(`${nameOf(m.by)} pinged on ${mp.name}, "${p.name}"`,()=>{if(!all.includes(p))return;goTo(mp,p);pings.push({by:m.by,plan:p,x:m.x,y:m.y,t:performance.now()});paintLive()})}}
  else{const o=mates.get(m.by),near=o&&o.plan===p;mates.set(m.by,{plan:p,x:near?o.x:m.x,y:near?o.y:m.y,tx:m.x,ty:m.y,t:now})}
  paintLive()}
const paintLive=()=>{if(!liveRaf)liveRaf=requestAnimationFrame(()=>{liveRaf=0;liveFrame()})};
function tag(t,x,y,c,W){lx.font='600 13px "Segoe UI",Arial,sans-serif';const w=lx.measureText(t).width+12;if(x+w>W)x-=w+26;lx.fillStyle=c;lx.beginPath();lx.roundRect(x,y,w,20,4);lx.fill();lx.fillStyle='#111';lx.textBaseline='middle';lx.fillText(t,x+6,y+10.5)}
function liveFrame(){const r=devicePixelRatio||1,w=cv.clientWidth,h=cv.clientHeight,now=performance.now();let more=false;if(lv.width!==Math.round(w*r)||lv.height!==Math.round(h*r)){lv.width=Math.round(w*r);lv.height=Math.round(h*r)}
  lx.setTransform(r,0,0,r,0,0);lx.clearRect(0,0,w,h);const at=(x,y)=>onScreen([x,y]);pings=pings.filter(p=>now-p.t<4000);
  for(const p of pings){more=true;if(p.plan!==plan)continue;const c=hue(p.by),age=(now-p.t)/1000;let[x,y]=at(p.x,p.y);x=Math.min(w-34,Math.max(34,x));y=Math.min(h-34,Math.max(34,y)); // Outside the view it shows at the edge.
    lx.save();for(let i=0;i<4;i++){const a=age-i*.8;if(a<0||a>1.1)continue;lx.globalAlpha=1-a/1.1;lx.beginPath();lx.arc(x,y,8+a*46,0,7);lx.lineWidth=7;lx.strokeStyle='rgba(0,0,0,.55)';lx.stroke();lx.lineWidth=4;lx.strokeStyle=c;lx.stroke()}
    lx.globalAlpha=Math.min(1,4-age);lx.beginPath();lx.arc(x,y,7,0,7);lx.fillStyle=c;lx.fill();lx.lineWidth=2;lx.strokeStyle='#111';lx.stroke();tag(who(p.by),x+13,y+9,c,w);lx.restore()}
  for(const[id,m]of mates){if(now-m.t>60000){mates.delete(id);continue}if(m.plan!==plan||!opt.live)continue;m.x+=(m.tx-m.x)*.35;m.y+=(m.ty-m.y)*.35;if(Math.hypot(m.tx-m.x,m.ty-m.y)>.3)more=true;
    const c=hue(id),[x,y]=at(m.x,m.y);if(x<0||y<0||x>w||y>h)continue;lx.save();lx.translate(x,y);lx.beginPath();for(const[a,b]of[[0,0],[0,18],[4.6,13.8],[8,21],[11.4,19.4],[8.1,12.4],[14,12]])lx.lineTo(a,b);lx.closePath();lx.lineJoin='round';lx.lineWidth=3;lx.strokeStyle='#111';lx.stroke();lx.fillStyle=c;lx.fill();lx.restore();tag(who(id),x+13,y+20,c,w)}
  if(more)paintLive()}
const who=id=>users.find(u=>u.id===id)?.name||(id?'Someone':'You');
setInterval(()=>{if(mates.size)paintLive()},5000);

// Which map everyone has open. Told to the others when it changes, and when this tab is brought to the front.
const places=new Map();let lastWhere='';
function where(){if(!me||!map||!plan||document.hidden)return;const w={map:map.id,...(plan.id?{plan:plan.id,...(cur()?{step:cur()}:{})}:{})},j=JSON.stringify(w);if(j===lastWhere)return;lastWhere=j;call('POST','live',{where:w}).catch(()=>{if(lastWhere===j)lastWhere=''})}
document.addEventListener('visibilitychange',()=>{if(!document.hidden){lastWhere='';where()}});
function goTo(m,p,st){if(m!==map)open(m);if(p&&all.includes(p)){plan=p;if(st!==undefined)at.set(p,st)}sel=[];ui()}
function placeOf(id){const w=places.get(id),m=w&&MAPS.find(m=>m.id===w.map);if(!m)return[];const p=w.plan&&all.find(p=>p.id===w.plan),here=m===map&&p===plan,st=p&&stepNo(p,w.step)>=0?w.step:null,same=here&&st===cur(),tail=st?', step '+(stepNo(p,st)+1):'';
  return[el('button',{className:'at',disabled:same,title:same?'You are looking at the same plan':'Go to the same '+(p?'plan':'map'),onclick:()=>goTo(m,p,p?st:undefined)},m.name+(here?` (same plan${tail})`:p?', '+p.name+tail:', new plan'))]}

/* ---------- older versions ---------- */
const closeVersions=()=>{vers=peek=null;$('versions').hidden=true;draw()};
async function openVersions(){const p=plan;let j;try{j=await api('GET',p.id+'/history')}catch(e){return say(e.status?e.message:'No contact with the server')}if(!j||p!==plan||!p.id)return;
  // Versions that look the same as the one after them are left out.
  let last=look(p.shapes);vers={p,list:j.versions.filter(v=>{const l=look(v.shapes);if(l===last)return false;last=l;return true})};sel=[];drag=null;peek=null;ui()}
const restored=v=>[...plan.shapes.filter(s=>!own(s)),...v.shapes.filter(own)];
function showVersions(){const box=$('versions'),{list}=vers,when=t=>new Date(t).toLocaleString('en-GB',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}),top=box.querySelector('.vlist')?.scrollTop||0;
  const row=(v,a,b)=>el('button',{'aria-pressed':peek===v,onclick:()=>{peek=v;sel=[];drag=null;ui()}},a,el('small',{textContent:b})),n=k=>k+(k===1?' drawing':' drawings');
  const same=peek&&look(restored(peek))===look([...plan.shapes.filter(s=>!own(s)),...plan.shapes.filter(own)]);
  box.replaceChildren(el('h3',{},'Older versions',el('button',{className:'btn',textContent:'Close',onclick:()=>{closeVersions();bar()}})),
    ...(list.length?[el('div',{className:'vlist'},row(null,'Now',n(plan.shapes.length)),...list.map(v=>row(v,when(v.at),(v.by?'by '+nameOf(v.by)+' · ':'')+n(v.shapes.length))))]:[el('p',{textContent:'Nothing older yet. A version is kept about every 5 minutes while a plan is being changed.'})]),
    ...(peek?[el('p',{textContent:same?'Your own drawings are the same as now. Open a copy to use the whole old version.':'Bringing back changes only your own drawings. What others drew stays as it is now.'}),
      el('button',{className:'btn primary',textContent:'Bring back my drawings',disabled:same,onclick:()=>{const v=peek;plan.keep=true;edit(()=>{plan.shapes=JSON.parse(JSON.stringify(restored(v)))});closeVersions();ui();say('Your drawings are back. Undo takes it back')}}),
      el('button',{className:'btn',textContent:'Open all of it as my copy',onclick:()=>{const v=peek;closeVersions();plan=draft(map,plan.name+' old',copies(JSON.parse(JSON.stringify(v.shapes))),v.steps,plan.turn);sel=[];save();ui();say('This copy is yours. Press Save to share it')}})]:list.length?[el('p',{textContent:'Pick a time to see the plan as it was.'})]:[]));
  box.hidden=false;const l=box.querySelector('.vlist');if(l)l.scrollTop=top}

/* ---------- interface ---------- */
function setTool(t){opt.tool=t;if(t!=='select')sel=[];save();ui()}
function restyle(k,v,prop){opt[k]=v;if(sel.some(own))edit(()=>{for(const s of sel.filter(own)){s[prop]=v;if(v==='two')s.c2||=opt.color2}});save();ui()}
const seg=(box,items,cur,fn)=>box.replaceChildren(...items.map(([id,n,key,tip],i)=>el('button',{title:key?`${n} (${digit(i)} or ${key})${tip||''}`:n,'aria-pressed':id===cur,onclick:()=>fn(id)},...(key?[el('kbd',{textContent:digit(i)})]:[]),n)));
function swatches(box,cur,fn){
  const sw=(c,n)=>{const b=el('button',{className:'sw',title:n,'aria-label':n,'aria-pressed':c===cur,onclick:()=>fn(c)});b.style.background=c;return b};
  const pick=el('input',{type:'color',value:cur,'aria-label':'Pick any colour',onchange:e=>{const c=e.target.value;if(!COLORS.some(x=>x[0]===c))opt.custom=[c,...opt.custom.filter(x=>x!==c)].slice(0,4);fn(c)}});
  box.replaceChildren(...PALETTE.map(([g,cs])=>el('span',{className:'team'},...(g?[el('small',{textContent:g})]:[]),...cs.map(c=>sw(...c)))),
    el('span',{className:'team'},...opt.custom.map(c=>sw(c,'Your colour '+c)),el('label',{className:'pick',title:'Pick any colour'},pick,'Pick colour')))}
// The side panel is hidden on narrow windows; the list then sits on the map.
const peopleBox=el('div',{id:'people'}),narrow=matchMedia('(max-width:1050px)');narrow.onchange=()=>map&&people();
function people(){const box=peopleBox;if(solo())return box.remove();const home=narrow.matches?$('stage'):$('peopleHere');if(!home)return;if(box.parentNode!==home)home.append(box);const n=new Map(me?[[me.id,0]]:[]);for(const s of plan.shapes)n.set(s.by||'',(n.get(s.by||'')||0)+1);for(const id of [...places.keys(),...users.filter(u=>u.here).map(u=>u.id)])if(!n.has(id))n.set(id,0);
  box.replaceChildren(el('h3',{textContent:'Added by'}),...[...n].flatMap(([id,c])=>[el('label',{className:'chk'},el('input',{type:'checkbox',checked:!opt.hide.includes(id),onchange:e=>{opt.hide=opt.hide.filter(h=>h!==id);if(!e.target.checked)opt.hide.push(id);sel=sel.filter(visible);save();ui()}}),...(id?[dot(id)]:[]),nameOf(id),el('small',{textContent:c})),...placeOf(id)]),
    ...(n.size?[]:[el('p',{textContent:'Nothing drawn yet.'})]),...(sel.length>1?[el('p',{textContent:`${sel.length} drawings marked`})]:sel.length?[el('p',{textContent:'Selected: added by '+nameOf(sel[0].by||'')+(own(sel[0])?'':'. Only they can change it.')})]:[]))}
function ui(){
  seg($('toolset'),TOOLS,opt.tool,setTool);seg($('styles'),STYLES,opt.style,v=>restyle('style',v,'style'));
  swatches($('colors'),opt.color,v=>restyle('color',v,'c'));swatches($('colors2'),opt.color2,v=>restyle('color2',v,'c2'));const plain=['text','icon'].includes(opt.tool)||sel.length===1&&isMark(sel[0]);$('styles').hidden=plain;$('colors2').hidden=plain||opt.style!=='two';
  $('width').value=opt.width;
  const pickIcon=opt.tool==='icon'||sel.length===1&&sel[0].type==='icon'&&own(sel[0]);$('icons').hidden=!pickIcon;if(pickIcon)$('icons').replaceChildren(...Object.keys(ICONS).map(ic=>{const v=el('canvas',{width:52,height:52}),x=v.getContext('2d');x.scale(2,2);emblem(x,{type:'icon',ic,c:opt.color,w:ic==='mines'?15:1.6,pts:ic==='mines'?[[13,13]]:[[13,24],[13,3]]},true);
    return el('button',{title:ic==='mines'?'Click the map to place mines':'Press where the gun stands and drag to aim','aria-pressed':opt.icon===ic,onclick:()=>{opt.icon=ic;const q=sel.length===1&&own(sel[0])&&sel[0];if(q&&q.type==='icon'&&q.ic!==ic)edit(()=>{q.ic=ic;q.pts=isGun(q)?[q.pts[0],aim(q)]:[q.pts[0]]});save();ui()}},v,ICONS[ic])}),...(opt.icon==='mines'?[]:[el('span',{className:'note',textContent:'Drag to aim'})]));
  cv.style.cursor=opt.tool==='select'?'default':opt.tool==='pan'?'grab':'crosshair';bar()}
// In a step, Clear leaves the other steps and what shows in every step.
const clears=s=>own(s)&&(!cur()||s.st===cur());
// Rebuilt on its own when others change something, so an open colour picker stays open.
function bar(){where();if(vers&&vers.p!==plan)closeVersions();else if(vers)showVersions();const h=H();$('undo').disabled=!h.u.length||ro();$('redo').disabled=!h.r.length||ro();$('del').disabled=!sel.some(own);const c=cur();$('clear').disabled=!plan.shapes.some(clears);$('clear').title=c?'Remove everything you added to this step':'Remove everything you added to this plan';people();stepBar();sideBar();
  const b=(t,fn,o={})=>el('button',{className:'btn',textContent:t,onclick:fn,...o}),d=dirty(plan),ts=tabs(map);
  const scroll=$('plans').querySelector('.tabs')?.scrollLeft||0;
  const lock=ro();$('plans').replaceChildren(el('div',{className:'tabs'},...ts.map(p=>el('div',{className:'tab'+(p===plan?' on':'')+(p.id||solo()?'':' draft')},
      el('button',{className:'star'+(p.star?' on':''),textContent:p.star?'★':'☆',title:p.star?'Remove star':'Star: keep this plan first','aria-label':(p.star?'Remove star from ':'Star ')+p.name,'aria-pressed':!!p.star,disabled:busy||lock,onclick:()=>star(p)}),
      el('button',{className:'name',title:(solo()?'Saved in this browser':p.id?(dirty(p)?'Has changes that are not saved':'Saved for everyone'+(p.savedBy?', last by '+nameOf(p.savedBy):'')):'Draft, not saved')+'. Double-click to rename','aria-pressed':p===plan,onclick:()=>tap(p)},p.name+(!solo()&&dirty(p)?' •':'')))),
    ...(lock?[]:[b('+ New plan',()=>{plan=draft(map,nextName(map),[],[],plan.turn);sel=[];save();ui()})])),
    lock?el('div',{className:'group'},el('span',{className:'note',textContent:'The host has locked drawing'}),...keepers(b)):el('div',{className:'group'},...keepers(b),b('Rename',rename),...(stepsOf(plan).length?[]:[b('Add steps',addStep,{title:'Split this plan into steps, shown one at a time',disabled:busy})]),b('Duplicate',()=>{plan=draft(map,plan.name+' copy',copies(JSON.parse(snap())),plan.steps,plan.turn);sel=[];save();ui()},{title:'Make your own copy, which you can change freely'}),
      ...(plan.id&&!room?[b('Older versions',()=>vers?(closeVersions(),bar()):openVersions(),{'aria-pressed':!!vers,title:'Look at how this plan was before, and bring it back'})]:[]),
      ...(solo()?[b('Delete plan',removePlan,{disabled:!d&&!kept.has(plan.key)&&ts.length<2}),el('span',{className:'note',textContent:full?'Not saved':'Saved in this browser'})]:[]),
      ...(!solo()&&!plan.id&&me?[el('span',{className:'note',textContent:'Only you see this plan until you save it'})]:[]),
      ...(!solo()&&d&&!(plan.id&&me)?[b('Discard',discard)]:[]),...(plan.id&&!plan.std&&plan.shapes.every(own)?[b('Delete plan',removePlan,{disabled:busy})]:[]),b(plan.id&&(!d||me)?'Saved':'Save',savePlan,{disabled:plan.id&&!d||busy,className:'btn primary',hidden:room?!!plan.id:PUB,title:room?'Show this plan to the others, also before anything is drawn':plan.id&&me?'Changes to shared plans are saved and shown to everyone at once':'Save for everyone, also before anything is drawn (Ctrl+S)'})));
  $('vlink').disabled=solo()?!d:!plan.id;$('plans').querySelector('.tabs').scrollLeft=scroll;
  draw()}
$('width').oninput=e=>{opt.width=+e.target.value;const a=sel.filter(own);if(a.length){wide||=snap();for(const s of a)s.w=opt.width;draw()}};
// A slider moved away and back again gives no change event, so letting go counts too.
$('width').onchange=$('width').onpointerup=$('width').onblur=()=>{if(wide){const b=wide;wide=null;commit(b)}save();drain()};
$('undo').onclick=()=>step('u','r');$('redo').onclick=()=>step('r','u');$('del').onclick=remove;$('clear').onclick=()=>edit(()=>{plan.shapes=plan.shapes.filter(s=>!clears(s));sel=[]});
$('fit').onclick=fit;$('zin').onclick=()=>zoom(1.25);$('zout').onclick=()=>zoom(.8);
$('menu').onclick=()=>$('picker').classList.toggle('open');$('search').oninput=list;
function list(){const q=$('search').value.trim().toLowerCase();
  seg($('modes'),MODES.map(m=>[m,m]),q?null:opt.mode,m=>{opt.mode=m;$('search').value='';save();list()});
  const ms=MAPS.filter(m=>q?m.name.toLowerCase().includes(q):m.mode===opt.mode);
  $('list').replaceChildren(...ms.map(m=>{const n=mine(m).filter(p=>solo()?kept.has(p.key):p.id).length;
    return el('button',{className:'map','aria-current':m===map,onclick:()=>{open(m);$('picker').classList.remove('open')}},el('img',{src:`maps/${m.id}.webp`,alt:'',loading:'lazy',className:m.rot?'rot':''}),el('span',{},m.name,el('small',{textContent:m.mode+(n?` · ${n} plan${n>1?'s':''}`:'')})))}));
  if(!ms.length)$('list').textContent='No maps match.'}
// The cheat sheet at the bottom of the side panel. Words are keys; + and "or" are joined as text.
const CTRL=/Mac|iP/.test(navigator.platform)?'⌘':'Ctrl';
const KEYS=[...TOOLS.map(([id,n,k],i)=>id==='ping'?[`${i+1}`,'Ping tool']:[`${digit(i)} or ${k}`,n]),['P','Ping where the mouse is'],['Space + Drag','Move around the map'],['Scroll','Zoom in and out'],['Q or E','Turn the map 45°'],['Alt + Drag','Turn the map freely'],['Drag','Mark all in a box (Select)'],['Shift + Click','Mark one more (Select)'],[CTRL+' + A','Mark all of yours'],['Shift + Drag','Straight line or arrow'],
  ['← or →','Previous or next step'],['Delete','Delete what is marked'],['Esc','Unmark or cancel'],[CTRL+' + C','Copy what is marked'],[CTRL+' + V','Paste where the mouse is'],[CTRL+' + Z','Undo'],[CTRL+' + Y','Redo'],[CTRL+' + S','Save new plan'],['Double-click','Change a text, or rename a plan tab']];
const tidy=v=>String(Math.round(v*10)/10);
function info(){const m=map,cnt=k=>m.points.filter(p=>p.k===k).length,inc={fuel:m.income.fuel,munitions:m.income.munition,strategic:m.income.manpower},out=[];
  out.push(el('h2',{textContent:m.name}),el('p',{textContent:`${m.mode} · ${m.w} × ${m.h}`}));
  if(m.community)out.push(el('p',{textContent:'Community map'+(m.author?` by ${m.author}`:'')}));
  out.push(el('h3',{textContent:'Points and income per minute'}));
  for(const k in KINDS)out.push(el('div',{className:'row'},el('img',{src:`icons/${k}.webp`,alt:''}),KINDS[k],el('b',{textContent:cnt(k)}),el('small',{textContent:inc[k]?'+'+tidy(inc[k]):''})));
  if(m.games){const a=m.axis*100;const i=el('i');i.style.width=a+'%';out.push(el('h3',{textContent:'Win rate'}),el('div',{className:'row'},`Axis ${a.toFixed(1)}%`,el('b',{textContent:`Allies ${(100-a).toFixed(1)}%`})),el('div',{className:'bar'},i),el('p',{textContent:`${m.games.toLocaleString('en')} games this patch, as of 28 Dec 2026`}))}
  out.push(el('div',{id:'peopleHere'}),el('h3',{textContent:'Show on map'}));
  for(const[k,n]of[['icons','Points and starts'],['values','Income values'],['sectors','Sector borders'],...(viewing||solo()?[]:[['live','Live mouse pointers']])])out.push(el('label',{className:'chk'},el('input',{type:'checkbox',checked:opt[k],onchange:e=>{opt[k]=e.target.checked;save();if(k==='live')point();draw()}}),n));
  if(!viewing)out.push(el('h3',{textContent:'Shortcuts'}),el('dl',{id:'keys'},...KEYS.filter(k=>!PUB||k[1]!=='Save new plan').flatMap(([k,d])=>[el('dt',{},...k.split(' ').map(x=>x==='+'||x==='or'?` ${x} `:el('kbd',{textContent:x}))),el('dd',{textContent:d})])));
  out.push(el('p',{style:'margin-top:20px',textContent:'Version '+VERSION}),el('p',{},'Map data from ',el('a',{href:`https://coh3stats.com/explorer/maps/${m.id}`,target:'_blank',rel:'noopener',textContent:'COH3 Stats'}),'. Fan project, not affiliated with Relic Entertainment.'));
  if(PUB)out.push(el('p',{},...(viewing?[el('a',{href:'/',textContent:'Draw your own plans'}),' · ']:[]),el('a',{href:'/about.html',target:'_blank',textContent:'About and privacy'})));
  $('info').replaceChildren(...out)}
function open(m){map=m;spin=straight(+opt.spins?.[m.id]||0);showSpin();opt.mode=m.mode;sel=[];drag=null;pickFirst();
  const i=new Image();i.onload=()=>{if(map===m)draw()};i.onerror=()=>say('The map picture could not be loaded');i.src=`maps/${m.id}.webp`;img=i;
  document.title=`${m.name} – COH3 Tactics`;save();info();ui();list();fit()}

/* ---------- plan files ---------- */
// Whatever a file or link holds, only valid drawings come through.
function clean(s,ids){const n=(v,a,b)=>{if(typeof v!=='number'||!Number.isFinite(v))throw 0;return Math.min(b,Math.max(a,v))},col=v=>/^#[0-9a-f]{6}$/i.test(v)?v:'#ffffff',type=s.type;
  if(!TYPES.includes(type)||!Array.isArray(s.pts))throw 0;const pts=s.pts.slice(0,4000).map(p=>[n(p[0],-3e3,4e3),n(p[1],-3e3,4e3)]),o={type,c:col(s.c),c2:col(s.c2),w:n(s.w,1,30),style:STYLES.some(t=>t[0]===s.style)&&!isMark(s)?s.style:'solid',r:n(s.r||0,0,3e3),pts,id:uid()};
  if(pts.length<(type==='circle'||isMark(s)?1:2))throw 0;if(type==='icon'){if(!Object.hasOwn(ICONS,s.ic))throw 0;o.ic=s.ic}if(isMark(s))pts.length=isGun(s)?Math.min(2,pts.length):1;
  if(type==='text'){o.txt=String(s.txt??'').replace(/\s+/g,' ').trim().slice(0,60);if(!o.txt)throw 0}
  if(ids?.has(s.st))o.st=s.st;return o}
const cleanSteps=a=>{const seen=new Set();return(Array.isArray(a)?a:[]).slice(0,12).filter(s=>typeof s?.id==='string'&&/^[a-z0-9]{6,40}$/.test(s.id)&&!seen.has(s.id)&&seen.add(s.id)).map(s=>({id:s.id,name:String(s.name??'').slice(0,40)}))};
function planFile(p){return new Blob([JSON.stringify({app:'coh3-tactics',v:1,map:p.map,name:p.name,steps:stepsOf(p),...(p.turn?{turn:true}:{}),shapes:p.shapes.map(({id,by,...s})=>s)})],{type:'application/json'})}
$('fsave').onclick=()=>{if(!plan.shapes.length)return say('Draw something first, then you can save it as a file');download(planFile(plan),'json');say('Plan saved as a file in your downloads. Open file brings it back')};
$('fopen').onclick=()=>{const i=el('input',{type:'file',accept:'.json,application/json',onchange:()=>i.files[0]&&openFile(i.files[0])});i.click()};
async function openFile(f){let d,m,a,st;try{if(f.size>3e6)throw 0;d=JSON.parse(await f.text());m=MAPS.find(m=>m.id===d.map);if(d.app!=='coh3-tactics'||!m||!Array.isArray(d.shapes))throw 0;if(d.v!==1)return say('That file is from a newer version of the app');st=cleanSteps(d.steps);const ids=new Set(st.map(s=>s.id));a=d.shapes.filter(s=>s?.ic!=='bunker').slice(0,500).map(s=>clean(s,ids))}
  catch{return say('That is not a plan file from this app, or it is damaged')}
  open(m);plan=draft(m,String(d.name||'Opened plan').trim()||'Opened plan',a,st,d.turn===true);sel=[];save();ui();say(PUB?'Plan opened as your own copy':'Plan opened as your own copy. Press Save to share it')}

/* ---------- export and sharing ---------- */
async function picture(){await Promise.all([img,...Object.values(icons)].map(i=>i.decode().catch(()=>{})));
  const[W,H]=dims(map),[bw,bh]=room2(),k=1.6,bar=84,c=document.createElement('canvas');c.width=Math.round(bw*k);c.height=Math.round(bh*k)+bar;const x=c.getContext('2d');
  x.fillStyle='#1e1e1e';x.fillRect(0,0,c.width,bar);x.fillStyle='#fff';x.textAlign='center';x.textBaseline='middle';x.font='700 38px "Segoe UI",Arial,sans-serif';
  x.fillText(`(${map.mode[0]*2}) ${map.name.toUpperCase()}${/^Plan \d+$/.test(plan.name)?'':' – '+plan.name}${cur()?' – '+stepName(plan,cur()):''}`,c.width/2,bar/2,c.width-40);
  x.translate(0,bar);x.scale(k,k);x.translate((bw-W)/2,(bh-H)/2);turnCanvas(x);scene(x);return new Promise((r,j)=>c.toBlob(b=>b?r(b):j(Error('export')),'image/png'))}
function download(b,ext='png'){const u=URL.createObjectURL(b),a=el('a',{href:u,download:`${map.name} - ${plan.name}${ext==='png'&&cur()?' - '+stepName(plan,cur()):''}.${ext}`.replace(/[\\/:*?"<>|]/g,'_')});a.click();setTimeout(()=>URL.revokeObjectURL(u),9e3)}
$('png').onclick=async()=>{download(await picture());say('PNG saved to your downloads')};
$('copy').onclick=async()=>{try{await navigator.clipboard.write([new ClipboardItem({'image/png':picture()})]);say('Image copied. Paste it in Discord with Ctrl+V')}catch{download(await picture());say('Copying is blocked here, so the PNG was downloaded')}};
const pipe=async(b,s)=>new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(s)).arrayBuffer());
async function encode(){const d=[1,map.id,plan.name,shown().filter(visible).map(s=>[TYPES.indexOf(s.type),s.c,s.style==='two'?s.c2:0,s.w,STYLES.findIndex(t=>t[0]===s.style),Math.round(s.r||0),s.pts.flat().map(Math.round),...(isMark(s)||s.st?[s.txt||s.ic||0]:[]),...(s.st?[s.st]:[])]),...(stepsOf(plan).length||plan.turn?[stepsOf(plan).map(s=>[s.id,s.name])]:[]),...(plan.turn?[1]:[])];
  const z=await pipe(new TextEncoder().encode(JSON.stringify(d)),new CompressionStream('deflate-raw'));let t='';for(const v of z)t+=String.fromCharCode(v);return btoa(t).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')}
async function decode(t){const z=Uint8Array.from(atob(t.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
  const d=JSON.parse(new TextDecoder().decode(await pipe(z,new DecompressionStream('deflate-raw')))),m=MAPS.find(m=>m.id===d[1]);if(d[0]!==1||!m)throw 0;
  const steps=cleanSteps((d[4]||[]).map(([id,name])=>({id,name}))),ids=new Set(steps.map(s=>s.id));
  return{m,name:String(d[2]).slice(0,40),steps,turn:d[5]===1,shapes:d[3].slice(0,500).map(a=>{const type=TYPES[a[0]],f=a[6],pts=[];for(let i=0;i+1<f.length;i+=2)pts.push([+f[i],+f[i+1]]);return clean({type,c:a[1],c2:a[2]||'#ffffff',w:+a[3],style:STYLES[a[4]]?.[0],r:+a[5],pts,txt:a[7],ic:a[7],st:a[8]},ids)})}}
// What a drawing looks like, without its id or owner.
const look=a=>JSON.stringify(a.map(s=>[s.type,s.c,s.style==='two'?s.c2:0,Math.round(s.w),s.style,Math.round(s.r||0),s.pts.flat().map(Math.round),s.txt||s.ic||0,s.st||0]));
/* ---------- view-only links ---------- */
const copyText=async(t,ok)=>{try{await navigator.clipboard.writeText(t);say(ok)}catch{prompt('Copy this',t)}};
// In the public version the page behind the link is made by the server, so Discord can show which plan it is.
const viewUrl=t=>location.origin+(PUB?'/v/':'/#v=')+t;
async function shareLocal(p,on){const s=p.share;if(on===undefined)return{token:s?.token};
  if(on){const j=await call('POST','share',{plan:body(p)});p.share={token:j.token,key:j.key};save();reshare(p);return j}
  if(s)try{await call('POST','share',{token:s.token,key:s.key,off:true})}catch(e){if(e.status!==404)throw e}delete p.share;save();return{}}
$('vlink').onclick=async()=>{const p=plan,here=solo();if(here?!dirty(p):!p.id)return;const ask1=on=>here?shareLocal(p,on):call('POST',`plans/${p.id}/view`,on===undefined?{}:{on});let t;
  try{t=(await ask1()).token}catch(e){return say(e.status?e.message:'No contact with the server')}
  const d=el('dialog'),err=el('p',{className:'err',role:'alert'}),go=async on=>{err.textContent='';try{t=(await ask1(on)).token;show()}catch(e){err.textContent=e.status?e.message:'No contact with the server'}},b=(x,fn,c='')=>el('button',{className:'btn '+c,textContent:x,onclick:fn});
  const show=()=>d.replaceChildren(el('h2',{textContent:'View-only link'}),el('p',{textContent:t?`Anyone with this link can see "${p.name}", also when it changes${PUB?'':', without logging in'}. They cannot change it, and they see no other plans or names.`:`Make a link that shows "${p.name}" to ${PUB?'others':'people without a login'}. They can look but not change anything, and they see later changes too.`}),...(here?[el('p',{textContent:'A copy of the plan is kept on the server for this. It is deleted when you turn the link off, or when nobody has opened it for 90 days.'})]:[]),err,
    el('div',{className:'group'},b('Close',()=>d.close()),...(t?[b('Turn link off',()=>go(false)),b('Copy link',()=>{d.close();copyText(viewUrl(t),'View-only link copied')},'primary')]:[b('Make link',()=>go(true),'primary')])));
  show();d.onclose=()=>d.remove();document.body.append(d);d.showModal()};
// The page behind such a link: one plan, looked up again every few seconds.
async function startView(token){viewing=token;leaving=true;document.body.classList.add('view');opt.tool='select';let tag='',lost=false;
  const look1=async()=>{if(lost)return;let j;try{j=await call('POST','view',{token,tag})}catch(e){if(e.status===404){lost=true;notice('This link no longer works',PUB?'It was turned off, the plan was deleted, or nobody had opened it for 90 days.':'It was turned off, or the plan was deleted.',[['Close',()=>location.replace('/')]])}return}
    if(j.same)return;tag=j.tag;const m=MAPS.find(m=>m.id===j.map);if(!m)return;const v={name:j.name,shapes:j.shapes,steps:j.steps,turn:!!j.turn,base:JSON.stringify(j.shapes)};
    if(plan)Object.assign(plan,v);else{all=[{key:'view',id:'view',map:m.id,updated:0,...v}];open(m)}
    document.querySelector('h1').textContent=j.name;document.title=`${j.name} – ${m.name}`;bar()};
  await look1();setInterval(()=>{if(!document.hidden)look1()},5000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)look1()})}
function notice(title,text,buttons){const d=el('dialog',{className:'notice'},el('h2',{textContent:title}),el('p',{textContent:text}),el('div',{className:'group'},...buttons.map(([t,fn],i)=>el('button',{className:'btn'+(i===buttons.length-1?' primary':''),textContent:t,onclick:fn}))));d.oncancel=e=>e.preventDefault();document.body.append(d);d.showModal()}

/* ---------- sessions ----------
   In a session this same page shows the session's own plans instead of the team's. */
const pretty=c=>c.slice(0,4)+'-'+c.slice(4),invite=()=>location.origin+'/#s='+room.code;
function setRoom(j){if(!room||!j.code)return;const was=ro();if(j.code!==room.code){room.code=j.code;history.replaceState(null,'','/#s='+j.code)}
  const before=new Set(users.filter(u=>u.here).map(u=>u.id));if(roomSeen)for(const u of j.users)if(u.here&&!before.has(u.id)&&u.id!==me?.id)say(u.name+' is here');roomSeen=true;
  room.host=j.host;room.locked=j.locked;users=j.users;const n=users.filter(u=>u.here).length;$('session').textContent=`Session: ${n} of 6`;
  if(was!==ro()){sel=[];cancelDrag();say(ro()?'The host has locked drawing':'You can draw again');autosave()}if(map&&plan)bar();if(roomBox)roomBox()}
let roomSeen=false,roomBox=null,ended=false;
const manage=async b=>{const j=await call('POST','room',b);if(j.room)setRoom(j.room)};
// Keeps a copy of a session's plan with my own: in this browser, or on the server for people with a login.
const pocket=p=>{const o={key:uid(),star:false,made:Date.now(),...body(p),shapes:copies(p.shapes)};localStorage.setItem(STORE+o.key,JSON.stringify(o))};
const keepers=b=>room&&(PUB||me?.team)?[b('Save to my plans',async()=>{const p=plan;if(!p.shapes.length)return say('Draw something first');if(PUB){try{pocket(p);say('Saved in this browser. You find it with your own plans when you leave the session')}catch{say('Browser storage is full or blocked. Use Save file instead')}return}try{await call('PUT','/plans/'+uid(),{map:p.map,name:p.name,shapes:copies(p.shapes),steps:stepsOf(p),turn:!!p.turn,rev:0});say('Saved. You find it with your own plans when you leave the session')}catch(e){say(e.status?e.message:'No contact with the server')}},{title:'Keep a copy of this plan with your own plans'})]:[];
function over(why){if(ended)return;ended=leaving=true;document.querySelectorAll('dialog').forEach(d=>d.close());const some=plan&&plan.shapes.length;
  notice(why==='removed'?'You were removed from the session':'This session has ended',some?`You can still save "${plan.name}"${PUB?'':' as a file'}.`:'Thanks for joining.',[...(some?[['Save as file',()=>$('fsave').click()]]:[]),...(some&&PUB?[['Save to my plans',e=>{try{pocket(plan);e.target.disabled=true;e.target.textContent='Saved'}catch{e.target.textContent='Storage is full'}}]]:[]),['Close',()=>location.replace('/')]])}
function roomDialog(fresh){const d=el('dialog',{className:'room'}),err=el('p',{className:'err',role:'alert'}),b=(t,fn,o={})=>el('button',{className:'btn',textContent:t,onclick:async()=>{err.textContent='';try{await fn()}catch(e){err.textContent=e.status?e.message:'No contact with the server'}},...o});
  let sure=null;const host=()=>room.host===me?.id;
  roomBox=()=>{const people=users.filter(u=>!u.gone);
    d.replaceChildren(el('h2',{textContent:fresh?'Your session is ready':'Session'}),el('p',{textContent:'Send this link to your friends. They pick a name and are in, no account needed. They can also '+(PUB?'press Session and type the code.':'type the code on the start page.')}),el('div',{className:'code',textContent:pretty(room.code)}),
      el('div',{className:'group left'},b('Copy invite link',()=>copyText(invite(),'Invite link copied'),{className:'btn primary'}),b('Copy code',()=>copyText(pretty(room.code),'Code copied')),...(host()?[b('New code',()=>manage({renew:true}),{title:'The old link and code stop working. People already here stay'})]:[])),
      el('h3',{textContent:`People: ${people.length} of 6`}),...people.map(u=>el('div',{className:'person'},dot(u.id),u.name+(u.id===me?.id?' (you)':''),el('small',{textContent:(u.id===room.host?'host':'')+(u.here?'':(u.id===room.host?', ':'')+'away')}),
        ...(host()&&u.id!==me.id?sure===u.id?[b('Remove',()=>manage({remove:u.id})),b('Remove with drawings',()=>manage({remove:u.id,wipe:true}))]:[b('Remove…',()=>{sure=u.id;roomBox()})]:[]))),
      ...(host()?[el('label',{className:'chk'},el('input',{type:'checkbox',checked:room.locked,onchange:e=>manage({lock:e.target.checked}).catch(()=>roomBox())}),'Only I can draw')]:[]),
      el('p',{textContent:(host()?'If you leave, the session stays open and you can go back in. ':'')+'It is deleted 24 hours after the last person leaves. '+(PUB||me?.team?'Use Save to my plans to keep a plan.':'Use Save file to keep a plan.')}),err,
      el('div',{className:'group'},...(host()?[sure==='end'?b('Yes, end it for everyone',()=>{leaving=ended=true;return manage({end:true}).then(()=>jump(''),e=>{leaving=ended=false;throw e})}):b('End session…',()=>{sure='end';roomBox()})]:[]),
        host()?b('Leave session',()=>jump('')):b('Leave session',()=>{leaving=ended=true;return manage({leave:true}).then(()=>jump(''),e=>{leaving=ended=false;throw e})}),b(fresh?'Start drawing':'Close',()=>d.close())))};
  roomBox();d.onclose=()=>{roomBox=null;d.remove()};document.body.append(d);d.showModal()}
// Set when a session was just started, so its invite link shows at once after the page has moved into it.
const FRESH='coh3-tactics-fresh';
async function startDialog(){let mineNow=[];try{mineNow=(await call('GET','me')).rooms}catch{}
  const d=el('dialog',{className:'room'}),err=el('p',{className:'err',role:'alert'}),code=el('input',{maxLength:12,placeholder:'ABCD-2345','aria-label':'Invite code',autocomplete:'off'}),nick=el('input',{maxLength:20,value:db.name||'','aria-label':'Your name',autocomplete:'nickname'}),fail=e=>{err.textContent=e.status?e.message:'No contact with the server'};
  const start=async p=>{err.textContent='';if(PUB){if(!nick.value.trim()){err.textContent='Type your name first';return nick.focus()}db.name=nick.value.trim();save()}try{const j=await call('POST','rooms',{...(PUB?{name:db.name}:{}),...(p?{plan:{map:p.map,name:p.name,shapes:p.shapes,steps:stepsOf(p),turn:!!p.turn}}:{})});try{sessionStorage.setItem(FRESH,j.id)}catch{}jump('#s='+j.code)}catch(e){fail(e)}};
  const list=el('div'),show=sure=>list.replaceChildren(...mineNow.map(x=>el('div',{className:'person'},`${x.host?'Your session':'Session'} ${pretty(x.code)}`,el('small',{textContent:x.people?x.people+' here':'nobody here'}),
    ...(x.host?[el('button',{className:'btn',textContent:sure===x?'Yes, end it':'End…',title:'Deletes the session and its plans for everyone',onclick:async()=>{if(sure!==x)return show(x);err.textContent='';try{await call('POST',`/s/${x.id}/room`,{end:true});mineNow=mineNow.filter(y=>y!==x);show()}catch(e){fail(e)}}})]:[]),
    el('button',{className:'btn',textContent:'Go back in',onclick:()=>jump('#s='+x.code)}))));show();
  d.append(el('h2',{textContent:'Play with friends'}),el('p',{textContent:'A session is a shared map for up to 6 people. Friends join with a link'+(PUB?' and pick a name':', without an account')+'. They see only the session, not your other plans.'}),
    list,...(PUB?[el('label',{className:'field'},'Your name',nick)]:[]),
    el('div',{className:'group left'},...(plan.shapes.length?[el('button',{className:'btn primary',textContent:'Start with a copy of this plan',onclick:()=>start(plan)})]:[]),el('button',{className:'btn'+(plan.shapes.length?'':' primary'),textContent:'Start empty',onclick:()=>start(null)})),
    el('form',{className:'joinrow',onsubmit:async e=>{e.preventDefault();err.textContent='';if(!code.value.trim())return;if(PUB){if(nick.value.trim()){db.name=nick.value.trim();save()}return jump('#s='+code.value.toUpperCase().replace(/[^A-Z0-9]/g,''))}try{jump('#s='+(await call('POST','join',{code:code.value})).code)}catch(x){fail(x)}}},el('label',{},'Or join with a code ',code),el('button',{className:'btn',textContent:'Join'})),err,
    el('div',{className:'group'},el('button',{className:'btn',textContent:'Close',onclick:()=>d.close()})));
  d.onclose=()=>d.remove();document.body.append(d);d.showModal()}
$('session').onclick=()=>room?roomDialog():startDialog();

$('link').onclick=async()=>{const u=location.href.split('#')[0]+'#p='+await encode();try{await navigator.clipboard.writeText(u);say(u.length>1900?'Link copied, but it is too long for one Discord message':PUB?'Link copied. Whoever opens it gets their own copy to change':'Link copied. It opens this plan for anyone with a login')}catch{prompt('Copy this link',u)}};
async function fromLink(){const h=location.hash;if(!h.startsWith('#p='))return false;history.replaceState(null,'',location.pathname+location.search);
  try{const d=await decode(h.slice(3));open(d.m);const same=mine(d.m).find(p=>look(p.shapes)===look(d.shapes));plan=same||draft(d.m,d.name,d.shapes,d.steps,d.turn);sel=[];save();ui();say('Opened shared plan');list();return true}
  catch{say('That link is damaged or incomplete');return false}}
addEventListener('hashchange',()=>/^#[sv]=/.test(location.hash)?jump(location.hash):fromLink());
new ResizeObserver(()=>map&&(fitted?fit():draw())).observe($('stage'));
addEventListener('beforeunload',e=>{keep();if(!leaving&&(solo()?full:all.some(dirty)))e.preventDefault()});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)sync()});setInterval(()=>{if(!document.hidden)sync()},30000);
// The public version counts visitors per country. Only the time zone is sent.
if(PUB)call('POST','seen',{tz:Intl.DateTimeFormat().resolvedOptions().timeZone}).catch(()=>{});
(async()=>{const[,kind,arg]=/^#([sv])=([\w-]+)$/.exec(location.hash)||[];
  const seen=PUB&&/^\/v\/([a-f0-9]{64})$/.exec(location.pathname);if(seen||kind==='v')return startView(seen?seen[1]:arg);
  if(PUB)$('link').title='Whoever opens this gets their own copy of the plan, which they can change';
  const login=h=>{leaving=true;location.replace('/login.html'+h)};
  // A new guest is asked for a name first.
  const enter=async()=>{try{return await call('POST','join',{code:arg})}catch(e){if(!PUB||e.status!==400)throw e;
    return sheet({title:'Join the session',text:'Pick a name, so the others know who you are.',ok:'Join',fields:[{name:'name',label:'Your name',type:'text',auto:'nickname',value:db.name}],submit:async x=>{const j=await call('POST','join',{code:arg,name:x.name});db.name=x.name.trim().slice(0,20);try{localStorage.setItem(KEY,JSON.stringify(db))}catch{}return j}})}};
  if(kind==='s')try{const j=await enter();if(!j)return jump('');room={id:j.id,code:j.code};DRAFTS+='-'+j.id;document.body.classList.add('room');history.replaceState(null,'','/#s='+j.code)}
    catch(e){if(!e.status)return say('No contact with the server. Reload the page to try again');const w=PUB?{me:1}:await call('GET','me').catch(()=>({}));if(!w.me)return login(location.hash);history.replaceState(null,'','/');setTimeout(()=>say(e.message),600)}
  else if(!PUB){const w=await call('GET','me').catch(()=>null);if(w&&!w.me)return w.rooms[0]?jump('#s='+w.rooms[0].code):login(location.hash)}
  loadLocal();await sync(true);if(ended)return;if(!solo())connect();if(room&&!all.some(p=>p.map===db.last&&p.id)){const p=all.find(p=>p.id);if(p)db.last=p.map}
  if(!await fromLink()&&!map)open(MAPS.find(m=>m.id===db.last)||MAPS.find(m=>m.id==='powderkeg_8p')||MAPS[0]);
  if(room&&sessionStorage.getItem(FRESH)===room.id){sessionStorage.removeItem(FRESH);roomDialog(true)}})();
