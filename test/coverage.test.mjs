import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectSpec} from '../src/coverage.mjs';
const missing=r=>r.checks.filter(c=>!c.ok).map(c=>c.id);

test('短題不新增無關領域，未勾選內容、模型自述和換題前的背景不影響判斷',()=>{
  const draft='換題。幫我寫一份公告';
  const r=inspectSpec({draft,previous:'匯入 CSV',history:['表單'],lines:['🔵 T1 交付公告。']});
  assert.deepEqual(missing(r),['acceptance']);
  assert.equal(r.additions.length,1);
  assert.match(r.additions[0],/^🔵 A1 .*讀者/);
  assert.deepEqual(inspectSpec({draft,lines:['🔵 撰寫公告。','🔵 讀者能指出報到時間。']}).additions,[]);
});

test('使用已選背景推導資料欄位及異常，問題及空白待補欄不冒充驗收',()=>{
  const request={draft:'整理一下',previous:'CSV 清理',lines:['🔵 T1 匯出整理結果。','🟠 Q2 遇到重複怎麼辦？','🔵 A1 正常即可。']};
  const r=inspectSpec(request);
  assert.deepEqual(missing(r),['fields','acceptance','missing','duplicates']);
  assert.ok(r.additions.every(s=>/^🔵 待補｜[^\n]+$/.test(s)));
  const next=inspectSpec({...request,lines:[...request.lines,...r.additions]});
  assert.deepEqual(next.additions,[]);
  assert.deepEqual(missing(next),['incomplete',...missing(r)]);
  const complete=inspectSpec({...request,lines:['🔵 T1 欄位為編號與冊數。','🔵 A1 輸入 B,3 → B 共 3 冊。','🔵 E1 缺值標紅，重複項只列一次。']});
  assert.deepEqual(complete.additions,[]);
});

test('英文限改驗收，保留資料邊界，不多出其他欄位或中文',()=>{
  const r=inspectSpec({draft:'Only edit acceptance criteria. English only.',previous:'Admin dashboard with a deadline.'});
  assert.ok(r.additions.every(s=>/^🔵 [AE]\d+ /.test(s) && !/\p{Script=Han}/u.test(s)));
  assert.match(r.additions.join(' '),/exactly at the deadline/);
  assert.deepEqual(inspectSpec({draft:'只改標題，其餘不動',previous:'上傳 CSV 的表單',lines:['🔵 T1 標題改成庫存報表，其餘不變。']}).additions,[]);
});

test('有編號的多項任務，依原編號找缺少的驗收',()=>{
  const r=inspectSpec({draft:'交付清單和圖表',lines:['🔵 T3 清單','🔵 A3 輸入葡萄 → 看見葡萄。','🔵 T7 圖表']});
  assert.equal(r.additions.length,1);
  assert.match(r.additions[0],/^🔵 A7 .*T7/);
});

test('已含角色、介面、來源異常、截止邊界時不加欄',()=>{
  const req={draft:'訪客從畫面開啟附件，有限時。'};
  const r=inspectSpec(req);
  for(const id of ['role','interface','boundary','dependency'])assert.ok(missing(r).includes(id),id);
  const lines=['🔵 T1 訪客開啟附件。','🔵 A1 點選後畫面顯示檔名 a。','🔵 E1 剛好到期仍可讀，逾時後拒絕。附件不存在時顯示錯誤。'];
  assert.deepEqual(inspectSpec({...req,lines}).additions,[]);
});

test('衝突先保留，沒有替使用者決定，已有取捨問題不重問',()=>{
  const draft='兩項限制互斥。';
  const lines=['🔵 T1 提供成果','🔵 A1 輸入 2 → 交付兩張。','🟠 Q8 交付日期？'];
  const r=inspectSpec({draft,lines});
  assert.match(r.additions[0],/^🟠 Q9 .*保留/);
  assert.deepEqual(inspectSpec({draft,lines:[...lines,...r.additions]}).additions,[]);
});

test('建議技術只警示，已指定的方式照留',()=>{
  const lines=Object.freeze(['🔵 T1 建議採用 React 實作。','🔵 A1 鍵入 3 → 顯示 3。']);
  const draft='建立程式';
  const r=inspectSpec({draft,lines});
  assert.equal(r.warnings.length,1);
  assert.deepEqual(r.additions,[]);
  assert.deepEqual(inspectSpec({draft,lines,limits:'必須用 React。'}).warnings,[]);
});

test('編號已被不完整驗收使用時，新增編號不得碰到其他任務',()=>{
  const r=inspectSpec({draft:'整理輸出',lines:['🔵 T1 產出兩表','🔵 A1 要正確','🔵 T2 提供分組']});
  assert.match(r.additions[0],/^🔵 待補｜T1 /);
  assert.match(r.additions[1],/^🔵 A2 待補｜T2 /);
});

