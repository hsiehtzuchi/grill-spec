import {createHash,randomBytes} from 'node:crypto';
import {once} from 'node:events';
import {devicePort} from '../src/channel.mjs';
import {chatGPT} from './chatgpt.mjs';
import {deviceStore,handshake} from './device.mjs';
import {isPlanModel,planProvider} from './provider.mjs';
import {relay} from './relay.mjs';

const fail=previewStatus=>{throw Object.assign(Error('裝置或授權不符。'),{previewStatus})};
export async function createService({store=deviceStore(),profile=chatGPT(),provider=planProvider,
  idleMs=90000}={}){
  const host=await store.host();
  // Scope the session secret to this process AND the exact enrollment. A
  // revoked browser cannot use its cached secret after a new enrollment.
  let epoch,code,cached;
  function authorized(expected){
    if(!expected||expected!==code)fail('unpaired');
    const record=store.read();
    if(!record||record.host!==host.point||record.epoch!==epoch)fail('unpaired');
    if(!record.account||profile.binding()!==record.account)fail('account');
  }
  const connect=body=>handshake(host,body,id=>{
    const record=store.read();
    if(record?.id!==id||record.host!==host.point)return {previewStatus:'unpaired'};
    if(!record.account||profile.binding()!==record.account)return {previewStatus:'account'};
    if(epoch!==record.epoch){
      code=randomBytes(16).toString('hex');
      epoch=record.epoch;
      cached=null;
    }
    const account=createHash('sha256').update(record.account+epoch).digest('hex');
    return {code,account};
  });
  // Concurrent rebuilds share one token refresh per account. A second refresh
  // would find the cross-process lock in chatgpt.mjs taken and fail.
  const refreshing=new Map();
  const shared=()=>{
    const id=profile.binding();
    if(!refreshing.has(id))refreshing.set(id,profile.token(AbortSignal.timeout(20000)).finally(()=>refreshing.delete(id)));
    return refreshing.get(id);
  };
  const server=await relay(()=>code,async(data,signal,expected)=>{
    if(!isPlanModel(data.model))fail('account');
    authorized(expected);
    let token;
    try{signal.throwIfAborted();token=await shared();signal.throwIfAborted()}catch{fail('account')}
    authorized(expected);
    if(cached?.token!==token)cached={token,run:await provider(token,signal)};
    authorized(expected);
    if(!profile.stillActive(token))fail('account');
    signal.throwIfAborted();
    const result=await cached.run(data,signal);
    authorized(expected);
    return result;
  },connect);
  let timer,active=0;
  function arm(){
    clearTimeout(timer);
    if(!active)timer=setTimeout(()=>server.close(),idleMs);
  }
  server.on('listening',arm);
  server.on('close',()=>clearTimeout(timer));
  server.prependListener('request',(_,res)=>{
    active++;
    clearTimeout(timer);
    res.once('close',()=>{active--;if(server.listening)arm()});
  });
  server.keepAliveTimeout=2000;
  server.headersTimeout=10000;
  server.setTimeout(65000,socket=>socket.destroy());
  return server;
}

if(import.meta.main){
  try{
    const server=await createService();
    server.listen({fd:3});
    await once(server,'listening');
    const {address,port}=server.address();
    if(address!=='127.0.0.1'||port!==devicePort){server.close();throw Error()}
  }catch{process.exitCode=1}
}
