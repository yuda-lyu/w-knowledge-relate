// relateOptions.mjs — 關聯子階段決定範圍、停止條件、批量與開關之選項:生效值之單一讀法(內部件,不列入主入口)
//
// 【為何集中】同一鍵可由子階段之 opt 或設定(settings)給:兩處須同一判準,且各段(正向、反向、輪巡、重評、衝突核對、既有邊覆核)與關聯子階段讀到
//   同一個值。各段可單獨呼叫(公開匯出),故各段自行以本檔取其生效值;關聯子階段另於開工前(任何讀寫與 AI 呼叫之前)將全部鍵驗過一次。
// 【判準】嚴格讀取取自摘要套件(core/summarizePackage 之 strictReader、countOf、boolOf…):未給(undefined、null)用設定,設定亦未給用套件預設;
//   給了而無效即拋(invalid <名稱>: must be <種類>,不含輸入值)——改用預設即處理呼叫端沒有要求之範圍(每輪篇數給 '全部' 而照預設跑)。
//   整數收數字字串。opt 給了者不讀該鍵之設定。設定之路徑上任一節給了而非物件亦拋。
// 【不認得之鍵】各子階段工廠與關聯物件之 opt 只收本檔所列之鍵:鍵名打錯者正名鍵維持預設,同樣是處理沒有要求之範圍,故拋並列出可用之鍵。
//   關聯物件之平鋪鍵即 relate 子階段之鍵(relateObject 檔頭),兩者同讀 RELATE_STAGE_OPT_KEYS。

import chkValues from 'wsemi/src/chkValues.mjs'
import { RELATE_DEFAULT, RELATE_AI_DEFAULT, RELATE_SETTING_TYPES } from './relateSettings.mjs'
import { strictReader, settingsReader, countOf, boolOf } from './summarizePackage.mjs'

/** 開關 */
const BOOL = 'bool'

/** 重評之套用閘門 */
const APPLY = 'apply'

const D = RELATE_DEFAULT

/**
 * 範圍、停止條件、批量與開關之鍵(唯一一份):鍵名(即子階段 opt 之鍵名)→ 設定之節、節內之鍵、種類(整數之下限 0／1、BOOL、APPLY)、套件預設;
 *   own 為 false 者只由設定給(opt 不收)
 */
const RANGE = Object.freeze({
    candidatesPerTarget: { at: 'relate', key: 'candidatesPerNote', kind: 1, def: D.candidatesPerNote },
    batchSize: { at: 'relate', key: 'notesPerCall', kind: 1, def: D.notesPerCall },
    parallel: { at: 'ai', key: 'parallel', kind: 1, def: RELATE_AI_DEFAULT.parallel },
    rounds: { at: 'relate', key: 'rounds', kind: 0, def: D.rounds },
    reversePerRun: { at: 'relate.reverse', key: 'perRun', kind: 0, def: D.reverse.perRun },
    rotationPerRun: { at: 'relate.rotation', key: 'perRun', kind: 0, def: D.rotation.perRun },
    reevalPerRun: { at: 'relate.reeval', key: 'perRun', kind: 0, def: D.reeval.perRun },
    conflictCheck: { at: 'relate.standards.conflictCheck', key: 'enabled', kind: BOOL, def: D.standards.conflictCheck.enabled },
    conflictCheckPerRun: { at: 'relate.standards.conflictCheck', key: 'perRun', kind: 0, def: D.standards.conflictCheck.perRun },
    edgeReview: { at: 'relate.standards.edgeReview', key: 'enabled', kind: BOOL, def: D.standards.edgeReview.enabled },
    edgeReviewPerRun: { at: 'relate.standards.edgeReview', key: 'perRun', kind: 0, def: D.standards.edgeReview.perRun },
    reevalPagesPerRun: { at: 'relate.reeval', key: 'pagesPerRun', kind: 1, def: D.reeval.pagesPerRun, own: false },
    reevalPageSize: { at: 'relate.reeval', key: 'pageSize', kind: 1, def: D.reeval.pageSize, own: false },
    reevalApply: { at: 'relate.reeval', key: 'apply', kind: APPLY, def: D.reeval.apply, own: false },
    reevalMaxTries: { at: 'relate.reeval', key: 'maxTries', kind: 1, def: D.reeval.maxTries, own: false },
    reevalGuard: { at: 'relate.reeval', key: 'guard', kind: 1, def: D.reeval.guard, own: false },
    conflictCheckPageSize: { at: 'relate.standards.conflictCheck', key: 'pageSize', kind: 1, def: D.standards.conflictCheck.pageSize, own: false },
    conflictCheckMaxTries: { at: 'relate.standards.conflictCheck', key: 'maxTries', kind: 1, def: D.standards.conflictCheck.maxTries, own: false },
    edgeReviewPageSize: { at: 'relate.standards.edgeReview', key: 'pageSize', kind: 1, def: D.standards.edgeReview.pageSize, own: false },
    edgeReviewMaxTries: { at: 'relate.standards.edgeReview', key: 'maxTries', kind: 1, def: D.standards.edgeReview.maxTries, own: false },
})

/** 全部鍵(關聯子階段開工前一次驗過) */
export const RELATE_RANGE_KEYS = Object.freeze(Object.keys(RANGE))

/** 可由 opt 給之鍵 */
const OWN_KEYS = Object.freeze(RELATE_RANGE_KEYS.filter((k) => RANGE[k].own !== false))

/** 階段契約之欄位(抓取套件之 stageFields 所讀) */
const STAGE_FIELD_KEYS = Object.freeze(['name', 'onError', 'when', 'enabled', 'timeoutMs', 'always'])

