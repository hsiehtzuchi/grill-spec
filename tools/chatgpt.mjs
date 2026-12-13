// Personal, local Sign in with ChatGPT client. No access to Codex or T3 credentials.
// https://developers.openai.com/siwc/token-sharing-open-source/sign-in
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createHash,createPublicKey,randomBytes,randomUUID,verify} from 'node:crypto';
import {createServer} from 'node:http';
import {once} from 'node:events';

const issuer='https://auth.openai.com';
const resource='https://api.openai.com/v1';
const dynamic='dynamic_agent_client';
const required=['resource.invoke','chatgpt.tokens.use.direct'];
const opaque=()=>randomBytes(32).toString('base64url');
const present=s=>typeof s==='string' && !!s.trim();
const local=path.join(os.homedir(),'Library/Application Support/GrillSpec/account');
const legacy=path.resolve(import.meta.dirname,'../.local/chatgpt');
function check(ok,message='ChatGPT 授權驗證失敗。'){
  if(!ok)throw Error(message);
}

function privatePath(p,directory){
  const st=fs.lstatSync(p);
  check((directory?st.isDirectory():st.isFile() && st.nlink===1) &&
    st.uid===process.getuid() && (st.mode&0o777)===(directory?0o700:0o600) &&
    fs.realpathSync(p)===p,'授權資料路徑或權限不符。');
}
function read(dir,create=false){
  if(!fs.lstatSync(dir,{throwIfNoEntry:false})){
    if(!create)return null;
    check(fs.realpathSync(path.dirname(dir))===path.dirname(dir));
    fs.mkdirSync(dir,{mode:0o700});
  }
  privatePath(dir,true);
  const file=path.join(dir,'profiles.json');
  if(!fs.lstatSync(file,{throwIfNoEntry:false}))return null;
  privatePath(file,false);
  try {return JSON.parse(fs.readFileSync(file,'utf8'))}
  catch {throw Error('無法讀取專用授權。')}
}
function save(dir,store){
  privatePath(dir,true);
  const tmp=path.join(dir,randomUUID());
  try {
    fs.writeFileSync(tmp,JSON.stringify(store),{mode:0o600,flag:'wx',flush:true});
    privatePath(tmp,false);
    fs.renameSync(tmp,path.join(dir,'profiles.json'));
  } finally {fs.rmSync(tmp,{force:true})}
}

// The fixed, exclusive port serializes profile changes and rotating refreshes across
// processes, and is released by the OS even if a command is abruptly terminated.
async function exclusive(port,fn){
  const server=createServer({requestTimeout:10000});
  try {
    server.listen({host:'127.0.0.1',port,exclusive:true});
    await once(server,'listening').catch(()=>{throw Error('已有授權操作或本機連接埠被占用。')});
    return await fn(server);
  } finally {
    server.close();
    server.closeAllConnections();
  }
}

// Only this app's previous private store is eligible. Install once, preserve
// the original on failure, and never maintain two independent refresh records.
export async function migrateAccount(from=legacy,to=local,port=49733){
  return exclusive(port,()=>{
    privatePath(path.dirname(to),true);
    const source=path.join(from,'profiles.json');
    const dest=path.join(to,'profiles.json');
    if(!fs.lstatSync(source,{throwIfNoEntry:false})){
      check(read(to),'找不到舊有授權。');
      return;
    }
    const old=read(from);
    check(old?.profiles?.[old.active]?.access);
    const existing=read(to,true);
    const bytes=fs.readFileSync(source);
    if(!existing){
      const tmp=path.join(to,randomUUID());
      try{
        fs.writeFileSync(tmp,bytes,{mode:0o600,flag:'wx',flush:true});
        privatePath(tmp,false);
        fs.linkSync(tmp,dest);
      }finally{fs.rmSync(tmp,{force:true})}
    }
    privatePath(dest,false);
    privatePath(source,false);
    check(fs.readFileSync(dest).equals(bytes)&&fs.readFileSync(source).equals(bytes));
    fs.unlinkSync(source);
  });
}

