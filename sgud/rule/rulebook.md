# 規則帳本（w-knowledge-relate）

> **藍圖**：以規則為單位記程式碼須長成什麼樣。本檔為索引與本套件之鐵則；條目分檔如下表。與現況比對看 `../state/state.md`。
> 規則 ID 沿用最初編號（GEN／REL／STD）；缺號者見〈已移出〉；新規則在本檔新增節並編號。分檔內提到之他套件規則（抓取套件、摘要套件）見各該套件之 `sgud/rule/`，不在本套件分檔。
> **路徑基準**：原始碼在 `src/`，分檔所列檔案路徑（`core/…`、`stages/…` 等）除已標 `src/`、`test/`、`toolg/` 者外皆相對 `src/`；盤點指令在套件根重跑（`git grep` 只搜追蹤檔）。
> **用語**：「使用端」＝使用本套件之專案；「抓取套件」＝npm `w-knowledge-capture`；「摘要套件」＝npm `w-knowledge-summarize`；「下游」＝讀本套件產物之後續工作。

## 分檔

| 檔 | 內容 |
|---|---|
| `rulebook_general.md` | GEN-01 英文名唯一、02 領域中立、03 設定分段與驗證、04 只放新格式、06 模組邊界（含兩個單一匯入點）、07 hook 錨點全集、09 測試以檔案位置定根、15 評比總表在套件根、16 評分命令列與角色小件各一份 |
| `rulebook_upstream.md` | GEN-10 抓取之知識取自抓取套件、11 摘要之知識取自摘要套件、13 只依賴抓取與摘要兩套件且領域中立、24 取抓取套件只經 npm 套件、25 取摘要套件只經 npm 套件 |
| `rulebook_general_params.md` | GEN-18 自有套件匯入指定詞（含測試件發布面、模組私有標記之單例）、19 共用件之歸屬、26 選項給了而無效即拋（空陣列一項都不選、不認得之鍵即拋）、27 domain 之組提示詞成員可回 Promise、28 排序依字元碼、29 時刻比毫秒、30 相對路徑呼叫當下定案、31 查不到狀態之檔不當作不存在 |
| `rulebook_shared.md` | GEN-20 泛用開源套件與語言設定、21 跨套件收斂之共用件、22 測試件之共用與守門 |
| `rulebook_relate.md` | REL-01～08、12、14、15、21（候選由共享概念、逐條剔除、邊身分與合併、邊寫入與落帳、邊庫為真理與兩端投影、新知識加入之擴充 REL-08、報告與總覽 REL-12、衝突定義單一來源 REL-14、`relateStage` 拆分與層序 REL-15、寫回既有之筆記 md 先查屬性區塊再比對全文 REL-21） |
| `rulebook_relate_ops.md` | REL-09 知識刪除 → 刪除關聯（`ops/noteOps`）、10 知識變更 → 調整關聯、11 開工維護與世代守門、13 知識變更 → 既有邊重評、16 AI 改寫之逆 `revertEdgeRevision`、17 撤銷與重新收件兩契約 |
| `rulebook_relate_reserve.md` | REL-18 正向段亦扣保留時間、20 扣保留之 AI 呼叫（進門與遞補鏈內分開判、經抓取套件之包裝、判定小組第三席之逐次進門門檻） |
| `rulebook_relate_produced.md` | REL-19 邊之產出鏈（`produced`：寫入時機、欄位、成交者之取法、舊邊不回填） |
| `rulebook_standards.md` | STD-00 框架、01 正體、02 數字紮根、04 標準表、06 關聯納入閘與撤出、07 待判登錄與檢核紀錄 |
| `rulebook_standards_panel.md` | STD-10 判定小組與題組、11 衝突核對 RS4、14 品質測試逐案化（本套件之評分器與內建題組）、28 判定小組之單頁執行器 |
| `rulebook_standards_review.md` | STD-19 既有邊覆核 RS6、20 候選輪巡 RS10、27 覆核類判定之核對件 |
| `rulebook_standards_stock.md` | STD-22 存量處置、24 只告警／計數之現象須歸類、25 存量處置之回退、26 持久檔語意、29 已不再違反之存量待判結案、30 存量處置之中斷後重跑 |

## 已移出

