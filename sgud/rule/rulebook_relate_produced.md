# 規則帳本:邊之產出鏈

本檔由 `rulebook_relate.md` 於 2026-12-30 續拆(只搬移,標題與內容不變),索引見 `rulebook.md`.內文之「本檔」「上節」「下表」等為拆分前之說法.

以下各條原在 〈§5 relate〉 之下.

- **REL-19 邊之產出鏈(produced):每次寫邊記「哪一輪、哪個階段、哪個席位、實際成交者、提示詞版本、套件版」;只在新建與可見欄位改變時追加;舊邊不回填**(跨套件規格〈知識套件之產出鏈〉——使用端「穩定自運行」:已進知識庫之邊須能依紀錄定位、成批重處理或撤出;Gitea #108)。
  - 結構與共用件:邊記錄帶 `produced`(最後一筆)、`producedHistory`(至多 50 筆,舊→新)、`producedHistoryDropped`;一筆為 `{ v:1, stamp, stage, seat, provider, promptFp?, pkg, at }`。組出與歷史追加**一律取抓取套件**之 `makeProduced`／`appendProduced`／`pkgIdOf`／`createPromptFpCache`(經 `core/capturePackage.mjs`),本套件不自行拼物件;邊既有之 `createdAt`／`updatedAt` 不動、不另加 `at`(`produced.at` 即寫入時刻)。邊庫之單一件在 `stores/edgeProvenance.mjs`:`createEdgeProvenance({ stamp, nowIso, promptFpOf }).make({ stage, seat, provider, role? })`(`provider` 空字串回 `null`＝不寫)、`stampEdge(edge, stored, produced)`(以庫內為基底追加)、`voteOfVerdict(votes, verdict)`(由被採用之裁決值回找該票)。
  - **追加時機**:`persistEdge`／`rewriteEdge` 之 `o.produced`——`persistEdge` 只在 `created` 或 `visibleChanged`(from／to／type／reason 變)時追加(跨輪再現之提案落敗只入 `history`、`changed` 而 `visibleChanged` 為 false 者不追加:邊之內容仍是前一位產出者所出,否則依輪次撤回時會誤傷只是被再提案之舊邊);`rewriteEdge` 每次改寫追加。`mergeEdge` 之 `changed`／`visibleChanged` 不讀 produced(重複再現之提案不因產出時刻不同而每輪重寫)。
  - **席位與成交者**:單一呼叫點(正向、反向、輪巡)——`seat`＝設定路徑(`relateSeatPathOf`:`relate.ai`;反向與輪巡已設 `relate.reverse.ai` 者為之)、`provider`＝該批呼叫結果之 `providerId`(`msg.data._provider`;**遞補時為遞補者**)。判定小組改寫——`seat`／`provider`＝**被採用其改寫值之那一票**(採用＝其裁決值經納入閘後成為邊之新型別與理由者;多票皆合格取票序最前者;由各段 `gateOf`／`gateChange` 回傳之 `by` 以 `voteOfVerdict` 回找該票),與該段稽核列 `votes`(重評帳 `verdicts`)之該票同名同值;衝突核對之新提案原樣落地(keep)＝提案席 `proposer`、`provider`＝提案之實際成交者(`x.proposer`)。不呼叫 AI 之寫入——`seat` 與 `provider` 同時 `null`(規格 §2.1)。`provider` 為空字串(調度層未回成交者)者**不寫產出鏈**,不以占位字樣代之。
  - **stage 對照**:正向與輪巡 `relate`(輪巡規格未列,取最近者)、反向 `reverse`、重評 `reeval`、衝突核對 `conflict-check`、既有邊覆核 `edge-review`、型別改名與存量處置與還原類之確定性修正 `standards-fix`。`stamp`＝各段 `ctx.stamp`(同該輪 `run.json` 之 `stamp`);輪次外之維運件為 `null`。
  - **提示詞指紋**:每輪依賴 `deps.promptFpOf(評比角色 id)`(`createKnowledgeRelate` 之 `buildDeps` 每輪建一個 `createPromptFpCache`;角色取 `relateBenchRoleOf`、詞彙取已解析之 `rt.vocab`);角色對應:正向／反向／輪巡 → `relate`、重評 → `reeval`、衝突核對被採用票 → `conflict-check`、既有邊覆核 → `edge-review`、衝突核對 keep 落地之提案席 → 依其來源段(`PROPOSER_ROLE_OF_SEGMENT`)。語意為「內建題組＋現行詞彙」之提示詞版本(不含 `cfg.prompts` 之覆寫);不呼叫 AI、未注入、算不出者省略該欄。
  - **寫邊點全集**(盤點 `git grep -nE "persistEdge\(|rewriteEdge\(|writeEdge\(|relations\.insertNew|relations\.del\(" -- src`;`edgeStore` 之原語本身除外):

    | 站點 | 階段 | 處置 |
    |---|---|---|
    | `stages/relateChain.mjs`〔`mwPersistEdges`〕 persistEdge | relate／reverse(輪巡 → relate) | 已套(`rt.prov`) |
    | `stages/conflictCheckSegment.mjs`〔`writeProposal`〕 persistEdge | conflict-check | 已套(keep → proposer;reason／downgrade → 被採用票) |
    | `stages/conflictCheckSegment.mjs` rewriteEdge(既有邊 reason／downgrade) | conflict-check | 已套(被採用票) |
    | `stages/edgeReviewSegment.mjs`〔`rewrite`〕 rewriteEdge | edge-review | 已套(被採用票;`upgrade` 於衝突核對開啟時只入提案待判、不寫) |
    | `stages/reevalSegment.mjs`〔`mwReevalApply`〕 rewriteEdge | reeval | 已套(被採用票;升為衝突而交核對者不寫) |
    | `stages/relateMaintain.mjs`〔型別改名〕 writeEdge | standards-fix | 已套(null／null) |
    | `standards/stockFix.mjs`〔`applyEdgeStockFix`〕 writeEdge | standards-fix | 已套(null／null;stamp null;`at`＝處置帳之 at) |
    | `standards/stockFix.mjs`〔`rollbackEdgeStockFix`〕 writeEdge | — | 撤銷該次處置所留之產出鏈(`producedUndoneOf`;其後已被他處推進者不動)——回退不是新的產出 |
    | `ops/noteOps.mjs`〔`undoDeleteNote`〕 insertNew | standards-fix(僅型別改名者) | 原樣放回帶撤出前之產出鏈;改名者追加 |
    | `ops/noteOps.mjs`〔`restoreNote`〕 persistEdge | standards-fix(僅納入閘有確定性修正者) | 原樣放回帶撤出前之產出鏈;`g.fixes` 非空者追加 |
    | `ops/noteOps.mjs`〔`restoreEdge`〕 persistEdge | standards-fix(僅使用者給新理由或閘有修正者) | 同上 |
    | `ops/noteOps.mjs`〔`revertEdgeRevision`〕 rewriteEdge | — | **撤銷該次改寫所留之產出鏈**(`o.restoreProduced`;不追加):produced＝改寫前之那一筆、歷史少一筆,改寫前無產出鏈者三欄移除;取法見下〈撤回與撤銷〉(主控 2026-11-08 裁定,取代首版之追加 null 紀錄) |
    | `stores/edgeRetire.mjs`〔`retireEdge`〕 del | — | 撤出,無寫入值;稽核列之 `edge` 原樣帶產出鏈(還原時同);撤出理由 `reprocess` 已登錄(使用端選件後重處理;只登記常數、流程不變) |

  - **撤回與撤銷(〈撤回與撤銷〉)**:produced＝現行可見內容之產出者;回退(存量處置)與撤回(`revertEdgeRevision`)把可見內容換回改寫前之值,故**撤銷**該次改寫所留之產出鏈、不追加新紀錄。撤回之取法(`producedUndoPlanOf`,純函數):①三段帳之改寫列(重評 `applied`、核對 `reason`／`downgrade`、覆核 `reason`／`retype`／`upgrade`)之 `edge` 另帶改寫前之 `produced`／`producedHistory`／`producedHistoryDropped`(新增欄位;改寫前無產出鏈者不帶;由各段於寫列時 `producedFieldsOf(x.edge)` 取)→ 原樣換回(`how:'row'`);②列無三欄(舊帳列,或改寫前本無產出鏈)→ 由現行邊判(`how:'history'`):`produced` 為 `producedHistory` 末筆、階段＝該段、寫入時刻不晚於該列之 `at`(依時刻先後)時退一筆(歷史 ≥ 2:produced＝次末筆、歷史少一筆、捨去數照舊;歷史只有一筆且無捨去者＝改寫前本無產出鏈,三欄移除);③判不了(`history-mismatch`／`stage-mismatch`／`at-unverifiable`／`newer-than-row`／`history-dropped`)→ 不動產出鏈、撤回照做,回傳(與 reverted 列)帶 `producedUndo:{ done:false, how:'none', why }`;現行邊與列皆無產出鏈 → `{ done:true, how:'none' }`。回傳 `producedUndo:{ done, how, why? }`,預演亦帶;寫入走 `rewriteEdge` 之 `o.restoreProduced`(`withProducedRestored`:先移除邊上三欄再放入;`{}`＝移除)。限制:歷史滿 50 筆後之改寫已捨去最舊一筆,退一筆時捨去數不減。存量處置之回退(`rollbackEdgeStockFix`)同一機制(`producedUndoneOf`)。
  - **`graph.json`**:預設逐位元組不變(邊只有 from／to／type／reason);`settings.relate.graphProduced`(預設 `false`;`opt.graphProduced` 可覆寫)為 `true` 時,有產出鏈之邊另帶 `produced:{ stamp, stage, provider }`(三鍵純量;舊邊不帶)。
  - **選件 `edgesByProvenance(deps, query)`**(`ops/provenanceOps.mjs`;純讀):條件皆為「且」(`stamp`、`stage`、`provider`、`seat` 全等,`since`／`until` 含端點、依時刻先後比對 `produced.at`;`history:true` 改比對 `producedHistory`,同一筆須同時滿足全部條件、回傳符合條件之最近一筆);**無效條件拒收(reject)而不改用預設**——條件被當成未給會放寬成全部有產出鏈之邊,而選件之後接的是撤出;未知之鍵與非一般物件之 `query`(承自原型之條件不入未知鍵之檢查)亦拒收;`stamp`／`provider`／`seat` 可給 `null`(輪次外、無 AI 呼叫之寫入)。不新增寫入路徑:撤出走既有 `retireEdge`(理由 `reprocess`)。
  - **整筆取代**:`writeEdge` 以 `replace`(單次寫入交易)落庫後回讀比對;`produced` 之鍵集縮減(`promptFp` 消失)、歷史滿額輪替與 `history` 變短皆靠整筆取代,中途失敗時庫內仍為舊值。
  - 盤點:`git grep -nE "createEdgeProvenance|stampEdge|voteOfVerdict" -- src` 之站點與上表同;`git grep -n "produced" -- src/stages src/ops src/standards` 不得出現自拼之 produced 物件(皆經 `rt.prov.make`／`opProducedOf`)。
  - 測試:`test/unit-flow-provenance.test.mjs`(各寫邊點之 stage／seat／provider／promptFp／歷史＋整輪真 LMDB:stamp 同 `run.json`、遞補者、四角色指紋、`graph.json`)、`test/unit-relate-provenance.test.mjs`(`createEdgeProvenance`／`stampEdge`／`voteOfVerdict`／`relateSeatPathOf`／`persistEdge`／`rewriteEdge` 之 produced 選項、`edgesByProvenance` 之條件矩陣與輸入檢測、整輪選件 → 撤出、`graph.json` 開關與設定);既有 `unit-relate-gate`(撤出理由清單)、`unit-settings`(30 葉)、`unit-relate-assembly`(deps 鍵集含 `promptFpOf`)三處斷言為刻意更新。撤回之撤銷(〈撤回與撤銷〉):`unit-flow-provenance`〈revertEdgeRevision〉(三段帳各:改寫前帶產出鏈 → 撤回後三欄＝改寫前、選件以改寫前之成交者取得且以被撤回者〔含 `history:true`〕取不到;改寫前無產出鏈 → 三欄移除;舊帳列退一筆;判不了之原因字樣四種與預演;無須動)、`unit-relate-provenance`〈撤銷產出鏈〉(`producedFieldsOf`／`withProducedRestored`／`producedUndoPlanOf` 矩陣、`rewriteEdge` 之 `o.restoreProduced`)。
