// stockFix.mjs — 邊之檢定標準存量處置:預演(plan)→ 套用(apply;處置帳可回退)→ 連鎖斷言(verify)→ 回退(rollback)
//
// 【目標取自符合度掃描】與每輪掃描同一判定(standards/audit 之 RS2、RS3、RS8;RS8 以兩端筆記之材料判):只處置現行違反者(已豁免者不在其列)。
//   RS3 → 確定性修正(本檔之 edgeFixOf:理由與 history 之理由轉正體,只改違規處、[[連結]] 與網址不轉;id、型別、updatedAt 不動
//   ——正體修正不是內容變更,重評以 updatedAt 挑邊);套用時逐條以現值重算(已不須修者列 stale)。
//   RS2、RS8 → 修正須重寫理由(AI),不在此猜:登錄待判交兩席改寫——非衝突型交既有邊覆核(RS6;standards/edgeQueue 之 queueEdgeReview),
//   衝突型交衝突核對(RS4;queueConflictCheck——衝突型之核對屬 RS4,其現行理由之違反由衝突核對改寫);兩段送審時即要求 change 改寫
//   (standards/edgeGate 之 reasonRewriteProblemsOf),成立而改寫不過者由各該段撤出(std-retire,可還原)。
// 【修不了者(RS3)以現值重判分流】確定性修正做不到者(預演之 unfixable)由套用逐條以現值重判:邊不在、RS3 已合格、或現值已可確定性修正
//   (交下次預演之修正項)→ stale;現行理由經正規化仍未合正體(reasonRewriteProblemsOf 含 RS3)→ 與 RS2／RS8 同一去處(依型別交兩席改寫);
//   只剩沿革(history)之字形 → 使用者待判 edge:<邊 id>:RS3(下一步 RELATE_HOLD_NEXT.stockHistoryScript)。掃描唯讀、不會結案,修不了者
//   須交給能完成處置之負責者:現行理由仍不合格 → 管線改寫(兩席);只剩沿革 → 使用者豁免(改寫理由修不了沿革,本套件無改寫沿革之途徑)。
//   期限一律 relateHoldDeadlineOf、下一步一律取 stores/relateHolds 之常數。修不了者不得留在庫中而無負責者。
// 【豁免:同一問題之裁示不重提】交兩席改寫之登錄(RS2／RS8 之項、修不了之 RS3)先看該邊之覆核待判(RS6;衝突型為 RS4):使用者已豁免而
//   其來源即本標準者(standards/edgeQueue 之 stockWaiverKeyOf)→ 不重開(列 alreadyHeld);豁免之來源不同或無(如型別判不了之豁免)→ 照登錄
//   (新問題;前段之裁示由待判之 history 留存)。已有未結者不重登。使用者待判 edge:<邊 id>:RS3:已有未結或已豁免者不重登。符合度掃描以同一
//   判定把前者記為該標準之已豁免——預演因而不再列之。
// 【已不再違反之結案(各工作之存量待判件同一機制:抓取套件 core/stores/holds)】本模組所登錄之使用者待判 edge:<邊 id>:RS3,其邊仍在而現值以 checkEdge 判 RS3 合格者
//   (沿革已被他途改正等),預演列 resolvable(受 ids 限、不受 limit 限)、套用時重讀該邊:仍合格者以抓取套件之 closeStockHold 結案並記結案列,否則列 stale、
//   不結案;前次已結案而結果未交付者亦以現值重驗,已不合格即復原登錄、該列作廢。回退 reopenStockHold 復原、連鎖斷言驗其登錄在且已結案。邊不在(撤出中,可 restoreEdge 還原——其問題仍會回來)、不適用、未能判定皆不結(未能判定不結案)。
//   交兩席改寫之登錄(RS6／RS4,ctx.stockStd)之「已不再違反」由兩席段入項前預檢結案(standards/edgeQueue 之 stockSourceResolvedOf),不在此列。
// 【連鎖】RS3 修正之連鎖(本套件可處置者):RS4／RS6 之檢核紀錄原與舊值同步者(雜湊＝舊值之雜湊)換為新值之雜湊——字形修正不作廢已核之結果、
//   不觸發重核;原本就不同步者(另有未處理之變更)不動。呼叫端之連鎖(如讀關聯之下游之邊庫快照)經 opt.onEdgeFixed(before, after) 處置,
//   其回傳之物件併入該帳列(回退時經 opt.onEdgeRolledBack(row) 換回)。兩端之投影交呼叫端:套用與回退回傳受影響之兩端(affected),
//   以 ops/projectOps 之 projectAffected 記待投影、總覽待重建並當場投影。
// 【處置帳】抓取套件之帳協定(opt.ledgerFile;未給為 deps.dirs.state 下之 STOCK_LEDGER_FILE——四工作與宿主同一本帳,本模組只讀寫自己之列):
//   邊列 { at, object:'edge', id, stds:['RS3'], changes, before:{ edge(處置前之邊全值) }, after:{ edge(處置後之邊全值) }, …onEdgeFixed 之回傳,
//   check?:{ from, to }(檢核紀錄之雜湊換值) };覆核列 { at, object:'edge-review', id:邊 id, stds, before:{ hold:登錄前之記錄｜null }, hold:登錄鍵 };
//   修不了之待判列 { at, object:'hold', id:登錄鍵, stds, before:{ hold }, hold:登錄鍵 };結案列 { at, object:'hold-resolved', id:登錄鍵, stds, before:{ hold:結案前之登錄 }, hold:登錄鍵 };
//   回退列 { at, rollbackOf, object, id }。各列另有 seq(同一時刻之列之序號,自 0 起;同一時刻再次套用者接續編號):回退列帶 rollbackOfSeq 與之對應,同一時刻之
//   兩次處置不互相排除。作廢列為 { at, rollbackOf, rollbackOfSeq, object, id, voided },讀帳時與已回退者同樣排除:'write-failed'／'interrupted' 為記帳而邊
//   (待判則為登錄)沒有寫入;'superseded' 為已另記一列併入 onEdgeFixed 之回傳(先記帳時尚無其回傳);'reopened' 為續作時邊已不合格而復原登錄之結案列。讀帳(readEdgeStockLedger)遇無法解析之列即拋(allowBad 才略過)。
// 【寫入之順序】套用之邊:記待投影與總覽待重建 → 記帳 → 寫邊(整筆一次寫入並回讀驗)→ onEdgeFixed → 有回傳者另記併入之列、前一列作廢 → 換檢核雜湊。待判:記帳 → 寫登錄。
//   回退之邊:記待投影 → 寫邊(理由、沿革與產出鏈同一次寫入)→ 換回檢核雜湊 → onEdgeRolledBack → 附回退列。邊不以深合併寫入:合併會殘留舊產出鏈之鍵,
//   中止於合併與更正之間者,理由已是新值而無從看出尚未寫完。
// 【中斷後重跑】任一步失敗或行程中止後,以同一計畫(回退則以同一批帳列)再執行一次即完成。線索為標記檔 <處置帳>.edge-apply.json、<處置帳>.edge-rollback.json
//   (摘要套件之 openRun:第一次寫入前建立、正常結束而沒有未完之列即刪除)與帳列本身:
//   套用 —— 前次執行未完之帳列先續作:未寫入者附作廢列後照計畫重做;已寫入者補做其後之各步並列入本次之回傳(呼叫端沒有收過);其後已被他處改動者不動。
//     續作失敗者列 errors,本次不再處置該件,帳列留待下次。onEdgeFixed 拋錯者亦留待下次再呼叫。計畫沒有任何項目亦會續作。
//     標記檔所記之未完帳列在帳上找不到者(標記檔或處置帳被改動、換成另一本帳)即拋,標記檔留著:照續即漏做該列其後之各步,且標記檔用畢刪除、不再有線索。
//     只記時刻而帳上無該時刻之列屬正常(建標記檔之後、記帳之前中止)。
//   回退 —— 已寫回者略過寫入而補做其後之各步。前次已附回退列而結果未交付者,其兩端於本次之 affected 補交;逐列交付者於最後以空陣列再呼叫一次,收取最後一列之補交。
//   套用中斷而未重跑即回退者,onEdgeFixed 已換而未併入帳列之連鎖不會換回:先以同一計畫(或空計畫)重跑完成再回退。
// 【回呼之契約】onEdgeFixed 可能就同一條邊以同一組值再次呼叫(中止於其後之步驟者重跑時再呼叫):已換過者須回傳同一物件,不得回傳「無變更」——回傳即併入帳列、
//   供回退換回。onEdgeRolledBack 亦可能重複呼叫,仍為處置後之值者才換回。
// 【回退＝撤銷該次處置之效果】邊列之擁有單位＝該次處置改過之欄位(理由、沿革中被修之理由——以提案身分 from|to|type|createdAt 識別;RS3 只改此);
//   以抓取套件之回退防護(rollbackPlanOf)逐單位比現值:＝after 者寫回 before(其餘欄位——其後之合併、型別等——保留現值)、已＝before 者已完成;
//   其後被改動之單位或邊已不在(其後被撤出)→ 衝突(不覆寫、不復活、不記回退列;opt.acceptCurrent 記取代列)。覆核列與待判列只動同一登錄
//   (未結且登錄時刻＝帳列之時刻;抓取套件之 rollbackStockHold)。
// 【邊之產出鏈(stores/edgeProvenance)】RS3 修正為標準修正:寫入之邊值追加 standards-fix 之產出者(seat 與 provider 同時 null、stamp null〔維運件在輪次外〕、
//   at＝帳列之 at〔中斷後續作而另記之列,at 為續作之時刻〕;帳列之 after.edge 即帶產出鏈之邊值)。回退撤銷該次處置所留之產出鏈:邊之 produced 仍同帳列 after 者,produced／producedHistory／
//   producedHistoryDropped 換回 before(處置前無者移除);其後已被他處推進者不動——回退不是新的產出。
// 【已回退之列】回退前先讀帳:所給之列已被回退、作廢或接受現值者略過並列於 skipped,不計入 restored——同一批帳列可能於其後再次套用之後又交來,邊之值與該列之 after
//   相同即會把後一次處置撤掉。同一批內重複者只處理一次。帳上沒有之列(帳另置或遺失)照給定者處理。
// 【回退逐列】rollbackEdgeStockFix 接受任意帳列(他模組之列略過:restored 0、不報錯):呼叫端依帳之全域逆序逐列交付,與他模組之列交錯時先後不變。
// 【呼叫端負責】取執行鎖、一致備份、使用者同意(正式庫)。本模組不取鎖、不呼叫 AI。

