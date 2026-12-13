import test from 'node:test';
import assert from 'node:assert/strict';
import {generate} from '../tools/provider.mjs';

const gpt='gpt-6.2-sol:medium';
const gemini='gemini-4-neon-high';
const env={OPENAI_API_KEY:'fixture-openai',GEMINI_API_KEY:'fixture-google'};
const data={instructions:'只做規格',input:'測試文字',history:'不該傳送',attachments:['附件']};
const openai={
  status:'completed',model:'gpt-6.2-sol',
  output:[{type:'reasoning',summary:[]},{type:'message',role:'assistant',status:'completed',
    content:[{type:'output_text',text:'範例'},{type:'output_text',text:'結果'}]}],
  usage:{total_tokens:70,input_tokens:40,input_tokens_details:{cached_tokens:0},
    output_tokens:30,output_tokens_details:{reasoning_tokens:10}}
};
const google={
  modelVersion:'gemini-4-neon',
  candidates:[{finishReason:'STOP',content:{role:'model',parts:[
    {thought:true,text:'省略'},{text:'範例結果',thoughtSignature:'不傳回'}]}}],
  usageMetadata:{totalTokenCount:70,promptTokenCount:40,candidatesTokenCount:20,
    thoughtsTokenCount:10,cachedContentTokenCount:5}
};

for(const model of [gpt,'gpt-6.2-sol:high',gemini]){
  test(model+' 單次文字請求只帶選定內容，無工具、無對話歷史、無自動導向',async()=>{
    const calls=[];
    const isGoogle=model===gemini;
    const request=async(url,options)=>{
      calls.push({url,...options});
      return Response.json(isGoogle?google:openai);
    };
    const signal=new AbortController().signal;
    const result=await generate({model,...data},signal,{env,request});
    assert.equal(calls.length,1);
    const [call]=calls;
    assert.equal(call.method,'POST');
    assert.equal(call.redirect,'error');
    assert.equal(call.signal,signal);
    assert.equal(call.cache,'no-store');
    assert.equal(call.url,isGoogle?'https://generativelanguage.googleapis.com/v1beta/models/gemini-4-neon:generateContent':'https://api.openai.com/v1/responses');
    assert.deepEqual(call.headers,{'Content-Type':'application/json',...(isGoogle?
      {'x-goog-api-key':env.GEMINI_API_KEY}:{Authorization:'Bearer '+env.OPENAI_API_KEY})});
    assert.deepEqual(JSON.parse(call.body),isGoogle?{
      systemInstruction:{parts:[{text:data.instructions}]},
      contents:[{role:'user',parts:[{text:data.input}]}],
      generationConfig:{maxOutputTokens:2048,thinkingConfig:{thinkingLevel:'HIGH'}}
    }:{
      model:'gpt-6.2-sol',instructions:data.instructions,input:data.input,
      reasoning:{effort:model.split(':')[1]},store:false,tools:[],max_output_tokens:2048
    });
    assert.deepEqual(result,{text:'範例結果',usage:{tokens:70,reasoning:10,cached:isGoogle?5:0,input:40,output:isGoogle?20:30}});
  });
}

test('缺憑證、未允許的模型、非文字或已取消，均零請求',async()=>{
  let count=0;
  const request=async()=>{count++;return Response.json(openai)};
  for(const model of [gpt,gemini]){
    await assert.rejects(generate({model,...data},undefined,{env:{},request}));
    await assert.rejects(generate({model,...data},AbortSignal.abort('fixture-private'),{env,request}),{name:'AbortError'});
  }
  for(const patch of [{model:'gpt-6.2-sol'},{model:'gemini-4-neon'},{model:'constructor'},
    {input:[{text:'資料'}]},{instructions:'  '}])
    await assert.rejects(generate({model:gpt,...data,...patch},undefined,{env,request}));
  assert.equal(count,0);
});

test('進行中取消，即使回傳晚到也不採用',async()=>{
  const controller=new AbortController();
  await assert.rejects(generate({model:gpt,...data},controller.signal,{env,request:async()=>{
    controller.abort('fixture-private');
    return Response.json(openai);
  }}),{name:'AbortError'});
});

test('失敗、拒答、截斷、非文字或錯誤模型一律拒絕，不重試也不洩漏內文',async()=>{
  for(const [model,reply] of [
    [gpt,()=>{throw Error('fixture-private')}],
    [gpt,()=>new Response('fixture-private',{status:429})],
    [gemini,()=>new Response('fixture-private')],
    [gpt,()=>Response.json({...openai,status:'incomplete'})],
    [gpt,()=>Response.json({...openai,model:'wrong-model'})],
    [gpt,()=>Response.json({...openai,output:[...openai.output,{type:'function_call'}]})],
    [gpt,()=>Response.json({...openai,output:[{type:'message',content:[{type:'refusal'}]}]})],
    [gemini,()=>Response.json({...google,candidates:[{...google.candidates[0],finishReason:'MAX_TOKENS'}]})],
    [gemini,()=>Response.json({...google,modelVersion:'wrong-model'})],
    [gemini,()=>Response.json({...google,candidates:[]})],
    [gemini,()=>Response.json({candidates:[{finishReason:'STOP',content:{parts:[{functionCall:{}}]}}]})]
  ]){
    let count=0;
    await assert.rejects(generate({model,...data},undefined,{env,request:async()=>{count++;return reply()}}),
      error=>!String(error).includes('fixture'));
    assert.equal(count,1);
  }
});