規則 ID 不重新編號；下列缺號之條目不屬本套件之程式碼要求，原文由原出處保有。

| ID | 原標題 | 去處 |
|---|---|---|
| GEN-05 | 執行端只有一個組裝點 | 已移出（宿主專屬：使用端之組裝入口）；套件側之取用須知已濃縮進 `../proc/process.md`〈使用端須知〉 |
| GEN-08 | 階段要求 | 已移出（宿主專屬：宿主專案之開發階段要求） |
| GEN-12 | 使用端之摘要一律取自摘要套件、不自行實作 | 已移出（宿主專屬）；套件側之取用契約已濃縮進 `../proc/process.md`〈使用端須知〉 |
| GEN-14 | 使用端之關聯一律取自本套件、不自行實作 | 已移出（宿主專屬）；套件側之取用契約已濃縮進 `../proc/process.md`〈使用端須知〉 |
| GEN-17 | 宿主解體後之結構：執行殼與各套件各自獨立 | 已移出（宿主專屬：宿主專案之目錄結構）；版本與單例須知已濃縮進 `../proc/process.md`〈使用端須知〉 |
| STD-03 | 文件原文另存 | 已移出（抓取套件專屬：其 sgud 保有） |

GEN-23 為使用端之派工規範，本套件不收（無此號）；STD-05、13、16、17 為摘要套件之規則、STD-08、09、12、15、18、21、23 等其餘缺號為他處之規則，皆不在本套件帳本。

## 本套件之鐵則

