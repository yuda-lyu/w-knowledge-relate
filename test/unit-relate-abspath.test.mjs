// unit-relate-abspath.test.mjs — 相對路徑於呼叫當下定案:收目錄或檔案路徑之公開入口(帳與墓碑、總覽、投影、維運件、存量處置、維護件、子階段),
//   呼叫之同步部分一結束即切換工作目錄,讀寫之落點仍是呼叫當下之目錄
// 判準:每案於目錄 a 呼叫(傳相對路徑)、取得 promise 後立即 process.chdir 到目錄 b;讀寫皆落 a、b 維持空
// 執行:自套件根 node <mocha> test/unit-relate-abspath.test.mjs(暫存 test/_tmp/relate-abspath-<pid>,測完即刪;結束時復原工作目錄)

import assert from 'node:assert/strict'
import fs from 'node:fs'
import { memStore, genClockTZ, recLog, removeRoots } from './tools/captureForTest.mjs'
import { tmpRoot, callThenLeave } from './tools/relateTestKit.mjs'
import { writeMd, bagCtx } from './tools/summarizeForTest.mjs'
import { readMd } from '../src/core/summarizePackage.mjs'
import { createRelateDomain } from '../src/domain/relateDomain.mjs'
import { resolveRelateSettings } from '../src/core/relateSettings.mjs'
import { makeEdge } from '../src/stores/edgeStore.mjs'
import { openRelateLedgers, createDirtyLedger, createReverseLedger, createRelateState, createTombstones, appendAudit, LEDGER_FILES } from '../src/stores/relateLedgers.mjs'
import { openDeletions, DELETION_FILES } from '../src/stores/deletions.mjs'
import { projectNotes } from '../src/stores/noteProjection.mjs'
import { rebuildRelationIndex, stageRelationIndex } from '../src/stages/relationIndexStage.mjs'
import { stageRelate } from '../src/stages/relateStage.mjs'
import { stageRelateProject } from '../src/stages/projectStage.mjs'
import { maintainRelations } from '../src/stages/relateMaintain.mjs'
import { projectAffected } from '../src/ops/projectOps.mjs'
import { deleteNote, undoDeleteNote, restoreNote, pruneDangling, projectAll, reevalBaseline, restoreEdge, revertEdgeRevision } from '../src/ops/noteOps.mjs'
import { planEdgeStockFix, applyEdgeStockFix } from '../src/standards/stockFix.mjs'
import { RELATE_CTX_FLAGS } from '../src/logContract.mjs'

let TMP = ''
const clock = genClockTZ('Asia/Taipei')
const DOMAIN = createRelateDomain({})
const C = DOMAIN.conflictType
const AT = '2026-01-05T00:00:00+08:00'
const HOME = process.cwd()
let seq = 0

/**
 * 一案之場地:工作目錄 a(呼叫當下)與 b(呼叫後切入);筆記 n1、n2(md 以絕對路徑記於記錄)、邊 n1–n2;deps 之目錄一律相對路徑
 * @returns {Object} 回傳 { a, b, deps, notes, relations, md, relEdge }
 */
function place() {
    const root = `${TMP}/c${++seq}`
    const a = `${root}/a`
    const b = `${root}/b`
    fs.mkdirSync(`${a}/state`, { recursive: true })
    fs.mkdirSync(b, { recursive: true })
    const md = (id) => `${root}/notes/${id}.md`
    const recs = ['n1', 'n2'].map((id) => {
        writeMd(md(id), { title: `標題${id}`, slug: id }, `# 標題${id}\n\n## 一句話重點\n\n${id}\n\n## 核心知識\n\n- k`)
        return { id, title: `標題${id}`, concepts: ['p'], category: 'c', createdAt: AT, relatedAt: AT, file: md(id) }
    })
    const relEdge = makeEdge({ from: 'n1', to: 'n2', type: '互補搭配', reason: '兩篇共用同一組觀測方法之誤差修正', nowIso: AT })
    const notes = memStore(recs)
    const relations = memStore([relEdge])
    const deps = { stores: { notes, relations }, dirs: { state: 'state', relations: 'relations' }, clock, log: recLog(), domain: DOMAIN }
    return { a, b, deps, notes, relations, md, relEdge }
}

