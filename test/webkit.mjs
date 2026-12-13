// Offline component checks. Mock T3's controlled editor API.
// No OS clipboard, real messages, provider, or web server.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {intake} from '../tools/intake.mjs';
import {sourceMarker} from '../src/rebuild.mjs';
import {browserFor} from './browser.mjs';

const src = path.resolve(import.meta.dirname, '../src');
const project = '/Users/me/Projects/網頁工作室';
const draft = '幫我改善手機版首頁';
const question = `:::question_for_user{recommend=1}

### 建議要包含哪些功能？

1. **全部接替**

2. **只在打字時協助**
:::`;
const fixture = `<!doctype html><meta charset=utf-8><link rel=stylesheet href="/composer.css">
<style>
form {max-width:760px;margin:20px auto}
.grid {position:relative;display:grid}
.grid>:is(.text-placeholder,[contenteditable]) {grid-area:1/1;min-width:0;padding:4px 6px;line-height:24px;font:16px/24px system-ui}
[contenteditable] {white-space:pre-wrap}
</style>
<form><div data-chat-composer-body><section><div class=grid>
<div class=text-placeholder>請輸入</div>
<div data-testid=composer-editor aria-placeholder="請輸入" contenteditable=true></div>
</div></section></div><button type=button>附件</button></form>
<script type=module>
import {attach} from './composer.mjs';
const field=document.querySelector('[contenteditable]');
window.calls=[];
window.links=[];
const send=async(plan,connection,signal)=>{
  if(connection.code!==links.at(-1).code||connection.account!==(window.account||'account-a'))throw Error('stale device session');
  const input=JSON.parse(plan.input);
  window.sendSignal=signal;
  window.calls.push({input,model:plan.model});
  if(window.paused)await new Promise(resolve=>window.finish=resolve);
  if(window.fail)throw Object.assign(Error('offline'),{previewStatus:window.fail});
  if(window.branch){
    const out=['🔵 T1 提供排程','🔵 A1 輸入 2 → 顯示兩筆','🔵 E1 空白時顯示無資料'];
    if(input.limits.includes('額滿即拒絕'))return {text:out.join(String.fromCharCode(10))};
    if(!input.limits.includes('候補優先'))out.push('🟠 Q1 額滿怎麼做？｜建議 候補優先｜替代 拒絕');
    if(!input.limits.includes('人工通知'))out.push('🟠 Q2 <- Q1 如何通知？｜建議 人工通知｜替代 另選');
    return {text:out.join(String.fromCharCode(10))};
  }
  const followup=input.mode==='grill'?'🟠 要輸出什麼格式？':'🟠 合成第二項';
  return {text:'🔵可改預填：合成測試第一項'+String.fromCharCode(10)+followup,usage:{tokens:42}};
};
send.connect=async(...args)=>{
  if(args.length!==1 || !(args[0] instanceof AbortSignal))throw Error('unexpected connection data');
  const account=window.account||'account-a',signal=args[0];
  const code=(links.length+1).toString(16).padStart(32,'0');
  links.push({signal,code});
  if(window.slowLink)await new Promise(resolve=>window.readyLink=resolve);
  if(window.linkError)throw Object.assign(Error('private response'),{previewStatus:window.linkError,fingerprint:'ab'.repeat(16)});
  return {account,code};
};
let ui=attach(document.querySelector('form'),send);
// T3 remounts the composer when it shows another conversation.
window.remount=()=>{ui.destroy();ui=attach(document.querySelector('form'),send)};
const state={draft:'',scope:'a/1/a',ready:true,rows:[],history:[],ref:{},files:[{current:[]}],
  cursor:0,trigger:()=>state.menu?{trigger:'/'}:null,
  read:()=>({value:field.textContent,cursor:state.cursor,contextIds:state.contextIds||[]}),
  replace:(start,end,value,{expectedText})=>{
    if(field.textContent.slice(start,end)!==expectedText) return false;
    field.focus();
    const node=field.firstChild || field;
    getSelection().setBaseAndExtent(node,start,node,end);
    return document.execCommand('insertText',false,value);
  }};
window.update=patch=>{
  if ('draft' in patch) {
    if(field.textContent!==patch.draft) field.textContent=patch.draft;
    state.ref.current=patch.draft;
    state.cursor=patch.draft.length;
    field.focus();
    const range=document.createRange();
    range.selectNodeContents(field);range.collapse(false);
    getSelection().removeAllRanges();getSelection().addRange(range);
  }
  document.querySelector('.text-placeholder').hidden=!!field.textContent;
  Object.assign(state,patch);
  ui.update({...state});
};
field.addEventListener('input',()=>update({draft:field.textContent}));
window.sent=[];
field.addEventListener('keydown',e=>{
  if(e.key==='Enter' && !e.isComposing){
    e.preventDefault();
    sent.push(field.textContent);
    update({draft:'',history:[],rows:[],run:null});
  }
});
window.destroy=()=>ui.destroy();
</script>`;

