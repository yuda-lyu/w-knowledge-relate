# 累積經驗:套件之界定、層向與共用件

本檔由 `experience_relate.md` 於 2026-12-30 續拆(只搬移,標題與內容不變),索引見 `experience.md`.內文之「本檔」「上節」「下表」等為拆分前之說法.

## 33. 泛用開源套件視角之審計:預設不變之證據與語言設定(2026-10-28;規則帳本 GEN-20)

- **先寫界定再審,審的是「違反哪一條原則」而非「哪裡可以更好」**:各原則附判準(Grep 樣式或測試名)與現況(符合／刻意／違反),矩陣逐站點判定後才定處置;否則審計會滑成無盡的改善清單。「刻意」與「違反」要分開列——刻意者只進 README 已知限制(§17)。
- **每一步都要「預設行為逐字不變」的證據,不是口頭保證**:golden(`test/golden/prompts-default.json`)、契約測試(`unit-relate-contract` 等)、改前改後之差分夾具三者缺一即無從證明 opt-in 沒改到既有安裝。把提示詞中寫死之「繁體中文」改成語言設定時,預設語言之輸出須與改前逐字相同——`unit-relate-locale` ① 斷言「只換語言句、其餘逐字相同」(預設提示詞 `replaceAll('繁體中文','英文')` 後與 `lang: 'en'` 者全同);golden 與評分之提示詞指紋所依之字面一變,既有的 A/B 證據即失效。
- **加一個回傳欄位會打到十幾處「鍵集恰為」之斷言**:`locale` 進入 runtime 回傳、每輪依賴、`info()`、domain 成員後,全套跑出十幾個失敗,全是 `deepEqual(Object.keys(...))`——這類斷言是刻意的契約守門(漏列即失敗),改契約時一律先 `git grep -n 'Object\.keys(' -- test` 盤出期望清單再跑,比逐一等失敗省一輪全套。`CFG_KEYS` 與實際讀取者一致之守門(`unit-relate-assembly`)亦同:執行期件新讀 `cfg.lang`,`CFG_KEYS` 不補即失敗;自己組裝而把整份 cfg 交給 `createRelateRuntime` 者,新鍵也要補。
- **「字形標準不適用」要列為 NA、不能變 0**:正體標準(RS3)於非繁體中文時若直接不判,掃描總量歸 0 與「全部合格」在報表上無法區分;逐件列不適用(受檢總量不變、違反 0)才看得出是語言設定關掉的(`unit-relate-locale`:`[total, violation, na]` 由 `[1, 1, 0]` 變 `[1, 0, 1]`)。不適用字樣只一份(`SCRIPT_NA_DETAIL`,取自抓取套件)。
- **語言設定要在最底層解析一次、以物件傳遞,不在各處重解析字串**:`resolveLocale`(抓取套件)回凍結物件 `{ code, label, han, script, slug }`,執行期件(`createRelateRuntime`)解析後放 `deps.locale`,純函數(`checkEdge`、`gateEdgeProposal`、`edgeFixOf` 等)經 `scriptOf(ctx.locale)` 取字形政策(未給即預設正體)——既避免各呼叫點各自判語言,也讓測試能以字形政策物件(如 `SCRIPT_NONE`)直接注入。`Intl.getCanonicalLocales` 驗代碼、`Intl.DisplayNames` 取表外語言之稱呼,不手列全部語言。


## 35. 核對件落點與兄弟段統一(2026-10-29;規則帳本 STD-27)