/** 於 d.a 呼叫、同步部分一結束即切到 d.b */
const leaving = (d, fn) => callThenLeave(d.a, d.b, fn)

/** b 維持空(沒有任何東西寫到切換後之工作目錄) */
const untouched = (d) => assert.deepEqual(fs.readdirSync(d.b), [], '呼叫後切入之目錄不得有任何產物')

/** 於 n1 之 md 末尾手加一行關聯(下次投影覆寫前備份到 dirs.state 下) */
const handEdit = (d) => {
    const m = readMd(d.md('n1'))
    writeMd(d.md('n1'), m.front, `${m.body}\n- [互補搭配] → [[手加]] 手加：使用者自己加的一行`)
}

/** 先以絕對目錄投影一次,再手改 n1——其後之投影須備份 */
const projectedThenEdited = async (d) => {
    await projectNotes({ ...d.deps, dirs: { state: `${d.a}/state` } }, ['n1', 'n2'])
    handEdit(d)
}

const backups = (d) => (fs.existsSync(`${d.a}/state/${LEDGER_FILES.manual}`) ? fs.readdirSync(`${d.a}/state/${LEDGER_FILES.manual}`) : [])

describe('unit-relate-abspath(相對路徑於呼叫當下定案)', function() {

    before(() => {
        TMP = tmpRoot('relate-abspath')
    })

    after(() => {
        process.chdir(HOME)
        if (TMP) removeRoots([TMP]) // 引數須為陣列:傳字串會逐字元當成路徑遞迴刪除
    })

    it('帳與墓碑(openRelateLedgers 與各單帳之工廠):建立時定案,其後切換工作目錄之寫入落原處', () => {
        const d = place()
        let all
        process.chdir(d.a)
        try {
            fs.mkdirSync('x')
            all = { ledgers: openRelateLedgers('state'), dirty: createDirtyLedger('x/dirty.json'), reverse: createReverseLedger('x/reverse.json'), st: createRelateState('x/state.json'), tomb: createTombstones('x/tomb.json') }
            process.chdir(d.b)
            all.ledgers.touch(['n1'])
            all.ledgers.tombstones.add('n9', AT, '重複')
            all.ledgers.reverse.add([{ o: 'n1', n: 'n2' }])
            all.dirty.add(['n1'])
            all.reverse.add([{ o: 'n1', n: 'n2' }])
            all.st.set({ indexDirty: true })
            all.tomb.add('n9', AT, '重複')
        }
        finally {
            process.chdir(HOME)
        }
        untouched(d)
        assert.deepEqual(fs.readdirSync(`${d.a}/x`).sort(), ['dirty.json', 'reverse.json', 'state.json', 'tomb.json'])
        assert.deepEqual(fs.readdirSync(`${d.a}/state`).sort(), [LEDGER_FILES.dirty, LEDGER_FILES.reverse, LEDGER_FILES.state, LEDGER_FILES.tombstones].sort())
    })

    it('openDeletions:建立時定案——其後切換工作目錄仍讀得到原處之封存標題', () => {
        const d = place()
        fs.mkdirSync(`${d.a}/state/${DELETION_FILES.archive}`)
        fs.writeFileSync(`${d.a}/state/${DELETION_FILES.archive}/n1.json`, JSON.stringify({ record: { id: 'n1', title: '太陽黑子' }, edges: [] }))
        let title
        process.chdir(d.a)
        try {
            const del = openDeletions('state')
            process.chdir(d.b)
            title = del.titleOf('n1')
        }
        finally {
            process.chdir(HOME)
        }
        assert.equal(title, '太陽黑子')
    })

    it('rebuildRelationIndex(cfg.dir)與 stageRelationIndex(dirs.relations、dirs.state):總覽與狀態檔落原處', async () => {
        const d = place()
        await leaving(d, () => rebuildRelationIndex(d.deps.stores, { dir: 'idx', nowIso: AT }))
        assert.deepEqual(fs.readdirSync(`${d.a}/idx`).sort(), ['graph.json', 'index.md'])
        createRelateState(`${d.a}/state/${LEDGER_FILES.state}`).set({ indexDirty: true })
        const ctx = bagCtx(d.deps, d.deps.log)
        ctx.set(RELATE_CTX_FLAGS.edgesChanged, 1)
        const r = await leaving(d, () => stageRelationIndex().run(ctx))
        assert.equal(r.ok, true)
        untouched(d)
        assert.deepEqual(fs.readdirSync(`${d.a}/relations`).sort(), ['graph.json', 'index.md'])
        assert.equal(JSON.parse(fs.readFileSync(`${d.a}/state/${LEDGER_FILES.state}`, 'utf8')).indexDirty, false, '成功後清旗標落原處')
    })

    it('投影(projectNotes、projectAffected、projectAll、stageRelateProject):手改之備份與待投影帳落原處', async () => {
        for (const [name, run] of [
            ['projectNotes', (d) => projectNotes(d.deps, ['n1'])],
            ['projectAffected', (d) => projectAffected(d.deps, ['n1'])],
            ['projectAll', (d) => projectAll(d.deps, { all: true })],
            ['stageRelateProject', (d) => {
                createDirtyLedger(`${d.a}/state/${LEDGER_FILES.dirty}`).add(['n1'])
                return stageRelateProject().run(bagCtx({ ...d.deps, domains: { relate: DOMAIN } }, d.deps.log))
            }],
        ]) {
            const d = place()
            await projectedThenEdited(d)
            await leaving(d, () => run(d))
            untouched(d)
            assert.equal(backups(d).length, 1, `${name}:手改之備份在原處`)
        }
    })

    it('刪除、撤銷與還原(deleteNote、undoDeleteNote、restoreNote):墓碑、封存與帳落原處,撤銷與還原讀得到原處之封存', async () => {
        for (const [name, back] of [['undoDeleteNote', undoDeleteNote], ['restoreNote', restoreNote]]) {
            const d = place()
            const del = await leaving(d, () => deleteNote(d.deps, 'n1', { reason: '重複' }))
            assert.equal(del.dryRun ?? false, false)
            untouched(d)
            assert.ok(fs.existsSync(`${d.a}/state/${DELETION_FILES.archive}/n1.json`), '封存在原處')
            const r = await leaving(d, () => back(d.deps, 'n1'))
            untouched(d)
            assert.equal(r.edgesRestored, 1, `${name}:讀得到原處之封存並放回邊`)
            assert.equal(openDeletions(`${d.a}/state`).has('n1'), false, `${name}:墓碑自原處撤除`)
        }
    })

    it('pruneDangling(apply):衝突邊撤出之事件帳與稽核落原處', async () => {
        const d = place()
        const dangling = makeEdge({ from: 'n1', to: 'gone', type: C, reason: '甲說軌道穩定而乙說軌道不穩定', nowIso: AT })
        await d.relations.insertNew([dangling])
        const r = await leaving(d, () => pruneDangling(d.deps, { apply: true }))
        assert.equal(r.removed, 1)
        untouched(d)
        assert.ok(fs.readdirSync(`${d.a}/state`).some((f) => f.includes('conflict')), '衝突事件帳在原處')
    })

    it('預演之讀取(reevalBaseline、restoreEdge、revertEdgeRevision):讀原處之墓碑、稽核與改寫帳', async () => {
        const d = place()
        await d.notes.patch('n1', { knowledgeChangedAt: '2026-01-06T00:00:00+08:00', relatedChangeAt: '2026-01-06T00:00:00+08:00' })
        createTombstones(`${d.a}/state/${LEDGER_FILES.tombstones}`).add('n2', AT, '重複')
        const base = await leaving(d, () => reevalBaseline(d.deps))
        assert.deepEqual([base.pending, base.unjudged], [1, 0], '對端在原處之墓碑內 → 不計未判之邊')
        appendAudit(`${d.a}/state/${LEDGER_FILES.retired}`, { at: AT, reason: 'std-retire', edge: d.relEdge })
        const restore = await leaving(d, () => restoreEdge(d.deps, d.relEdge.id))
        assert.equal(restore.found, true, '讀得到原處之稽核')
        appendAudit(`${d.a}/state/${LEDGER_FILES.reeval}`, { at: AT, edgeId: d.relEdge.id, outcome: 'reverted' })
        const revert = await leaving(d, () => revertEdgeRevision(d.deps, d.relEdge.id))
        assert.equal(revert.found, true, '讀得到原處之改寫帳')
        untouched(d)
    })

    it('applyEdgeStockFix:處置帳與待投影帳落原處(寫邊在第一次等待之後)', async () => {
        const d = place()
        await d.relations.replace({ ...d.relEdge, reason: '两篇共用同一组观测方法之误差修正' })
        const plan = await planEdgeStockFix(d.deps, {})
        assert.ok(plan.items.some((x) => x.object === 'edge'), '前提:有可確定性修正之邊')
        const r = await leaving(d, () => applyEdgeStockFix(d.deps, plan))
        assert.deepEqual(r.errors, [])
        untouched(d)
        assert.ok(fs.existsSync(`${d.a}/state/stock-fix.jsonl`), '處置帳在原處')
        assert.deepEqual(openRelateLedgers(`${d.a}/state`).dirty.ids(), ['n1', 'n2'], '待投影帳在原處')
    })

    it('maintainRelations(stateDir):型別改名之改寫(第一次等待)之後,已刪筆記之衝突邊撤出,事件帳仍落原處', async () => {
        const d = place()
        const renamed = createRelateDomain({ vocab: { relationTypeRenames: { 舊互補搭配: '互補搭配' } } })
        const edge = makeEdge({ from: 'n1', to: 'gone', type: C, reason: '甲說軌道穩定而乙說軌道不穩定', nowIso: AT })
        await d.relations.insertNew([edge])
        createTombstones(`${d.a}/state/${LEDGER_FILES.tombstones}`).add('gone', AT, '重複')
        const byId = new Map((await d.notes.select()).map((n) => [n.id, n]))
        const edges = (await d.relations.select()).map((e) => (e.id === d.relEdge.id ? { ...e, type: '舊互補搭配' } : e))
        edges.sort((a, b) => Number(a.to === 'gone') - Number(b.to === 'gone'))
        const r = await leaving(d, () => maintainRelations({ stores: d.deps.stores, edges, byId, ledgers: openRelateLedgers(`${d.a}/state`), domain: renamed, stateDir: 'state', nowIso: AT, log: d.deps.log, edgeReviewOn: false, prov: null }))
        assert.deepEqual([r.typeRenamed, r.retired], [1, 1], '前提:先改寫(等待)再撤出')
        untouched(d)
        assert.ok(fs.readdirSync(`${d.a}/state`).some((f) => f.includes('conflict')), '衝突事件帳在原處')
    })

    it('stageRelate:讀原處之半狀態(刪除或還原未完成之告警)', async () => {
        const d = place()
        fs.mkdirSync(`${d.a}/state/${DELETION_FILES.archive}`)
        fs.writeFileSync(`${d.a}/state/${DELETION_FILES.archive}/n7.json`, JSON.stringify({ record: { id: 'n7' }, edges: [] }))
        const deps = { ...d.deps, settings: resolveRelateSettings({}), ai: null, domains: { relate: DOMAIN } }
        const ctx = bagCtx(deps, deps.log, { remainingMs: () => Infinity, expired: () => false })
        const callAI = async () => ({ ok: true, data: [], error: '', skipped: false, attempts: 1, providerId: 'stub:a' })
        await leaving(d, () => stageRelate({ callAI }).run(ctx))
        untouched(d)
        assert.ok(d.deps.log.lines.some((l) => l.startsWith('WARN 關聯刪除或還原未完成')), '半狀態告警(讀原處之封存)')
    })
})
