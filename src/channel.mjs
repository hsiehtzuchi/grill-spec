// A fresh, local pairing secret authenticates and encrypts each request.
// The relay never receives T3 cookies, account details, paths or thread identifiers.
const utf8=new TextEncoder();
export const relayPort=49732;
export async function pairing(code) {
  if(!/^[a-f0-9]{32}$/.test(code))throw Error('pairing');
  const bytes=Uint8Array.from(code.match(/../g),pair=>parseInt(pair,16));
  return crypto.subtle.importKey('raw',bytes,'AES-GCM',false,['encrypt','decrypt']);
}
export async function seal(key,value,context) {
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const encrypted=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:utf8.encode(context)},key,utf8.encode(JSON.stringify(value)));
  return new Uint8Array([...iv,...new Uint8Array(encrypted)]);
}
export async function unseal(key,bytes,context) {
  const data=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.slice(0,12),additionalData:utf8.encode(context)},key,bytes.slice(12));
  return JSON.parse(new TextDecoder().decode(data));
}

// The local publisher pins a public point in a separate asset. The browser's
// non-exportable private key stays in this T3 profile across renderer reloads.
const deviceAlgorithm={name:'ECDH',namedCurve:'P-256'};
export const devicePort=49734;
const toHex=bytes=>Array.from(new Uint8Array(bytes),v=>v.toString(16).padStart(2,'0')).join('');
export async function makeDevice(){
  const kp=await crypto.subtle.generateKey(deviceAlgorithm,false,['deriveKey']);
  return {point:toHex(await crypto.subtle.exportKey('raw',kp.publicKey)),secret:kp.privateKey};
}
export async function deviceKey(secret,point) {
  if(typeof point!=='string'||!/^04[0-9a-f]{128}$/.test(point))throw Error('point');
  const bytes=Uint8Array.from(point.match(/../g),p=>parseInt(p,16));
  const publicKey=await crypto.subtle.importKey('raw',bytes,deviceAlgorithm,false,[]);
  return crypto.subtle.deriveKey({name:'ECDH',public:publicKey},secret,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
export async function fingerprint(point){
  return toHex(await crypto.subtle.digest('SHA-256',utf8.encode(point))).slice(0,32);
}
let volatileIdentity;
async function localIdentity(){
  if(volatileIdentity)return volatileIdentity;
  const candidate=await makeDevice();
  return new Promise((resolve,reject)=>{
    const open=indexedDB.open('grill-spec-device-v1',1);
    open.onupgradeneeded=()=>open.result.createObjectStore('identity');
    open.onerror=()=>reject(open.error);
    open.onsuccess=()=>{
      const db=open.result;
      const tx=db.transaction('identity','readwrite');
      const store=tx.objectStore('identity');
      const read=store.get('desktop');
      read.onsuccess=()=>{
        if(read.result)return;
        try{store.add(candidate,'desktop')}
        catch(error){
          // Keychain-free WebKit cannot clone a CryptoKey. Keep its test
          // identity non-exportable and in memory. Desktop must persist it.
          if(error.name==='DataCloneError' && location.protocol!=='t3code:'){
            volatileIdentity??=candidate;
          }else{reject(error);tx.abort()}
        }
      };
      tx.oncomplete=()=>{db.close();resolve(read.result??volatileIdentity??candidate)};
      tx.onabort=()=>{db.close();reject(tx.error)};
    };
  });
}
const localOptions={credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',cache:'no-store'};
async function localPost(route,body,signal){
  signal.throwIfAborted();
  const response=await fetch('http://127.0.0.1:'+devicePort+route,{
    ...localOptions,method:'POST',body,signal,headers:{'Content-Type':'application/octet-stream'}
  });
  if(!response.ok || Number(response.headers.get('Content-Length'))>100000)throw Error('relay');
  return new Uint8Array(await response.arrayBuffer());
}
export async function connectDevice(signal) {
  const timeout=AbortSignal.any([signal,AbortSignal.timeout(12000)]);
  const pin=await fetch('/assets/grill-spec-host.json',{...localOptions,signal:timeout});
  if(!pin.ok)throw Error('pin');
  const {point,secret}=await localIdentity();
  const key=await deviceKey(secret,(await pin.json()).point);
  const nonce=crypto.randomUUID();
  const body=utf8.encode(JSON.stringify({point,nonce}));
  const data=await unseal(key,await localPost('/connect',body,timeout),'connect:'+nonce);
  if(data.previewStatus==='unpaired')
    throw Object.assign(Error('device'),{previewStatus:'unpaired',fingerprint:await fingerprint(point)});
  if(data.previewStatus==='account')
    throw Object.assign(Error('account'),{previewStatus:'account'});
  if(!/^[0-9a-f]{32}$/.test(data.code)||!/^[0-9a-f]{64}$/.test(data.account))throw Error('device');
  return data;
}
export async function sendPreview({model,input,instructions},connection,signal) {
  const key=await pairing(connection.code);
  const id=crypto.randomUUID();
  const body=await seal(key,{id,at:Date.now(),model,input,instructions},'request');
  if(body.byteLength>1048576)throw Object.assign(Error('size'),{previewStatus:'size'});
  const data=await unseal(key,await localPost('/rebuild',body,signal),id);
  if(['busy','quota','account','unpaired','model'].includes(data.previewStatus))
    throw Object.assign(Error('模型未完成。'),{previewStatus:data.previewStatus});
  return data;
}
