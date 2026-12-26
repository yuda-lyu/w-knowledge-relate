// unit-relate-time-params.test.mjs — 接受時刻字串之公開參數與設定須帶時差(YYYY-MM-DDTHH:mm:ss[.sss] 加 Z 或 ±hh:mm;判準＝抓取套件之 msOfTimeTZ)
// 規格(README〈時刻字串須帶時差〉):
//   ①存量處置套用(applyEdgeStockFix)之處置時刻(opt.at;未給取 deps.clock.iso8())給了而不合即拋,任何讀寫之前——不改寫任何資料;
//     期限超出年份 0000～9999 亦於寫入前拋;未給(undefined／null／空字串)取時鐘;值只取一次
//   ②讀處置帳(readEdgeStockLedger)之 opt.since 不合即拋;以時刻比較
//   ③登錄衝突核對待判之維運件(restoreNote 非預演、restoreEdge／revertEdgeRevision 之 apply)之 deps.clock.iso8() 不合即拋,任何寫入之前;預演不受影響;
//     還原閘之時鐘不合而須登錄筆記待判者亦在寫 md 之前拋
//   ④維護段(maintainRelations)交覆核時(edgeReviewOn 且有 holds)之 o.nowIso 不合即拋,任何改寫之前;不交覆核者不解讀
//   ⑤選件(edgesByProvenance)之 since／until 不合即拒;已存 produced.at 不帶時差者有時刻條件時不符、排序殿後
//   ⑥設定 relate.standards.edgeReview.deadline:''、曆日 YYYY-MM-DD 或帶時差之時刻
//   ⑦自訂時鐘之 iso8() 不帶時差即建構期拋(抓取套件)
//   ⑧同一組輸入於不同主機時區得同一結果
// 執行:自套件根 node <mocha> test/unit-relate-time-params.test.mjs(暫存 test/_tmp/relate-time-params-<pid>,測完即刪;不連網、不呼叫 AI)

import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { memStore, genClockTZ, silentLog, FIXED_CLOCK, removeRoots, STOCK_LEDGER_FILE } from './tools/captureForTest.mjs'
import { PKG_ROOT, tmpRoot } from './tools/relateTestKit.mjs'
import { createNoteRestoreGate, resolveSummarizeVocab, writeMd } from './tools/summarizeForTest.mjs'
import { holdKey } from '../src/core/capturePackage.mjs'
import { resolveRelateSettings } from '../src/core/relateSettings.mjs'
import { createKnowledgeRelate } from '../src/createKnowledgeRelate.mjs'
import { createRelateDomain } from '../src/domain/relateDomain.mjs'
import { makeEdge, edgeId } from '../src/stores/edgeStore.mjs'
import { openRelateLedgers, appendAudit, LEDGER_FILES } from '../src/stores/relateLedgers.mjs'
import { retireEdge } from '../src/stores/edgeRetire.mjs'
import { relateHoldDeadlineOf } from '../src/stores/relateHolds.mjs'
import { RS4 } from '../src/stores/conflictCheckPolicy.mjs'
import { RS6 } from '../src/stores/edgeReviewPolicy.mjs'
import { queueConflictCheck, queueEdgeReview, queueConflictProposal } from '../src/standards/edgeQueue.mjs'
import { planEdgeStockFix, applyEdgeStockFix, readEdgeStockLedger } from '../src/standards/stockFix.mjs'
import { maintainRelations } from '../src/stages/relateMaintain.mjs'
import { deleteNote, restoreNote, restoreEdge, revertEdgeRevision } from '../src/ops/noteOps.mjs'
import { edgesByProvenance } from '../src/ops/provenanceOps.mjs'

let TMP = ''
let seq = 0
const good = genClockTZ('Asia/Taipei')
const DOMAIN = createRelateDomain({})
const C = DOMAIN.conflictType
const T = '互補搭配'
const T0 = '2026-10-01T00:00:00+08:00'
const AT = '2026-10-08T04:00:00+08:00'
const BAD_AT = ['2026-10-08T04:00:00', '2026-10-08', '2026-10-08 04:00:00+08:00', '2026-10-08T04:00:00+0800', '2026-02-30T00:00:00Z', 'T1', 123, {}]
const TZ_MSG = 'must be a time string with timezone: YYYY-MM-DDTHH:mm:ss[.sss] followed by Z or ±hh:mm'
const nextDir = () => `${TMP}/e${++seq}`
const clockOf = (iso) => ({ ...good, iso8: () => iso })

