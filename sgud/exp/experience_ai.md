# 累積經驗:AI 供應商目錄之漂移與 prompt 長度上限

本檔由 `experience_general.md` 於 2026-12-30 續拆(只搬移,標題與內容不變),索引見 `experience.md`.內文之「本檔」「上節」「下表」等為拆分前之說法.

## 1. 預設席位與供應商 id 之漂移:啟動期會爆、與仍會靜默失效的形狀

本套件的 AI 席位(`relate.ai`、`relate.reverse.ai`、重評與判定小組各席;`use`／`fallback` 皆為供應商條目 id)由 AI 調度層(抓取套件之 `createAiAdapter`,底層為 `w-dispatch-ai` 的**內建目錄** `src/providers.mjs`)解析;`cfg.aiOptions.providerPick` 是使用端給的「可用池」(`ai` 段**不收** `providerPick`,給了即拋:`test/unit-settings.test.mjs`「ai 段不收 providerPick」案)。id 寫錯的後果依形狀分,原經驗記為「第二種靜默、更難察覺」,現行抓取套件已將它改為拋錯(其 `chainFor` 註解:靜默略過會讓鏈莫名變短):

| 形狀 | 後果 | 察覺方式 |
|---|---|---|
| `aiOptions.providerPick` 列了內建目錄(與 `ai.extraProviders`)**沒有**的 id | 建構調度層即拋「ai.providerPick 含未知 id：…」(附最接近之拼寫)→ `createKnowledgeRelate` 建構失敗、整輪不執行 | 建構期例外 |
| 席位(`use`／`fallback`)引用了不可用的條目(目錄無此 id、未列於 `providerPick`、缺金鑰) | 啟動期席位檢核拋「AI 席位於啟動期檢核失敗（N 席）：<席位路徑> → 席位引用了不可用的條目：…」 | 建構期例外;`test/unit-relate-assembly.test.mjs` 以 `no-such-model-free` 兩案釘住 |

注入 `cfg.aiAdapter` 時席位檢核屬注入方(其具 `validateSeats` 才檢,README §8):替身或自組調度層若不驗,舊的靜默形狀會重現。

**真正仍會靜默失效的有兩種**:①條目還在目錄、但上游改政策使它 100% 失敗(§1.1);②字面(預設值、夾具、文件範例、評比表)與目錄脫節——不影響執行,只在升版後某天才紅或誤導。

**「上游把條目下架或改名,而設定／預設／夾具還留著舊 id」是反覆發生的同一形狀**(免費條目被移除、改名、限時窗口結束後下架、整族條目移除、免費變體終止,已發生五次以上)。其中最難纏的是**套件內建預設也含舊 id**:曾經不是生產事故抓到的,而是單元測試突然紅了才發現。另有一條限時免費條目**加入隔日即下架**(加入時已在註解預告這個形狀,當日即應驗)。

**本套件的落地與守門**:

- 預設席位 `relate.ai = { use: 'oc:opencode/mimo-v2.6-flash-free', fallback: ['oc:opencode/big-pickle'] }`(`src/core/relateSettings.mjs`)只能用 `w-dispatch-ai` **內建目錄**之 id:零設定安裝沒有 `extraProviders`,寫進去就是建構即拋。守門:`unit-settings`「免費 AI 為主」案(逐 id 查 `w-dispatch-ai/src/providers.mjs`,須為匿名免金鑰之 opencode 條目)與 `unit-relate-assembly`「套件預設席位須可解析」(`createKnowledgeRelate({ workDir })` 不拋)。目錄一移除即紅。
- **升版後要對齊的字面有四處**:①預設席位(`src/core/relateSettings.mjs`)與 README §5／§8 之範例;②評分受測名單(`RELATE_BENCH_MODELS` ＝預設席位＋抓取套件之 `DEFAULT_FREE_MODELS`,`src/bench/relateBench.mjs`;`unit-relate-bench`「受測名單」案釘住同一推導);③測試中引用目錄 id 之字面(`unit-settings`、`unit-relate-assembly`、`unit-relate-log-contract`);④**opencode 額度日誌之夾具 modelID**:`ai.pools.oc` 之日誌夾具 `modelID=mimo-v2.6-flash-free`(`unit-relate-assembly`、`unit-relate-log-contract`)對不到目錄條目時,調度層不發「供應商額度：」字樣——**升版後全套才紅**,只看設定的檢查看不到。
  - 盤點:`git grep -nE "mimo-v2|big-pickle|modelID=" -- src test README.md toolg` → 現況 11 行(README 2、`src/bench/relateBench.mjs` 2〔JSDoc 範例〕、`src/core/relateSettings.mjs` 1、`unit-relate-assembly` 2、`unit-relate-log-contract` 2、`unit-settings` 2);升版後逐行對目錄。
