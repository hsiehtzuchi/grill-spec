// Fake Codex desktop protocol for a disposable T3 instance. No external accounts.
import readline from 'node:readline';
import fs from 'node:fs';
if (process.argv.includes('--version')) {console.log('codex-cli 0.177.1'); process.exit(0)}
const threadId='00000000-0000-4000-8000-000000000001';
const cwd=process.cwd(),now=Math.floor(Date.now()/1000);
const thread={id:threadId,sessionId:threadId,projectId:null,createdAt:now,updatedAt:now,cliVersion:'0.177.1',cwd,
  ephemeral:true,modelProvider:'fixture',preview:'',source:'appServer',status:{type:'idle'},turns:[]};
const started={thread,cwd,model:'fixture',modelProvider:'fixture',approvalPolicy:'on-request',approvalsReviewer:'user',
  sandbox:{type:'readOnly',networkAccess:false}};
const turn={id:'trial-turn',items:[],status:'inProgress'};
const ask=process.env.GRILL_ORDINARY==='1'?'這是一般回答，沒有提供選項。':':::question_for_user{recommend=1}\n### 建議要包含哪些功能？\n1. **全部接替**\n2. **只在打字時協助**\n:::';
const item={id:'test-answer',type:'agentMessage',text:ask,phase:'final_answer'};
function notify(method,params){console.log(JSON.stringify({method,params}))}
const results={
  'thread/start':started,'thread/resume':started,'thread/read':{thread},'turn/start':{turn},
  initialize:{userAgent:'offline-fixture',codexHome:process.env.HOME,platformFamily:'unix',platformOs:'macos'},
  'account/read':{account:{type:'chatgpt',email:'fixture@example.invalid',planType:'plus'},requiresOpenaiAuth:false},
  'model/list':{data:[{id:'fixture',model:'fixture',displayName:'Fixture',description:'Local only',
    hidden:false,supportedReasoningEfforts:[{reasoningEffort:'high',description:'high'}],
    defaultReasoningEffort:'high',inputModalities:['text'],supportsPersonality:false,isDefault:true}],nextCursor:null},
  'skills/list':{data:[]},'config/read':{config:{},origins:{},layers:[]},
  'account/rateLimits/read':{rateLimits:{primary:null,secondary:null}},
  'thread/list':{data:[],nextCursor:null}
};
for await(const line of readline.createInterface({input:process.stdin})){
  const {method,id}=JSON.parse(line);
  if(!method)continue;
  if(process.env.GRILL_EVENTS)fs.appendFileSync(process.env.GRILL_EVENTS,method+'\n');
  if(id!=null)console.log(JSON.stringify({id,result:results[method]??{}}));
  if(method==='turn/start')setTimeout(()=>{
    notify('turn/started',{threadId,turn});
    notify('item/started',{threadId,turnId:turn.id,startedAtMs:Date.now(),item:{...item,text:''}});
    notify('item/agentMessage/delta',{threadId,turnId:turn.id,itemId:item.id,delta:ask});
    notify('item/completed',{threadId,turnId:turn.id,completedAtMs:Date.now(),item});
    notify('turn/completed',{threadId,turn:{...turn,items:[item],status:'completed'}});
  },250);
}