import isobj from 'wsemi/src/isobj.mjs'
import isarr from 'wsemi/src/isarr.mjs'
import isfun from 'wsemi/src/isfun.mjs'
import isestr from 'wsemi/src/isestr.mjs'
import {
    STATUS, strOf, cutAtChar, scriptOf, sameValue,
    holdKey, stockLedgerFileOf, stockAtOf, stockLedgerRowsOf, stockLedgerWriter, appendRollbackRow, rollbackPlanOf, stockErrorOf, holdStockUnfixable, closeStockHold, rollbackStockHold, reopenStockHold,
    stockHoldProblems, readJsonlRows, msOfTimeTZParam,
} from '../core/capturePackage.mjs'
import { strictReader, countOf, boolOf, funOf, strListOf, readNoteFile, openRunOf, rowKeyOf } from '../core/summarizePackage.mjs'
import { checkKey } from '../core/stores/checks.mjs'
import { sameEdge } from '../stores/edgeStore.mjs'
import { createEdgeProvenance, stampEdge, withProducedRestored, producedFieldsOf, EDGE_PRODUCED_STAGES } from '../stores/edgeProvenance.mjs'
import { openRelateLedgers } from '../stores/relateLedgers.mjs'
import { RS4 } from '../stores/conflictCheckPolicy.mjs'
import { relationTypesVersionOf } from '../stores/edgeCheckKit.mjs'
import { createCheckHasher } from '../stores/checkMaterial.mjs'
import { RS6 } from '../stores/edgeReviewPolicy.mjs'
import { relateHoldDeadlineOf, RELATE_HOLD_NEXT } from '../stores/relateHolds.mjs'
import { queueEdgeReview, queueConflictCheck, EDGE_REVIEW_STDS } from './edgeQueue.mjs'
import { checkEdge } from './edgeStandards.mjs'
import { reasonRewriteProblemsOf, gateCtxOf, scriptFixHistory } from './edgeGate.mjs'
import { auditRelateStandards } from './audit.mjs'

/** 確定性修正之標準 */
const FIX_STD = 'RS3'

/**
 * 一條邊之 RS3 修正(純函數;字形政策依語言設定——非繁體中文之語言為恆等、恆回 null):理由與沿革(history)之理由轉正體(只改違規處;[[連結]] 與網址原樣,
 *   與 RS3 之判定同一範圍);id、型別、updatedAt 不動(重評以 updatedAt 挑邊——正體修正不是內容變更)
 *
 * @param {Object} edge 輸入邊
 * @param {Object} [ctx={}] 輸入 { locale:語言設定或字形政策(未給＝臺灣正體) }
 * @returns {Object|null} 回傳 { edge(新值;updatedAt 不變), changes:[{ std, what }] };無須修正回 null
 * @throws {Error} ctx.locale 不合時拋出
 * @example
 * const r = edgeFixOf({ id: 'e1', reason: '两篇皆以近日点距离之量测方法比较轨道' })
 * console.log(r.edge.reason, r.changes)
 * // => 兩篇皆以近日點距離之量測方法比較軌道 [ { std: 'RS3', what: '理由轉正體' } ]
 *
 * console.log(edgeFixOf({ id: 'e1', reason: '兩篇皆以近日點距離之量測方法比較軌道' }))
 * // => null
 *
 * const h = edgeFixOf({ id: 'e2', reason: '兩篇', history: [{ type: 'T', reason: '两篇' }] })
 * console.log(h.edge.history[0].reason, h.changes)
 * // => 兩篇 [ { std: 'RS3', what: '沿革理由轉正體 1 筆' } ]
 */
export function edgeFixOf(edge, ctx = {}) {
    const script = scriptOf(ctx?.locale, 'edgeFixOf 之 ctx.locale')
    if (!isobj(edge)) return null
    const reason0 = String(edge.reason ?? '')
    const reason = script.fixKeepLinks(reason0)
    const hist0 = isarr(edge.history) ? edge.history : []
    // 沿革之字形修正與納入閘之正規化同一份(standards/edgeGate);型別不動、理由非字串之筆不動(修不了者交使用者)
    const hs = scriptFixHistory(hist0, (s) => script.fixKeepLinks(s), { stringOnly: true })
    if (reason === reason0 && hs.fixed === 0) return null
    const changes = []
    if (reason !== reason0) changes.push({ std: FIX_STD, what: '理由轉正體' })
    if (hs.fixed) changes.push({ std: FIX_STD, what: `沿革理由轉正體 ${hs.fixed} 筆` })
    return { edge: { ...edge, reason, ...(hist0.length ? { history: hs.history } : {}) }, changes }
}

/** 可處置之標準:RS3 確定性修正;RS2、RS8 交兩席改寫 */
export const EDGE_FIX_STDS = Object.freeze([FIX_STD, ...EDGE_REVIEW_STDS])

/** 邊列之本模組欄位(onEdgeFixed 之回傳不得覆寫) */
const ROW_KEYS = Object.freeze(['at', 'seq', 'object', 'id', 'stds', 'changes', 'before', 'after', 'check', 'hold', 'rollbackOf', 'rollbackOfSeq', 'voided', 'accepted', 'units'])

/** 預演之 opt 之可用鍵 */
const PLAN_OPT_KEYS = Object.freeze(['stds', 'ids', 'limit', 'at'])

/** 套用之 opt 之可用鍵 */
const APPLY_OPT_KEYS = Object.freeze(['at', 'ledgerFile', 'onEdgeFixed'])

/** 回退之 opt 之可用鍵 */
const ROLLBACK_OPT_KEYS = Object.freeze(['at', 'ledgerFile', 'onEdgeRolledBack', 'acceptCurrent'])

/** 讀帳之 opt 之可用鍵 */
const LEDGER_OPT_KEYS = Object.freeze(['since', 'at', 'allowBad'])

/**
 * 處置時刻:opt.at 給了須帶時差;未給取 deps.clock.iso8()——回空值(undefined、null、空字串)者取現在,其餘同判準——無時鐘亦取現在
 *
 * @param {Object} deps 輸入依賴物件
 * @param {String} [optAt] 輸入 opt.at 之值
 * @returns {String} 回傳時刻字串
 * @throws {Error} 兩者之一給了而非帶時差之時刻字串時拋出
 */
function nowOf(deps, optAt) {
    msOfTimeTZParam(optAt, 'opt.at')
    if (isestr(optAt)) return optAt
    const v = deps?.clock?.iso8?.()
    if (v === undefined || v === null || v === '') return stockAtOf({}, {})
    msOfTimeTZParam(v, 'deps.clock.iso8()', { required: true })
    return v
}

/**
 * 處置帳之路徑(寫入目標:給了而非非空字串即拋,不改用預設位置)
 *
 * @param {Object} deps 輸入依賴物件
 * @param {Object} rd 輸入 opt 之讀取器
 * @param {String} where 輸入呼叫處之名稱(錯誤訊息用)
 * @returns {String} 回傳路徑
 * @throws {Error} opt.ledgerFile 不合,或與 deps.dirs.state 皆未給時拋出
 */
function ledgerFileOf(deps, rd, where) {
    return stockLedgerFileOf(deps, { ledgerFile: rd.strictPath('ledgerFile', null, { nonBlank: true }) }, where)
}

/**
 * 邊之擁有單位之值(回退防護之單位;檔頭【回退＝撤銷該次處置之效果】):理由、沿革各提案之理由(以提案身分識別)
 *
 * @param {Object|null} edge 輸入邊
 * @returns {Object|null} 回傳 單位 → 理由(邊不在回 null)
 */
function edgeUnitsOf(edge) {
    if (!isobj(edge)) return null
    const out = { reason: strOf(edge.reason) }
    for (const h of isarr(edge.history) ? edge.history : []) if (isobj(h)) out[`history:${strOf(h.from)}|${strOf(h.to)}|${strOf(h.type)}|${strOf(h.createdAt)}`] = strOf(h.reason)
    return out
}

/**
 * 邊列之回退之單位:處置前後有變之單位(其餘欄位不屬該次處置)
 *
 * @param {Object} r 輸入邊列
 * @returns {Object} 回傳 { before, after }(以單位為鍵)
 * @throws {Error} 帳列缺 before／after 之邊時拋出(缺 after 之值列即錯)
 */
