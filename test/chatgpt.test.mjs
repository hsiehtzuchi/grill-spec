// Only fetch a local callback server, never follow redirects to the authorization service.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createHash,generateKeyPairSync,sign} from 'node:crypto';
import {chatGPT} from '../tools/chatgpt.mjs';

const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048});
const enc=value=>Buffer.from(JSON.stringify(value)).toString('base64url');
const local=url=>{
  assert.equal(new URL(url).hostname,'127.0.0.1');
  return fetch(url,{redirect:'manual'});
};
function fixture(t){
  const temp=fs.mkdtempSync(path.resolve(import.meta.dirname,'../.local/chatgpt-test-'));
  t.after(()=>fs.rmSync(temp,{recursive:true,force:true}));
  const dir=path.join(temp,'chatgpt');
  const file=path.join(dir,'profiles.json');
  const data={dir,file,requests:[],client:'issued-1'};
  const request=async (url,opts)=>{
    data.requests.push(url);
    assert.equal(opts.redirect,'error');
    if(data.fail)throw Error('private token example');
    if(url==='https://auth.openai.com/.well-known/jwks.json')
      return Response.json({keys:[{...publicKey.export({format:'jwk'}),kid:'key',use:'sig'}]});
    assert.equal(url,'https://auth.openai.com/api/accounts/oauth/token');
    const input=Object.fromEntries(opts.body);
    assert.equal(input.resource,'https://api.openai.com/v1');
    assert.equal(input.client_id,data.client);
    const common={access_token:data.client==='issued-1'?'fake':'second',refresh_token:'one',token_type:'Bearer',expires_in:3600};
    if(input.grant_type==='refresh_token'){
      data.onRefresh?.(opts.signal);
      assert.equal(input.refresh_token,'one');
      assert.ok(!('scope' in input));
      return Response.json({...common,access_token:'new',refresh_token:'two'});
    }
    assert.equal(input.grant_type,'authorization_code');
    assert.equal(input.code,'fixture');
    assert.equal(input.redirect_uri,data.auth.redirect_uri);
    assert.equal(createHash('sha256').update(input.code_verifier).digest('base64url'),data.auth.code_challenge);
    const now=Math.floor(Date.now()/1000);
    const str=enc({alg:'RS256',kid:'key'})+'.'+enc({iss:'https://auth.openai.com',aud:data.client,
      sub:'subject',nonce:data.auth.nonce,iat:now,exp:now+90,...data.claims});
    const sig=sign('RSA-SHA256',Buffer.from(str+(data.badSignature?'!':'')),privateKey);
    return Response.json({...common,id_token:str+'.'+sig.toString('base64url'),scope:data.scope??data.auth.scope});
  };
  data.app=chatGPT({dir,request,port:0});
  data.login=async ({add=false,signal,callback={},omit=false}={})=>{
    const {promise,resolve}=Promise.withResolvers();
    const pending=data.app.login(resolve,{add,signal});
    const start=await Promise.race([promise,pending]);
    const response=await local(start);
    assert.equal(response.status,302);
    assert.equal((await local(start)).status,404);
    const destination=new URL(response.headers.get('location'));
    assert.equal(destination.origin+destination.pathname,'https://auth.openai.com/api/accounts/authorize');
    const q=data.auth=Object.fromEntries(destination.searchParams);
    assert.equal(q.code_challenge_method,'S256');
    assert.ok(!q.code_verifier && q.state!==q.nonce);
    assert.equal(q.redirect_uri,new URL(start).origin+'/auth/callback');
    const endpoint=q.redirect_uri+'?';
    assert.equal((await local(endpoint+'state=wrong')).status,400);
    const reply={state:q.state,code:'fixture',...(!omit&&{client_id:data.client}),...callback};
    await Promise.all([local(endpoint+new URLSearchParams(reply)),pending]);
    return pending;
  };
  data.expire=()=>{
    const store=JSON.parse(fs.readFileSync(file));
    store.profiles[store.active].expires=Date.now()+50000;
    fs.writeFileSync(file,JSON.stringify(store));
  };
  return data;
}
test('未授權不開登入、不連線、不建檔，拒絕捷徑或寬鬆權限',async t=>{
  const f=fixture(t);
  await assert.rejects(f.app.token(),/尚未/);
  assert.ok(!fs.existsSync(f.dir));
  fs.symlinkSync(path.dirname(f.dir),f.dir);
  await assert.rejects(f.app.token(),/路徑/);
  fs.unlinkSync(f.dir);
  fs.mkdirSync(f.dir,{mode:0o700});
  fs.writeFileSync(f.file,'{}');
  fs.chmodSync(f.file,0o644);
  await assert.rejects(f.app.token(),/權限/);
  assert.deepEqual(f.requests,[]);
});
test('首次核對識別、方案權限與檔案模式，再登入沿用主機及已核發的識別碼',async t=>{
  const f=fixture(t);
  assert.equal(await f.login(),1);
  const first=f.auth;
  assert.equal(first.client_id,'dynamic_agent_client');
  assert.equal(first.agent_name_hint,'Grill Spec');
  assert.equal(fs.statSync(f.dir).mode&0o777,0o700);
  assert.equal(fs.statSync(f.file).mode&0o777,0o600);
  assert.equal(await f.app.token(),'fake');
  assert.equal(f.requests.length,2);
  await f.login({omit:true});
  assert.equal(f.auth.ext_agent_host_id,first.ext_agent_host_id);
  assert.notEqual(f.auth.state,first.state);
  assert.notEqual(f.auth.nonce,first.nonce);
  assert.equal(f.auth.client_id,f.client);
  assert.ok(!f.auth.agent_name_hint && f.auth.id_token_hint);
  await assert.rejects(f.login({callback:{client_id:'other'}}));
  f.claims={sub:'wrong'};
  await assert.rejects(f.login());
  assert.equal(await f.app.token(),'fake');
  f.client='issued-2';
  await f.login({add:true});
  assert.deepEqual(f.app.status(),{active:2,count:2});
  assert.equal(f.app.stillActive('fake'),false);
  assert.equal(f.app.stillActive('second'),true);
  await f.app.use(1);
  assert.equal(f.app.stillActive('second'),false);
  assert.equal(f.app.stillActive('fake'),true);
  f.expire();
  assert.equal(f.app.stillActive('fake'),false);
  assert.equal(f.app.status().active,1);
});
test('無效 ID、簽章、帳戶、時效及授權不可取用',async t=>{
  for(const patch of [{scope:'openid profile email'},{badSignature:true},
    ...[{iss:'unknown'},{aud:'other'},{azp:'other'},{exp:1},{nonce:'other'},{sub:''}].map(claims=>({claims}))]){
    const f=Object.assign(fixture(t),patch);
    await assert.rejects(f.login(),/驗證失敗/);
    await assert.rejects(f.app.token());
  }
});
test('拒絕授權或缺少已發行的用戶端編號，不交換憑證',async t=>{
  const f=fixture(t);
  for(const callback of [{error:'access_denied'},{client_id:''},{client_id:'dynamic_agent_client'}])
    await assert.rejects(f.login({callback}),/已取消/);
  assert.deepEqual(f.requests,[]);
});
test('同一埠同時登入遭拒，取消不交換',async t=>{
  const f=fixture(t);
  const controller=new AbortController();
  const {promise,resolve}=Promise.withResolvers();
  const pending=f.app.login(resolve,{signal:controller.signal});
  const url=new URL(await promise);
  const other=chatGPT({dir:f.dir,port:Number(url.port)});
  await assert.rejects(other.login(()=>assert.fail()),/占用/);
  controller.abort();
  await assert.rejects(pending,/已取消/);
  assert.deepEqual(f.requests,[]);
});
test('刷新一次、保存輪替結果、失敗不重試且不洩漏遠端錯誤',async t=>{
  const f=fixture(t);
  await f.login();
  f.expire();
  assert.equal(await f.app.token(),'new');
  assert.equal(JSON.parse(fs.readFileSync(f.file)).profiles[0].refresh,'two');
  assert.equal(await f.app.token(),'new');
  assert.equal(f.requests.length,3);
  f.expire();
  f.fail=true;
  await assert.rejects(f.app.token(),err=>/驗證失敗/.test(err.message)&&!err.message.includes('private'));
  assert.equal(f.requests.length,4);
});

test('取消時已開始的授權刷新必須完成保存，不能把新憑證送到後續請求',async t=>{
  const f=fixture(t);
  await f.login();f.expire();
  const controller=new AbortController();
  f.onRefresh=signal=>{controller.abort();signal.throwIfAborted()};
  await assert.rejects(f.app.token(controller.signal),{name:'AbortError'});
  assert.equal(await f.app.token(),'new');
  assert.equal(f.requests.length,3);
});