async function check(browser,width,zoom,manual=false) {
  const page=await browser.newPage({viewport:{width,height:720},serviceWorkers:'block'});
  page.setDefaultTimeout(8000);
  const issues=[];
  const origin='https://grill.invalid/';
  const assets = new Map([[origin,[fixture,'text/html']],
    ...['composer.css','composer.mjs','preview.mjs','coverage.mjs','interview.mjs','rebuild.mjs','channel.mjs'].map(file=>[origin+file,
      [fs.readFileSync(path.join(src,file)),file.endsWith('css')?'text/css':'text/javascript']])]);
  await page.route('**/*',route=>{
    const url=route.request().url();
    if (!assets.has(url)) { issues.push(url); return route.abort() }
    const [body,contentType]=assets.get(url);
    assets.delete(url);
    return route.fulfill({body,contentType:contentType+';charset=utf-8'});
  });
  page.on('pageerror',err=>issues.push(err.message));
  await page.routeWebSocket('**/*',ws=>{issues.push(ws.url());return ws.close()});
  try {
    await page.goto(origin);
    assert.equal(assets.size,0);
    assert.deepEqual(issues,[]);
    await page.evaluate(z=>document.body.style.zoom=z, zoom);
    await page.clock.install();
    const change=patch=>page.evaluate(p=>window.update(p),patch);
    const field=page.locator('[contenteditable]');
    // The archived local continuation must not return in any form.
    const ghost=page.locator('.gs-toggle,.gs-ghost,.gs-panel');
    const absent=async()=>{
      await page.clock.fastForward(625); // exceeds the former 550ms debounce
      assert.equal(await ghost.count(),0);
    };
    // Compare the form's full height as well as the editor. In T3 the composer
    // is bottom anchored, so extra height below the editor moves the caret.
    const geometry=()=>field.evaluate(el=>{
      const selected=getSelection();
      const rect=el.getBoundingClientRect();
      return [document.querySelector('form').offsetHeight,rect.x,rect.y,rect.width,rect.height,
        document.activeElement===el,selected.isCollapsed,selected.focusOffset];
    });
    const rebuild=page.locator('.gs-rebuild');
    // T3 must receive the key unchanged: not prevented and not stopped before the editor.
    const untouched=async(key,opts={})=>assert.deepEqual(await field.evaluate((el,event)=>{
      let reached=false;
      const seen=()=>{reached=true};
      el.addEventListener('keydown',seen);
      const allowed=el.dispatchEvent(new KeyboardEvent('keydown',{bubbles:true,cancelable:true,...event}));
      el.removeEventListener('keydown',seen);
      return [allowed,reached];
    },{key,...opts}),[true,true],key);
    // A new page keeps WebKit's native undo stack independent of the
    // earlier insertText calls and controlled editor resets.
    assert.equal(await ghost.count(),0);
    if(manual){
      const links=()=>page.evaluate(()=>window.links.length);
      const retry=page.locator('.gs-recheck');
      const connected=page.locator('.gs-connected');
      const smart=page.locator('.gs-smart');
      const use=page.locator('.gs-use');
      const obsolete=page.locator('.gs-confirm,.gs-allow');
      const include=page.locator('.gs-include');
      const context=page.locator('.gs-context');
      const limits=page.locator('.gs-limits');
      const last=()=>page.evaluate(()=>calls.at(-1));
      const stop=page.locator('.gs-dismiss');
      const count=()=>page.evaluate(()=>calls.length);
      const original='幫我做一個程式';
      const prior={sourceThreadId:'one',item:{type:'user_message',runId:'past',messageId:'sent',
        text:'請整理暑期讀書會名單',attachments:[]}};
      await change({draft:original,project:'/tmp/demo',thread:'one',rows:[prior],run:'r1'});
      const before=await geometry();
      await absent();
      assert.deepEqual(await geometry(),before);
      await untouched('Tab');await untouched('Escape');
      assert.equal(await count(),0);
      assert.equal(await links(),0);
      const settings=page.locator('.gs-settings');
      const model=page.locator('.gs-model');
      const mode=page.locator('.gs-mode');
      const options=select=>select.locator('option').evaluateAll(nodes=>nodes.map(n=>n.value).sort());
      await change({draft:''});
      assert.ok(await settings.isVisible(),'設定應可在空白草稿開啟');
      const bar=await page.locator('.gs-bar').boundingBox();
      const gear=await settings.boundingBox();
      assert.ok(Math.abs(bar.x+bar.width-gear.x-gear.width)<12 && Math.abs(bar.y+bar.height-gear.y-gear.height)<12,
        '設定應靠工具列右下角');
      await settings.click();
      const initialModel=await model.inputValue();
      assert.deepEqual(await options(model),['gpt-6.2-sol:high','gpt-6.2-sol:medium','gpt-6.3-astra:high','gpt-6.3-astra:medium']);
      assert.deepEqual(await options(mode),['grill','spec']);
      assert.equal(await mode.inputValue(),'spec');
      const research=page.locator('.gs-research');
      assert.equal(await research.isChecked(),false);
      await research.check();
      assert.equal(await obsolete.count(),0);
      assert.ok(await smart.evaluate(s=>s.scrollWidth<=s.clientWidth+1));
      assert.equal(await links(),0);
      assert.equal(await count(),0);
      await page.locator('.gs-check').click();
      await connected.waitFor();
      assert.equal(await count(),0);
      await stop.click();
      await page.evaluate(()=>window.slowLink=true);
      for(const why of ['cancel','type']){
        await change({scope:'a/1/a',thread:'one',draft:original,rows:[prior]});
        await rebuild.click();
        assert.equal(await obsolete.count(),0);
        assert.equal(await count(),0);
        assert.equal(await field.textContent(),original);
        assert.ok(await field.evaluate(el=>document.activeElement===el));
        if(why==='cancel')await stop.click();
        if(why==='type')await page.keyboard.insertText('更新');
        assert.equal(await page.evaluate(()=>window.links.at(-1).signal.aborted),true);
        await page.evaluate(()=>{window.readyLink();window.readyLink=null});
        assert.ok(await smart.isHidden(),why);
        assert.equal(await field.textContent(),original+(why==='type'?'更新':''));
      }
      await change({scope:'a/1/a',thread:'one',draft:original,rows:[prior]});
      await rebuild.click();
      await page.clock.fastForward(21000);
      assert.ok(await retry.isVisible(),'a stalled connection can be rechecked');
      assert.equal(await obsolete.count(),0);
      assert.equal(await page.evaluate(()=>window.links.at(-1).signal.aborted),true);
      await page.evaluate(()=>{window.slowLink=false;window.linkError='unpaired'});
      await retry.click();
      await page.evaluate(()=>{window.readyLink();window.readyLink=null});
      assert.equal(await obsolete.count(),0);
      assert.equal(await smart.locator('.gs-pair, input[type=password]').count(),0);
      assert.ok(await smart.getByText('ab'.repeat(16),{exact:true}).isVisible());
      assert.doesNotMatch(await smart.textContent(),/private response|終端機|配對碼|Google/);
      for(const reason of ['account','offline']){
        const n=await links();
        await page.evaluate(r=>window.linkError=r,reason);
        await retry.click();
        assert.equal(await links(),n+1);
        assert.equal(await obsolete.count(),0);
        assert.doesNotMatch(await smart.textContent(),/private response/);
        assert.match(await smart.textContent(),reason==='account'?/授權/:/無法連線/);
      }
      await page.evaluate(()=>window.linkError=null);
      await retry.click();
      assert.ok(await connected.isVisible());
      assert.ok(await rebuild.isEnabled());
      assert.equal(await count(),0);
      assert.equal(await field.textContent(),original);
      await field.press('Enter');
      assert.deepEqual(await page.evaluate(()=>sent),[]);
      const beforeRebuild=await links();
      await rebuild.click();
      await use.waitFor();
      assert.equal(await links(),beforeRebuild+1);
      assert.equal(await count(),1);
      assert.equal(await obsolete.count(),0);
      assert.match(await smart.locator('.gs-original').textContent(),/規劃前研究：開啟/);
      assert.ok(await page.locator('.gs-checks').isVisible());
      assert.ok(await page.locator('.gs-added').count()>0);
      assert.deepEqual(await last(),{input:{draft:original,previous:'',limits:'',rule:'',mode:'spec'},model:initialModel});
      assert.equal(await field.textContent(),original);
      await field.press('Escape');
      assert.ok(await smart.isHidden());
      await rebuild.click();
      await use.waitFor();
      assert.match(await page.locator('.gs-smart > .gs-notice').textContent(),/未再請求/);
      assert.equal(await count(),1);
      const first=page.locator('.gs-edit').first();
      assert.equal(await first.inputValue(),'🔵 合成測試第一項');
      assert.ok(await page.locator('.gs-actions').isVisible());
      assert.ok(await smart.evaluate(s=>s.scrollWidth<=s.clientWidth+1));
      assert.ok((await smart.locator('.gs-original').textContent()).includes(sourceMarker));
      await first.fill('🔵 我改過的項目');
      await first.dispatchEvent('compositionstart');await first.dispatchEvent('compositionend');
      await page.locator('.gs-remove').last().click();
      await use.click();
      assert.match(await field.innerText(),/^Grill Spec[\s\S]*我改過的項目/);
      assert.match(await field.innerText(),/規劃前研究：開啟/);
      assert.doesNotMatch(await field.innerText(),/第二項|讀書會/);
      await field.press('Meta+z');
      assert.equal(await field.textContent(),original);
      const withPrior=async()=>{
        await settings.click();
        assert.equal(await context.inputValue(),prior.item.text);
        assert.equal(await include.isChecked(),false);
        assert.equal(await limits.inputValue(),'');
        await include.check();
        await limits.fill('只列小組編號');
        await rebuild.click();
        await use.waitFor();
      };
      await withPrior();
      assert.equal((await last()).input.previous,prior.item.text);
      assert.equal((await last()).input.limits,'只列小組編號');
      await page.locator('.gs-remove').first().click();
      assert.match(await smart.locator('.gs-original').textContent(),/已確認限制\n只列小組編號/);
      await change({rows:[prior]});
      assert.ok(await smart.isVisible());
      await change({rows:[{...prior,item:{...prior.item,text:'已改變'}}]});
      assert.ok(await smart.isHidden());
      await change({rows:[prior]});
      await page.evaluate(()=>window.account='account-b');
      const beforeSwitch=await count();
      await withPrior();
      assert.equal(await count(),beforeSwitch+1,'a new account must not see a cached answer');
      await stop.click();
      await page.evaluate(()=>window.fail='account');
      await settings.click();
      assert.equal(await limits.inputValue(),'');
      assert.equal(await include.isChecked(),false);
      await limits.fill('保留原版面');
      const beforeRecheck=await count();
      await rebuild.click();
      await retry.waitFor();
      assert.match(await smart.textContent(),/授權已變更/);
      await page.evaluate(()=>window.fail=false);
      const failedLinks=await links();
      await retry.click();
      await connected.waitFor();
      assert.equal(await links(),failedLinks+1);
      assert.equal(await count(),beforeRecheck+1,'recheck never starts a generation');
      await rebuild.click();
      await use.waitFor();
      assert.equal(await count(),beforeRecheck+2);
      assert.equal(await links(),failedLinks+2);
      assert.equal((await last()).input.limits,'保留原版面');
      await stop.click();
      await page.evaluate(()=>window.paused=true);
      for(const why of ['cancel','type']){
        await change({thread:'one',draft:original+why,rows:[prior]});
        await rebuild.click();
        await page.waitForFunction(()=>typeof finish==='function');
        if(why==='cancel')await stop.click();
        if(why==='type'){await field.click();await page.keyboard.insertText('新增')}
        await page.evaluate(()=>{finish();window.finish=null});
        assert.ok(await smart.isHidden(),why);
        assert.ok((await field.textContent()).includes(why));
      }
      await change({scope:'another',thread:'two'});
      await page.evaluate(()=>{window.paused=false;window.fail=true});
      await settings.click();
      assert.equal(await include.count(),0);
      await rebuild.click();
      assert.match(await page.locator('.gs-smart > .gs-notice').textContent(),/無法使用/);
      assert.equal(await use.count(),0);
      await stop.click();
      for(const [reason,message] of [['busy',/暫時忙碌/],['quota',/方案額度/]]){
        const n=await count();
        await page.evaluate(r=>window.fail=r,reason);
        await rebuild.click();
        assert.match(await smart.textContent(),message);
        assert.equal(await count(),n+1);
        assert.equal(await use.count(),0);
        await stop.click();
      }
      await page.evaluate(()=>window.fail=false);
      for(const text of ['比較這些資料'.repeat(150),'請寄信給我']){
        const beforeLinks=await links(),beforeCalls=await count();
        await change({draft:text});
        await rebuild.click();
        await use.waitFor();
        assert.equal(await obsolete.count(),0);
        assert.equal(await links(),beforeLinks+1);
        assert.equal(await count(),beforeCalls+1);
        assert.equal((await last()).input.draft,text);
        assert.equal(await field.textContent(),text);
        await stop.click();
      }

      await change({thread:'one',rows:[prior],draft:'/help',menu:true});
      await rebuild.click();
      await use.waitFor();
      assert.equal((await last()).input.draft,'/help');
      await stop.click();
      await change({thread:'one',rows:[prior],draft:original,menu:false});
      const beforeGrill=await count(),beforeSettings=await links();
      await settings.click();
      assert.ok(await research.isChecked());
      await research.uncheck();
      await model.selectOption('gpt-6.3-astra:high');
      await mode.selectOption('grill');
      await include.check();
      await context.fill('暑期讀書會');
      await limits.fill('只用代號');
      assert.equal(await links(),beforeSettings);
      assert.equal(await count(),beforeGrill);
      await rebuild.click();
      const answer=page.locator('.gs-answer');
      const refine=page.locator('.gs-refine');
      await answer.waitFor();
      await page.clock.fastForward(2000);
      assert.equal(await count(),beforeGrill+1,'不自動追問');
      assert.equal(await links(),beforeSettings+1);
      const request=await last();
      assert.deepEqual(request,{model:'gpt-6.3-astra:high',
        input:{draft:original,previous:'暑期讀書會',limits:'只用代號',rule:'',mode:'grill'}});
      assert.match(await first.inputValue(),/^🔵/);
      assert.equal(await answer.inputValue(),'');
      assert.match(await smart.locator('.gs-original').textContent(),/規劃前研究：關閉/);
      await answer.fill('用試算表');
      assert.equal(await count(),beforeGrill+1);
      await refine.click();
      await page.waitForFunction(n=>calls.length>n,beforeGrill+1);
      await use.waitFor();
      const refined=await last();
      assert.equal(await count(),beforeGrill+2);
      assert.equal(await links(),beforeSettings+2);
      assert.deepEqual(refined,{...request,input:{...request.input,limits:refined.input.limits}});
      for(const text of ['只用代號','要輸出什麼格式？','用試算表'])assert.ok(refined.input.limits.includes(text),text);
      assert.equal(await field.textContent(),original);
      await first.fill('🔵 保留編輯');
      await answer.fill('改為紙本');
      await page.evaluate(()=>window.fail='busy');
      await refine.click();
      assert.match(await smart.textContent(),/暫時忙碌/);
      assert.equal(await first.inputValue(),'🔵 保留編輯');
      assert.equal(await answer.inputValue(),'改為紙本');
      await page.evaluate(()=>{window.fail=false;window.linkError='offline'});
      await refine.click();
      await retry.waitFor();
      await page.evaluate(()=>window.linkError=null);
      await retry.click();
      await connected.waitFor();
      assert.equal(await first.inputValue(),'🔵 保留編輯');
      assert.equal(await answer.inputValue(),'改為紙本');
      await refine.click();
      await use.waitFor();
      const recovered=(await last()).input;
      assert.equal(recovered.previous,'暑期讀書會');
      for(const text of ['只用代號','用試算表','保留編輯','改為紙本'])
        assert.equal(recovered.limits.split(text).length,2,text);
      assert.match(await smart.textContent(),/第 3 輪/);
      assert.match(await smart.locator('.gs-original').textContent(),/只用代號[\s\S]*改為紙本/);
      await stop.click();
      await settings.click();
      assert.equal(await model.inputValue(),request.model);
      assert.equal(await mode.inputValue(),'grill');
      assert.equal(await include.isChecked(),false);
      assert.equal(await context.inputValue(),prior.item.text);
      assert.equal(await limits.inputValue(),'');
      await stop.click();
      // Bottom-anchored T3 editors must not move when the preview opens.
      await page.evaluate(()=>{
        window.branch=true;
        const host=document.querySelector('[data-chat-composer-body]');
        host.style.cssText='position:fixed;bottom:10px;left:10px;right:10px';
      });
      await change({draft:'安排活動',rows:[]});
      const anchor=await field.boundingBox();
      await rebuild.click();
      await answer.waitFor();
      assert.deepEqual(await field.boundingBox(),anchor,'開啟訪談不擠動底部輸入框');
      const floating=await smart.boundingBox();
      assert.ok(floating.y>=0 && floating.y+floating.height<=anchor.y+1);
      assert.equal(await answer.count(),1);
      assert.ok(await page.locator('.gs-consensus').isDisabled());
      const beforeDecision=await count();
      await page.locator('.gs-adopt').click();
      assert.ok(await use.isDisabled());
      assert.equal(await count(),beforeDecision);
      await refine.click();
      await page.locator('.gs-adopt').waitFor();
      assert.ok((await last()).input.limits.includes('候補優先'));
      assert.match(await smart.textContent(),/如何通知/);
      await page.locator('.gs-adopt').click();
      await refine.click();
      const consent=page.locator('.gs-consensus');
      await consent.waitFor();
      assert.equal(await consent.isChecked(),false);
      assert.equal(await consent.isEnabled(),true);
      const edge=page.locator('.gs-edit').nth(2);
      const originalEdge=await edge.inputValue();
      await edge.fill('🔵 E1 TBD');
      assert.ok(await consent.isDisabled());
      await edge.fill(originalEdge);
      await page.locator('.gs-add').click();
      await page.locator('.gs-edit').last().fill('保留這段補充限制');
      await first.fill('🔵 T1 保留手改內容');
      const beforeOptions=await count();
      await settings.click();
      await research.check();
      await settings.click();
      assert.equal(await count(),beforeOptions);
      assert.equal(await first.inputValue(),'🔵 T1 保留手改內容');
      assert.match(await smart.textContent(),/第 3 輪/);
      assert.match(await smart.locator('.gs-original').textContent(),/規劃前研究：開啟/);
      await rebuild.click();
      await page.locator('.gs-recover').waitFor();
      assert.match((await last()).input.limits,/保留手改內容/);
      await page.locator('.gs-recover').click();
      assert.equal(await first.inputValue(),'🔵 T1 保留手改內容');
      assert.equal(await page.locator('.gs-edit').last().inputValue(),'保留這段補充限制');
      await page.locator('.gs-remove').last().click();
      await page.locator('.gs-remove').nth(2).click();
      assert.ok(await consent.isDisabled());
      await page.locator('.gs-add').click();
      assert.match(await edge.inputValue(),/^🔵 E1/);
      await edge.fill(originalEdge);
      await consent.check();
      await use.click();
      assert.match(await field.innerText(),/共識已確認/);
      assert.match(await field.innerText(),/人工通知/);
      const appliedText=(await field.innerText()).replace(/\n+/gu,'\n');
      const parsed=intake(appliedText);
      assert.equal(parsed.research,true);
      assert.deepEqual(parsed.issues,[]);
      assert.equal(parsed.requirements[0].need,'保留手改內容');
      await field.press('Meta+z');
      assert.equal(await field.textContent(),'安排活動');
      await change({draft:appliedText.replace('保留手改內容','第二次修改')});
      await rebuild.click();
      await use.waitFor();
      const revised=(await last()).input;
      assert.doesNotMatch(revised.draft,/第二次修改/);
      assert.match(revised.limits,/上次可改草案[\s\S]*第二次修改/);
      assert.equal((await smart.locator('.gs-original').textContent()).split(sourceMarker).length,2);
      await stop.click();
      const unfinished=appliedText.replace('保留手改內容','額滿即拒絕').replace(/Grill Me 共識已確認.*/u,'🟠 Q7 需要保留幾天？\nGrill Me 尚有待確認的決策，先釐清再執行。');
      await change({draft:unfinished});
      await rebuild.click();
      await use.waitFor();
      assert.match(await smart.textContent(),/Q7 需要保留幾天/);
      assert.ok(await consent.isDisabled());
      await stop.click();
      await change({draft:'更改已回答的前提'});
      await rebuild.click();
      for(let round=0;round<2;round++){
        await page.locator('.gs-adopt').click();
        await refine.click();
      }
      await page.locator('.gs-answered summary').click();
      const revise=page.locator('.gs-revise');
      assert.equal(await revise.count(),2);
      await revise.first().fill('額滿即拒絕');
      assert.ok(await consent.isDisabled());
      await refine.click();
      await use.waitFor();
      const changedLimits=(await last()).input.limits;
      assert.match(changedLimits,/額滿即拒絕/);
      assert.doesNotMatch(changedLimits,/人工通知|候補優先/);
      assert.equal(await revise.count(),1);
      assert.equal(await consent.isChecked(),false);
      await stop.click();
      // Each conversation keeps its own open panel, request included, in memory (A1, E1).
      const meeting='把會議紀錄整理成三點';
      const A={scope:'a/1/a',thread:'one',project:'/tmp/demo',rows:[prior],run:'r1',draft:meeting};
      const B={scope:'b/2/b',thread:'two',project:'/tmp/demo',rows:[],run:null,draft:'安排週會'};
      const shown=page.locator('.gs-smart:visible');
      const go=async(to,remount=true)=>{
        if(remount)await page.evaluate(()=>remount());
        await change(to);
      };
      const finishSend=()=>page.evaluate(()=>{finish();window.finish=null});
      const sending=()=>page.waitForFunction(()=>typeof finish==='function');
      await page.evaluate(()=>{window.branch=false;window.paused=true});
      await go(A,false);
      await settings.click();
      await mode.selectOption('grill');
      await include.check();
      await limits.fill('只列三點');
      const beforeA=await count();
      await rebuild.click();
      await sending();
      await go({...B,draft:''});
      assert.equal(await shown.count(),0);
      assert.equal(await field.textContent(),'');
      assert.doesNotMatch(await page.locator('form').innerText(),/三點|讀書會/);
      await untouched('Escape');
      await go(A);
      assert.match(await smart.textContent(),/正在重建/);
      const above=await smart.boundingBox();
      assert.ok(above.y>=0 && above.y+above.height<=(await field.boundingBox()).y+1,'placed against the current editor');
      await finishSend();
      await answer.waitFor();
      assert.equal(await count(),beforeA+1);
      await first.fill('🔵 手改第一列');
      await answer.fill('用條列');
      await settings.click();
      await model.selectOption('gpt-6.2-sol:high');
      await research.uncheck();
      // B rebuilds on its own, with another model. Neither panel overwrites the other.
      await go(B);
      assert.equal(await shown.count(),0);
      await rebuild.click();
      await sending();
      await finishSend();
      await answer.waitFor();
      await answer.fill('B 的回答');
      await settings.click();
      await model.selectOption('gpt-6.3-astra:medium');
      await research.check();
      // T3 may first report A partly loaded, then in full.
      await go({...A,ready:false,rows:null,run:null});
      assert.ok(await smart.isVisible());
      await change({ready:true,rows:[prior],run:'r1'});
      assert.ok(await smart.isVisible());
      assert.equal(await first.inputValue(),'🔵 手改第一列');
      assert.equal(await answer.inputValue(),'用條列');
      assert.equal(await model.inputValue(),'gpt-6.2-sol:high');
      assert.equal(await research.isChecked(),false);
      assert.match(await settings.textContent(),/6\.2 Sol · 高/);
      assert.match(await smart.locator('.gs-original').textContent(),/讀書會[\s\S]*只列三點/);
      assert.doesNotMatch(await smart.textContent(),/週會|B 的回答/);
      await go(B);
      assert.equal(await answer.inputValue(),'B 的回答');
      assert.doesNotMatch(await smart.textContent(),/三點|用條列/);
      assert.equal(await count(),beforeA+2);
      // A's result arrives while B is on screen. It is drawn into A only.
      await go(A);
      await stop.click();
      assert.match(await settings.textContent(),/6\.3 Astra · 中/,'a closed panel follows the saved choice');
      await change({draft:meeting+'，每點一句'});
      await rebuild.click();
      await sending();
      assert.equal((await last()).model,'gpt-6.3-astra:medium');
      await go(B);
      await finishSend();
      await page.waitForTimeout(300);
      assert.doesNotMatch(await page.locator('form').innerText(),/三點|每點一句/);
      assert.equal(await answer.inputValue(),'B 的回答');
      await go({...A,draft:meeting+'，每點一句'});
      assert.ok(await answer.isVisible(),'shown on return without waiting');
      assert.match(await smart.textContent(),/1 次請求/);
      await page.waitForTimeout(300);
      assert.equal(await count(),beforeA+3,'no request on return');
      // E1: a failure while away is shown on return, without a retry.
      await stop.click();
      await change({draft:meeting+'（失敗）'});
      await page.evaluate(()=>window.fail='busy');
      const linksFail=await links();
      await rebuild.click();
      await sending();
      await go(B);
      await finishSend();
      await page.waitForTimeout(300);
      await go({...A,draft:meeting+'（失敗）'});
      assert.match(await smart.textContent(),/暫時忙碌[\s\S]*原稿保留/);
      assert.equal(await use.count(),0);
      await page.waitForTimeout(300);
      assert.equal(await count(),beforeA+4);
      assert.equal(await links(),linksFail+1);
      await page.evaluate(()=>window.fail=false);
      // E1: A's draft changed while away. The old panel and its request are dropped.
      await stop.click();
      await rebuild.click();
      await sending();
      await go(B);
      await go({...A,draft:meeting+'（已改）'});
      assert.equal(await shown.count(),0);
      assert.equal(await page.evaluate(()=>sendSignal.aborted),true);
      await finishSend();
      await page.waitForTimeout(300);
      assert.equal(await shown.count(),0);
      await untouched('Escape');
      assert.equal(await count(),beforeA+5);
      // A result that arrives while T3 is still loading A waits, then shows once.
      const loading={...A,draft:meeting+'（已改）',ready:false,rows:null,run:null};
      const loadedA={ready:true,rows:[prior],run:'r1'};
      await rebuild.click();
      await sending();
      await go(B);
      await go(loading);
      await finishSend();
      await page.waitForTimeout(300);
      assert.match(await smart.textContent(),/正在重建/);
      await change(loadedA);
      await use.waitFor();
      assert.equal(await count(),beforeA+6);
      // Applying while A loads does nothing and keeps the panel.
      await go(B);
      await go(loading);
      await use.click();
      assert.ok(await smart.isVisible());
      assert.equal(await field.textContent(),meeting+'（已改）');
      await change(loadedA);
      assert.ok(await use.isVisible());
      // An error that arrives while A loads shows once A is loaded, without a retry.
      const retried={...loading,draft:meeting+'（重試）'};
      await stop.click();
      await change({draft:retried.draft});
      await page.evaluate(()=>window.fail='busy');
      await rebuild.click();
      await sending();
      await go(B);
      await go(retried);
      await finishSend();
      await page.waitForTimeout(300);
      assert.match(await smart.textContent(),/正在重建/);
      await change(loadedA);
      assert.match(await smart.textContent(),/暫時忙碌[\s\S]*原稿保留/);
      assert.equal(await count(),beforeA+7);
      await page.evaluate(()=>window.fail=false);
      // A's latest run is no longer completed, so T3 gives no run. Its rows end the wait.
      await stop.click();
      await rebuild.click();
      await sending();
      await go(B);
      await go({...retried,ready:true,run:null,rows:[prior,{sourceThreadId:'one',
        item:{type:'assistant_message',runId:'r1',text:'上次回答',streaming:false}}]});
      await finishSend();
      await use.waitFor();
      assert.equal(await count(),beforeA+8);
      // Loaded with a latest message that cannot be used: the stale rule clears it.
      await go(B);
      await go(retried);
      await change({...loadedA,rows:[{...prior,item:{...prior.item,attachments:[{name:'a'}]}}]});
      assert.equal(await shown.count(),0);
      await untouched('Escape');
      // A settings panel opened while A first loads is kept once it loads.
      await change(loading);
      await settings.click();
      await limits.waitFor();
      await go(B);
      await go(loading);
      await change(loadedA);
      assert.ok(await limits.isVisible());
      await stop.click();
      assert.equal(await count(),beforeA+8);
      // ponytail cap: a 9th parked conversation drops the oldest and aborts its request.
      await go(B);
      await stop.click();
      await go(A);
      await rebuild.click();
      await sending();
      for(let i=1;i<=9;i++){
        await go({scope:'c'+i,thread:'c'+i,project:'/tmp/demo',rows:[],run:null,draft:'草稿'+i},false);
        if(i<9)await settings.click();
      }
      assert.equal(await page.evaluate(()=>sendSignal.aborted),true);
      await finishSend();
      await go({scope:'c1',thread:'c1',project:'/tmp/demo',rows:[],run:null,draft:'草稿1'});
      assert.equal(await shown.count(),1);
      await go(A);
      assert.equal(await shown.count(),0);
      await page.evaluate(()=>window.paused=false);
      assert.deepEqual(await page.evaluate(()=>sent),[]);
      assert.doesNotMatch(await page.evaluate(()=>JSON.stringify([localStorage,sessionStorage])),
        /讀書會|合成|用試算表|只用代號|做一個程式|請寄信|要輸出什麼格式|三點|週會|用條列/);
      assert.deepEqual(issues,[]);
      console.log('PASS smart',width,zoom,'offline calls',await count());
      return;
    }
    const reply=(run,item={})=>({thread:'one',run,rows:[{sourceThreadId:'one',
      item:{runId:run,type:'assistant_message',text:question,streaming:false,phase:'final_answer',...item}}]});
    // Former local continuation inputs: a recommended answer, typed prefixes,
    // multiple lines, an unknown project and T3's own Suggest next.
    for(const patch of [{project,draft:'',...reply('first')},{draft:'1 全'},{draft},{draft:'幫我改善手機版'},
        {draft:draft+'\n第二行'},{draft:'為什麼我打字沒有灰字？',project:'/tmp/unknown',...reply('new',{text:'一般回答'})},
        {draft:'',native:'原生建議'},{draft:'1 全',native:null}]){
      await change(patch);
      const before=await geometry();
      await absent();
      for(const key of ['Tab','Escape'])await untouched(key);
      await untouched('Tab',{shiftKey:true});
      for(const key of ['a','z','Tab'])await untouched(key,{metaKey:true});
      assert.deepEqual(await geometry(),before);
    }
    await field.press('Tab');
    await field.press('Escape');
    assert.equal(await field.textContent(),'1 全');
    await field.press('Enter');
    assert.deepEqual(await page.evaluate(()=>sent),['1 全']);
    await change({draft:'幫我做',project:'/tmp/test'});
    for(const char of '一個程式'){
      await page.waitForTimeout(100);
      await page.keyboard.insertText(char);
    }
    await absent();
    assert.equal(await field.textContent(),'幫我做一個程式');
    assert.ok(await rebuild.isEnabled());
    await field.dispatchEvent('compositionstart');
    assert.ok(await rebuild.isDisabled());
    await untouched('Tab');
    await field.dispatchEvent('compositionend');
    assert.ok(await rebuild.isEnabled());
    await absent();
    assert.deepEqual(await page.evaluate(()=>({...localStorage})),{});
    await page.evaluate(()=>window.destroy());
    assert.equal(await page.locator('.gs-bar,.gs-smart').count(),0);
    assert.deepEqual(await page.evaluate(()=>sent),['1 全']);
    assert.deepEqual(issues,[]);
    assert.equal(await page.evaluate(()=>window.links.length),0,'typing must not wake the local service');
    console.log('PASS',width,zoom,'unexpected requests: 0');
  } finally {await page.close()}
}

const home=fs.mkdtempSync(path.resolve(src,'../.local/wk-'));
let browser;
try {
  browser=await browserFor(home);
  console.log('WebKit',browser.version());
  for (const width of [390,1440]) for (const zoom of [1,0.5]) {
    await check(browser,width,zoom,true);
    await check(browser,width,zoom);
  }
} finally {
  try {await browser?.close()} finally {fs.rmSync(home,{recursive:true,force:true})}
}
