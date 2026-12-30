// Starts the real server on this computer with made-up people and an empty data folder.
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {spawn} from 'node:child_process';
export const START='local-test-only',root=new URL('../',import.meta.url).pathname.replaceAll('%20',' ');
export async function boot(port,env={}){const DATA=fs.mkdtempSync(path.join(os.tmpdir(),'coh3-'));fs.writeFileSync(DATA+'/pw',START);
  fs.writeFileSync(DATA+'/users.json',JSON.stringify([{id:'karl',name:'Karl',email:'a@example.test'},{id:'brix',name:'Brix',email:'b@example.test'}]));
  const up=()=>new Promise((ok,no)=>{const c=spawn(process.execPath,[root+'server/server.mjs'],{env:{...process.env,DATA,PASSWORD_FILE:DATA+'/pw',PORT:port,...env},stdio:['ignore','pipe','inherit']});c.stdout.once('data',()=>ok(c));c.once('exit',x=>no(Error('server stopped '+x)))});
  let c=await up();return{DATA,U:`http://127.0.0.1:${port}/api/`,stop:()=>c.kill(),restart:async between=>{const gone=new Promise(r=>c.once('exit',r));c.kill();await gone;between?.();c=await up()}}}
export const wait=ms=>new Promise(r=>setTimeout(r,ms));
export function client(U){return async(m,p,b,ck,ip='1.1.1.1')=>{const r=await fetch(U+p,{method:m,headers:{'content-type':'application/json','x-forwarded-for':ip,...(ck?{cookie:ck}:{})},body:b&&JSON.stringify(b)});
  return{s:r.status,j:await r.json().catch(()=>({})),ck:r.headers.get('set-cookie')?.split(';')[0],raw:r.headers.get('set-cookie')}}}
export async function ear(U,ck,at='events'){const c=new AbortController(),r=await fetch(U+at,{headers:{cookie:ck},signal:c.signal}),o={s:r.status,t:'',stop:()=>c.abort()};(async()=>{try{for await(const b of r.body)o.t+=Buffer.from(b)}catch{}})();return o}
export function report(){let bad=0,n=0;const ok=(t,c,x)=>{n++;if(!c)bad++;console.log(c?'PASS':'FAIL',t,c?'':JSON.stringify(x)?.slice(0,600))};ok.end=s=>{console.log(bad?`${bad} of ${n} FAILED`:`all ${n} passed`);s.stop();process.exit(bad?1:0)};return ok}
export const circle=(id,x,o={})=>({type:'circle',c:'#ffffff',c2:'#ffffff',w:4,style:'solid',r:50,pts:[[x,x]],id,...o});
// The page as the public version gets it: marked as public.
export function publicWeb(){const d=fs.mkdtempSync(path.join(os.tmpdir(),'coh3-web-'));fs.copyFileSync(root+'webapp/maps.js',d+'/maps.js');fs.writeFileSync(d+'/index.html',fs.readFileSync(root+'webapp/index.html','utf8').replace('<html lang="en">','<html lang="en" class="public">'));return d}
