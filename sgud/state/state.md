# 現況（w-knowledge-relate）— 2026-12-26

> 只記現況，不寫過程（過程在 `../exp/`）。接續工作先讀本檔；完成一項功能或結束一輪工作即更新。
> **路徑基準**：原始碼在 `src/`，本檔所列檔案路徑除已標 `src/`、`test/`、`toolg/` 者外皆相對 `src/`。

## 身分與位置

- npm 套件 `w-knowledge-relate`（`package.json` 版本 1.0.97）；主入口 `src/WKnowledgeRelate.mjs`（只有具名匯出，282 名；無 default，鐵則 13）、總組裝 `createKnowledgeRelate`、執行期件 `createRelateRuntime`、物件 `relateObject.mjs`；`main` 指 `dist/w-knowledge-relate.umd.js`。
- 佈局：`src/`（根層 5 檔＋`bench/ core/ domain/ ops/ stages/ standards/ stores/`）、`test/`、`toolg/`、`g.mjs`（離線範例）、`模型評比.csv`；不設 `exports`／`files`、不提供 `.npmignore`（npm 包＝git 版控內容，`sgud/` 與 `test/tools/` 隨包）。
- 執行環境：Node.js 24 以上（`wsemi` 之要求）。
- 依賴：`w-knowledge-capture` ^1.0.108（其 AI 調度層須 `w-dispatch-ai` 1.0.86 起；經 `src/core/capturePackage.mjs`，含扣保留之 AI 呼叫之包裝 `reservedAiCallOf`、一次呼叫之估計 `captureCallMsOf`、時刻判準 `msOfTimeTZ`／`msOfTimeTZParam`；指定詞 `w-knowledge-capture/src/WKnowledgeCapture.mjs`；1.0.12 起提供產出鏈共用件與各段 `ctx.stamp`）、`w-knowledge-summarize` ^1.0.98（經 `src/core/summarizePackage.mjs`；指定詞 `w-knowledge-summarize/src/WKnowledgeSummarize.mjs`，另取其 `src/core/strictOpts`、`src/stores/noteFile`、`src/stores/openRun` 三個內部件；測試橋接取其 `test/tools/`；md 切章之讀法只在該套件一份）、`wsemi` ^1.9.127；dev：`w-data-pipeline` ^1.0.92、`w-dispatch-ai` ^1.0.175、`w-orm-lmdb` ^1.0.123（測試用）、`w-package-tools`（編譯與文件工具）。
- 被誰用：下游經各自之埠，以 `w-knowledge-relate/src/…` 與 `w-knowledge-relate/test/tools/…` 深層路徑取本套件之件。
- 發布狀態：已發布；現行版見 `package.json`。

## 結構

| 項 | 狀態 |
|---|---|
| 層序 | `core ← stores ← standards ← { stages, ops }`（REL-15；`unit-relate-package` 守門） |
| 編譯 | `node toolg/gDistRollup.mjs` 產 `dist/w-knowledge-relate.umd.js`；external／globals 自 `src/WKnowledgeRelate.mjs` 之 import 圖盤點（原則見檔頭）；`require` 載入之具名匯出與主入口（ESM）同一組；主入口無 `export default`（鐵則 13；2026-12-08，未發布）；固有警告（UMD 依賴 node 內建模組）不處理 |
| 文件 | `jsdoc -c .jsdoc` 與 `toolg/gDocsExams.mjs`、`toolg/genDocsDist.mjs` 皆成功；`src/` 各檔之頂層具名匯出宣告：函數 201 個皆有 JSDoc 與 `@returns`、`@example`，常數 87 個皆有 JSDoc（2026-12-26 以語法樹計；不含轉匯出） |
| 發布面 | 無 `.npmignore`；`npm pack --dry-run` 清單含 `sgud/` 與 `test/tools/`、不含 `CLAUDE*.md`、`tmp/`、`test/_tmp/`（`unit-relate-package` ②〈發布面〉〈打包清單〉守） |
| 範例 | `g.mjs` 離線可執行（不連網、不呼叫真 AI），輸出與檔末 `// =>` 逐行相符，README 之 Example 含其全文（`unit-relate-package` ② 守） |

## 最近驗證