function edgeRowUnitsOf(r) {
    if (!isobj(r.before?.edge) || !isestr(r.before.edge.id)) throw new Error('帳列缺 before（邊之處置前值），無從還原')
    if (!isobj(r.after?.edge)) throw new Error('帳列缺 after（處置後之值），無從判定其後是否被改動')
    const b = edgeUnitsOf(r.before.edge)
    const a = edgeUnitsOf(r.after.edge)
    const before = {}
    const after = {}
    for (const k of [...new Set([...Object.keys(b), ...Object.keys(a)])]) {
        if (b[k] === a[k]) continue
        if (Object.hasOwn(b, k)) before[k] = b[k]
        if (Object.hasOwn(a, k)) after[k] = a[k]
    }
    return { before, after }
}

/**
 * 寫邊前之記帳(關聯帳之 touch:兩端記待投影＋總覽待重建——與管線之寫邊同一規則;先記後寫)。用到才開帳(回退逐列交付、他模組之列不開)
 *
 * @param {Object} deps 輸入 { dirs:{ state } }
 * @param {String} where 輸入呼叫處之名稱(錯誤訊息用)
 * @returns {Object} 回傳 { touch:(ids)=>undefined }
 * @throws {Error} 寫邊時 deps.dirs.state 未給則拋出(不靜默略過記帳)
 */
function edgeLedgersOf(deps, where) {
    let ledgers = null
    return {
        touch: (ids) => {
            if (!ledgers) {
                if (!isestr(deps?.dirs?.state)) throw new Error(`${where} 需要 deps.dirs.state（寫邊前記待投影與總覽待重建）`)
                ledgers = openRelateLedgers(deps.dirs.state, { stamp: deps.clock?.stamp8?.(), log: deps.log }) // 壞帳之告警同關聯段(字樣一份)
            }
            ledgers.touch(ids)
        },
    }
}

/**
 * 邊寫回處置前之擁有單位(其餘欄位保留現值)
 *
 * @param {Object} cur 輸入現值
 * @param {Object} before 輸入處置前之單位
 * @param {Array} units 輸入要寫回之單位
 * @returns {Object} 回傳寫回後之邊值
 */
function edgeRestoredOf(cur, before, units) {
    const next = { ...cur }
    if (units.includes('reason')) next.reason = before.reason
    if (isarr(cur.history)) {
        next.history = cur.history.map((h) => {
            const k = isobj(h) ? `history:${strOf(h.from)}|${strOf(h.to)}|${strOf(h.type)}|${strOf(h.createdAt)}` : ''
            return k && units.includes(k) && Object.hasOwn(before, k) ? { ...h, reason: before[k] } : h
        })
    }
    return next
}

/**
 * 回退時之產出鏈(stores/edgeProvenance;回退＝撤銷該次處置之效果,產出鏈亦隨之撤銷):邊之產出鏈仍為該次處置所留(produced 同帳列 after 之記錄)者,
 *   三欄(produced、producedHistory、producedHistoryDropped)換回處置前之值(處置前無者即移除);其後已被他處推進者(produced 已不同)原樣不動——
 *   不以舊值覆蓋後來之產出者,也不為回退另追加(回退不是新的產出)
 *
 * @param {Object} next 輸入回退後之邊值(edgeRestoredOf 之產物)
 * @param {Object} cur 輸入庫內之現值
 * @param {Object} row 輸入處置帳之邊列(取 before.edge、after.edge)
 * @returns {Object} 回傳邊值
 */
function producedUndoneOf(next, cur, row) {
    const afterP = row?.after?.edge?.produced
    if (!isobj(afterP) || !sameEdge(cur.produced, afterP)) return next
    return withProducedRestored(next, producedFieldsOf(row.before?.edge))
}

/**
 * 預演與套用之關聯 domain(掃描之判定、檢核雜湊之型別定義版本、衝突型之去處)
 *
 * @param {Object} deps 輸入依賴物件
 * @param {String} where 輸入呼叫處之名稱(錯誤訊息用)
 * @returns {Object} 回傳 deps.domain
 * @throws {Error} 缺 domain 或缺型別清單、空泛片語、衝突型之名時拋出(任何寫入前)
 */
function stockDomainOf(deps, where) {
    const d = deps?.domain
    if (!isobj(d) || !isarr(d.relationTypes) || !isarr(d.vagueReasons) || !isarr(d.conflictTypeNames)) {
        throw new Error(`${where} 需要 deps.domain（關聯 domain，createRelateDomain 之產物——掃描之判定、檢核雜湊之型別定義版本與衝突型之去處皆讀之）`)
    }
    return d
}

/**
 * 是否為本模組之帳列:邊列、覆核列、邊之待判列與結案列(stds 皆為 EDGE_FIX_STDS;待判列與結案列之登錄鍵之物件為邊)
 *
 * @param {*} r 輸入帳列
 * @returns {Boolean} 回傳是否為本模組之列
 */
function isEdgeRow(r) {
    if (!isobj(r) || r.rollbackOf || !isarr(r.stds) || !r.stds.length || !r.stds.every((s) => EDGE_FIX_STDS.includes(s))) return false
    if (r.object === 'edge' || r.object === 'edge-review') return true
    return (r.object === 'hold' || r.object === 'hold-resolved') && strOf(r.hold || r.id).startsWith(`${RS6.objectEdge}:`)
}

/**
 * 須改寫理由之邊之登錄鍵(依型別:衝突型交衝突核對 RS4、其餘交既有邊覆核 RS6)
 *
 * @param {Object} domain 輸入關聯 domain(取 conflictTypeNames)
 * @param {Object} edge 輸入邊之現值
 * @returns {String} 回傳登錄鍵
 */
function rewriteKeyOf(domain, edge) {
    return domain.conflictTypeNames.includes(edge.type) ? holdKey(RS4.objectEdge, edge.id, RS4.std) : holdKey(RS6.objectEdge, edge.id, RS6.std)
}

/**
 * 須改寫理由之邊登錄待判(期限與下一步取 stores/relateHolds 之常數)。使用者已對同一問題豁免該待判者(stockWaiverKeyOf＝edge:<邊 id>:<本標準>)不重開;
 *   豁免之來源不同或無者照登錄(檔頭【豁免】)
 *
 * @param {Object} holds 輸入 holds 集合
 * @param {Object} domain 輸入關聯 domain(取 conflictTypeNames)
 * @param {Object} edge 輸入邊之現值
 * @param {Object} o 輸入 { std:標準(登錄之來源;REASON_REWRITE_STDS 之一), why:String, at:ISO, beforeQueue:Function(記帳;standards/edgeQueue 檔頭【先記帳後登錄】) }
 * @returns {Promise} 回傳 Promise,resolve 回傳 'queued'|'exists'|'waived'
 */
function queueRewrite(holds, domain, edge, o) {
    // 同一問題之豁免不重開:登錄件內建此守門(standards/edgeQueue 檔頭【豁免之守門】),回 'waived'
    if (!domain.conflictTypeNames.includes(edge.type)) return queueEdgeReview(holds, edge, o)
    return queueConflictCheck(holds, {
        edgeId: edge.id,
        from: edge.from,
        to: edge.to,
        at: o.at,
        reason: `存量 ${o.std}（衝突型）：${cutAtChar(strOf(o.why), 160)}`,
        next: RELATE_HOLD_NEXT.conflictCheckStock,
        ctx: { stockStd: o.std },
        beforeQueue: o.beforeQueue,
    })
}

/**
 * 修不了者之去處(以現值重判;檔頭【修不了者(RS3)以現值重判分流】):RS3 已合格或現值已可確定性修正 → null(stale);現行理由經正規化
 *   仍未合正體 → 交兩席改寫;只剩沿革之字形 → 使用者。RS2／RS8(預演不產生;他處給者)照交兩席改寫
 *
 * @param {Object} cur 輸入邊之現值
 * @param {String} std 輸入修不了之標準
 * @param {String} detail 輸入預演之說明
 * @param {Object} domain 輸入關聯 domain(型別解析、空泛片語)
 * @param {Object} [locale] 輸入語言設定(deps.locale;RS3 之適用與修正依之)
 * @returns {Object|null} 回傳 { to:'rewrite'|'user', why } 或 null(不須登錄)
 */
function unfixableRouteOf(cur, std, detail, domain, locale) {
    if (std !== FIX_STD) return { to: 'rewrite', why: `確定性修正做不到（${detail}）` }
    const r3 = checkEdge(cur, { locale }).find((x) => x.std === FIX_STD)
    if (r3?.status !== STATUS.VIOLATION || edgeFixOf(cur, { locale })) return null
    const p = reasonRewriteProblemsOf(cur, gateCtxOf(domain, { locale })).find((x) => x.startsWith(`${FIX_STD} `))
    return p ? { to: 'rewrite', why: `確定性修正後現行理由仍未合正體（${p.slice(FIX_STD.length + 1)}）` } : { to: 'user', why: r3.detail }
}

/**
 * 登錄之邊現值是否已合格(檔頭【已不再違反之結案】:結案前與續作時重驗)
 *
 * @param {Object} relations 輸入 relations 集合
 * @param {String} oid 輸入邊 id
 * @param {String} std 輸入標準
 * @param {Object} [locale] 輸入語言設定
 * @returns {Promise} 回傳 Promise,resolve 回傳是否合格(邊不在、不適用、未能判定者皆為否)
 */
