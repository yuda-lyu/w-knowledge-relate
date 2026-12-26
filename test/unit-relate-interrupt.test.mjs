// unit-relate-interrupt.test.mjs — 邊之存量處置之中斷後重跑:每一個磁碟或集合動作失敗後,以正常環境再執行一次即與一次做完相同
// 規則(出自 standards/stockFix 檔頭【寫入之順序】【中斷後重跑】【回呼之契約】【處置帳】、standards/edgeQueue 檔頭【先記帳後登錄】):
//   I1 第 k 個動作拋錯、或行程於第 k 個動作之前中止者,再執行一次之後:邊、待判、檢核紀錄、下游之快照、處置帳之有效列、狀態檔,以及交給呼叫端之結果,皆與一次做完者相同
//      (時刻、序號除外);第二次亦失敗者,第三次之後亦同
//   I2 兩次之間他處所改之邊與使用者之豁免不被覆寫
//   I3 一次做完者不留下標記檔;標記檔讀不出內容者於任何寫入之前即拋
//   I4 先記帳後寫邊、先記帳後登錄;帳列與回退列以時刻＋序號對應,同一時刻之兩次處置(含他工作之列)不互相排除
//   I5 onEdgeFixed 拋錯者下次再呼叫;回呼改動傳入之物件不影響帳與邊;計畫沒有任何項目、回退列為空陣列者亦完成前次未完之部分
//   I6 兩次之間又違反之邊,其[已不再違反]之結案不成立:待判復原為未結、結案列作廢(stockFix 檔頭【已不再違反之結案】)
//   I7 投影一篇之 md 讀寫或另存失敗者,同一次執行其餘各篇照做、該篇在待投影帳上(stores/noteProjection 檔頭【寫檔失敗逐篇隔離】【未寫成者一律入帳】)
// 回退之逐格掃描另見 unit-relate-interrupt-rollback(分檔:逐格執行較久)。情境與判準見 test/tools/edgeFaultScenes
// 執行:自套件根 node <mocha> test/unit-relate-interrupt.test.mjs(暫存 test/_tmp/relate-interrupt-<pid>,測完即刪;不呼叫 AI)

import assert from 'node:assert/strict'
import fs from 'node:fs'
import { STOCK_LEDGER_FILE } from './tools/captureForTest.mjs'
import { deepStore, withFault, writeMd } from './tools/summarizeForTest.mjs'
import { tmpRoot, removeRoots } from './tools/relateTestKit.mjs'
import { EDGE_SCENES, PROJECT_SCENE, AGAIN, scanEdgeScene } from './tools/edgeFaultScenes.mjs'
import { readJsonlRows, stockLedgerWriter } from '../src/core/capturePackage.mjs'
import { createRelateDomain } from '../src/domain/relateDomain.mjs'
import { makeEdge } from '../src/stores/edgeStore.mjs'
import { createCheckHasher } from '../src/stores/checkMaterial.mjs'
import { relationTypesVersionOf } from '../src/stores/edgeCheckKit.mjs'
import { queueEdgeReview, queueConflictCheck } from '../src/standards/edgeQueue.mjs'
import { planEdgeStockFix, applyEdgeStockFix, readEdgeStockLedger, rollbackEdgeStockFix } from '../src/standards/stockFix.mjs'

const DOMAIN = createRelateDomain({})
const T = '互補搭配'
const T0 = '2026-10-01T00:00:00+08:00'
const [AT, AT2, AT3] = ['2026-10-05T04:00:00+08:00', '2026-10-06T05:00:00+08:00', '2026-10-07T06:00:00+08:00']
const EMPTY = { items: [], unfixable: [], resolvable: [] }
let TMP = ''
let seq = 0

/**
 * 一條 RS3 邊(n1→n2;檢核紀錄與舊值同步)、一條須改寫理由之邊(n2→n3)、一條只剩沿革之字形之邊(n3→n1)
 * @returns {Object} 回傳 { dir, state, ledger, stores, deps, g, at:(時刻)=>deps }
 */
