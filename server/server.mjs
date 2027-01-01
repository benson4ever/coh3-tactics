// Shared plans and sessions for COH3 Tactics. No dependencies.
// Team plans need a login. A session needs its invite code, and a view-only link shows one plan.
// With PUBLIC=1 there is no team and no login: people keep their plans in their own browser, and anyone can start a session.
import http from 'node:http';import fs from 'node:fs';import {createHash,randomBytes,randomInt,scrypt,timingSafeEqual} from 'node:crypto';import {promisify} from 'node:util';import {createInterface} from 'node:readline';
const PUBLIC=process.env.PUBLIC==='1';
const DATA=process.env.DATA||'/data',FILE=DATA+'/plans.json',LOG=DATA+'/history.jsonl',USERS=DATA+'/users.json',SESS=DATA+'/sessions.json',ROOMS=DATA+'/rooms',SHARES=DATA+'/shares',WEB=process.env.WEB||'/web',VIEWS=DATA+'/views.json';
// Works only until a person has chosen their own password.
const START=PUBLIC?'':fs.readFileSync(process.env.PASSWORD_FILE||'/run/team-password.txt','utf8').trim();if(!PUBLIC&&START.length<8)throw Error('Starting password is too short');
const put=(f,v)=>{fs.writeFileSync(f+'.tmp',JSON.stringify(v),{mode:0o600});fs.renameSync(f+'.tmp',f)};
const load=(f,d)=>fs.existsSync(f)?JSON.parse(fs.readFileSync(f,'utf8')):d;
// users.json: [{id,name,email,hash}]. Remove a hash and restart to let someone start over with the starting password.
const users=load(USERS,[]),sessions=load(SESS,{}),DAYS=90*864e5;
const sha=s=>createHash('sha256').update(s).digest('hex'),kdf=promisify(scrypt);
const same=(a,b)=>timingSafeEqual(createHash('sha256').update(a).digest(),createHash('sha256').update(b).digest());
const seal=async pw=>{const salt=randomBytes(16).toString('hex');return salt+':'+(await kdf(pw,salt,32)).toString('hex')};
const DUMMY=await seal('nobody');
async function right(u,pw){const h=u?.hash||DUMMY,[salt,want]=h.split(':'),ok=same((await kdf(pw,salt,32)).toString('hex'),want);return u?u.hash?ok:same(pw,START):false}
const open=u=>({id:u.id,name:u.name});
let plans=fs.existsSync(FILE)?JSON.parse(fs.readFileSync(FILE,'utf8')):{};
const write=()=>{if(!PUBLIC)put(FILE,plans)};
// Every replaced or deleted version is kept here, so nothing is lost for good.
const log=(what,p,who)=>fs.appendFileSync(LOG,JSON.stringify({at:new Date().toISOString(),what,who,plan:p})+'\n');
// Optional: plans everyone in the team starts with. The file is private and not in the repository.
const GIVEN=new URL('./standard-plans.json',import.meta.url);
if(!PUBLIC&&fs.existsSync(GIVEN))for(const p of JSON.parse(fs.readFileSync(GIVEN,'utf8')))if(!plans[p.id])plans[p.id]={...p,rev:1};
// Drawings from before logins existed get an id and an owner.
const sid=()=>randomBytes(8).toString('hex');
for(const p of Object.values(plans))for(const s of p.shapes)if(!s.id){s.id=sid();s.by=p.std?'brix':null}
write();
/* A space is a set of plans and the people working on them: the team, or one session. Nothing passes between spaces. */
const team={id:'team',plans,ears:new Map(),places:new Map(),save:write};
const spaces=()=>[team,...rooms.values()];
// Everyone in a space with the page open hears about each change at once.
function shout(sp,t){for(const[r,e]of sp.ears){if(e.ok())r.write(t);else{sp.ears.delete(r);r.end()}}} // A signed-out page hears nothing more.
const tell=(sp,o)=>shout(sp,'data: '+JSON.stringify(o)+'\n\n');setInterval(()=>spaces().forEach(sp=>shout(sp,': \n\n')),25000).unref();
const here=(sp,id)=>[...sp.ears.values()].some(e=>e.id===id&&e.ok());
function listen(sp,me,ok,q,r){const ip=ipOf(q),open=spaces().flatMap(x=>[...x.ears.values()]);if(open.length>=(PUBLIC?1500:300)||open.filter(v=>v.ip===ip).length>=20)throw bad(503,'Too many open pages');
  r.writeHead(200,{'content-type':'text/event-stream','cache-control':'no-cache, no-transform','x-accel-buffering':'no'});r.write('retry: 2000\n\n');sp.ears.set(r,{ip,id:me.id,ok});
  for(const[u,w]of sp.places)if(u!==me.id&&here(sp,u))r.write('event: live\ndata: '+JSON.stringify({where:w,by:u})+'\n\n');if(sp.code)crowd(sp);
  r.on('close',()=>{sp.ears.delete(r);if(!here(sp,me.id)){sp.places.delete(me.id);whisper(sp,me,{off:true,where:null})}if(sp.code&&rooms.has(sp.id)){me.seen=Date.now();crowd(sp);sp.save()}})}
