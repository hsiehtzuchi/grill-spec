// Node only. Send a single stateless text request, with no SDK retries or agent tools.
// Leave room for reasoning in addition to the 800-token visible-text target.
const maxOutput = 2048;
const count = n => Number.isSafeInteger(n) && n >= 0 ? n : null;
const hasText = value => typeof value === 'string' && value.trim().length > 0;

const planSlugs=['gpt-6.2-sol','gpt-6.3-astra'];
export const isPlanModel=model=>planSlugs.some(slug=>model===slug+':medium'||model===slug+':high');

function openAIResult(data,expected) {
  if (data.status !== 'completed' || data.error || data.incomplete_details) return;
  const slug=typeof data.model==='string' && data.model.replace(/-\d{4}-\d{2}-\d{2}$/,'');
  if ((expected || data.model) && slug!==(expected??'gpt-6.2-sol')) return;
  const parts = [];
  for (const item of data.output) {
    if (item.type === 'reasoning') continue;
    if (item.type !== 'message' || item.role !== 'assistant' || item.status !== 'completed') return;
    for (const part of item.content) {
      if (part.type !== 'output_text' || typeof part.text !== 'string') return;
      parts.push(part.text);
    }
  }
  const u = data.usage ?? {};
  return {text:parts.join(''),usage:{
    tokens:count(u.total_tokens), reasoning:count(u.output_tokens_details?.reasoning_tokens),
    cached:count(u.input_tokens_details?.cached_tokens), input:count(u.input_tokens),
    output:count(u.output_tokens) // Includes reasoning tokens.
  }};
}

function geminiResult(data) {
  if (data.error || data.promptFeedback?.blockReason || data.candidates?.length !== 1 ||
      (data.modelVersion && !/^gemini-4-neon(?:-\d{3})?$/.test(data.modelVersion))) return;
  const [candidate] = data.candidates;
  if (candidate.finishReason !== 'STOP' || candidate.content.role !== 'model') return;
  const parts = candidate.content.parts;
  if (!parts.every(part => typeof part.text === 'string' && !part.functionCall)) return;
  const u = data.usageMetadata ?? {};
  return {text:parts.filter(part => !part.thought).map(part => part.text).join(''),usage:{
    tokens:count(u.totalTokenCount), reasoning:count(u.thoughtsTokenCount),
    cached:count(u.cachedContentTokenCount), input:count(u.promptTokenCount),
    output:count(u.candidatesTokenCount) // Google reports thoughts separately.
  }};
}

function checkAbort(signal) {
  if (signal?.aborted) throw new DOMException('已取消智慧重建。','AbortError');
}

export async function generate({model,instructions,input},signal,{env=process.env,request=fetch}={}) {
  checkAbort(signal);
  const google = model === 'gemini-4-neon-high';
  if (!google && model !== 'gpt-6.2-sol:medium' && model !== 'gpt-6.2-sol:high')
    throw Error('未支援此模型。');
  if (!hasText(instructions) || !hasText(input)) throw Error('重建需要文字指令與草稿。');
  const key = google ? env.GEMINI_API_KEY : env.OPENAI_API_KEY;
  if (!hasText(key)) throw Error('所選模型未設定 API 金鑰。');

  const url = google ? 'https://generativelanguage.googleapis.com/v1beta/models/gemini-4-neon:generateContent'
    : 'https://api.openai.com/v1/responses';
  const auth = google ? {'x-goog-api-key':key} : {Authorization:'Bearer '+key};
  const payload = google ? {
    systemInstruction:{parts:[{text:instructions}]},
    contents:[{role:'user',parts:[{text:input}]}],
    generationConfig:{maxOutputTokens:maxOutput,thinkingConfig:{thinkingLevel:'HIGH'}}
  } : {
    model:'gpt-6.2-sol',reasoning:{effort:model.split(':')[1]},instructions,input,
    store:false,tools:[],max_output_tokens:maxOutput
  };

  // Never forward upstream response bodies, diagnostics or abort reasons.
  try {
    const response = await request(url,{
      method:'POST',signal,redirect:'error',cache:'no-store',
      headers:{'Content-Type':'application/json',...auth},body:JSON.stringify(payload)
    });
    if (!response.ok || response.redirected) {
      await response.body?.cancel();
      throw Error();
    }
    const data = await response.json();
    checkAbort(signal);
    const result = google ? geminiResult(data) : openAIResult(data);
    if (hasText(result?.text)) return result;
  } catch {
    checkAbort(signal);
    throw Error('模型請求失敗或回應無效。');
  }
  throw Error('模型未回傳完整文字，已保留原稿。');
}

// Never forward error bodies, account data or prompt text to the renderer.
function planFailure(message,status){
  const code=message?.response?.error?.code??message?.error?.code??message?.code;
  const previewStatus=code==='model_not_found'?'model':code==='subscription_sharing_usage_limit_exceeded'?'quota':
    ['server_is_overloaded','subscription_sharing_usage_unavailable','rate_limit_exceeded'].includes(code) ||
    [429,503].includes(status)?'busy':'failed';
  return Object.assign(Error('模型未完成。'),{previewStatus});
}

// ChatGPT plan usage has a separate request contract. Only a credential issued to
// this application is accepted. No API key or existing Codex session fallback.
export async function planProvider(token,signal,request=fetch) {
  const headers={Authorization:'Bearer '+token};
  const catalog=await request('https://api.openai.com/v1/models',{headers,signal,redirect:'error',cache:'no-store'});
  if(!catalog.ok || catalog.redirected)throw planFailure(null,catalog.status);
  const {models}=await catalog.json();
  const available=planSlugs.filter(slug=>Array.isArray(models) &&
    models.some(m=>m?.slug===slug && m.visibility==='list'));
  if(!available.length)throw planFailure({code:'model_not_found'});
  return async ({model,input,instructions},signal)=>{
    if(!isPlanModel(model))throw Error('未啟用此模型。');
    const [slug,effort]=model.split(':');
    if(!available.includes(slug))throw planFailure({code:'model_not_found'});
    const response=await request('https://api.openai.com/v1/responses',{
      method:'POST',signal,redirect:'error',cache:'no-store',
      headers:{...headers,'Content-Type':'application/json'},
      body:JSON.stringify({model:slug,reasoning:{effort},instructions,
        input:[{role:'user',content:input}],stream:true,store:false})
    });
    if(!response.ok || !response.body)throw planFailure(await response.json().catch(()=>null),response.status);
    let buffer='',size=0;
    for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
      signal.throwIfAborted();
      size+=chunk.length;
      if(size>1000000)break;
      buffer+=chunk;
      const events=buffer.split(/\r?\n\r?\n/);
      buffer=events.pop();
      for(const event of events){
        const raw=event.split(/\r?\n/).filter(s=>s.startsWith('data:')).map(s=>s.slice(5)).join('\n');
        if(!raw)continue;
        const message=JSON.parse(raw);
        if(['response.failed','response.incomplete','error'].includes(message.type))throw planFailure(message);
        if(message.type==='response.completed'){
          const result=openAIResult(message.response,slug);
          if(!hasText(result?.text))throw Error('模型回覆無效。');
          return result;
        }
      }
    }
    throw Error('回覆中斷，未重試。');
  };
}