function env() {
    const dir = `${TMP}/e${++seq}`
    const notes = ['n1', 'n2', 'n3'].map((id) => {
        const file = `${dir}/notes/${id}.md`
        writeMd(file, { title: `標題${id}`, slug: id }, `# 標題${id}\n\n## 核心知識\n\n- 軌道之量測方法\n`)
        return { id, title: `標題${id}`, concepts: ['軌道'], category: 'c', file, createdAt: T0, relatedAt: T0 }
    })
    const E = (from, to, reason, extra = {}) => ({ ...makeEdge({ from, to, type: T, reason, nowIso: T0 }), ...extra })
    const g = {
        fix: E('n1', 'n2', '两篇都讨论轨道之量测'),
        rewrite: E('n2', 'n3', 'placeholder'),
        history: E('n3', 'n1', '兩篇皆以近日點距離之量測方法比較軌道', { history: [{ from: 'n1', to: 'n3', type: '前置概念', reason: ['旧理由之后续'], createdAt: T0 }] }),
    }
    const { hashOf } = createCheckHasher({ byId: new Map(notes.map((n) => [n.id, n])), domain: DOMAIN, typesVer: relationTypesVersionOf(DOMAIN) })
    const stores = {
        notes: deepStore(notes),
        relations: deepStore(Object.values(g)),
        holds: deepStore([]),
        checks: deepStore([{ id: `edge:${g.fix.id}`, object: 'edge', oid: g.fix.id, hash: hashOf(g.fix), results: {} }]),
    }
    const deps = { stores, dirs: { state: `${dir}/state` }, clock: { iso8: () => AT, stamp8: () => '20261005' }, domain: DOMAIN }
    return { dir, state: `${dir}/state`, ledger: `${dir}/state/${STOCK_LEDGER_FILE}`, stores, deps, g }
}
const all = (e) => Object.fromEntries(Object.entries(e.stores).map(([k, s]) => [k, structuredClone(s.dump())]))
const marksOf = (e) => (fs.existsSync(e.state) ? fs.readdirSync(e.state) : []).filter((f) => /\.edge-(apply|rollback)\.json$/.test(f))
const brief = (rows) => rows.map((r) => [r.at, r.seq, r.object])

/**
 * 某一動作完成之後之第一個動作之序(以動作名稱定位;中止於該處＝該動作已生效而其後各步皆未做)
 * @param {RegExp} re 輸入動作名稱
 * @param {Function} planOf 輸入 async (環境) => 計畫
 * @param {Object} [opt] 輸入 applyEdgeStockFix 之 opt
 * @returns {Promise} 回傳 Promise,resolve 回傳序(自 1 起)
 */
async function actionAfter(re, planOf, opt) {
    for (let i = 1; i < 200; i++) {
        const x = env()
        const plan = await planOf(x)
        const r = await withFault({ root: x.dir, stores: x.stores, mode: 'kill', at: i }, (stores) => applyEdgeStockFix({ ...x.deps, stores }, plan, opt))
        if (re.test(r.log.at(-2) ?? '')) return i
    }
    throw new Error(`找不到動作 ${re}`)
}