test('只補例外不另提決策，其他指定語言保留原稿',()=>{
  const r=inspectSpec({draft:'只補例外',previous:'兩項限制互斥'});
  assert.deepEqual(missing(r),['exception']);
  assert.ok(r.additions[0].startsWith('🔵 E'));
  const jp=inspectSpec({draft:'請用日文輸出摘要'});
  assert.deepEqual(jp.additions,[]);
  assert.equal(jp.warnings.length,1);
});
test('無編號的例子不替代第二個任務的驗收',()=>{
  const check=inspectSpec({draft:'處理兩個需求',lines:['🔵 T1 產出 A','🔵 A1 輸入資料 → A','🔵 T2 產出 B','🔵 比如輸入資料應顯示 A']});
  assert.ok(check.checks.some(c=>c.id==='acceptance-2'&&!c.ok));
});
test('已回答的衝突問題不重問，未回答不能視為共識',()=>{
  for(const answer of ['','放寬上限']){
    const check=inspectSpec({draft:'限制互斥',lines:['🔵 T1 交付結果','🔵 A1 輸入甲 → 顯示乙'],resolved:[{body:'哪項限制可放寬？',answer}]});
    assert.equal(check.checks.find(c=>c.id==='conflict').ok,!!answer);
  }
});
test('限改單一編號不補其他欄位',()=>{
  const result=inspectSpec({draft:'只改 A1，其他保持原樣',previous:'處理 CSV 的名單',lines:['🔵 A1 輸入兩行 → 顯示兩行']});
  assert.deepEqual(result.additions,[]);
  assert.deepEqual(result.checks.map(c=>c.id),['scope']);
});
test('純文字先後條件形成循環才補取捨，保留順序推論與三條限制',()=>{
  const lines=['🔵 T1 交付排程','🔵 A1 甲先於乙 → 甲、乙'];
  const previous='甲必須比乙早，乙必須比丙早，丙必須比甲早。';
  const out=inspectSpec({draft:'完整排列',previous,lines});
  assert.match(out.additions.join('\n'),/🟠 Q\d+ .*甲 → 乙 → 丙 → 甲.*調整/);
  const confirmed=inspectSpec({draft:'完整排列',previous,lines,resolved:[{body:out.additions.at(-1),answer:'都不改，請回報無解'}]});
  assert.equal(confirmed.checks.find(c=>c.id==='conflict').ok,true);
  for(const text of ['甲必須比乙早，乙必須比丙早，甲必須比丙早。','甲比乙早，乙不必比甲早。']){
    assert.ok(!inspectSpec({draft:text,lines}).checks.some(c=>c.id==='conflict'));
  }
});
test('無關選擇不能掩蓋另一個循環，回覆同一問題後不重問',()=>{
  const draft='甲早於乙、乙早於甲',lines=['🔵 T1 輸出排程','🔵 A1 甲 → 甲','🟠 Q1 要保留幾份？'];
  const c=inspectSpec({draft,lines,resolved:[{body:'欄位衝突要優先哪項？',answer:'依時間'}]});
  assert.ok(c.additions.some(l=>l.includes('甲 → 乙 → 甲')));
  const r=inspectSpec({draft:'限制互斥',lines,resolved:[{body:'優先哪項？',answer:'第二項'}]});
  assert.equal(r.checks.find(t=>t.id==='conflict').ok,true);
});
test('限改未完成、改到範圍外與假驗收不會通過',()=>{
  const s=inspectSpec({draft:'只改 A1',lines:['🔵 A1 待定','🔵 T3 新功能']});
  assert.ok(!s.checks[0].ok&&s.warnings.length);
  assert.ok(inspectSpec({draft:'交付結果',lines:['🔵 T1 交付一份','🔵 Q1 輸入甲 → 顯示乙']}).checks.some(c=>!c.ok));
});
test('不以其他已填資料取代待補項目，核對表提示尚有空欄',()=>{
  const lines=['🔵 T1 交付時程','🔵 A1 兩場 → 顯示兩列','🔵 E1 TBD'];
  const result=inspectSpec({draft:'安排活動',lines});
  assert.ok(missing(result).includes('incomplete'));
  assert.deepEqual(result.additions,[]);
});
test('訪談回答提供領域線索，不能改寫限改與語言選擇',()=>{
  const r=inspectSpec({draft:'安排活動',resolved:[{answer:'只改 A1，中英文版都要，CSV 匯入'}],lines:['🔵 T1 交付清單']});
  assert.ok(missing(r).includes('fields')&&missing(r).includes('acceptance'));
  assert.ok(r.additions.every(s=>s.includes('待補')));
});
test('一般文字的待補件與換行不讓有效的需求跟驗收消失',()=>{
  const lines=['🔵 T1 交付待補件名單\n欄位有姓名','🔵 A1 一人\n→ 顯示一列','🔵 E1 缺值時顯示未知，重複列保留'];
  assert.deepEqual(missing(inspectSpec({draft:'整理待補件名單',lines})),[]);
  assert.ok(inspectSpec({draft:'建立名單',lines:['🔵 T1 先用正則擷取再雜湊去重']}).warnings.length);
});
test('雙向衝突（保留不改 vs 重寫、唯讀 vs 寫檔、離線 vs 外部 API）與既有不變量提示',()=>{
  const lines=['🔵 T1 調整歡迎信流程','🔵 A1 送出後顯示結果'];
  const c1=inspectSpec({draft:'保留歡迎信原樣不改，同時把歡迎信重寫成一半長度',lines});
  assert.ok(missing(c1).includes('conflict'));
  const c2=inspectSpec({draft:'限離線運行，但即時呼叫外部 API 拉資料',lines});
  assert.ok(missing(c2).includes('conflict'));
  const benign=inspectSpec({draft:'寫入檔案紀錄執行時間',lines});
  assert.ok(!benign.checks.some(c=>c.id==='conflict'));
  const bf=inspectSpec({draft:'Add --lang en without breaking existing CLI behavior (in English)',lines:['🔵 T1 Add flag','🔵 A1 --lang en returns English text']});
  assert.ok(missing(bf).includes('invariants'));
  const bfOk=inspectSpec({draft:'Add --lang en without breaking existing CLI behavior (in English)',lines:['🔵 T1 Add flag while keeping existing tests and default output unchanged','🔵 A1 --lang en returns English text']});
  assert.ok(!missing(bfOk).includes('invariants'));
});