1. **邊界**（GEN-06／11／13／18／22）：只 import 自己、`package.json` 所列套件與抓取、摘要兩套件（各經 `src/core/capturePackage.mjs`、`src/core/summarizePackage.mjs`；埠之每一名須有非測試取用、測試橋接 `test/tools/{capture,summarize}ForTest.mjs` 之每一名須有測試取用）；core 與上游之 core 無同相對路徑之檔。import 規範：`lodash-es` 取單函數路徑、wsemi 取 `wsemi/src/<函數>.mjs`、其他自有套件走其 `src/` 深層路徑、node 內建模組在 `src/` 無前綴（與 `toolg/gDistRollup.mjs` 之 external 清單一致）。守門：`test/unit-relate-package.test.mjs` ①②。
2. **層序**（REL-15）：`core ← stores ← standards ← { stages, ops }`，含 core／葉／根檔／logContract；`relateStage.mjs` 只剩編排。守門：`unit-relate-package` 層序案。
3. **邊庫為真理、md 兩章為投影**（REL-01～04）：一對筆記至多一條邊（id＝兩端排序後之雜湊）；寫邊只走 `rewriteEdge`／撤出之單一實作、帳簿 `touch` 成對記 dirty＋indexDirty；手改兩章會被另存後覆寫。**邊記錄恆帶產出鏈**（REL-19）：新建與可見欄位改變之寫入追加一筆 `produced`（組出取抓取套件之 `makeProduced`／`appendProduced`，本套件不自拼）；`graph.json` 預設不帶（`relate.graphProduced`）。
4. **刪除只走明示**（REL-09／17）：`deleteNote`（續作可補齊）；**撤銷** `undoDeleteNote`（原樣、不過閘、不登錄新待判）與**重新收件** `restoreNote`（過閘、可預演）是兩種契約；`restoreEdge`／`pruneDangling` 同一投影預設。
5. **衝突定義單一來源**（REL-14）：`CONFLICT_DEFINITION` 四支同讀（正向、反向／輪巡、重評、RS4／RS6）；改定義＝改提示詞指紋，須以正式席位 A/B 驗過。
6. **判定類段之同一處境同一處置**（STD-27／28；REL-16）：核對件為中性模組 `stores/edgeCheckKit.mjs`；單頁執行器取摘要套件之 `runPanelPage`；兩席段入項前預檢（來源標準現值已合格者結案不送）；中止不計、失敗計、陳舊不判、未能判定不記已審；使用者之裁示不被推翻；AI 改寫可撤回（`revertEdgeRevision`）。
7. **先記後寫、中斷後可重跑、回退＝撤銷、持久檔語意**（STD-22／25／26／30）：存量處置先記帳再寫，帳列記實際修改之單位；回退現值≠after 報衝突（`acceptCurrent` 明示才取代）；JSON 帳逐帳驗結構（shape／critical）、JSONL 只一份（抓取套件 `core/util/jsonl`）、預演純讀；半狀態每輪偵測（必看字樣）。
8. **概念鍵與 slug**：概念鍵取抓取套件 `noteConceptsOf`（空鍵不計）；slug 尾碼取抓取套件 `slugSuffixOf`，同尾碼多候選不猜。
9. **發布面**：`main` 指 `dist/w-knowledge-relate.umd.js`、**不設 `exports` 與 `files`**（下游以 `…/src/…`、`…/test/tools/…` 深層路徑取用）；**不提供 `.npmignore`**（npm 包＝git 版控內容，依 `.gitignore`；本套件無外部執行檔，`test/` 與 `docs/` 皆 <10MB）——`sgud/`、`test/`（含 `test/tools/`、`golden/`）、`docs/` 皆隨包，`CLAUDE*.md`、`tmp`、`test/_tmp` 由 `.gitignore` 排除、不入包（以 `npm pack --dry-run` 清單驗：含 `sgud/` 與 `test/tools/`、不含 `CLAUDE*.md`）。範例 `g.mjs` 離線可執行、輸出與檔末 `// =>` 相符、README 之 Example 含其全文。守門：`unit-relate-package` ②〈發布面〉（無 `.npmignore`、`.gitignore` 規則）、〈打包清單〉（`npm pack --dry-run`）與 `g.mjs` 案。
10. **編譯清單與 JSDoc**：`toolg/gDistRollup.mjs` 之 external／globals 自 `src/WKnowledgeRelate.mjs` 之 import 圖（含經抓取、摘要套件再引用之自有套件原始碼）盤點，`opencc-js/dict/*` 須打包；`src/` 每個匯出函數皆有說明、`@param`、`@returns`、`@example`（範例之 `// =>` 為實跑輸出）。盤點指令見下表。
11. **命令列用法字串為實際路徑**：`src/bench/cli.mjs` 與四角色之 `cli.command`／`cli.casesHelp` 印出之用法為套件佈局下可執行之路徑（`node src/bench/cli.mjs`、`src/bench/cases/…`）；守門：`unit-relate-bench`〈印出之命令列用法〉案（直接執行 `--help` 與失敗路徑）。
12. **解讀時刻字串之入口須帶時差**（抓取套件 1.0.72 之判準，經 `core/capturePackage` 取 `msOfTimeTZ`／`msOfTimeTZParam`，不自寫）：給了而不合即拒收，**寫入類於任何讀寫之前驗**（驗的值即用的值、只讀一次；待判期限超出年份亦先算先拋）。
    - 已套：`standards/stockFix` 之 `planEdgeStockFix`、`applyEdgeStockFix`、`rollbackEdgeStockFix`（`opt.at`、時鐘值；時鐘回空值者取現在）、`readEdgeStockLedger` 之 `since`（由抓取套件驗）、`ops/noteOps` 之 `restoreNote`（非預演）／`restoreEdge`／`revertEdgeRevision`（apply）之 `deps.clock.iso8()`、`restoreNote` 之還原閘 `hold` 先於寫 md、`stages/relateMaintain.maintainRelations` 之 `nowIso`（交覆核時）、`ops/provenanceOps.edgesByProvenance` 之 `since`／`until` 與已存 `produced.at`、`core/relateSettings` 之 `dateOrEmpty`（曆日或帶時差）、`standards/edgeQueue` 三支登錄與 `stores/relateHolds.relateHoldDeadlineOf`（抓取套件之 `holdDeadlineOf` 拋）、自訂 `cfg.clock`（抓取套件建構期驗）。
    - 刻意不套：只寫入不解讀者（`deleteNote`／`undoDeleteNote`／`pruneDangling`／`reevalBaseline` 之時鐘值、`makeEdge`／`retireEdge`／`rewriteEdge` 之時刻）；讀本套件自寫之持久欄位而以 `Date.parse` 比較者（`noteOps` 之 `later`／`lastRevisionOf`、`relateHolds.waiverCoversEdge`、`relateLedgers.recentReevalRetiredIds`、`edgeProvenance.producedUndoPlanOf`）；各子階段（不經總組裝而自備時鐘者，README §12 載明）。
    - 盤點：`git grep -nE "Date\.parse\(" -- src`（命中只可為上列持久欄位與 `relateStage` 之內部時鐘值）、`git grep -nE "relateHoldDeadlineOf\(" -- src`（每一呼叫之上游若有先於它之寫入，起點須於寫入前已驗）。守門：`test/unit-relate-time-params.test.mjs`（含子行程多時區）。
