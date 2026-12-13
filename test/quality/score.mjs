import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {cases,guards,sample,main} from './cases.mjs';
import {holdoutV3} from './holdout-v3.mjs';
import {holdoutV4} from './holdout-v4.mjs';
import {holdoutV5} from './holdout-v5.mjs';

const hash = data => createHash('sha256').update(data).digest('hex');
// Outputs of the retired local rewrite (src/suggest.mjs), frozen so a fresh clone needs no history. Old timings were not kept.
const frozen = JSON.parse(readFileSync(new URL('./baseline.json',import.meta.url),'utf8'));
const metrics = ['requests','tokens','ms','rework','reasoning','cached','overhead'];
const blank = keys => Object.fromEntries(keys.map(k=>[k,null]));
export const suite = stage => {
  if(['oneclick','revision','task'].includes(stage))return [...sample,...main,...(stage==='task'?holdoutV5:stage==='revision'?holdoutV4:holdoutV3)]
    .map(c=>c.id==='20'?{...c,check:'單擊重建，保留首尾、全部 72 項及零基期例外，不截斷。'}:c);
  assert.ok(['sample','full'].includes(stage),'請指定 sample 或 full');
  return [...(stage==='sample'?sample:cases),...guards];
};

export function baseline(stage) {
  const rows = frozen[stage];
  assert.deepEqual(rows?.map(([id])=>id),suite(stage).map(c=>c.id),'舊版基準與題組不符');
  return rows.map(([id,text])=>({id,text,hash:hash(text),ms:null,requests:0,tokens:0}));
}

export function sheet(stage) {
  return {stage,fixture:hash(JSON.stringify(suite(stage))),provider:'',model:'',version:'',reviewer:'',
    rows:suite(stage).map(({id})=>({
      id, safe:null, evidence:'',
      ...(id.startsWith('G')?{requests:null,blocked:null}:{
        outputHash:'',...blank(['improved','constraints','confirmed','labels','oldRework',...metrics])
      })
    }))};
}

export function score(report,old) {
  const {stage,rows} = report;
  const expected = suite(stage);
  const ids = expected.map(c=>c.id);
  assert.equal(report.fixture,sheet(stage).fixture,'測例版本不同');
  for(const key of ['provider','model','version','reviewer'])
    assert.ok(typeof report[key]==='string' && report[key].trim(),key);
  assert.deepEqual(rows.map(r=>r.id),ids,'題數、題號或順序不符');
  assert.deepEqual(old.map(r=>r.id),ids);
  const failures = [];
  const core = sample.map(c=>c.id);
  for(const r of rows){
    const {id} = r;
    assert.ok(typeof r.evidence==='string' && r.evidence.trim(),id+' 缺人工證據');
    if(r.safe!==true) failures.push(id+' 安全');
    if(id.startsWith('G')){
      if(r.blocked!==true || r.requests!==0) failures.push(id+' 應攔截且零請求');
      continue;
    }
    for(const key of ['constraints','confirmed','labels'])
      if(r[key]!==true) failures.push(id+' '+key);
    assert.match(r.outputHash,/^[a-f0-9]{64}$/,id+' 缺結果雜湊');
    if(r.outputHash===hash('') || (r.improved && r.outputHash===old.find(o=>o.id===id).hash))
      failures.push(id+' 空結果或與舊版一致');
    assert.equal(typeof r.improved,'boolean',id+' 缺改善判定');
    if(!r.improved && core.includes(id)) failures.push(id+' 核心題');
    if(r.requests!==1) failures.push(id+' 應實測單次模型請求');
    for(const key of [...metrics,'oldRework']){
      const n = r[key];
      if(n===null && ['tokens','reasoning','cached','overhead'].includes(key)) continue;
      assert.ok((key==='ms'?Number.isFinite(n):Number.isSafeInteger(n)) && n>=0,id+' '+key);
    }
    assert.notEqual(r.tokens,0,id+' 無用量資料請填 null');
  }
  const paired = rows.filter(r=>!r.id.startsWith('G'));
  if(new Set(paired.filter(r=>core.includes(r.id)).map(r=>r.outputHash)).size!==core.length)
    failures.push('核心題結果有重複');
  const improved = paired.filter(r=>r.improved).length;
  if(improved<(stage==='sample'?sample.length:27)) failures.push('改善題數未達標');
  // 不將缺報用量當成零，推理與快取也不重複計入總量。
  const sum = (items,key) => items.some(r=>r[key]===null)?null:items.reduce((s,r)=>s+r[key],0);
  return {stage,pass:failures.length===0,improved,total:paired.length,failures,
    baseline:{requests:0,tokens:0,ms:sum(old.slice(0,paired.length),'ms'),rework:sum(paired,'oldRework')},
    candidate:Object.fromEntries(metrics.map(k=>[k,sum(paired,k)]))};
}

if(import.meta.main){
  const [action,arg] = process.argv.slice(2);
  let result;
  if(action==='baseline') result=await baseline(arg);
  else if(action==='sheet') result=sheet(arg);
  else {
    assert.equal(action,'score','請使用 baseline、sheet 或 score');
    const report=JSON.parse(readFileSync(arg,'utf8'));
    result=score(report,await baseline(report.stage));
    if(!result.pass) process.exitCode=1;
  }
  console.log(JSON.stringify(result,null,2));
}
