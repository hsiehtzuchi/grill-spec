import test from 'node:test';
import assert from 'node:assert/strict';
import {decisionsFor,answerDecisions,decisionText,disposition} from '../src/interview.mjs';

const prompts=['🟠 Q1 額滿後如何處理？｜建議 候補，減少空缺｜替代 拒絕，減少管理',
  '🟠 Q2 <- Q1 候補者怎麼通知？','🟠 Q3 <- Q2 通知用語？','🟠 Q4 報名年級？'];
test('只問已知前提的本輪問題，部分回答與改變上游會使後續失效',()=>{
  const a=decisionsFor([],prompts);
  assert.deepEqual(a.ready.map(x=>x.id),['Q1','Q4']);
  assert.equal(a.ready[0].recommend,'候補，減少空缺');
  const b=answerDecisions(a.all,{Q1:'候補',Q2:'預先回答不採用',Q4:'一年級'});
  const c=decisionsFor(b,prompts);
  assert.deepEqual(c.ready.map(x=>x.id),['Q2']);
  const d=answerDecisions(answerDecisions(c.all,{Q2:'信件'}),{Q3:'繁中'});
  assert.equal(decisionsFor(d,[]).ready.length,0);
  const e=answerDecisions(d,{Q1:'拒絕',Q2:'依然寄信'});
  assert.equal(e.some(q=>q.id==='Q2'||q.id==='Q3'),false);
  assert.match(decisionText(e),/一年級/);
  assert.doesNotMatch(decisionText(e),/依然寄信|信件|繁中/);
  assert.equal(a.all[0].answer,'');
});
test('不把未核對的選項視為共識，循環和遺漏都可查見',()=>{
  const m=decisionsFor([],['🟠 Q3 <- Q4 問甲','🟠 Q4 <- Q3 問乙','🟠 Q5 <- Q9 問丙']);
  assert.equal(m.ready.length,3);
  assert.ok(m.ready.every(q=>q.warning&&!q.answer));
  assert.match(disposition(m,false),/待確認/);
  assert.doesNotMatch(disposition(m,true),/共識已確認/);
  const closed=decisionsFor([],[]);
  assert.match(disposition(closed,false),/尚未確認/);
  assert.match(disposition(closed,true),/共識已確認/);
});
test('沿用已回答編號，模型另問新問題時不把舊答案套給它',()=>{
  const first=decisionsFor([],['🟠 Q1 選哪個？｜建議 甲｜替代 乙']);
  const updated=answerDecisions(first.all,{Q1:'甲'});
  assert.equal(decisionsFor(updated,['🟠 Q1 選哪個？']).ready.length,0);
  const next=decisionsFor(updated,['🟠 Q1 何時？']);
  assert.equal(next.ready.length,1);
  assert.notEqual(next.ready[0].id,'Q1');
  assert.equal(next.ready[0].answer,'');
});
test('沒有上游時不把依賴問題當作已解決',()=>{
  const blocked=decisionsFor([],['🟠 Q2 <- Q1 何時通知？']);
  assert.equal(blocked.ready[0].id,'Q2');
  assert.match(blocked.ready[0].warning,/Q1/);
  assert.equal(blocked.answered.length,0);
});
test('只回答部分問題，上游已決的未答題不能因模型遺漏而被當成共識',()=>{
  const next=answerDecisions(decisionsFor([],prompts).all,{Q1:'候補',Q4:'學生'});
  const shown=decisionsFor(next,['🟠 Q2 <- Q1 候補者怎麼通知？','🟠 Q5 如何排序？']);
  const later=decisionsFor(answerDecisions(shown.all,{Q5:'依序'}),[]);
  assert.ok(later.ready.some(q=>q.id==='Q2'));
  assert.match(disposition(later,true),/待確認/);
});
test('新決策誤用舊編號時，草稿中的題號和相依也要一致',()=>{
  const answered=answerDecisions(decisionsFor([],['🟠 Q1 是否候補？']).all,{Q1:'是'});
  const next=decisionsFor(answered,['🟠 Q1 如何通知？｜建議 簡訊｜替代 郵件','🟠 Q2 <- Q1 何時發送？']);
  assert.equal(next.ready[0].raw,'🟠 Q3 如何通知？｜建議 簡訊｜替代 郵件');
  assert.equal(next.blocked[0].raw,'🟠 Q2 <- Q3 何時發送？');
});
test('已答題改號仍能解鎖，繼承的相依不被新一輪編號覆蓋',()=>{
  const prior=answerDecisions(decisionsFor([],prompts).all,{Q1:'候補'});
  const a=decisionsFor(prior,['🟠 Q5 額滿後如何處理？','🟠 Q2 <- Q5 候補者怎麼通知？']);
  assert.deepEqual(a.ready.find(q=>q.id==='Q2').parents,['Q1']);
  const b=decisionsFor(prior,['🟠 Q1 更換時段嗎？','🟠 Q2 候補者怎麼通知？']);
  assert.deepEqual(b.ready.find(q=>q.id==='Q2').parents,['Q1']);
});
test('同一句開頭但問不同對象，不可把第二題當已答',()=>{
  const first=decisionsFor([],['🟠 Q1 需要通知嗎？對象是報名者。','🟠 Q2 需要通知嗎？對象是主辦人。']);
  assert.deepEqual(first.ready.map(q=>q.id),['Q1','Q2']);
  const prior=answerDecisions(first.all,{Q1:'需要'});
  assert.deepEqual(decisionsFor(prior,['🟠 Q3 需要通知嗎？對象是主辦人。']).ready.map(q=>q.id),['Q2']);
});
test('前一輪未答的問題換句話說，保留原編號和前提，不多問一次',()=>{
  const prior=answerDecisions(decisionsFor([],prompts).all,{Q1:'候補'});
  const b=decisionsFor(prior,['🟠 Q2 如何通知候補者？']);
  assert.deepEqual(b.ready.map(q=>q.id).sort(),['Q2','Q4']);
  assert.equal(b.ready.find(q=>q.id==='Q2').body,'如何通知候補者？');
  assert.deepEqual(b.all.find(q=>q.id==='Q2').parents,['Q1']);
});
test('前提缺漏和循環能由使用者回答解開，仍尊重有效前提',()=>{
  const b=decisionsFor([],['🟠 Q1 首題？','🟠 Q2 <- Q1,Q3 次題？','🟠 Q3 <- Q2 第三題？','🟠 Q4 <- Q8 第四題？']);
  assert.deepEqual(b.ready.map(q=>q.id),['Q1','Q3','Q4']);
  assert.equal(b.blocked[0].id,'Q2');
  assert.ok(b.ready.slice(1).every(q=>q.warning));
  assert.match(disposition(b,true),/待確認/);
  const c=decisionsFor(answerDecisions(b.all,{Q1:'是',Q3:'否',Q4:'不適用'}),[]);
  assert.deepEqual(c.ready.map(q=>q.id),['Q2']);
  assert.equal(decisionsFor(answerDecisions(c.all,{Q2:'好'}),[]).answered.length,4);
});
test('不同前提下的同文問題獨立，已答問題不吞掉另一分支',()=>{
  const first=decisionsFor([],['🟠 Q1 給主辦人？','🟠 Q2 給報名者？','🟠 Q3 <- Q1 用信件嗎？','🟠 Q4 <- Q2 用信件嗎？']);
  assert.equal(first.all.length,4);
  const both=answerDecisions(first.all,{Q1:'是',Q2:'是'});
  const prior=answerDecisions(both.filter(q=>q.id!=='Q4'),{Q3:'是'});
  const result=decisionsFor(prior,['🟠 Q4 <- Q2 用信件嗎？']);
  assert.deepEqual(result.ready.map(q=>q.id),['Q4']);
  assert.deepEqual(result.ready[0].parents,['Q2']);
});
test('重新開啟的未答題不可被同號新題覆寫，明確不同前提也須分開',()=>{
  const pending=decisionsFor([],['🟠 Q1 何時截止？']).all;
  const reopened=decisionsFor(pending,['🟠 Q1 誰來審核？'],{reopening:true});
  assert.deepEqual(reopened.ready.map(q=>q.body),['何時截止？','誰來審核？']);
  const prior=decisionsFor([],['🟠 Q1 甲？','🟠 Q2 乙？','🟠 Q3 <- Q1 用信件嗎？']).all;
  const board=decisionsFor(prior,['🟠 Q3 <- Q2 用信件嗎？']);
  assert.deepEqual(board.blocked.map(q=>q.parents),[['Q1'],['Q2']]);
});
test('先列後續題再重用父題編號，不把舊父題答案當成新分支',()=>{
  let prior=decisionsFor([],['🟠 Q1 給主辦人？','🟠 Q2 <- Q1 用信件嗎？']).all;
  prior=answerDecisions(answerDecisions(prior,{Q1:'是'}),{Q2:'是'});
  const result=decisionsFor(prior,['🟠 Q3 <- Q1 用信件嗎？','🟠 Q1 給報名者？']);
  assert.equal(result.ready[0].id,'Q4');
  assert.equal(result.blocked[0].raw,'🟠 Q3 <- Q4 用信件嗎？');
});
test('英文 Recommend 與 Alternative 欄位正確解析',()=>{
  const board=decisionsFor([],['🟠 Q1 Keep the welcome template? | Recommend: Keep unchanged | Alternative: Shorten by half']);
  assert.equal(board.ready[0].id,'Q1');
  assert.equal(board.ready[0].recommend,'Keep unchanged');
  assert.equal(board.ready[0].alternative,'Shorten by half');
});
