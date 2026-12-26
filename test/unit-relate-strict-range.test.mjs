// unit-relate-strict-range.test.mjs — 決定處理範圍、停止條件、批量、開關與寫入目標之選項:給了而無效一律拋錯(各入口;判準取摘要套件之嚴格讀取)
// 規則(出自 core/relateOptions 檔頭與各入口之 JSDoc):
//   R1 給了而無效 → 拋「invalid <名稱>: must be <種類>」,不含傳入之值;先於任何讀寫與任何 AI 呼叫
//   R2 未給(undefined、null)→ 預設;整數收數字字串
//   R3 opt 本身給了而非一般物件 → 拋;未給照常
//   R4 空陣列＝一項都不選:選取之鍵(ids、stds、only)不讀集合、不寫檔;未給才是全部
//   R5 opt 含不認得之鍵 → 拋(訊息列可用鍵),先於任何讀寫
//   R6 同一鍵於設定與 opt 兩處可給者同一判準;opt 給了者不讀設定;設定路徑上任一節給了而非物件即拋並指出該節;選配段未啟用者亦驗
//   R7 處置與回退之時刻:opt.at 或 deps.clock.iso8() 給了而非帶時差之時刻字串 → 拋;時鐘回空值者取現在
//   R8 給了 chain 或 stages(自組)者,其餘選項仍於建構時驗;有效而不起作用者不拋
//   R9 關聯物件之平鋪鍵＝relate 子階段之鍵;合法之鍵一個都不誤擋
//   R10 關聯物件之巢狀節(relate、reeval、project、relationIndex)於併入平鋪之前驗:須為一般物件、只收該子階段之鍵(物件層之鍵亦不收)
//   R11 席位給了(非 undefined、null)而非一般物件即拋並指出設定路徑——不得當成未設而沿用他席、或當成已設
//   R12 可單獨呼叫之段(重評、衝突核對、既有邊覆核):席位與保留時間於任何讀寫之前驗完
// 執行:自套件根 node <mocha> test/unit-relate-strict-range.test.mjs(暫存 test/_tmp/relate-strict-range-<pid>,測完即刪;不呼叫 AI)

import assert from 'node:assert/strict'
import fs from 'node:fs'
import { memStore, nullLogger, STOCK_LEDGER_FILE } from './tools/captureForTest.mjs'
import { bagCtx, writeMd } from './tools/summarizeForTest.mjs'
import { tmpRoot, removeRoots, CLOCK } from './tools/relateTestKit.mjs'
import { resolveRelateSettings, relateSeatOf, relateSeatsOf, relateSeatPathOf, relatePanelsOf, relateFeatureProblems, RELATE_SEAT_LABELS } from '../src/core/relateSettings.mjs'
import { RELATE_RANGE_KEYS, RELATE_STAGE_OPT_KEYS, PROJECT_STAGE_OPT_KEYS, INDEX_STAGE_OPT_KEYS, relateRangeOf } from '../src/core/relateOptions.mjs'
import { createRelateDomain } from '../src/domain/relateDomain.mjs'
import { makeEdge, buildAdjacency, createMutex, typeRankOf } from '../src/stores/edgeStore.mjs'
import { openRelateLedgers } from '../src/stores/relateLedgers.mjs'
import { pickCandidates } from '../src/stores/candidates.mjs'
import { createReverseIndex } from '../src/stores/reverseCandidates.mjs'
import { rotationCursorOf, rotationPageOf } from '../src/stores/rotationPolicy.mjs'
import { pagesOf } from '../src/stores/reevalPolicy.mjs'
import { stockQueueOf } from '../src/stores/conflictCheckPolicy.mjs'
import { reviewQueueOf } from '../src/stores/edgeReviewPolicy.mjs'
import { projectNote, projectNotes } from '../src/stores/noteProjection.mjs'
import { auditRelateStandards, createMaterialReader } from '../src/standards/audit.mjs'
import { planEdgeStockFix, applyEdgeStockFix, readEdgeStockLedger, rollbackEdgeStockFix } from '../src/standards/stockFix.mjs'
import { projectAffected, neighborsOf } from '../src/ops/projectOps.mjs'
import * as NoteOps from '../src/ops/noteOps.mjs'
import { mwBuildEdges, pickRelationsOf } from '../src/stages/relateChain.mjs'
import { stageRelate } from '../src/stages/relateStage.mjs'
import { runReevalSegment, reevalChainOf } from '../src/stages/reevalSegment.mjs'
import { runConflictCheckSegment } from '../src/stages/conflictCheckSegment.mjs'
import { runEdgeReviewSegment } from '../src/stages/edgeReviewSegment.mjs'
import { stageRelateProject } from '../src/stages/projectStage.mjs'
import { stageRelationIndex, rebuildRelationIndex, mwRebuildRelationIndex } from '../src/stages/relationIndexStage.mjs'
import { maintainRelations } from '../src/stages/relateMaintain.mjs'
import { createRelateObject } from '../src/relateObject.mjs'

const DOMAIN = createRelateDomain({})
const T0 = '2026-10-01T00:00:00+08:00'
const AT = '2026-10-05T04:00:00+08:00'
const INVALID = (name, kind) => new RegExp(`^Error: invalid ${name.replace(/[.[\]()]/g, '\\$&')}: must be ${kind}$`)
const NON_BLANK = 'a non-(empty|blank) string'
let TMP = ''
let seq = 0

/** 各種類之無效值(R1) */
const BAD = {
    count: [[0, -1, 1.5, 'abc', '', '0x10', NaN, Infinity, true, [1], {}], 'a positive integer'],
    count0: [[-1, 1.5, 'abc', '', NaN, Infinity, true, [1], {}], 'a non-negative integer'],
    bool: [['false', 'true', 0, 1, '', [], {}], 'a boolean'],
    fun: [[1, 'x', {}, true], 'a function'],
    list: [['n1', 5, true, { 0: 'n1' }, new Set(['n1'])], 'an array'],
    path: [[5, '', '  ', {}, ['a'], true], NON_BLANK],
    obj: [['x', 5, true, []], 'an object'],
    set: [[['a'], 'a', {}], 'a Set'],
    text: [[5, {}, true, ['a']], 'a string'],
    time: [[5, 'abc', '2026-10-05', '2026-10-05T04:00:00', {}], 'a time string with timezone: .*'],
    text1: [[5, '', {}, ['a']], 'a non-empty string'],
    apply: [[true, 'x', 1, ''], 'false, \'additive\' or \'all\''],
    array: [['x', {}, () => {}], 'an array'],
}
/** opt 本身之無效值(R3) */
const BAD_OPT = ['x', 5, true, [], [1], () => {}, new Map()]

