import {createServer} from 'node:http';
import {randomBytes} from 'node:crypto';
import {pairing,seal,unseal,relayPort} from '../src/channel.mjs';
import {prepare,validRule} from '../src/rebuild.mjs';
import {generate,planProvider} from './provider.mjs';

// The on-demand service additionally authenticates a pre-enrolled T3 device.
export async function relay(code,run,connect) {
  const keyForRequest=typeof code==='function'?code:()=>code;
  const seen=new Map();
  // ponytail: at most 8 generations at once, as T3 keeps 8 conversations' panels. Raise both together.
  let running=0;
  return createServer({requestTimeout:15000},async (req,res)=>{
    const origin=req.headers.origin;
    const host='127.0.0.1:'+req.socket.localPort;
    res.setHeader('Cache-Control','no-store');
    const hello=!!connect && req.url==='/connect';
    if(req.headers.host!==host || (!hello && req.url!=='/rebuild') || (origin && origin!=='t3code://app'))
      return res.writeHead(403).end();
    // T3 Desktop can remove its own synthetic Origin header. The only
    // allowed browser origin never changes; origin alone cannot grant access.
    res.setHeader('Access-Control-Allow-Origin','t3code://app');
    if(req.method==='OPTIONS')return res.writeHead(204,{
      'Access-Control-Allow-Methods':'POST','Access-Control-Allow-Headers':'content-type'
    }).end();
    if(req.method!=='POST'||req.headers['content-type']!=='application/octet-stream' ||
      !(Number(req.headers['content-length'])<=(hello?512:1048576)))return res.writeHead(400).end();
    const controller=new AbortController();
    res.on('close',()=>controller.abort());
    try {
      const parts=[];
      for await(const chunk of req)parts.push(chunk);
      if(hello){
        const reply=await connect(Buffer.concat(parts));
        return res.writeHead(200,{'Content-Type':'application/octet-stream','Content-Length':reply.length}).end(reply);
      }
      const currentCode=keyForRequest();
      const key=await pairing(currentCode);
      const {id,at,model,instructions,input}=await unseal(key,Buffer.concat(parts),'request');
      const now=Date.now();
      for(const [token,expiry] of seen)if(expiry<now)seen.delete(token);
      if(typeof id!=='string'||!Number.isSafeInteger(at)||Math.abs(at-now)>30000||
          currentCode!==keyForRequest()||seen.has(id)||running>=8||controller.signal.aborted)return res.writeHead(409).end();
      const {draft,previous,limits,rule,mode}=JSON.parse(input);
      if(![undefined,'spec','grill'].includes(mode)||typeof previous!=='string'||typeof limits!=='string')
        return res.writeHead(400).end();
      const checked=prepare({draft,previous,limits,model,mode});
      if(!checked||checked.model!==model||checked.instructions!==instructions||!validRule(rule) ||
         input!==JSON.stringify({draft,previous,limits,rule,mode}))return res.writeHead(400).end();
      seen.set(id,at+30000);
      running++;
      try {
        let result;
        try {
          result=await run({model,instructions,input},AbortSignal.any([controller.signal,AbortSignal.timeout(58000)]),currentCode);
        }catch(error){
          if(!['busy','quota','account','unpaired','model'].includes(error?.previewStatus))throw error;
          result={previewStatus:error.previewStatus};
        }
        const data=await seal(key,result,id);
        res.writeHead(200,{'Content-Type':'application/octet-stream','Content-Length':data.length}).end(data);
      } finally {running--}
    } catch {res.writeHead(503).end()}
  });
}
async function main(){
  if(!process.stdout.isTTY)throw Error();
  const google=process.argv[2]==='--gemini';
  let run;
  if(google){
    if(!process.env.GEMINI_API_KEY)throw Error();
    run=(data,signal)=>{
      if(data.model!=='gemini-4-neon-high')throw Error();
      return generate(data,signal);
    };
  }else{
    if(process.argv.length!==2)throw Error();
    const {chatGPT}=await import('./chatgpt.mjs');
    const signal=AbortSignal.timeout(20000);
    const profile=chatGPT();
    const token=await profile.token(signal);
    const invoke=await planProvider(token,signal);
    run=(data,signal)=>{
      if(!profile.stillActive(token))throw Error('授權已改變，請重新配對。');
      return invoke(data,signal);
    };
  }
  const code=randomBytes(16).toString('hex');
  const server=await relay(code,run);
  server.on('error',()=>{console.error('本機連接埠無法使用，未啟動。');process.exitCode=1});
  server.listen(relayPort,'127.0.0.1',()=>{
    console.log(google?'Google API · Gemini 4 Neon High':'ChatGPT 方案 · 依預覽所選模型');
    console.log('Grill Spec 本次配對碼（只貼進智慧重建，勿傳給代理）',code);
    console.log('按 Ctrl+C 結束。配對最多 2 小時，授權過期請重啟。');
    setTimeout(()=>server.close(),7200000).unref();
  });
}
if(import.meta.main)main().catch(()=>{
  console.error('無法啟動。請檢查本工具的 ChatGPT 授權和可用模型。沒有自動登入或替換模型。');
  process.exitCode=1;
});
