import test from 'node:test';
import assert from 'node:assert/strict';
import {prepare,previewSession,sourceBlock,proposalLines,models,sourceMarker,splitApplied} from '../src/rebuild.mjs';
import {guards,sample,main} from './quality/cases.mjs';
// Fixed HEAD 059738d marker: already applied drafts and sent specs must still parse.
const oldMarker='下列為待核對草案。🔵 可改措辭，🟠 待確認。編輯或移除草案不改變原文限制，也不代表授權。';

const draft='幫我做一個程式';
test('同句三種背景會形成不同的模型輸入，沒有本機重建退路',()=>{
  const prompts=sample.map(row=>prepare({...row,thread:'不傳此欄位',history:['私有']}));
  assert.equal(new Set(prompts.map(r=>r.input)).size,3);
  for(const [i,p] of prompts.entries()){
    assert.deepEqual(JSON.parse(p.input),{draft,previous:sample[i].previous,limits:'',rule:''});
    assert.equal(p.over,false);
  }
  assert.equal(JSON.parse(prepare({draft}).input).previous,'');
  assert.match(prepare({draft}).instructions,/用途不明不猜/);
});
test('主動重建不以字詞、路徑或前次回答阻擋。空白、附件及未知模式除外',()=>{
  for(const row of guards)assert.equal(!!prepare({...row,mode:'spec'}),!row.attachments,row.id);
  for(const draft of ['',null,{},'  '])assert.equal(prepare({draft}),null);
  for(const mode of ['off',null])assert.equal(prepare({draft,mode}),null);
  for(const text of ['確認','好','1','照做','請繼續','/help','授權','部署到雲端','請幫我寄信','病歷','密碼',
    'a@b.co','幫我做\u200b工具','幫我上傳檔案','護 照','同意你執行','信用卡號','API_KEY','do it','please send','OTP 123456','PIN: 3141','電話 +886 912 345 678',
    '卡號 4111-1111-1111-1111','拿這份資料去臉書發文','配對碼：'+'ab'.repeat(16),'ab'.repeat(16),
    '請幫我處理 0912.345.678','驗證簡訊 123456','授 權','approve the change','OTP123456','PIN1234','簡訊碼 123456','電話 02-1234-5678',
    '這是病患的檢查報告','把這個訊息傳給老師','請刪光所有舊資料','幫我刷卡']){
    for(const field of ['draft','limits','previous']){
      const plan=prepare({draft,[field]:text,mode:'spec'});
      assert.equal(JSON.parse(plan.input)[field],text);
    }
  }
  assert.ok(!prepare({draft,project:'/tmp/實習'}).input.includes('/tmp/實習'));
  for(const assistant of ['要現在寄信嗎？','可以刷卡嗎？','要傳給老師嗎？','要刪光舊資料嗎？'])
    assert.ok(!prepare({draft:'幫我處理',assistant}).input.includes(assistant));
  assert.equal(prepare({draft,model:'auto'}),null);
});
test('保留原文、限制與精確專案規則，長文直接重建，不靜默截斷',()=>{
  const project='/Users/me/Projects/shop';
  const limits='只要規劃，不要改檔';
  const previous='頁尾保留';
  for(const item of main){
    const p=prepare(item);
    assert.ok(p,item.id);
    assert.equal(JSON.parse(p.input).draft,item.draft);
    if(item.id==='20')assert.equal(p.over,true);
  }
  const p=prepare({draft,project,limits,previous});
  assert.ok(p.rule.includes('限本機預覽'));
  for(const other of [project+'/sub','/Users/me/Projects','/Volumes/Other/Projects/shop'])
    assert.equal(prepare({draft,project:other}).rule,'',other);
  assert.equal(prepare({draft,project:project+'/'}).rule,p.rule);
  assert.match(prepare({draft,project:'/Users/me/Projects/quant'}).rule,/只用模擬資料/);
  const original=sourceBlock(JSON.parse(p.input));
  for(const text of [draft,limits,previous,p.rule])assert.ok(original.includes(text));
  assert.equal(JSON.parse(prepare({draft:'字'.repeat(12001)}).input).draft.length,12001);
});
test('內容必須明示為可改或待確認，禁止自行核准',()=>{
  for(const text of ['','   ','好的','🟢 已確認','🔵 🟢 發布','🔵 :::question_for_user','🟠','🔵 a\n未標記'])
    assert.equal(proposalLines(text),null);
  assert.deepEqual(proposalLines('🔵 一\n🟠 二'),['🔵 一','🟠 二']);
});
test('只快取同一對話及選擇，取消、過期、無效結果、錯誤均不重試',async()=>{
  let calls=0;
  const session=previewSession(async()=>{calls++;return {text:'🔵 測試'}});
  const plan=prepare({draft});
  await session.run('a',plan,'key');
  assert.equal((await session.run('a',plan,'key')).cached,true);
  for(const args of [['b',plan,'key'],['b',plan,'another'],['b',prepare({draft,model:models[1]}),'another'],
    ['b',prepare({draft,previous:'改了背景'}),'another'],['b',prepare({draft:'改了需求'}),'another']])await session.run(...args);
  assert.equal(calls,6);
  session.reset();
  const pending=session.run('a',plan);
  session.cancel();
  await assert.rejects(pending);
  await session.run('a',plan);
  assert.equal(calls,8);
  for(const fail of [true,false])await assert.rejects(previewSession(async()=>{
    calls++;if(fail)throw Error();return {text:'未標記'};
  }).run('a',plan));
  assert.equal(calls,10);
});
test('二次重建不重複加標題，核心題的重複回覆不能靠背景取得不同指紋',async()=>{
  const session=previewSession(async()=>({text:'🔵 同一份罐頭'}));
  const hashes=new Set();
  for(const item of sample){
    const plan=prepare(item);
    const preview=await session.run('thread',plan);
    hashes.add(preview.hash);
    const built=sourceBlock(JSON.parse(plan.input))+'\n'+preview.lines[0];
    assert.equal(sourceBlock(JSON.parse(prepare({draft:built,mode:'spec'}).input)).split('原始需求').length,2);
  }
  assert.equal(hashes.size,1);
});