/**
 * 三篇有 md 之筆記、兩條邊(一條理由為簡體)之環境;reads 記集合之每一次呼叫
 *
 * @returns {Object} 回傳 { deps, dir, reads, snap }
 */
function env() {
    const dir = `${TMP}/e${++seq}`
    const notes = ['n1', 'n2', 'n3'].map((id) => {
        const file = `${dir}/notes/${id}.md`
        writeMd(file, { title: `標題${id}`, slug: id }, `# 標題${id}\n\n## 一句話重點\n\n重點\n`)
        return { id, title: `標題${id}`, concepts: ['軌道'], category: 'c', file, createdAt: T0, relatedAt: T0 }
    })
    const E = (from, to, reason) => makeEdge({ from, to, type: '互補搭配', reason, nowIso: T0 })
    const rows = { notes, relations: [E('n1', 'n2', '两篇都讨论轨道之量测方法'), E('n2', 'n3', '两篇之后续量测方法互相补充')], holds: [], checks: [] }
    const reads = []
    const base = Object.fromEntries(Object.entries(rows).map(([k, r]) => [k, memStore(r)]))
    const stores = Object.fromEntries(Object.entries(base).map(([k, s]) => [k, Object.fromEntries(Object.entries(s).filter(([, f]) => typeof f === 'function').map(([m, f]) => [m, (...a) => {
        reads.push(`${k}.${m}`)
        return f.apply(s, a)
    }]))]))
    const filesOf = () => fs.readdirSync(dir, { recursive: true }).filter((f) => fs.statSync(`${dir}/${f}`).isFile()).sort().map((f) => [String(f), fs.readFileSync(`${dir}/${f}`, 'utf8')])
    const snap = async () => JSON.stringify([filesOf(), await Promise.all(Object.values(base).map((s) => s.select()))])
    const deps = { stores, dirs: { state: `${dir}/state`, relations: `${dir}/relations`, archives: `${dir}/archives`, notes: `${dir}/notes` }, clock: CLOCK, domain: DOMAIN, settings: resolveRelateSettings({}), log: nullLogger }
    return { deps, dir, reads, snap, base }
}

/** 預設設定而某路徑改為給定之值 */
function withAt(at, v) {
    const s = structuredClone(resolveRelateSettings({}))
    const path = at.split('.')
    path.slice(0, -1).reduce((o, k) => o[k], s)[path.at(-1)] = v
    return s
}

/** 一格:呼叫須拋該訊息,且集合沒有被讀寫、檔案與資料不變 */
async function rejectsClean(e, before, fn, re, note) {
    e.reads.length = 0
    await assert.rejects(async () => fn(), re, note)
    assert.deepEqual([e.reads, await e.snap()], [[], before], `${note}:不讀不寫`)
}

const show = (v) => {
    try {
        return JSON.stringify(v) ?? String(v)
    }
    catch {
        return String(v)
    }
}

/** 維運九件之 opt:鍵 → 種類 */
const OPS = {
    deleteNote: [{ reason: 'text', dryRun: 'bool', project: 'bool' }, ['n1']],
    undoDeleteNote: [{ project: 'bool' }, ['n1']],
    restoreNote: [{ dryRun: 'bool', project: 'bool', conflictCheck: 'bool', withHolds: 'bool' }, ['n1']],
    pruneDangling: [{ apply: 'bool', project: 'bool' }, []],
    projectAll: [{ all: 'bool', onProgress: 'fun' }, []],
    reevalBaseline: [{ apply: 'bool', by: 'text', ruling: 'text' }, []],
    reevalRequeue: [{ apply: 'bool' }, []],
    restoreEdge: [{ apply: 'bool', reason: 'text', conflictCheck: 'bool', project: 'bool' }, ['e1']],
    revertEdgeRevision: [{ apply: 'bool', conflictCheck: 'bool', project: 'bool' }, ['e1']],
}

/** 會讀寫資料之入口:[鍵 → 種類, 呼叫(環境, opt), opt 於訊息中之名(預設 opt)] */
const ENTRIES = {
    planEdgeStockFix: [{ stds: 'list', ids: 'list', limit: 'count', at: 'time' }, (e, o) => planEdgeStockFix(e.deps, o)],
    applyEdgeStockFix: [{ at: 'time', ledgerFile: 'path', onEdgeFixed: 'fun' }, (e, o) => applyEdgeStockFix(e.deps, { items: [{ object: 'edge', id: makeEdge({ from: 'n1', to: 'n2' }).id }] }, o)],
    rollbackEdgeStockFix: [{ at: 'time', ledgerFile: 'path', onEdgeRolledBack: 'fun', acceptCurrent: 'bool' }, (e, o) => rollbackEdgeStockFix(e.deps, [{ at: AT, object: 'edge', id: 'e', stds: ['RS3'], before: {}, after: {} }], o)],
    readEdgeStockLedger: [{ since: 'time', at: 'text1', allowBad: 'bool' }, (e, o) => readEdgeStockLedger(`${e.dir}/state/${STOCK_LEDGER_FILE}`, o)],
    auditRelateStandards: [{ only: 'list', material: 'bool', materialOf: 'fun', onNote: 'fun', maxIds: 'count0' }, (e, o) => auditRelateStandards({ stores: e.deps.stores, domain: DOMAIN }, o)],
    projectAffected: [{ ledgers: 'obj', project: 'bool' }, (e, o) => projectAffected(e.deps, ['n1'], o)],
    projectNotes: [{ ledger: 'obj', notes: 'array', edges: 'array', onProgress: 'fun' }, (e, o) => projectNotes({ ...e.deps, stamp: '' }, ['n1'], o), 'o'],
    rebuildRelationIndex: [{ indexTopN: 'count0', graphProduced: 'bool' }, (e, o) => rebuildRelationIndex(e.deps.stores, { dir: `${e.dir}/relations`, ...o }), 'cfg', ['dir', 'nowIso', 'indexTopN', 'indexTitle', 'graphProduced']],
    ...Object.fromEntries(Object.entries(OPS).map(([op, [keys, args]]) => [op, [keys, (e, o) => NoteOps[op](e.deps, ...args, o)]])),
}