| 日期 | 項 | 結果 |
|---|---|---|
| 2026-12-27 | 相依升至 w-knowledge-summarize ^1.0.100（章名去頭尾之全形空白）、wsemi ^1.9.128；程式與測試不變 | 整套 **808 ✓、0 ✗、4 pending** |
| 2026-12-26 | 發布前複驗(主控)：w-knowledge-capture 升至 ^1.0.108、w-orm-lmdb 升至 ^1.0.124；`unit-settings` 補 `ptimer` 樣本；回退之中斷掃描改以關鍵動作（寫邊、附寫處置帳、建與刪標記檔）判情境有效，不以動作總數判（抓取套件新版附寫一列之檔案動作較少） | `npm test`（wsemi 1.9.127）808 passing、4 pending、0 failing；w-knowledge-extract 以本版原始碼跑整套 1692 passing、0 failing |
| 2026-12-26 | 已回退之列不再回退、結案前以現值重判、標記檔之帳列核對、寫檔失敗逐篇隔離、未寫成者一律入帳、席位與巢狀節給錯即拋、單獨呼叫之段先驗後寫（GEN-26、REL-21、STD-29／30）後全套（`npm test`） | **808 ✓、0 ✗、4 pending**（前次 767；pending 為 `api-relate-bench-ai` 四角色）；另以未發布之 wsemi 1.9.128 跑一次：808 ✓、0 ✗、4 pending；自訂變異 75 項全殺；中斷掃描五情境（套用、回退三種交付、投影）4872 格 0 不符，同一情境對改前樹 6 案紅；合成世界 30 組（並行 1）改前改後，除回傳多空之 `skipped` 外 0 處不同；`dist/`、`docs/` 未重產 |
| 2026-12-26 | 選項給錯即拋、寫回 md 之查核、存量處置之中斷後重跑、碼元序、等待組提示詞（GEN-26～28、REL-21、STD-30）後全套（`npm test`） | **767 ✓、0 ✗、4 pending**（前次 698；增 69，新檔五個共 68；pending 為 `api-relate-bench-ai` 四角色）；另以未發布之 wsemi 1.9.128 跑一次：767 ✓、0 ✗、4 pending；自訂變異 136 項全殺；中斷掃描 1616 格 0 不符（改前 1404 格紅 218）；合成世界 30 組改前改後，除總覽之排序與帳列序號外 0 處不同；`dist/`、`docs/` 未重產 |
| 2026-12-25 | 發布前全套（`npm test`） | **698 ✓、0 ✗、4 pending**（pending 為 `api-relate-bench-ai` 四角色） |
| 2026-12-25 | 補壓行、清單欄上限、手改偵測之測試，並更正 README §19 與帳本之敘述（鐵則 14、REL-07／12／15、STD-11；`src/` 未改）後單跑受影響之測試檔 | `-stage` 39、`-domain` 16、`-projection` 21、`-gate` 19、`-log-contract` 12、`-package` 24，皆 0 ✗；增 3 案（`-domain` 1、`-projection` 2）；24 種變異殺 22、等價 2（納入閘之理由只換 `\n`、slug 救回日誌先換 `\n` 再壓行；隨機輸入 40,020 筆與 20,000 筆，差異皆 0）；全套未跑 |
| 2026-12-25 | 外來文字壓成單行、入庫前之截斷不切開字元、日誌契約之驗證分工（帳本鐵則 14、REL-07／12／15）後全套（`npm test`） | **695 ✓、0 ✗、4 pending**（pending 為 `api-relate-bench-ai` 四角色）；新案對改前碼 9 ✗；自訂變異 49 項殺 47（餘 2 等價）；機械變異 265 項首輪殺 224，存活 41 項補案 30（重跑全殺）、等價 11；提示詞標準檔逐字相同；`dist/`、`docs/` 未重產 |
| 2026-12-24 | 邊之逐欄比對改用抓取套件之 `canonOf`（REL-04）、評分之回覆欄取所採之票（STD-27）後單跑受影響之測試檔 | 17 檔 **370 ✓、0 ✗、0 pending**（逐檔依序跑，含 `unit-relate-package`、`-edges`、`-bench`、`-delete`、`-stage`、`-conflictcheck`、`-edgereview`）；全套未跑；`dist/`、`docs/` 未重產 |
| 2026-12-08 | 主入口去掉 `export default`（鐵則 13；`composeNamespaces` 保留作載入期檢查；測試與 `g.mjs` 改 `import * as`）後全套（`npm test`） | **672 ✓、0 ✗、4 pending**（改前 671 ✓；增 1 案＝載入期檢查之涵蓋）；`dist/`、`docs/` 未重產 |
| 2026-11-02 | 結構整理後全套（`npm test`）：原始碼移入 `src/`、補根目錄檔與 `toolg/`、`package.json` 依賴對齊、JSDoc 補齊、README 標頭與 Example、命令列用法字串改實際路徑、`sgud/` 改套件角度 | **551 ✓、0 ✗、4 pending**（pending 皆為 `api-relate-bench-ai` 四角色，未設 `WK_LIVE_AI=1` 不發真實請求）；整理前 548 ✓、0 ✗、4 pending（新增〈打包清單〉〈範例 g.mjs〉〈命令列用法為實際路徑〉三案） |
| 2026-11-05 | 正向段亦扣保留時間（REL-18）後全套（`npm test`）；新增 `unit-relate-forward-reserve` 15 案，對正向段保留邏輯植入 19 個變異皆被殺；既有保留時間案 4 案之環境改為正向席首家逾時短於被測段之（斷言不變） | **567 ✓、0 ✗、4 pending**（pending 同上）；新測試首版 13 案對修前碼 12 紅、1 綠（未注入保留之行為不變案），後補 2 案（池空不報停止、`opt.rounds` 打錯不被吞）以變異驗證；`dist/`、`docs/` 未重產（發布時自動產製） |
| 2026-11-08 | 撤回（`revertEdgeRevision`）改為撤銷該次改寫所留之產出鏈（REL-19〈撤回與撤銷〉）後全套（`quiet-run --lock`）：`unit-flow-provenance` 之撤回案改為三段帳各三案（改寫前帶產出鏈／改寫前無／舊帳列）＋判不了＋無須動，`unit-relate-provenance` 加撤銷共用件之單元；對 25 種變異（含「仍追加 null 紀錄」「不退歷史」）逐一跑兩個新檔 | **630 ✓、0 ✗、4 pending**（前次 614；增 16）；行為測試對本輪改動前之工作樹 11 ✗、21 ✓；25 種變異全數被殺（0 存活）；入口具名匯出 278 → 283 |
| 2026-11-08 | 邊之產出鏈（REL-19）後全套（`npm test`，`quiet-run --lock`）：新增 `unit-flow-provenance`（行為，各寫邊點）與 `unit-relate-provenance`（新件之單元、選件、`graph.json` 開關）；三處既有斷言刻意更新（撤出理由清單加 `reprocess`、`relate` 設定 30 葉、deps 鍵集加 `promptFpOf`）；對 46 種變異植入逐一跑兩個新檔 | **614 ✓、0 ✗、4 pending**（前次 567；增 47＝新案 `unit-flow-provenance` 22＋`unit-relate-provenance` 25；pending 同上）；行為測試對 `git archive HEAD` 之修前碼 21 ✗、1 ✓（`graph.json` 預設不變）；46 種變異全數被殺（0 存活）；`dist/`、`docs/` 未重產（發布時自動產製） |
| 2026-11-10 | 扣保留之 AI 呼叫進門與遞補鏈內分開判（REL-20；使用端 Gitea #128）後全套（`npm test`，`quiet-run --lock`）：新增 `chainStepMsOf`（`core/relateSettings`）、`reservedCallOf`（`stages/relateAiCall`）；`unit-relate-aicall` 加 `chainStepMsOf／reservedCallOf` 案、六類呼叫接線案（席位未給與各席給 `minAttemptMs` 兩種）與站點全集盤點案、新檔 `unit-relate-chain`（真轉接層＋真調度層＋本機假 REST，固定埠 8863）、`unit-relate-conflictcheck` 加鏈內續派案與既有衝突邊兩席案、`unit-relate-forward-reserve` R6 改斷言；對 15 種變異（五個呼叫點各改回舊寫法、鏈內不扣保留、鏈內改用開工門檻、拿掉進門判定、加回「全鏈失敗改標 skipped」、不採席位 `minAttemptMs`、計續派門檻不帶席位、衝突核對第二席單獨改回舊寫法、恰等門檻錯誤中止、進門回傳缺欄）逐一跑受影響九檔 | **641 ✓、0 ✗、4 pending**（前次 630；增 11 案）；新案對 `git archive HEAD` 之修前碼：`unit-relate-aicall` 與 `unit-relate-chain` 載入即失敗（無 `chainStepMsOf`／`reservedCallOf`），其餘三檔以去除該匯入之變體跑得 7 ✗（接線案 11 種段／席別為 `[true, true]`、站點盤點案、鏈內續派兩案、R6 等）；15 種變異全數被殺（0 存活；基準 186 ✓）；入口具名匯出 283 → 285；`dist/`、`docs/` 未重產（發布時自動產製） |
| 2026-11-11 | 扣保留之 AI 呼叫改經抓取套件之 `reservedAiCallOf`、開工門檻改 `captureCallMsOf`、判定小組第三席之逐次進門門檻（排程第 402 項、使用端 Gitea #132；REL-20 續）後全套（`npm test`，`quiet-run --lock`）：依賴升 `w-knowledge-capture` ^1.0.18、`w-dispatch-ai` ^1.0.86（dev）；刪 `reservedCallOf`／`chainStepMsOf`／`callTimeoutMsOf`；`unit-relate-chain` 改事件同步（替身伺服器收件時推進可控時鐘，0.15 秒）；`unit-relate-aicall` 擴為 12 種段／席別、加進門門檻、席位 `timeoutMs`／`extraProviders` 開工案與三席輪流最大之段門檻案；三段各加 #132 段層案（含每頁守門）；`unit-settings` 補 `growth` 樣本（抓取套件之新設定型別）；外審（terra）4 條皆屬實已修；對 37 種變異逐一跑受影響六檔 | 修後 **651 ✓、0 ✗、4 pending**（前次 641；淨增 10 案＝`unit-relate-aicall` +6、`unit-relate-chain` +1、三段各 +1、重評另 +1〈前兩席並行之呼叫〉、`unit-settings` −1〈原 `callTimeoutMsOf` 案〉；pending 同前）；修前（同依賴、HEAD 碼）**639 ✓、2 ✗**（`unit-settings` 缺 `growth` 樣本）；新案對 HEAD 碼 9 ✗（新增之行為案全紅、回歸案 171 ✓；外審後補之 5 案另以變異證明）；37 種變異全數被殺；入口具名匯出 285 → 282；`dist/`、`docs/` 未重產（發布時自動產製） |
| 2026-11-02 | 編譯與載入 | `toolg/gDistRollup.mjs` exit 0；`require(dist)` 具名匯出 269＝主入口 269，集合與型別同；`jsdoc`、`gDocsExams`、`genDocsDist` exit 0 |