- **採納審計建議之條目要再核一次前提,不是照單落地**:「檢核雜湊改含素材」在落地前查了摘要套件之內容同步(`ops/syncNotes` 檔頭):版本雜湊只算標題／概念／一句話重點,核心知識、適用條件改了不改 `knowledgeChangedAt`——前提成立才改(今為 `stores/checkMaterial` 之 `createCheckHasher`,雜湊含兩端判定所讀之素材);若同步已涵蓋,改雜湊只是多讀 md。結論與證據寫進設計紀錄,日後有人質疑成本時有據可查。
- **「交核對」要先問提案席是誰**:覆核與重評之升級改交衝突核對後,提案席＝覆核首席＝核對首席,舊票組 [提案席, 第一席] 恆為同一供應者而永遠判不成(重試到逾次轉使用者)——寫測試時才撞到。既有邊之升級提案改以核對第一、二席投票;判準:凡把 A 段之結論交 B 段再判,先列 A、B 之席位是否同一小組(啟動期亦對「任一投票組合首兩票首選同家且無不同首選之第三席」警告,README §5)。
- **持久化提案後 tries 之語意要重定**:提案於暫緩當下即登錄,待判之 `tries` 由「失敗 −1」變成「失敗次數」(`putHold` 每次再登錄 +1);逾次判準改以失敗次數算,並把「本輪暫緩當下持久之提案」排除於前次失敗之外(`stages/conflictCheckSegment` 之 `prevFailures`),否則第一次失敗就逾次。既有測試之 tries 期望跟著改(0 → 1),字面不是真理,語意才是。
- **衝突核對段之入口序會改第三席之頁**:把待判迴圈改到提案之前時,頁內項序變了(既有邊先於提案),第三席中止之測試算出之「已判數」跟著變;收口時把序明寫成「提案(本輪者先)→ 既有邊之待判 → 存量」並以註解釘住(`conflictCheckSegment` 之 `entries`)。
- **陳舊之測試用「包住 callAI 於呼叫時改寫邊」最省**:在第一席之呼叫前 `relations.replace` 改理由,互斥內回讀即判陳舊;不需 mock 互斥或時序(`unit-relate-conflictcheck` 陳舊案)。keep 路徑無寫入故無陳舊檢查(記的是所判之舊值之雜湊,下輪照常重核),測試要用撤出類之裁決才走到陳舊分支。
- **先記後寫之序以 store 包裝記 ops 序列驗**:包 `holds.replace`、`checks.replace`、`relations.del` 推入 ops,斷言首次出現序為 hold → check → del;比讀日誌或比時刻可靠(同一時鐘同一秒)。
- **只有委派邊之篇要走收尾,不可即時評完**:原碼把「無待裁之邊」直接評完,委派邊(交 id 小者之頁)未判就記已審;改為 `markNoteProgress` 只記承辦頁已判者、批次結束後收尾補記,測試以承辦頁缺項(不評完)與承辦頁排後(收尾補記、日誌含「含委派承辦頁判定者」)兩案釘住(`unit-relate-reeval`)——承辦頁之先後以 `reevalTries` 排序控制。


## 37. relateStage 拆分與層向(2026-10-29;規則帳本 REL-15)

- **拆檔先畫層,再搬件;件的新落點由「誰用它」決定,不由「它像什麼」決定**:`queue*`／`stockWaiverKeyOf` 直覺屬維運(`ops/`),但 stages 與 standards 都用,放 ops 就逼上層反向依賴——落 standards 才能讓 `core ← stores ← standards ← { stages, ops }` 成立;`projectNotes` 同理落 stores。層序以 import 掃描守門(`unit-relate-package` 層序案,README §18),不靠口頭約定。
- **共用執行器要在「items 算出之前」建立**:反向／輪巡之 `sub`／`firstMs` 原本都在各段算 items 之前求值,執行器若等 items 算完才建,時間守門之判定時點就變;故執行器建於前、`run(items)` 在後(`stages/relateQueueSegment` 之 `createRelateQueueRunner`),兩段原碼之時序不動。
- **埠只列套件程式碼所需之名,測試之名走橋接**:候選改用 `noteConceptsOf` 後 `normalizeConcept` 在套件程式碼 0 引用,`unit-relate-package` ① 立刻抓到「只供測試之名改列 `test/tools/captureForTest.mjs`」——埠的名單就是依賴面,搬家要同步刪。
- **搬家而名不變者,測試只改匯入路徑;改名者才列「改名」**:`needsEdgeReview`、`projectNotes`、`edgeFixOf` 皆搬家不改名,入口匯出名集合只增(`coveredItemOf`、`maintainRelations`、`createRelateQueueRunner`、`relateSeatOf`、`REVIEW_SOURCE_STDS`)不減;registry 之 `檔:函數` 與測試之字串須同步改,否則 registry 測試(`unit-relate-registry`)先紅。
- **行為變更要以案釘住並寫成「刻意」**:概念鍵空標籤不再計分、同尾碼多候選不猜——各補一案(前者以三候選之分數序驗、後者以同尾碼兩候選驗),並記於規則帳本 REL-15。
- **差分夾具之 0 差只證明它走到的路徑**:用真時鐘建筆記時,同分候選之序隨「是否跨秒」而變,第一版夾具報出之差其實是夾具自己的非決定性——舊筆記之建立時刻要固定且互異,只有須晚於舊篇 relatedAt 之新筆記取真時鐘。另:反向資格之門檻是「score > kth(o) 且 o 不在新筆記之前 K 名」(`stores/reverseCandidates`),同概念集之候選永遠 tie 而過不了,要以類別加分或多一組候選拉開差距才能讓反向段真的跑到。
- **拆出並匯出之私有函數就是新的公開寫邊入口**:`maintain` 在 relateStage 內時由 `stageRelate` 代表即可;拆成 `maintainRelations` 匯出後,registry「未列之寫邊入口即缺陷」的規則立刻適用——複審抓到,自審沒抓到。判準:凡搬出且匯出者,先問它寫不寫邊、登不登錄,寫就進 `enforcedAt` 與不經閘入口表(`RELATE_UNGATED_WRITE_ENTRIES`)。
- **獨立複審重構值得**:一次獨立複審找出 20 項,採納 16 項,含兩項中度缺陷(registry 漏入口、層序守門不含 core／葉／根檔)與一項文件錯歸(REL-15 插進 REL-14 中段)。提示詞要給:舊快照路徑、新檔清單、刻意之差清單、「每一引用附 file:line 且須實際讀到」、報告落檔之路徑;驗收看報告首行之 READ／WRITE 標記。收回後仍逐條對原始碼核過才採納——本次 20 項全屬實,但「屬實」與「採納」仍分兩步。


