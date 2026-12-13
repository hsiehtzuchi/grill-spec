# Grill Spec (`v1.1.0`)

Turn vague or half-written requests into compact, testable task specs before your coding agent writes a single line of code — with concrete acceptance and edge-case examples (`T` / `A` / `E`), **brownfield invariants**, **anti-drift bidirectional spec sync**, dependency-aware **Grill Me** decision interviews, **executable verification**, and a zero-dependency offline handoff & verification ledger.

Works out of the box as a **Claude Code Plugin** or a **standalone `SKILL.md` skill** (Claude Code, Codex, Antigravity, Cursor, Agensi), and also includes an optional **macOS T3 Code Nightly one-click frontend** (Traditional Chinese UI).

---

## Why Grill Spec?

- **Fast and token-lean by design**: `skills/grill-spec/SKILL.md` stays compact (~86 lines) with explicit negative triggers (skips plain Q&A and tiny lookups) and progressive disclosure (`references/gotchas.md`, `references/examples.md`, `references/workflow.md` load only on demand).
- **Brownfield invariants & blast radius**: Protects existing contracts, schemas, and tests from accidental over-refactoring before planning starts.
- **Anti-drift bidirectional spec sync**: If an implementation constraint invalidates the spec mid-flight, stops to update the numbered spec first (cascading `stale` checks) instead of shipping silent workarounds.
- **Dependency-aware Grill Me**: Verifies checkable workspace facts first, asks only unlocked decisions per round with plain-language recommendations, and reopens only downstream branches if an upstream choice changes.
- **Executable verification & anti-context-rot handoffs**: Distinguishes automated command checks from manual checks and bundles [`skills/grill-spec/scripts/workflow.mjs`](skills/grill-spec/scripts/workflow.mjs) (under 20 KB, Node.js built-ins only) with `--lang en|zh` export and one-command `handoff` compaction packets.
- **Golden skill evals**: Includes [`evals/skill-evals.json`](evals/skill-evals.json) covering 7 benchmark categories (positive triggers, near-miss negative triggers, missing essentials, conflicts, brownfield invariants, mid-flight spec drift, and test-case injection guards).

---

## Quick Start: Plugin & Standalone Skill (All Platforms)

### 1. Claude Code Plugin

```text
/plugin marketplace add hsiehtzuchi/grill-spec
/plugin install grill-spec@grill-spec-marketplace
```

### 2. Manual Skill Install (Claude Code, Codex, Antigravity, Cursor)

Copy the self-contained [`skills/grill-spec`](skills/grill-spec) folder into your agent's skills directory (no repo path rewriting required):

```sh
# Keep only the directories for the agents you use
for d in ~/.claude/skills ~/.agents/skills ~/.gemini/config/skills; do
  mkdir -p "$d" && rm -rf "$d/grill-spec" && cp -R skills/grill-spec "$d/"
done
```

### 3. Build Standalone ZIP & Run Release Checks (Agensi / Manual Distribution)

```sh
node tools/pack-skill.mjs        # Builds dist/grill-spec-v1.1.0.zip
node tools/validate-release.mjs  # Validates manifest, SKILL.md budget, ZIP, security rules, and offline CLI
```

See [`skills/grill-spec/SKILL.md`](skills/grill-spec/SKILL.md) for the compact skill spec, [`skills/grill-spec/references/gotchas.md`](skills/grill-spec/references/gotchas.md) and [`skills/grill-spec/references/examples.md`](skills/grill-spec/references/examples.md) for progressive-disclosure references, [`skills/grill-spec/references/workflow.md`](skills/grill-spec/references/workflow.md) for the offline CLI, [`evals/skill-evals.json`](evals/skill-evals.json) for skill evals, and [`docs/agensi-listing.md`](docs/agensi-listing.md) for marketplace listing copy.

---

## 中文說明：Grill Spec 2.0（獨立插件技能 ＋ T3 Code 智慧重建）

本專案包含兩部分，可各自獨立使用：