describe('unit-relate-interrupt', function() {

    this.timeout(600_000)

    before(() => {
        TMP = tmpRoot('relate-interrupt')
    })
    after(() => removeRoots([TMP]))

    describe('掃描工具之鑑別力', () => {

        it('植入四種缺陷(寫邊分兩次、再執行時不交付、覆寫他處改動、留下標記檔)皆列出', async () => {
            const [base] = EDGE_SCENES
            const flawed = {
                寫邊分兩次: {
                    ...base,
                    run: (w, s, turn, tell) => base.run(w, {
                        ...s,
                        relations: {
                            ...s.relations,
                            replace: async (e) => {
                                await s.relations.patch(e.id, { reason: e.reason })
                                await s.relations.replace(e)
                            }
                        }
                    }, turn, tell)
                },
                再執行時不交付: { ...base, run: (w, s, turn, tell) => base.run(w, s, turn, (r) => tell(turn ? { ...r, rows: [], affected: [] } : r)) },
                覆寫他處改動: {
                    ...base,
                    run: async (w, s, turn, tell) => {
                        await base.run(w, s, turn, tell)
                        if (turn) await s.relations.replace({ ...(await s.relations.get(w.g.fixA.id)), reason: '本作業所寫之值' })
                    }
                },
                留下標記檔: {
                    ...base,
                    run: async (w, s, turn, tell) => {
                        await base.run(w, s, turn, tell)
                        fs.writeFileSync(`${w.dir}/state/x.edge-apply.json`, '{}')
                    }
                },
            }
            const want = { 寫邊分兩次: /不同/, 再執行時不交付: /少 帳列 edge/, 覆寫他處改動: /邊 .* 被覆寫/, 留下標記檔: /一次做完而留下標記檔/ }
            for (const [name, scene] of Object.entries(flawed)) {
                // 只掃一條邊之計畫:鑑別力與項數無關
                const one = {
                    ...scene,
                    setup: async (dir) => {
                        const w = await base.setup(dir)
                        w.plan = { items: w.plan.items.filter((x) => x.id === w.g.fixA.id) }
                        return w
                    }
                }
                const r = await scanEdgeScene(one, `${TMP}/flaw`)
                assert.ok(r.bad.some((x) => want[name].test(x)), `${name}：${r.bad.slice(0, 5).join('\n') || '0 格'}`)
            }
        })

        it('植入四種缺陷(回退已回退之列、已又違反者照結案、一篇失敗即整批停下、未寫成者不在帳上)皆列出', async () => {
            const scene = (name) => EDGE_SCENES.find((x) => x.name === name)
            const [apply, back] = [scene('套用'), scene('回退（含已回退之列）')]
            const onlyPassed = async (dir) => {
                const w = await apply.setup(dir)
                w.plan = { items: [], resolvable: w.plan.resolvable }
                return w
            }
            const flawed = [
                [/又套用之邊被回退/, {
                    ...back,
                    changes: [''],
                    run: async (w, s, turn, tell) => {
                        await back.run(w, s, turn, tell)
                        await s.relations.replace({ ...(await s.relations.get(w.g.fixA.id)), reason: w.g.fixA.reason })
                    }
                }],
                [/又違反之邊之待判為 resolved/, {
                    ...apply,
                    changes: ['結案之邊改為不合格'],
                    setup: onlyPassed,
                    run: async (w, s, turn, tell) => {
                        await apply.run(w, s, turn, tell)
                        const h = await s.holds.get(`edge:${w.g.passed.id}:RS3`)
                        if (h.status === 'open') await s.holds.replace({ ...h, status: 'resolved', resolvedAt: T0, how: '未重驗' })
                    }
                }],
                [/整批拋出/, {
                    ...PROJECT_SCENE,
                    run: (w, s, turn, tell) => PROJECT_SCENE.run(w, s, turn, (r) => {
                        if (r.skipped) throw new Error('整批停下')
                        tell(r)
                    })
                }],
                [/不在帳上/, {
                    ...PROJECT_SCENE,
                    run: async (w, s, turn, tell) => {
                        await PROJECT_SCENE.run(w, s, turn, tell)
                        fs.rmSync(`${w.dir}/state/relate-dirty.json`, { force: true })
                    }
                }],
            ]
            for (const [want, x] of flawed) {
                const r = await scanEdgeScene(x, `${TMP}/flaw2`)
                assert.ok(r.bad.some((b) => want.test(b)), `${want}：${r.bad.slice(0, 5).join('\n') || '0 格'}`)
            }
        })
    })

    describe('逐格掃描:套用(每一個動作 × 拋錯、中止 × 兩次之間無改動、他處改動、結案之邊改為不合格)', () => {

        for (const again of [false, true]) {
            it(`${again ? '第二次亦失敗、第三次才正常' : '再執行一次'}:與一次做完相同,他處之改動不被覆寫,又違反者不結案(I1、I2、I3、I6)`, async () => {
                const r = await scanEdgeScene(EDGE_SCENES[0], `${TMP}/apply${again}`, again ? { again: AGAIN } : {})
                assert.ok(r.actions.length >= 120, `動作過少(情境或注入失效):${r.actions.length}`)
                assert.deepEqual([r.changes, r.cells], [['', '他處改動', '結案之邊改為不合格'], r.actions.length * 2 * 3])
                assert.deepEqual(r.bad, [])
            })
        }
    })

    describe('逐格掃描:待投影帳之投影(每一個動作 × 拋錯、中止)', () => {

        for (const again of [false, true]) {
            it(`${again ? '第二次亦失敗、第三次才正常' : '再執行一次'}:一篇之 md 失敗者其餘照做、該篇在帳上;再執行後與一次做完相同(I7)`, async () => {
                const r = await scanEdgeScene(PROJECT_SCENE, `${TMP}/project${again}`, again ? { again: AGAIN } : {})
                assert.ok(r.actions.length >= 45, `動作過少(情境或注入失效):${r.actions.length}`)
                assert.equal(r.cells, r.actions.length * 2)
                assert.deepEqual(r.bad, [])
            })
        }
    })

    describe('順序、標記檔與續作', () => {

        it('先記帳後寫(I4):每一筆寫邊、寫登錄之前其帳列已在帳上;一次做完即刪標記檔(I3)', async () => {
            const e = env()
            const seen = []
            const watch = (name) => ({
                ...e.stores[name],
                replace: async (rec) => {
                    const rows = readJsonlRows(e.ledger)
                    const id = name === 'relations' ? rec.id : `${rec.object}:${rec.oid}:${rec.std}`
                    seen.push([name, rows.some((r) => (r.hold || r.id) === id), marksOf(e).length])
                    return e.stores[name].replace(rec)
                },
                save: async (rec) => {
                    seen.push([name, readJsonlRows(e.ledger).some((r) => r.hold === rec.id), marksOf(e).length])
                    return e.stores[name].save(rec)
                }
            })
            const deps = { ...e.deps, stores: { ...e.stores, relations: watch('relations'), holds: watch('holds') } }
            const r = await applyEdgeStockFix(deps, await planEdgeStockFix(deps))
            assert.deepEqual(r.errors, [])
            assert.deepEqual([...new Set(seen.map((x) => x[0]))].sort(), ['holds', 'relations'])
            assert.ok(seen.every(([, listed, marks]) => listed && marks === 1), JSON.stringify(seen))
            assert.deepEqual(marksOf(e), [])
            assert.deepEqual(brief(r.rows), [[AT, 0, 'edge'], [AT, 1, 'edge-review'], [AT, 2, 'hold']])
        })

        it('queueEdgeReview、queueConflictCheck 之 beforeQueue:登錄之前以登錄前之記錄呼叫一次;拋錯即不登錄;不登錄者不呼叫;未給照登錄', async () => {
            const edge = { ...makeEdge({ from: 'a', to: 'b', type: T, reason: 'placeholder', nowIso: T0 }) }
            const calls = {
                queueEdgeReview: (h, o) => queueEdgeReview(h, edge, { std: 'RS2', why: 'x', at: AT, ...o }),
                queueConflictCheck: (h, o) => queueConflictCheck(h, { edgeId: edge.id, from: 'a', to: 'b', reason: 'x', at: AT, ctx: { stockStd: 'RS2' }, ...o }),
            }
            for (const [name, call] of Object.entries(calls)) {
                const holds = deepStore([])
                const got = []
                const beforeQueue = (prior) => got.push([prior?.status ?? null, holds.dump().length])
                await assert.rejects(call(holds, {
                    beforeQueue: () => {
                        throw new Error('帳寫不進')
                    }
                }), /帳寫不進/)
                assert.equal(holds.dump().length, 0, name)
                assert.equal(await call(holds, { beforeQueue }), 'queued')
                assert.equal(await call(holds, { beforeQueue }), 'exists')
                assert.deepEqual(got, [[null, 0]], name)
                // 前一段已結案者:交登錄前之記錄之複本
                const [h] = holds.dump()
                await holds.replace({ ...h, status: 'resolved', resolvedAt: AT })
                assert.equal(await call(holds, {
                    at: AT2,
                    beforeQueue: (prior) => {
                        got.push([prior.status, holds.dump().length])
                        prior.reason = '改動複本'
                    }
                }), 'queued')
                assert.deepEqual(got[1], ['resolved', 1], name)
                assert.ok(!JSON.stringify(holds.dump()).includes('改動複本'), name)
                // 同一問題已豁免者不登錄、不呼叫
                await holds.replace({ ...holds.dump()[0], status: 'waived' })
                assert.equal(await call(holds, { beforeQueue }), 'waived')
                assert.equal(got.length, 2, name)
                assert.equal(await call(deepStore([]), {}), 'queued')
            }
        })

        it('標記檔無法解析者:套用與回退皆於任何寫入之前拋出,不當成沒有未完之執行(I3)', async () => {
            const e = env()
            const plan = await planEdgeStockFix(e.deps)
            const rows = (await applyEdgeStockFix(e.deps, plan)).rows
            for (const [kind, call] of [['apply', () => applyEdgeStockFix(e.deps, plan)], ['rollback', () => rollbackEdgeStockFix(e.deps, rows)]]) {
                const mark = `${e.ledger}.edge-${kind}.json`
                fs.writeFileSync(mark, '{"ats":["2026')
                const before = [all(e), fs.readFileSync(e.ledger, 'utf8')]
                await assert.rejects(call(), new RegExp(`edge-${kind}\\.json`))
                assert.deepEqual([all(e), fs.readFileSync(e.ledger, 'utf8')], before)
                fs.rmSync(mark)
            }
        })

        it('中止於寫邊之後:以沒有任何項目之計畫再執行即補完——檢核雜湊換值、onEdgeFixed 之回傳入帳、帳列與兩端列入回傳(I5)', async () => {
            const e = env()
            const plan = await planEdgeStockFix(e.deps, { stds: ['RS3'] })
            const calls = []
            const onEdgeFixed = (before, after) => {
                calls.push([before.reason, after.reason])
                return { seen: 1 }
            }
            const one = { items: plan.items }
            const k = await actionAfter(/^relations\.replace /, () => one, { onEdgeFixed: () => ({ seen: 1 }) })
            await withFault({ root: e.dir, stores: e.stores, mode: 'kill', at: k }, (stores) => applyEdgeStockFix({ ...e.deps, stores }, one, { onEdgeFixed }))
            const written = e.stores.relations.dump().find((x) => x.id === e.g.fix.id)
            assert.deepEqual([written.reason, calls.length, marksOf(e).length], ['兩篇都討論軌道之量測', 0, 1])
            const hash0 = e.stores.checks.dump()[0].hash
            const r = await applyEdgeStockFix({ ...e.deps, clock: { iso8: () => AT2, stamp8: () => '20261006' } }, EMPTY, { onEdgeFixed })
            assert.deepEqual([r.errors, r.counts, r.affected, r.stale], [[], { RS3: 1 }, ['n1', 'n2'], []])
            assert.deepEqual(calls, [['两篇都讨论轨道之量测', '兩篇都討論軌道之量測']])
            assert.deepEqual(r.rows.map((x) => [x.at, x.id, x.seen]), [[AT2, e.g.fix.id, 1]])
            assert.deepEqual(readEdgeStockLedger(e.ledger), r.rows)
            assert.notEqual(e.stores.checks.dump()[0].hash, hash0)
            assert.deepEqual(marksOf(e), [])
        })

        it('中止於寫邊之後、檢核紀錄換值之前,而該紀錄於其間由他處推進:續作不換其雜湊(I2)', async () => {
            const planOf = async (e) => ({ items: (await planEdgeStockFix(e.deps, { stds: ['RS3'] })).items })
            const k = await actionAfter(/^relations\.replace /, planOf)
            const e = env()
            const plan = await planOf(e)
            await withFault({ root: e.dir, stores: e.stores, mode: 'kill', at: k }, (stores) => applyEdgeStockFix({ ...e.deps, stores }, plan))
            const moved = { ...e.stores.checks.dump()[0], hash: '他處核對後之雜湊' }
            await e.stores.checks.replace(moved)
            const r = await applyEdgeStockFix({ ...e.deps, clock: { iso8: () => AT2, stamp8: () => '20261006' } }, plan)
            assert.deepEqual([r.errors, r.rows.length, typeof r.rows[0].check.to, e.stores.checks.dump(), marksOf(e)], [[], 1, 'string', [moved], []])
        })

        it('中止於登錄待判之後:以同一計畫再執行,該件之帳列交付一次而不列 alreadyHeld;兩次之間已結案者不重開、不列(I1、I2)', async () => {
            // 須改寫理由之件(登錄兩席覆核)與只剩沿革之字形之件(交使用者)各一
            const plans = {
                覆核列: (p) => ({ items: p.items.filter((x) => x.object === 'edge-review') }),
                修不了者: (p) => ({ items: [], unfixable: p.unfixable }),
            }
            for (const [kind, pick] of Object.entries(plans)) {
                const planOf = async (e) => pick(await planEdgeStockFix(e.deps))
                const k = await actionAfter(/^holds\.(save|replace) /, planOf)
                for (const closed of [false, true]) {
                    const e = env()
                    const plan = await planOf(e)
                    await withFault({ root: e.dir, stores: e.stores, mode: 'kill', at: k }, (stores) => applyEdgeStockFix({ ...e.deps, stores }, plan))
                    const [h] = e.stores.holds.dump()
                    assert.deepEqual([e.stores.holds.dump().length, h.status, marksOf(e).length], [1, 'open', 1])
                    if (closed) await e.stores.holds.replace({ ...h, status: 'resolved', resolvedAt: AT, how: '兩次之間結案' })
                    const before = e.stores.holds.dump()
                    const r = await applyEdgeStockFix({ ...e.deps, clock: { iso8: () => AT2, stamp8: () => '20261006' } }, plan)
                    const [keys, counts] = closed ? [[], {}] : [[h.id], kind === '覆核列' ? { [plan.items[0].stds[0]]: 1 } : { held: 1 }]
                    assert.deepEqual([r.errors, r.rows.map((x) => x.hold), r.counts, r.alreadyHeld, e.stores.holds.dump(), marksOf(e)], [[], keys, counts, [], before, []], `${kind}${closed ? '已結案' : '未結'}`)
                    assert.equal(readEdgeStockLedger(e.ledger).length, 1)
                }
            }
        })

        it('onEdgeFixed 拋錯(I5):該條照記帳、列 errors、標記檔留著;下次(空計畫)再呼叫,成功即併入帳列而前一列作廢,標記檔刪除', async () => {
            const e = env()
            const plan = { items: (await planEdgeStockFix(e.deps, { stds: ['RS3'] })).items }
            const r1 = await applyEdgeStockFix(e.deps, plan, {
                onEdgeFixed: async () => {
                    throw new Error('快照寫不進')
                }
            })
            assert.deepEqual([r1.errors, r1.rows.length, r1.affected, marksOf(e).length], [[{ id: e.g.fix.id, object: 'edge', error: 'onEdgeFixed：快照寫不進' }], 1, ['n1', 'n2'], 1])
            const later = (iso) => ({ ...e.deps, clock: { iso8: () => iso, stamp8: () => '20261006' } })
            const r2 = await applyEdgeStockFix(later(AT2), EMPTY, { onEdgeFixed: () => ({ seen: { from: 'a', to: 'b' } }) })
            assert.deepEqual([r2.errors, r2.rows.map((x) => x.seen), readEdgeStockLedger(e.ledger).map((x) => x.seen), marksOf(e)], [[], [{ from: 'a', to: 'b' }], [{ from: 'a', to: 'b' }], []])
            // 已補完者不再呼叫
            const r3 = await applyEdgeStockFix(later(AT3), EMPTY, { onEdgeFixed: () => assert.fail('不應再呼叫') })
            assert.deepEqual([r3.rows, r3.affected], [[], []])
        })

        it('onEdgeFixed 改動傳入之物件、或回傳本模組之欄位者,邊與帳列不受影響(I5)', async () => {
            const e = env()
            const plan = { items: (await planEdgeStockFix(e.deps, { stds: ['RS3'] })).items }
            const r = await applyEdgeStockFix(e.deps, plan, {
                onEdgeFixed: (before, after) => {
                    before.reason = after.reason = '回呼所改'
                    return { at: 'x', seq: 99, id: 'x', voided: 'x', rollbackOf: 'x', rollbackOfSeq: 0, before: null, after: null }
                }
            })
            assert.deepEqual([r.errors, r.rows.map((x) => [x.at, x.seq, x.id, x.before.edge.reason, x.after.edge.reason])], [[], [[AT, 0, e.g.fix.id, '两篇都讨论轨道之量测', '兩篇都討論軌道之量測']]])
            assert.deepEqual(readEdgeStockLedger(e.ledger), r.rows)
        })

        it('同一時刻套用 → 回退 → 再套用:第二次之帳列仍有效、可再回退;他工作於同一時刻之列不重號、不被本模組之作廢列排除(I4)', async () => {
            const e = env()
            fs.mkdirSync(e.state, { recursive: true })
            const other = stockLedgerWriter(e.ledger, AT)
            for (const id of ['x', 'y']) other.log({ object: 'note', id, stds: ['SS1'], before: {}, after: {} })
            const otherRows = () => readJsonlRows(e.ledger).filter((r) => r.object === 'note').length
            const plan = { items: (await planEdgeStockFix(e.deps, { stds: ['RS3'] })).items }
            const seqs = []
            for (let i = 0; i < 2; i++) {
                const r = await applyEdgeStockFix(e.deps, plan, { onEdgeFixed: () => ({ seen: i }) })
                assert.deepEqual([r.errors, r.rows.length], [[], 1])
                const listed = readEdgeStockLedger(e.ledger, { at: AT })
                assert.deepEqual(listed, r.rows)
                seqs.push(r.rows[0].seq)
                const rb = await rollbackEdgeStockFix(e.deps, listed)
                assert.deepEqual([rb.restored, rb.errors, rb.conflicts], [1, [], []])
                assert.deepEqual([readEdgeStockLedger(e.ledger), e.stores.relations.dump().find((x) => x.id === e.g.fix.id)], [[], e.g.fix])
            }
            const nums = readJsonlRows(e.ledger).filter((r) => !r.rollbackOf && Number.isInteger(r.seq)).map((r) => r.seq)
            assert.equal(new Set(nums).size, nums.length, `重號：${nums}`)
            assert.ok(seqs[1] > seqs[0] && otherRows() === 2, String(seqs))
        })

        it('兩端之 md 仍在而讀不到:檢核紀錄是否同步無從判定,該條列 errors、不寫邊、不記帳;讀得到後照做', async () => {
            const e = env()
            const plan = { items: (await planEdgeStockFix(e.deps, { stds: ['RS3'] })).items }
            const before = all(e)
            const keep = fs.readFileSync
            fs.readFileSync = (f, ...a) => {
                if (/n1\.md$/.test(String(f))) throw Object.assign(new Error('EBUSY: resource busy or locked'), { code: 'EBUSY' })
                return keep(f, ...a)
            }
            let r = null
            try {
                r = await applyEdgeStockFix(e.deps, plan)
            }
            finally {
                fs.readFileSync = keep
            }
            assert.deepEqual([r.errors.map((x) => [x.id, x.object]), r.rows, r.affected], [[[e.g.fix.id, 'edge']], [], []])
            assert.match(r.errors[0].error, /筆記 n1 之 md 讀不到，無從判定檢核紀錄是否同步/)
            assert.deepEqual([all(e), readJsonlRows(e.ledger), marksOf(e)], [before, [], []])
            const ok = await applyEdgeStockFix(e.deps, plan)
            assert.deepEqual([ok.errors, ok.rows.length, typeof ok.rows[0].check.to], [[], 1, 'string'])
        })
    })
})
