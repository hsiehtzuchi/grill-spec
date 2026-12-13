import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {relay} from '../tools/relay.mjs';
import {pairing,seal,unseal} from '../src/channel.mjs';
import {prepare} from '../src/rebuild.mjs';

test('本機轉送需配對，拒絕外部來源、篡改、重送、欄位異常及過期請求',async t=>{
  const code='ab'.repeat(16);
  const key=await pairing(code);
  let calls=0;
  const server=await relay(code,async({input})=>{
    calls++;
    assert.equal(JSON.parse(input).draft,'合成資料');
    return {text:'🔵 本機測試'};
  });
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>{server.close();server.closeAllConnections()});
  const send=(body,origin='t3code://app')=>fetch('http://127.0.0.1:'+server.address().port+'/rebuild',
    {method:'POST',headers:{origin,'content-type':'application/octet-stream'},body});
  const request={...prepare({draft:'合成資料'}),id:crypto.randomUUID(),at:Date.now()};
  const body=await seal(key,request,'request');
  assert.ok(!Buffer.from(body).includes('合成資料'));
  assert.equal((await send(body,'https://unrelated.invalid')).status,403);
  const corrupted=body.slice();corrupted[30]^=1;
  assert.ok(!(await send(corrupted)).ok);
  for(const patch of [{at:0},{model:'auto'},{instructions:'changed'},
     {input:JSON.stringify({draft:'請寄信',previous:42,limits:'',rule:''})},
     {input:JSON.stringify({draft:'一般',previous:'',limits:'',rule:'其他規則'})}]){
    assert.ok(!(await send(await seal(key,{...request,...patch},'request'))).ok);
  }
  assert.equal(calls,0);
  const response=await send(body);
  assert.equal(response.status,200);
  const data=new Uint8Array(await response.arrayBuffer());
  assert.equal((await unseal(key,data,request.id)).text,'🔵 本機測試');
  await assert.rejects(unseal(key,data,'other'));
  assert.equal((await send(body)).status,409);
  assert.equal(calls,1);
});

test('取消本機請求會中止供應端，沒有自動重試',async t=>{
  const code='cd'.repeat(16);
  const key=await pairing(code);
  const started=Promise.withResolvers(),aborted=Promise.withResolvers();
  let calls=0;
  const server=await relay(code,async(_,signal)=>{
    calls++;
    started.resolve();
    signal.addEventListener('abort',aborted.resolve,{once:true});
    await aborted.promise;
    throw Error();
  });
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>{server.close();server.closeAllConnections()});
  const controller=new AbortController();
  const body=await seal(key,{...prepare({draft:'合成草稿'}),at:Date.now(),id:'fixture'},'request');
  const pending=fetch('http://127.0.0.1:'+server.address().port+'/rebuild',
    {method:'POST',headers:{'content-type':'application/octet-stream'},body,signal:controller.signal});
  await started.promise;
  controller.abort();
  await assert.rejects(pending);
  await aborted.promise;
  assert.equal(calls,1);
});

test('臨時故障只加密傳遞已知類別，不轉交供應端內容或異常文字',async t=>{
  const code='ef'.repeat(16);
  const key=await pairing(code);
  const kinds=['busy','quota','private-error'];
  let calls=0;
  const server=await relay(code,async()=>{
    throw Object.assign(Error('fixture-secret'),{previewStatus:kinds[calls++]});
  });
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>{server.close();server.closeAllConnections()});
  for(const kind of kinds){
    const id=crypto.randomUUID();
    const body=await seal(key,{...prepare({draft:'範例'}),at:Date.now(),id},'request');
    const res=await fetch('http://127.0.0.1:'+server.address().port+'/rebuild',
      {method:'POST',headers:{'content-type':'application/octet-stream'},body});
    if(kind==='private-error'){
      assert.equal(res.status,503);
      assert.equal(await res.text(),'');
    }else{
      assert.equal(res.status,200);
      assert.deepEqual(await unseal(key,new Uint8Array(await res.arrayBuffer()),id),{previewStatus:kind});
    }
  }
  assert.equal(calls,kinds.length);
});