/** 資料夾內全部檔(相對路徑 → 內容) */
function filesOf(dir) {
    if (!fs.existsSync(dir)) return {}
    return Object.fromEntries(fs.readdirSync(dir, { recursive: true, withFileTypes: true })
        .filter((d) => d.isFile())
        .map((d) => path.join(d.parentPath, d.name))
        .sort()
        .map((f) => [path.relative(dir, f).replace(/\\/g, '/'), fs.readFileSync(f, 'utf8')]))
}

/** 一個環境之全部資料(各集合之記錄＋資料夾內全部檔);「不改寫任何資料」以前後之此值相等判定 */
async function snapshotOf(e) {
    const stores = {}
    for (const [k, s] of Object.entries(e.deps.stores)) stores[k] = await s.select()
    return JSON.parse(JSON.stringify({ stores, files: filesOf(e.dir) }))
}

/** 存量環境:eA(RS3:簡體理由,套用即改寫邊)、eB(RS2 非衝突 → RS6 待判)、eE(RS2 衝突型 → RS4 待判) */
function stockEnv(clock = good) {
    const dir = nextDir()
    const mkNote = (id) => {
        const file = `${dir}/notes/${id}.md`
        writeMd(file, { title: `標題${id}`, slug: id }, `# 標題${id}\n\n## 一句話重點\n\n${id}\n\n## 核心知識\n\n- 軌道之量測方法\n`)
        return { id, title: `標題${id}`, concepts: ['軌道'], category: 'c', file, createdAt: T0, relatedAt: T0 }
    }
    const E = (from, to, type, reason) => makeEdge({ from, to, type, reason, nowIso: T0 })
    const g = { eA: E('n1', 'n2', T, '两篇都讨论轨道之量测方法'), eB: E('n2', 'n3', T, 'placeholder'), eE: E('n5', 'n6', C, '同上') }
    const stores = { notes: memStore(['n1', 'n2', 'n3', 'n5', 'n6'].map(mkNote)), relations: memStore(Object.values(g)), holds: memStore([]), checks: memStore([]) }
    return { dir, g, deps: { stores, dirs: { state: `${dir}/state` }, clock, domain: DOMAIN } }
}

/** 維運環境:筆記 a、b、c 與邊 a–b(衝突)、b–c(互補搭配) */
function opsEnv() {
    const dir = nextDir()
    const mkNote = (id) => {
        const file = `${dir}/notes/${id}.md`
        writeMd(file, { title: `標題${id}`, slug: id }, `# 標題${id}\n\n## 一句話重點\n\n${id}\n\n## 核心知識\n\n- k\n`)
        return { id, title: `標題${id}`, concepts: ['p'], category: 'c', createdAt: '2026-01-01', relatedAt: '2026-01-02', file }
    }
    const stores = {
        notes: memStore(['a', 'b', 'c'].map(mkNote)),
        relations: memStore([
            makeEdge({ from: 'a', to: 'b', type: C, reason: '甲說動量有效、乙說扣成本後無效', nowIso: T0 }),
            makeEdge({ from: 'b', to: 'c', type: T, reason: 'b 與 c 共用同一組成交量指標', nowIso: T0 }),
        ]),
        holds: memStore([]),
        checks: memStore([]),
    }
    return { dir, deps: { stores, dirs: { state: `${dir}/state` }, clock: good, log: silentLog, domain: DOMAIN } }
}

