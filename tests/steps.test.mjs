// Step-by-step plans. Run: node tests/steps.test.mjs
import {boot,client,report,circle,START} from './kit.mjs';
const s=await boot(8452),f=client(s.U),ok=report(),inn=async(e,n)=>(await f('POST','password',{email:e,password:START,next:n})).ck;
const K=await inn('a@example.test','longpass-1'),B=await inn('b@example.test','longpass-2'),get=async()=>(await f('GET','plans',null,K)).j.plans.find(p=>p.id==='t1');
const put=(shapes,rev,ck,x={})=>f('PUT','plans/t1',{map:'steppe_8p',name:'T',shapes,rev,...x},ck),step=(op,ck)=>f('PATCH','plans/t1',{step:op},ck),A='stepaaaa',C='stepcccc',D='stepdddd';
let r=await put([circle('karlone1',100,{st:A}),circle('karltwo2',200),circle('karltre3',300,{st:'nosuchstep'})],0,K,{steps:[{id:A,name:' Take\n the middle '}]});
ok('new plan keeps its steps',r.s===200&&r.j.plan.steps[0].name==='Take the middle'&&r.j.plan.shapes[0].st===A,r);ok('a step that does not exist is dropped',!('st'in r.j.plan.shapes[2]));
await Promise.all([step({add:{id:C,after:A}},K),step({add:{id:D,after:A}},B)]);let p=await get();ok('two people adding a step at once both keep theirs',p.steps.length===3&&p.steps[0].id===A,p.steps);
await step({name:{id:C,name:'Flank'}},B);p=await get();ok('naming',p.steps.find(x=>x.id===C).name==='Flank');
r=await put([...p.shapes,circle('brixone1',400,{st:C})],p.rev,B);r=await step({del:C},K);ok("a step another person drew in stays",r.s===403,r);
r=await step({del:A},K);p=await get();ok('deleting a step takes your drawings in it',r.s===200&&!p.shapes.some(x=>x.id==='karlone1')&&p.shapes.length===3&&p.steps.length===2,p);
r=await f('GET','plans/t1/history',null,K);ok('and it is in older versions',r.j.versions[0].shapes.some(x=>x.id==='karlone1')&&r.j.versions[0].steps.length===3,r.j);
ok('deleted step answers clearly',(await step({del:A},K)).s===410);for(const[n,o]of Object.entries({nothing:{},'no id':{add:{}},'same id':{add:{id:D}},'null':null}))ok('refused: '+n,(await step(o,K)).s===400);
for(let i=0;i<12;i++)await step({add:{id:'manysteps'+i}},K);ok('12 steps at most',(await get()).steps.length===12);
r=await f('POST','live',{where:{map:'steppe_8p',plan:'t1',step:D}},K);ok('others can be told which step',r.s===200);ok.end(s);