## 功能現況（對應規則帳本）

| 功能 | 狀態 | 規則／測試 |
|---|---|---|
| 正向（新筆記、內容變更之筆記）、投影、總覽 | 落地 | REL-01～08；`unit-relate-stage`、`unit-flow-relate`、`unit-relate-projection` |
| 保留時間（`opt.reserveMs`／`deps.reserveMs`）：正向段與反向、輪巡、重評、既有邊覆核、衝突核對皆扣；正向段開工前與每輪開工前判，不足即少做幾輪（開工前即不足 → `forwardDeferred`，新筆記留池）；未注入（0）行為同未扣 | 落地 | REL-18；`unit-relate-forward-reserve` |
| 扣保留之 AI 呼叫：五處呼叫點（12 種段／席別：正向、反向、輪巡；重評、既有邊覆核、衝突核對各 3 席）經抓取套件之 `reservedAiCallOf`（經 `core/capturePackage`；本套件之 `reservedCallOf`、`chainStepMsOf`、`callTimeoutMsOf` 已刪）——進門以本次之進門門檻判、遞補鏈內以續派門檻（`min(進門門檻, 席位 minAttemptMs〔未給取 60 秒〕)`）判且扣保留、`budgetMs` 與扣保留之剩餘取小；段之開工門檻＝抓取套件之 `captureCallMsOf`（席位 `timeoutMs` → `ai.providerTimeouts` → `ai.extraProviders` 條目 → `ai.timeoutMs`；判定小組取三席之最大），整段延後與每頁／每輪守門用之；**判定小組三段之第三席逐次給 `startMs`＝`captureCallMsOf(settings, 第三席)`**（Gitea #132）；全鏈真失敗照計失敗、被截止切斷者（依調度層之 `budget`／`budget-cut`／`aborted`）為中止 | 落地（入口具名匯出 285 → 282） | REL-20；`unit-relate-aicall`、`unit-relate-chain`、`unit-relate-conflictcheck`、`unit-relate-edgereview`、`unit-relate-reeval`、`unit-relate-forward-reserve` |
| 邊之產出鏈（`produced`／`producedHistory`／`producedHistoryDropped`）：新建與可見欄位改變之寫入追加一筆（stamp、stage、seat、provider〔遞補時為遞補者〕、promptFp、pkg、at）；判定小組改寫取被採用之那一票；不呼叫 AI 者 seat／provider 同時 null；舊邊不回填；`graph.json` 預設不變、`relate.graphProduced` 開啟時帶 `produced:{ stamp, stage, provider }`；選件 `edgesByProvenance(deps, query)`（純讀）；撤出理由 `reprocess` 已登錄；回退（存量處置）與撤回（`revertEdgeRevision`）撤銷該次改寫所留之產出鏈（不追加；撤回回傳 `producedUndo:{ done, how, why? }`，三段稽核之改寫列 `edge` 另帶改寫前之產出鏈三欄） | 落地 | REL-19；`unit-flow-provenance`、`unit-relate-provenance` |
| 反向段 `relate.reverse.perRun`（預設 0）、候選輪巡 `relate.rotation`（預設 0） | 落地，預設停用 | STD-20；`unit-relate-rotation` |
| 重評 RS5（兩席；`relate.reeval.apply` 預設 false） | 落地；**開閘須使用者同意** | REL-13；`unit-relate-change`、`unit-relate-aicall`、`unit-relate-reeval` |
| 衝突核對 RS4（`relate.standards.conflictCheck`，預設關） | 落地；兩席段入項前預檢、twoSeat 票 | STD-11／27／29；`unit-relate-conflictcheck` |
| 既有邊覆核 RS6（`relate.standards.edgeReview`，預設關） | 落地 | STD-19；`unit-relate-edgereview` |
| 刪除墓碑、撤銷（`undoDeleteNote`）、重新收件（`restoreNote` 預演／續作）、`restoreEdge`、`revertEdgeRevision`、`pruneDangling` | 落地（具名匯出，不附命令列） | REL-09／16／17；`unit-relate-delete`、`unit-relate-edges` |
| 檢定標準 RS1～RS10 之掃描、存量處置（逐單位回退、resolvable 結案） | 落地 | STD-06／22／25／26／29；`unit-relate-standards`、`unit-relate-stockfix`、`unit-relate-holds`、`unit-relate-audit` |
| 衝突定義單一來源 `CONFLICT_DEFINITION` | 落地 | REL-14；`unit-relate-prompts`、`unit-relate-domain` |
| 免費 AI 能力評分（四角色；通用題組 15／15／15／16 案） | 落地；命令列 `node src/bench/cli.mjs` | GEN-15／16；`unit-relate-bench`、`api-relate-bench-ai` |
| 選項給錯即拋、空陣列一項都不選、不認得之鍵即拋（存量處置、稽核、維運件、投影與總覽、三個子階段、關聯物件及其巢狀節、候選與佇列之純函數）；席位給了而非一般物件即拋；可單獨呼叫之段先驗後寫 | 落地（晚於 1.0.96） | GEN-26；`unit-relate-strict-range` |
| 寫回既有之筆記 md 前查屬性區塊、比對全文；寫檔失敗逐篇隔離；未寫成者列明並一律記入待投影帳；總覽重建失敗者下輪再建 | 落地（晚於 1.0.96） | REL-21；`unit-relate-note-file`、`unit-relate-interrupt` |
| 存量處置先記帳再寫，套用與回退中斷後可重跑（標記檔、作廢列、帳列之 `seq`）；回退略過已回退之列（`skipped`）；結案前以現值重判；標記檔之帳列不在處置帳內即拋 | 落地（晚於 1.0.96） | STD-29、30；`unit-relate-interrupt`、`unit-relate-interrupt-rollback`、`unit-relate-stock-recheck` |
| domain 之四支組提示詞函數可回 Promise；排序一律依字元碼 | 落地（晚於 1.0.96） | GEN-27、28；`unit-relate-async-domain`、`unit-relate-package` ⑤ |
| 外來文字壓成單行（總覽之標題與清單列、提示詞區塊、日誌行、兩章之標題與理由、納入閘與核對件之理由）、待判原因之截斷不切開字元（3 處） | 落地（晚於 1.0.95）；`graph.json` 仍為原值，frontmatter 不另壓行（換行由序列化換成空格，其餘空白保留）；標題、概念、注意事項含半形空格以外之空白字元、連續空白或頭尾空白之筆記，其 RS4／RS6 檢核紀錄重核一次（README §19） | 帳本鐵則 14、REL-07／12／15；`unit-relate-stage`、`-domain`、`-log-contract`、`-reeval`、`-package`（⑤）、`-projection`、`-gate`、`-conflictcheck`、`-holds`、`-stockfix`、`-edgereview` |
| 時刻字串須帶時差（存量處置套用、讀帳 since、還原／撤回之時鐘、維護段 nowIso、選件 since／until、完成期限設定、排入登錄之 at 只讀一次） | 落地（隨抓取套件 1.0.72；不合者寫入前拒收） | 帳本鐵則 12；`unit-relate-time-params` |

