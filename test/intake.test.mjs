import {test} from 'node:test';
import assert from 'node:assert/strict';
import {inspectSpec} from '../src/coverage.mjs';
import {intake} from '../tools/intake.mjs';
import {sourceBlock,sourceMarker} from '../src/rebuild.mjs';
// Fixed HEAD 059738d marker: already applied drafts and sent specs must still parse.
const oldMarker='下列為待核對草案。🔵 可改措辭，🟠 待確認。編輯或移除草案不改變原文限制，也不代表授權。';

test('送出後只讀本次開關，將任務驗收映射到追蹤編號，不代填方法',()=>{
  for(const research of [true,false]){
    const original=sourceBlock({draft:'範例\n規劃前研究：'+(research?'關閉':'開啟'),research});
    const result=intake(original+'\n🔵 T3 交付表格\n🔵 A3 給兩筆 → 兩列\n🔵 E3 空表顯示無紀錄');
    assert.deepEqual(result.issues,[]);
    assert.equal(result.research,research);
    assert.deepEqual(result.requirements,[{id:'R3',priority:1,need:'交付表格',source:'T3',acceptance:'給兩筆 → 兩列',exception:'空表顯示無紀錄'}]);
    assert.ok(!('plan' in result));
  }
  const legacy=sourceBlock({draft:'範例',research:true}).replace(sourceMarker,oldMarker);
  assert.equal(intake(legacy+'\n🔵 T1 交付表格\n🔵 A1 一筆 → 一列\n🔵 E1 空表').requirements[0].id,'R1');
});
test('孤立項、重複項及未確認選擇不能報完成',()=>{
  const original=sourceBlock({draft:'規劃排班',research:true});
  const result=intake(original+'\n🔵 T1 排班\n🔵 T1 排班\n🔵 E2 無解\n🟠 Q1 要延長嗎？');
  for(const issue of ['未連到任務 E2','T1 缺正常驗收','重複編號 T1','尚有未決選擇'])assert.ok(result.issues.includes(issue));
  assert.throws(()=>intake('規劃前研究：開啟'));
  assert.throws(()=>intake(original+'\n'+original));
});
test('待填、只有標點和無內容的重複欄位都不能當完整需求',()=>{
  const source=sourceBlock({draft:'交付時程',research:false});
  for(const field of ['🔵 E1:','🔵 E1　','🔵 E1 TBD','🔵 E1 待填','🔵 E1 空表提示無資料\n🔵 E1：']){
    const result=intake(source+'\n🔵 T1 交付時程\n🔵 A1 兩場 → 顯示兩列\n'+field);
    assert.ok(result.issues.length,field);
  }
});
test('本機補欄保留既有任務的編號，不憑空新增任務或孤立驗收',()=>{
  const draft='清理 CSV 名單，保留原始列';
  const lines=['🔵 T7 匯出表格','🔵 A7 處理正確','🔵 E7 空表時提示無資料'];
  const {additions}=inspectSpec({draft,lines});
  const result=intake([sourceBlock({draft,research:true}),...lines,...additions].join('\n'));
  assert.deepEqual(result.requirements.map(r=>r.id),['R7']);
  assert.ok(result.issues.some(i=>i.includes('待補')));
  assert.ok(!result.issues.some(i=>/重複編號|未連到任務/.test(i)));
});
test('套用後手改再重建，只有本次開關、規則與一份可改草案',()=>{
  const rule='只用模擬資料。';
  const original=sourceBlock({draft:'排班',limits:'保留所有時段',research:true,rule});
  const saved=original+'\n🔵 T1 手改內容\n🔵 A1 輸入甲 → 顯示甲\n🔵 E1 缺資料';
  const next=sourceBlock({draft:saved,rule,research:false});
  assert.equal(next.split('草案：🔵').length,2);
  assert.equal(next.split('⚪ '+rule).length,2);
  assert.equal(next.split('規劃前研究').length,2);
  assert.ok(next.includes('保留所有時段')&&!next.includes('手改內容'));
  const parsed=intake(next+'\n🔵 T1 交付新表\n另一行\n🔵 A1 顯示一列\n🔵 E1 無資料');
  assert.equal(parsed.research,false);
  assert.equal(parsed.requirements[0].need,'交付新表\n另一行');
});