async function edgePassesNow(relations, oid, std, locale) {
    const cur = await relations.get(oid)
    return !!cur && checkEdge(cur, { locale }).find((x) => x.std === std)?.status === STATUS.PASS
}

/**
 * 只剩沿革之字形之修不了者之使用者待判 edge:<邊 id>:RS3(交抓取套件之存量待判件登錄:已有未結或已豁免者不重登;下一步
 *   RELATE_HOLD_NEXT.stockHistoryScript、期限 relateHoldDeadlineOf)
 *
 * @param {Object} edge 輸入邊之現值
 * @param {Object} o 輸入 { detail:String(RS3 之說明), at:ISO }
 * @returns {Object} 回傳待判之欄位(holdStockUnfixable 之 h)
 */
function historyScriptHoldOf(edge, o) {
    return {
        object: RS6.objectEdge,
        oid: edge.id,
        std: FIX_STD,
        reason: `存量 ${FIX_STD}：沿革理由之字形確定性修正做不到（${strOf(o.detail).slice(0, 160)}）`,
        next: RELATE_HOLD_NEXT.stockHistoryScript,
        owner: 'user',
        deadline: relateHoldDeadlineOf(o.at),
        ctx: { from: edge.from, to: edge.to, type: edge.type },
    }
}

/**
 * RS3 修正後檢核紀錄之雜湊換值(連鎖;檔頭):紀錄之雜湊＝舊值之雜湊者才換(原本就不同步者不動)
 *
 * @param {Object} stores 輸入集合(notes 之 get:兩端內容版本)
 * @param {Object} checks 輸入 checks 集合
 * @param {Object} before 輸入修正前之邊
 * @param {Object} after 輸入修正後之邊
 * @param {String} typesVer 輸入關聯型別定義之版本
 * @param {Object} domain 輸入關聯 domain(檢核雜湊之素材讀法 seenTextOf)
 * @returns {Promise} 回傳 Promise，resolve 回傳 { from, to } 或 null(無紀錄或不同步)
 * @throws {Error} 兩端之 md 仍在而讀不到時拋出
 */
async function checkSyncOf(stores, checks, before, after, typesVer, domain) {
    const rec = await checks.get(checkKey(RS6.objectEdge, before.id))
    if (!isobj(rec)) return null
    const a = await stores.notes.get(before.from)
    const b = await stores.notes.get(before.to)
    // 與關聯段同一算法、同一素材讀法(stores/checkMaterial.createCheckHasher)
    const { hashOf, missing } = createCheckHasher({ byId: new Map([[before.from, a], [before.to, b]]), domain, typesVer })
    const from = hashOf(before)
    if (rec.hash === from) return { from, to: hashOf(after) }
    // 不同步者不換;但 md 仍在而方才讀不到者,算出之雜湊不可信——當成不同步,修正後即須重核
    for (const id of missing) {
        const f = readNoteFile((id === before.from ? a : b)?.file)
        if (f.error || f.md) throw new Error(`筆記 ${id} 之 md 讀不到，無從判定檢核紀錄是否同步`)
    }
    return null
}

/**
 * 預演:列出各邊之處置(不寫任何東西)
 *
 * @param {Object} deps 輸入 { stores:{ relations(select／get), notes(select;RS1 之端點、RS8 之材料), holds?(使用者豁免;已不再違反之未結登錄) }, domain(關聯 domain), clock? }
 * @param {Object} [opt={}] 輸入設定物件
 * @param {Array} [opt.stds] 輸入只處置這些標準(EDGE_FIX_STDS 之子集;未給＝全部;空陣列＝一項都不選,不讀集合;其他 id 略過)
 * @param {Array} [opt.ids] 輸入只處置這些邊 id(非空字串;未給＝全部;空陣列＝一條都不選,不讀集合)
 * @param {Integer} [opt.limit] 輸入每標準至多幾件(正整數,收數字字串;未給不限;依掃描之序;RS3 之修不了者於達上限前照列;已不再違反之未結登錄不受限)
 * @param {String} [opt.at] 輸入預演時刻(帶時差;未給取 deps.clock.iso8(),其回空值或無時鐘者取現在)
 * @returns {Promise} 回傳 Promise,resolve 回傳 { at, stds,
 *   items:[{ object:'edge', id, stds:['RS3'], changes:[{ std, what }], ends:[from, to] } | { object:'edge-review', id, stds:[RS2|RS8], why }],
 *   unfixable:[{ id, std:'RS3', detail }], resolvable:[{ key, id, std:'RS3' }](本模組所登錄之使用者待判而邊之現值已合格者;套用時結案;檔頭【已不再違反之結案】),
 *   counts:{ violations:{ 標準: 掃描之違反數 }, items, unfixable, resolvable, fixes:{ 標準: 件數 } } }
 * @throws {Error} deps.stores.relations 缺 select／get 方法、deps.stores.notes 缺 select 方法、缺 deps.domain,或 opt 非一般物件、含不認得之鍵(訊息列可用鍵)、
 *   任一鍵給了而無效(invalid opt.<鍵>: …)時拋出(先於任何讀取)
 * @example
 * need test in nodejs.
 *
 * const plan = await planEdgeStockFix({ stores, domain, clock }, { stds: ['RS3'] })
 * console.log(plan.items.map((x) => x.id), plan.unfixable)
 */
export async function planEdgeStockFix(deps, opt = {}) {

    //check
    const stores = deps?.stores
    if (!isobj(stores) || !isfun(stores.relations?.select) || !isfun(stores.relations?.get) || !isfun(stores.notes?.select)) {
        throw new Error('planEdgeStockFix 需要 deps.stores.relations（具 select／get 方法）與 deps.stores.notes（具 select 方法）')
    }
    const domain = stockDomainOf(deps, 'planEdgeStockFix')
    const rd = strictReader('planEdgeStockFix', opt, 'opt', PLAN_OPT_KEYS)
    const stds = [...new Set((strListOf(rd, 'stds') ?? EDGE_FIX_STDS).filter((s) => EDGE_FIX_STDS.includes(s)))]
    const wantIds = strListOf(rd, 'ids')
    const ids = wantIds ? new Set(wantIds) : null
    const limit = countOf(rd, 'limit', Infinity)
    const at = nowOf(deps, rd.read('at'))

    const items = []
    const unfixable = []
    const resolvable = []
    const violations = {}
    const fixes = {}
    const bump = (s) => {
        fixes[s] = (fixes[s] || 0) + 1
    }
    const done = () => ({ at, stds, items, unfixable, resolvable, counts: { violations, items: items.length, unfixable: unfixable.length, resolvable: resolvable.length, fixes } })
    if (!stds.length || ids?.size === 0) return done()

    // 掃描(與每輪掃描同一判定;RS8 以兩端筆記之材料判;字形政策取 deps.locale)
    const audit = await auditRelateStandards({ stores, domain, locale: deps.locale }, { only: stds })
    for (const s of stds) violations[s] = audit.standards[s]?.violation || 0
    const viol = (s) => audit.standards[s]?.violations || []

    // ── RS3:確定性修正(逐條以現值算;修不了者另列)──
    let n3 = 0
    for (const v of stds.includes(FIX_STD) ? viol(FIX_STD) : []) {
        if (ids && !ids.has(strOf(v.id))) continue
        if (n3 >= limit) break
        const e = await stores.relations.get(v.id)
        const fix = e ? edgeFixOf(e, { locale: deps.locale }) : null
        if (!fix) {
            unfixable.push({ id: v.id, std: FIX_STD, detail: e ? v.detail : '邊不在' })
            continue
        }
        items.push({ object: 'edge', id: v.id, stds: [FIX_STD], changes: fix.changes, ends: [e.from, e.to] })
        bump(FIX_STD)
        n3++
    }

    // ── RS2、RS8:交兩席改寫(套用時依型別登錄待判)──
    for (const s of EDGE_REVIEW_STDS.filter((x) => stds.includes(x))) {
        let n = 0
        for (const v of viol(s)) {
            if (ids && !ids.has(strOf(v.id))) continue
            if (n >= limit) break
            items.push({ object: 'edge-review', id: v.id, stds: [s], why: v.detail })
            bump(s)
            n++
        }
    }

    // ── 已不再違反之未結登錄(檔頭【已不再違反之結案】):本模組之使用者待判 edge:<邊 id>:RS3,邊仍在且現值以 checkEdge 判 RS3 合格者;
    //   受 ids 限、不受 limit 限;邊不在、不適用、未能判定、仍違反皆不列(套用時結案)──
    if (stds.includes(FIX_STD) && isfun(stores.holds?.select)) {
        for (const h of await stores.holds.select()) {
            if (!isobj(h) || h.object !== RS6.objectEdge || h.std !== FIX_STD || h.status !== 'open') continue
            const oid = strOf(h.oid)
            if (ids && !ids.has(oid)) continue
            const cur = await stores.relations.get(oid)
            if (!cur) continue
            if (checkEdge(cur, { locale: deps.locale }).find((x) => x.std === FIX_STD)?.status !== STATUS.PASS) continue
            resolvable.push({ key: strOf(h.id) || holdKey(RS6.objectEdge, oid, FIX_STD), id: oid, std: FIX_STD })
        }
    }
    return done()
}

/**
 * 帳上某時刻之列之下一個序號:寫列器之序號每次自 0 起,同一時刻再次處置者(他工作之列亦同)接續編號——回退列以時刻＋序號對應,重號即連帶排除另一列
 *
 * @param {String} ledgerFile 輸入處置帳路徑
 * @param {String} at 輸入時刻
 * @returns {Integer} 回傳序號(帳上無該時刻之列者 0)
 * @throws {Error} 帳讀取失敗時拋出(不存在者 0;無法解析之列略過)
 */