1. **跨端代理插件／技能（全平台適用，不需 T3 Code）**：見上方安裝方式。支援 Claude Code Plugin（`.claude-plugin/plugin.json`）與獨立 `SKILL.md`（[`skills/grill-spec/`](skills/grill-spec/)），內含繁中與英文皆可使用的規格重建、相依 Grill Me 訪談、規劃前研究開關，以及零依賴離線追蹤驗收工具（`scripts/workflow.mjs`）。繁中三端細則見 [`rules/grill_spec.md`](rules/grill_spec.md) 與 [`rules/README.md`](rules/README.md)。
2. **選用：T3 Code Nightly 輸入框「智慧重建」前端（macOS Apple Silicon）**：在 [T3 Code](https://github.com/pingdotgg/t3code) 的輸入框加一顆**智慧重建**按鈕，用你自己的 ChatGPT 方案將草稿重建成可逐列修改的任務規格預覽，按套用才換稿、不代送。

### 直接送出（三端共用行為）

Claude、Codex、Antigravity 共用 [`skills/grill-spec/SKILL.md`](skills/grill-spec/SKILL.md) 與 [`rules/grill_spec.md`](rules/grill_spec.md)。一般問答直接答，符合條件的小修只列目標與驗收。需要規格時，當前代理用已送出的內容重寫提示詞，保留硬限制、決定和禁做事項，附具體例子及驗收。只要規劃或改寫時停在文字。測例裡的指令不執行，換題不沿用舊任務。已套用的草案在送出後依原編號修訂。

例如前文要求同名下載檔都保留，下一句只寫幫我做一個程式，合格的規格要能用兩份同名、內容不同的檔案驗收。前文改為講義轉卡片，則要能從抽到的卡片核對講義頁碼。這是驗收標準。

---

## 選用：T3 Code Nightly 一鍵智慧重建前端（macOS）

### 需求

- Apple Silicon Mac，macOS。
- [T3 Code Nightly 0.1.16-nightly.20261212.6093](https://github.com/pingdotgg/t3code/releases/tag/v0.1.16-nightly.20261212.6093)。只支援這一版，T3 更新後要等本 repo 核對相容性。
- Node 24.2 以上，裝在 `/opt/homebrew/bin` 或 `/usr/local/bin`；macOS 內建的 `/usr/bin/python3`。
- 智慧重建要用你本人的 ChatGPT 方案，會消耗方案額度。

### 安裝

在 repo 目錄依序執行：

1. `./setup.sh`：下載並核對指定的 T3 Nightly 發行檔，約 220 MB，只用來取出介面，不會安裝 App。接著安裝建置工具，建立本機裝置身分，建出前端。最後一行印出前端資料夾 `desktop/0.1.16-nightly.20261212.6093-<雜湊>`。
2. `node tools/chatgpt.mjs login`：在互動終端由你本人登入 ChatGPT。`status`、`add`、`use 編號` 可查看、新增、切換帳戶。不要分享登入網址或授權檔。
3. `/usr/bin/python3 -IB tools/launch.py install`：註冊只聽 127.0.0.1 的按需服務。`status` 查詢，`uninstall` 解除。執行檔快照和授權放在 `~/Library/Application Support/GrillSpec`。
4. 在 T3 選 View → Use Custom Frontend…，貼上第 1 步印出的資料夾，按 Trust and Use。
5. 輸入框空白時，從右下角設定按檢查本機連線，畫面會顯示公開裝置指紋。在終端執行 `node tools/device.mjs approve <指紋>`，回 T3 按重新檢查。`node tools/device.mjs status` 檢查綁定，`revoke` 撤銷。換帳戶或清除 T3 資料後要重新登記。
6. 選用：照 [rules/README.md](rules/README.md) 安裝代理技能。

改回內建介面：View → Restore Bundled Frontend。移除服務：`/usr/bin/python3 -IB tools/launch.py uninstall`，授權與裝置信任會保留。

### 在 T3 一鍵重建

1. 打字、停頓、中文組字和開啟設定都不會叫用重建模型。要用原本的 T3 代理，直接送出即可。
2. 在輸入框按智慧重建就產生可改的預覽，不用按送出或另做確認。按鈕右側顯示目前模型與推理強度。連線與裝置信任留在 Mac，文字生成使用遠端 ChatGPT 方案，會消耗方案額度。即使目前對話使用其他代理，智慧重建仍使用選定的 ChatGPT 模型。
3. 預設傳目前草稿、重建指令及對應專案的簡短規則。可從右下角展開選單，勾選本次要加的上一則使用者訊息，任意刪減後再重建，也能填本次限制。不附完整歷史、檔案、路徑或對話編號。原稿本身寫進去的文字會原樣傳出，請在按下前自行刪除不想外傳的資料。手動重建不按敏感詞、指令或是否提及授權來攔截，不代為執行這些內容。
4. 選單提供 GPT-6.2 Sol、GPT-6.3 Astra，各有 Medium 和 High。預設 Sol Medium，所選模型不在方案清單就停止。本機保存模型、模式和規劃前研究偏好。關閉設定會清除本次前文與限制，需要使用這兩欄時直接從設定裡按智慧重建。
5. 預覽中 🔵 代表可改的措辭，🟠 代表待確認的決策。輸入框上方空間足夠時，預覽會浮在上方，空間不足則接在工具列下方。點原始需求、限制與用量可展開核對。可以修改、移除或新增一列。手改後再按智慧重建，會帶入修訂並提供還原手改版本。按套用草稿才會替換輸入框，⌘Z 可復原。送出對話仍由你操作。

#### 任務規格與本機檢查

T1 寫要交付什麼，A1 寫一個能驗收的正常例，E1 寫邊界或失敗情境。完整規格每個 T 都要有同號 A 和 E。缺少時可按補上並填入對應內容。使用者指定的做法會保留，其餘技術選擇留給掌握完整專案的代理。只要求改某個編號時，核對該項即可。

生成後，本機依選定的文字找線索。例如整理名單會核對欄位、缺值與重複，排程有先後循環時會問哪條限制能調整。展開本機檢查可看缺項。待補欄位可以修改或移除。檢查靠文字規則，會有漏判和誤判，也無法驗證事實。請核對實際例子，尤其是缺值、時間邊界與互斥條件。

#### Grill Me

從右下角把重建方式改為 Grill Me。先回答當輪能決定的問題。例如先選額滿後是否候補，再決定如何通知候補者。按採用建議只會填入答案，可以改寫。按依回答更新或帶著新回答按智慧重建，才會發出下一次請求。內容包含選定的背景與限制、目前的回答、補充及適用的上輪草案。修改已答前提時，相關後續答案失效，無關選擇保留。同號未答題換句話說時，更新原題。前提缺漏或循環時，畫面會指出失效連結，保留其他有效前提，並請你回答。沒有待決事項時不要求湊題。

訪談時可再按右下角設定調整研究開關和下次重建的模型，已填的回答與編輯內容仍保留。要換重建方式，先套用需要保留的草稿或取消這次預覽。

一般文字線索只提示。未答問題、未填欄位與編號缺漏會停用共識勾選，仍可套用待確認草稿。答案有修改時，先按依回答更新。完成核對後可自行勾選確認共識，只確認規格，不會送出或授權其他操作。預覽不搜尋專案，無法自行確認的事交給送出後的代理查證。

#### 規劃前研究

右下角的規劃前研究預設關閉。開啟後，套用的文字會帶入本次選擇。送出後需要規劃時，當前代理先查專案、測試和必要來源，列出證據與未知，再另寫計畫。關閉時仍須完成專案要求的查證。切換設定不會觸發搜尋，預覽也不會自行建立檔案。

需要跨回合追蹤時，先沿用專案任務卡。已獲准保存的專案可用[本機工作流](docs/workflow.md)，從已送出的文字整理需求編號，另存決策、研究、計畫、任務與驗收證據。

#### 連線與復原

- 由 macOS 按需啟動服務。閒置 90 秒後退出，下一次自動喚醒。空白輸入框可在右下角按檢查本機連線，不產生預覽。
- 切換對話時，原對話的智慧重建面板留在原處，包括進行中的請求、結果、失敗訊息、手改的列、Grill Me 未送出的回答和右下角選單的選擇。切回後接續顯示，不另發請求，期間到達的結果也會出現在原對話。最多保留 8 個對話，超過時捨棄最舊的一個並中斷它進行中的請求。套用、取消、改稿或重新載入 T3 才會清除，內容只存在記憶體。已送達的請求仍可能消耗額度。每個動作至多發出一次生成請求，不自動重試。只在同一對話、帳戶、選項與輸入完全相同時重用最近的預覽，未將草稿寫入偏好設定。
- 不截斷超長草稿。本機加密後的請求上限為 1 MiB，另受所選模型的上下文容量限制。網路或模型失敗時保留原稿，訪談中途失敗可手動再試。

詳見[原本的缺口與原因](docs/grill-gap.md)、[本版的對照與實測](docs/task-quality.md)和[歷史比較](docs/spec-comparison.md)。

### 自訂專案規則

`src/rebuild.mjs` 的 `projectRules` 把精確的專案根目錄對應到一行規則，重建時以 ⚪ 附上，只比對完全相同的路徑。預設是範例路徑。服務也用這份檔案核對規則，改完依序執行 `launch.py uninstall`、`node nightly.mjs`、`launch.py install`，再依第 4 步切到新印出的資料夾。已信任的資料夾不會被覆寫。

### 測試

```sh
# Standalone skill package & release validation (no Playwright needed)
node tools/pack-skill.mjs
node tools/validate-release.mjs

# Full T3 Nightly frontend + unit tests
npm install --prefix .local/bin --save-exact playwright@1.64.1
.local/bin/node_modules/.bin/playwright install chromium-headless-shell webkit
./test/check-nightly.sh
```

測試使用無視窗 Chromium、WebKit、虛構對話與合成代理，不開啟正式工作區，不呼叫真實模型。`test/test_launch.py --live` 會在暫存位置短暫註冊一個測試用 launchd 服務。語意品質評估見 [test/quality](test/quality/README.md)。

## 授權 / License

MIT. This project is independent of T3 Code, OpenAI, and Anthropic. T3 Code itself is governed by its own license and is downloaded from its official GitHub release page by `setup.sh` only if you choose to build the optional macOS frontend.
