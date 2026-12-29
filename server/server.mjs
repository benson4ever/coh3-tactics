// Shared plans for COH3 Tactics. No dependencies. Everything needs a login.
import http from 'node:http';import fs from 'node:fs';import {createHash,randomBytes,scrypt,timingSafeEqual} from 'node:crypto';import {promisify} from 'node:util';import {createInterface} from 'node:readline';
const DATA=process.env.DATA||'/data',FILE=DATA+'/plans.json',LOG=DATA+'/history.jsonl',USERS=DATA+'/users.json',SESS=DATA+'/sessions.json';
// Works only until a person has chosen their own password.
const START=fs.readFileSync(process.env.PASSWORD_FILE||'/run/team-password.txt','utf8').trim();if(START.length<8)throw Error('Starting password is too short');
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
const write=()=>put(FILE,plans);
// Every replaced or deleted version is kept here, so nothing is lost for good.
const log=(what,p,who)=>fs.appendFileSync(LOG,JSON.stringify({at:new Date().toISOString(),what,who,plan:p})+'\n');
for(const p of JSON.parse(fs.readFileSync(new URL('./standard-plans.json',import.meta.url),'utf8')))if(!plans[p.id])plans[p.id]={...p,rev:1};
// Drawings from before logins existed get an id and an owner.
const sid=()=>randomBytes(8).toString('hex');
for(const p of Object.values(plans))for(const s of p.shapes)if(!s.id){s.id=sid();s.by=p.std?'brix':null}
write();
// Everyone with the page open hears about each change at once.
const ears=new Map();const shout=t=>{for(const[r,e]of ears){const s=sessions[e.k];if(s&&s.exp>Date.now())r.write(t);else{ears.delete(r);r.end()}}}; // A signed-out page hears nothing more.
const tell=o=>shout('data: '+JSON.stringify(o)+'\n\n');setInterval(()=>shout(': \n\n'),25000).unref();
function listen(q,r){const ip=ipOf(q);if(ears.size>=300||[...ears.values()].filter(v=>v.ip===ip).length>=20)throw bad(503,'Too many open pages');
  r.writeHead(200,{'content-type':'text/event-stream','cache-control':'no-cache, no-transform','x-accel-buffering':'no'});r.write('retry: 2000\n\n');const me=auth(q),here=u=>[...ears.values()].some(e=>sessions[e.k]?.u===u);ears.set(r,{ip,k:sha(token(q))});for(const[u,w]of places)if(u!==me.id&&here(u))r.write('event: live\ndata: '+JSON.stringify({where:w,by:u})+'\n\n');r.on('close',()=>{ears.delete(r);if(!here(me.id)){places.delete(me.id);whisper(me,{off:true,where:null})}})}
// Mouse pointers and pings go straight to the other people and are never stored.
const places=new Map(); // Which map each person has open. Kept in memory only.
function whisper(me,o){const t='event: live\ndata: '+JSON.stringify({...o,by:me.id})+'\n\n';let n=0;for(const[r,e]of ears){const s=sessions[e.k];if(s&&s.exp>Date.now()&&s.u!==me.id){r.write(t);n++}}return n}
const beats=new Map();setInterval(()=>beats.clear(),1000).unref();
function live(b,me){const n=(beats.get(me.id)||0)+1;beats.set(me.id,n);if(n>60)throw bad(429,'Too fast');if(b.off)return whisper(me,{off:true});
  if(b.where){if(!/^[a-z0-9_]{1,60}$/.test(b.where.map))throw bad(400,'Bad map');const w={map:b.where.map,...(Object.hasOwn(plans,b.where.plan)?{plan:b.where.plan,...(STEP.test(b.where.step)?{step:b.where.step}:{})}:{})};places.set(me.id,w);return whisper(me,{where:w})}
  if(!Object.hasOwn(plans,b.plan))throw bad(410,'This plan was deleted');return whisper(me,{plan:b.plan,x:num(b.x,-3000,4000),y:num(b.y,-3000,4000),...(b.ping===true?{ping:true}:{})})}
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
const words=v=>{v=typeof v==='string'?v.replace(/[\s\p{Cc}]+/gu,' ').trim().slice(0,60):'';if(!v)throw bad(400,'Text is missing');return v};
function shapes(a,me){const seen=new Set();if(!Array.isArray(a)||a.length>500)throw bad(400,'Bad drawing');
  a=a.filter(s=>s?.type!=='unit'); // Symbols existed only in 1.1.0. Pages opened back then may still send them.
  return a.map(s=>{const id=/^[a-z0-9]{6,40}$/.test(s?.id)&&!seen.has(s.id)?s.id:sid();seen.add(id);
  const mark=s?.type==='text';if(!mark&&!['circle','line','arrow','free'].includes(s?.type)||!['solid','dash','two'].includes(s.style)||!Array.isArray(s.pts)||s.pts.length>4000||s.pts.length<(mark||s.type==='circle'?1:2)||mark&&s.pts.length>1)throw bad(400,'Bad shape');
  const more=s.type==='text'?{txt:words(s.txt)}:{};
  return{type:s.type,c:col(s.c),c2:col(s.c2??s.c),w:num(s.w,1,30),style:s.style,r:num(s.r??0,0,3000),pts:s.pts.map(p=>[num(p?.[0],-3000,4000),num(p?.[1],-3000,4000)]),...more,...(STEP.test(s.st)?{st:s.st}:{}),id,by:me}})}