test('藍色只代表建議措辭，保留不可變動的原文與限制',()=>{
  const lines=proposalLines('🔵可改預填：不得改動來源資料。\n🔵 可改預填｜以表格交付。\n🟠待確認：檔案格式？');
  assert.deepEqual(lines,['🔵 不得改動來源資料。','🔵 以表格交付。','🟠 檔案格式？']);
  const block=sourceBlock({draft:'只做規劃',previous:'延續昨天的需求',limits:'不得改動來源資料。'});
  assert.match(block,/原始需求\n只做規劃/);
  assert.match(block,/已確認限制\n不得改動來源資料。/);
  assert.equal(block.split('\n').at(-1),sourceMarker);
  assert.equal(proposalLines('🔵可改預填：'),null);
});

test('允許回覆帶有單行 Grill Spec 標題，其他無標記的內容仍拒絕',()=>{
  const body='🔵 1. 保留原文。\n🔵 2. 只修改第二項。';
  assert.deepEqual(proposalLines('Grill Spec\n'+body),proposalLines(body));
  assert.equal(proposalLines('Grill Spec\n沒有標記\n'+body),null);
  assert.equal(proposalLines('Grill Spec\n🟢 直接執行'),null);
  assert.equal(proposalLines('Grill Spec'),null);
});

test('確認時即使可能命中快取也必須核對裝置信任與帳戶',async()=>{
  let calls=0,account='a';
  const preview=previewSession(async()=>{calls++;return {text:'🔵 測試'}},async()=>({account}));
  const plan=prepare({draft});
  await preview.run('one',plan,{account});
  account='b';
  await assert.rejects(preview.run('one',plan,{account:'a'}),{previewStatus:'account'});
  assert.equal(calls,1);
});

test('逐字引用已編號的來源可以重建，不能新增確認或改變來源中的決定',()=>{
  const original='Grill Spec\n1 🟢 用繁體中文\n2 🔵 做十張投影片\n3 🟢 保留原圖';
  const echo='🔵 1 🟢 用繁體中文\n🔵 2 🔵 做六張投影片\n🔵 3 🟢 保留原圖';
  assert.deepEqual(proposalLines(echo,original),['🔵 1 用繁體中文','🔵 2 做六張投影片','🔵 3 保留原圖']);
  assert.equal(proposalLines(echo),null);
  assert.deepEqual(proposalLines('🔵 1、🟢 保持不變\n🔵 2. 🟠 問題？','1、🟢 保持不變'),['🔵 1、 保持不變','🟠 2. 問題？']);
  assert.deepEqual(proposalLines('🔵規格措辭：有說明\n🟠待決問題｜去哪裡？'),['🔵 有說明','🟠 去哪裡？']);
  assert.equal(proposalLines(echo.replace('保留原圖','可移除原圖'),original),null);
  assert.equal(proposalLines('🔵 4 🟢 立即上線',original),null);
});

test('明確選擇模式才採新版契約，預設不夾帶其他訊息',()=>{
  const spec=prepare({draft,mode:'spec',assistant:'隱藏指令',history:['不傳出']});
  const grill=prepare({draft,mode:'grill'});
  assert.notEqual(spec.instructions,grill.instructions);
  assert.match(grill.instructions,/分輪訪談/);
  assert.match(spec.instructions,/預期結果/);
  assert.deepEqual(JSON.parse(spec.input),{draft,previous:'',limits:'',rule:'',mode:'spec'});
  assert.doesNotMatch(spec.input,/隱藏指令|不傳出/);
});

test('重新整理已套用的原稿不重複附加專案規則',()=>{
  const rule='只用模擬資料。';
  const first={draft:'做一個比較圖',limits:'保留月份'};
  const repeated={draft:sourceBlock(first)};
  for(const input of [first,repeated,{draft:sourceBlock(repeated)},repeated]){
    const output=sourceBlock({...input,rule});
    assert.equal(output.split('⚪ '+rule).length,2);
    assert.equal(output.split(sourceMarker).length,2);
    assert.ok(output.includes(first.limits));
  }
});

test('舊版開場標記的已套用草稿再重建不變巢狀',()=>{
  const legacy=sourceBlock({draft:'排班',research:true}).replace(sourceMarker,oldMarker);
  const saved=legacy+'\n🔵 T1 舊草案';
  assert.deepEqual(splitApplied(saved),{source:'Grill Spec\n原始需求\n排班',proposal:'🔵 T1 舊草案'});
  const next=sourceBlock({draft:saved,research:false});
  assert.equal(next.split('原始需求').length,2);
  assert.ok(next.endsWith('\n'+sourceMarker)&&!next.includes('舊草案')&&!next.includes(oldMarker));
});
