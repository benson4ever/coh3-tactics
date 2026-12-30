// The whole site on this computer, at http://localhost:8438. Sign in as a@example.test or b@example.test with local-test-only.
// With the word public after it: the public version, at http://localhost:8448, without a login.
import http from 'node:http';import fs from 'node:fs';import {boot,root,publicWeb} from './kit.mjs';
const PUB=process.argv[2]==='public',AT=PUB?8448:8438,s=await boot(AT+1,PUB?{PUBLIC:'1',WEB:publicWeb()}:{}),T={html:'text/html',js:'text/javascript',css:'text/css',webp:'image/webp',jpg:'image/jpeg'},OPEN=['/login.html','/icons/victory.webp','/login-bg.jpg'];
// The same rules as nginx.conf: no file without a login, except the login page.
const CSP=PUB?{'content-security-policy':/Content-Security-Policy "([^"]+)/.exec(fs.readFileSync(root+'server/nginx.public.conf','utf8'))[1]}:{};
http.createServer(async(q,r)=>{if(q.url.startsWith('/api/')||PUB&&/^\/(v\/.*)?$/.test(q.url)){const p=http.request({port:AT+1,path:q.url,method:q.method,headers:q.headers},x=>{r.writeHead(x.statusCode,{...x.headers,...CSP});x.pipe(r)});p.on('error',()=>{r.writeHead(502);r.end()});r.on('close',()=>p.destroy());return q.pipe(p)}
  let f=decodeURIComponent(q.url.split('?')[0]);if(!PUB&&!OPEN.includes(f)&&(await fetch(s.U+'session',{headers:{cookie:q.headers.cookie||''}})).status!==204){if(f!=='/'&&f!=='/index.html'){r.writeHead(401);return r.end()}f='/login.html'}
  if(f==='/')f='/index.html';if(f.includes('..')){r.writeHead(400);return r.end()}
  try{const b=fs.readFileSync(root+'webapp'+f);r.writeHead(200,{'content-type':T[f.split('.').pop()]||'text/plain','cache-control':'no-store',...CSP});r.end(b)}catch{r.writeHead(404);r.end()}}).listen(AT,'127.0.0.1',()=>console.log('http://localhost:'+AT));
for(const x of['SIGTERM','SIGINT'])process.on(x,()=>{s.stop();process.exit(0)});
