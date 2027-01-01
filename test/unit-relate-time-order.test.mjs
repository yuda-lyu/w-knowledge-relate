// unit-relate-time-order.test.mjs — 帶時差之時刻:先後一律比毫秒(不比字面);無法解析者不與有效時刻比先後
// 規則(出自抓取套件之 timeOrderOf／msOfTimeTZ;本套件之站點逐一驗):
//   ①合併提案之全序、重評分頁與排除、候選排名、輪巡頁與佇列、反向待處理對之產生與出隊、正向池與分頁之序、重評之序、存量佇列之序、
//     投影之排序與 related_at:字面序與實際先後相反之兩時刻(+08:00 與 Z)以實際先後為準
//   ②時刻無法解析者(只給日期、代號、空值):不與有效時刻比先後;判得出與否影響寫入與否者取保守一側(重評照評、豁免仍涵蓋、反向對不產生或留待下輪),
//     排序者位置固定(舊到新排最前、新到舊排最後),並於關聯段之日誌列出筆數
//   ③原始碼守門:時刻欄之字串不得直接比先後;不以 Date.parse 解讀時刻(接受不帶時差之字串會依主機時區解讀)
// 執行:自套件根 node <mocha> test/unit-relate-time-order.test.mjs(暫存 test/_tmp/relate-time-order-<pid>,測完即刪;真 LMDB、AI 為替身)

import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { sourceFilesOf, TIME_NAMES, timeCompareSitesOf, timeLikeNamesOf, lexSource, logsOf, memStore } from './tools/captureForTest.mjs'
import {
    PKG_ROOT, tmpRoot, removeRoots, resetConceptFold, landNote, scriptedAi, itemsOf, STUB_REASON, buildTestRelate, seedNotes, CLOCK
} from './tools/relateTestKit.mjs'
import { restoreEdge, revertEdgeRevision } from '../src/ops/noteOps.mjs'
import { makeEdge, compareProposals, typeRankOf } from '../src/stores/edgeStore.mjs'
import { pagesOf, reviewEdgesOf } from '../src/stores/reevalPolicy.mjs'
import { pickCandidates } from '../src/stores/candidates.mjs'
import { rotationPageOf, rotationQueueOf } from '../src/stores/rotationPolicy.mjs'
import { createReverseIndex } from '../src/stores/reverseCandidates.mjs'
import { renderRelationSections } from '../src/stores/noteProjection.mjs'
import { stockOrderOf } from '../src/stores/edgeCheckKit.mjs'
import { waiverCoversEdge } from '../src/stores/relateHolds.mjs'
import { producedUndoPlanOf } from '../src/stores/edgeProvenance.mjs'
import { recentReevalRetiredIds, appendAudit, LEDGER_FILES } from '../src/stores/relateLedgers.mjs'
import { createRelateDomain } from '../src/domain/relateDomain.mjs'

const DOMAIN = createRelateDomain({})
const [T0] = DOMAIN.relationTypes.filter((t) => t !== DOMAIN.conflictType)
const C = DOMAIN.conflictType

// 字面序與實際先後相反:A＝01:00Z(較早)、B＝02:00Z(較晚),而 'T09' > 'T02'
const A = '2026-10-01T09:00:00+08:00'
const B = '2026-10-01T02:00:00Z'
const OLD = '2026-09-01T00:00:00+08:00'
/** 無法解析之時刻值:只給日期、代號、空字串 */
const BAD = ['2026-10-01', 'T9', '']

/** 本套件之時刻欄名(抓取套件之全集之外者) */
const OWN_TIME_NAMES = ['contentAt', 'deletedAt', 'edgesReviewedChangeAt', 'enforcedAt', 'knowledgeChangedAt', 'optAt', 'proposedAt', 'relatedAt', 'relatedChangeAt', 'seatAt', 'seqAt']