function nextSeqOf(ledgerFile, at) {
    let n = 0
    for (const r of readJsonlRows(ledgerFile)) if (r.at === at && Number.isInteger(r.seq) && r.seq >= n) n = r.seq + 1
    return n
}

/**
 * 開標記檔並查其所記之未完帳列皆在帳上(檔頭【中斷後重跑】;已回退、作廢者亦算在)
 *
 * @param {String} ledgerFile 輸入處置帳路徑
 * @param {String} kind 輸入 'apply' 或 'rollback'
 * @param {String} at 輸入本次執行之時刻
 * @returns {Object} 回傳標記檔(openRunOf 之產物)
 * @throws {Error} 標記檔讀不到或無法解析、所記之列有一列非字串或帳上找不到、帳讀取失敗時拋出(標記檔不動)
 */
function openEdgeRunOf(ledgerFile, kind, at) {
    const file = `${ledgerFile}.edge-${kind}.json`
    const run = openRunOf(file, at)
    if (run.rows.length) {
        const known = new Set(readJsonlRows(ledgerFile).filter(isEdgeRow).map(rowKeyOf))
        const lost = run.rows.filter((k) => !isestr(k) || !known.has(k)).length
        if (lost) throw new Error(`未完之執行之標記檔（${file}）所記之帳列有 ${lost} 列不在處置帳（${ledgerFile}）內，無從續作——還原兩檔後再執行；確定不須續作者移除該標記檔`)
    }
    return run
}

/**
 * 給定之列中須回退者與略過者(檔頭【已回退之列】)
 *
 * @param {String} ledgerFile 輸入處置帳路徑
 * @param {Array} rows 輸入本模組之帳列(依處理之序)
 * @returns {Object} 回傳 { rows:Array(須回退者;依輸入序), skipped:[{ id, object, at, seq?, kind:'rolledBack'|'voided'|'accepted'|'duplicate' }] }
 * @throws {Error} 帳讀取失敗時拋出(不存在者視為空帳;無法解析之列略過)
 */
function rollbackRowsOf(ledgerFile, rows) {
    if (!rows.length) return { rows, skipped: [] }
    const live = new Set(readEdgeStockLedger(ledgerFile, { allowBad: true }).map(rowKeyOf))
    const listed = rows.every((r) => live.has(rowKeyOf(r))) ? [] : readJsonlRows(ledgerFile)
    const known = new Set(listed.filter(isEdgeRow).map(rowKeyOf))
    // 回退列之對應同抓取套件之讀帳:帶 rollbackOfSeq 者對應該序號,否則對應同一物件同一 id
    const undoneBy = (r) => listed.findLast((b) => b.rollbackOf === r.at && (Number.isInteger(b.rollbackOfSeq) ? b.rollbackOfSeq === r.seq : b.object === r.object && b.id === r.id))
    const seen = new Set()
    const out = { rows: [], skipped: [] }
    for (const r of rows) {
        const key = rowKeyOf(r)
        // 沒有序號之舊列:同一時刻同一物件可有兩次處置,以整列辨識
        const same = Number.isInteger(r.seq) ? key : JSON.stringify(r)
        const by = !live.has(key) && known.has(key) ? undoneBy(r) : null
        const kind = by ? (by.voided ? 'voided' : by.accepted ? 'accepted' : 'rolledBack') : seen.has(same) ? 'duplicate' : ''
        seen.add(same)
        if (kind) out.skipped.push({ id: strOf(r.id), object: r.object, at: r.at, ...(Number.isInteger(r.seq) ? { seq: r.seq } : {}), kind })
        else out.rows.push(r)
    }
    return out
}

/**
 * 一次套用之寫帳(記帳前先建標記檔;各列帶 seq)
 *
 * @param {String} ledgerFile 輸入處置帳路徑
 * @param {String} at 輸入處置時刻
 * @param {Object} run 輸入標記檔(openRunOf 之產物)
 * @returns {Object} 回傳 { rows:Array(本次之有效帳列), log:(row)=>帳列, voidRow:(帳列, 原因)=>undefined }
 */
function applyLedgerOf(ledgerFile, at, run) {
    const writer = stockLedgerWriter(ledgerFile, at)
    let next = null
    return {
        rows: writer.rows,
        log: (row) => {
            run.begin()
            next = next ?? nextSeqOf(ledgerFile, at)
            return writer.log({ seq: next++, ...row })
        },
        voidRow: (row, why) => {
            appendRollbackRow(ledgerFile, row, at, { voided: why })
            const i = writer.rows.indexOf(row)
            if (i >= 0) writer.rows.splice(i, 1)
        },
    }
}

/**
 * 邊整筆寫入並回讀驗(檔頭【寫入之順序】)
 *
 * @param {Object} relations 輸入 relations 集合
 * @param {Object} edge 輸入邊之全值
 * @returns {Promise} 回傳 Promise
 * @throws {Error} 寫入失敗或回讀不符時拋出
 */
async function replaceEdge(relations, edge) {
    await relations.replace(edge)
    if (!sameEdge(await relations.get(edge.id), edge)) throw new Error(`邊 ${edge.id} 寫入後回讀不符`)
}

/**
 * 邊之登錄鍵所屬之邊 id
 *
 * @param {String} key 輸入登錄鍵 edge:<邊 id>:<標準>
 * @returns {String} 回傳邊 id
 */
const heldEdgeOf = (key) => strOf(key).split(':').slice(1, -1).join(':')

/**
 * 帳列之對象之鍵(續作與計畫之項以之對應)
 *
 * @param {Object} r 輸入帳列
 * @returns {String} 回傳鍵
 */
const targetOf = (r) => (r.object === 'edge' ? `edge|${r.id}` : `hold|${strOf(r.hold || r.id)}`)

/**
 * 一筆帳列之寫入狀態(以現值判;檔頭【中斷後重跑】)
 *
 * @param {Object} stores 輸入集合
 * @param {Object} r 輸入帳列
 * @returns {Promise} 回傳 Promise,resolve 回傳 'written'(已寫入)、'unwritten'(未寫入)、'handled'(已登錄而其後由他處結案或豁免)或 'gone'(其後已被他處改動、或對象已不在)
 * @throws {Error} 集合未開或讀取失敗時拋出
 */
async function rowStateOf(stores, r) {
    if (r.object === 'edge') {
        const cur = await stores.relations.get(r.id)
        if (!cur) return 'gone'
        const p = rollbackPlanOf(edgeUnitsOf(cur), edgeRowUnitsOf(r))
        // 產出鏈與邊同一次寫入:理由其後被他處改動者,仍可由之認出曾寫入
        if (p.restore.length || sameEdge(cur.produced, r.after.edge.produced)) return 'written'
        return p.done.length ? 'unwritten' : 'gone'
    }
    if (!isfun(stores.holds?.get)) throw new Error('未開 holds 集合，待判未續作')
    const cur = await stores.holds.get(strOf(r.hold || r.id))
    if (sameValue(cur ?? null, r.before?.hold ?? null)) return 'unwritten'
    if (r.object === 'hold-resolved') return cur?.status === 'resolved' && cur.resolvedAt === r.at ? 'written' : 'gone'
    if (cur?.since !== r.at) return 'gone'
    return cur.status === 'open' ? 'written' : 'handled'
}

/**
 * 同一次處置是否另有較後之帳列(併入 onEdgeFixed 回傳之列已附寫而前一列尚未作廢;處置後之值含產出鏈之時刻,相同即同一次處置)
 *
 * @param {Array} rows 輸入帳列(依檔內順序)
 * @param {Object} r 輸入邊列
 * @returns {Boolean} 回傳是否已被取代
 */
function supersededOf(rows, r) {
    return r.object === 'edge' && rows.slice(rows.indexOf(r) + 1).some((x) => targetOf(x) === targetOf(r) && sameEdge(x.before.edge, r.before.edge) && sameEdge(x.after.edge, r.after.edge))
}

/**
 * 邊寫入後之各步(檔頭【寫入之順序】):onEdgeFixed → 回傳併入帳列 → 檢核雜湊換值;重複執行得同一結果
 *
 * @param {Object} r 輸入邊列
 * @param {Object} o 輸入 { checks:集合或 null, onEdgeFixed:Function|null, log, voidRow }
 * @returns {Promise} 回傳 Promise,resolve 回傳 onEdgeFixed 所拋之錯誤或 null(拋錯者其餘各步照做)
 * @throws {Error} 記帳或換值失敗時拋出
 */
async function settleEdgeRow(r, o) {
    let extra = {}
    let err = null
    if (o.onEdgeFixed) {
        // 交副本:回呼改動傳入之物件不得改到帳列。修正後之值不含本次之產出鏈(寫入時才附)
        const before = structuredClone(r.before.edge)
        const after = withProducedRestored(structuredClone(r.after.edge), producedFieldsOf(before))
        try {
            const x = await o.onEdgeFixed(before, after)
            if (isobj(x)) extra = Object.fromEntries(Object.entries(x).filter(([k]) => !ROW_KEYS.includes(k)))
        }
        catch (e) {
            err = e
        }
    }
    if (Object.keys(extra).some((k) => !sameValue(extra[k], r[k]))) {
        // 續作者以本次之時刻另記:本次亦中止時,標記檔所記之時刻才找得到它
        o.log(Object.fromEntries(Object.entries({ ...r, ...extra }).filter(([k]) => !['at', 'seq'].includes(k))))
        o.voidRow(r, 'superseded')
    }
    // 檢核紀錄仍為修正前之雜湊者才換(其後已被他處推進者不動)
    if (r.check && o.checks) {
        const rec = await o.checks.get(checkKey(RS6.objectEdge, r.id))
        if (rec?.hash === r.check.from) await o.checks.replace({ ...rec, hash: r.check.to })
    }
    return err
}