describe('unit-relate-strict-range', function() {

    before(() => {
        TMP = tmpRoot('relate-strict-range')
    })
    after(() => removeRoots([TMP]))

    // ══════════════════════════ 會讀寫資料之入口 ══════════════════════════
    describe('會讀寫資料之入口:任一鍵給了而無效即拋,先於任何讀寫(R1、R3、R5)', () => {

        for (const [name, [keys, call, optName = 'opt', allKeys]] of Object.entries(ENTRIES)) {
            it(`${name}:${Object.keys(keys).join('、')}`, async () => {
                const e = env()
                const before = await e.snap()
                for (const [k, kind] of Object.entries(keys)) {
                    const [values, desc] = BAD[kind]
                    for (const v of values) await rejectsClean(e, before, () => call(e, { [k]: v }), INVALID(`${optName}.${k}`, desc), `${name}.${k}=${show(v)}`)
                    if (kind === 'list') await rejectsClean(e, before, () => call(e, { [k]: ['n1', 5] }), INVALID(`${optName}.${k}[1]`, 'a non-empty string'), `${name}.${k}[1]`)
                }
                // 必填之設定物件(cfg 之輸出目錄)非物件者另有訊息
                if (optName !== 'cfg') for (const v of BAD_OPT) await rejectsClean(e, before, () => call(e, v), INVALID(optName, 'a readable object'), `${name}(${show(v)})`)
                await rejectsClean(e, before, () => call(e, { 'limits': 1 }), new RegExp(`${optName} 含不認得之鍵：limits（可用：${(allKeys ?? Object.keys(keys)).join('、')}）`), `${name} 不認得之鍵`)
            })
        }

        it('位置參數 ids(projectAffected、neighborsOf、projectNotes):非陣列或元素非非空字串即拋;未給與空陣列＝沒有要處理者,不讀集合', async () => {
            const e = env()
            const before = await e.snap()
            for (const [name, call] of Object.entries({ projectAffected: (v) => projectAffected(e.deps, v), neighborsOf: (v) => neighborsOf(e.deps.stores, v), projectNotes: (v) => projectNotes(e.deps, v, {}) })) {
                for (const v of BAD.list[0]) await rejectsClean(e, before, () => call(v), INVALID('ids', 'an array'), `${name}(${show(v)})`)
                for (const v of ['', null, 5]) await rejectsClean(e, before, () => call(['n1', v]), INVALID('ids[1]', 'a non-empty string'), name)
            }
            e.reads.length = 0
            for (const v of [undefined, null, []]) {
                assert.deepEqual(await projectAffected(e.deps, v), { ids: [], projected: null })
                assert.deepEqual(await neighborsOf(e.deps.stores, v), [])
            }
            assert.deepEqual([e.reads, await e.snap()], [[], before])
        })

        it('維運三件於 opt 未給 conflictCheck 時取設定:該開關或其上層給了而無效即拋,先於任何讀寫(R7);opt 給了者不讀設定', async () => {
            const e = env()
            const before = await e.snap()
            for (const op of ['restoreNote', 'restoreEdge', 'revertEdgeRevision']) {
                const [, args] = OPS[op]
                for (const v of BAD.bool[0]) await rejectsClean(e, before, () => NoteOps[op]({ ...e.deps, settings: withAt('relate.standards.conflictCheck.enabled', v) }, ...args), INVALID('settings.relate.standards.conflictCheck.enabled', 'a boolean'), `${op} ${show(v)}`)
                for (const at of ['relate', 'relate.standards', 'relate.standards.conflictCheck']) await rejectsClean(e, before, () => NoteOps[op]({ ...e.deps, settings: withAt(at, 'x') }, ...args), INVALID(`settings.${at}`, 'a readable object'), `${op} ${at}`)
            }
            const deps = { ...e.deps, settings: withAt('relate.standards.conflictCheck.enabled', 'x') }
            assert.equal((await NoteOps.restoreEdge(deps, 'e1', { conflictCheck: true })).found, false)
        })

        it('deletionStatusOf 之第三參數:edges 非陣列、不認得之鍵、非物件即拋;給了者以之計數而不讀邊庫', async () => {
            const e = env()
            const before = await e.snap()
            for (const v of BAD.array[0]) await rejectsClean(e, before, () => NoteOps.deletionStatusOf(e.deps, 'n1', { edges: v }), INVALID('o.edges', 'an array'), show(v))
            for (const v of BAD_OPT) await rejectsClean(e, before, () => NoteOps.deletionStatusOf(e.deps, 'n1', v), INVALID('o', 'a readable object'), show(v))
            await rejectsClean(e, before, () => NoteOps.deletionStatusOf(e.deps, 'n1', { edge: [] }), /o 含不認得之鍵：edge（可用：edges）/, '不認得之鍵')
            e.reads.length = 0
            assert.deepEqual([(await NoteOps.deletionStatusOf(e.deps, 'n1', { edges: [] })).edges, e.reads], [0, ['notes.get']])
            assert.equal((await NoteOps.deletionStatusOf(e.deps, 'n1', { edges: null })).edges, 1)
        })

        it('有效之值不誤擋:未給(undefined、null)照預設,整數收數字字串', async () => {
            const e = env()
            const n = async (o) => (await planEdgeStockFix(e.deps, o)).items.length
            assert.deepEqual([await n(undefined), await n(null), await n({}), await n({ stds: null, ids: null, limit: null, at: null }), await n({ limit: 1 }), await n({ limit: '1' })], [2, 2, 2, 2, 1, 1])
            const rs1 = async (o) => (await auditRelateStandards({ stores: e.deps.stores, domain: DOMAIN }, { only: ['RS3'], ...o })).standards.RS3.violations.length
            assert.deepEqual([await rs1({}), await rs1({ maxIds: null }), await rs1({ maxIds: '1' }), await rs1({ maxIds: 0 })], [2, 2, 1, 0])
            const r = await applyEdgeStockFix(e.deps, await planEdgeStockFix(e.deps, {}), { at: AT, ledgerFile: null, onEdgeFixed: null })
            assert.deepEqual([r.errors, r.counts], [[], { RS3: 2 }])
            const rb = await rollbackEdgeStockFix(e.deps, readEdgeStockLedger(r.ledgerFile, { at: AT, since: null, allowBad: null }), { acceptCurrent: null, onEdgeRolledBack: null })
            assert.deepEqual([rb.errors, rb.restored], [[], 2])
        })
    })

    // ══════════════════════════ 空陣列 ══════════════════════════
    describe('空陣列＝一項都不選(R4)', () => {

        it('存量預演之 ids 或 stds、符合度掃描之 only 為空陣列:不讀集合、不寫檔;交套用亦不改任何資料', async () => {
            const e = env()
            const before = await e.snap()
            const all = (await planEdgeStockFix(e.deps)).stds
            e.reads.length = 0
            for (const [o, stds] of [[{ ids: [] }, all], [{ stds: [] }, []], [{ ids: [], stds: ['RS3'], limit: 1 }, ['RS3']], [{ ids: ['x'], stds: [] }, []]]) {
                const p = await planEdgeStockFix(e.deps, { ...o, at: AT })
                assert.deepEqual([p.at, p.stds, p.items, p.unfixable, p.resolvable, p.counts], [AT, stds, [], [], [], { violations: {}, items: 0, unfixable: 0, resolvable: 0, fixes: {} }], show(o))
                const r = await applyEdgeStockFix(e.deps, p, { at: AT })
                assert.deepEqual([r.rows, r.affected, r.errors], [[], [], []])
            }
            assert.deepEqual(await auditRelateStandards({ stores: e.deps.stores, domain: DOMAIN }, { only: [] }), { counts: { edges: 0 }, standards: {} })
            assert.deepEqual([e.reads, await e.snap()], [[], before])
        })
    })

    // ══════════════════════════ 時刻 ══════════════════════════
    it('處置與回退之時刻(R7):時鐘回空值取現在;回其他非帶時差之時刻字串即拋,先於任何讀寫;opt.at 給了者不看時鐘', async () => {
        const e = env()
        const before = await e.snap()
        const calls = { planEdgeStockFix: (d, o) => planEdgeStockFix(d, { ids: [], ...o }), applyEdgeStockFix: (d, o) => applyEdgeStockFix(d, {}, o), rollbackEdgeStockFix: (d, o) => rollbackEdgeStockFix(d, [], o) }
        for (const [name, call] of Object.entries(calls)) {
            for (const v of ['2026-10-05', 5, {}, 'abc']) {
                const deps = { ...e.deps, clock: { ...CLOCK, iso8: () => v } }
                await rejectsClean(e, before, () => call(deps, {}), INVALID('deps.clock.iso8()', 'a time string with timezone: .*'), `${name} ${show(v)}`)
                assert.equal((await call(deps, { at: AT })).at, AT)
            }
            for (const clock of [undefined, {}, { iso8: () => undefined }, { iso8: () => null }, { iso8: () => '' }]) {
                const t0 = Date.now()
                const got = Date.parse((await call({ ...e.deps, clock }, {})).at)
                assert.ok(got >= t0 - 1 && got <= Date.now() + 1, name)
            }
        }
    })

    // ══════════════════════════ 純函數與小件 ══════════════════════════
    it('純函數與小件之範圍值:給了而無效即拋;未給照預設', () => {
        const CASES = [
            ['pickCandidates 之 limit', 'limit', 'count0', (v) => pickCandidates({ id: 'a' }, [], v), 'limit'],
            ['pickCandidates 之 exclude', 'exclude', 'set', (v) => pickCandidates({ id: 'a' }, [], 1, { exclude: v }), 'opt.exclude'],
            ['pickCandidates 之 keysOf', 'keysOf', 'fun', (v) => pickCandidates({ id: 'a' }, [], 1, { keysOf: v }), 'opt.keysOf'],
            ['createReverseIndex 之 K', 'K', 'count', (v) => createReverseIndex([], { keysOf: () => [], K: v }), 'o.K'],
            ['createReverseIndex 之 excludeOf', 'excludeOf', 'fun', (v) => createReverseIndex([], { keysOf: () => [], excludeOf: v }), 'o.excludeOf'],
            ['rotationCursorOf 之 K', 'K', 'count', (v) => rotationCursorOf({ next: 1 }, { K: v }), 'o.K'],
            ['rotationPageOf 之 K', 'K', 'count', (v) => rotationPageOf({ id: 'a' }, { K: v }), 'o.K'],
            ['pagesOf 之 size', 'size', 'count', (v) => pagesOf([], v), 'size'],
            ['stockQueueOf 之 quota', 'quota', 'count0', (v) => stockQueueOf({ edges: [], quota: v }), 'o.quota'],
            ['stockQueueOf 之 exclude', 'exclude', 'set', (v) => stockQueueOf({ edges: [], exclude: v }), 'o.exclude'],
            ['reviewQueueOf 之 quota', 'quota', 'count0', (v) => reviewQueueOf({ edges: [], quota: v }), 'o.quota'],
            ['reviewQueueOf 之 exclude', 'exclude', 'set', (v) => reviewQueueOf({ edges: [], exclude: v }), 'o.exclude'],
            ['pickRelationsOf 之 max', 'max', 'count0', (v) => pickRelationsOf([], { max: v }), 'o.max'],
            ['mwBuildEdges 之 maxRelationsPerNote', 'maxRelationsPerNote', 'count0', (v) => mwBuildEdges({ maxRelationsPerNote: v }), 'opt.maxRelationsPerNote'],
            ['mwRebuildRelationIndex 之 indexTopN', 'indexTopN', 'count0', (v) => mwRebuildRelationIndex({ indexTopN: v }), 'opt.indexTopN'],
            ['mwRebuildRelationIndex 之 graphProduced', 'graphProduced', 'bool', (v) => mwRebuildRelationIndex({ graphProduced: v }), 'opt.graphProduced'],
            ['createMaterialReader 之 useMaterial', 'useMaterial', 'bool', (v) => createMaterialReader({ noteById: new Map(), textOf: () => '', useMaterial: v }), 'o.useMaterial'],
            ['createMaterialReader 之 materialOf', 'materialOf', 'fun', (v) => createMaterialReader({ noteById: new Map(), textOf: () => '', materialOf: v }), 'o.materialOf'],
            ['createMaterialReader 之 onNote', 'onNote', 'fun', (v) => createMaterialReader({ noteById: new Map(), textOf: () => '', onNote: v }), 'o.onNote'],
            ['projectNote 之 manualDir', 'manualDir', 'path', (v) => projectNote({ file: 'x' }, [], () => '', { manualDir: v }), 'cfg.manualDir'],
        ]
        for (const [name, , kind, call, key] of CASES) {
            for (const v of BAD[kind][0]) assert.throws(() => call(v), INVALID(key, BAD[kind][1]), `${name}=${show(v)}`)
            for (const v of [undefined, null]) assert.doesNotThrow(() => call(v), `${name} 未給`)
        }
        assert.throws(() => projectNote({ file: 'x' }, [], () => '', { manualDirs: 'x' }), /cfg 含不認得之鍵：manualDirs（可用：rank、conflictType、manualDir、stamp）/)
    })

    it('純函數與小件之不認得之鍵(R5):鍵名打錯即拋並列可用鍵;非物件即拋;所列之可用鍵一個都不誤擋', () => {
        const byId = new Map()
        /** 函數 → [訊息中之名, 可用鍵, 呼叫, 必要之有效值] */
        const CASES = {
            pickCandidates: ['opt', ['exclude', 'keysOf'], (o) => pickCandidates({ id: 'a' }, [], 1, o)],
            pickRelationsOf: ['o', ['conflictType', 'max'], (o) => pickRelationsOf([], o)],
            createReverseIndex: ['o', ['keysOf', 'K', 'excludeOf'], (o) => createReverseIndex([], o)],
            rotationCursorOf: ['o', ['at', 'K', 'done'], (o) => rotationCursorOf({ next: 1 }, o)],
            rotationPageOf: ['o', ['scoresFor', 'byId', 'K', 'page', 'isNeighbor'], (o) => rotationPageOf({ id: 'a' }, o)],
            stockQueueOf: ['o', ['edges', 'conflictType', 'byId', 'checkOf', 'extracted', 'exclude', 'quota', 'typesVer', 'seenOf'], (o) => stockQueueOf(o), { edges: [] }],
            reviewQueueOf: ['o', ['edges', 'conflictType', 'byId', 'checkOf', 'extracted', 'exclude', 'quota', 'typesVer', 'seenOf'], (o) => reviewQueueOf(o), { edges: [] }],
            createMaterialReader: ['o', ['notes', 'noteById', 'useMaterial', 'materialOf', 'onNote', 'textOf'], (o) => createMaterialReader(o), { noteById: byId, textOf: () => '' }],
            mwBuildEdges: ['opt', ['maxRelationsPerNote'], (o) => mwBuildEdges(o)],
            mwRebuildRelationIndex: ['opt', ['indexTopN', 'indexTitle', 'graphProduced'], (o) => mwRebuildRelationIndex(o)],
            reevalChainOf: ['opt', RELATE_STAGE_OPT_KEYS, (o) => reevalChainOf(o)],
            relateRangeOf: ['opt', RELATE_STAGE_OPT_KEYS, (o) => relateRangeOf('relateRangeOf', ['rounds'], o, {})],
        }
        for (const [fn, [name, keys, call, base = {}]] of Object.entries(CASES)) {
            assert.throws(() => call({ ...base, limits: 1 }), (e) => e.message.endsWith(`${fn} 之 ${name} 含不認得之鍵：limits（可用：${keys.join('、')}）`), fn)
            for (const v of BAD_OPT) assert.throws(() => call(v), INVALID(name, 'a readable object'), `${fn}(${show(v)})`)
            assert.doesNotThrow(() => call({ ...Object.fromEntries(keys.map((k) => [k, undefined])), ...base }), `${fn} 之可用鍵`)
        }
    })

    it('maintainRelations 之 edgeReviewOn:非布林即拋(不當成關閉),先於讀寫', async () => {
        const e = env()
        const before = await e.snap()
        for (const v of BAD.bool[0]) await rejectsClean(e, before, () => maintainRelations({ edgeReviewOn: v, stores: e.deps.stores }), INVALID('o.edgeReviewOn', 'a boolean'), show(v))
        await rejectsClean(e, before, () => maintainRelations({ edgeReview: true, stores: e.deps.stores }), /maintainRelations 之 o 含不認得之鍵：edgeReview（可用：.*edgeReviewOn.*）/, '不認得之鍵')
    })

    // ══════════════════════════ 席位 ══════════════════════════
    describe('席位(R11、R12)', () => {

        /** 席位之無效值:給了而非一般物件(false、''、0 亦是給了) */
        const BAD_SEAT = ['x', 5, true, false, '', 0, [], () => {}, new Map()]
        const SEAT_PATHS = Object.keys(RELATE_SEAT_LABELS)
        const SEAT = (use) => ({ use })
        const NOT_OBJ = (at) => INVALID(`settings.${at}`, 'a readable object')

        it('席位給了而非物件:席位表、沿用、設定路徑、判定小組四者皆拋並指出該席位;關聯段於任何讀寫之前拋', async () => {
            const e = env()
            const before = await e.snap()
            assert.equal(SEAT_PATHS.length, 8)
            const BY_KEY = { 'relate': 'relate.ai', 'reverse': 'relate.reverse.ai', 'rotation': 'relate.reverse.ai', 'reeval.first': 'relate.reeval.ai.first', 'reeval.second': 'relate.reeval.ai.second', 'reeval.third': 'relate.reeval.ai.third' }
            const BY_SEGMENT = { forward: 'relate.ai', reverse: 'relate.reverse.ai', rotation: 'relate.reverse.ai' }
            for (const v of BAD_SEAT) {
                for (const at of SEAT_PATHS) {
                    const s = withAt(at, v)
                    for (const [name, fn] of Object.entries({ relateSeatsOf, relatePanelsOf })) assert.throws(() => fn(s), NOT_OBJ(at), `${name} ${at}=${show(v)}`)
                    await rejectsClean(e, before, () => stageRelate({ domain: DOMAIN }).run(bagCtx({ ...e.deps, settings: s, ai: null }, nullLogger)), NOT_OBJ(at), `stageRelate ${at}=${show(v)}`)
                }
                for (const [key, at] of Object.entries(BY_KEY)) assert.throws(() => relateSeatOf(withAt(at, v), key), NOT_OBJ(at), `relateSeatOf ${key}=${show(v)}`)
                for (const [seg, at] of Object.entries(BY_SEGMENT)) assert.throws(() => relateSeatPathOf(withAt(at, v), seg), NOT_OBJ(at), `relateSeatPathOf ${seg}=${show(v)}`)
                // 沿用他席者:所沿用之席位給錯亦拋
                for (const key of ['reverse', 'rotation', 'reeval.first', 'reeval.second']) assert.throws(() => relateSeatOf(withAt('relate.ai', v), key), NOT_OBJ('relate.ai'), `${key} 沿用 relate.ai=${show(v)}`)
                assert.throws(() => relateSeatPathOf(withAt('relate.ai', v), 'reverse'), NOT_OBJ('relate.ai'))
                // 他席皆已設(不沿用 relate.ai)者,判定小組仍以之為提案席
                const own = withAt('relate.ai', v)
                Object.assign(own.relate.reeval.ai, { first: SEAT('p'), second: SEAT('q') })
                own.relate.reverse.ai = SEAT('r')
                assert.throws(() => relatePanelsOf(own), NOT_OBJ('relate.ai'), `提案席 relate.ai=${show(v)}`)
            }
        })

        it('席位未給(undefined、null)照沿用,有效者照列', () => {
            for (const none of [undefined, null]) {
                const s = withAt('relate.reverse.ai', none)
                assert.equal(relateSeatOf(s, 'reverse'), s.relate.ai)
                assert.equal(relateSeatPathOf(s, 'reverse'), 'relate.ai')
                assert.equal(relateSeatOf(withAt('relate.reeval.ai.third', none), 'reeval.third'), null)
                assert.equal(relateSeatOf(withAt('relate.ai', none), 'relate'), null)
            }
            for (const at of SEAT_PATHS) assert.deepEqual(relateSeatsOf(withAt(at, SEAT('p')))[at], SEAT('p'), at)
            assert.equal(relatePanelsOf({ relate: {} }).length, 2)
        })

        /** 可單獨呼叫之段 → [函數, 開啟之設定, 所用之席位, 保留時間於訊息中之名] */
        const SEGMENTS = {
            runReevalSegment: [runReevalSegment, ['relate.reeval.perRun', 1], ['relate.reeval.ai.first', 'relate.reeval.ai.second', 'relate.reeval.ai.third'], '關聯重評段之 reserveMs'],
            runConflictCheckSegment: [runConflictCheckSegment, ['relate.standards.conflictCheck.enabled', true], ['relate.standards.ai.first', 'relate.standards.ai.second', 'relate.standards.ai.third'], '衝突核對段之 reserveMs'],
            runEdgeReviewSegment: [runEdgeReviewSegment, ['relate.standards.edgeReview.enabled', true], ['relate.standards.ai.first', 'relate.standards.ai.second', 'relate.standards.ai.third'], '既有邊覆核段之 reserveMs'],
        }
        const segSettings = ([on, v], over = {}) => {
            const s = structuredClone(resolveRelateSettings({}))
            const put = (at, x) => {
                const path = at.split('.')
                path.slice(0, -1).reduce((o, k) => o[k], s)[path.at(-1)] = x
            }
            put(on, v)
            for (const [at, x] of Object.entries({ 'relate.standards.ai.first': SEAT('p1'), 'relate.standards.ai.second': SEAT('p2'), ...over })) put(at, x)
            return s
        }
        const segCall = (e, fn, { settings, opt = {}, deps = {} }) => {
            const d = { ...e.deps, ...deps, settings }
            const rt = { adj: buildAdjacency([]), byId: new Map(), ledgers: openRelateLedgers(`${e.dir}/seg`), conflictType: DOMAIN.conflictType, mutex: createMutex(), rank: typeRankOf(DOMAIN), isExtracted: () => false, touchesExtracted: () => false, createdThisRun: new Set(), pendingConflicts: [] }
            return fn({ ctx: bagCtx(d, nullLogger), rt, domain: DOMAIN, settings, ai: null, allNotes: [], log: nullLogger, opt })
        }

        for (const [name, [fn, on, seats, label]] of Object.entries(SEGMENTS)) {
            it(`${name}:席位與保留時間(opt 或依賴)給了而無效即拋,先於任何讀寫;不認得之鍵亦同`, async () => {
                const e = env()
                await e.base.holds.replace({ id: 'h1', object: 'edge', oid: 'gone', std: { runReevalSegment: 'RS5', runConflictCheckSegment: 'RS4', runEdgeReviewSegment: 'RS6' }[name], status: 'open', owner: 'pipeline', reason: '待判', next: '重評', since: T0, at: T0, deadline: '', tries: 0, ctx: { version: 'v' } })
                openRelateLedgers(`${e.dir}/seg`)
                const before = await e.snap()
                for (const at of [...seats, 'relate.ai']) {
                    if (at === 'relate.ai' && name !== 'runReevalSegment') continue
                    for (const v of BAD_SEAT) await rejectsClean(e, before, () => segCall(e, fn, { settings: segSettings(on, { [at]: v }) }), NOT_OBJ(at), `${at}=${show(v)}`)
                }
                for (const v of [-1, NaN, 'x', true, {}, () => -5, () => 'x']) {
                    for (const at of ['opt', 'deps']) await rejectsClean(e, before, () => segCall(e, fn, { settings: segSettings(on), [at]: { reserveMs: v } }), new RegExp(`invalid ${label}( function result)?: must be a non-negative number`), `${at}.reserveMs=${show(v)}`)
                }
                await rejectsClean(e, before, () => segCall(e, fn, { settings: segSettings(on), opt: { round: 1 } }), new RegExp(`${name} 之 opt 含不認得之鍵：round（可用：`), '不認得之鍵')
                // 全數有效者照常進行:過時之待判結案
                await segCall(e, fn, { settings: segSettings(on), opt: { reserveMs: 0 } })
                assert.equal((await e.base.holds.get('h1')).status, 'resolved')
            })
        }
    })

    // ══════════════════════════ 子階段之 opt 與設定 ══════════════════════════
    describe('子階段之 opt 與設定(R6、R8)', () => {

        /** relate 子階段由 opt 可給之範圍鍵 → 種類 */
        const OPT_KINDS = {
            candidatesPerTarget: 'count',
            batchSize: 'count',
            parallel: 'count',
            rounds: 'count0',
            reversePerRun: 'count0',
            rotationPerRun: 'count0',
            reevalPerRun: 'count0',
            conflictCheck: 'bool',
            conflictCheckPerRun: 'count0',
            edgeReview: 'bool',
            edgeReviewPerRun: 'count0',
        }
        /** 設定之路徑 → 種類 */
        const SETTING_KINDS = {
            'relate.candidatesPerNote': 'count',
            'relate.notesPerCall': 'count',
            'ai.parallel': 'count',
            'relate.rounds': 'count0',
            'relate.reverse.perRun': 'count0',
            'relate.rotation.perRun': 'count0',
            'relate.reeval.perRun': 'count0',
            'relate.reeval.pagesPerRun': 'count',
            'relate.reeval.pageSize': 'count',
            'relate.reeval.apply': 'apply',
            'relate.reeval.maxTries': 'count',
            'relate.reeval.guard': 'count',
            'relate.standards.conflictCheck.enabled': 'bool',
            'relate.standards.conflictCheck.perRun': 'count0',
            'relate.standards.conflictCheck.pageSize': 'count',
            'relate.standards.conflictCheck.maxTries': 'count',
            'relate.standards.edgeReview.enabled': 'bool',
            'relate.standards.edgeReview.perRun': 'count0',
            'relate.standards.edgeReview.pageSize': 'count',
            'relate.standards.edgeReview.maxTries': 'count',
        }
        const runOf = (e, opt, settings) => stageRelate({ domain: DOMAIN, ...opt }).run(bagCtx({ ...e.deps, settings, ai: null }, nullLogger))

        it('兩表涵蓋全部範圍鍵', () => {
            assert.equal(Object.keys(SETTING_KINDS).length, RELATE_RANGE_KEYS.length)
            assert.deepEqual(Object.keys(OPT_KINDS).filter((k) => !RELATE_STAGE_OPT_KEYS.includes(k)), [])
            const own = RELATE_RANGE_KEYS.filter((k) => RELATE_STAGE_OPT_KEYS.includes(k))
            assert.deepEqual(own.toSorted(), Object.keys(OPT_KINDS).toSorted())
        })

        it('stageRelate 之 opt:各鍵給了而無效 → 建構時即拋(opt 或物件之平鋪鍵、opt.relate 同一判準)', () => {
            for (const [k, kind] of Object.entries({ ...OPT_KINDS, enabled: 'bool', maxRelationsPerNote: 'count0', callAI: 'fun', chain: 'array' })) {
                for (const v of BAD[kind][0]) {
                    const re = INVALID(`opt.${k}`, BAD[kind][1])
                    assert.throws(() => stageRelate({ [k]: v }), re, `${k}=${show(v)}`)
                    assert.throws(() => createRelateObject({ [k]: v }), re, `平鋪 ${k}=${show(v)}`)
                    assert.throws(() => createRelateObject({ relate: { [k]: v } }), re, `relate.${k}=${show(v)}`)
                }
            }
            // 保留時間(非負數或函數;訊息取抓取套件之 reserveMsOf)同為建構時驗,不等到開工
            for (const v of [-1, NaN, 'x', true, {}]) for (const make of [() => stageRelate({ reserveMs: v }), () => createRelateObject({ reserveMs: v })]) assert.throws(make, /invalid 關聯正向段之 reserveMs: must be a non-negative number/, `reserveMs=${show(v)}`)
        })

        it('設定:各鍵給了而無效 → 開工前拋(選配段未啟用者亦然),先於任何讀寫;opt 給了者不讀該鍵之設定', async () => {
            const e = env()
            const before = await e.snap()
            for (const [at, kind] of Object.entries(SETTING_KINDS)) {
                for (const v of BAD[kind][0]) await rejectsClean(e, before, () => runOf(e, {}, withAt(at, v)), INVALID(`settings.${at}`, BAD[kind][1]), `${at}=${show(v)}`)
            }
            assert.deepEqual(relateRangeOf('f', ['rounds', 'parallel'], { rounds: '0', parallel: 2 }, { relate: { rounds: 'x' }, ai: { parallel: 'x' } }), { rounds: 0, parallel: 2 })
        })

        it('設定路徑上任一節給了而非物件 → 拋並指出該節;席位所在之節、啟動期之表列亦同', async () => {
            const e = env()
            const before = await e.snap()
            for (const at of ['relate', 'ai', 'relate.reverse', 'relate.rotation', 'relate.reeval', 'relate.reeval.ai', 'relate.standards', 'relate.standards.ai', 'relate.standards.conflictCheck', 'relate.standards.edgeReview']) {
                for (const v of ['x', 5, true, []]) await rejectsClean(e, before, () => runOf(e, {}, withAt(at, v)), INVALID(`settings.${at}`, 'a readable object'), `${at}=${show(v)}`)
            }
            for (const fn of [(s) => relateSeatsOf(s), (s) => relateSeatOf(s, 'reeval.first'), (s) => relateFeatureProblems(s)]) assert.throws(() => fn({ relate: { reeval: 'x' } }), INVALID('settings.relate.reeval', 'a readable object'))
            assert.throws(() => relatePanelsOf({ relate: 5 }), INVALID('settings.relate', 'a readable object'))
            assert.throws(() => relateSeatPathOf({ relate: { reverse: 'x' } }, 'reverse'), INVALID('settings.relate.reverse', 'a readable object'))
            // 功能表(啟動期與各段之檢核共用)之開關:給錯者不得當成未開啟而略過其必填席位之檢核
            for (const k of ['conflictCheck', 'edgeReview']) {
                for (const v of BAD.bool[0]) assert.throws(() => relateFeatureProblems({ relate: { standards: { [k]: { enabled: v } } } }), INVALID(`settings.relate.standards.${k}.enabled`, 'a boolean'), `${k}.enabled=${show(v)}`)
                assert.throws(() => relateFeatureProblems({ relate: { standards: { [k]: 'x' } } }), INVALID(`settings.relate.standards.${k}`, 'a readable object'), k)
            }
            for (const v of BAD_OPT) assert.throws(() => resolveRelateSettings(v), INVALID('settings', 'a readable object'))
        })

        it('投影與總覽子階段:opt 之鍵、開關、鏈與設定之 graphProduced', async () => {
            const e = env()
            const before = await e.snap()
            for (const v of BAD.bool[0]) {
                for (const stage of [stageRelateProject, stageRelationIndex]) assert.throws(() => stage({ enabled: v }), INVALID('opt.enabled', 'a boolean'))
                assert.throws(() => stageRelationIndex({ graphProduced: v }), INVALID('opt.graphProduced', 'a boolean'))
                await rejectsClean(e, before, () => stageRelationIndex().run(bagCtx({ ...e.deps, settings: withAt('relate.graphProduced', v) }, nullLogger)), INVALID('settings.relate.graphProduced', 'a boolean'), show(v))
            }
            for (const v of BAD.count0[0]) assert.throws(() => stageRelationIndex({ indexTopN: v }), INVALID('opt.indexTopN', 'a non-negative integer'))
            for (const v of BAD.array[0]) for (const stage of [stageRelateProject, stageRelationIndex]) assert.throws(() => stage({ chain: v }), INVALID('opt.chain', 'an array'))
        })

        it('不認得之鍵與非物件之 opt:三個子階段與關聯物件(含各子階段之 opt)即拋,訊息列可用鍵', () => {
            for (const make of [stageRelate, stageRelateProject, stageRelationIndex, createRelateObject]) {
                for (const v of BAD_OPT) assert.throws(() => make(v), INVALID('opt', 'a readable object'), show(v))
                assert.throws(() => make({ round: 1 }), /opt 含不認得之鍵：round（可用：.*）/)
            }
            // 關聯物件列的是自己的鍵(含整組重排與各子階段),不是 relate 子階段的
            assert.throws(() => createRelateObject({ round: 1 }), /createRelateObject 之 opt 含不認得之鍵：round（可用：.*stages.*relationIndex.*rounds.*）/)
        })

        it('關聯物件之巢狀節(R10):四節同一判準——非一般物件(含有原型者)即拋;只收該子階段之鍵,物件層之鍵(stages 等)與打錯者即拋;給了 stages 者照驗', () => {
            const NESTED = { relate: RELATE_STAGE_OPT_KEYS, reeval: ['tap', 'chain'], project: PROJECT_STAGE_OPT_KEYS, relationIndex: INDEX_STAGE_OPT_KEYS }
            const OBJECT_LEVEL = ['stages', 'relate', 'reeval', 'project', 'relationIndex']
            const stages = [{ name: 's', run: async () => ({}) }]
            for (const [k, keys] of Object.entries(NESTED)) {
                for (const base of [{}, { stages }]) {
                    for (const v of [...BAD_OPT, false, '', Object.create({ rounds: -1 }), Object.create({})]) assert.throws(() => createRelateObject({ ...base, [k]: v }), INVALID(`opt.${k}`, 'a readable object'), `${k}=${show(v)}`)
                    for (const bad of ['round', ...OBJECT_LEVEL]) {
                        assert.throws(() => createRelateObject({ ...base, [k]: { [bad]: undefined } }), (e) => e.message.endsWith(`createRelateObject 之 opt.${k} 含不認得之鍵：${bad}（可用：${keys.join('、')}）`), `${k}.${bad}`)
                    }
                    for (const v of [undefined, null, {}, Object.create(null), Object.fromEntries(keys.map((x) => [x, undefined]))]) assert.doesNotThrow(() => createRelateObject({ ...base, [k]: v }), `${k} ${show(v)}`)
                }
            }
        })

        it('合法之鍵一個都不誤擋:relate 子階段之全部可用鍵經子階段、平鋪、opt.relate 三處皆可給(R9)', () => {
            const VALID = {
                name: 'x',
                onError: 'stop',
                when: () => true,
                enabled: true,
                timeoutMs: 5,
                always: true,
                chain: [],
                tap: null,
                reevalChain: [],
                reevalTap: null,
                domain: DOMAIN,
                callAI: async () => null,
                maxRelationsPerNote: 3,
                reserveMs: 0,
                ...Object.fromEntries(Object.entries(OPT_KINDS).map(([k, kind]) => [k, kind === 'bool' ? true : 2])),
            }
            assert.deepEqual(Object.keys(VALID).toSorted(), [...RELATE_STAGE_OPT_KEYS].toSorted())
            for (const [k, v] of Object.entries(VALID)) {
                for (const o of [{ [k]: v }, { [k]: null }]) {
                    assert.doesNotThrow(() => stageRelate(o), k)
                    assert.doesNotThrow(() => createRelateObject(o), `平鋪 ${k}`)
                    assert.doesNotThrow(() => createRelateObject({ relate: o }), `relate.${k}`)
                }
            }
        })

        it('給了 chain 或 stages(自組)者:其餘選項仍於建構時驗;有效而不起作用者不拋(R8)', () => {
            assert.throws(() => stageRelate({ chain: [], maxRelationsPerNote: -1 }), INVALID('opt.maxRelationsPerNote', 'a non-negative integer'))
            assert.throws(() => stageRelationIndex({ chain: [], indexTopN: -1 }), INVALID('opt.indexTopN', 'a non-negative integer'))
            const stages = [{ name: 's', run: async () => ({}) }]
            assert.throws(() => createRelateObject({ stages, rounds: -1 }), INVALID('opt.rounds', 'a non-negative integer'))
            assert.doesNotThrow(() => createRelateObject({ stages, rounds: 1, project: { chain: [], tap: null } }))
            for (const v of ['x', 5, {}, false, []]) assert.throws(() => createRelateObject({ stages: v }), /stages/, show(v))
        })
    })
})
