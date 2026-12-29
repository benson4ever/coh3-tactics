// The whole site on this computer, at http://localhost:8438. Sign in as a@example.test or b@example.test with local-test-only.
import http from 'node:http';import fs from 'node:fs';import {boot,root} from './kit.mjs';
const s=await boot(8439),T={html:'text/html',js:'text/javascript',css:'text/css',webp:'image/webp',jpg:'image/jpeg'},OPEN=['/login.html','/icons/victory.webp','/login-bg.jpg'];
// The same rules as nginx.conf: no file without a login, except the login page.
http.createServer(async(q,r)=>{if(q.url.startsWith('/api/')){const p=http.request({port:8439,path:q.url,method:q.method,headers:q.headers},x=>{r.writeHead(x.statusCode,x.headers);x.pipe(r)});p.on('error',()=>{r.writeHead(502);r.end()});r.on('close',()=>p.destroy());return q.pipe(p)}
  let f=decodeURIComponent(q.url.split('?')[0]);if(!OPEN.includes(f)&&(await fetch(s.U+'session',{headers:{cookie:q.headers.cookie||''}})).status!==204){if(f!=='/'&&f!=='/index.html'){r.writeHead(401);return r.end()}f='/login.html'}
  if(f==='/')f='/index.html';if(f.includes('..')){r.writeHead(400);return r.end()}
  try{const b=fs.readFileSync(root+'webapp'+f);r.writeHead(200,{'content-type':T[f.split('.').pop()]||'text/plain','cache-control':'no-store'});r.end(b)}catch{r.writeHead(404);r.end()}}).listen(8438,'127.0.0.1',()=>console.log('http://localhost:8438'));
for(const x of['SIGTERM','SIGINT'])process.on(x,()=>{s.stop();process.exit(0)});