## 已知缺口與待辦

- **時刻參數之範圍外**（帳本鐵則 12〈刻意不套〉）：不經總組裝而直接組子階段且自備不帶時差之時鐘者，段內登錄待判時才拋（可能已部分寫入）；讀本套件自寫欄位之 `Date.parse` 比較照舊；`opt.at`／時鐘為 `Z` 或毫秒寫法時邊之 `produced.at` 取本機現在（行為同前）。
- **一次呼叫之估計之已知限制**（抓取套件 `captureCallMsOf`；README §17）：取席位之 `use`，冷卻重排使實際首家可能不同；同 id 之 `ai.extraProviders` 取第一筆（調度層取最後一筆）；調度層內建條目表自帶之逾時看不到。修前「開工門檻不含席位 `timeoutMs`」已於排程第 402 項解（改用 `captureCallMsOf`）。
- **改寫之兩步寫入**：`writeEdge` 為 `patch` 後回讀、不符再 `replace`；重評、衝突核對、既有邊覆核、型別改名與 `revertEdgeRevision` 仍經之。中止於兩步之間者，該邊之產出鏈或沿革殘留舊鍵，下次改寫同一邊時更正；可改為一次 `replace`（回饋檔）。
- **`onEdgeFixed` 之宿主存檔時機**（README §17）：宿主於套用返回後才存檔者，中止於其間即遺失該次之換值，本套件無從得知。
- **RS5 開閘**（須使用者同意）：逐條覆核影子期候選帳 → 先 `'additive'` 再 `'all'`；第二席需有逐案兩回全過之席位。
- **`模型評比.csv`** 含已不在 `w-dispatch-ai` 內建目錄之列（歷史記錄，不影響執行）；「AI 工作目錄」欄有兩種寫法（「套件外之工作目錄」「專案外之工作目錄」，抓取套件 1.0.2 起寫後者）。
- **已知限制**（README §17 餘者）：`restoreNote` 之 `noteGate` 未注入 → WARN 原樣還原；`netGuard` 未給＝不判斷。
- **疑似缺陷與遺留（只記，未修）**：
  - `stages/relateStage.mjs` `admitSurfaced`：`cfg.lang` 非繁體中文時 RS3 回「不適用」，`every(status===PASS)` 恆 false，合併時浮上之沿革條目永遠不升任（預設語言不受影響）。
  - README §9 稱「重評缺 `holds` 時判不了之邊不登錄待判（WARN）」，但 `stages/reevalSegment.mjs` 於 `reeval.perRun > 0` 缺 `holds` 即拋；`test/unit-relate-reeval.test.mjs` 有兩案之案名與斷言不一致（案名「未開 holds → WARN、下輪重評」，案內斷言開工即拋；另一案名「邊時刻 ≥ 版本」，實作為 `at > version` 才排除）。
  - `stores/reverseCandidates.mjs` `createReverseIndex`：K=1 時分數池含新筆記自身，反向段不產生任何待處理對（K≥2 才有效）。
  - `stages/conflictCheckSegment.mjs` `writeProposal` 直接讀 `rt.createdThisRun`／`rt.admitSurfaced` 無預設值；`stages/reevalSegment.mjs` `markNoteProgress`／`mwReevalApply` 對 `seg.coSelected` 為隱性依賴。
  - `ops/noteOps.mjs` `restoreNote` 預演時，`deps.noteGate` 未注入只發 WARN、不記 `refused`，預演看不出實跑缺閘之差別。
  - `stores/relateLedgers.mjs` `loadLedgerJson` 之 `quarantine:false` 於 `src/` 內無呼叫端（供下游與測試）；`stores/conflictCheckPolicy.mjs` `checkVerdictOf` 只轉呼叫 `baseVerdictOf`，JSDoc 列之 `o.conflictType` 未被讀取。
  - 公開文字殘留：`src/standards/stockFix.mjs`（處置帳說明）與 README §13 有「四工作與宿主同一本帳」字樣；`test/unit-relate-package.test.mjs`、`unit-relate-registry.test.mjs` 之偵測樣本含宿主本地目錄名（偵測用，非殘留）；部分測試註解仍帶審計代號（如 `unit-relate-conflictcheck`、`unit-relate-delete`、`unit-relate-stage` 之「終審 D…」）。
  - 規則 GEN-19／22 之橋接死轉出無自動守門案（`test/tools/captureForTest.mjs`、`summarizeForTest.mjs` 所轉出之 74 名皆有使用者，為人工盤點）。
  - 規則 GEN-01 限定「彙整」之用法與 `src/logContract.mjs` 等處一般動詞用法不符（無守門）。
