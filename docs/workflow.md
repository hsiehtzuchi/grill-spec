# 本機規格與驗收工作流

在有完整情境、獲准保存資料的執行端使用。先讀專案現有規則、需求和已確認決定，已有任務卡就優先沿用。只要求規格時停在規格。只要求規劃時停在計畫。實作、寄送或發布仍依原授權與專案規則處理。

從要追蹤的專案根目錄呼叫 Node。先設 `GRILL_SPEC=<本 repo 的絕對路徑>`。項目代號限小寫英數開頭，可含底線與連字號，最多 64 字元。各階段從標準輸入接收 JSON，在 `.grill-spec/<項目代號>/<階段>.json` 保存。不同代號各自獨立。工具不連網、不掃專案、不執行資料中的命令，也不會自動發起研究或實作。不要輸入敏感資料，也不要將追蹤目錄一併發布。

## 從已送出的規格整理需求

已有完整 Grill Spec 原文時，可由執行代理把本次送出的文字交給 intake。它只讀標準輸入並輸出 JSON，不連網、不讀對話，也不寫入工作流。以下用合成文字示範。

```sh
node "$GRILL_SPEC/tools/intake.mjs" <<'SPEC'
Grill Spec
原始需求
檢查單一舞台的節目時間，不縮短節目。
規劃前研究：開啟
草案：🔵 可改，🟠 待確認，不代表授權。
🔵 T1 計算場地時段還缺幾分鐘
🔵 A1 四組各 20 分鐘，場地 60 分鐘 → 缺 20 分鐘
🔵 E1 沒有節目時顯示資料不足
SPEC
```

- 工具讀取唯一分隔行正上方的研究設定。T1、A1、E1 組成 R1，優先順序依任務出現順序排列。來源保留在 source，橘色問題列在 questions，其他文字保留在 notes。有明確對應的缺項沿用任務編號。一般提醒放在 notes，補齊時併入適用的任務、驗收或例外欄位。同一欄的續行會一併保留。完整的 T 必須有同號 A 與 E。沒有填完的例外不算共識。原先的訪談回答仍須對照原文。
- 回傳碼 2 表示格式不明。回傳碼 1 表示 issues 仍有缺項，例如重複編號、未連到任務的驗收、待補欄或未決問題。回傳碼 0 仍須核對 checks、warnings、原文與任務範圍。只改局部的草案須先和既有規格合併。
- 確認後，將 research 與 requirements 放入下方 spec，另依原文補 goal、scope、exclude 和 deliverable。不要把整份輸出直接當作 spec。需釐清的事項另列 clarify，只有實際答覆或既有規定才能作為決策依據。檢查通過不會批准計畫或執行。

## 可重跑的範例

以下為虛構排程案例，請在空白測試專案使用新代號。先核對既有原則，再記錄使用者要解決的問題和可觀察的結果。規格可保留使用者指定的限制，不預選技術。

```sh
workflow_demo() {
  node "$GRILL_SPEC/tools/workflow.mjs" "$1" stage-demo
}
workflow_demo constitution <<'JSON'
[{"id":"P1","rule":"活動資料僅限本機處理","source":"測例專案規則第 1 條"}]
JSON
workflow_demo spec <<'JSON'
{"goal":"讓場務確認節目能否排完","scope":"單一舞台，不可重疊","exclude":"不縮短節目","deliverable":"可行性及缺少的分鐘數","research":true,"requirements":[{"id":"R1","priority":1,"need":"場務輸入場地與各組時長後，知道還差多少時間","source":"測例需求","acceptance":"四組各 20 分鐘，場地 60 分鐘時缺 20 分鐘，80 分鐘時排得完","exception":"沒有節目時提示資料不足"}]}
JSON
workflow_demo clarify <<'JSON'
[{"id":"D1","requirements":["R1"],"depends":[],"question":"是否可自動延長場地時間","answer":"不能，自行延長會違反借用時段","status":"confirmed","source":"測例中場務已確認的答覆"}]
JSON
```

研究開啟時，代理先查資料，逐項寫出查到的事實和可回查的位置。缺少研究、來源、發現或研究已過期，都不能正式寫入計畫。研究關閉時改用 `"research":false`，略過 research，步驟的 findings 用空陣列，仍須做專案要求的查證。