/** relate 子階段之 opt 之可用鍵(亦為關聯物件之平鋪鍵) */
export const RELATE_STAGE_OPT_KEYS = Object.freeze([...STAGE_FIELD_KEYS, 'chain', 'tap', 'reevalChain', 'reevalTap', 'domain', 'callAI', 'maxRelationsPerNote', 'reserveMs', ...OWN_KEYS])

/** project 子階段之 opt 之可用鍵 */
export const PROJECT_STAGE_OPT_KEYS = Object.freeze([...STAGE_FIELD_KEYS, 'chain', 'tap', 'domain'])

/** relationIndex 子階段之 opt 之可用鍵 */
export const INDEX_STAGE_OPT_KEYS = Object.freeze([...STAGE_FIELD_KEYS, 'chain', 'tap', 'indexTopN', 'indexTitle', 'graphProduced'])

/**
 * 依種類讀一鍵
 *
 * @param {Function} rd 輸入讀取器
 * @param {String} key 輸入鍵名
 * @param {*} kind 輸入種類(RANGE 之 kind)
 * @param {*} def 輸入未給時之值
 * @returns {*} 回傳值或 def
 */
function readOf(rd, key, kind, def) {
    if (kind === BOOL) return boolOf(rd, key, def)
    if (kind === APPLY) return rd.strict(key, def, RELATE_SETTING_TYPES.reevalApply.test, 'false, \'additive\' or \'all\'')
    return countOf(rd, key, def, kind)
}

/**
 * 給定各鍵之生效值:opt 給了者取之,否則取設定,設定亦未給者取套件預設(檔頭【判準】)
 *
 * @param {String} fn 輸入函數名
 * @param {Array} keys 輸入鍵名(RELATE_RANGE_KEYS 之子集)
 * @param {Object} opt 輸入子階段之 opt(未給視為無選項)
 * @param {Object} settings 輸入設定(resolveRelateSettings 之產物,或未經解析之同形物件)
 * @returns {Object} 回傳 { 鍵: 生效值 }
 * @throws {Error} opt 或設定路徑上任一節給了而非一般物件、opt 含 relate 子階段可用鍵(RELATE_STAGE_OPT_KEYS)以外之鍵、或任一鍵給了而無效時拋出(invalid opt.<鍵>: …／invalid settings.<路徑>: …)
 * @example
 * const s = { relate: { rounds: 2, reeval: { perRun: 'x' } }, ai: { parallel: 3 } }
 * console.log(relateRangeOf('f', ['rounds', 'parallel', 'reevalPerRun'], { rounds: '4', reevalPerRun: 0 }, s))
 * // => { rounds: 4, parallel: 3, reevalPerRun: 0 }
 *
 * try { relateRangeOf('f', ['reevalPerRun'], {}, s) } catch (e) { console.log(e.message) }
 * // => invalid settings.relate.reeval.perRun: must be a non-negative integer
 */
export function relateRangeOf(fn, keys, opt, settings) {
    const rd = strictReader(fn, opt, 'opt', RELATE_STAGE_OPT_KEYS)
    const out = {}
    for (const k of keys) {
        const d = RANGE[k]
        const own = d.own === false ? null : readOf(rd, k, d.kind, null)
        out[k] = own ?? readOf(settingsReader(fn, settings, d.at), d.key, d.kind, d.def)
    }
    return out
}

/**
 * opt 所給之範圍、批量與開關之鍵於建構時驗一次(設定於開工前才有,由 relateRangeOf 驗)
 *
 * @param {Function} rd 輸入 strictReader 之產物(該子階段之 opt)
 * @returns {undefined} 無回傳值
 * @throws {Error} 任一鍵給了而無效時拋出
 * @example
 * checkOwnRange(strictReader('f', { rounds: 2, conflictCheck: false }))
 * try { checkOwnRange(strictReader('f', { rounds: 'x' })) } catch (e) { console.log(e.message) }
 * // => invalid opt.rounds: must be a non-negative integer
 */
export function checkOwnRange(rd) {
    for (const k of OWN_KEYS) readOf(rd, k, RANGE[k].kind, null)
}

/**
 * 位置參數之 id 清單(指定處理哪幾篇者):未給(undefined、null)與空陣列＝一篇都不選(要全部者另有明給全部之入口);給了而無效即拋
 *
 * @param {*} ids 輸入 id 陣列
 * @param {String} [name='ids'] 輸入訊息中代表該參數之名稱
 * @returns {Array} 回傳去重後之 id 陣列(依輸入序)
 * @throws {Error} 給了而非陣列、或元素非非空字串時拋出(訊息帶索引)
 * @example
 * console.log(idsArgOf(['a', 'b', 'a']), idsArgOf(null))
 * // => [ 'a', 'b' ] []
 *
 * for (const v of ['a', ['a', '']]) try { idsArgOf(v) } catch (e) { console.log(e.message) }
 * // => invalid ids: must be an array
 * // => invalid ids[1]: must be a non-empty string
 */
export function idsArgOf(ids, name = 'ids') {
    const r = chkValues(ids ?? [], 'S1', name)
    if (!r.ok) throw new Error(r.msg)
    return [...new Set(r.vs)]
}

export default { RELATE_RANGE_KEYS, RELATE_STAGE_OPT_KEYS, PROJECT_STAGE_OPT_KEYS, INDEX_STAGE_OPT_KEYS, relateRangeOf, checkOwnRange, idsArgOf }