async function identity(jwt,id,nonce,request,signal){
  const parts=jwt.split('.');
  check(parts.length===3 && parts.every(p=>/^[\w-]+$/.test(p)));
  const decode=s=>JSON.parse(Buffer.from(s,'base64url').toString('utf8'));
  const header=decode(parts[0]);
  check(header.alg==='RS256' && present(header.kid) && !header.crit);
  const jwks=await request(issuer+'/.well-known/jwks.json',{signal,redirect:'error',cache:'no-store'});
  check(jwks.ok);
  const keys=(await jwks.json()).keys.filter(k=>k.kid===header.kid && k.kty==='RSA' &&
    (!k.use||k.use==='sig') && (!k.alg||k.alg==='RS256'));
  check(keys.length===1);
  const key=createPublicKey({key:keys[0],format:'jwk'});
  check(verify('RSA-SHA256',Buffer.from(parts[0]+'.'+parts[1]),key,Buffer.from(parts[2],'base64url')));
  const claims=decode(parts[1]);
  const now=Date.now()/1000;
  const aud=[claims.aud].flat();
  check(claims.iss===issuer && present(claims.sub) && aud.includes(id) &&
    (aud.length===1 && claims.azp===undefined || claims.azp===id) &&
    Number.isSafeInteger(claims.exp) && claims.exp>now &&
    Number.isSafeInteger(claims.iat) && claims.iat<=now+60 &&
    (claims.nbf===undefined || (Number.isSafeInteger(claims.nbf)&&claims.nbf<=now)) &&
    (!nonce || claims.nonce===nonce));
  return claims.sub;
}

async function exchange(params,previous,nonce,request,signal){
  const refresh=params.grant_type==='refresh_token';
  try {
    const now=Date.now();
    const res=await request(issuer+'/api/accounts/oauth/token',{
      method:'POST',body:new URLSearchParams({...params,resource}),signal,redirect:'error',cache:'no-store'
    });
    check(res.ok);
    const data=await res.json();
    const scopes=refresh && data.scope===undefined ? previous.scopes : data.scope.split(/\s+/);
    check(required.every(s=>scopes.includes(s)) && /^Bearer$/i.test(data.token_type) &&
      present(data.access_token) && Number.isSafeInteger(data.expires_in) && data.expires_in>90);
    const refreshToken=data.refresh_token??(refresh?previous.refresh:null);
    check(present(refreshToken));
    const subject=refresh && data.id_token===undefined ? previous.subject :
      await identity(data.id_token,params.client_id,nonce,request,signal);
    check(!previous || previous.subject===subject);
    return {client:params.client_id,subject,scopes,access:data.access_token,refresh:refreshToken,
      idToken:data.id_token??previous.idToken,expires:now+data.expires_in*1000};
  } catch {
    throw Error('授權交換或驗證失敗，請檢查 ChatGPT 方案授權與網路。');
  }
}

async function authorize(server,store,old,show,signal){
  const state=opaque(),nonce=opaque(),verifier=opaque(),start='/start/'+opaque();
  const host='127.0.0.1:'+server.address().port;
  const origin='http://'+host;
  const redirect_uri=origin+'/auth/callback';
  const query=new URLSearchParams({
    client_id:old?.client??dynamic,ext_agent_host_id:store.host,
    ...(old?{id_token_hint:old.idToken}:{agent_name_hint:'Grill Spec'}),
    redirect_uri,response_type:'code',resource,scope:'openid profile email offline_access '+required.join(' '),
    state,nonce,code_challenge_method:'S256',code_challenge:createHash('sha256').update(verifier).digest('base64url')
  });
  let started=false,done=false;
  const pending=new Promise((resolve,reject)=>{
    const abort=()=>reject(Error('已取消或登入逾時。'));
    signal.addEventListener('abort',abort,{once:true});
    server.on('request',(req,res)=>{
      res.setHeader('Cache-Control','no-store');
      res.setHeader('Referrer-Policy','no-referrer');
      res.setHeader('Content-Type','text/plain;charset=utf-8');
      if(done||req.method!=='GET'||req.headers.host!==host)return res.writeHead(403).end();
      if(!started && req.url===start){
        started=true;
        return res.writeHead(302,{Location:issuer+'/api/accounts/authorize?'+query}).end();
      }
      if(!started || !req.url.startsWith('/auth/callback?'))return res.writeHead(404).end();
      const p=new URLSearchParams(req.url.slice(req.url.indexOf('?')+1));
      if(p.get('state')!==state || ['state','client_id','code','error'].some(k=>p.getAll(k).length>1))
        return res.writeHead(400).end();
      done=true;
      res.once('close',()=>{if(!res.writableFinished)abort()});
      const client_id=p.get('client_id')??old?.client;
      const code=p.get('code');
      const valid=!p.has('error') && present(code) && present(client_id) && client_id!==dynamic &&
        (old ? old.client===client_id : !store.profiles.some(x=>x.client===client_id));
      res.writeHead(valid?200:400).end('請回終端機查看結果，可關閉此頁。',()=>{
        signal.removeEventListener('abort',abort);
        if(!valid)return reject(Error('已取消或登入資料不符。'));
        resolve({nonce,params:{grant_type:'authorization_code',client_id,code,code_verifier:verifier,redirect_uri}});
      });
    });
  });
  // Only the local one-time URL is shown. Never print an ID-token hint.
  show(origin+start);
  return pending;
}