const note = (id, o = {}) => ({ id, category: 'c', concepts: ['x'], ...o })
const edge = (id, from, to, o = {}) => ({ id, from, to, type: T0, reason: STUB_REASON, ...o })

describe('unit-relate-time-order', function() {

    this.timeout(180_000)

    let root = ''
    let seq = 0
    const dirOf = (name) => `${root}/${name}-${++seq}`

    before(() => {
        root = tmpRoot('relate-time-order')
    })

    after(() => {
        resetConceptFold()
        removeRoots([root])
    })

    // ══════════════════════════ 純函數 ══════════════════════════
    it('合併提案之全序:同型者以實際較早之建立時刻勝', function() {
        const rank = typeRankOf(DOMAIN)
        const p = (createdAt) => ({ from: 'a', to: 'b', type: T0, reason: STUB_REASON, createdAt })
        assert.ok(compareProposals(p(A), p(B), rank) < 0, 'A 較早者勝')
        assert.ok(compareProposals(p(B), p(A), rank) > 0)
        for (const bad of BAD) assert.ok(compareProposals(p(bad), p(A), rank) < 0, `無法解析者排在舊到新之最前:${bad}`)
    })

    it('重評分頁:邊時刻新到舊以實際先後;無法解析者排最後;衝突仍在最前', function() {
        const items = (ts) => ts.map(([id, updatedAt, type]) => ({ edge: edge(id, 'n', id, { updatedAt, createdAt: OLD, type: type || T0 }), nb: id }))
        const ids = (pages) => pages.map((pg) => pg.map((x) => x.edge.id))
        assert.deepEqual(ids(pagesOf(items([['e1', A], ['e2', B]]), 1, C)), [['e2'], ['e1']])
        for (const bad of BAD) {
            // updatedAt 無法解析者取 createdAt 之缺省只在 updatedAt 為空時;代號與日期各自為無法解析
            const rows = [{ edge: edge('bad', 'n', 'bad', { updatedAt: bad, createdAt: bad }), nb: 'bad' }, ...items([['e1', A]])]
            assert.deepEqual(ids(pagesOf(rows, 1, C)), [['e1'], ['bad']], String(bad))
        }
        assert.deepEqual(ids(pagesOf(items([['e1', B], ['e2', A, C]]), 2, C)), [['e2', 'e1']], '衝突在前')
    })

    it('重評排除:邊時刻實際晚於本版本者才排除;無法解析(邊或版本)不排除', function() {
        const run = (version, at) => reviewEdgesOf({ id: 'n1', knowledgeChangedAt: version }, {
            adj: new Map([['n1', new Map([['n2', edge('e', 'n1', 'n2', { updatedAt: at, createdAt: at })]])]]),
            byId: new Map([['n2', {}]]),
        })
        assert.equal(run(A, B).excluded.fresh, 1, 'B 晚於 A')
        assert.equal(run(B, A).excluded.fresh, 0, 'A 早於 B')
        for (const bad of ['2026-12-31', 'T9']) {
            assert.equal(run(A, bad).excluded.fresh, 0, `邊時刻無法解析:${bad}`)
            assert.equal(run(bad, B).excluded.fresh, 0, `版本無法解析:${bad}`)
        }
    })

    it('候選排名:同分者以實際較新者在前;無法解析者排最後;同時刻依 id,與輸入次序無關', function() {
        const target = note('t')
        const got = (rows) => pickCandidates(target, [target, ...rows]).map((n) => n.id)
        assert.deepEqual(got([note('a', { createdAt: A }), note('b', { createdAt: B })]), ['b', 'a'])
        for (const bad of BAD) assert.deepEqual(got([note('bad', { createdAt: bad }), note('a', { createdAt: A })]), ['a', 'bad'], String(bad))
        const same = [note('n3', { createdAt: A }), note('n1', { createdAt: '2026-10-01T01:00:00Z' }), note('n2', { createdAt: A })]
        const want = ['n1', 'n2', 'n3']
        for (const rows of [same, [...same].reverse(), [same[1], same[2], same[0]]]) assert.deepEqual(got(rows), want)
    })

    it('輪巡頁:同分者以實際較早者在前;輪巡佇列:上次輪巡時刻與建立時刻皆比實際先後,從未輪巡者最先', function() {
        const rows = [note('n', {}), note('a', { createdAt: A }), note('b', { createdAt: B })]
        const byId = new Map(rows.map((r) => [r.id, r]))
        const scores = () => new Map([['b', 11], ['a', 11]])
        assert.deepEqual(rotationPageOf(rows[0], { scoresFor: scores, byId, K: 1, page: 0 + 1 }).candidates.map((x) => x.id), ['b'], '頁 1＝第二名(第一名為較早之 a)')
        const q = (list) => rotationQueueOf(list.map((x) => ({ relatedAt: A, ...x }))).map((x) => x.id)
        assert.deepEqual(q([{ id: 'late', relateRotation: { at: B } }, { id: 'early', relateRotation: { at: A } }, { id: 'never' }]), ['never', 'early', 'late'])
        assert.deepEqual(q([{ id: 'late', createdAt: B }, { id: 'early', createdAt: A }]), ['early', 'late'])
        assert.deepEqual(q([{ id: 'z', createdAt: A }, { id: 'a', createdAt: '2026-10-01T01:00:00Z' }]), ['a', 'z'], '同時刻依 id')
        assert.deepEqual(q([{ id: 'a', createdAt: B }, { id: 'z', createdAt: A }]), ['z', 'a'], '建立時刻先於 id')
        assert.deepEqual(rotationPageOf(rows[0], { scoresFor: () => new Map([['a', 5], ['b', 11]]), byId, K: 1 }).candidates.map((x) => x.id), ['a'], '分數高者在前,分數先於建立時刻')
    })

    it('反向待處理對:舊筆記之評估時刻實際早於新筆記之內容時刻即產生;判不出先後者不產生', function() {
        const run = (relatedAt, createdAt) => {
            const notes = [note('old', { concepts: ['x', 'y'], relatedAt, createdAt: OLD }), note('new', { concepts: ['x', 'y'], relatedAt: '', createdAt })]
            const idx = createReverseIndex(notes, { keysOf: (n) => new Set(n.concepts), K: 2 })
            return idx.pairsFor(notes[1], { forward: new Set(), hasEdge: () => false, conflictOf: () => new Set() }).map((p) => p.o)
        }
        assert.deepEqual(run(A, B), ['old'], 'A 早於 B')
        assert.deepEqual(run(B, A), [], 'B 晚於 A')
        assert.deepEqual(run(A, A), [], '同一時刻:非「早於」,不產生')
        for (const bad of ['2026-09-30', 'T1']) {
            assert.deepEqual(run(bad, B), [], `評估時刻無法解析:${bad}`)
            assert.deepEqual(run(A, bad), [], `內容時刻無法解析:${bad}`)
        }
    })

    it('投影之排序與 related_at:邊時刻新到舊以實際先後;related_at 取實際最新之原字串;皆無法解析者不寫', function() {
        const edges = [edge('e1', 'n1', 'a', { updatedAt: A, createdAt: A }), edge('e2', 'n1', 'b', { updatedAt: B, createdAt: B })]
        const r = renderRelationSections('n1', edges, (id) => id, { rank: () => 0, conflictType: C })
        assert.deepEqual(r.relLines.map((l) => /\[\[([^\]]+)\]\]/.exec(l)[1]), ['b', 'a'])
        assert.equal(r.relatedAt, B)
        const bad = renderRelationSections('n1', [edge('e1', 'n1', 'a', { updatedAt: '2026-10-09', createdAt: '2026-10-09' }), edge('e2', 'n1', 'b', { updatedAt: 'T9', createdAt: 'T9' })], (id) => id, { rank: () => 0, conflictType: C })
        assert.equal(bad.relatedAt, '')
        assert.equal(renderRelationSections('n1', [edges[0], edge('e3', 'n1', 'z', { updatedAt: 'T9', createdAt: 'T9' })], (id) => id, { rank: () => 0, conflictType: C }).relatedAt, A, '只有可解析者參與')
    })

    it('存量佇列之序:同觸及者邊時刻舊到新以實際先後', function() {
        const item = (id, at) => ({ edge: edge(id, 'n', id, { createdAt: at }), touch: false })
        assert.deepEqual([item('late', B), item('early', A)].sort(stockOrderOf).map((x) => x.edge.id), ['early', 'late'])
        assert.deepEqual([item('a', A), item('bad', 'T9')].sort(stockOrderOf).map((x) => x.edge.id), ['bad', 'a'])
    })

    it('豁免之涵蓋:以實際先後判;時刻無法解析者仍涵蓋(使用者之裁示不因判不出而重提)', function() {
        const h = (waivedAt) => ({ status: 'waived', waivedAt })
        const e = (updatedAt) => ({ createdAt: OLD, updatedAt })
        assert.equal(waiverCoversEdge(h(A), e(B)), false, '豁免後邊值有變(B 晚於 A)')
        assert.equal(waiverCoversEdge(h(B), e(A)), true)
        assert.equal(waiverCoversEdge(h(A), e(A)), true, '同時刻')
        for (const bad of ['2026-12-31', 'T9']) {
            assert.equal(waiverCoversEdge(h(A), e(bad)), true, `邊時刻無法解析:${bad}`)
            assert.equal(waiverCoversEdge(h(bad), e(B)), true, `豁免時刻無法解析:${bad}`)
        }
    })

    it('產出鏈撤銷與重評撤出紀錄:時刻無法解析者不作先後之依據', function() {
        const p = (at) => ({ v: 1, stamp: null, stage: 'edge-review', seat: 'first', provider: 'p', pkg: 'w-demo@1.0.0', at })
        const cur = { produced: p('2026-10-01'), producedHistory: [p(A), p('2026-10-01')], producedHistoryDropped: 0 }
        assert.equal(producedUndoPlanOf(cur, { at: B, edge: {} }, 'edge-review').why, 'at-unverifiable')
        const file = path.join(dirOf('retired'), LEDGER_FILES.retired)
        fs.mkdirSync(path.dirname(file), { recursive: true })
        appendAudit(file, { at: B, reason: 'reeval-retire', edge: { id: 'tz' } })
        appendAudit(file, { at: '2026-12-31', reason: 'reeval-retire', edge: { id: 'dateOnly' } })
        assert.deepEqual([...recentReevalRetiredIds(file, Date.UTC(2026, 9, 1))], ['tz'])
    })

    it('同分取前 N:打亂輸入次序(固定種子多回)結果相同——候選、輪巡頁與佇列、重評分頁、投影、存量佇列、合併提案、反向待處理對', function() {
        let s = 20261001
        const rnd = () => (s = (s * 48271) % 2147483647) / 2147483647
        const mixed = (xs) => xs.map((x) => [rnd(), x]).sort((a, b) => a[0] - b[0]).map((p) => p[1])
        // 時刻取少數幾個值(含同時刻異字、只給日期、空字串):同分與同時刻大量出現
        const TIMES = [A, B, '2026-10-01T01:00:00Z', '2026-10-01', '']
        const at = (i) => TIMES[i % TIMES.length]
        const ids = Array.from({ length: 15 }, (_, i) => `n${String(i).padStart(2, '0')}`)
        const rows = ids.map((id, i) => note(id, { createdAt: at(i), relatedAt: A, ...(i % 3 ? { relateRotation: { at: at(i + 1) } } : {}) }))
        const target = note('t', { createdAt: A, knowledgeChangedAt: B, relatedAt: '' })
        const edges = ids.map((id, i) => edge(`e${id}`, 't', id, { createdAt: at(i), updatedAt: at(i + 2), type: i % 4 ? T0 : C }))
        const rank = typeRankOf(DOMAIN)
        const cases = {
            候選: (m) => pickCandidates(target, m([target, ...rows]), 6).map((n) => n.id),
            輪巡頁: (m) => rotationPageOf(target, { scoresFor: () => new Map(m(ids).map((id) => [id, 11])), byId: new Map(m(rows).map((n) => [n.id, n])), K: 4, page: 1 }).candidates.map((x) => x.id),
            輪巡佇列: (m) => rotationQueueOf(m(rows)).map((x) => x.id),
            重評分頁: (m) => pagesOf(m(edges.map((e) => ({ edge: e, nb: e.to }))), 4, C).map((p) => p.map((x) => x.nb)),
            投影: (m) => renderRelationSections('t', m(edges), (id) => id, { rank: () => 0, conflictType: C }),
            存量佇列: (m) => m(edges.map((e) => ({ edge: e, touch: false }))).sort(stockOrderOf).map((x) => x.edge.id),
            合併提案: (m) => m(edges).sort((a, b) => compareProposals(a, b, rank)).map((e) => e.to),
            反向待處理對: (m) => {
                const list = [target, ...rows.map((r) => ({ ...r, relatedAt: OLD }))]
                return createReverseIndex(m(list), { keysOf: (n) => new Set(n.concepts), K: 30 }).pairsFor(target, { forward: new Set(), hasEdge: () => false, conflictOf: () => new Set() }).map((p) => p.o)
            },
        }
        for (const [name, run] of Object.entries(cases)) {
            const first = run((xs) => xs)
            assert.ok(Object.keys(first).length > 0, `${name}:前提:有產出`)
            for (let i = 0; i < 30; i++) assert.deepEqual(run(mixed), first, `${name}:第 ${i + 1} 回打亂`)
        }
    })

    it('維運件之時刻判定:撤出後對端是否又變更判不出者視為可能(清評完標記,下輪重評);最後一筆改寫以可解析之時刻為準', async function() {
        const dir = dirOf('ops-time')
        const state = `${dir}/state`
        fs.mkdirSync(state, { recursive: true })
        const V = '2026-10-01' // 只給日期:無法解析
        const notes = memStore([
            note('a', { knowledgeChangedAt: V, relatedChangeAt: V, edgesReviewedChangeAt: V, relatedAt: OLD }),
            note('b', { relatedAt: OLD }),
        ])
        const deps = { stores: { notes, relations: memStore([]) }, dirs: { state }, domain: DOMAIN, clock: CLOCK }
        const e0 = makeEdge({ from: 'a', to: 'b', type: T0, reason: STUB_REASON, nowIso: OLD })
        appendAudit(path.join(state, LEDGER_FILES.retired), { at: '2026-10-01T09:00:00+08:00', reason: 'prune-dangling', edge: e0 })
        const r = await restoreEdge(deps, e0.id, { apply: true })
        assert.equal(r.applied, true, r.reason)
        assert.equal((await notes.get('a')).edgesReviewedChangeAt, '', '判不出先後者清評完標記')
        appendAudit(path.join(state, LEDGER_FILES.reeval), { at: '2026-12-31', edgeId: e0.id, outcome: 'applied', written: { type: T0, reason: STUB_REASON }, edge: e0 })
        appendAudit(path.join(state, LEDGER_FILES.edgeReview), { at: '2026-10-02T09:00:00+08:00', edgeId: e0.id, outcome: 'reverted' })
        const v = await revertEdgeRevision(deps, e0.id)
        assert.deepEqual([v.found, v.ledger, v.revertOf], [true, 'edgeReview', '2026-10-02T09:00:00+08:00'], '只給日期之列不作最後一筆')
    })

    // ══════════════════════════ 經整條流程 ══════════════════════════
    const targetsOf = (ai, role) => ai.calls.filter((c) => c.role === role).flatMap((c) => itemsOf(c.prompt).map((t) => t.title))
    const AT_RELATED = '2026-09-15T00:00:00+08:00'
    const notesOf = (dir, specs) => specs.map(([doc, title, record]) => landNote(`${dir}/knowledge/notes`, { doc, title, concepts: ['觀測方法', '誤差修正'], record }))

    it('正向池之序:建立時刻舊到新以實際先後', async function() {
        const dir = dirOf('fwd')
        const ai = scriptedAi()
        const { flow } = buildTestRelate(dir, { aiAdapter: ai, relate: { rounds: 1, notesPerCall: 1 }, ai: { parallel: 1 } })
        // 標題之首字使 id 之序與建立時刻相反:依 id 排序者會取到較晚建立者
        await seedNotes(flow, notesOf(dir, [['a', 'a 較晚建立之筆記', { createdAt: B }], ['b', 'z 較早建立之筆記', { createdAt: A }]]))
        await flow.run()
        assert.deepEqual(targetsOf(ai, 'relate'), ['z 較早建立之筆記'])
    })

    it('反向段之出隊與分頁:評估時刻實際早於內容時刻者才出隊;頁內取實際較新之候選', async function() {
        const dir = dirOf('reverse')
        const ai = scriptedAi()
        const { flow } = buildTestRelate(dir, { aiAdapter: ai, relate: { candidatesPerNote: 1, reverse: { perRun: 1 } } })
        const [o, n1, n2] = notesOf(dir, [
            ['o', '既有之舊筆記', { relatedAt: OLD, createdAt: OLD }], // 早於兩篇新筆記:兩對皆出隊,頁內(每頁 1 篇)取誰由建立時刻定
            ['n1', 'a 較早之新筆記', { relatedAt: B, createdAt: A }],
            ['n2', 'z 較晚之新筆記', { relatedAt: B, createdAt: B }],
        ])
        await seedNotes(flow, [o, n1, n2])
        const st = flow.info().dirs.state
        fs.mkdirSync(st, { recursive: true })
        fs.writeFileSync(path.join(st, LEDGER_FILES.reverse), JSON.stringify({ pairs: [n1, n2].map((n) => ({ o: o.id, n: n.id, score: 21, at: OLD, tries: 0 })) }), 'utf8')
        await flow.run()
        const calls = ai.calls.filter((c) => c.role === 'relate')
        assert.equal(calls.length, 1, calls.map((c) => c.prompt).join('\n'))
        assert.deepEqual(targetsOf(ai, 'relate'), ['既有之舊筆記'])
        assert.match(calls[0].prompt, /較晚之新筆記/)
        assert.doesNotMatch(calls[0].prompt, /較早之新筆記/)
    })

    it('反向段之目標序:同嘗試次數者以最早入帳之實際時刻舊到新', async function() {
        const dir = dirOf('reverse-order')
        const ai = scriptedAi()
        const { flow } = buildTestRelate(dir, { aiAdapter: ai, relate: { reverse: { perRun: 1 } } })
        const [o1, o2, n] = notesOf(dir, [
            ['o1', '入帳較晚之舊筆記', { relatedAt: OLD, createdAt: OLD }],
            ['o2', '入帳較早之舊筆記', { relatedAt: OLD, createdAt: OLD }],
            ['n', '新加入之筆記', { relatedAt: B, createdAt: B }],
        ])
        await seedNotes(flow, [o1, o2, n])
        const st = flow.info().dirs.state
        fs.mkdirSync(st, { recursive: true })
        fs.writeFileSync(path.join(st, LEDGER_FILES.reverse), JSON.stringify({ pairs: [{ o: o1.id, n: n.id, score: 21, at: B, tries: 0 }, { o: o2.id, n: n.id, score: 21, at: A, tries: 0 }] }), 'utf8')
        await flow.run()
        assert.deepEqual(targetsOf(ai, 'relate'), ['入帳較早之舊筆記'])
    })

    it('反向段之出隊:評估時刻無法解析者留帳待下輪、不刪', async function() {
        const dir = dirOf('reverse-bad')
        const ai = scriptedAi()
        const { flow } = buildTestRelate(dir, { aiAdapter: ai, relate: { reverse: { perRun: 1 } } })
        const [o, n] = notesOf(dir, [['o', '評估時刻為代號之筆記', { relatedAt: 'T1', createdAt: OLD }], ['n', '新加入之筆記', { relatedAt: B, createdAt: B }]])
        await seedNotes(flow, [o, n])
        const st = flow.info().dirs.state
        fs.mkdirSync(st, { recursive: true })
        const file = path.join(st, LEDGER_FILES.reverse)
        fs.writeFileSync(file, JSON.stringify({ pairs: [{ o: o.id, n: n.id, score: 21, at: OLD, tries: 0 }] }), 'utf8')
        await flow.run()
        assert.equal(ai.calls.length, 0)
        assert.equal(fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')).pairs.length : 0, 1, '判不出先後之對留帳')
    })

    it('反向段之出隊:評估時刻與內容時刻為同一時刻者非「早於」,不出隊、自帳移除', async function() {
        const dir = dirOf('reverse-same')
        const ai = scriptedAi()
        const { flow } = buildTestRelate(dir, { aiAdapter: ai, relate: { reverse: { perRun: 1 } } })
        const [o, n] = notesOf(dir, [['o', '與新筆記同時刻評估之舊筆記', { relatedAt: A, createdAt: OLD }], ['n', '新加入之筆記', { relatedAt: B, createdAt: A }]])
        await seedNotes(flow, [o, n])
        const st = flow.info().dirs.state
        fs.mkdirSync(st, { recursive: true })
        const file = path.join(st, LEDGER_FILES.reverse)
        fs.writeFileSync(file, JSON.stringify({ pairs: [{ o: o.id, n: n.id, score: 21, at: OLD, tries: 0 }] }), 'utf8')
        await flow.run()
        assert.equal(ai.calls.length, 0)
        assert.equal(fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')).pairs.length : 0, 0)
    })

    it('正向池之序:嘗試次數少者先,同次數才依建立時刻', async function() {
        const dir = dirOf('fwd-tries')
        const ai = scriptedAi()
        const { flow } = buildTestRelate(dir, { aiAdapter: ai, relate: { rounds: 1, notesPerCall: 1 }, ai: { parallel: 1 } })
        await seedNotes(flow, notesOf(dir, [['a', 'a 建立較早而已試過之筆記', { createdAt: A, relateTries: 1 }], ['b', 'z 建立較晚之筆記', { createdAt: B }]]))
        await flow.run()
        assert.deepEqual(targetsOf(ai, 'relate'), ['z 建立較晚之筆記'])
    })

    it('重評段之序:內容變更時刻舊到新以實際先後', async function() {
        const dir = dirOf('reeval')
        const ai = scriptedAi()
        const { flow } = buildTestRelate(dir, { aiAdapter: ai, relate: { reeval: { perRun: 1, ai: { second: { use: 'stub:b' } } } } })
        const rows = notesOf(dir, [
            ['a', 'a 較晚變更之筆記', { relatedAt: AT_RELATED, knowledgeChangedAt: B, relatedChangeAt: B }],
            ['b', 'z 較早變更之筆記', { relatedAt: AT_RELATED, knowledgeChangedAt: A, relatedChangeAt: A }],
            ['c', '鄰居筆記', { relatedAt: AT_RELATED }],
        ])
        const [x, y, z] = rows
        await seedNotes(flow, rows, [
            makeEdge({ from: x.id, to: z.id, type: T0, reason: STUB_REASON, nowIso: OLD }),
            makeEdge({ from: y.id, to: z.id, type: T0, reason: STUB_REASON, nowIso: OLD }),
        ])
        await flow.run()
        const first = ai.calls.find((c) => c.role === 'reeval')
        assert.ok(first, '有重評呼叫')
        assert.match(first.prompt, /標題：z 較早變更之筆記/)
        assert.doesNotMatch(first.prompt, /標題：a 較晚變更之筆記/)
    })

    it('關聯段以日誌列出時刻無法解析之筆記與邊之筆數;皆可解析者不列', async function() {
        const run = async (name, notes, edges) => {
            const dir = dirOf(name)
            const lg = logsOf()
            const { flow } = buildTestRelate(dir, { logFactory: lg.factory })
            const rows = notes(dir)
            await seedNotes(flow, rows, edges(rows))
            await flow.run()
            return lg.lines()
        }
        const bad = await run('undated', (dir) => notesOf(dir, [['a', '只給日期之筆記', { createdAt: '2026-10-01' }], ['b', '時刻完整之筆記', { createdAt: B }]]),
            ([a, b]) => [makeEdge({ from: a.id, to: b.id, type: T0, reason: STUB_REASON, nowIso: 'T1' })])
        assert.ok(bad.some((l) => /^INFO .*時刻無法解析.*筆記 1 篇.*邊 1 條/.test(l)), bad.join('\n'))
        const good = await run('dated', (dir) => notesOf(dir, [['a', '時刻完整之筆記甲', { createdAt: A }], ['b', '時刻完整之筆記乙', { createdAt: B }]]), () => [])
        assert.ok(!good.some((l) => l.includes('時刻無法解析')), good.join('\n'))
    })

    // ══════════════════════════ 守門 ══════════════════════════
    describe('原始碼守門', function() {

        /** 允許之站點:值已是毫秒(provenanceOps 之查詢條件與產出時刻皆先經 msOfTimeTZ) */
        const ALLOWED = { 'ops/provenanceOps.mjs': 3 }
        const added = []

        before(() => {
            for (const n of OWN_TIME_NAMES) {
                if (TIME_NAMES.has(n)) continue
                TIME_NAMES.add(n)
                added.push(n)
            }
        })

        after(() => {
            for (const n of added) TIME_NAMES.delete(n)
        })

        const sources = () => sourceFilesOf(path.join(PKG_ROOT, 'src')).map((f) => [f.replace(/\\/g, '/'), fs.readFileSync(path.join(PKG_ROOT, 'src', f), 'utf8')])

        it('掃描器認得本套件之欄名(正例);時刻欄之字串比較只在允許之站點', function() {
            assert.equal(timeCompareSitesOf('x.sort((a, b) => cmp(String(a.relatedAt), String(b.relatedAt)))').length, 1, '前提:欄名已增列')
            const files = sources()
            assert.ok(files.length >= 40, `掃描量過少:${files.length}`)
            const found = Object.fromEntries(files.map(([f, src]) => [f, timeCompareSitesOf(src)]).filter(([, s]) => s.length).map(([f, s]) => [f, s.length]))
            assert.deepEqual(found, ALLOWED)
        })

        it('原始碼內名稱像時刻者皆已登記(新增時刻欄而未登記即紅)', function() {
            const unknown = [...new Set(sources().flatMap(([, src]) => [...timeLikeNamesOf(src)]))].filter((n) => !TIME_NAMES.has(n))
            assert.deepEqual(unknown, [])
        })

        it('邊時刻之字串不經 cmp 或大小比較;不以 Date.parse 解讀時刻', function() {
            const strip = (src) => lexSource(src).skeleton
            const hits = []
            for (const [f, src] of sources()) {
                const code = strip(src)
                for (const re of [/\b(?:cmp|localeCompare)\s*\([^;\n]*edgeTimeOf\(/g, /edgeTimeOf\([^()]*\)\s*[<>]/g, /[<>]\s*edgeTimeOf\(/g, /\bDate\.parse\(/g]) {
                    for (const m of code.matchAll(re)) hits.push(`${f}: ${m[0]}`)
                }
            }
            assert.deepEqual(hits, [])
        })
    })
})
