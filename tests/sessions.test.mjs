// Sessions with invite codes, and view-only links. Run: node tests/sessions.test.mjs
import fs from 'node:fs';import {boot,client,ear,wait,report,circle,START} from './kit.mjs';
const s=await boot(8453),f=client(s.U),ok=report(),inn=async(e,n)=>(await f('POST','password',{email:e,password:START,next:n})).ck;
const K=await inn('a@example.test','longpass-1'),B=await inn('b@example.test','longpass-2'),text=JSON.stringify;
await f('PUT','plans/secret1',{map:'steppe_8p',name:'Team secret',shapes:[circle('karlone1',100)],rev:0},K);
ok('starting a session needs a login',(await f('POST','rooms',{})).s===401);
let r=await f('POST','rooms',{plan:{map:'steppe_8p',name:'Shared',steps:[{id:'stepaaaa',name:'One'}],shapes:[circle('seed0001',100,{by:'brix',st:'stepaaaa'})]}},K);const {id,code}=r.j,R=`s/${id}/`;
ok('session started, code is 8 easy characters',r.s===200&&/^[A-HJ-NP-Z2-9]{8}$/.test(code),r);
ok('no way in without joining',(await f('GET',R+'plans')).s===401&&(await f('GET',R+'plans',null,B)).s===401&&(await ear(s.U,'',R+'events')).s===401&&(await f('GET','session')).s===401);
ok('wrong code',(await f('POST','join',{code:'AAAAAAAA',name:'X'},null,'7.0.0.1')).s===404);r=await f('POST','join',{code},null,'2.0.0.1');ok('a guest needs a name',r.s===400&&!r.ck);
r=await f('POST','join',{code:code.slice(0,4).toLowerCase()+'-'+code.slice(4),name:'  Anna\n'},null,'2.0.0.1');const A=r.ck;ok('guest joins, code may be typed loosely',r.s===200&&r.j.id===id&&/HttpOnly; Secure; SameSite=Lax/.test(r.raw),r);
r=await f('GET',R+'plans',null,A);const anna=r.j.me.id;ok('guest sees only the session plans',r.j.plans.length===1&&r.j.plans[0].name==='Shared'&&r.j.plans[0].shapes[0].by==='karl'&&!/secret|example\.test|"k"|"u"/.test(text(r.j)),r.j);
ok('guest gets no team plans, live or history',(await f('GET','plans',null,A)).s===401&&(await ear(s.U,A)).s===401&&(await f('POST','live',{off:true},A)).s===401&&(await f('GET','plans/secret1/history',null,A)).s===401&&(await f('PUT','plans/x',{map:'steppe_8p',name:'x',shapes:[],rev:0},A)).s===401);
ok('guest cannot start sessions',(await f('POST','rooms',{},A)).s===401);ok('guest may load the page files',(await f('GET','session',null,A)).s===204);
const pid=r.j.plans[0].id,ek=await ear(s.U,K,R+'events'),ea=await ear(s.U,A,R+'events'),team=await ear(s.U,K);
r=await f('PUT',R+'plans/'+pid,{map:'steppe_8p',shapes:[circle('anna0001',200)],rev:1},A);ok("guest draws, host's drawing stays",r.j.plan.shapes.length===2&&r.j.plan.shapes.find(x=>x.id==='anna0001').by===anna,r);
await f('POST',R+'live',{plan:pid,x:5,y:6,ping:true},A);await wait(80);ok('host sees drawing and ping live',ek.t.includes('anna0001')&&ek.t.includes('"ping":true,"by":"'+anna)&&/"name":"Anna"/.test(ek.t),ek.t.slice(-300));
ok('nothing from the session reaches the team',!/anna|ping|Shared/.test(team.t),team.t);await f('POST','live',{plan:'secret1',x:1,y:1},K);await f('PUT','plans/secret2',{map:'steppe_8p',name:'Team two',shapes:[],rev:0},K);await wait(80);ok('nothing from the team reaches the session',!/secret|Team/.test(ea.t+ek.t));
ok('a team plan cannot be reached through a session',(await f('POST',R+'plans/secret1/view',{on:true},A)).s===410&&(await f('PATCH',R+'plans/secret1',{name:'x'},A)).s===410&&(await f('GET',R+'plans/'+pid+'/history',null,A)).s===404);
// seats
r=await f('POST','join',{code},B);ok('team member joins as themselves',r.s===200&&(await f('GET',R+'plans',null,B)).j.me.id==='brix');
const more=await Promise.all([1,2,3,4].map(i=>f('POST','join',{code,name:'anna'},null,'2.0.1.'+i)));ok('six at most, even all at once',more.filter(x=>x.s===200).length===3&&more.filter(x=>x.s===403).length===1,more.map(x=>x.s));
r=await f('GET',R+'plans',null,K);ok('same names get a number, everyone has an own colour',r.j.users.length===6&&new Set(r.j.users.map(u=>u.name.toLowerCase())).size===6&&new Set(r.j.users.map(u=>u.h)).size===6,r.j.users);
ok('rejoining does not take a second seat',(await f('POST','join',{code,name:'Other'},A)).s===200&&(await f('GET',R+'plans',null,A)).j.users.length===6);
const G=more.filter(x=>x.s===200).map(x=>x.ck);await f('POST',R+'room',{leave:true},G[0]);ok('leaving frees the seat',(await f('GET',R+'plans',null,G[0])).s===401&&(await f('GET','session',null,G[0])).s===401);r=await f('POST','join',{code,name:'Seven'},null,'2.0.2.1');ok('and the next person gets it',r.s===200);ok('now full again for the one who left',(await f('POST','join',{code},G[0])).s===403);
// host tools
for(const b of[{lock:true},{end:true},{remove:'karl'},{renew:true}])ok('only the host: '+Object.keys(b)[0],(await f('POST',R+'room',b,A)).s===403);
await f('POST',R+'room',{lock:true},K);const rev=(await f('GET',R+'plans',null,K)).j.plans[0].rev;ok('locked: guests cannot draw, rename or delete',(await f('PUT',R+'plans/'+pid,{map:'steppe_8p',shapes:[],rev},A)).s===403&&(await f('PATCH',R+'plans/'+pid,{name:'x'},A)).s===403&&(await f('DELETE',R+'plans/'+pid,null,A)).s===403);
ok('locked: the host can',(await f('PUT',R+'plans/'+pid,{map:'steppe_8p',shapes:[circle('seed0001',110)],rev},K)).s===200);await f('POST',R+'room',{lock:false},K);
r=await f('POST',R+'room',{remove:anna,wipe:true},K);await wait(80);const code2=r.j.room.code;ok('removed: told, out, drawings gone, code changed',/event: over\ndata: \{"why":"removed"\}/.test(ea.t)&&(await f('GET',R+'plans',null,A)).s===401&&code2!==code&&!text((await f('GET',R+'plans',null,K)).j.plans).includes('anna0001')&&(await f('POST','join',{code,name:'Anna'},A,'2.0.0.9')).s===404,r);
const guess=await Promise.all(Array.from({length:40},(_,i)=>f('POST','join',{code:'GUESS'+i,name:'x'},null,'8.8.8.8')));ok('guessing codes is limited',guess.filter(x=>x.s===404).length<=15&&guess.at(-1).s===429);
const big={map:'steppe_8p',name:'Big',rev:0,shapes:Array.from({length:30},(_,i)=>({...circle('big'+String(i).padStart(5,'0'),1),type:'free',pts:Array.from({length:1500},(_,j)=>[j+.5,j+.5])}))};
const fills=[];for(const n of['aa','bb','cc','dd'])fills.push((await f('PUT',R+'plans/'+n,big,K)).s);ok('a session cannot grow without end',fills.includes(507)||fills.includes(413),fills);
// view-only links
r=await f('POST','plans/secret1/view',{},K);ok('no link until asked for',r.j.token===null);const v=(await f('POST','plans/secret1/view',{on:true},K)).j.token;ok('same link next time',(await f('POST','plans/secret1/view',{on:true},B)).j.token===v&&v.length===64);
r=await f('POST','view',{token:v});const V=r.ck,tag=r.j.tag;ok('link shows the plan without names',r.s===200&&r.j.name==='Team secret'&&r.j.shapes.length===1&&!/"by"|karl"/.test(text(r.j)),r);
ok('viewer gets the page files and nothing else',(await f('GET','session',null,V)).s===204&&(await f('GET','plans',null,V)).s===401&&(await f('PUT','plans/secret1',{map:'steppe_8p',shapes:[],rev:1},V)).s===401&&(await f('GET',R+'plans',null,V)).s===401);
ok('unchanged plans are not sent again',(await f('POST','view',{token:v,tag})).j.same===true);await f('PATCH','plans/secret1',{name:'Renamed'},K);ok('changes show',(await f('POST','view',{token:v,tag})).j.name==='Renamed');
const w=(await f('POST',R+'plans/'+pid+'/view',{on:true},K)).j.token;ok('works for session plans too',(await f('POST','view',{token:w})).s===200);
await f('POST','plans/secret1/view',{on:false},K);ok('turned off: dead at once',(await f('POST','view',{token:v})).s===404&&(await f('GET','session',null,V)).s===401);
for(const t of['__proto__','constructor',null,{a:1}])ok('odd token '+text(t),(await f('POST','view',{token:t})).s===404);
// restart, end
r=await f('GET','me',null,K);ok('host finds the way back',r.j.rooms[0].code===code2&&r.j.rooms[0].host,r.j);await s.restart();ok('a session survives a restart',(await f('GET',R+'plans',null,K)).j.plans?.length>=1);
await wait(2300);const file=fs.readdirSync(s.DATA+'/rooms').map(n=>fs.readFileSync(s.DATA+'/rooms/'+n,'utf8')).join();ok('no guest cookies in the file',!file.includes(G[1].split('=')[1]));
const e2=await ear(s.U,K,R+'events');await f('POST',R+'room',{end:true},K);await wait(80);ok('ended for everyone, link too',/"why":"ended"/.test(e2.t)&&(await f('GET',R+'plans',null,K)).s===401&&(await f('POST','view',{token:w})).s===404&&(await f('POST','join',{code:code2},B)).s===404&&(await f('GET','plans',null,K)).j.plans.some(p=>p.id==='secret1'));
s.stop();await wait(300);
// 24 hours: age the file and start again
const t=await boot(8454,{SWEEP:'100'}),g=client(t.U),H=(await g('POST','password',{email:'a@example.test',password:START,next:'longpass-1'})).ck;const ids=[];for(let i=0;i<2;i++)ids.push((await g('POST','rooms',{},H)).j.id);await wait(300);
const old=h=>Date.now()-h*36e5;await t.restart(()=>{const F=t.DATA+'/rooms/',all=ids.map(i=>JSON.parse(fs.readFileSync(F+i+'.json','utf8')));all.forEach((x,i)=>{x.made=old(30);x.members[0].seen=old(i?23:25);fs.rmSync(F+x.id+'.json')});
  fs.writeFileSync(t.DATA+'/rooms.json',JSON.stringify(all))}); // Also shows that the single file of 1.3.1 is taken over.
await wait(400);
r=await g('GET','me',null,H);ok('gone after 24 hours alone, kept before that',r.j.rooms.length===1&&(await g('GET',`s/${ids[1]}/plans`,null,H)).s===200&&(await g('GET',`s/${ids[0]}/plans`,null,H)).s===401,r.j);ok.end(t);