export function chatGPT({dir=local,port=49733,request=fetch}={}){
  const active=s=>s?.profiles[s.active];
  const valid=p=>present(p?.access) && required.every(s=>p.scopes.includes(s)) && p.expires>Date.now()+90000;
  return {
    binding(){
      const store=read(dir);
      const profile=active(store);
      if(!profile||!required.every(s=>profile.scopes.includes(s)))return null;
      return createHash('sha256').update(JSON.stringify([store.host,profile.client,profile.subject])).digest('hex');
    },
    stillActive(token){
      const p=active(read(dir));
      return valid(p) && p.access===token;
    },
    status(){const s=read(dir);return {count:s?.profiles.length??0,active:s?s.active+1:0}},
    use(index){
      return exclusive(port,()=>{
        const s=read(dir);
        check(Number.isSafeInteger(index) && index>0 && s?.profiles[index-1],'找不到這個帳戶編號。');
        s.active=index-1;
        save(dir,s);
      });
    },
    login(show,{add=false,signal=AbortSignal.timeout(300000)}={}){
      return exclusive(port,async server=>{
        signal.throwIfAborted();
        let s=read(dir,true);
        if(!s){s={host:'urn:uuid:'+randomUUID(),profiles:[],active:-1};save(dir,s)}
        const old=add?null:active(s);
        const {params,nonce}=await authorize(server,s,old,show,signal);
        const current=await exchange(params,old,nonce,request,AbortSignal.any([signal,AbortSignal.timeout(20000)]));
        if(!old)s.active=s.profiles.length;
        s.profiles[s.active]=current;
        save(dir,s);
        return s.active+1;
      });
    },
    async token(signal=AbortSignal.timeout(20000)){
      signal.throwIfAborted();
      const p=active(read(dir));
      check(p && required.every(k=>p.scopes.includes(k)),'Grill Spec 尚未取得 ChatGPT 方案授權。');
      if(valid(p))return p.access;
      return exclusive(port,async server=>{
        server.on('request',(_,res)=>res.writeHead(403).end());
        const s=read(dir);
        const old=active(s);
        check(old?.client===p.client && old.subject===p.subject);
        if(valid(old))return old.access;
        // A provider may rotate the token even if the user closes the preview.
        // Complete the local save but do not continue with a cancelled request.
        signal.throwIfAborted();
        const next=await exchange({grant_type:'refresh_token',refresh_token:old.refresh,client_id:old.client},
          old,null,request,AbortSignal.timeout(20000));
        s.profiles[s.active]=next;
        save(dir,s);
        signal.throwIfAborted();
        return next.access;
      });
    }
  };
}
export const planToken=chatGPT().token;

if(import.meta.main){
  try {
    const client=chatGPT();
    const [command,index]=process.argv.slice(2);
    if(command==='migrate'){
      await migrateAccount();
      console.log('本機授權存放位置已核對。');
      process.exit(0);
    }
    check(process.stdout.isTTY && process.stdin.isTTY,'請使用互動終端機。');
    if(command==='login'||command==='add'){
      const selected=await client.login(url=>console.log('Continue with ChatGPT · 請本人於五分鐘內在本機瀏覽器開啟，勿轉傳\n'+url),{add:command==='add'});
      console.log('已連結 ChatGPT 帳戶 '+selected+'。');
    }else{
      if(command==='use')await client.use(Number(index));
      else check(command==='status','請指定 login、add、use 編號或 status。');
      const {count,active}=client.status();
      console.log('已登記 '+count+' 個帳戶。'+(active?'目前使用編號 '+active+'。':''));
    }
  }catch{
    console.error('未完成操作。請確認本機連接埠 49733 可用，並在互動終端執行 node tools/chatgpt.mjs login 授權。');
    process.exitCode=1;
  }
}