13. **建置入口只用具名匯出**（對應 w-package-tools R29：`umd`／`iife`／`cjs`／`amd` 之入口同時有 default 與具名匯出即建置失敗）：主入口不得有 `export default`（整組以 `import * as` 取用；以套件名經 UMD 取用者得同一組）；`composeNamespaces('WKnowledgeRelate', NAMESPACES)` 仍須於模組頂層呼叫作載入期重名檢查（回傳值不用），`NAMESPACES` 與 `export *` 為同一組模組。守門：`unit-relate-entry`。
14. **外來文字之壓行與截斷**：放進 md 標題、清單項、提示詞區塊、日誌行之外來文字（筆記之標題、概念、注意事項、理由，模型所給之 slug，錯誤訊息）一律 `oneline(值, null)`（第二參數不可省：省略即截為 200 字）；日誌行只為辨識者可給上限。截斷後入庫者一律 `cutAtChar`（直接 `slice` 切在一個字元中間者，儲存層拒收整筆）。兩者皆取自抓取套件，`src/` 不自寫。
    - 站點全集（19 處，皆已套）：A 關聯總覽 `stages/relationIndexStage`（總標題、篇標題、→ 列、← 列；`graph.json` 與 frontmatter 刻意不套：`graph.json` 保留原值；frontmatter 不另壓行，換行由序列化換成空格，其餘空白保留）；B 提示詞區塊 `domain/relateDomain`（`qualityTag`、`targetLines`、`candidateLine`、`reevalTargetLines`、`reevalNeighborLine`、`checkSideLines`；概念與注意事項先相接、後壓行，不逐項壓行；類別、證據等級、型別、slug 為清單內之值或自產值，刻意不套）；C 日誌 `stages/relateStage`、`stages/reevalSegment` 之「逐項鏈異常」與 `stages/relateChain` 之「slug 尾碼救回」（上限 60）；D 投影兩章之列 `stores/noteProjection`、票之理由 `stores/edgeCheckKit.baseVerdictOf`、納入閘之理由 `standards/edgeGate.normalizeEdgeProposal`；E 入庫之待判原因 `standards/edgeQueue.queueEdgeReview`（160）、`standards/stockFix` 之轉交衝突核對（160）、`stages/edgeReviewSegment` 之轉交衝突核對（120）。
    - 盤點：`git grep --untracked -nF "replace(/\s+/g, ' ')" -- src` → 0；`git grep --untracked -nF "cutAtChar(" -- src` → 3（E）；`git grep --untracked -nF "errors.join('；')" -- src` → 4，皆在 `oneline(` 內；`git grep --untracked -nE "\.slice\(0, [0-9]+\)" -- src` → 24，歸類如下，新增之行須能歸入其一：
        - 取陣列前幾項（13）：`bench/relateBench`（2）、`stores/noteProjection`（未寫入者之例）、`ops/noteOps`（2：`pruneDangling`、`reevalBaseline` 之 `sample`）、`stages/checkPanelPages`、`stages/reevalSegment`（md 讀不到之例）、`stages/relateChain`（3）、`stages/relateStage`（半狀態）、`standards/edgeStandards`（2）。
        - 雜湊取前段（3）：`stores/conflictEvents` 之 id、`stores/edgeCheckKit`（2）。
        - 拋錯、日誌與閘之訊息（4）：`createKnowledgeRelate`、`ops/noteOps` 之 `restoreNote`、`stages/relateChain` 之 slug 解析不到、`standards/edgeGate` 之型別不在清單。
        - 入庫而值不足上限（3）：`stages/relateStage` 與 `stages/reevalSegment` 之末次錯誤（150；各呼叫端傳入者皆較短）、`standards/stockFix` 之沿革字形說明（160；只含欄位名與計數）。
        - JSDoc 範例（1）：`stores/edgeRetire`。
        - 另 `stores/conflictEvents` 同一行之 `reason` 截 200 寫 JSONL：半個字元經跳脫，寫入與讀回皆不失敗。
    - 守門：`unit-relate-package` ⑤（不自寫壓行）、`unit-relate-stage`〈候選比對與關聯總覽〉、`unit-relate-domain` ③、`unit-relate-log-contract`、`unit-relate-reeval`、`unit-relate-projection`、`unit-relate-gate`、`unit-relate-conflictcheck`、`unit-relate-holds` ③、`unit-relate-stockfix`〈真 LMDB〉、`unit-relate-edgereview`。

