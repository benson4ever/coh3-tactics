// Logins, ownership, live messages, and what kinds of drawing are accepted. Run: node tests/plans.test.mjs
import {boot,client,ear,wait,report,circle,START} from './kit.mjs';
const s=await boot(8451),f=client(s.U),ok=report(),inn=async(e,n)=>(await f('POST','password',{email:e,password:START,next:n})).ck;
let r=await f('GET','plans');ok('nothing without a login',r.s===401);
r=await f('POST','login',{email:'a@example.test',password:START});ok('first login only asks for a new password',r.j.change&&!r.ck);
const K=await inn('a@example.test','longpass-1'),B=await inn('b@example.test','longpass-2');ok('both signed in',K&&B);
ok('starting password dead afterwards',(await f('POST','login',{email:'a@example.test',password:START})).s===401);
const get=async()=>(await f('GET','plans',null,K)).j.plans.find(p=>p.id==='t1'),put=(shapes,rev,ck,x={})=>f('PUT','plans/t1',{map:'steppe_8p',name:'T',shapes,rev,...x},ck);
await put([circle('brixone1',100),circle('brixtwo2',200)],0,B);await put([circle('karlone1',300)],1,K);let p=await get();
ok("cannot delete another's drawings",p.shapes.length===3);
await put([circle('brixone1',999,{by:'karl'}),circle('karlone1',310),circle('fakebrix',5,{by:'brix'})],2,K);p=await get();
ok("cannot move or take over another's drawing",p.shapes.find(s=>s.id==='brixone1').pts[0][0]===100&&p.shapes.find(s=>s.id==='brixone1').by==='brix');
ok('drawing in another name becomes yours',p.shapes.find(s=>s.id==='fakebrix').by==='karl');ok('plan others drew on stays',(await f('DELETE','plans/t1',null,K)).s===403);
const text=(o={})=>circle('text0001',50,{type:'text',txt:'  Hold\n here ',r:0,...o});
r=await f('PUT','plans/t2',{map:'steppe_8p',name:'M',shapes:[text()],rev:0},K);ok('text is kept and tidied',r.s===200&&r.j.plan.shapes[0].txt==='Hold here',r);
for(const[n,x]of Object.entries({'empty text':text({txt:' '}),'text that is not text':text({txt:{a:1}}),'text in two places':text({pts:[[1,1],[2,2]]}),'unknown type':circle('x0000001',1,{type:'evil'})}))ok('refused: '+n,(await f('PUT','plans/t9',{map:'steppe_8p',name:'M',shapes:[x],rev:0},K)).s===400);
r=await f('PUT','plans/t3',{map:'steppe_8p',name:'M',shapes:[text({txt:'x'.repeat(500)})],rev:0},K);ok('long text is cut',r.j.plan.shapes[0].txt.length===60);
const eb=await ear(s.U,B),ek=await ear(s.U,K);r=await f('POST','live',{plan:'t1',x:1,y:2,ping:true,by:'brix'},K);await wait(80);ok('ping arrives with the real sender',/"ping":true,"by":"karl"/.test(eb.t)&&!ek.t.includes('ping'),eb.t);
eb.stop();await wait(80);ok('leaving is told',/"off":true,.*"by":"brix"/.test(ek.t));ek.stop();
const rs=await Promise.all(Array.from({length:30},()=>f('POST','login',{email:'a@example.test',password:'guess'},null,'9.9.9.9')));ok('password guessing is limited',rs.filter(x=>x.s===401).length<=12&&rs.some(x=>x.s===429));
// 2.2.0: empty plans and icons
const E1=await ear(s.U,B);r=await f('PUT','plans/empty1',{map:'steppe_8p',name:'Empty',shapes:[],steps:[],rev:0},K);await wait(80);ok('an empty plan can be saved and the other sees it',r.s===200&&E1.t.includes('"empty1"'),r);
ok('pointers work in it',(await f('POST','live',{plan:'empty1',x:1,y:2},K)).j.n===1);E1.stop();
const ic=(id,k)=>circle(id,100,{type:'icon',ic:k});r=await f('PUT','plans/empty1',{map:'steppe_8p',name:'Empty',shapes:['mg','at','mines','bunker'].map((k,i)=>({...ic('icontest'+i,k),...(i<2?{pts:[[1,2],[3,4]]}:{})})),steps:[],rev:1},K);ok('icons are kept with their aim, the old bunker is dropped',r.s===200&&r.j.plan.shapes.map(x=>x.ic).join()==='mg,at,mines'&&r.j.plan.shapes[0].pts.length===2,r);
ok('mines have one point',(await f('PUT','plans/empty1',{map:'steppe_8p',name:'Empty',shapes:[{...ic('icontest9','mines'),pts:[[1,2],[3,4]]}],steps:[],rev:2},K)).s===400);
for(const k of['tank','__proto__',null,{a:1}])ok('unknown icon refused: '+JSON.stringify(k),(await f('PUT','plans/empty1',{map:'steppe_8p',name:'Empty',shapes:[ic('icontest9',k)],steps:[],rev:2},K)).s===400);
// 2.4.0: your side
const E2=await ear(s.U,B),b4=(await f('GET','plans',null,K)).j.plans.find(p=>p.id==='empty1');ok('a plan is not turned at first',!('turn'in b4));
r=await f('PATCH','plans/empty1',{turn:true},B);await wait(80);ok('the other person can turn it, and everyone is told',r.s===200&&r.j.plan.turn===true&&E2.t.includes('"turn":true'),r);E2.stop();
ok('turning changes no drawing, number or date',JSON.stringify({...r.j.plan,turn:undefined})===JSON.stringify(b4));
r=await f('PUT','plans/empty1',{map:'steppe_8p',name:'Empty',shapes:b4.shapes,steps:[],rev:b4.rev},K);ok('drawing keeps the side',r.s===200&&r.j.plan.turn===true,r);
r=await f('PUT','plans/turned1',{map:'steppe_8p',name:'T2',shapes:[],steps:[],turn:true,rev:0},K);ok('a new plan can start turned',r.j.plan.turn===true);
r=await f('PATCH','plans/turned1',{turn:'x'},K);ok('anything else means not turned',r.j.plan.turn===false);
ok.end(s);
