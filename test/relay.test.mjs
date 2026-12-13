import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createHash} from 'node:crypto';
import {pairing,seal} from '../src/channel.mjs';
import {prepare} from '../src/rebuild.mjs';
import {relay} from '../tools/relay.mjs';

test('舊版與兩種模式各自核對指令、輸入及加密封包大小',async t=>{
  const code='ef'.repeat(16),key=await pairing(code),calls=[];
  const server=await relay(code,async data=>{calls.push(data.input);return {text:'🔵 合成預覽'}});
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>{server.close();server.closeAllConnections()});
  const post=async body=>(await fetch('http://127.0.0.1:'+server.address().port+'/rebuild',{
    method:'POST',headers:{'content-type':'application/octet-stream'},body
  })).status;
  const packet=plan=>seal(key,{...plan,id:crypto.randomUUID(),at:Date.now()},'request');
  const draft='請整理測試範例';
  const legacy=prepare({draft}),spec=prepare({draft,mode:'spec'}),grill=prepare({draft,mode:'grill'});
  // ff57100 clients send the original instructions without a mode.
  assert.equal(createHash('sha256').update(legacy.instructions).digest('hex'),
    '88be4abc922195257888f526343dd4e275c4e3ba84dbb6b07ed3870a1bff307b');
  const oldInput={draft,previous:'',limits:'',rule:''};
  assert.equal(legacy.input,JSON.stringify(oldInput));
  for(const patch of [
    {instructions:grill.instructions},{instructions:legacy.instructions},{input:legacy.input},
    {input:JSON.stringify({...oldInput,mode:'auto'})},{input:JSON.stringify({mode:'spec',...oldInput})},
    {input:JSON.stringify({...oldInput,mode:'spec',extra:true})}
  ])assert.equal(await post(await packet({...spec,...patch})),400);
  assert.equal(await post(new Uint8Array(1048577)),400);
  assert.deepEqual(calls,[]);
  const text='合成文字'.repeat(2800);
  const large=prepare({draft:text,previous:text,limits:text,mode:'spec'});
  const body=await packet(large);
  assert.ok(body.length>100000 && body.length<=1048576);
  assert.equal(await post(body),200);
  for(const plan of [legacy,spec,grill])assert.equal(await post(await packet(plan)),200);
  assert.deepEqual(calls,[large.input,legacy.input,spec.input,grill.input]);
});

test('不同對話可同時重建，第 9 個同時請求被拒、空出後可送，重放仍被拒',{timeout:5000},async t=>{
  const code='ab'.repeat(16),key=await pairing(code),gate=Promise.withResolvers(),eight=Promise.withResolvers();
  let started=0;
  const server=await relay(code,async()=>{if(++started===8)eight.resolve();await gate.promise;return {text:'🔵 合成預覽'}});
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>{server.close();server.closeAllConnections()});
  const post=body=>fetch('http://127.0.0.1:'+server.address().port+'/rebuild',{
    method:'POST',headers:{'content-type':'application/octet-stream'},body}).then(r=>r.status);
  const packet=()=>seal(key,{...prepare({draft:'合成草稿',mode:'spec'}),id:crypto.randomUUID(),at:Date.now()},'request');
  const bodies=await Promise.all(Array.from({length:8},packet));
  const running=bodies.map(post);
  await eight.promise;
  const ninth=await packet();
  assert.equal(await post(ninth),409);
  gate.resolve();
  assert.deepEqual(await Promise.all(running),Array(8).fill(200));
  assert.equal(await post(ninth),200);
  assert.equal(started,9);
  assert.equal(await post(bodies[0]),409);
});
