// Makes the pictures in docs/screenshots with made-up players. Needs Google Chrome. Run: node tests/screenshots.mjs
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {spawn} from 'node:child_process';import {root,wait,client,ear} from './kit.mjs';
const OUT=root+'docs/screenshots/',O='http://localhost:8448',f=client(O+'/api/'),kids=[],dir=fs.mkdtempSync(path.join(os.tmpdir(),'coh3-chrome-'));
const stop=c=>{for(const k of kids)k.kill();setTimeout(()=>{fs.rmSync(dir,{recursive:true,force:true});process.exit(c)},800)};
process.on('uncaughtException',e=>{console.log(e);stop(1)});process.on('unhandledRejection',e=>{console.log(e);stop(1)});
const site=spawn(process.execPath,[root+'tests/dev.mjs','public'],{stdio:['ignore','pipe','inherit']});kids.push(site);await new Promise(r=>site.stdout.once('data',r));
const chrome=spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',['--headless=new','--remote-debugging-port=0','--no-first-run','--no-proxy-server','--hide-scrollbars','--user-data-dir='+dir,'about:blank'],{stdio:['ignore','ignore','pipe']});kids.push(chrome);
const port=await new Promise(r=>{let t='';chrome.stderr.on('data',d=>{const m=/127\.0\.0\.1:(\d+)/.exec(t+=d);if(m)r(m[1])})});
async function tab(url,w,h,mobile=false){const t=await(await fetch(`http://127.0.0.1:${port}/json/new?about:blank`,{method:'PUT'})).json(),ws=new WebSocket(t.webSocketDebuggerUrl);await new Promise(r=>ws.onopen=r);let n=0;const wf=new Map();ws.onmessage=e=>{const m=JSON.parse(e.data);wf.get(m.id)?.(m)};
  const cmd=(method,params={})=>new Promise((ok,no)=>{const id=++n;wf.set(id,m=>m.error?no(Error(m.error.message)):ok(m.result));ws.send(JSON.stringify({id,method,params}))});
  await cmd('Emulation.setDeviceMetricsOverride',{width:w,height:h,deviceScaleFactor:2,mobile});await cmd('Page.enable');await cmd('Page.navigate',{url});await wait(1800);
  return{js:async x=>{const r=await cmd('Runtime.evaluate',{expression:`(async()=>{${x}})()`,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description);return r.result.value},
    shot:async(name,clip)=>{await cmd('Page.bringToFront');const r=await cmd('Page.captureScreenshot',{format:'jpeg',quality:90,...(clip?{clip:{...clip,scale:1}}:{})});fs.writeFileSync(OUT+name+'.jpg',Buffer.from(r.data,'base64'));console.log(name)}}}
const Y='#ffd91a',G='#3fd02f',B='#2f7bff',T='#1fe0d0',R='#f0261e',W='#ffffff';let k=0;
const s=(type,c,pts,o={})=>({type,c,c2:W,w:6,style:'solid',r:0,pts,id:'demo'+String(++k).padStart(5,'0'),...o});
const ring=(c,x,y,r,o)=>s('circle',c,[[x,y]],{r,...o}),arrow=(c,a,b,o)=>s('arrow',c,[a,b],o),text=(c,x,y,txt,o)=>s('text',c,[[x,y]],{txt,w:3,...o});
const st=a=>o=>({...o,st:a}),one=st('stepone1'),two=st('steptwo2'),three=st('stepthree3');
const mine={Bob:[arrow(Y,[215,905],[635,805]),ring(Y,696,783,62),text(Y,588,848,'Hold the bridge')],
  Bill:[arrow(G,[150,815],[440,535]),ring(G,501,489,66),text(G,658,446,'Hold the middle')],
  Kurt:[arrow(B,[125,745],[330,470]),ring(B,390,400,82,{style:'dash'}),text(B,362,520,'Fuel first')],
  Steven:[arrow(T,[100,650],[275,285]),ring(T,325,222,66),s('icon',T,[[330,225],[500,215]],{ic:'mg'})]};
const enemy=[s('icon',R,[[850,470],[735,560]],{ic:'at'}),...[[770,655],[787,668],[804,681]].map(p=>s('icon',R,[p],{ic:'mines',w:9})),arrow(R,[870,200],[600,250],{style:'dash'}),arrow(R,[880,330],[760,690],{style:'dash'})];
// Bob plans alone: a plan in steps.
const P=await tab(O,1600,960),load=(name,steps,shapes)=>`document.querySelectorAll('dialog').forEach(d=>d.close());plan=draft(MAPS.find(m=>m.id==='powderkeg_8p'),${JSON.stringify(name)},${JSON.stringify(shapes)},${JSON.stringify(steps)});sel=[];all=[plan];db.hint=true;save();ui();list();$('msg').textContent=''`;
const steps=[{id:'stepone1',name:'Opening caps'},{id:'steptwo2',name:'Take the middle'},{id:'stepthree3',name:'Push the bridge'}];
await P.js(load('Fuel first, then push',steps,[...[ring(Y,366,895,38),ring(G,356,417,38),ring(B,144,386,38),ring(T,257,136,38),arrow(Y,[205,910],[320,898]),arrow(G,[140,800],[335,455]),arrow(B,[90,650],[135,430]),arrow(T,[105,650],[240,180])].map(one),
  ...[arrow(G,[370,455],[462,480]),arrow(B,[185,385],[375,405]),ring(W,480,452,105,{style:'two',c:G,c2:B}),text(W,655,318,'Both squads together',{w:4}),arrow(R,[880,320],[600,470],{style:'dash'})].map(two),...[arrow(Y,[540,530],[665,730]),ring(Y,696,783,62)].map(three)]));
await P.js(`goStep('steptwo2')`);await wait(700);await P.shot('steps');
const token=await P.js(`$('vlink').click();await new Promise(r=>setTimeout(r,300));[...document.querySelectorAll('dialog button')].find(b=>b.textContent==='Make link').click();await new Promise(r=>setTimeout(r,700));document.querySelector('dialog').close();return plan.share.token`);
const V=await tab(O+'/v/'+token,390,700,true);await V.js(`goStep('steptwo2')`);await wait(700);await V.shot('view-only-phone');
await P.js(load('Start from B',[],[arrow(B,[885,335],[735,712]),ring(B,696,783,66),text(B,690,690,'Take the bridge'),arrow(Y,[865,205],[565,455]),ring(Y,501,489,66),text(Y,500,400,'Hold the middle'),s('icon',Y,[[440,520],[290,610]],{ic:'mg'}),arrow(R,[150,815],[350,620],{style:'dash'}),arrow(R,[250,900],[590,820],{style:'dash'})]));await P.js(`await pickSpot(1);turnTo(45);$('msg').textContent=''`);await wait(700);await P.shot('side');await P.js(`turnTo(0);save();await pickSpot(0)`);
// Then a session with the others.
await P.js(load('4v4 opening',[],[...mine.Bob,...enemy]));
await P.js(`$('session').click();await new Promise(r=>setTimeout(r,400));document.querySelector('dialog .field input').value='Bob';[...document.querySelectorAll('dialog button')].find(b=>b.textContent==='Start with a copy of this plan').click()`);await wait(2500);
const code=await P.js('return room.code'),id=await P.js('return room.id');
const J=await tab('http://127.0.0.1:8448/#s='+code,1000,640);await J.js(`document.querySelector('dialog input').value='Steven'`);await wait(300);await J.shot('join',{x:290,y:176,width:420,height:288});
const cookies={};for(const n of['Bill','Kurt','Steven']){const ck=cookies[n]=(await f('POST','join',{code,name:n},null,'9.0.0.'+n.length+k++)).ck,at=`s/${id}/`;await ear(O+'/api/',ck,at+'events');
  const p=(await f('GET',at+'plans',null,ck)).j.plans[0];const r=await f('PUT',at+'plans/'+p.id,{map:p.map,name:p.name,steps:[],shapes:[...p.shapes,...mine[n]],rev:p.rev},ck);if(r.s!==200)throw Error(JSON.stringify(r));await f('POST',at+'live',{where:{map:p.map,plan:p.id}},ck);cookies.plan=p.id}
await wait(800);const tidy=`all=all.filter(p=>p.id);ui();$('msg').textContent=''`;await P.js(tidy);await wait(300);await P.shot('invite');
await P.js(`[...document.querySelectorAll('dialog button')].find(b=>b.textContent==='Start drawing').click()`);
const live=(n,x,y,o)=>f('POST',`s/${id}/live`,{plan:cookies.plan,x,y,...o},cookies[n]);await wait(5500);
await live('Bill',560,560);await live('Kurt',215,470);await live('Steven',215,330);await wait(900);await live('Bill',810,590,{ping:true});await live('Bill',560,600);await wait(1150);await P.js(`$('msg').textContent='';if(plan.shapes.length!==18)throw Error('drawings: '+plan.shapes.length)`);await P.shot('session');
stop(0);