## 39. 跨套件收斂(2026-10-29;規則帳本 GEN-21)

- **動工前先逐條核實「哪些已被前步收掉」**:全盤清單中組裝共用件、累計器、slug 尾碼、JSONL 等已於先前步驟落地;不核實就會把已收斂之件再做一次。設計紀錄先列「現況／本步」表,再動工。
- **淺層共用之預設是潛伏缺陷**:`resolveVocab({})` 回 `{ ...VOCAB_DEFAULT, ...o }` 時,各套件 spread 後其 `conceptRenames` 與抓取之預設常數為同一物件——下游就地改預設即汙染抓取。測試「各次取得之物件互不共用參照」(`unit-vocab`)一跑即紅;共用預設一律回複本(`cloneSettingsDefault`;`core/vocab/relateVocab` 取預設之複本),比對 `notEqual` 參照釘住。
- **WeakMap 側通道換成核心契約**:評分核心把頁基數 `base`、案編號 `seq`、該頁 `domain` 交給掛點後,各評分角色以案物件為鍵之 WeakMap 編號(各約 40 行)全刪;代價是測試中手組之 `at`／`ctx` 須補 `seq`／`domain`——改掛點契約前先 `git grep -n -E '\bat = \{|\.check\(|\.promptOf\(' -- test`,逐處補。
- **可覆寫成員之通用化要看公開簽名是否等於內建簽名**:把「未覆寫即內建本身」通用化前,先比公開簽名與內建簽名——公開版比內建多一個參數(例如多一個詞彙參數)者,直接回傳內建會把該參數當成選項物件而錯位;只有簽名相同者才能「未覆寫即內建本身」,否則留一層薄包裝。本套件四支提示詞經 `overridablePrompt(custom, key, builtin, { ctxOf, norm })` 取用(`domain/relateDomain`),內建與公開簽名同形,覆寫函數另收末參數 ctx(README §7)。
- **埠之「每名皆有非測試取用」守門在收斂後立即紅**:某評分件自埠移除後,測試另需者改經橋接(`test/tools/captureForTest.mjs`、`summarizeForTest.mjs`)。收斂一件就要回頭看埠與橋接兩邊。
- **委派函數要 `async` 才能把同步拋錯變 rejection**:`runRelateBench`／`runRelateBenchCli` 皆為 `async` 函數,委派 `CLI.run`／`CLI.runCli`——角色 id 不認得之同步例外若不包 `async`,`assert.rejects` 抓不到(拋在呼叫端而非 Promise 內)。
- **差分夾具之範圍跟著檢查點條文走**:檢查點列「info()、提示詞 golden、詞彙、掃描、席位檢核」,夾具就逐項算(零設定組裝之 `info()`、詞彙解析、golden、評分角色之規劃含指紋〔`planRelateBench`〕、掃描三形)——逐鍵 0 差才算「行為不變」;只跑測試全綠不夠(測試不釘 `promptFp`)。