- **評比表是歷史記錄,不保證 id 仍在目錄**:套件根之 `模型評比.csv` 留有已自目錄移除之條目之列(muse、space-bunny、ling、longcat 等,`w-dispatch-ai` 1.0.65 之目錄已無),不影響執行,但重跑評分時以目錄為準。
- 上游移除條目後,仍引用它的舊設定曾長期靜默落到遞補而無人察覺(舊調度層每次呼叫即敗再遞補);現行調度層建構即拋,但**條目還在而一直失敗**者(§1.1)仍只留痕跡於日誌:`ai.healthStreak` 之健康降序事件(「供應商健康：」WARN)。

### 1.1 第三種形狀:條目還在,但上游改政策使它 100% 失敗

2026-09 中旬起,**opencode 自家免費層**對外斷供(上游維護者明示為反濫用政策;`w-dispatch-ai/src/providers.mjs` 檔頭〈Zen 免費層閘門〉有判定依據與診斷流程):CLI 回 exit 1、REST 回 HTTP 403,訊息一致——

> `Error from provider (Console): OpenCode's free tier can only be used from within OpenCode`

**斷供範圍的分界線是「金鑰屬於誰」,不是「走不走 opencode CLI」**——這點一開始判斷錯,經逐條目實測才釐清。條目 id 的第二段即供應商:

| 實測(逐條目 id 單打並印 stderr;條目名依當時目錄,muse、deepseek-v4-flash-free、`zen:` 條目今已自目錄移除) | 金鑰／供應商 | 結果 |
|---|---|---|
| `oc:opencode/muse-spark-1.3-contributor-free`(CLI) | `OPENCODE_KEYS`／`opencode` | ✗ 11s exit 1 |
| `zen:muse-spark-1.3-contributor-free`(REST) | `OPENCODE_KEYS` | ✗ 1s HTTP 403 `FreeTierError` |
| `zen:mimo-v2.5-free`(REST) | `OPENCODE_KEYS` | ✗ 403 同訊息 |
| `oc:opencode/deepseek-v4-flash-free`(ds4f) | `OPENCODE_KEYS`／`opencode` | ✗ 5s exit 1 `UnknownError` |
| **`oc:agnes-ai/agnes-3.0-flash`(CLI)** | `AGNES_KEYS`／`agnes-ai` | **✓ ok 14s** |
| **`oc:poolside/poolside/laguna-s-2.1`(CLI)** | `POOLSIDE_KEYS`／`poolside` | **✓ ok 8s** |

即:**被擋的只有 `provider: 'opencode'`(`OPENCODE_KEYS`)那一族**;用自己的 agnes／poolside 金鑰走 opencode CLI 完全正常——opencode 此時只是傳輸層,請求送到各自家的端點。**沿用本機 `auth.json` 登入亦被拒**(對 opencode 那族而言不是金鑰問題,是政策)。

**因此 `oc:agnes-ai/*` 與 `oc:poolside/*` 是同一上游帳號的替代傳輸路徑**:直連 REST 端點劣化時可改走它,但**不增加額度也不增加多樣性**(同一帳號、同一模型),排席位時不可當成另一家。

**其後解除**:閘門是以**「呼叫端的 config 裡有沒有 bash 工具」**判定是不是 opencode 本體;`w-dispatch-ai` 改為注入 `OPENCODE_CONFIG_CONTENT` 且 `bash: 'ask'`(而非 `'deny'`;`providers.mjs` 之 `OC_READONLY = { edit: 'deny', bash: 'ask' }`)即通過。但這條路的性質要記清楚:

- **只有 CLI(`oc:`)路徑通,REST(`zen:`)仍 403**——REST 無法偽裝成本體。
- **它依賴上游目前的偵測方式**:上游只要改判定(例如改檢查別的特徵),就會再次斷供。故**不把某一家放到太多席**,且遞補鏈要保留非 opencode 家。**本套件的預設席位 use 與 fallback 同為 opencode 免費層(單一故障域)**,使用端宜在 `fallback` 尾端加入非 opencode 家(README §8)。
- `oc:opencode/deepseek-v4-flash-free`(ds4f)**不在此列**:它回的是 `UnknownError` 伺服器錯誤,與閘門無關,閘門解除後仍不可用。

**這種形狀比「條目被移除」更難察覺**:id 解析正常、啟動期無警告、只比對目錄的升版檢查也不會報——能看出的是調度層之健康降序事件(連續 ≥`ai.healthStreak` 次整組皆敗即降至鏈尾並以「供應商健康：」WARN 寫入當輪日誌)與各段「無進度」。曾有一家身兼三個席位,每輪白繳 18 次失敗再全數遞補到有 session 上限的付費家,連續 10 輪無人發現。

**教訓與作法**:

- 〔教訓 1〕**每次升版 `w-dispatch-ai`(或抓取、摘要套件)後,先跑 `unit-settings`、`unit-relate-assembly` 兩檔**——前者驗預設席位仍在目錄、後者驗預設可解析與額度日誌夾具;不要只看 `npm i` 成功。**但它們只抓「條目被移除」,抓不到 §1.1 那種政策變動**(條目仍在目錄、解析正常,只是 100% 失敗)——該形狀只有真呼叫(`node src/bench/cli.mjs --role relate --models <id> --runs 1`,會呼叫真 AI)或健康降序事件看得出來。
- 〔教訓 3〕**限時免費條目視同易失物**:採用前先想好下架時的退路(誰承接、遞補鏈夠不夠長),並預期它隨時消失,壽命可以短到一天。**倒掉的是 opencode 自家免費層,不是「免費模型都沒了」**——這句話第一次寫錯過,更正即上文。本套件預設遞補 `big-pickle` 為目錄收錄之免費條目(`w-dispatch-ai` 之 `providers.mjs` 檔頭載其收錄經過:官方確為免費,但壽命無保證),同樣視同易失物。
- 〔教訓 4〕**同一家不要同時坐太多席**:一家倒下就空了多個席位,全部壓到遞補。排席位時看的不只是分數,還有**故障域**——一家死掉會空幾席、遞補後是否仍滿足換家原則。
- 〔教訓 5〕「不重要」的備查／示例用條目(如已知不可用但留著登錄、文件與測試中的範例 id)同樣會因目錄變動而失效,**留著就要跟著上游變動維護**,否則不如刪掉。
- 〔教訓 6〕`extraProviders`(使用端自帶條目)與內建目錄**不要同時定義同一個模型**——兩處定義必然漂移;套件收錄之後就移除自帶的那份。接自帶條目要**每個建立調度層之處都帶到**(兩處不一致即「missing」誤報)。**套件預設(`RELATE_DEFAULT`)只能用內建目錄之 id**——零設定安裝沒有 `extraProviders`,寫進去就是啟動即拋。另:訂閱制 CLI 帳號與使用者本人共用額度,額度緊時不要跑它的評比。
- 〔教訓 7〕**小探測成功 ≠ 實際題可用;REST 條目「HTTP 200 卻 missing content」先懷疑傳輸,不要先懷疑模型**:開工前探測(小 JSON)2.1s 正確,正式評比 14 題卻全敗。直打重現:HTTP 200、本體是 brotli 壓縮位元組、回應**沒有 `Content-Encoding` 標頭**(Node fetch 看到 0 個標頭)——fetch 不解壓 → 轉接器 JSON 解析失敗 → `INVALID_RESPONSE: missing choices[0].message.content`;以 brotli 手解即為完整正確之答案(finish_reason=stop),改帶 `Accept-Encoding: identity` 則直接回原文 JSON。小回應未被壓縮,所以探測過得了。**診斷法**:把原始回應以位元組讀出,印全部標頭與前 16 bytes hex,逐一試 gunzip／inflate／brotli／zstd。我先猜「推理 token 吃光 max_tokens」,是錯的——沒看原始回應就猜成因,正是這條要擋的。
   **同形第二例是生產故障**:另一家 REST 條目長回應被 gzip 壓縮而無標頭(前 bytes `1f8b`),只有短回應的呼叫不受影響。`w-dispatch-ai` 之三個 REST 轉接器現已預設帶 `Accept-Encoding: identity`(2026-09-24 起;`dispatchApiOpenaiCompat.mjs` 檔頭〈預設帶Accept-Encoding: identity〉)根治。**同一條目「短回應正常、長回應全敗」即此症之指紋**。
