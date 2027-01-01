# 累積經驗 — 通則（w-knowledge-relate）

> 本套件開發與使用中累積之經驗通則（測試之 cwd、邊庫與變更／刪除；AI 供應商與席位、prompt 長度見 `experience_ai.md`，檢定標準之判準見 `experience_standards.md`）。節號沿用最初編號（缺號者非本套件之節）；關聯之設計與審計教訓見 `experience_relate.md`、`experience_relate_data.md`、`experience_package.md`（§26～§47）。日期一律絕對日期。
> **路徑基準**：原始碼在 `src/`，本檔所列檔案路徑除已標 `src/`、`test/`、`toolg/` 者外皆相對 `src/`；盤點指令在套件根重跑（`git grep` 只搜追蹤檔）。
> **用語**：「使用端」＝使用本套件之專案；「抓取套件」＝npm `w-knowledge-capture`；「摘要套件」＝npm `w-knowledge-summarize`；「下游」＝讀本套件產物之後續工作。

本檔於 2026-12-30 續拆為 `experience_general.md`(本檔)、`experience_ai.md`、`experience_standards.md`(只搬移,標題與內容不變);各條所在之檔見 `experience.md` 之索引,或以條號 Grep 本資料夾.

## 16. 測試之 cwd 與「匯入即執行」

- **形狀**:會 `import()` 或執行所掃到之檔案的測試,若以 cwd 為掃描根(`path.resolve('.')`),從別的目錄(例如使用端專案根)直跑套件測試檔時,掃描根就變成別處,匯入到別處的入口腳本;腳本頂層若有副作用(頂層 await 跑管線、寫庫),**「import 它」等於「執行它」**。曾有此事故:自使用端專案根直跑一支套件的入口匯出測試,逐檔 import 掃到使用端的觸發腳本,在排程停用期間啟動了一輪正式管線(執行鎖照取、日誌照寫、呼叫了一次免費 AI,事後以行程命令列與用量計數界定影響並回退)。以 BFS 順序,入口腳本先於暫存工具被匯入並以頂層 await 卡住其後之匯入——否則暫存目錄內的寫庫腳本也會被執行。
- **成因(流程)**:①套件測試不在套件根執行——為省一次 `env -C` 改從使用端專案根跑;②測試以 cwd 為掃描根。
- **修正**:所有會列舉原始碼並 `import()` 之測試,根一律取自模組位置:`path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')`(規則帳本 GEN-09;本套件 `unit-relate-entry`〔檔頭明載「本測試會 import(＝執行)根下每一支 .mjs,套件根須與 cwd 無關」〕、`unit-relate-package`、`unit-relate-bench`、`unit-relate-registry`、`unit-relate-holds` 皆如此)。**通則:會 import 或執行所掃到之檔案者,根一律取自模組位置;入口腳本之頂層副作用使「import 它」等於「執行它」**,故命令列／入口腳本須以直接執行判定守門:本套件 `src/bench/cli.mjs` 以 `isDirectRun(import.meta.url)` 守門,被 import 時不執行,`unit-relate-bench` 另起行程只 import,驗「無輸出、離開碼 0」。
- 套件測試一律自套件根跑(`npm test`,README §15)。依 cwd 找測試的執行器,工作目錄一錯就跑成另一個對象——要指定根時用 `npm --prefix <根> test`,不靠當下 cwd。
- 盤點:`git grep -nE "path\.resolve\('\.'\)|readdirSync\(\s*'\.'|process\.cwd\(\)" -- test src toolg` → 應為空(現況 0 命中)。
- **研判紀律**:發現異常日誌後先查行程命令列與 AI 用量計數,再以檔案修改時間列出期間內被改之檔案——三者交叉即可在數分鐘內界定影響範圍,不需猜。


## 18. 關聯:邊庫為真理、兩端投影、變更與刪除