/**
 * 套用預演之計畫:RS3 逐條以現值重算再寫(先記帳、整筆寫入並回讀驗、檢核雜湊同步);RS2／RS8 依型別登錄待判(同一問題已豁免者不重開);
 *   修不了者以現值重判分流(stale／交兩席改寫／只沿革者交使用者);已不再違反之未結登錄以現值重驗後結案(抓取套件之 closeStockHold;記結案列);
 *   不投影(回傳受影響之兩端,呼叫端以 projectAffected 投影)。任一步失敗或行程中止後,以同一計畫再執行一次即完成(檔頭【中斷後重跑】)
 *
 * @param {Object} deps 輸入 { stores:{ relations(get／patch／replace), notes(get;檢核雜湊之兩端內容版本), holds?(待判;未開者列入 errors),
 *   checks?(RS4／RS6 檢核紀錄;未開者不同步) }, domain(關聯 domain), dirs?:{ state }(處置帳之預設位置), clock? }
 * @param {Object} plan 輸入 planEdgeStockFix 之產物(取 items 中 object 為 edge／edge-review 者、unfixable 與 resolvable 中 EDGE_FIX_STDS 者;他模組之項略過)
 * @param {Object} [opt={}] 輸入設定物件
 * @param {String} [opt.at] 輸入處置時刻(帳列之 at、待判之登錄時刻與期限起點;未給〔undefined、null、空字串〕取 deps.clock.iso8()——回空值者取現在——無時鐘亦取現在)。
 *   須帶時差:YYYY-MM-DDTHH:mm:ss[.sss] 加 Z 或 ±hh:mm(時鐘值亦同)
 * @param {String} [opt.ledgerFile] 輸入處置帳(JSONL)絕對路徑(未給為 deps.dirs.state 下之 STOCK_LEDGER_FILE;非非空字串即拋——寫入目標不改用預設)
 * @param {Function} [opt.onEdgeFixed] 輸入 (before, after) => Object|undefined(可為 async):每條 RS3 修正寫入後呼叫,回傳之物件併入該帳列
 *   (本模組之欄位不被覆寫);拋錯者該條照記帳、列入 errors,下次執行再呼叫。可能以同一組值再次呼叫,已換過者須回傳同一物件(檔頭【回呼之契約】)
 * @returns {Promise} 回傳 Promise，resolve 回傳 { at, counts:{ RS3?, RS2?, RS8?(件數), held?(修不了者新登錄之待判數), resolved?(已不再違反而結案之待判數) },
 *   rows:Array(本次寫入之帳列,含續作完成之前次帳列;作廢者不列), affected:Array(RS3 修正之邊之兩端筆記 id;去重), held:[{ key, id, std }](修不了者之新登錄;交兩席改寫者
 *   之鍵為 RS6／RS4 之待判、只沿革者為 edge:<邊 id>:RS3), resolved:Array(本次結案之登錄鍵),
 *   alreadyHeld:Array(已有未結、或同一問題已豁免之登錄鍵), stale:Array(現值已不須處置、已可確定性修正、邊已不在,或結案前重驗已不合格之邊 id;去重), errors:[{ id, object, error }], ledgerFile }
 * @throws {Error} deps.stores.relations 缺 get／patch／replace、deps.stores.notes 缺 get、缺 deps.domain、處置帳之路徑皆未給、opt 非一般物件或含不認得之鍵(訊息列可用鍵)、
 *   任一鍵給了而無效(invalid opt.<鍵>: …)、未給 opt.at 而時鐘值不帶時差(invalid deps.clock.iso8(): …)、待判期限超出年份 0000～9999、
 *   未完之前次執行之標記檔讀不到、無法解析、或所記之帳列不在處置帳內時拋出(皆於任何寫入之前;標記檔之前各項亦於任何讀取之前)
 * @example
 * need test in nodejs.
 *
 * const r = await applyEdgeStockFix({ stores, domain, dirs, clock }, plan, { onEdgeFixed: (b, a) => ({}) })
 * await projectAffected({ stores, dirs, clock, domain }, r.affected)
 */
