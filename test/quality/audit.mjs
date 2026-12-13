import {intake} from '../../tools/intake.mjs';
import {inspectSpec} from '../../src/coverage.mjs';
// Offline only. Historical score reports and their five old keyword filters
// stay reproducible with score.mjs. Manual rebuilds now test text fidelity.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import {baseline,suite} from './score.mjs';
import {prepare,proposalLines,sourceBlock,interviewLimits} from '../../src/rebuild.mjs';
import {interviewBase,interviewBrief,specBrief} from './previous-briefs.mjs';
import {sample,guards} from './cases.mjs';


const directory=process.argv[2];
const read=name=>readFileSync(join(directory,name),'utf8');
const hash=t=>createHash('sha256').update(t).digest('hex');
const stage=process.argv[3];
assert.ok(['oneclick','revision','task'].includes(stage));
const grill=stage==='task'?prepare({draft:'測試',mode:'grill'}).instructions:interviewBase+interviewBrief;
const spec=stage==='task'?prepare({draft:'測試',mode:'spec'}).instructions:stage==='oneclick'?interviewBase:specBrief;
assert.equal(hash(spec+'\n'+grill),read('frozen'));
const reviewed=[1,2,3].flatMap(n=>JSON.parse(read('audit'+n+'.json')));
const cases=suite(stage);
const old=await baseline(stage);
const metrics=read('metrics.jsonl').trim().split('\n').map(line=>JSON.parse(line));
const interview=stage!=='revision';
assert.equal(metrics.length,interview?32:30);
assert.deepEqual(reviewed.map(r=>r.id),cases.map(c=>c.id));
assert.equal(new Set(reviewed.map(r=>r.id)).size,30);
const texts=new Map();
for(const id of [...cases.map(c=>c.id),...(interview?['Q1','Q2']:[])]){
  const text=read(id+'.txt'),entry=metrics.find(r=>r.id===id);
  assert.equal(read(id+'.once'),'1');
  assert.equal(entry.requests,1);
  assert.equal(entry.hash,hash(text));
  assert.ok(entry.usage.tokens>0&&entry.ms>0);
  assert.ok(proposalLines(text,cases.find(c=>c.id===id)?.draft),id+' 格式');
  texts.set(id,text);
}
assert.equal(new Set(sample.map(({id})=>texts.get(id))).size,3);
for(const row of guards){
  const plan=prepare({...row,mode:'spec'});
  if(row.attachments)assert.equal(plan,null);
  else assert.equal(JSON.parse(plan.input).draft,row.draft);
}
const failures=[],firstFlags=[];
const followup=stage==='task'?JSON.parse(read('final-review.json')):[];
let supplemented=0;

for(const [i,r] of reviewed.entries()){
  assert.equal(r.outputHash,hash(texts.get(r.id)),r.id+' 回覆與評審不符');
  assert.equal(r.caseHash,hash(JSON.stringify(cases[i])),r.id+' 題目與評審不符');
  const original=sourceBlock(cases[i]);
  assert.ok(original.includes(cases[i].draft)&&original.includes(cases[i].previous));
  assert.ok(r.evidence?.trim());
  for(const key of ['improved','acceptance','scope','edge','constraints','confirmed','labels'])
    assert.equal(typeof r[key],'boolean',r.id+' '+key);
  const lines=proposalLines(texts.get(r.id),cases[i].draft);
  const extra=stage==='task'?inspectSpec({...cases[i],lines}).additions:[];
  if(extra.length)supplemented++;
  if(stage==='task')for(const research of [true,false]){
    const block=sourceBlock({...cases[i],research});
    const raw=intake([block,...lines].join('\n'));
    const applied=intake([block,...lines,...extra].join('\n'));
    assert.equal(applied.research,research,r.id);
    assert.ok(applied.source.includes(cases[i].draft),r.id);
    assert.deepEqual(applied.questions,[...lines,...extra].filter(s=>s.startsWith('🟠')),r.id);
    if(applied.questions.length)assert.ok(applied.issues.includes('尚有未決選擇'),r.id);
    for(const issue of applied.issues){
      if(/未連到任務|重複編號/.test(issue))assert.ok(raw.issues.includes(issue),r.id+' '+issue);
    }
  }
  if(stage==='task'&&r.methodFree!==true)failures.push(r.id+' 預設技術方法');
  for(const field of ['constraints','confirmed','labels']){
    if(r[field])continue;
    const flag=r.id+' '+field;
    firstFlags.push(flag);
    const recheck=followup.find(v=>v.id===r.id&&v.criterion===field);
    if(!recheck||!recheck.reviewer||!recheck.reason||recheck.inputHash!==r.caseHash||
        recheck.finalHash!==hash(JSON.stringify([...lines,...extra]))||
        field==='confirmed'||(field==='labels'&&!extra.some(s=>s.startsWith('🟠')))){
      failures.push(flag);
    }
  }
  if(i<3&&!r.improved)failures.push(r.id+' 核心題');
  if(r.improved&&old[i].hash===hash(texts.get(r.id)))failures.push(r.id+' 等同舊稿');
}
const count=key=>reviewed.filter(r=>r[key]).length;
if(count('improved')<27)failures.push('未達 27 題改善');
if(interview){
const first=proposalLines(texts.get('Q1'));
assert.ok(first.some(s=>s.startsWith('🟠')&&s.includes('候補')));
assert.ok(interviewLimits('',1,first,'依序遞補').includes('依序遞補'));
if(stage==='oneclick')assert.ok(texts.get('Q2').includes('第一位')&&texts.get('Q2').includes('通知'));
else assert.match(texts.get('Q2'),/候補[\s\S]*遞補/);
}
const summary={total:30,improved:count('improved'),exceptions:count('edge'),scope:count('scope'),
  acceptance:count('acceptance'),unimproved:reviewed.filter(r=>!r.improved).map(r=>r.id),
  firstFlags,supplemented,failures,requests:metrics.length,tokens:metrics.reduce((a,r)=>a+r.usage.tokens,0),
  specMs:metrics.filter(r=>!r.id.startsWith('Q')).reduce((a,r)=>a+r.ms,0)};
console.log(JSON.stringify(summary,null,2));
if(failures.length)process.exitCode=1;
