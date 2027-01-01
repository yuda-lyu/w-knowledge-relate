// capturePackage.mjs — 抓取套件(npm 套件 w-knowledge-capture)之單一匯入點
//
// 【為何單一匯入點】本套件除抓取套件與摘要套件外不 import 任何其他專案程式碼;取抓取套件之件一律經本檔——抓取套件之指定詞只在本檔
//   ('w-knowledge-capture/src/WKnowledgeCapture.mjs';自有套件發布後 main 指 UMD、原始碼在 src/,取 ESM 入口一律以「套件名/src/入口檔」)。
// 【明列名稱＝抓取埠】本套件依賴抓取套件之哪些件一目瞭然;新增依賴先列於此,不在他檔直接 import 抓取套件。只列套件程式碼所需之名
//   (測試另需者經測試專用之橋接 test/tools/captureForTest.mjs;unit-relate-package ① 驗每一名皆有非測試檔取用)。
// 【抓取之知識只在抓取套件】詞彙之共用鍵(主題範圍、稱呼、概念之改名與別名)與概念鍵之折疊——本套件只呼叫其 API,不另寫一份。
// 【核心件同一實作】管線秩序(kernel)、時間預算與保留時間、判定形狀、正體、文字與概念鍵、小工具、設定合併規則、物件共用件、
//   角色化評分核心(評分之判準、停測、併發、報表與評比表)、總組裝共用件(鍵檢核、目錄、時鐘、儲存、日誌、調度層之建構與事件日誌、
//   每輪之序列、info() 之共同欄)、概念鍵之折疊與本機網路判斷之判準、待判登錄取自抓取套件;本套件之 core/ 只放抓取套件沒有之模組(與其 core/ 不得有
//   同相對路徑之檔)。本檔為各套件各自之匯入點,與他套件之同名匯入點(如摘要套件之 core/capturePackage.mjs)不在「不得同相對路徑」之列。