export async function applyEdgeStockFix(deps, plan, opt = {}) {

    //check
    const stores = deps?.stores
    if (!isobj(stores) || !isfun(stores.relations?.get) || !isfun(stores.relations?.patch) || !isfun(stores.relations?.replace) || !isfun(stores.notes?.get)) {
        throw new Error('applyEdgeStockFix 需要 deps.stores.relations（具 get／patch／replace 方法）與 deps.stores.notes（具 get 方法）')
    }
    const domain = stockDomainOf(deps, 'applyEdgeStockFix')
    const rd = strictReader('applyEdgeStockFix', opt, 'opt', APPLY_OPT_KEYS)
    const onEdgeFixed = funOf(rd, 'onEdgeFixed')
    // 處置時刻(帳列之 at、待判之登錄時刻與期限起點)於任何讀寫之前驗(同抓取套件之 applyCs12Fix):不帶時差者不得先改寫邊、到期限處才逐件失敗
    const at = nowOf(deps, rd.read('at'))
    relateHoldDeadlineOf(at) // 期限超出年份 0000～9999 者亦於寫入前拋
    const ledgerFile = ledgerFileOf(deps, rd, 'applyEdgeStockFix')
    const ledgers = edgeLedgersOf(deps, 'applyEdgeStockFix')

    // 未完之前次執行(檔頭【中斷後重跑】):其帳列於計畫之前先續作
    const run = openEdgeRunOf(ledgerFile, 'apply', at)
    const listed = run.ats.length || run.rows.length ? readEdgeStockLedger(ledgerFile, { allowBad: true }) : []
    const openRows = listed.filter((r) => run.ats.includes(r.at) || run.rows.includes(rowKeyOf(r)))
    const { rows, log, voidRow } = applyLedgerOf(ledgerFile, at, run)

    // 邊之產出鏈之產出者工廠(輪次外之維運件:stamp null;寫入時刻同處置帳列之 at——格式不符者取現在)
    const prov = createEdgeProvenance({ stamp: null, nowIso: () => at })
    const holds = isfun(stores.holds?.get) ? stores.holds : null
    const checks = isfun(stores.checks?.get) && isfun(stores.checks?.replace) ? stores.checks : null
    const typesVer = relationTypesVersionOf(domain)
    const counts = {}
    const bump = (k) => {
        counts[k] = (counts[k] || 0) + 1
    }
    const affected = []
    const held = []
    const resolved = []
    const alreadyHeld = []
    const stale = []
    const errors = []
    const left = new Set() // 本次結束時仍未完之帳列之鍵
    const taken = new Set() // 已由續作處置(或續作失敗)之對象:本次之計畫不再處置
    const leave = (r) => {
        for (const x of [r, ...rows.filter((y) => targetOf(y) === targetOf(r))]) left.add(rowKeyOf(x))
    }
    // 已寫入之帳列列入本次之回傳(邊列先補完其後之各步)
    const deliver = async (r) => {
        if (r.object === 'edge') {
            const err = await settleEdgeRow(r, { checks, onEdgeFixed, log, voidRow })
            bump(FIX_STD)
            affected.push(r.before.edge.from, r.before.edge.to)
            if (!err) return
            errors.push(stockErrorOf(r.id, 'edge', err, 'onEdgeFixed：'))
            leave(r)
        }
        else if (r.object === 'edge-review') bump(r.stds[0])
        else if (r.object === 'hold') {
            bump('held')
            held.push({ key: r.id, id: heldEdgeOf(r.id), std: r.stds[0] })
        }
        else {
            bump('resolved')
            resolved.push(r.id)
        }
    }
    // 處置失敗而已記帳者:確知沒有寫入即作廢,其餘(已寫入、或無從得知)留待重跑續作
    const giveUp = async (r) => {
        if (!r) return
        try {
            if (await rowStateOf(stores, r) === 'unwritten') {
                voidRow(r, 'write-failed')
                return
            }
        }
        catch {
            // 現值讀不到或作廢列寫不進:留待重跑
        }
        leave(r)
    }

    for (const r of openRows) {
        try {
            if (supersededOf(listed, r)) {
                voidRow(r, 'superseded')
                continue
            }
            const s = await rowStateOf(stores, r)
            if (s === 'unwritten') voidRow(r, 'interrupted')
            if (s === 'written' || s === 'handled') taken.add(targetOf(r))
            if (s !== 'written') continue
            // 已結案而結果未交付者:邊於其間又不合格即不得結案。先復原登錄再作廢——兩步之間中止者,下次判為未寫入而作廢
            const oid = r.object === 'hold-resolved' ? heldEdgeOf(r.id) : ''
            if (oid && !(await edgePassesNow(stores.relations, oid, r.stds[0], deps.locale))) {
                await reopenStockHold(holds, r)
                voidRow(r, 'reopened')
                taken.delete(targetOf(r))
                stale.push(oid)
                continue
            }
            rows.push(r)
            await deliver(r)
        }
        catch (e) {
            errors.push(stockErrorOf(r.id, r.object === 'edge' || r.object === 'edge-review' ? r.object : RS6.objectEdge, e))
            taken.add(targetOf(r))
            leave(r)
        }
    }

    const items = (isarr(plan?.items) ? plan.items : []).filter((x) => x?.object === 'edge' || x?.object === 'edge-review')
    for (const it of items) {
        const id = strOf(it.id)
        let row = null // 本件之帳列
        try {
            if (it.object === 'edge') {
                if (taken.has(`edge|${id}`)) continue
                const cur = await stores.relations.get(id)
                const fix = cur ? edgeFixOf(cur, { locale: deps.locale }) : null
                if (!fix) {
                    stale.push(id)
                    continue
                }
                // 檢核紀錄之換值寫前即定(帳列須記之)
                const check = checks ? await checkSyncOf(stores, checks, cur, fix.edge, typesVer, domain) : null
                ledgers.touch([cur.from, cur.to])
                // 產出鏈(stores/edgeProvenance):確定性修正不呼叫 AI,階段 standards-fix、seat 與 provider 同時 null、stamp null(維運件在輪次外)
                const fixed = stampEdge(fix.edge, cur, prov.make({ stage: EDGE_PRODUCED_STAGES.standardsFix, seat: null, provider: null }))
                // 先記帳(after 供回退防護判其後是否被改動)
                row = log({ object: 'edge', id, stds: [FIX_STD], changes: fix.changes, before: { edge: cur }, after: { edge: fixed }, ...(check ? { check } : {}) })
                await replaceEdge(stores.relations, fixed)
                await deliver(row)
            }
            else {
                const its = (isarr(it.stds) ? it.stds : []).filter((s) => EDGE_REVIEW_STDS.includes(s))
                if (!its.length) continue
                const cur = await stores.relations.get(id)
                if (!cur) {
                    stale.push(id)
                    continue
                }
                if (!holds) throw new Error('未開 holds 集合，須改寫理由之存量未登錄待判')
                const key = rewriteKeyOf(domain, cur)
                if (taken.has(`hold|${key}`)) continue
                const q = await queueRewrite(holds, domain, cur, {
                    std: its[0],
                    why: it.why,
                    at,
                    beforeQueue: (prior) => {
                        row = log({ object: 'edge-review', id, stds: its, before: { hold: prior }, hold: key })
                    },
                })
                if (q !== 'queued') {
                    alreadyHeld.push(key)
                    continue
                }
                await deliver(row)
            }
        }
        catch (e) {
            errors.push(stockErrorOf(id, it.object, e))
            await giveUp(row)
        }
    }

    // 修不了者:以現值重判分流(檔頭【修不了者(RS3)以現值重判分流】);須登錄而未開 holds 集合 → errors(不靜默)
    for (const u of isarr(plan?.unfixable) ? plan.unfixable : []) {
        const s = strOf(u?.std)
        if (!EDGE_FIX_STDS.includes(s)) continue
        const oid = strOf(u.id).split('#')[0]
        let row = null
        try {
            const cur = await stores.relations.get(oid)
            const route = cur ? unfixableRouteOf(cur, s, strOf(u.detail), domain, deps.locale) : null
            if (!route) {
                stale.push(oid)
                continue
            }
            if (!holds) throw new Error('未開 holds 集合，修不了之存量未登錄待判')
            const user = route.to === 'user'
            const key = user ? holdKey(RS6.objectEdge, oid, FIX_STD) : rewriteKeyOf(domain, cur)
            if (taken.has(`hold|${key}`)) continue
            // 使用者待判:抓取套件之存量待判件;交兩席改寫者同覆核列之登錄。兩者皆先記待判列再登錄
            const queued = user
                ? (await holdStockUnfixable(holds, historyScriptHoldOf(cur, { detail: route.why, at }), {
                    at,
                    log: (r) => {
                        row = log(r)
                    },
                })).held
                : await queueRewrite(holds, domain, cur, {
                    std: s,
                    why: route.why,
                    at,
                    beforeQueue: (prior) => {
                        row = log({ object: 'hold', id: key, stds: [s], before: { hold: prior }, hold: key })
                    },
                }) === 'queued'
            if (!queued) {
                alreadyHeld.push(key)
                continue
            }
            await deliver(row)
        }
        catch (e) {
            errors.push(stockErrorOf(oid, RS6.objectEdge, e))
            await giveUp(row)
        }
    }

    // 已不再違反之未結登錄:以現值重驗後結案(檔頭【已不再違反之結案】;抓取套件之存量待判件——記結案前之登錄,回退時復原;非未結者不動、不記)
    for (const x of (isarr(plan?.resolvable) ? plan.resolvable : []).filter((y) => EDGE_FIX_STDS.includes(strOf(y?.std)))) {
        const key = strOf(x.key)
        let row = null
        try {
            if (taken.has(`hold|${key}`)) continue
            if (!holds) throw new Error('未開 holds 集合，已不再違反之待判未結案')
            const oid = heldEdgeOf(key)
            if (!(await edgePassesNow(stores.relations, oid, strOf(x.std), deps.locale))) {
                stale.push(oid)
                continue
            }
            const closed = await closeStockHold(holds, key, strOf(x.std), {
                at,
                log: (r) => {
                    row = log(r)
                },
            })
            if (closed) await deliver(row)
        }
        catch (e) {
            errors.push(stockErrorOf(key, RS6.objectEdge, e))
            await giveUp(row)
        }
    }
    run.end([...left])

    return { at, counts, rows, affected: [...new Set(affected)], held, resolved, alreadyHeld, stale: [...new Set(stale)], errors, ledgerFile }
}

/**
 * 套用後之連鎖斷言(本套件可驗者):邊列——邊仍在、updatedAt 未被改(重評以之挑邊)、理由已合正體(RS3)、RS4／RS6 檢核紀錄之雜湊已隨修正換值
 *   (帳列有 check 且給了 checks 集合者);覆核列與待判列——登錄存在;結案列——登錄存在且已結案。呼叫端之連鎖(如讀關聯之下游之快照)由呼叫端驗
 *
 * @param {Object} deps 輸入 { stores:{ relations(get), holds?, checks? } }
 * @param {Array} rows 輸入帳列(applyEdgeStockFix 之 rows,或 readEdgeStockLedger 之產物;他模組之列略過)
 * @returns {Promise} 回傳 Promise,resolve 回傳 { checked:Integer(驗過之本模組帳列數), problems:Array(字串) }
 * @throws {Error} deps.stores.relations 缺 get 方法時拋出
 * @example
 * need test in nodejs.
 *
 * const r = await applyEdgeStockFix(deps, plan)
 * console.log((await verifyEdgeStockChain(deps, r.rows)).problems)
 * // => []
 */
export async function verifyEdgeStockChain(deps, rows) {

    //check
    const stores = deps?.stores
    if (!isobj(stores) || !isfun(stores.relations?.get)) {
        throw new Error('verifyEdgeStockChain 需要 deps.stores.relations（具 get 方法）')
    }

    const checks = isfun(stores.checks?.get) ? stores.checks : null
    let checked = 0
    const problems = []
    for (const r of (isarr(rows) ? rows : []).filter(isEdgeRow)) {
        checked++
        if (r.object === 'edge') {
            const cur = await stores.relations.get(r.id)
            if (!cur) {
                problems.push(`邊 ${r.id}：處置後不在`)
                continue
            }
            if (cur.updatedAt !== r.before?.edge?.updatedAt) {
                problems.push(`邊 ${r.id}：updatedAt 被改（${r.before?.edge?.updatedAt} → ${cur.updatedAt}；重評會誤挑此邊）`)
                continue
            }
            const p3 = checkEdge(cur, { locale: deps.locale }).find((x) => x.std === FIX_STD)
            if (p3?.status !== STATUS.PASS) problems.push(`邊 ${r.id}：理由仍未合正體（${p3?.detail || '無判定'}）`)
            if (r.check && checks && (await checks.get(checkKey(RS6.objectEdge, r.id)))?.hash !== r.check.to) problems.push(`邊 ${r.id}：RS4／RS6 檢核紀錄未隨字形修正換雜湊（下輪會重核）`)
        }
        else problems.push(...(await stockHoldProblems(stores.holds, r)))
    }
    return { checked, problems }
}

/**
 * 讀處置帳(JSONL;抓取套件之帳協定):本模組之列(邊列、覆核列、邊之待判列與結案列),排除回退列與已被回退者;檔案不存在回空陣列
 *
 * @param {String} file 輸入處置帳絕對路徑
 * @param {Object} [opt={}] 輸入設定物件
 * @param {String} [opt.since] 輸入只取此時刻起之列(帶時差之時刻字串:YYYY-MM-DDTHH:mm:ss[.sss] 加 Z 或 ±hh:mm;以時刻比較,列之 at 不帶時差者依字面;
 *   未給〔undefined、null、空字串〕不篩)
 * @param {String} [opt.at] 輸入只取此時刻之列(某次套用之列;連鎖斷言用;字面相等;未給〔undefined、null〕不篩,非非空字串即拋——靜默不篩會回全部之列,交回退即撤銷每一次處置)
 * @param {Boolean} [opt.allowBad=false] 輸入有無法解析之列時是否略過(預設即拋)
 * @returns {Array} 回傳列陣列(依檔內順序)
 * @throws {Error} opt 非一般物件、含不認得之鍵(訊息列可用鍵)、opt.at 或 opt.allowBad 給了而無效時拋出;opt.since 給了而非帶時差之時刻字串(invalid opt.since: …;先於讀帳);帳有無法解析之列而未給 allowBad 時拋出(訊息列行號)
 * @example
 * need test in nodejs.
 *
 * const rows = readEdgeStockLedger(path.join(dirs.state, STOCK_LEDGER_FILE), { at: r.at })
 */