## 40. 測試件與守門(2026-10-29;規則帳本 GEN-22)

- **橋接「每一名皆有使用者」之守門(目前以人工盤點代之)若要自動化,須把測試件之 `export … from` 算成使用**:橋接(`test/tools/captureForTest.mjs`、`summarizeForTest.mjs`)轉出之名須被本套件 `test/` 下至少一檔取用,檔頭註明尚無自動守門案;若只算 `import { } from`,以 `export { … } from` 轉出給他檔用之名會全被判死——轉出是另一種取用。守門之自檢案要含「轉出(含別名)」之合成檔,否則漏算不會被抓。
- **題組 JSON 不能整檔逐行掃沿革**:材料天然會寫「程式碼審查」「SHA-256」「溫室氣體排放之盤查」「此前提」,逐行字樣判準把題材當沿革。界線是「說明(`note`、`why`)屬原始碼、材料與應然屬題材」——以 `benchCaseNotesOf` 只取說明;`why` 可改字(不入提示詞、不改題目識別),材料不可改。
- **新增共用測試件之名先 Grep 測試有無同名區域件**:經橋接新轉出一個共用名(如 `withCheck`)前,先 Grep `test/` 有無同名之區域函數或變數;同名異義一律改名(如 `withCheckStd`、`checked`),不靠放寬守門過關。
- **手寫 AI 替身包 `withCheck` 後全套仍綠**:既有替身之資料本來就合格;包裝之價值在今後——替身形狀一不合即以 `OUTPUT_VALIDATION_FAILED` 可見失敗,不再靜默繞過正式 check(注入之 `callAI` 契約本就要求自驗,README §15)。
- **模組層 `const TMP = path.resolve('test/_tmp/…')` 綁 cwd 且載入即算**:改 `let TMP` 於 `before` 內 `tmpRoot(名)`(`test/tools/relateTestKit.mjs`;以套件根定位、先清後建、帶 pid 使並行互不干擾),`after` 以 `removeRoots` 回驗;改完後 `path`／`fs` 之 import 多半成孤兒,逐檔 Grep 清掉。
- **ctx 袋改 Map 後斷言要改讀法**:手寫袋以 `e.bag[k]` 物件取值,`bagCtx` 之 bag 為 Map 須 `e.bag.get(k)`;旗標名一律取 `RELATE_CTX_FLAGS`(`edgesChanged` → `relateEdges`、`blocked` → `relateBlocked`),不寫 `relateEdges` 字面(reeval 測試原寫字面,改時補 import)。
- **兩席段之斷網案要同時備齊三種工作**:RS4 待判(`queueConflictCheck`)、RS6 待判(`putHold` 帶 `ctx.stockStd`)、內容變更之筆記(reeval);席位三家皆指死埠、`netGuard` 確認不通,判準看 `checkPanelPages` 之「前兩席中止」(`rs4Stopped`／`rs6Stopped`)與帳面不動(tries、checks、`reevalTries`),不看呼叫次數(`unit-relate-assembly` 斷網案)。
- **文件之失效引用掃描要先定判讀規則再看數字,字樣契約改字必同改測試**:若以工具掃 README／sgud 之檔案引用,路徑以套件相對路徑寫者(`test/tools/historyMarks`)、規則帳本之 `檔.函式` 錨點(`stages/reevalSegment.runReevalSegment`)與標明之歷史敘述(「審計前另有…」)都會命中,非失效;先定判讀規則,逐一判讀後再看數字,新增者改全名即消(本套件目前無此掃描工具,規則留此備用)。字樣隨行為改之處(`RELATE_API_HINT.restoreNote`、`RELATE_HOLD_NEXT.stockHistoryScript`)皆被測試逐字釘住(`unit-relate-holds`),改字樣必同改測試——這正是字樣契約該有的樣子。
