// A publisher public point goes into the frontend. Never bundle the private
// half or any account material. Trust is only issued by the local operator.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {generateKeyPairSync,createPrivateKey,createPublicKey,randomUUID} from 'node:crypto';
import {deviceKey,fingerprint,seal} from '../src/channel.mjs';
import {chatGPT} from './chatgpt.mjs';

const home=path.join(os.homedir(),'Library/Application Support/GrillSpec');
const check=value=>{if(!value)throw Error('裝置信任資料無效。')};
function privatePath(file,dir=false){
  const stat=fs.lstatSync(file);
  check(stat.uid===process.getuid() && fs.realpathSync(file)===file &&
    (dir?stat.isDirectory():stat.isFile()&&stat.nlink===1) &&
    (stat.mode&0o777)===(dir?0o700:0o600));
}
export function deviceStore(dir=home){
  const signer=path.join(dir,'host.pem');
  const trust=path.join(dir,'device.json');
  const exists=file=>!!fs.lstatSync(file,{throwIfNoEntry:false});
  const identity=()=>{
    privatePath(dir,true);
    privatePath(signer);
    const key=createPrivateKey(fs.readFileSync(signer));
    const {x,y,crv}=createPublicKey(key).export({format:'jwk'});
    check(crv==='P-256');
    const point='04'+Buffer.from(x,'base64url').toString('hex')+Buffer.from(y,'base64url').toString('hex');
    return {point,key};
  };
  const read=()=>{
    privatePath(dir,true);
    if(!exists(trust))return null;
    privatePath(trust);
    return JSON.parse(fs.readFileSync(trust,'utf8'));
  };
  return {
    init(){
      if(!exists(dir)){
        check(fs.realpathSync(path.dirname(dir))===path.dirname(dir));
        fs.mkdirSync(dir,{mode:0o700});
      }
      privatePath(dir,true);
      if(!exists(signer)){
        check(!exists(trust));
        const {privateKey}=generateKeyPairSync('ec',{namedCurve:'prime256v1'});
        fs.writeFileSync(signer,privateKey.export({type:'pkcs8',format:'pem'}),{mode:0o600,flag:'wx',flush:true});
      }
      return identity().point;
    },
    point(){return identity().point},
    approve(id,account){
      check(/^[0-9a-f]{32}$/.test(id)&&/^[0-9a-f]{64}$/.test(account));
      const host=identity().point;
      const data={id,host,account,epoch:randomUUID()};
      fs.writeFileSync(trust,JSON.stringify(data),{mode:0o600,flag:'wx',flush:true});
    },
    revoke(){
      if(read())fs.unlinkSync(trust);
    },
    read,
    async host(){
      const {key,point}=identity();
      const secret=await crypto.subtle.importKey('pkcs8',key.export({format:'der',type:'pkcs8'}),
        {name:'ECDH',namedCurve:'P-256'},false,['deriveKey']);
      return {secret,point};
    }
  };
}

// No enrollment via HTTP. A captured connect request never reveals a session
// key: the response is encrypted to the client, bound to its fresh nonce.
export async function handshake(host,body,allow){
  const {point,nonce}=JSON.parse(body.toString());
  check(typeof nonce==='string'&&/^[0-9a-f-]{36}$/.test(nonce));
  const key=await deviceKey(host.secret,point);
  const data=allow(await fingerprint(point));
  return seal(key,data,'connect:'+nonce);
}

if(import.meta.main){
  try{
    const store=deviceStore();
    const [action,id]=process.argv.slice(2);
    if(action==='init')store.init();
    else if(action==='approve')store.approve(id,chatGPT().binding());
    else if(action==='revoke')store.revoke();
    else check(action==='status');
    const record=store.read();
    console.log(record?'已信任本機裝置，帳戶符合：'+(chatGPT().binding()===record.account):'尚未綁定 T3 裝置');
  }catch{
    console.error('請核對本機權限、公開指紋與帳戶。既有信任需先撤銷才可替換。');
    process.exitCode=1;
  }
}