export function readEdgeStockLedger(file, opt = {}) {
    const rd = strictReader('readEdgeStockLedger', opt, 'opt', LEDGER_OPT_KEYS)
    const at = rd.strict('at', undefined, isestr, 'a non-empty string')
    const allowBad = boolOf(rd, 'allowBad', false)
    return stockLedgerRowsOf(file, { since: rd.read('since'), at, allowBad, keep: isEdgeRow })
}

/**
 * 回退(逐列;檔頭【回退逐列】【回退＝撤銷該次處置之效果】):給定之列中本模組之列依逆序還原——邊列以回退防護寫回處置前之擁有單位(整筆一次寫入並回讀驗;
 *   其後被改動或邊已不在 → 衝突)、檢核紀錄之雜湊仍為處置所換之值者換回、呼叫端之連鎖經 onEdgeRolledBack 換回;覆核列與待判列只動同一登錄
 *   (使用者其後之裁示如豁免、他次登錄不被回退改寫);結案列——仍為該次所結者復原為結案前之登錄(reopenStockHold;其後已重開或豁免者不動);
 *   無衝突者附寫回退列 { at, rollbackOf, rollbackOfSeq?, object, id }(readEdgeStockLedger 據以排除已回退者)。帳上已被回退、作廢或接受現值者,與同一批內
 *   重複者,略過並列於 skipped(檔頭【已回退之列】)。
 *   他模組之列略過(restored 0、不報錯)。兩端之投影交呼叫端(affected)。任一步失敗或行程中止後,以同一批帳列再執行一次即完成(檔頭【中斷後重跑】)
 *
 * @param {Object} deps 輸入 { stores:{ relations(get／patch／replace), holds?, checks? }, dirs?:{ state }(處置帳之預設位置), clock? }
 * @param {Array} rows 輸入帳列(單列之陣列,或 readEdgeStockLedger 之產物;他模組之列略過;空陣列只補交前次中止者之 affected)
 * @param {Object} [opt={}] 輸入設定物件
 * @param {String} [opt.at] 輸入回退時刻(帶時差;回退列之 at、待判結案時刻;未給取 deps.clock.iso8()——回空值者取現在——無時鐘亦取現在)
 * @param {String} [opt.ledgerFile] 輸入處置帳(JSONL)絕對路徑(未給為 deps.dirs.state 下之 STOCK_LEDGER_FILE;非非空字串即拋)
 * @param {Function} [opt.onEdgeRolledBack] 輸入 (row) => void(可為 async):每條邊列寫回後呼叫(呼叫端換回其連鎖,如快照);可能重複呼叫(檔頭【回呼之契約】)
 * @param {Boolean} [opt.acceptCurrent=false] 輸入衝突之邊列是否接受現值(記取代列 { accepted:'current', units }、不寫值)
 * @returns {Promise} 回傳 Promise，resolve 回傳 { at, restored:Integer(本次回退之列數;略過者不計), accepted:Integer, conflicts:[{ id, object:'edge', units }], errors:[{ id, object, error }],
 *   skipped:[{ id, object, at, seq?, kind:'rolledBack'｜'voided'｜'accepted'｜'duplicate' }](不須處理而略過之列;不是失敗),
 *   affected:Array(寫回之邊之兩端筆記 id,含前次執行已寫回而結果未交付者;去重) }
 * @throws {Error} deps.stores.relations 缺 get／patch／replace 方法、處置帳之路徑皆未給、opt 非一般物件或含不認得之鍵(訊息列可用鍵)、任一鍵給了而無效(invalid opt.<鍵>: …)、
 *   未給 opt.at 而時鐘值不帶時差(invalid deps.clock.iso8(): …)、未完之前次執行之標記檔讀不到、無法解析、或所記之帳列不在處置帳內、處置帳讀取失敗時拋出(先於任何寫入)
 * @example
 * need test in nodejs.
 *
 * const rows = readEdgeStockLedger(path.join(dirs.state, STOCK_LEDGER_FILE))
 * const rb = await rollbackEdgeStockFix({ stores, dirs, clock }, rows)
 * await projectAffected({ stores, dirs, clock, domain }, rb.affected)
 * console.log(rb.restored, rb.errors)
 */
export async function rollbackEdgeStockFix(deps, rows, opt = {}) {

    //check
    const stores = deps?.stores
    if (!isobj(stores) || !isfun(stores.relations?.get) || !isfun(stores.relations?.patch) || !isfun(stores.relations?.replace)) {
        throw new Error('rollbackEdgeStockFix 需要 deps.stores.relations（具 get／patch／replace 方法）')
    }
    const rd = strictReader('rollbackEdgeStockFix', opt, 'opt', ROLLBACK_OPT_KEYS)
    const onEdgeRolledBack = funOf(rd, 'onEdgeRolledBack')
    const acceptCurrent = boolOf(rd, 'acceptCurrent', false)
    const at = nowOf(deps, rd.read('at'))
    const ledgerFile = ledgerFileOf(deps, rd, 'rollbackEdgeStockFix')
    const ledgers = edgeLedgersOf(deps, 'rollbackEdgeStockFix')

    const checks = isfun(stores.checks?.get) && isfun(stores.checks?.replace) ? stores.checks : null
    // 未完之前次執行(檔頭【中斷後重跑】):已附回退列而結果未交付之邊列,其兩端於本次補交
    const run = openEdgeRunOf(ledgerFile, 'rollback', at)
    const affected = run.ats.length ? rolledBackEndsOf(ledgerFile, run.ats) : []
    const { rows: mine, skipped } = rollbackRowsOf(ledgerFile, (isarr(rows) ? rows : []).filter(isEdgeRow).reverse())
    let restored = 0
    let accepted = 0
    const conflicts = []
    const errors = []
    for (const r of mine) {
        try {
            if (r.object === 'edge') {
                const own = edgeRowUnitsOf(r)
                const cur = await stores.relations.get(r.id)
                const plan = rollbackPlanOf(edgeUnitsOf(cur), own)
                // 邊已不在(其後被撤出)或擁有單位其後被改動 → 衝突(不復活、不覆寫)
                if (!cur || plan.conflict.length) {
                    const units = cur ? plan.conflict : ['（記錄不在）']
                    if (acceptCurrent) {
                        appendRollbackRow(ledgerFile, r, at, { accepted: 'current', units })
                        accepted++
                    }
                    else conflicts.push({ id: strOf(r.id), object: 'edge', units })
                    continue
                }
                run.begin()
                if (plan.restore.length) {
                    ledgers.touch([cur.from, cur.to])
                    await replaceEdge(stores.relations, producedUndoneOf(edgeRestoredOf(cur, own.before, plan.restore), cur, r))
                }
                // 檢核紀錄仍為處置所換之值者換回(其後已被他處推進者不動)
                if (r.check && checks) {
                    const rec = await checks.get(checkKey(RS6.objectEdge, r.id))
                    if (rec?.hash === r.check.to) await checks.replace({ ...rec, hash: r.check.from })
                }
                if (onEdgeRolledBack) await onEdgeRolledBack(r)
                affected.push(cur.from, cur.to)
            }
            // 結案列:仍為該次所結者復原;覆核列與待判列:只動同一登錄(使用者其後之裁示——豁免——與他次登錄不被回退改寫)
            else if (r.object === 'hold-resolved') await reopenStockHold(stores.holds, r)
            else await rollbackStockHold(stores.holds, r, at)
            appendRollbackRow(ledgerFile, r, at)
            restored++
        }
        catch (e) {
            errors.push(stockErrorOf(r.id, r.object, e))
        }
    }
    // 未回退者仍列於帳,再執行時照做並列入 affected,標記檔不另留列
    run.end([])
    return { at, restored, accepted, conflicts, errors, skipped, affected: [...new Set(affected)] }
}

/**
 * 中止之回退執行所回退之邊之兩端(由帳上該等執行之回退列找回原列;取代列沒有寫回,不在內)。同一 id 之列兩端必同(邊 id 即兩端之雜湊),不必以序號區分
 *
 * @param {String} ledgerFile 輸入處置帳路徑
 * @param {Array} ats 輸入中止之執行之時刻
 * @returns {Array} 回傳筆記 id 陣列
 * @throws {Error} 帳讀取失敗時拋出
 */
function rolledBackEndsOf(ledgerFile, ats) {
    const all = readJsonlRows(ledgerFile)
    const back = all.filter((b) => b.rollbackOf && b.object === 'edge' && !b.voided && !b.accepted && ats.includes(b.at))
    const isBack = (r) => back.some((b) => r.at === b.rollbackOf && r.id === b.id)
    return all.filter((r) => r.object === 'edge' && isEdgeRow(r) && isBack(r)).flatMap((r) => [strOf(r.before?.edge?.from), strOf(r.before?.edge?.to)]).filter(isestr)
}

export default { EDGE_FIX_STDS, edgeFixOf, planEdgeStockFix, applyEdgeStockFix, verifyEdgeStockChain, readEdgeStockLedger, rollbackEdgeStockFix }