// Mouse pointers and pings go straight to the other people and are never stored. So does which map each person has open.
function whisper(sp,me,o){const t='event: live\ndata: '+JSON.stringify({...o,by:me.id})+'\n\n';let n=0;for(const[r,e]of sp.ears)if(e.id!==me.id&&e.ok()){r.write(t);n++}return n}
const beats=new Map();setInterval(()=>beats.clear(),1000).unref();
const pace=(sp,me,kind,max)=>{const k=sp.id+' '+me.id+' '+kind,n=(beats.get(k)||0)+1;beats.set(k,n);if(n>max)throw bad(429,'Too fast')};
function live(sp,b,me){pace(sp,me,'live',60);if(b.off)return whisper(sp,me,{off:true});
  if(b.where){if(!/^[a-z0-9_]{1,60}$/.test(b.where.map))throw bad(400,'Bad map');const w={map:b.where.map,...(Object.hasOwn(sp.plans,b.where.plan)?{plan:b.where.plan,...(STEP.test(b.where.step)?{step:b.where.step}:{})}:{})};sp.places.set(me.id,w);return whisper(sp,me,{where:w})}
  if(!Object.hasOwn(sp.plans,b.plan))throw bad(410,'This plan was deleted');return whisper(sp,me,{plan:b.plan,x:num(b.x,-3000,4000),y:num(b.y,-3000,4000),...(b.ping===true?{ping:true}:{})})}
// The newest 40 older versions of one plan.
async function versions(id){const out=[];if(!fs.existsSync(LOG))return out;
  for await(const l of createInterface({input:fs.createReadStream(LOG),crlfDelay:Infinity})){if(!l.includes('"id":"'+id+'"'))continue;let v;try{v=JSON.parse(l)}catch{continue}
    if(v.plan?.id!==id)continue;out.push({at:v.plan.updated||Date.parse(v.at),by:v.plan.savedBy||null,shapes:v.plan.shapes,steps:v.plan.steps||[]});if(out.length>40)out.shift()}
  return out.reverse()}
// With live drawing there are many small saves, so history keeps a version every 5 minutes, and whenever several drawings are removed at once.
const kept=new Map();function remember(old,s,who,keep){const k=kept.get(old.id),ids=new Set(s.map(x=>x.id)),gone=old.shapes.filter(x=>!ids.has(x.id)).length;
  if(keep||!k||Date.now()-k>3e5||gone>2){log('replaced',old,who);kept.set(old.id,Date.now())}}