```sh
workflow_demo research <<'JSON'
[{"id":"F1","requirements":["R1"],"source":"測例的場地表第 2 列","finding":"可用時段為連續 60 分鐘，欄位單位為分鐘"}]
JSON
workflow_demo plan <<'JSON'
{"approach":"在本機以整數分鐘比較總時長與場地上限","risks":"空表容易誤判成可行，須先檢查節目數","artifacts":["data-model","contracts","quickstart"],"steps":[{"id":"S1","requirements":["R1"],"principles":["P1"],"findings":["F1"],"method":"先拒絕空表，逐組加總後減去可用分鐘數，正差額才顯示缺額"}]}
JSON
workflow_demo data-model <<'JSON'
[{"id":"M1","requirements":["R1"],"entity":"場次","fields":"可用分鐘數、各組分鐘數","constraints":"均為正整數，至少一組"}]
JSON
workflow_demo contracts <<'JSON'
[{"id":"A1","requirements":["R1"],"interface":"場次檢查","input":"場次","output":"是否可行、缺額分鐘數","errors":"空表回報資料不足"}]
JSON
workflow_demo quickstart <<'JSON'
[{"id":"Q1","requirements":["R1"],"setup":"新增 60 分鐘場次","action":"加入四組各 20 分鐘","expected":"顯示缺 20 分鐘"}]
JSON
workflow_demo tasks <<'JSON'
[{"id":"T1","requirements":["R1"],"step":"S1","depends":[],"work":"完成時長及空表檢查"},{"id":"T2","requirements":["R1"],"step":"S1","depends":["T1"],"work":"呈現檢查結果並測試三種輸入"}]
JSON
workflow_demo checklist <<'JSON'
[{"id":"C1","requirements":["R1"],"check":"核對缺額、剛好排完、空表三種結果，並確認未改動時長"}]
JSON
workflow_demo analyze
```

分析通過後，代理仍需自行核對語意、原則、授權和測試。實作後以真實觀察填寫 evidence。以下示範資料僅供離線測試工具，不能當成專案證據。

```sh
workflow_demo evidence <<'JSON'
[{"requirement":"R1","task":"T1","check":"C1","result":"pass","observation":"三筆測例分別回傳缺 20、缺 0、資料不足","source":"虛構單元測試紀錄第 1 至 3 列"},{"requirement":"R1","task":"T2","check":"C1","result":"pass","observation":"畫面依序顯示缺 20 分鐘、排得完、資料不足，原時長相同","source":"虛構畫面測試紀錄第 4 至 6 列"}]
JSON
workflow_demo verify
workflow_demo export
```

## 修改與判讀

- 先用 `node "$GRILL_SPEC/tools/workflow.mjs" show stage-demo` 讀取，沿用原編號。更新時在代號後加 `--replace` 並輸入該階段完整內容。操作前可先 export 保存版本。不要直接改 JSON，工具會拒絕覆蓋手改檔案、捷徑及共用硬連結。若程序異常中止，先確認無寫入中的程序，再檢查該項目殘留的空目錄 `.writing`。
- 編號用範例中的字母加數字。priority 由 1 開始。clarify 無問題時可略過，depends 列前置決策。open 為待確認，unknown 為待查，兩者阻擋計畫。confirmed 必須有明確答覆，rule 引用專案規定，proposed 僅適用可逆且免授權的預填，可據此規劃和記錄測試。verify 和匯出的驗收分析會以 unconfirmed 列出尚未確認的決定。依實際答覆或規定更新決策後，重查相關證據。更改前提時，代理須將受影響的決策改回待確認。未寫完的 acceptance 可暫填空字串，寫計畫前要補齊。
- 計畫步驟須覆蓋需求、既有原則和啟用的研究發現。只有涉及資料結構、介面或可重現的操作流程才列入相應 artifacts，不需要時填空陣列。取消選用的舊文件留存於 show，分析與匯出只看啟用項。
- analyze 和 verify 唯讀。回傳碼 0 代表檢查通過，1 代表有待處理項，2 代表輸入、路徑或寫入失敗。duplicate 表示重複編號或引用，orphan 表示找不到對應項，uncovered 表示缺少覆蓋，conflict 表示編號對應矛盾，cycle 表示循環相依。工具不能判斷自由文字是否真實、來源是否可信或證據檔是否另有變更。
- 更改原則、規格或決策後，先重查啟用的研究，再核對計畫並重新寫入。stale 表示上游版本已變。stale-evidence 表示相關需求、步驟、決策、配套文件、任務、上游依賴或檢查已變，需要重驗。共用原則和整體方案變動會影響全案。
- evidence 按需求、任務、檢查三個編號合併。每項填 pass、fail 或 blocked，後兩者須記錄失敗現象或阻礙。重驗時加 `--replace`，只送重驗過的列。工具保留其他仍有對應項的紀錄，清除已失去對應項的舊列。verify 要求每個任務和檢查涵蓋的每條需求都有通過證據。export 每次新建 `export-*` 子目錄，包含各啟用階段的 Markdown 與 verify.md，草案也能匯出。