describe('unit-relate-time-params', function() {

    before(() => {
        TMP = tmpRoot('relate-time-params')
    })
    after(() => removeRoots([TMP]))

    describe('存量處置套用之處置時刻(①)', function() {

        it('省略偏移等不合之 opt.at → 拋 invalid opt.at(不回顯值),任何資料不改寫(邊、待判、檢核、筆記、狀態資料夾與處置帳皆不變)', async () => {
            const e = stockEnv()
            const plan = await planEdgeStockFix(e.deps, {})
            assert.deepEqual(plan.items.map((x) => x.object).sort(), ['edge', 'edge-review', 'edge-review'], '夾具之計畫含改寫邊與登錄待判')
            const before = await snapshotOf(e)
            for (const at of BAD_AT) {
                await assert.rejects(() => applyEdgeStockFix(e.deps, plan, { at }), { message: `invalid opt.at: ${TZ_MSG}` }, `at=${String(at)}`)
                assert.deepEqual(await snapshotOf(e), before, `at=${String(at)} 後資料不變`)
            }
            assert.equal(fs.existsSync(`${e.dir}/state`), false, '狀態資料夾未建(帳未寫)')
        })

        it('opt.at 未給而 deps.clock.iso8() 不帶時差 → 預演與套用皆拋 invalid deps.clock.iso8(),任何資料不改寫', async () => {
            for (const iso of ['2026-10-08T04:00:00', '2026-10-08', 'T1']) {
                const e = stockEnv(clockOf(iso))
                const plan = await planEdgeStockFix({ ...e.deps, clock: good }, {})
                const before = await snapshotOf(e)
                await assert.rejects(() => planEdgeStockFix(e.deps, {}), { message: `invalid deps.clock.iso8(): ${TZ_MSG}` }, iso)
                await assert.rejects(() => applyEdgeStockFix(e.deps, plan), { message: `invalid deps.clock.iso8(): ${TZ_MSG}` }, iso)
                assert.deepEqual(await snapshotOf(e), before, iso)
            }
        })

        it('時鐘回空值(\'\'、null、undefined)＝未給:取現在(抓取套件之 stockAtOf),照常套用', async () => {
            for (const iso of ['', null, undefined]) {
                const e = stockEnv(clockOf(iso))
                const r = await applyEdgeStockFix(e.deps, await planEdgeStockFix({ ...e.deps, clock: good }, {}))
                assert.deepEqual([r.errors, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(r.at)], [[], true], String(iso))
            }
        })

        it('期限超出年份 0000～9999(起點帶時差)→ 寫入前拋,任何資料不改寫', async () => {
            const e = stockEnv()
            const plan = await planEdgeStockFix(e.deps, {})
            const before = await snapshotOf(e)
            await assert.rejects(() => applyEdgeStockFix(e.deps, plan, { at: '9999-12-15T00:00:00Z' }), /invalid days: must keep the deadline within years 0000-9999/)
            assert.deepEqual(await snapshotOf(e), before)
        })

        it('帶時差之各寫法照收(Z、毫秒、±hh:mm);帳列與待判之時刻＝給定值,期限依之', async () => {
            for (const at of ['2026-10-08T04:00:00Z', '2026-10-08T04:00:00.250+08:00', '2026-10-07T16:00:00-04:00']) {
                const e = stockEnv()
                const r = await applyEdgeStockFix(e.deps, await planEdgeStockFix(e.deps, {}), { at })
                assert.deepEqual([r.errors, r.at, [...new Set(r.rows.map((x) => x.at))]], [[], at, [at]], at)
                const h = await e.deps.stores.holds.get(holdKey(RS6.objectEdge, e.g.eB.id, RS6.std))
                assert.deepEqual([h.since, h.deadline], [at, relateHoldDeadlineOf(at)], at)
            }
        })

        it('opt.at 未給(undefined、null、空字串)取時鐘;時鐘只取一次、驗的值即寫入的值', async () => {
            for (const at of [undefined, null, '']) {
                let n = 0
                const e = stockEnv({ ...good, iso8: () => (++n === 1 ? AT : '2026-10-08T04:00:00') })
                const plan = await planEdgeStockFix({ ...e.deps, clock: good }, {})
                const r = await applyEdgeStockFix(e.deps, plan, { at })
                assert.deepEqual([r.errors, r.at, n], [[], AT, 1], `at=${String(at)}`)
            }
        })

        it('opt.at 只讀一次(驗的值即寫入的值)', async () => {
            const e = stockEnv()
            const plan = await planEdgeStockFix(e.deps, {})
            let n = 0
            const opt = Object.defineProperty({}, 'at', { enumerable: true, get: () => (++n === 1 ? AT : '2026-10-08T04:00:00') })
            const r = await applyEdgeStockFix(e.deps, plan, opt)
            assert.deepEqual([r.errors, r.at, n], [[], AT, 1])
        })
    })

    describe('讀處置帳之 since(②)', function() {

        it('不帶時差之 since 即拋;帶時差者以時刻比較(跨偏移);未給(空字串)不篩', () => {
            const dir = nextDir()
            fs.mkdirSync(dir, { recursive: true })
            const f = `${dir}/${STOCK_LEDGER_FILE}`
            const row = (id, at) => ({ at, object: 'edge', id, stds: ['RS3'], changes: [], before: { edge: { id } } })
            fs.writeFileSync(f, `${[row('e1', '2026-10-01T00:00:00+08:00'), row('e2', '2026-10-02T00:00:00+08:00')].map((x) => JSON.stringify(x)).join('\n')}\n`, 'utf8')
            const ids = (o) => readEdgeStockLedger(f, o).map((x) => x.id)
            for (const since of ['2026-10-02', '2026-10-02T00:00:00', 't2']) {
                assert.throws(() => readEdgeStockLedger(f, { since }), { message: `invalid opt.since: ${TZ_MSG}` }, since)
            }
            assert.deepEqual(ids({ since: '2026-10-01T16:00:00Z' }), ['e2'], '16:00Z＝10-02 00:00+08:00(含端點)')
            assert.deepEqual(ids({ since: '2026-10-01T16:00:00.001Z' }), [])
            assert.deepEqual(ids({ since: '' }), ['e1', 'e2'])
        })
    })

    describe('登錄衝突核對待判之維運件之時鐘(③)', function() {

        it('restoreNote:時鐘不帶時差 → 寫入前拋,記錄、md、邊、墓碑、封存皆不動;預演不受影響', async () => {
            const e = opsEnv()
            await deleteNote(e.deps, 'a', { reason: '測試刪除', project: false })
            const bad = { ...e.deps, clock: clockOf('2026-01-05T00:00:00') }
            const before = await snapshotOf(e)
            await assert.rejects(() => restoreNote(bad, 'a', { project: false }), { message: `invalid deps.clock.iso8(): ${TZ_MSG}` })
            assert.deepEqual(await snapshotOf(e), before)
            assert.equal((await restoreNote(bad, 'a', { dryRun: true })).edgesRestored, 1, '預演照舊')
            assert.equal((await restoreNote(e.deps, 'a', { project: false })).rs4Queued, 1, '帶時差之時鐘:帶回之衝突邊登錄 RS4 待判')
        })

        it('restoreNote:還原閘之時鐘不帶時差而須登錄筆記待判(withHolds)→ 拋,且先於寫 md(md 不重建、記錄不放回、待判不寫)', async () => {
            const e = opsEnv()
            const VOC = resolveSummarizeVocab({ categories: ['c', '其他'], claimTypes: ['實證研究'], evidenceLevels: ['高', '中', '低'] })
            const file = `${e.dir}/notes/h.md`
            writeMd(file, { title: '標題h', slug: 'h', concepts: ['動量', '風險'], claim_type: '實證研究', evidence_level: '中' }, '# 標題h\n\n## 一句話重點\n\n動量之重點\n\n## 品質與證據標注\n\n- 內容類型：實證研究\n- 證據等級：中\n\n## 核心知識\n\n\n')
            await e.deps.stores.notes.insertNew([{ id: 'h', title: '標題h', concepts: ['動量', '風險'], summary: '動量之重點', category: 'c', createdAt: '2026-01-01', relatedAt: '2026-01-02', file }])
            await deleteNote(e.deps, 'h', { reason: '測試刪除', project: false })
            const noteGate = createNoteRestoreGate({ stores: e.deps.stores, vocab: VOC, clock: clockOf('2026-01-05T00:00:00') })
            const before = await snapshotOf(e)
            await assert.rejects(() => restoreNote({ ...e.deps, noteGate }, 'h', { project: false, withHolds: true }), RangeError)
            const after = await snapshotOf(e)
            assert.deepEqual([fs.existsSync(file), after.stores.notes, after.stores.holds, after.stores.relations], [false, before.stores.notes, before.stores.holds, before.stores.relations])
            assert.deepEqual(after.files, before.files, '帳與封存亦不動')
        })

        it('restoreEdge apply:時鐘不帶時差 → 寫入前拋,邊、待判、稽核皆不動;預演不受影響', async () => {
            const e = opsEnv()
            const id = edgeId('a', 'b')
            const edge = await e.deps.stores.relations.get(id)
            await retireEdge({ relations: e.deps.stores.relations, ledgers: openRelateLedgers(e.deps.dirs.state), stateDir: e.deps.dirs.state }, edge, { reason: 'prune-dangling', at: T0, conflictTypes: DOMAIN.conflictTypeNames })
            const bad = { ...e.deps, clock: clockOf('2026-01-05T00:00:00') }
            const before = await snapshotOf(e)
            await assert.rejects(() => restoreEdge(bad, id, { apply: true }), { message: `invalid deps.clock.iso8(): ${TZ_MSG}` })
            await assert.rejects(() => restoreEdge({ ...e.deps, clock: clockOf('9999-12-15T00:00:00Z') }, id, { apply: true }), /invalid days/, '期限超出年份亦於寫入前')
            assert.deepEqual(await snapshotOf(e), before)
            assert.equal((await restoreEdge(bad, id)).restorable, true, '預演照舊')
            const r = await restoreEdge(e.deps, id, { apply: true, project: false })
            assert.deepEqual([r.applied, r.rs4Queued, (await e.deps.stores.holds.get(holdKey(RS4.objectEdge, id, RS4.std))).deadline.endsWith('Z')], [true, true, true])
        })

        it('revertEdgeRevision apply:時鐘不帶時差 → 寫入前拋,邊與段帳不動;預演不受影響', async () => {
            const e = opsEnv()
            const R0 = '兩篇皆以波動度調整部位，屬同一機制之延伸'
            const R1 = '甲之波動度目標化提供乙之部位縮放所需之波動度估計'
            const [T1, T2] = DOMAIN.relationTypes.filter((t) => t !== C)
            const x = makeEdge({ from: 'a', to: 'c', type: T2, reason: R1, nowIso: '2026-11-01T12:00:00+08:00' })
            await e.deps.stores.relations.insertNew([x])
            fs.mkdirSync(e.deps.dirs.state, { recursive: true })
            appendAudit(path.join(e.deps.dirs.state, LEDGER_FILES.reeval), { at: '2026-11-01T12:00:00+08:00', note: 'a', version: T0, edgeId: x.id, edge: { from: 'a', to: 'c', type: T1, reason: R0 }, written: { type: T2, reason: R1 }, outcome: 'applied' })
            const bad = { ...e.deps, clock: clockOf('2026-11-02T00:00:00') }
            const before = await snapshotOf(e)
            await assert.rejects(() => revertEdgeRevision(bad, x.id, { apply: true, project: false }), { message: `invalid deps.clock.iso8(): ${TZ_MSG}` })
            assert.deepEqual(await snapshotOf(e), before)
            assert.equal((await revertEdgeRevision(bad, x.id)).revertible, true, '預演照舊')
            assert.equal((await revertEdgeRevision(e.deps, x.id, { apply: true, project: false })).applied, true)
        })
    })

    describe('維護段之 nowIso(④)與排入判定小組之登錄時刻', function() {

        const RN = createRelateDomain({ vocab: { relationTypeRenames: { 舊互補搭配: T } } })
        const maintainEnv = () => {
            const dir = nextDir()
            const edges = [makeEdge({ from: 'a', to: 'b', type: '舊互補搭配', reason: 'a 與 b 共用同一組參數', nowIso: T0 }), makeEdge({ from: 'a', to: 'c', type: '型別X', reason: 'a 與 c 共用同一組參數', nowIso: T0 })]
            const stores = { relations: memStore(edges), holds: memStore([]) }
            const e = { dir, deps: { stores } }
            const ledgers = openRelateLedgers(`${dir}/state`)
            const run = (nowIso, edgeReviewOn) => maintainRelations({ stores, edges, byId: new Map(['a', 'b', 'c'].map((id) => [id, { id }])), ledgers, domain: RN, stateDir: `${dir}/state`, nowIso, log: silentLog, edgeReviewOn })
            return { ...e, run }
        }

        it('交覆核時 o.nowIso 不帶時差(或未給)→ 型別改名之改寫之前即拋:邊、待判、帳皆不動;帶時差者照常登錄;不交覆核者不解讀 nowIso', async () => {
            const e = maintainEnv()
            const before = await snapshotOf(e)
            for (const nowIso of ['2026-11-02T00:00:00', '2026-11-02', undefined]) {
                await assert.rejects(() => e.run(nowIso, true), { message: `invalid o.nowIso: ${TZ_MSG}` }, String(nowIso))
                assert.deepEqual(await snapshotOf(e), before, String(nowIso))
            }
            await assert.rejects(() => e.run('9999-12-15T00:00:00Z', true), /invalid days/, '期限超出年份亦於改寫前')
            assert.deepEqual(await snapshotOf(e), before)
            const r = await e.run('2026-11-02T00:00:00+08:00', true)
            assert.deepEqual([r.typeRenamed, r.typeOffListQueued], [1, 1])
            const off = maintainEnv()
            assert.equal((await off.run('2026-11-02T00:00:00', false)).typeRenamed, 1, '不交覆核:行為同前')
        })

        it('排入判定小組之登錄(queueEdgeReview、queueConflictCheck、queueConflictProposal):at 不帶時差 → 拋且不寫(期限起點;抓取套件之 holdDeadlineOf)', async () => {
            const holds = memStore([])
            const edge = { id: 'e1', from: 'a', to: 'b', type: T }
            await assert.rejects(() => queueEdgeReview(holds, edge, { std: 'RS2', why: 'x', at: '2026-10-05T10:00:00' }), RangeError)
            await assert.rejects(() => queueConflictCheck(holds, { edgeId: 'e1', from: 'a', to: 'b', reason: 'x', at: '2026-10-05' }), RangeError)
            await assert.rejects(() => queueConflictProposal(holds, { from: 'a', to: 'b', reason: 'x', at: '2026-10-05T10:00:00' }), RangeError)
            assert.deepEqual(await holds.select(), [])
            assert.throws(() => relateHoldDeadlineOf('2026-10-05T10:00:00'), RangeError)
        })

        it('排入判定小組之登錄:at 只讀一次(計期限之起點即寫入之登錄時刻與提案時刻)', async () => {
            const once = (o) => {
                let n = 0
                return Object.defineProperty(o, 'at', { enumerable: true, get: () => (++n === 1 ? AT : '2026-10-08T04:00:00') })
            }
            const holds = memStore([])
            await queueEdgeReview(holds, { id: 'e1', from: 'a', to: 'b', type: T }, once({ std: 'RS2', why: 'x' }))
            await queueConflictCheck(holds, once({ edgeId: 'e2', from: 'a', to: 'b', reason: 'x' }))
            await queueConflictProposal(holds, once({ from: 'c', to: 'd', reason: 'x' }))
            const rows = await holds.select()
            assert.deepEqual(rows.map((h) => [h.since, h.at, h.deadline]), rows.map(() => [AT, AT, relateHoldDeadlineOf(AT)]))
            assert.equal(rows.find((h) => h.object === RS4.objectProposal).ctx.proposedAt, AT)
            assert.equal(rows.length, 3)
        })
    })

    describe('選件之 since／until(⑤)', function() {

        const P = (at) => ({ v: 1, stamp: null, stage: 'relate', seat: null, provider: null, pkg: 'w-demo@1.0.0', at })
        const edges = [['e1', '2026-11-08T10:00:00+08:00'], ['e2', '2026-11-08T05:00:00'], ['e3', '2026-11-08T03:00:00Z'], ['e0', '2026-11-08']]
            .map(([id, at]) => ({ id, from: 'a', to: 'b', type: T, produced: P(at), producedHistory: [P(at)] }))
        const deps = { stores: { relations: { select: async () => edges } } }
        const ids = async (q) => (await edgesByProvenance(deps, q)).map((x) => x.edgeId)

        it('不存在之日期、24 時、1～2 位小數等寫法即拒(同抓取套件之判準)', async () => {
            for (const k of ['since', 'until']) {
                for (const v of ['2026-02-30T00:00:00Z', '2026-11-08T24:00:00Z', '2026-11-08T10:00:00.1+08:00', '2026-11-08T10:00:00.12Z', '2026-11-08T10:00:00']) {
                    await assert.rejects(() => edgesByProvenance(deps, { [k]: v }), { message: `invalid query.${k}: must be a time string YYYY-MM-DDTHH:mm:ss with Z or ±hh:mm` }, `${k}=${v}`)
                }
            }
        })

        it('已存之 produced.at 不帶時差者(舊值)有時刻條件時不符;無條件時仍列出,排序殿後(同為舊值者依 edgeId)', async () => {
            assert.deepEqual(await ids({ since: '2000-01-01T00:00:00Z' }), ['e1', 'e3'])
            assert.deepEqual(await ids({ until: '2099-01-01T00:00:00Z' }), ['e1', 'e3'])
            assert.deepEqual(await ids({}), ['e1', 'e3', 'e0', 'e2'])
        })
    })

    describe('設定之完成期限(⑥)與自訂時鐘(⑦)', function() {

        const RS = (v) => resolveRelateSettings({ relate: { standards: { edgeReview: { deadline: v } } } }).relate.standards.edgeReview.deadline

        it('relate.standards.edgeReview.deadline:\'\'、曆日、帶時差之時刻照收;省略偏移或寬鬆寫法之時刻、不存在之日期即拋', () => {
            for (const v of ['', '2026-12-31', '2024-02-29', '2026-12-31T23:59:59+08:00', '2026-12-31T15:59:59.500Z']) assert.equal(RS(v), v)
            for (const v of ['2026-12-31T23:59:59', '2026-12-31T23:59:59+0800', '2026-12-31T23:59Z', '2026-12-31T23:59:59.5Z', '2026-02-30', '2025-02-29', '2026-12-31T24:00:00Z', '2026-12-31T23:59:59+24:00']) {
                assert.throws(() => RS(v), /settings\.relate\.standards\.edgeReview\.deadline 須為''（不設）或 ISO 日期字串/, v)
            }
        })

        it('cfg.clock 之 iso8() 不帶時差 → 建構期拋(待判期限起點;抓取套件之 resolveClockCfg)', () => {
            const build = (iso) => createKnowledgeRelate({ workDir: nextDir(), lock: false, clock: { ...FIXED_CLOCK, iso8: () => iso } })
            assert.throws(() => build('2026-01-02T03:04:05'), /invalid cfg\.clock\.iso8\(\)/)
            assert.ok(build('2026-01-02T03:04:05+08:00'))
        })
    })

    describe('與主機時區無關(⑧)', function() {

        const PROBE = fileURLToPath(new URL('./tools/timeZoneProbe.mjs', import.meta.url))
        const ZONES = { 'UTC': [0, 0], 'Asia/Taipei': [-480, -480], 'America/New_York': [300, 240] }

        it('UTC、台北、紐約(含夏令時間)之子行程以同一組輸入得同一結果', () => {
            const results = {}
            for (const [TZ, offsets] of Object.entries(ZONES)) {
                const r = spawnSync(process.execPath, [PROBE, `${nextDir()}/probe`], { cwd: PKG_ROOT, env: { ...process.env, TZ }, encoding: 'utf8', windowsHide: true, timeout: 60000 })
                assert.equal(r.status, 0, r.stderr)
                const out = JSON.parse(r.stdout)
                assert.deepEqual(out.offsets, offsets, `${TZ} 之偏移已生效`)
                results[TZ] = { provenanceOrder: out.provenanceOrder, entries: out.entries }
            }
            assert.deepEqual(results['Asia/Taipei'], results.UTC)
            assert.deepEqual(results['America/New_York'], results.UTC)
            const u = results.UTC
            assert.deepEqual(u.provenanceOrder, ['e1', 'e3', 'e2'], '不帶時差之舊值殿後')
            assert.deepEqual(u.entries['2026-11-08T02:00:00Z'], { since: 'e1,e3', until: 'e1', ledgerSince: 'r1', applyAt: '2026-11-08T02:00:00Z', maintain: 0, deadlineOf: '2026-12-08T02:00:00.000Z', setting: '2026-11-08T02:00:00Z' })
            assert.deepEqual(u.entries['2026-11-08T10:00:00'], { since: 'ERR', until: 'ERR', ledgerSince: 'ERR', applyAt: 'ERR', maintain: 'ERR', deadlineOf: 'ERR', setting: 'ERR' })
            assert.deepEqual(u.entries['2026-11-08'], { since: 'ERR', until: 'ERR', ledgerSince: 'ERR', applyAt: 'ERR', maintain: 'ERR', deadlineOf: 'ERR', setting: '2026-11-08' })
        })
    })
})