export {
    // ── ① 核心件:管線秩序、時間預算與保留時間(含扣保留之 AI 呼叫之唯一包裝與一次呼叫之估計)、判定形狀、正體(非本篇文字之片段)、語言設定(字形政策、輸出語言稱呼)、文字與概念鍵、小工具(含值之字串化、正規化比較、鍵集之檢核問題、命令列之直接執行判定)──
    defineMw, applyTaps, mergeTaps, makeMsg, count, runChainOverMsgs, stdReport,
    reserveOf, reserveMsOf, reservedAiCallOf, captureCallMsOf,
    STATUS, result, fromProblems,
    withoutForeignSpans,
    resolveLocale, scriptOf, scriptApplies, SCRIPT_NA_DETAIL,
    sha1, cutAtBoundary, cutAtChar, slugSuffixOf, SLUG_SUFFIX_CHARS,
    oneline, readJson, writeFileAtomic, strOf, textValueOf, strictTextOf, cmp, canonOf, sameValue, unknownKeysProblem, isDirectRun,
    // 帶時差之時刻字串之判準(接受時刻字串之公開參數與設定同一判準:寫入前驗用 msOfTimeTZParam,比對已存值用 msOfTimeTZ);
    // 依時刻欄排序之比較器(timeOrderOf:比毫秒,無法解析者位置固定,不退回比字面)
    msOfTimeTZ, msOfTimeTZParam, timeOrderOf,
    // 不覆寫既有之檔名(uniquePathOf:同名者加序號);路徑之有無——只有確定不存在才回否,讀不到即拋(entryExists)
    uniquePathOf, entryExists,
    // ── ② 設定合併規則、席位表、詞彙(抓取共用之鍵;詞彙表解析之共用件——頭之政策、子集、guide 之合併、改名鏈)──
    mergeSettingsGroup, cloneSettingsDefault, seatsFrom, seatLabelsFrom,
    resolveVocab as resolveCaptureVocab, captureVocabDefaultOf, CAPTURE_VOCAB_KEYS, kbLabelOf, pickCaptureVocab, vocabHeadOf, pickVocabKeys, mergeGuideFields, renameChainProblems,
    // ── ③ 物件共用件(子階段 opts 之合併、子階段序列執行、摘要組裝、物件 report)──
    subOpt, stageFields, runSubStages, summaryOf, objectReport,
    // ── ④ 角色化評分核心(bench/:角色之定義、多角色之命令列〔含單角色之執行與準備〕、免費受測名單;角色作者之共用小件——含缺票之原因)──
    defineBenchRole, defineBenchRoles, DEFAULT_FREE_MODELS,
    typeName, chunk, groupBy, vocabKeyOf, inputVocabProblemsOf, domainNeedsOf, noVerdict, benchPintOf, batchOption, benchVoteMissingOf,
    // ── ⑤ 總組裝共用件(與工作內容無關之組裝機制:鍵檢核、路徑與執行期生效值〔與交之 cfg 鍵〕、目錄、時鐘、提示詞覆寫之驗證與套用〔cfg 層、
    //   執行期件、domain 工廠同一份:覆寫之 ctx、可覆寫成員、鍵之歸屬與子集〕與其和注入 domain 之衝突、domain 之注入與合併、cfg.data 之鍵集與解析、
    //   子階段設定、選開集合、lmdb、日誌、調度層與其事件日誌、啟動期警告、功能表之必填檢核、集合開關、每輪 run、info 共同欄、主入口之合成)、
    //   折疊之套用與網路判斷之共用判準、符合度掃描之累計器、總覽之形狀與計數摘要 ──
    given, checkKeys, normalizeWorkDir, absPathOf, resolveRuntime, runtimeCfgOf,
    resolveDirsCfg, resolveClockCfg, resolvePromptsCfg, promptOverridesOf, promptCtxOf, overridablePrompt, promptDomainOf, promptsForDomain, promptDomainConflicts, mergeDomains, checkDataKeys, resolveDataCfg,
    checkStageConfig, checkOptionalCollections, resolveLmdbCfg,
    resolveLogFactory, resolveAfterRun, checkAiAdapter, createRoundLog, buildAiAdapter, startupWarningsOf, featureProblemsOf,
    createStoreOpener, pipelineNameOf, createRoundRunner, assemblyInfoOf, composeNamespaces,
    applyConceptFold, captureNetGuardOf,
    createStandardsTally, standardsScanOf, standardsCountsOf,
    // ── ⑥ 待判登錄(鍵、登錄、結案、豁免、列出;各知識套件同一機制)、存量處置之帳協定與待判件、append-only JSONL 帳之讀寫(稽核帳、事件帳同一份)──
    holdKey, putHold, resolveHold, waiveHold, listHolds, holdDeadlineOf, retryRequestedOf, pipelineDueOf, noteConsumedOf, noteConceptsOf,
    stockLedgerFileOf, stockAtOf, stockLedgerRowsOf, stockLedgerWriter, appendRollbackRow, rollbackPlanOf, stockErrorOf, holdStockUnfixable, closeStockHold, rollbackStockHold, reopenStockHold, stockHoldProblems,
    // 存量處置之帳列之鍵、未完之執行之標記檔、回退時已處置之列之分辨
    rowKeyOf, openRunOf, rollbackRowsOf,
    readJsonlRows, appendJsonlRow,
    // ── ⑦ 日誌契約:核心件(總組裝共用件之每輪序列、AI 調度層之事件、本機網路判斷)所發之字樣(本套件之契約以之組成)──
    CORE_LOG_KNOWN, CORE_LOG_MUST_SEE,
    // ── ⑧ 產出鏈共用件(跨套件規格〈知識套件之產出鏈〉§5:produced 之組出與歷史追加、套件版、提示詞指紋之輪次快取;邊記錄之產出鏈以之組成)──
    makeProduced, appendProduced, pkgIdOf, createPromptFpCache,
} from 'w-knowledge-capture/src/WKnowledgeCapture.mjs'
