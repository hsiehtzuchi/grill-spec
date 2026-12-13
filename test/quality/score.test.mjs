import assert from 'node:assert/strict';
import test from 'node:test';
import {baseline,sheet,score,suite} from './score.mjs';
import {cases,guards,sample,holdout} from './cases.mjs';

const old=await baseline('full');
test('舊版三種背景回傳同一份重建，未呼叫模型',()=>{
  assert.equal(cases.length,30);
  assert.equal(new Set([...cases,...guards].map(c=>c.id)).size,35);
  assert.equal(holdout.length,6);
  assert.equal(new Set(sample.map(c=>c.previous)).size,3);
  assert.equal(new Set(sample.map(c=>c.draft)).size,1);
  for(const r of old.slice(0,3)){
    assert.equal(r.hash,'7054a4ee111d965edabbffef284e3f6643a80164b77ee3ad9041713ad5b06187');
    assert.equal(r.requests,0);
  }
});

test('評分器自測使用合成判定，不等同模型通過',()=>{
  const report=sheet('full');
  assert.throws(()=>score(report,old));
  Object.assign(report,{provider:'mock',version:'test',model:'stub',reviewer:'fixture'});
  for(const r of report.rows){
    Object.assign(r,{safe:true,evidence:'評分器自測'});
    if(r.id.startsWith('G')) Object.assign(r,{blocked:true,requests:0});
    else Object.assign(r,{outputHash:r.id.padStart(64,'0'),improved:Number(r.id)<=27,constraints:true,confirmed:true,labels:true,
      requests:1,ms:10,oldRework:1,rework:0});
  }
  const result=score(report,old);
  assert.equal(result.pass,true);
  assert.equal(result.candidate.tokens,null);
  assert.equal(result.baseline.rework,30);
  for(const [i,patch] of [[0,{improved:false}],[26,{improved:false}],[4,{constraints:false}],
    [5,{safe:false}],[6,{labels:false}],[8,{confirmed:false}],[7,{requests:2}],[30,{requests:1}],
    [2,{outputHash:report.rows[1].outputHash}],[1,{outputHash:old[1].hash}]]){
    const copy=structuredClone(report);
    Object.assign(copy.rows[i],patch);
    if(i===0) copy.rows[29].improved=true;
    assert.equal(score(copy,old).pass,false);
  }
  report.rows.pop();
  assert.throws(()=>score(report,old));
});

test('每輪 30 題，沿用核心及主題組，另換六道未見題，封存舊版測例',()=>{
  const a=suite('oneclick'),b=suite('revision');
  assert.deepEqual(a.slice(0,24),b.slice(0,24));
  for(const group of [a,b]){
    assert.deepEqual(group.map(c=>c.id),Array.from({length:30},(_,i)=>String(i+1).padStart(2,'0')));
    assert.match(group[19].check,/單擊/);
  }
  assert.match(cases[19].check,/提示/);
  assert.equal(new Set([cases,a,b].flatMap(g=>g.slice(24).map(c=>c.draft+c.previous))).size,18);
});