test('未回報和無效的用量皆標為未知，保留真正的零',async()=>{
  const request=async()=>Response.json({...openai,usage:{total_tokens:'70',input_tokens:-1,output_tokens:0}});
  const {usage}=await generate({model:gpt,...data},undefined,{env,request});
  assert.deepEqual(usage,{tokens:null,reasoning:null,cached:null,input:null,output:0});
});

import {planProvider} from '../tools/provider.mjs';
test('ChatGPT 方案只送所選資料，成功需收到串流完成事件，沒有 API 計費備援',async()=>{
  const calls=[];
  const signal=new AbortController().signal;
  const plan=await planProvider('test',signal,async(url,o)=>{
    calls.push(url);
    if(url.endsWith('/models'))return Response.json({models:[{slug:'gpt-6.2-sol',visibility:'list'}]});
    assert.deepEqual(JSON.parse(o.body),{model:'gpt-6.2-sol',reasoning:{effort:'medium'},instructions:data.instructions,
      input:[{role:'user',content:data.input}],store:false,stream:true});
    return new Response('event: response.completed\r\ndata: '+JSON.stringify({type:'response.completed',response:openai})+'\r\n\r\n');
  });
  assert.equal((await plan({model:gpt,...data},signal)).text,'範例結果');
  await assert.rejects(plan({model:gemini,...data},signal));
  assert.equal(calls.length,2);
  await assert.rejects(planProvider('test',signal,async()=>Response.json({models:[]})),{previewStatus:'model'});
  for(const type of ['response.incomplete','error','response.failed','response.output_text.delta']){
    const run=await planProvider('test',signal,async url=>url.endsWith('/models')?
      Response.json({models:[{slug:'gpt-6.2-sol',visibility:'list'}]}):
      new Response('data: '+JSON.stringify({type,delta:'未完成'})+'\n\n'));
    await assert.rejects(run({model:gpt,...data},signal));
  }
});

test('串流過載和方案用量分開處理，不回傳原始錯誤或重試',async()=>{
  for(const [code,expected] of [['server_is_overloaded','busy'],['subscription_sharing_usage_limit_exceeded','quota'],
    ['subscription_sharing_usage_unavailable','busy'],['model_not_found','model'],['other','failed']]){
    let calls=0;
    const plan=await planProvider('synthetic',AbortSignal.timeout(10000),async url=>{
      if(url.endsWith('/models'))return Response.json({models:[{slug:'gpt-6.2-sol',visibility:'list'}]});
      calls++;
      return new Response('data: '+JSON.stringify({type:'response.failed',response:{error:{code,message:'private fixture'}}})+'\n\n');
    });
    await assert.rejects(plan({model:gpt,...data},new AbortController().signal),
      error=>error.previewStatus===expected && !String(error).includes('private'));
    assert.equal(calls,1);
  }
});

test('方案只傳給清單中可見且手動指定的模型，回覆也須符合所選型號',async()=>{
  const signal=AbortSignal.timeout(10000);
  const sol='gpt-6.2-sol',astra='gpt-6.3-astra';
  for(const [slug,other] of [[sol,astra],[astra,sol]]){
    const calls=[];
    let returned=slug+'-2026-12-01';
    const plan=await planProvider('fixture',signal,async(url,options)=>{
      if(url.endsWith('/models'))return Response.json({models:[
        {slug,visibility:'list'},{slug:other,visibility:'hide'},{slug:'other',visibility:'list'}
      ]});
      assert.equal(url,'https://api.openai.com/v1/responses');
      const {model,reasoning}=JSON.parse(options.body);
      calls.push([model,reasoning.effort]);
      return new Response('data: '+JSON.stringify({type:'response.completed',response:{...openai,model:returned}})+'\n\n');
    });
    await assert.rejects(plan({model:other+':high',...data},signal),{previewStatus:'model'});
    for(const model of ['other:high',slug+':low',slug+':medium:high'])
      await assert.rejects(plan({model,...data},signal));
    assert.equal(calls.length,0);
    for(const effort of ['medium','high'])
      assert.equal((await plan({model:slug+':'+effort,...data},signal)).text,'範例結果');
    returned=other;
    await assert.rejects(plan({model:slug+':high',...data},signal));
    assert.deepEqual(calls,[[slug,'medium'],[slug,'high'],[slug,'high']]);
  }
});