const bad=(code,error)=>Object.assign(Error(error),{code});
const num=(v,a,b)=>{if(typeof v!=='number'||!Number.isFinite(v))throw bad(400,'Bad number');return Math.round(Math.min(b,Math.max(a,v))*10)/10};
const col=v=>{if(!/^#[0-9a-f]{6}$/i.test(v))throw bad(400,'Bad colour');return v};
const name=v=>{v=String(v??'').trim().slice(0,40);if(!v)throw bad(400,'Name is missing');return v};
// Which team's side a plan is looked at from. Left out when the map is not turned, so older plans stay as they are.
const turn=v=>v===true?{turn:true}:{};
const STEP={test:v=>typeof v==='string'&&/^[a-z0-9]{6,40}$/.test(v)},label=v=>typeof v==='string'?v.replace(/[\s\p{Cc}]+/gu,' ').trim().slice(0,40):'';
function steps(a){const seen=new Set();if(!Array.isArray(a)||a.length>12)throw bad(400,'Bad steps');return a.map(s=>{if(!STEP.test(s?.id)||seen.has(s.id))throw bad(400,'Bad steps');seen.add(s.id);return{id:s.id,name:label(s.name)}})}
// A drawing whose step is gone shows in every step.
const settle=(a,st)=>{const ids=new Set((st||[]).map(s=>s.id));return a.map(s=>{if(!s.st||ids.has(s.st))return s;const{st,...rest}=s;return rest})};
// One change at a time, so two people changing the steps at once do not undo each other.
function restep(old,op,me){const a=(old.steps||[]).map(s=>({...s})),find=id=>{const i=a.findIndex(s=>s.id===id);if(i<0)throw bad(410,'This step was deleted');return i};
  if(op?.add){if(a.length>=12)throw bad(400,'A plan can have 12 steps');const i=a.findIndex(s=>s.id===op.add.after);a.splice(i<0?a.length:i+1,0,{id:op.add.id,name:label(op.add.name)});return{steps:steps(a)}}
  if(op?.name){a[find(op.name.id)].name=label(op.name.name);return{steps:a}}
  if(op?.del){a.splice(find(op.del),1);if(old.shapes.some(s=>s.st===op.del&&s.by&&s.by!==me))throw bad(403,'Others have drawn in this step, so it cannot be deleted');
    return{steps:a,shapes:old.shapes.filter(s=>s.st!==op.del),rev:old.rev+1,savedBy:me,updated:Date.now()}}
  throw bad(400,'Bad request')}
const icon=v=>{if(!['mg','at','mines'].includes(v))throw bad(400,'Bad icon');return v};
const words=v=>{v=typeof v==='string'?v.replace(/[\s\p{Cc}]+/gu,' ').trim().slice(0,60):'';if(!v)throw bad(400,'Text is missing');return v};
function shapes(a,me){const seen=new Set();if(!Array.isArray(a)||a.length>500)throw bad(400,'Bad drawing');
  a=a.filter(s=>s?.type!=='unit'&&s?.ic!=='bunker'); // Symbols existed only in 1.1.0, the bunker only in 2.2.0. Pages opened back then may still send them.
  return a.map(s=>{const id=/^[a-z0-9]{6,40}$/.test(s?.id)&&!seen.has(s.id)?s.id:sid();seen.add(id);
  const mark=s?.type==='text'||s?.type==='icon';if(!mark&&!['circle','line','arrow','free'].includes(s?.type)||!['solid','dash','two'].includes(s.style)||!Array.isArray(s.pts)||s.pts.length>4000||s.pts.length<(mark||s.type==='circle'?1:2)||mark&&s.pts.length>(s.ic==='mg'||s.ic==='at'?2:1))throw bad(400,'Bad shape');
  const more=s.type==='text'?{txt:words(s.txt)}:s.type==='icon'?{ic:icon(s.ic)}:{};
  return{type:s.type,c:col(s.c),c2:col(s.c2??s.c),w:num(s.w,1,30),style:s.style,r:num(s.r??0,0,3000),pts:s.pts.map(p=>[num(p?.[0],-3000,4000),num(p?.[1],-3000,4000)]),...more,...(STEP.test(s.st)?{st:s.st}:{}),id,by:me}})}
// Only the owner can change or remove a drawing. Whatever was sent, everyone else's stay as they were.
function guard(old,sent,me){const lock=new Map(old.shapes.filter(s=>s.by&&s.by!==me).map(s=>[s.id,s])),got=new Set(sent.map(s=>s.id));
  return[...[...lock.values()].filter(s=>!got.has(s.id)),...sent.map(s=>lock.get(s.id)||s)]}
const fails=new Map();setInterval(()=>fails.clear(),6e5).unref();
const ipOf=q=>String(q.headers['x-forwarded-for']||q.socket.remoteAddress).split(',').pop().trim();
const COOKIE='__Host-coh3',GUEST='__Host-coh3-guest',VIEW='__Host-coh3-view',token=(q,name=COOKIE)=>new RegExp('(?:^|; )'+name+'=([a-f0-9]{64})').exec(q.headers.cookie||'')?.[1];
function who(q){const t=token(q),s=t&&sessions[sha(t)];return s&&s.exp>Date.now()?users.find(u=>u.id===s.u):undefined}
function auth(q){const u=who(q);if(!u)throw bad(401,'Sign in first');return u}
// Lax, so a link clicked in Discord finds you signed in. Changes always need a JSON request from this site itself.
const cookie=(t,age,name=COOKIE)=>`${name}=${t}; Path=/; Max-Age=${age}; HttpOnly; Secure; SameSite=Lax`;
function start(u){const t=randomBytes(32).toString('hex');for(const k in sessions)if(sessions[k].exp<Date.now())delete sessions[k];sessions[sha(t)]={u:u.id,exp:Date.now()+DAYS};put(SESS,sessions);return cookie(t,DAYS/1000)}
async function check(q,b){const email=String(b.email??'').trim().toLowerCase(),pw=String(b.password??'').slice(0,200),keys=[['ip '+ipOf(q),12],['mail '+email.slice(0,100),30]];
  for(const[k,max]of keys)if((fails.get(k)||0)>=max)throw bad(429,'Too many wrong passwords. Try again in 10 minutes');
  // Counted before the check, so many guesses at once do not slip through.
  for(const[k]of keys)fails.set(k,(fails.get(k)||0)+1);const u=users.find(u=>u.email===email);
  if(!await right(u,pw))throw bad(401,'Wrong email or password');for(const[k]of keys)fails.set(k,Math.max(0,(fails.get(k)||0)-1));return u}
async function account(q,what){const b=await body(q);
  if(what==='logout'){const t=token(q);if(t){delete sessions[sha(t)];put(SESS,sessions)}return[{me:null},cookie('',0)]}
  const u=await check(q,b);if(what==='login')return u.hash?[{me:open(u)},start(u)]:[{change:true}];
  const next=String(b.next??'');if(next.length<8||next.length>200)throw bad(400,'Use at least 8 characters');
  if(next===START||next===b.password)throw bad(400,'Choose a new password, not the old one');
  u.hash=await seal(next);put(USERS,users);for(const k in sessions)if(sessions[k].u===u.id)delete sessions[k];return[{me:open(u)},start(u)]}
async function body(q){let n=0;const c=[];for await(const b of q){n+=b.length;if(n>1e6)throw bad(413,'Plan is too large');c.push(b)}try{const v=JSON.parse(Buffer.concat(c));if(v&&typeof v==='object')return v}catch{}throw bad(400,'Bad request')}

/* ---------- sessions ----------
   Up to 6 people share a session. Whoever has the invite code can join without an account. A session is deleted 24 hours after the last person leaves.
   members: [{id,name,h (colour),seen, u (team member) or k (hash of the guest cookie), left, out (removed by the host)}] */
const SEATS=6,DAY=864e5,rooms=new Map();
const ABC='ABCDEFGHJKMNPQRSTUVWXYZ23456789',newCode=()=>{let c;do c=Array.from({length:8},()=>ABC[randomInt(ABC.length)]).join('');while([...rooms.values()].some(x=>x.code===c));return c};
const furnish=x=>Object.assign(x,{ears:new Map(),places:new Map(),save:()=>keepRoom(x)});
// One file per session, written at most every 2 seconds.
fs.mkdirSync(ROOMS,{recursive:true});const roomFile=id=>`${ROOMS}/${id}.json`;
const changed=new Set(),saveRooms=()=>{for(const x of changed)if(rooms.get(x.id)===x){const{ears,places,save,...o}=x;put(roomFile(x.id),o)}changed.clear()};
let roomT=0;function keepRoom(x){changed.add(x);roomT||=setTimeout(()=>{roomT=0;saveRooms()},2000)}
for(const f of fs.readdirSync(ROOMS))if(f.endsWith('.json')){const x=load(`${ROOMS}/${f}`);rooms.set(x.id,furnish(x))}
// Up to 1.3.1 all sessions were in one file.
if(fs.existsSync(ROOMS+'.json')){for(const x of load(ROOMS+'.json',[]))if(!rooms.has(x.id)){rooms.set(x.id,furnish(x));changed.add(x)}saveRooms();fs.renameSync(ROOMS+'.json',ROOMS+'.old')}
// How often one address may do something in an hour.
const quotas=new Map();setInterval(()=>quotas.clear(),36e5).unref();
const quota=(q,kind,max)=>{const k=kind+' '+ipOf(q),n=(quotas.get(k)||0)+1;quotas.set(k,n);if(n>max)throw bad(429,'That is a lot for one hour. Try again later')};
const seated=(x,m)=>!m.out&&!m.left&&(m.seen>Date.now()-6e5||here(x,m.id));
const guestKey=q=>{const t=token(q,GUEST);return t&&sha(t)};
function memberOf(x,q){const u=who(q),k=guestKey(q),a=x.members.filter(m=>!m.out);return u&&a.find(m=>m.u===u.id)||k&&a.find(m=>m.k===k)||null}
const seat=(x,m)=>{if(!(m&&seated(x,m))&&x.members.filter(o=>o!==m&&seated(x,o)).length>=SEATS)throw bad(403,'This session is full. It has room for 6 people')};
// Everyone who was ever in it, so drawings keep their names.
const state=x=>({code:x.code,host:x.host,locked:x.locked,users:x.members.map(m=>({id:m.id,name:m.name,h:m.h,here:here(x,m.id),gone:!seated(x,m)}))});
const crowd=x=>shout(x,'event: room\ndata: '+JSON.stringify(state(x))+'\n\n');
function enter(x,q){const m=x&&memberOf(x,q);if(!m||m.left)throw bad(401,'This session has ended, or you are not in it');seat(x,m);m.seen=Date.now();return m}
function sit(x,m){seat(x,m);const taken=new Set(x.members.filter(o=>o!==m&&seated(x,o)).map(o=>o.h));if(m.h===undefined||taken.has(m.h)){m.h=0;while(taken.has(m.h))m.h++}m.seen=Date.now();delete m.left;if(!x.members.includes(m))x.members.push(m);x.save();crowd(x);return m}
const guestName=v=>{const n=label(v).slice(0,20).trim();if(!n)throw bad(400,'Choose a name');return n},guestToken=q=>token(q,GUEST)||randomBytes(32).toString('hex');
const guest=(n,t)=>({id:'g'+randomBytes(5).toString('hex'),name:n,k:sha(t)});
const hosted=(x,m)=>{const h=x.members.find(o=>o.id===x.host);return m.u?h.u===m.u:h.k===m.k};
/* ---------- visitor count of the public version ----------
   Totals per day: people by country, sessions, friends joining, view-only links. No addresses are stored. To count someone once a day,
   a scrambled form of their address is held in memory until midnight UTC. The country comes from the time zone the browser reports. */
const STATS=DATA+'/stats.json',stats=PUBLIC?load(STATS,{}):{},ZONES=new Map();if(PUBLIC)for(const[c,l]of Object.entries(JSON.parse(fs.readFileSync(new URL('./zones.json',import.meta.url),'utf8'))))for(const z of l.split(' '))ZONES.set(z,c);
let statT=0,met=new Set(),metDay='',salt='';const saveStats=()=>{if(statT){clearTimeout(statT);statT=0;put(STATS,stats)}};
function today(){const d=new Date().toISOString().slice(0,10);if(d!==metDay){metDay=d;met=new Set();salt=randomBytes(16).toString('hex')}statT||=setTimeout(saveStats,3000);return stats[d]||={visitors:0,countries:{},sessions:0,joined:0,links:0}}
setInterval(()=>{if(new Date().toISOString().slice(0,10)!==metDay){met=new Set();metDay=salt=''}},6e4).unref();
const tally=k=>{if(PUBLIC)today()[k]++};
function greet(q,b){quota(q,'seen',120);const d=today(),k=sha(salt+ipOf(q)+' '+(q.headers['user-agent']||''));if(met.has(k)||met.size>=200000)return{};met.add(k);d.visitors++;const c=ZONES.get(b.tz)||'unknown';d.countries[c]=(d.countries[c]||0)+1;return{}}
function newRoom(q,b){const u=who(q);if(!u&&!PUBLIC)throw bad(401,'Sign in first');const t=u?null:guestToken(q),me=u?{id:u.id,name:u.name,u:u.id}:guest(guestName(b.name),t);
  if([...rooms.values()].filter(x=>hosted(x,me)).length>=3)throw bad(400,'You already have 3 sessions. End one first');if(rooms.size>=(PUBLIC?200:20))throw bad(507,'Too many sessions right now. Try again later');quota(q,'room',PUBLIC?10:60);
  const x=furnish({id:randomBytes(16).toString('hex'),code:newCode(),host:me.id,locked:false,made:Date.now(),plans:{},members:[]});
  if(b.plan){const st=steps(b.plan.steps??[]),id=sid();x.plans[id]={id,map:mapId(b.plan.map),name:name(b.plan.name),...turn(b.plan.turn),star:false,std:false,savedBy:me.id,steps:st,shapes:settle(shapes(b.plan.shapes,me.id),st),rev:1,updated:Date.now()}}
  rooms.set(x.id,x);sit(x,me);tally('sessions');return[{id:x.id,code:x.code},t&&cookie(t,30*DAY/1000,GUEST)]}
function join(q,b){const k='join '+ipOf(q);if((fails.get(k)||0)>=15)throw bad(429,'Too many wrong codes. Try again in 10 minutes');
  const code=String(b.code??'').toUpperCase().replace(/[^A-Z0-9]/g,''),x=[...rooms.values()].find(x=>x.code===code);if(!x){fails.set(k,(fails.get(k)||0)+1);throw bad(404,'No session has that code. It may have ended, or the host changed the code')}
  const old=memberOf(x,q);if(old){sit(x,old);return[{id:x.id,code:x.code}]}
  if(x.members.length>=60)throw bad(403,'Too many people have been in this session. Ask for a new one');const u=who(q);if(u){sit(x,{id:u.id,name:u.name,u:u.id});return[{id:x.id,code:x.code}]}
  const n=guestName(b.name);let nm=n;for(let i=2;x.members.some(m=>m.name.toLowerCase()===nm.toLowerCase());i++)nm=n+' '+i;
  const t=guestToken(q);sit(x,guest(nm,t));tally('joined');return[{id:x.id,code:x.code},cookie(t,30*DAY/1000,GUEST)]}
function endRoom(x,why){shout(x,'event: over\ndata: '+JSON.stringify({why})+'\n\n');rooms.delete(x.id);for(const r of x.ears.keys())r.end();x.ears.clear();dropViews(v=>v.space===x.id);fs.rmSync(roomFile(x.id),{force:true})}
function manage(x,b,me){if(b.leave){me.left=true;me.seen=0;for(const[r,e]of x.ears)if(e.id===me.id){x.ears.delete(r);r.end()}x.places.delete(me.id);whisper(x,me,{off:true,where:null});crowd(x);x.save();return{}}
  if(me.id!==x.host)throw bad(403,'Only the host can do that');
  if(b.end){endRoom(x,'ended');return{}}
  if('lock'in b)x.locked=b.lock===true;
  else if(b.renew)x.code=newCode();
  else if(b.remove){const m=x.members.find(m=>m.id===b.remove&&!m.out);if(!m||m===me)throw bad(400,'That person is not here');
    for(const[r,e]of x.ears)if(e.id===m.id){r.write('event: over\ndata: {"why":"removed"}\n\n');x.ears.delete(r);r.end()}
    m.out=true;x.places.delete(m.id);whisper(x,m,{off:true,where:null});x.code=newCode(); // The old code would let them straight back in.
    if(b.wipe)for(const[id,p]of Object.entries(x.plans))if(p.shapes.some(s=>s.by===m.id)){x.plans[id]={...p,shapes:p.shapes.filter(s=>s.by!==m.id),rev:p.rev+1,savedBy:me.id,updated:Date.now()};tell(x,{plan:x.plans[id]})}}
  else throw bad(400,'Bad request');
  x.save();crowd(x);return{room:state(x)}}
setInterval(()=>{for(const x of rooms.values())if(!x.ears.size&&Math.max(x.made,...x.members.map(m=>m.seen))<Date.now()-DAY)endRoom(x,'ended')},+process.env.SWEEP||6e4).unref();

/* ---------- shared plans of the public version ----------
   A plan lives in its owner's browser. A view-only link keeps a copy here: one file each, named after a hash of the link.
   The owner's browser holds a second key, needed to update it or take it away. Files nobody opens for 90 days are deleted. */
const held=new Map(),HEX=/^[a-f0-9]{64}$/,shareFile=t=>`${SHARES}/${sha(t)}.json`;let heldSize=0;
const hold=(f,n)=>{heldSize+=n-(held.get(f)||0);if(n)held.set(f,n);else held.delete(f)};
if(PUBLIC){fs.mkdirSync(SHARES,{recursive:true});for(const f of fs.readdirSync(SHARES))if(f.endsWith('.json'))hold(`${SHARES}/${f}`,fs.statSync(`${SHARES}/${f}`).size)}
function shared(t){if(!PUBLIC||typeof t!=='string'||!HEX.test(t))return null;const f=shareFile(t);return held.has(f)?load(f,null):null}
function share(q,b){let t=b.token,key=b.key,fresh=false;
  if(t!==undefined){const o=shared(t);if(!o||typeof key!=='string'||!same(o.key,sha(key)))throw bad(404,'This link no longer exists');pace({id:'share'},{id:sha(t)},'save',5);if(b.off===true){hold(shareFile(t),0);fs.rmSync(shareFile(t),{force:true});return{token:null}}}
  else{quota(q,'share',30);if(held.size>=50000)throw bad(507,'Too many links right now. Try again later');t=randomBytes(32).toString('hex');key=randomBytes(32).toString('hex');fresh=true}
  const p=b.plan||{},st=steps(p.steps??[]),o={key:sha(key),map:mapId(p.map),name:name(p.name),...turn(p.turn),steps:st,shapes:settle(shapes(p.shapes,null),st)},n=JSON.stringify(o).length;
  if(n>5e5)throw bad(413,'This plan is too large to share');if(heldSize+n>2e9)throw bad(507,'Too many links right now. Try again later');put(shareFile(t),o);hold(shareFile(t),n);if(fresh)tally('links');return{token:t,key}}
const opened=t=>{const f=shareFile(t);try{if(Date.now()-fs.statSync(f).mtimeMs>DAY)fs.utimesSync(f,new Date(),new Date())}catch{}};
if(PUBLIC)setInterval(()=>{for(const f of held.keys())try{if(Date.now()-fs.statSync(f).mtimeMs>90*DAY){fs.rmSync(f);hold(f,0)}}catch{hold(f,0)}},+process.env.SWEEP||36e5).unref();
// The page behind such a link names the plan and its map, so Discord can show what it is.
const NAMES=new Map();if(PUBLIC){const t=fs.readFileSync(WEB+'/maps.js','utf8');for(const m of JSON.parse(t.slice(t.indexOf('['),t.lastIndexOf(']')+1)))NAMES.set(m.id,m.name)}
const esc=v=>String(v).replace(/[&<>"']/g,c=>`&#${c.charCodeAt(0)};`);
function page(q,r,t){const p=t?seen(t):null,at='https://'+(/^[a-z0-9.:-]{1,100}$/i.test(q.headers.host||'')?q.headers.host:'localhost'),map=p&&NAMES.get(p.map);
  const tag=(k,v)=>`<meta property="og:${k}" content="${esc(v)}">`,head=[tag('site_name','COH3 Tactics'),tag('type','website'),tag('title',map?`${p.name} – ${map}`:'COH3 Tactics'),tag('description',map?`A tactic for ${map} in Company of Heroes 3. Open it to see the drawings${p.steps?.length?' step by step':''}.`:'Draw and share tactics on Company of Heroes 3 maps.'),tag('image',`${at}/maps/${map?p.map:'steppe_8p'}.webp`),'<meta name="twitter:card" content="summary_large_image">','<meta name="robots" content="noindex">'].join('');
  r.writeHead(200,{'content-type':'text/html; charset=utf-8','cache-control':'no-store'});r.end(fs.readFileSync(WEB+'/index.html','utf8').replace('</head>',()=>head+'</head>'))}

/* ---------- view-only links ----------
   views.json: {token: {space, plan}}. The link shows one plan as it is now, without names, and nothing else. */
const views=load(VIEWS,{}),dropViews=f=>{let n=0;for(const t in views)if(f(views[t])){delete views[t];n++}if(n)put(VIEWS,views)};
function seen(t){const v=typeof t==='string'&&Object.hasOwn(views,t)?views[t]:null,sp=v&&(v.space==='team'?team:rooms.get(v.space));return sp&&Object.hasOwn(sp.plans,v.plan)?sp.plans[v.plan]:shared(t)}
function viewLink(sp,id,b){let t=Object.keys(views).find(t=>views[t].space===sp.id&&views[t].plan===id)||null;
  if(b.on===true&&!t){if(Object.keys(views).length>=5000)throw bad(507,'Too many links');t=randomBytes(32).toString('hex');views[t]={space:sp.id,plan:id};put(VIEWS,views)}
  if(b.on===false&&t){dropViews(v=>v.space===sp.id&&v.plan===id);t=null}return{token:t}}
function view(q,b){const k='view '+ipOf(q),p=seen(b.token);if((fails.get(k)||0)>=30)throw bad(429,'Try again in 10 minutes');if(!p){fails.set(k,(fails.get(k)||0)+1);throw bad(404,'This link has been turned off, or the plan was deleted')}
  const o={map:p.map,name:p.name,...turn(p.turn),steps:p.steps||[],shapes:p.shapes.map(({by,...s})=>s)},tag=sha(JSON.stringify(o)).slice(0,16);if(PUBLIC&&HEX.test(b.token))opened(b.token);return b.tag===tag?[{same:true}]:[{...o,tag},!PUBLIC&&cookie(b.token,DAY/1000,VIEW)]}
// Asked before any file is served: people of the team, of a session, and those with a view-only link.
const guestIn=q=>{const k=guestKey(q);return!!k&&[...rooms.values()].some(x=>x.members.some(m=>m.k===k&&!m.out&&!m.left))};
const allowed=q=>!!who(q)||guestIn(q)||!!seen(token(q,VIEW));
const about=q=>{const u=who(q),k=guestKey(q),out=[];for(const x of rooms.values()){const m=x.members.find(m=>!m.out&&!m.left&&(u?m.u===u.id:k&&m.k===k));if(m)out.push({id:x.id,code:x.code,host:x.host===m.id,people:x.members.filter(m=>here(x,m.id)).length})}
  return{me:u?open(u):null,rooms:out,...(PUBLIC?{public:true}:{})}};

const mapId=v=>{if(typeof v!=='string'||!/^[a-z0-9_]{1,60}$/.test(v))throw bad(400,'Bad map');return v};
// Reading and changing plans works the same for the team and in a session.
async function plansApi(sp,me,path,q){const room=sp!==team,plans=sp.plans;
  const h=/^\/([a-z0-9-]{1,60})\/(history|view)$/.exec(path);
  if(h){if(!Object.hasOwn(plans,h[1]))throw bad(410,'This plan was deleted');if(h[2]==='view'&&q.method==='POST')return viewLink(sp,h[1],await body(q));if(h[2]==='history'&&q.method==='GET'&&!room)return{versions:await versions(h[1])};throw bad(404,'Not found')}
  const m=/^\/([a-z0-9-]{1,60})$/.exec(path);if(!m)throw bad(404,'Not found');
  const id=m[1],b=q.method==='DELETE'?null:await body(q);if(room)pace(sp,me,'save',30);
  if(room&&(rooms.get(sp.id)!==sp||me.out))throw bad(401,'This session has ended, or you are not in it'); // It can end while the plan is being sent.
  if(room&&sp.locked&&me.id!==sp.host)throw bad(403,'The host has locked drawing');
  const old=Object.hasOwn(plans,id)?plans[id]:null,note=(...a)=>{if(!room)remember(...a)};
  if(q.method==='PUT'){const map=mapId(b.map);let s=shapes(b.shapes,me.id);const st=old?old.steps||[]:steps(b.steps??[]);if(old)s=guard(old,s,me.id);s=settle(s,st);
    if(room&&Object.values(plans).reduce((n,p)=>n+(p.id===id?0:JSON.stringify(p.shapes).length),JSON.stringify(s).length)>(PUBLIC?1e6:2e6))throw bad(507,'This session is full of drawings. Delete a plan first');
    if(old){if(b.rev!==old.rev)throw Object.assign(bad(409,'Someone else saved this plan first'),{plan:old});note(old,s,me.id,b.keep===true);plans[id]={...old,shapes:s,savedBy:me.id,rev:old.rev+1,updated:Date.now()}}
    else{if(b.rev)throw bad(410,'This plan was deleted');if(Object.keys(plans).length>=(room?40:3000))throw bad(507,'Too many plans');plans[id]={id,map,name:name(b.name),...turn(b.turn),star:false,std:false,savedBy:me.id,steps:st,shapes:s,rev:1,updated:Date.now()}}}
  else if(!old)throw bad(410,'This plan was deleted');
  else if(q.method==='PATCH'){const c={};if('star'in b)c.star=b.star===true;if('name'in b)c.name=name(b.name);if('turn'in b)c.turn=b.turn===true;if('step'in b){Object.assign(c,restep(old,b.step,me.id));if(c.shapes)note(old,c.shapes,me.id,true)}plans[id]={...old,...c}}
  else if(q.method==='DELETE'){if(old.std)throw bad(403,'Standard plans cannot be deleted');if(old.shapes.some(s=>s.by&&s.by!==me.id))throw bad(403,'Others have drawn on this plan, so it cannot be deleted');if(!room)log('deleted',old,me.id);delete plans[id];dropViews(v=>v.space===sp.id&&v.plan===id)}
  else throw bad(405,'Not allowed');
  sp.save();tell(sp,plans[id]?{plan:plans[id]}:{gone:id});return{plan:plans[id]||null}}

http.createServer(async(q,r)=>{const send=(c,o,ck)=>{r.writeHead(c,{...(ck?{'set-cookie':ck}:{}),'content-type':'application/json','cache-control':'no-store','x-content-type-options':'nosniff'});r.end(JSON.stringify(o))};
  try{let u=q.url.split('?')[0];
    if(u==='/api/session'){if(!allowed(q))throw bad(401,'Sign in first');r.writeHead(204);return r.end()} // Asked by nginx before it serves any file.
    const vp=PUBLIC&&q.method==='GET'&&/^\/(?:v\/([a-f0-9]{64}))?$/.exec(u);if(vp)return page(q,r,vp[1]);
    if(u==='/api/me'&&q.method==='GET')return send(200,about(q));
    if(q.method!=='GET'&&!/^application\/json/.test(q.headers['content-type']||''))throw bad(415,'Bad request');
    const ac=/^\/api\/(login|password|logout)$/.exec(u);if(ac&&q.method==='POST'&&!PUBLIC)return send(200,...await account(q,ac[1]));
    if(u==='/api/join'&&q.method==='POST')return send(200,...join(q,await body(q)));
    if(u==='/api/view'&&q.method==='POST')return send(200,...view(q,await body(q)));
    if(u==='/api/rooms'&&q.method==='POST')return send(200,...newRoom(q,await body(q)));
    if(u==='/api/seen'&&q.method==='POST'&&PUBLIC)return send(200,greet(q,await body(q)));
    if(u==='/api/share'&&q.method==='POST'&&PUBLIC)return send(200,share(q,await body(q)));
    // Everything below belongs to one space, and me is who you are there.
    if(PUBLIC&&!u.startsWith('/api/s/'))throw bad(404,'Not found');
    const at=/^\/api\/s\/([a-f0-9]{32})(\/.*)$/.exec(u),sp=at?rooms.get(at[1]):team,me=at?enter(sp,q):auth(q);if(at)u='/api'+at[2];
    if(u==='/api/plans'&&q.method==='GET')return send(200,at?{plans:Object.values(sp.plans),...state(sp),me:{id:me.id,name:me.name,team:!!me.u}}:{plans:Object.values(plans),users:users.map(open),me:{...open(me),email:me.email}});
    if(u==='/api/events'&&q.method==='GET'){const k=sha(token(q)||'');return listen(sp,me,at?()=>rooms.get(sp.id)===sp&&!me.out&&!me.left:()=>sessions[k]?.exp>Date.now(),q,r)}
    if(u==='/api/live'&&q.method==='POST')return send(200,{n:live(sp,await body(q),me)});
    if(u==='/api/room'&&q.method==='POST'&&at)return send(200,manage(sp,await body(q),me));
    if(u.startsWith('/api/plans/'))return send(200,await plansApi(sp,me,u.slice(10),q));
    throw bad(404,'Not found')}
  catch(e){if(!e.code||typeof e.code!=='number'){console.error(e);return send(500,{error:'Server error'})}send(e.code,{error:e.message,...(e.plan?{plan:e.plan}:{})})}
}).listen(process.env.PORT||8080,()=>console.log('ready',Object.keys(plans).length,'plans'));
for(const x of['SIGTERM','SIGINT'])process.on(x,()=>{saveRooms();saveStats();process.exit(0)});