- **`sgud/`** 於 2026-11-02 改為套件角度：宿主專屬之規則、流程與經驗已移出（缺號見 `../rule/rulebook.md`〈已移出〉、`../proc/process.md`〈已移出〉）。

- **邊之產出鏈之已知限制**（REL-19／README §17）：輪巡（規格未列）記為 `relate`；還原類（規格未列）原樣放回者帶撤出前之產出鏈、確定性修正或使用者新理由者追加 `standards-fix`；撤回判不了改寫前之產出鏈者（舊帳列且現行邊不符判準）不動產出鏈並於回傳帶原因字樣，歷史滿 50 筆後之改寫已捨去最舊一筆而退一筆時捨去數不減；`promptFp` 為「內建題組＋現行詞彙」之提示詞版本（不含 `cfg.prompts` 之覆寫；經 UMD `dist` 取用時內建題組不隨包而省略）；`provider` 空字串者不寫產出鏈；`produced` 鍵集縮減或歷史滿額輪替時 `writeEdge` 回讀不符而走 `replace`（兩次寫入，各為單次交易；同 `history` 變短之既有路徑。中止於其間者理由已是新值而產出鏈殘留舊鍵——存量處置已改為單次 `replace`，其餘寫入處未改，見〈已知缺口〉之〈改寫之兩步寫入〉）。

## 瀏覽器之啟動改經 w-playwright(2026-11-13,主控;排程第 442 項)

- 本套件打包 w-knowledge-capture 之原始碼,其抓取階梯經 w-fetch-web 啟動 Chromium;w-fetch-web 1.0.44 起一律經自有套件 `w-playwright`(合併 `--disable-features` 以免 Chromium 每次啟動以錯誤密碼登入 Windows、10 次即鎖帳號).
- 改動:`toolg/gDistRollup.mjs` 之 globals／external 由 `'playwright'` 改 `'w-playwright'`(各 1 處);`dependencies` 不另宣告 `w-playwright`(依本套件帳本之依賴對帳:`src/` 未直接匯入者不列;經 w-knowledge-capture 之依賴取得,同原 playwright 之作法);w-knowledge-capture 隨發布升至最新.

## 需使用者決定者

- 無新項（RS5 開閘、RS6 開啟皆已記為須同意之既定程序）。
