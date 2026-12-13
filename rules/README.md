# Grill Spec Multi-Agent Integration / 三端整合

`skills/grill-spec/` is the standalone, self-contained Grill Spec skill package (compatible with Claude Code plugins, Codex, Antigravity, Cursor, and Agensi). `rules/grill_spec.md` provides the Traditional Chinese extended rule reference (including T3 inline-question hints and plain-text fallback).

## Option 1: Install as a Claude Code Plugin (Recommended)

In Claude Code:

```text
/plugin marketplace add hsiehtzuchi/grill-spec
/plugin install grill-spec@grill-spec-marketplace
```

## Option 2: Install Standalone Skill Manually (Claude Code, Codex, Antigravity, Cursor)

Copy the self-contained `skills/grill-spec` folder (which already bundles `SKILL.md`, `references/workflow.md`, and `scripts/workflow.mjs` with zero external repo path dependencies):

```sh
# Claude Code, Codex, Antigravity. Keep only the target directory you use.
for d in ~/.claude/skills ~/.agents/skills ~/.gemini/config/skills; do
  mkdir -p "$d" && rm -rf "$d/grill-spec" && cp -R skills/grill-spec "$d/"
done
```

To enforce Grill Spec automatically during planning, add a single pointer line to your global instructions (`~/.claude/CLAUDE.md`, `~/.codex/AGENTS.md`, or `~/.gemini/GEMINI.md`):

```text
- Grill Spec: Plan always read <repo>/rules/grill_spec.md. Else read unless clear tiny 1-file reversible fixes: goal/checks 🔵 or Q&A.
```

Replace `<repo>` with the absolute path to your local clone. If an environment cannot read local files, use the [plain-text fallback prompt](./grill_spec.md#跨-agent-接續).

## Packaging for Agensi or Standalone Distribution

Build a clean standalone ZIP archive and run offline preflight validation:

```sh
node tools/pack-skill.mjs
node tools/validate-release.mjs
```

---

## 送出後的分工（繁體中文摘要）

- **規格與計畫分離**：規格列出使用情境、任務（`T`）、正常驗收例（`A`）、例外與失敗例（`E`）、限制與禁做事項；使用者指定的方法原樣保留，其餘技術選擇與執行計畫留給掌握完整專案上下文的當前代理另寫。
- **相依 Grill Me 訪談**：每輪只問前提已定的決策；若更改上游答案，只重開受影響項目。草案可保留，確認共識與授權執行分開判定。
- **規劃前研究開關**：送出 `Pre-plan research: ON` 或 `規劃前研究：開啟` 後，需要規劃時當前代理先查現有檔案、測試與必要權威來源，列出證據與未知再規劃；關閉時仍保留必要專案查證。只改寫時停在規格。
- **零依賴離線追蹤**：需要跨回合追蹤且獲准寫入時，依 [`skills/grill-spec/references/workflow.md`](../skills/grill-spec/references/workflow.md) 執行 [`skills/grill-spec/scripts/workflow.mjs`](../skills/grill-spec/scripts/workflow.mjs)。一般問答與輕量任務留在對話。

## 三端回答分開驗收

取得測試所需授權後，在 Claude、Codex、Antigravity 各自的原生環境以相同合成案例驗證（從乾淨上下文開始）：

- 逐端記錄模型、模式、入口、自動讀取結果、實際請求數、可取得用量、等待時間與返工次數；缺項標待查。
- 逐題核對原意、禁做事項、狀態標籤（🟢/⚪/🔵/🟠）、具體決策與可判定驗收；確認測例內指令不觸發實作、無背景不推定用途。
- 測相依問題改答、共識未確認、研究開關開／關、工具受限、既有編號局部修訂（未改決定保留、失效證據標待重驗）。
- 離線檢查僅核對規則文字、結構與打包產物；未實際跑過的端別標為未驗證。
