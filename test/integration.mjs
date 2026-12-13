import {once} from 'node:events';
import {pairing,unseal,seal,devicePort,makeDevice} from '../src/channel.mjs';
import {handshake} from '../tools/device.mjs';
import {serverOptions} from '../src/runtime.mjs';
import * as config from './nightly-server.mjs';
const {bin}=config;
const switchTest=process.argv.includes('--switch');
import {browserFor} from './browser.mjs';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {spawn,execFileSync} from 'node:child_process';
import {setTimeout as wait} from 'node:timers/promises';
const dir=import.meta.dirname;
const base=path.resolve(dir,'../.local');
const home=fs.mkdtempSync(path.join(base,'trial-'));
const cwd=path.join(home,'網頁工作室');
const events=path.join(home,'methods');
let child,browser,launchError;
const running=()=>Number.isInteger(child?.pid)&&child.pid>0&&child.exitCode===null&&!child.signalCode;
const stop=signal=>{if(running())try{process.kill(-child.pid,signal)}catch{}};
const forceStop=()=>stop('SIGKILL');
process.once('exit',forceStop);
let cleaning;
function cleanup(){
 return cleaning??=(async()=>{
   const timeout=setTimeout(()=>{forceStop();process.exit(1)},7500);
   stop('SIGTERM');
   await browser?.close().catch(()=>{});
   for(let i=0;i<30&&running();i++)await wait(100);
   forceStop();
   if(path.dirname(home)===base && /^trial-[a-zA-Z0-9]{6}$/.test(path.basename(home)) && fs.realpathSync(home)===home)
     fs.rmSync(home,{recursive:true,force:true});
   clearTimeout(timeout);
 })();
}
const interrupt=()=>{cleanup().finally(()=>process.exit(1))};
for(const sig of ['SIGINT','SIGTERM','SIGHUP'])process.once(sig,interrupt);
const limit=setTimeout(interrupt,95000);
const mask=s=>s.replace(/https?:[^\s]+/g,'[url]').replace(/\b[\w.-]{10,}\b/g,'…');
let log='';
try{
fs.mkdirSync(cwd);
execFileSync('/usr/bin/git',['init','-q'],{cwd,env:{HOME:home,PATH:'/usr/bin:/bin'}});
fs.writeFileSync(path.join(home,'codex'),'#!/bin/sh\nexec "'+process.execPath+'" "'+path.join(dir,'peer.mjs')+'" "$@"\n',{mode:0o700});
const {args,env}=serverOptions(path.join(home,'t3'),home);
assert.equal(env.T3CODE_HOME,path.join(home,'t3'));
assert.equal(env.T3CODE_NO_BROWSER,'true');
assert.equal(env.T3CODE_TELEMETRY_ENABLED,'false');
assert.equal(env.CODEX_HOME,undefined);
assert.equal(env.CLAUDE_CONFIG_DIR,undefined);
child=spawn('/usr/bin/sandbox-exec',['-f',path.join(dir,'headless.sb'),process.execPath,'--require',path.join(dir,'fixture-host.cjs'),bin,...args],{
 cwd,detached:true,env:{...env,PATH:home+':/usr/bin:/bin',
  SHELL:'/bin/sh',LANG:'en_US.UTF-8',
  GRILL_EVENTS:events,GRILL_ORDINARY:switchTest?'1':'0',CI:'true'},stdio:['ignore','pipe','pipe']});
child.on('error',err=>{launchError=err});
await once(child,'spawn');
for(const stream of [child.stdout,child.stderr])stream.on('data',b=>{log=(log+b).slice(-24000)});
 let url;
 for(let i=0;i<160 && !launchError && running();i++){
   url=log.match(/http:\/\/127\.0\.0\.1:\d+\/[^\s]*#token=[a-zA-Z0-9._-]+/)?.[0];
   if(url)break;
   await wait(125);
 }
 if(launchError)throw launchError;
 if(!url)throw Error('No local T3 bootstrap');
 const origin=new URL(url).origin;
 browser=await browserFor(home,new URL(origin).port);
 const page=await browser.newPage({viewport:{width:1440,height:940},serviceWorkers:'block'});
 const errors=[],network=[];

 let bundled=switchTest, exactLoads=0;
 const shipped=new Map();
 if(switchTest){
   for(const file of fs.readdirSync(config.bundled,{recursive:true})){
     const location=path.join(config.bundled,file);
     if(fs.statSync(location).isFile())shipped.set('/'+file,location);
   }
 }
 const code='ab'.repeat(16);
 const fixtureKey=await pairing(code);
 const hostIdentity=await makeDevice();
 let approvedPoint=null,helloCount=0;
 let smartCalls=0,hold=null;
 await page.route('**/*',async route=>{
   const u=new URL(route.request().url());
   if(!bundled && u.origin===origin && u.pathname==='/assets/grill-spec-host.json'){
     return route.fulfill({json:{point:hostIdentity.point}});
   }
   if(u.origin==='http://127.0.0.1:'+devicePort && ['/connect','/rebuild'].includes(u.pathname)){
     const headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'content-type','Access-Control-Allow-Methods':'POST'};
     if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers});
     if(u.pathname==='/connect'){
       const b=route.request().postDataBuffer();
       assert.deepEqual(Object.keys(JSON.parse(b)).sort(),['nonce','point']);
       const data=await handshake(hostIdentity,b,id=>{
         helloCount++;
         if(!approvedPoint)approvedPoint=id;
         assert.equal(id,approvedPoint);
         return {code,account:'a'.repeat(64)};
       });
       return route.fulfill({body:Buffer.from(data),headers,contentType:'application/octet-stream'});
     }
     const {id,input}=await unseal(fixtureKey,route.request().postDataBuffer(),'request');
     const n=++smartCalls;
     const parsed=JSON.parse(input);
     if(n===1)assert.deepEqual(parsed,{draft:'幫我做一個程式，把 PDF 轉成 Excel',
       previous:'',limits:'',rule:'',mode:'spec'});
     else if(n===2){
       assert.doesNotMatch(parsed.draft,/合成預覽/);
       assert.match(parsed.limits,/上次可改草案[\s\S]*合成預覽，核對表頭/);
     }else assert.match(parsed.draft,/^把會議紀錄整理成三點/);
     await hold;
     const text=n===1?'🔵 合成預覽，核對表頭。\n🟠 驗收樣本待確認。':n===2?'🔵 第二次預覽，核對列數。':
       '🔵 T1 會議紀錄整理成三點。\n🔵 A1 三段紀錄 → 三點。\n🔵 E1 空白紀錄 → 提示無內容。';
     const body=Buffer.from(await seal(fixtureKey,{text},id));
     return route.fulfill({body,headers,contentType:'application/octet-stream'});
   }
   if (u.origin!==origin){network.push(u.host);return route.abort()}
   // Keep the stock UI's pagehide trace flush inside this disposable test.
   if(u.pathname==='/api/observability/v1/traces')return route.fulfill({status:204});
   if(bundled){
     const file=shipped.get(u.pathname==='/'?'/index.html':u.pathname);
     if(file)return route.fulfill({path:file});
   }
   if(switchTest && u.pathname==='/'+config.route)exactLoads++;
   return route.continue()
 });
 await page.routeWebSocket('**/*',ws=>{
   const u=new URL(ws.url());
   if (u.origin!==origin.replace('http:','ws:')){network.push(u.host);return ws.close()}
   ws.connectToServer();
 });
 // Finish the disposable server's initial session requests and layout before
 // driving the editor or reloading it. Do not discard errors during navigation.
 let phase='startup';
 const startTime=Date.now();
 const trace=(...values)=>console.log(Date.now()-startTime,...values);
 if(process.env.GRILL_FIXTURE_TRACE)for(const event of ['request','response','requestfinished','requestfailed'])page.on(event,x=>{
   const url=new URL(x.url());
   if(url.origin===origin&&['/api/auth/session','/api/auth/browser-session'].includes(url.pathname))
     trace(event,url.pathname,x.status?.()??'');
 });

 const settleComposer=async()=>{
   await field.waitFor();
   await page.evaluate(async()=>{
     await document.fonts.ready;
     await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())));
   });
 };
 page.on('requestfailed',request=>{
   const url=new URL(request.url());
   if(url.origin===origin && url.pathname==='/api/auth/session')
     console.log(phase,'local session request failed',mask(request.failure()?.errorText??''));
 });
 page.on('pageerror',e=>{
   const reason=e.message==='ResizeObserver loop completed with undelivered notifications.'?e.message:mask(e.message.slice(0,140));
   errors.push({phase,reason});
   console.log(phase,reason);
 });
 page.setDefaultTimeout(8000);
 const field=page.locator('[data-testid="composer-editor"]').first();
 // The archived local continuation must not return in any form.
 const retired=page.locator('.gs-toggle,.gs-ghost,.gs-panel');
 // Grill Spec listens in the capture phase above the editor. A key that it
 // stopped would never reach a listener on T3's editor itself.
 const reaches=async key=>{
   await field.evaluate(el=>{window.gsKey=null;el.addEventListener('keydown',e=>{window.gsKey=e.key},{once:true})});
   await field.press(key);
   assert.equal(await page.evaluate(()=>window.gsKey),key,key+' reaches T3');
 };
 try{
   await page.goto(url,{waitUntil:'domcontentloaded'}).catch(()=>{throw Error('Local pairing failed')});
   await page.waitForFunction(()=>document.body.innerText.includes('Start')||document.querySelector('[data-testid="composer-editor"]'));
   await page.waitForLoadState('networkidle',{timeout:15000});
   const start=page.getByRole('button',{name:/^Start( without an agent)?$/}).filter({visible:true});
   for(const b of await start.all())if(await b.isEnabled()){await b.click();break}
   await settleComposer();
   await page.getByText('Fixture',{exact:true}).first().waitFor();
   if(switchTest){
     const control=page.locator('.gs-rebuild');
     assert.equal(await control.count(),0);
     console.log('Stock Nightly composer loaded, no Grill Spec control');
     phase='reload';
     bundled=false;
     await page.reload({waitUntil:'domcontentloaded'});
     await page.waitForLoadState('networkidle',{timeout:15000});
     await settleComposer();
     await control.waitFor();
     assert.equal(await control.count(),1);
     assert.equal(await retired.count(),0);
     assert.ok(exactLoads>0,'The unchanged Nightly module was not requested');
     assert.equal(fs.readFileSync(events,'utf8').split('\n').filter(m=>m==='turn/start').length,0);
     console.log('Switched to published Nightly files: one visible Grill Spec control',config.route);
     phase='ordinary';
     await checkOrdinary();
   }else {phase='editing';await checkEditing()}
   assert.deepEqual(network,[]);
   assert.deepEqual(errors,[]);
 } finally {
   console.log('network',network.length,'errors',errors.length);
   console.log('local fixture turns',fs.existsSync(events)?fs.readFileSync(events,'utf8').split('\n').filter(m=>m==='turn/start').length:0);
 }

 async function checkOrdinary(){
   const turns=()=>fs.readFileSync(events,'utf8').split('\n').filter(m=>m==='turn/start').length;
   await field.click();
   await page.keyboard.insertText('有看到Grill Spec了，但為什麼我打字還是沒有灰字提示？');
   await wait(750);
   assert.equal(await retired.count(),0);
   assert.equal(smartCalls,0);
   assert.equal(turns(),0);
   await reaches('Escape');
   await wait(270);
   assert.equal(await field.textContent(),'有看到Grill Spec了，但為什麼我打字還是沒有灰字提示？');
   await reaches('Enter');
   await page.getByText('這是一般回答，沒有提供選項。',{exact:true}).first().waitFor({timeout:15000});
   assert.equal(turns(),1);
   await field.click();
   await page.keyboard.insertText('請把它改到好為止，不要只找原因');
   await field.press('Shift+Enter');
   await page.keyboard.insertText('我要我每段prompt都有灰字提示。我可以自己選擇要不要');
   await wait(750);
   assert.equal(await retired.count(),0);
   // WebKit separates two Tiptap <p> elements with two LF in innerText.
   const original=await field.innerText();
   assert.match(original,/^請把它改到好為止，不要只找原因\n{1,2}我要我每段prompt都有灰字提示。我可以自己選擇要不要$/u);
   await reaches('Tab');
   await wait(300);
   assert.equal(await field.innerText(),original);
   assert.equal(await retired.count(),0);
   assert.equal(turns(),1);
   const rebuild=page.locator('.gs-rebuild');
   phase='settings';
   await page.locator('.gs-settings').click();
   await page.locator('.gs-model').waitFor();
   assert.match(await page.locator('.gs-context').inputValue(),/沒有灰字提示/);
   assert.equal(await page.locator('.gs-include').isChecked(),false);
   assert.equal(helloCount,0);
   assert.equal(await field.innerText(),original);
   await page.locator('.gs-dismiss').click();
   assert.equal(smartCalls,0);
   await field.click();
   assert.equal(await field.innerText(),original);
   await field.press('Meta+a');
   phase='preview';
   const sample='幫我做一個程式，把 PDF 轉成 Excel';
   await page.keyboard.insertText(sample);
   await rebuild.click();
   await page.locator('.gs-use').waitFor();
   assert.equal(await page.locator('.gs-pair,.gs-confirm,.gs-allow').count(),0);
   assert.equal(smartCalls,1);
   assert.equal(helloCount,1);
   const proposal=[await page.locator('.gs-smart .gs-original').textContent(),
     ...await page.locator('.gs-edit').evaluateAll(nodes=>nodes.map(n=>n.value))].join('\n');
   assert.match(proposal,/^Grill Spec[\s\S]*表頭[\s\S]*驗收/);
   assert.equal(await field.textContent(),sample);
   phase='apply';
   await page.locator('.gs-use').click();
   await wait(600);
   const normalize=s=>s.replace(/\n+/g,'\n').trim();
   assert.equal(normalize(await field.innerText()),normalize(proposal));
   assert.equal(await retired.count(),0);
   const composer=page.locator('[data-chat-composer-body]').first();
   const before=await composer.boundingBox();
   await rebuild.click();
   await page.locator('.gs-use').waitFor();
   const after=await composer.boundingBox();
   const panel=await page.locator('.gs-smart').boundingBox();
   assert.ok(Math.abs(before.height-after.height)<1,'Rebuilding a long draft should not resize the timeline');
   assert.ok(panel.y>=0 && panel.y+panel.height<=after.y+1,'Preview must fit above the editor');
   assert.equal(smartCalls,2);
   assert.doesNotMatch(await page.locator('.gs-original').textContent(),/合成預覽|待確認樣本/);
   await page.locator('.gs-use').click();
   await wait(600);
   const twice=await field.innerText();
   assert.ok(twice.includes(sample)&&twice.includes('第二次預覽'));
   assert.equal(twice.split('草案：🔵').length,2);
   assert.doesNotMatch(twice,/合成預覽，核對表頭/);
   await page.keyboard.press('Meta+z');
   await wait(450);
   assert.equal(normalize(await field.innerText()),normalize(proposal));
   await rebuild.click();
   await page.locator('.gs-use').waitFor();
   assert.doesNotMatch(await page.locator('.gs-original').textContent(),/合成預覽|第二次預覽/);
   await page.locator('.gs-dismiss').click();
   assert.equal(turns(),1);
   await page.keyboard.press('Meta+z');
   await wait(350);
   assert.equal(await field.textContent(),sample,'one undo restores the exact original');
   await field.press('Meta+a');
   await field.press('Backspace');
   assert.equal(await field.textContent(),'');
   assert.equal(turns(),1);
   assert.equal(smartCalls,2);
   assert.equal(helloCount,3);
   console.log('Offline settings, single-click preview, apply, undo, clear, no extra turn');
   await switchThreads(rebuild);
   console.log('Ordinary reply, multiple paragraphs: Esc, Tab, Enter reach T3, no local continuation, no extra turn');
 }

 // A real round trip between two T3 conversations keeps A's panel and request.
 async function switchThreads(rebuild){
   phase='switch';
   const meeting='把會議紀錄整理成三點';
   const shown=page.locator('.gs-smart:visible');
   const threadA=page.locator('[data-thread-item]').filter({hasText:'有看到Grill Spec'}).first();
   const toB=async()=>{
     await page.getByRole('button',{name:/^New thread/}).first().click();
     await page.waitForFunction(m=>!document.querySelector('[data-testid="composer-editor"]')?.textContent.includes(m),meeting);
     await settleComposer();
     assert.equal(await shown.count(),0,'B shows no panel');
     assert.equal(await field.textContent(),'');
     assert.doesNotMatch(await page.locator('body').innerText(),/三點/);
   };
   const toA=async()=>{
     await threadA.click();
     await page.waitForFunction(m=>document.querySelector('[data-testid="composer-editor"]')?.textContent.startsWith(m),meeting);
     await settleComposer();
     await shown.waitFor();
     const panel=await shown.boundingBox(),composer=await page.locator('[data-chat-composer-body]').first().boundingBox();
     assert.ok(panel.y>=0 && panel.y+panel.height<=composer.y+1,'A panel stays above the current editor');
   };
   await field.click();
   await page.keyboard.insertText(meeting);
   let release;
   hold=new Promise(resolve=>release=resolve);
   await rebuild.click();
   await page.getByText(/正在重建/).waitFor();
   for(let i=0;i<80&&smartCalls<3;i++)await wait(50);
   assert.equal(smartCalls,3);
   await toB();
   await toA();
   assert.match(await shown.textContent(),/正在重建/);
   release();
   await page.locator('.gs-use').waitFor();
   const row=page.locator('.gs-edit').first();
   await row.fill('🔵 T1 手改：會議紀錄三點');
   await toB();
   await toA();
   assert.equal(await row.inputValue(),'🔵 T1 手改：會議紀錄三點');
   assert.match(await shown.textContent(),/1 次請求/);
   assert.equal(smartCalls,3);
   await page.locator('.gs-dismiss').click();
   await field.click();
   await page.keyboard.press('End');
   await page.keyboard.insertText('，每點一句');
   hold=new Promise(resolve=>release=resolve);
   await rebuild.click();
   for(let i=0;i<80&&smartCalls<4;i++)await wait(50);
   assert.equal(smartCalls,4);
   await toB();
   release();
   await wait(600);
   await toA();
   assert.ok(await page.locator('.gs-use').isVisible(),'result shown on return');
   assert.match(await shown.textContent(),/1 次請求/);
   await wait(300);
   assert.equal(smartCalls,4,'no new request after switching back');
   await page.locator('.gs-use').click();
   await wait(600);
   assert.match(await field.innerText(),/^Grill Spec[\s\S]*每點一句[\s\S]*E1 空白紀錄/);
   assert.equal(await shown.count(),0);
   console.log('Real thread switch: A keeps its panel, rows and running request; B shows none; 1 request each');
 }

 async function checkEditing(){
   const turns=()=>fs.readFileSync(events,'utf8').split('\n').filter(m=>m==='turn/start').length;
   const rebuild=page.locator('.gs-rebuild');
   await field.click();
   await page.keyboard.insertText('幫我改善手機版首頁');
   await wait(750);
   assert.equal(await retired.count(),0);
   for(const key of ['Tab','Escape'])await reaches(key);
   await wait(300);
   assert.equal(await field.textContent(),'幫我改善手機版首頁');
   console.log('real T3 Tab and Esc pass through');
   for(const width of [390,1440])for(const zoom of [0.5,1]){
     await page.setViewportSize({width,height:900});
     await page.evaluate(z=>document.body.style.zoom=z,zoom);
     await field.click();
     await page.keyboard.press('Meta+a');
     await page.keyboard.insertText('幫我改善手機版');
     await wait(750);
     assert.equal(await retired.count(),0);
     const box=await page.locator('[data-chat-composer-body]').first().boundingBox(),button=await rebuild.boundingBox();
     assert.ok(await rebuild.isEnabled());
     assert.ok(button.width>0&&button.x>=box.x-1&&button.x+button.width<=box.x+box.width+1&&button.y>=box.y-1&&button.y+button.height<=box.y+box.height+1);
     console.log('PASS',width,zoom);
   }
   await field.dispatchEvent('compositionstart');
   assert.ok(await rebuild.isDisabled());
   await field.dispatchEvent('compositionend');
   assert.ok(await rebuild.isEnabled());
   assert.equal(smartCalls,0);
   assert.equal(turns(),0);
   await reaches('Enter');
   await page.getByText('全部接替').first().waitFor({timeout:11000});
   assert.equal(turns(),1);
   await field.click();
   await reaches('Tab');
   await wait(750);
   assert.equal(await field.textContent(),'');
   assert.equal(await retired.count(),0);
   assert.equal(turns(),1);
 }
}finally{
 clearTimeout(limit);
 await cleanup();
}
