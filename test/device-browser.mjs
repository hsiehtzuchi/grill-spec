// Synthetic origins and keys. Use the local headless Chromium shell, never a
// personal browser profile. No real network or macOS Keychain access.
import {chromium} from '../.local/bin/node_modules/playwright/index.mjs';
import {makeDevice,devicePort} from '../src/channel.mjs';
import {handshake} from '../tools/device.mjs';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import assert from 'node:assert/strict';

const root=path.resolve(import.meta.dirname,'..');
const home=fs.mkdtempSync(path.join(root,'.local/device-browser-'));
const cache=path.join(os.homedir(),'Library/Caches/ms-playwright');
const executable=process.env.GRILL_CHROMIUM || fs.readdirSync(cache).filter(d=>d.startsWith('chromium_headless_shell-'))
  .sort((a,b)=>a.localeCompare(b,'en',{numeric:true})).map(d=>path.join(cache,d,'chrome-headless-shell-mac-arm64/chrome-headless-shell'))
  .findLast(p=>fs.existsSync(p));
assert.ok(executable,'Missing Playwright Chromium Headless Shell');
const origin='http://127.0.0.1:49878',host=await makeDevice();
let known,calls=0;
try{
 for(let round=0;round<2;round++){
  const context=await chromium.launchPersistentContext(path.join(home,'profile'),{
    executablePath:path.join(import.meta.dirname,'webkit-headless.sh'),headless:true,
    env:{GRILL_PORT:'',GRILL_WEBKIT_BIN:executable,HOME:home,TMPDIR:home,PATH:'/usr/bin:/bin',LANG:'en_US.UTF-8'},
    serviceWorkers:'block',timeout:25000
  });
  try{
   const page=context.pages()[0]??await context.newPage();
   const unexpected=[];
   await page.route('**/*',async route=>{
     const u=new URL(route.request().url());
     if(u.href===origin+'/')return route.fulfill({body:'<html><body>offline</body></html>',contentType:'text/html'});
     if(u.href===origin+'/channel.mjs')return route.fulfill({body:fs.readFileSync(path.join(root,'src/channel.mjs')),contentType:'text/javascript'});
     if(u.href===origin+'/assets/grill-spec-host.json')return route.fulfill({json:{point:host.point}});
     if(u.href==='http://127.0.0.1:'+devicePort+'/connect'){
       const headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'content-type','Access-Control-Allow-Methods':'POST'};
       if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers});
       const data=await handshake(host,route.request().postDataBuffer(),id=>{
         if(!known)known=id;
         assert.equal(known,id);
         calls++;
         return {code:'a'.repeat(32),account:'b'.repeat(64)};
       });
       return route.fulfill({body:Buffer.from(data),headers,contentType:'application/octet-stream'});
     }
     if(u.pathname!=='/favicon.ico')unexpected.push(u.pathname);
     return route.abort();
   });
   for(let i=0;i<2;i++){
     await page.goto(origin);
     assert.ok(await page.evaluate(async()=>{
       const {connectDevice}=await import('/channel.mjs');
       const result=await connectDevice(new AbortController().signal);
       const stored=await new Promise((resolve,reject)=>{
         const open=indexedDB.open('grill-spec-device-v1');
         open.onsuccess=()=>{
           const r=open.result.transaction('identity').objectStore('identity').get('desktop');
           r.onsuccess=()=>{resolve(r.result);open.result.close()};
           r.onerror=()=>reject(r.error);
         };
         open.onerror=()=>reject(open.error);
       });
       return !!result.account && !stored.secret.extractable && !localStorage.length;
     }));
   }
   assert.deepEqual(unexpected,[]);
  }finally{await context.close()}
 }
 assert.equal(calls,4);
 console.log('PASS Chromium：兩次啟動與重載均為相同裝置，私鑰不可匯出，無模型呼叫。');
}finally{fs.rmSync(home,{recursive:true,force:true})}