- **「以該篇為準重判、未重選即刪」會大量刪有效邊**:選擇式 prompt(每篇最多選 `maxRelationsPerNote`〔4〕條、候選 `candidatesPerNote`〔預設 25〕)不是逐邊裁決——度數 >4 之筆記一經重判必失去(度數−4)條,度數大於候選數者連沒展示給 AI 的鄰居都會被當「未重選」刪掉,且他篇提出之入邊一併被刪。**「沒選」不等於「判定無關」;撤銷只能來自逐邊之明確裁決**。故內容變更之重判**只增不刪**(REL-10:可新增、可升為衝突,不改既有邊之型、不撤銷),既有邊之改型／撤銷走逐邊重評(兩席逐邊 keep／change／retire、兩評一致＋不同供應者＋分級閘門 `relate.reeval.apply`;REL-13)。
- **偵測端與判定端讀的必須是同一份資料**:關聯 prompt 讀記錄之標題、類別、概念、`summary` 等(`src/domain/relateDomain.mjs` 之 `targetLines`／`candidateLine`;記錄只存 300 字之一句話重點,全文在 md);只偵測 md 而不同步回記錄,重判看到的仍是舊內容。反過來,正文其他章關聯根本不讀,改了也不該觸發——**變更偵測之範圍＝判定之實際輸入**(建置系統之動作鍵原則)。偵測在摘要套件之內容同步子階段(`sync`,寫記錄之 `knowledgeChangedAt`),本套件只比對版本(下一條)。
- **「是否已評估」用版本相等,不用時間先後**:各輪若在同一秒內完成,`knowledgeChangedAt > relatedAt` 因字串相等而漏判(生產輪距長不易遇到,但時鐘回撥、同秒偵測與評估一樣會錯)。改為評估時記下 `relatedChangeAt`(＝當時之 `knowledgeChangedAt`),兩者不同即待重判(`src/stores/relatedNotes.mjs` 之 `needsReeval`／`needsEdgeReview`;REL-10)——**時間戳只拿來顯示,判斷狀態一律比版本**。
- **合併代數要窮舉證明,左折疊不夠**:三提案之全排列都相同,仍可能在「a ⊕ (b ⊕ c)」時遺失 b⊕c 之 history(incoming 之 history 被忽略),且理由不同之同序提案無決勝(先到者勝)。以 40 提案池 9,880 組三提案 × 6 排列 × 兩種括號窮舉才抓到(`test/unit-relate-edges.test.mjs`「mergeEdge 窮舉」案;全序以理由為最終決勝)。**可交換／可結合只對完整全序模式成立**(`allowTypeChange: true`);跨輪「只升不改」本就偏袒庫內,不宣稱代數性質(REL-04)。
- **非原子 replace 改單次原子寫入之 patch 的前提要寫成不變式並測**:`w-orm-lmdb` 之 patch 於單次原子寫入內 lodash merge——陣列依索引合併,只要 history 長度不減、每筆鍵集固定且值非 undefined、頂層不刪鍵,merge 結果即等於新值;另寫後回讀比對,不符退回 replace 再驗,仍不符拋錯(`src/stores/edgeStore.mjs` 之 `writeEdge`／`persistEdge`;REL-05)。前提由單元測試(任意合併序列 history 不縮短、鍵集固定;`writeEdge` 退回 replace 與拋錯案)釘住,而不是「看起來會對」。
- **舊工具會把新世代寫回舊格式**:邊 id 換身分(有序對 `sha1(from|to)` → 無序對 `sha1(min|max)`)後,仍用舊身分寫邊之舊修補工具一跑即重複。套件以「開工世代檢核 fail-closed」擋未遷移之庫(`generationMismatchOf`／`assertGeneration`:邊 id 非無序對雜湊者 >0 即 ERROR「關聯邊庫世代不符」、本段與投影不寫;REL-11),使用端自寫之一次性工具則須自加拒跑守門。**換身分／格式時,把所有寫入者列全(含一次性工具)**。
- **遷移要演練到「還原」**:本套件只檢核世代、不轉換(規則帳本 GEN-04);使用端若自寫遷移(如邊庫換身分),演練到可還原:複本上試跑 → 套用 → 重跑零變更 → 由備份還原並逐項比對遷移前之邏輯內容(邊、筆記記錄、md 雜湊)→ 從還原狀態再套一次,兩次結果逐項相同才上正式。**複本之筆記記錄存 md 之絕對路徑(`file`),不改指複本就會寫到正式 md**(投影與重評皆取記錄之 `file` 讀寫:`src/stores/noteProjection.mjs`、`src/stages/reevalSegment.mjs`)。
- **集合欄位之 patch 是深合併:陣列變短會殘留舊元素**:曾見摘要同步以 patch 寫概念,`[甲,乙]→[丙]` 落成 `[丙,乙]`、清空無效,卻只驗雜湊即記成功;處置為先 `concepts: null` 再寫新值並回驗實際欄位(在摘要套件)。本套件之重評進度與否決集合改存「版本\tid…」字串(`packIds`／`unpackIds`,`src/stores/reevalPolicy.mjs`:整值覆寫)。**`memStore` 是淺合併(`Object.assign`),會遮蔽此缺陷——凡涉 patch 語意之測試要用真 LMDB**(`unit-relate-edges`、`unit-relate-reeval` 之 `reviseEdge` 案皆用 `w-orm-lmdb`)。
- **判定之輸入要取全文來源,不取截斷之副本**:記錄之 summary 建立時截 300 字,重評要看變更後之完整「一句話重點」→ 讀 md(`summaryTextOf(readMd(n.file))`,與摘要同步同一實作,經 `src/core/summarizePackage.mjs`;`src/stages/reevalSegment.mjs`);md 讀不到即本輪不評、不記 tries、不佔名額(計 `reevalMdMissing`;不知道內容就不裁決)。
- **雙評之「獨立」以實際成交之供應者判,替身也要照實回**:測試替身之 `callJson` 一律回 providerId 'stub' → 兩評恆為同一家 → 一致之裁決永遠只記 same-provider,套用路徑在測試中永遠走不到。替身改回 `spec.use`(`test/tools/relateTestKit.mjs` 檔頭:providerId 取席位之 use;判定小組之席位給不同之 use)才測得到「兩評一致且不同供應者 → 套用」。
- **跨模組之帳(本套件寫、下游讀)要用正式組裝在同一輪跑一次**:例如衝突撤銷／降級事件帳(`src/stores/conflictEvents.mjs`,由本套件寫、下游據以重審其產物)。曾有一次首跑「下游沒排重審」——不是產品缺陷,是替身立爭議時引了批次前兩篇而非衝突兩端,依設計走「無爭議涉及 → 只移出已見衝突」分支。**替身要照真實模型會做的事寫,否則測到的是另一條分支**;先印 detail 計數再判,不憑印象改產品。本套件單獨驗不到下游之反應,故兩側各驗一半:本套件一側為契約測試(`unit-relate-contract`,下游可讀之產物格式與上游之變更通知),下游一側自驗其讀者。
- **退路不留日誌,就不能宣稱「生產沒發生過」**:`writeEdge` 之 replace 退路(patch 回讀不符才走;檔頭稱為先刪後插之兩次寫入,中途被砍會遺失該邊)觸發時**無任何日誌或計數**(`src/stores/edgeStore.mjs`:現況仍如此,只有回驗仍不符才拋錯),帳本只能寫「依不變式理論上不觸發、實況不可知」。凡有「例外時才走」之退路,先決定它被觸發時要留什麼痕跡(計數或 WARN)。
- **(通則)宣告完成前,把審定表逐條對照 `file:line` 核銷**:曾以為做完,寫帳本時回讀審定表才發現四項已裁定「採」卻沒落地(含判定輸入須取全文、振盪觀察計數等);同一輪又查出摘要句違反自寫之「新段附於句尾」契約、同一 JSONL 讀法手寫兩處(現為 `readAuditRows` 單一實作,`src/stores/relateLedgers.mjs`)。**審定表本身就是驗收清單**,不是只在動工前讀一次。
- **反向段需求以最終規則逐輪回放,不用平均外推**:曾以「每篇平均 N 對 × 每輪 M 篇」外推每輪需求並宣稱 P90 約 20,審查指出外推無據;以最終規則(kth 只排除衝突鄰居、資格看 o 之評估時刻;`src/stores/reverseCandidates.mjs`、REL-08)按建立時刻逐輪回放 7 日,才得每輪目標之分布(均值、P50、P90、最大)與 AI 次數、每篇計算耗時。開啟時之配額依回放之分布取(以 P90 為參考,高於均值),不取外推之平均;`relate.reverse.perRun` 預設 0(停用)。
