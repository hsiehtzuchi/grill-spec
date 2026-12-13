import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import {deviceStore} from '../tools/device.mjs';
import {planProvider} from '../tools/provider.mjs';
import {createService} from '../tools/ondemand.mjs';
import {chatGPT,migrateAccount} from '../tools/chatgpt.mjs';
import {prepare} from '../src/rebuild.mjs';
import {makeDevice,deviceKey,fingerprint,pairing,seal,unseal} from '../src/channel.mjs';

const account='a'.repeat(64);
function setup(t){
  const dir=fs.mkdtempSync(path.resolve(import.meta.dirname,'../.local/key-test-'));
  t.after(()=>fs.rmSync(dir,{force:true,recursive:true}));
  const store=deviceStore(dir);
  const point=store.init();
  const state={dir,point,store,account,models:0,tokens:0};
  const profile=state.profile={binding:()=>state.account,token:async()=>{state.tokens++;return 'fixture'},stillActive:()=>true};
  const provider=async()=>async({input})=>{
    state.models++;assert.equal(JSON.parse(input).draft,'合成測試');
    return {text:'🔵 合成預覽'};
  };
  state.start=async (idleMs=30000,makeProvider=provider)=>{
    const s=state.server=await createService({store,profile,provider:makeProvider,idleMs});
    s.listen(0,'127.0.0.1');await once(s,'listening');
    t.after(()=>{s.close();s.closeAllConnections()});
    state.post=(route,body,origin='t3code://app')=>fetch('http://127.0.0.1:'+s.address().port+'/'+route,
      {method:'POST',headers:{'content-type':'application/octet-stream',...(origin?{origin}:{})},body});
    return s;
  };
  return state;
}
async function hello(state,device){
  const key=await deviceKey(device.secret,state.point);
  const nonce=crypto.randomUUID();
  const res=await state.post('connect',JSON.stringify({point:device.point,nonce}),'');
  assert.equal(res.status,200);
  assert.equal(res.headers.get('access-control-allow-origin'),'t3code://app');
  const bytes=new Uint8Array(await res.arrayBuffer());
  await assert.rejects(unseal(key,bytes,'connect:'+crypto.randomUUID()));
  return unseal(key,bytes,'connect:'+nonce);
}
async function packet(session,model){
  const plan=prepare({draft:'合成測試',model});
  const id=crypto.randomUUID(),key=await pairing(session.code);
  const body=await seal(key,{...plan,id,at:Date.now()},'request');
  return {body,read:async res=>unseal(key,new Uint8Array(await res.arrayBuffer()),id)};
}
test('T3 裝置信任、來源拒絕、換帳戶、撤銷均阻止越權',async t=>{
  const s=setup(t),one=await makeDevice(),other=await makeDevice();
  assert.equal(one.secret.extractable,false);
  assert.equal(s.store.init(),s.point);
  await s.start();
  assert.equal((await s.post('connect','{}','https://example.invalid')).status,403);
  assert.deepEqual(await hello(s,one),{previewStatus:'unpaired'});
  s.store.approve(await fingerprint(one.point),account);
  const otherId=await fingerprint(other.point);assert.throws(()=>s.store.approve(otherId,account));
  assert.deepEqual(await hello(s,other),{previewStatus:'unpaired'});
  const active=await hello(s,one);
  assert.match(active.account,/^[0-9a-f]{64}$/);
  assert.equal(s.tokens,0);
  for(const mode of ['unauthorized-model','switch','revoke']){
    const p=await packet(active,mode==='unauthorized-model'?'gemini-4-neon-high':undefined);
    s.account=mode==='switch'?'b'.repeat(64):account;
    if(mode==='revoke')s.store.revoke();
    const reply=await p.read(await s.post('rebuild',p.body));
    assert.equal(reply.previewStatus,mode==='revoke'?'unpaired':'account');
  }
  assert.equal(s.models,0);assert.equal(s.tokens,0);
  s.store.approve(otherId,account);
  const fresh=await hello(s,other);
  assert.notEqual(fresh.code,active.code);
  assert.notEqual(fresh.account,active.account);
  assert.ok(!(await s.post('rebuild',(await packet(active)).body)).ok);
  const q=await packet(fresh);
  assert.equal((await q.read(await s.post('rebuild',q.body))).text,'🔵 合成預覽');
});
test('一次確認一次請求，閒置後可重新喚醒，舊封包跨程序失效',async t=>{
  const s=setup(t),device=await makeDevice();
  s.store.approve(await fingerprint(device.point),account);
  const old=await s.start(250);
  const session=await hello(s,device);
  const p=await packet(session);
  assert.equal((await p.read(await s.post('rebuild',p.body))).text,'🔵 合成預覽');
  assert.equal((await s.post('rebuild',p.body)).status,409);
  await once(old,'close');
  await s.start();
  const newer=await hello(s,device);
  assert.notEqual(session.code,newer.code);
  assert.equal(newer.account,session.account);
  assert.ok(!(await s.post('rebuild',p.body)).ok);
  assert.equal(s.models,1);
});
test('同時兩個重建共用一次授權刷新，各生成一次',async t=>{
  const s=setup(t),device=await makeDevice();
  s.store.approve(await fingerprint(device.point),account);
  const started=Promise.withResolvers(),gate=Promise.withResolvers();
  s.profile.token=async()=>{s.tokens++;started.resolve();await gate.promise;return 'fixture'};
  await s.start();
  const session=await hello(s,device);
  const p=await packet(session),q=await packet(session);
  const first=s.post('rebuild',p.body);
  await started.promise;
  const second=s.post('rebuild',q.body);
  await new Promise(resolve=>setTimeout(resolve,300));
  gate.resolve();
  assert.equal((await p.read(await first)).text,'🔵 合成預覽');
  assert.equal((await q.read(await second)).text,'🔵 合成預覽');
  assert.equal(s.tokens,1);
  assert.equal(s.models,2);
});
test('只搬移專用帳戶，保留原授權、拒絕覆寫異帳戶與捷徑',async t=>{
  const {dir}=setup(t);
  const old=path.join(dir,'legacy'),dest=path.join(dir,'account');
  const file=d=>path.join(d,'profiles.json');
  const seed={host:'test',active:0,profiles:[{access:'fake',subject:'a',client:'one',scopes:['resource.invoke','chatgpt.tokens.use.direct']}]};
  fs.mkdirSync(old,{mode:0o700});
  fs.writeFileSync(file(old),JSON.stringify(seed),{mode:0o600});
  const expected=chatGPT({dir:old}).binding();
  await migrateAccount(old,dest,0);
  assert.equal(chatGPT({dir:dest}).binding(),expected);
  assert.equal(fs.existsSync(file(old)),false);
  assert.equal(fs.statSync(file(dest)).mode&0o777,0o600);
  await migrateAccount(old,dest,0);
  fs.writeFileSync(file(old),JSON.stringify({...seed,host:'other'}),{mode:0o600});
  await assert.rejects(migrateAccount(old,dest,0));
  assert.ok(fs.existsSync(file(old)));
  assert.equal(chatGPT({dir:dest}).binding(),expected);
  fs.unlinkSync(file(old));fs.symlinkSync(file(dest),file(old));
  await assert.rejects(migrateAccount(old,dest,0));
});
test('同一連線可換方案模型，未提供時只回傳加密的 model 狀態',async t=>{
  const s=setup(t),device=await makeDevice(),calls=[];
  s.store.approve(await fingerprint(device.point),account);
  await s.start(30000,(token,signal)=>planProvider(token,signal,async(url,options)=>{
    if(url.endsWith('/models'))return Response.json({models:[{slug:'gpt-6.3-astra',visibility:'list'}]});
    const {model,reasoning}=JSON.parse(options.body);
    calls.push([model,reasoning.effort]);
    const response={model,status:'completed',output:[{type:'message',role:'assistant',status:'completed',
      content:[{type:'output_text',text:'🔵 合成預覽'}]}]};
    return new Response('data: '+JSON.stringify({type:'response.completed',response})+'\n\n');
  }));
  const session=await hello(s,device);
  for(const model of ['gpt-6.3-astra:high','gpt-6.2-sol:medium','gpt-6.3-astra:medium']){
    const p=await packet(session,model);
    const result=await p.read(await s.post('rebuild',p.body));
    if(model==='gpt-6.2-sol:medium')assert.deepEqual(result,{previewStatus:'model'});
    else assert.equal(result.text,'🔵 合成預覽');
  }
  assert.deepEqual(calls,[['gpt-6.3-astra','high'],['gpt-6.3-astra','medium']]);
});