## 盤點指令與判準

| 項 | 指令 | 判準 |
|---|---|---|
| 全套測試 | `npm test`（＝`mocha --parallel "test/*.test.mjs" --timeout 180000`） | 0 失敗；pending 只有真 AI 之案 |
| 結構與守門 | `unit-relate-package`（邊界、層序、中立、發布面、打包清單、範例、舊名與沿革）、`unit-relate-registry`、`unit-relate-contract`、`unit-relate-log-contract`、`unit-relate-entry` | 皆綠 |
| 提示詞基準 | `node test/tools/genPromptGolden.mjs`（比對模式「與標準檔逐字相同」） | exit 0；0 差 |
| 指紋 | `planRelateBench(role).promptFp`（同評分報告 `meta.promptFp`）；`模型評比.csv`「提示詞指紋」欄 | 提示詞或題組改了而未重跑即不符；本套件不存放「已驗指紋」記錄，使用端自記者自行比對 |
| 按需引入 | `git grep -nE "from 'lodash-es'" -- src toolg g.mjs`、`git grep -nE "from 'wsemi'" -- src toolg g.mjs`、`git grep -nE "from 'node:" -- src toolg g.mjs` | 三條皆無輸出 |
| 編譯 | `node toolg/gDistRollup.mjs` 後以 `require` 載入 `dist/w-knowledge-relate.umd.js`，具名匯出鍵與型別須同主入口（ESM）之具名匯出 | exit 0；載入不拋；鍵集相同 |
| 文件 | `node node_modules/jsdoc/jsdoc.js -c .jsdoc`、`node toolg/gDocsExams.mjs`、`node toolg/genDocsDist.mjs` | 皆 exit 0；JSDoc 覆蓋 100%（匯出函數之說明、`@param`、`@returns`、`@example`） |
| 入口匯出形式（鐵則 13） | `git grep -n "export default" -- src/WKnowledgeRelate.mjs` | 0 筆 |
| 下游回歸 | 下游套件全套＋使用端全套 | 0 失敗 |

## 測試清單（`test/`）

- 結構與契約：`unit-relate-package`、`unit-relate-registry`、`unit-relate-contract`、`unit-relate-log-contract`、`unit-relate-locale`、`unit-settings`、`unit-vocab`、`unit-relate-prompts`、`unit-relate-object`、`unit-relate-entry`、`unit-relate-assembly`
- 邊與段：`unit-relate-edges`、`unit-relate-gate`、`unit-relate-stage`、`unit-relate-change`、`unit-relate-rotation`、`unit-relate-forward-reserve`、`unit-relate-aicall`、`unit-relate-chain`、`unit-flow-relate`、`unit-relate-conflictcheck`、`unit-relate-edgereview`、`unit-relate-reeval`、`unit-relate-standards`、`unit-relate-checks`、`unit-relate-delete`、`unit-relate-projection`、`unit-relate-stockfix`、`unit-relate-holds`、`unit-relate-audit`、`unit-relate-domain`、`unit-flow-provenance`、`unit-relate-provenance`（REL-19）
- 選項與寫入：`unit-relate-strict-range`（GEN-26）、`unit-relate-async-domain`（GEN-27）、`unit-relate-note-file`（REL-21）、`unit-relate-interrupt`、`unit-relate-interrupt-rollback`（STD-30；`test/tools/edgeFaultScenes.mjs`）
- 時刻參數：`unit-relate-time-params`（鐵則 12；時區探針 `test/tools/timeZoneProbe.mjs`）
- 評分：`unit-relate-bench`；真 AI：`api-relate-bench-ai`（`WK_LIVE_AI=1` 才跑）