- 〔教訓 8〕**讀遞補結果之錯誤訊息要看「最後一筆」是哪一把金鑰的**:同一條目有多把金鑰時,`INVALID_RESPONSE`／HTTP 錯誤會換下一把、以**剩餘預算**重打(`TIMEOUT`／驗證失敗才整組跳過,`w-dispatch-ai/src/dispatchAiFallback.mjs` 檔頭〈失敗分流〉)。故評比格記「TIMEOUT after 66.9s」而該格實耗 360s,表示第一把先以別的錯誤失敗、第二把用剩下的 67s 逾時——第一次就逾時的會是「after 360s」。只看最後一筆會把傳輸缺陷誤讀成「模型太慢」。


## 2. prompt 長度上限:安靜失敗、0ms、不計入逾時

`agy:`(antigravity CLI)**以命令列傳 prompt**,`w-dispatch-ai/src/dispatchAntigravity.mjs` 設 `MAX_PROMPT_LENGTH = 30000`(Windows 命令列 32,767 上限扣掉 exe 路徑與旗標之保守值)。超過就**未執行即回失敗**(errorType `params`),耗時接近 0ms——不像逾時那樣顯眼,實際效果是「那個席位從來沒真的工作過」。`params` 不計入健康降序之連續失敗(進入執行前即被擋,不會因冷卻而改善),僅另計 mismatch 供執行摘要揭露(抓取套件 `src/core/ai/providerHealth.mjs`)。

**本套件最容易踩**:一批 `relate.notesPerCall`(6)篇、每篇 `relate.candidatesPerNote`(預設 25)個候選:

| 呼叫 | 實測 prompt 長度 | 結果 |
|---|---|---|
| 正向關聯(6 篇 × 25 候選) | **40,191～43,814 字元** | 超過 30,000:命令列型席位每次都 params,全由遞補承接。候選數改 15 後為 25,017～27,732,主力可用 |

**處置路徑**:

- 本套件之六類呼叫皆走 `ai.callJson`(`src/stages/relateAiCall.mjs`)→ 經抓取套件 `src/core/ai/capability.mjs` 之 `fitChain`,**呼叫前**依實際 prompt 長度(含防寫前綴)把放不下之條目剔除,直接改派遞補,不產生失敗紀錄,只以「供應商能力：」WARN 與 oversize 計數揭露;**全鏈條目皆放不下**時不送出,回 `oversize: true` 之失敗(「超過本席位全部條目之上限」)。此預篩由建構選項 `capability: true` 開啟(`src/createKnowledgeRelate.mjs` 之 `AI_ADAPTER_OPT`);**注入 `cfg.aiAdapter` 時不接**(調度層屬注入方)。啟動期另對「全鏈條目皆有長度上限」之席位警告(`unit-relate-assembly` 該案釘住)。

**教訓**:註解裡寫的「約 1.5 萬字」實測低估三倍(本套件 `src/core/relateSettings.mjs` 之註解載的是實測的 4.0～4.4 萬)。**prompt 長度一律實測**,不要憑印象估;改動 `candidatesPerNote`、`notesPerCall`、席位數或提示詞模板時都要回頭重量(量法:以實際筆記經 `domain.buildPrompt(targets, candidateMap)` 組出提示詞後量 `.length`,組法見 `test/tools/promptFixtures.mjs`)。