// Only the owner can change or remove a drawing. Whatever was sent, everyone else's stay as they were.
function guard(old,sent,me){const lock=new Map(old.shapes.filter(s=>s.by&&s.by!==me).map(s=>[s.id,s])),got=new Set(sent.map(s=>s.id));
  return[...[...lock.values()].filter(s=>!got.has(s.id)),...sent.map(s=>lock.get(s.id)||s)]}
const fails=new Map();setInterval(()=>fails.clear(),6e5).unref();
const ipOf=q=>String(q.headers['x-forwarded-for']||q.socket.remoteAddress).split(',').pop().trim();
const COOKIE='__Host-coh3',token=q=>new RegExp('(?:^|; )'+COOKIE+'=([a-f0-9]{64})').exec(q.headers.cookie||'')?.[1];
function who(q){const t=token(q),s=t&&sessions[sha(t)];return s&&s.exp>Date.now()?users.find(u=>u.id===s.u):undefined}
function auth(q){const u=who(q);if(!u)throw bad(401,'Sign in first');return u}
const cookie=(t,age)=>`${COOKIE}=${t}; Path=/; Max-Age=${age}; HttpOnly; Secure; SameSite=Strict`;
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
http.createServer(async(q,r)=>{const send=(c,o,ck)=>{r.writeHead(c,{...(ck?{'set-cookie':ck}:{}),'content-type':'application/json','cache-control':'no-store','x-content-type-options':'nosniff'});r.end(JSON.stringify(o))};
  try{const u=q.url.split('?')[0];
    if(u==='/api/plans'&&q.method==='GET'){const u=auth(q);return send(200,{plans:Object.values(plans),users:users.map(open),me:{...open(u),email:u.email}})}
    if(u==='/api/session'){auth(q);r.writeHead(204);return r.end()} // Asked by nginx before it serves any file.
    if(q.method!=='GET'&&!/^application\/json/.test(q.headers['content-type']||''))throw bad(415,'Bad request');
    const ac=/^\/api\/(login|password|logout)$/.exec(u);if(ac&&q.method==='POST')return send(200,...await account(q,ac[1]));
    if(u==='/api/events'&&q.method==='GET'){auth(q);return listen(q,r)}
    if(u==='/api/live'&&q.method==='POST'){const me=auth(q);return send(200,{n:live(await body(q),me)})}
    const h=/^\/api\/plans\/([a-z0-9-]{1,60})\/history$/.exec(u);if(h&&q.method==='GET'){auth(q);if(!Object.hasOwn(plans,h[1]))throw bad(410,'This plan was deleted');return send(200,{versions:await versions(h[1])})}
    const m=/^\/api\/plans\/([a-z0-9-]{1,60})$/.exec(u);if(!m)throw bad(404,'Not found');const me=auth(q);
    const id=m[1],b=q.method==='DELETE'?null:await body(q),old=Object.hasOwn(plans,id)?plans[id]:null;
    if(q.method==='PUT'){if(!/^[a-z0-9_]{1,60}$/.test(b.map))throw bad(400,'Bad map');let s=shapes(b.shapes,me.id);const st=old?old.steps||[]:steps(b.steps??[]);if(old)s=guard(old,s,me.id);s=settle(s,st);
      if(old){if(b.rev!==old.rev)return send(409,{error:'Someone else saved this plan first',plan:old});remember(old,s,me.id,b.keep===true);plans[id]={...old,shapes:s,savedBy:me.id,rev:old.rev+1,updated:Date.now()}}
      else{if(b.rev)throw bad(410,'This plan was deleted');if(Object.keys(plans).length>=3000)throw bad(507,'Too many plans');plans[id]={id,map:b.map,name:name(b.name),star:false,std:false,savedBy:me.id,steps:st,shapes:s,rev:1,updated:Date.now()}}}
    else if(!old)throw bad(410,'This plan was deleted');
    else if(q.method==='PATCH'){const c={};if('star'in b)c.star=b.star===true;if('name'in b)c.name=name(b.name);if('step'in b){Object.assign(c,restep(old,b.step,me.id));if(c.shapes)remember(old,c.shapes,me.id,true)}plans[id]={...old,...c}}
    else if(q.method==='DELETE'){if(old.std)throw bad(403,'Standard plans cannot be deleted');if(old.shapes.some(s=>s.by&&s.by!==me.id))throw bad(403,'Others have drawn on this plan, so it cannot be deleted');log('deleted',old,me.id);delete plans[id]}
    else throw bad(405,'Not allowed');
    write();send(200,{plan:plans[id]||null});tell(plans[id]?{plan:plans[id]}:{gone:id})}
  catch(e){if(!e.code||typeof e.code!=='number'){console.error(e);return send(500,{error:'Server error'})}send(e.code,{error:e.message})}
}).listen(process.env.PORT||8080,()=>console.log('ready',Object.keys(plans).length,'plans'));
for(const s of['SIGTERM','SIGINT'])process.on(s,()=>process.exit(0));
