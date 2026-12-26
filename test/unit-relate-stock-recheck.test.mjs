// unit-relate-stock-recheck.test.mjs — 邊之存量處置:動手前以處置帳與現值重驗呼叫端所給之列、標記檔所記之列、計畫所列之結案項
// 規則(出自 standards/stockFix 檔頭【已回退之列】【中斷後重跑】【已不再違反之結案】):
//   C1 交回退之列於處置帳上已被回退、作廢或接受現值者略過:不動邊與待判、不附回退列,回傳之 skipped 列明原因、不計入 restored
//   C2 同一批內同一列給兩次者只處理一次;沒有序號之舊列以整列內容辨識;帳上沒有之列照給定者處理
//   C3 標記檔所記之未完帳列有一列不是字串、或帳上找不到(含已回退、作廢者之全部列)→ 套用與回退皆於任何寫入之前拋出,標記檔留著;只有時刻而帳上無該時刻之列者照常
//   C4 結案前以現值重驗:邊不在、或該標準之現值不是合格者不結案,列 stale;前次已結案而結果未交付者亦同(復原登錄、帳列作廢)
// 執行:自套件根 node <mocha> test/unit-relate-stock-recheck.test.mjs(暫存 test/_tmp/relate-stock-recheck-<pid>,測完即刪;不呼叫 AI)

import assert from 'node:assert/strict'
import fs from 'node:fs'
import { STOCK_LEDGER_FILE } from './tools/captureForTest.mjs'
import { deepStore } from './tools/summarizeForTest.mjs'
import { tmpRoot, removeRoots } from './tools/relateTestKit.mjs'
import { readJsonlRows } from '../src/core/capturePackage.mjs'
import { rowKeyOf } from '../src/core/summarizePackage.mjs'
import { createRelateDomain } from '../src/domain/relateDomain.mjs'
import { makeEdge } from '../src/stores/edgeStore.mjs'
import { planEdgeStockFix, applyEdgeStockFix, readEdgeStockLedger, rollbackEdgeStockFix } from '../src/standards/stockFix.mjs'

const DOMAIN = createRelateDomain({})
const T0 = '2026-10-01T00:00:00+08:00'
const AT = [5, 6, 7, 8].map((d) => `2026-10-0${d}T04:00:00+08:00`)
const GOOD = '兩篇皆以近日點距離之量測方法比較軌道'
const BAD = '两篇皆以近日点距离之量测方法比较轨道'
const EMPTY = { items: [], unfixable: [], resolvable: [] }
let TMP = ''
let seq = 0

/**
 * 兩條 RS3 邊(a、b)、一條須改寫理由之邊(c)、一條已合格而有未結待判之邊(d)
 * @returns {Object} 回傳 { dir, ledger, stores, g, key:(d 之登錄鍵), at:(序)=>deps }
 */
function env() {
    const dir = `${TMP}/e${++seq}`
    const E = (from, to, reason) => makeEdge({ from, to, type: '互補搭配', reason, nowIso: T0 })
    const g = { a: E('n1', 'n2', BAD), b: E('n2', 'n3', '两篇都讨论轨道之量测'), c: E('n3', 'n4', 'placeholder'), d: E('n1', 'n4', GOOD) }
    const key = `edge:${g.d.id}:RS3`
    const stores = {
        notes: deepStore([]),
        relations: deepStore(Object.values(g)),
        holds: deepStore([{ id: key, object: 'edge', oid: g.d.id, std: 'RS3', status: 'open', reason: '前次', next: '前次', owner: 'user', deadline: '', since: T0, at: T0, tries: 0, ctx: {} }]),
    }
    const at = (i) => ({ stores, dirs: { state: `${dir}/state` }, clock: { iso8: () => AT[i], stamp8: () => `2026100${5 + i}` }, domain: DOMAIN })
    return { dir, ledger: `${dir}/state/${STOCK_LEDGER_FILE}`, stores, g, key, at }
}
const all = (e) => [Object.values(e.stores).map((s) => s.dump()), fs.existsSync(e.ledger) ? fs.readFileSync(e.ledger, 'utf8') : '']
const edgeOf = (e, k) => e.stores.relations.dump().find((x) => x.id === e.g[k].id)
const kinds = (r) => r.skipped.map((x) => [x.object, x.id, x.kind])
const marksOf = (e) => (fs.existsSync(`${e.dir}/state`) ? fs.readdirSync(`${e.dir}/state`) : []).filter((f) => /\.edge-(apply|rollback)\.json$/.test(f))

describe('unit-relate-stock-recheck', function() {

    before(() => {
        TMP = tmpRoot('relate-stock-recheck')
    })
    after(() => removeRoots([TMP]))

    describe('已回退之列(C1、C2)', () => {

        it('回退後再套用得同一組值,又收到前次之列:略過,第二次之處置原樣留著', async () => {
            const e = env()
            const plan = { items: (await planEdgeStockFix(e.at(0), { stds: ['RS3', 'RS2'] })).items }
            const old = (await applyEdgeStockFix(e.at(0), plan)).rows
            assert.equal(old.length, 3)
            assert.equal((await rollbackEdgeStockFix(e.at(1), old)).restored, 3)
            // 時刻相同之再套用:邊之值(含產出鏈)與登錄時刻皆與前次相同,只有帳看得出是另一次處置
            const now = await applyEdgeStockFix(e.at(0), plan)
            assert.deepEqual([now.errors, now.rows.length, readEdgeStockLedger(e.ledger)], [[], 3, now.rows])
            const before = all(e)
            const rb = await rollbackEdgeStockFix(e.at(2), old)
            assert.deepEqual([rb.restored, rb.accepted, rb.conflicts, rb.errors, rb.affected], [0, 0, [], [], []])
            assert.deepEqual(kinds(rb), [...old].reverse().map((r) => [r.object, r.id, 'rolledBack']))
            assert.deepEqual(all(e), before)
            assert.equal((await rollbackEdgeStockFix(e.at(2), now.rows)).restored, 3)
            assert.deepEqual([edgeOf(e, 'a'), edgeOf(e, 'b')], [e.g.a, e.g.b])
        })

        it('作廢者、已接受現值者亦略過;略過之列載明時刻與序號', async () => {
            const e = env()
            const plan = { items: (await planEdgeStockFix(e.at(0), { stds: ['RS3'] })).items }
            // 併入回呼之回傳者:先記之列作廢、另記一列
            const r = await applyEdgeStockFix(e.at(0), plan, { onEdgeFixed: () => ({ seen: 1 }) })
            const voided = readJsonlRows(e.ledger).filter((x) => x.object === 'edge' && !x.rollbackOf && !x.seen)
            assert.equal(voided.length, 2)
            await e.stores.relations.replace({ ...edgeOf(e, 'a'), reason: '他處其後改寫之理由' })
            const acc = await rollbackEdgeStockFix(e.at(1), r.rows.filter((x) => x.id === e.g.a.id), { acceptCurrent: true })
            assert.deepEqual([acc.accepted, acc.skipped], [1, []])
            const before = all(e)
            const rb = await rollbackEdgeStockFix(e.at(2), [...voided, ...r.rows.filter((x) => x.id === e.g.a.id)], { acceptCurrent: true })
            assert.deepEqual([rb.restored, rb.accepted, rb.errors], [0, 0, []])
            assert.deepEqual(rb.skipped.map((x) => x.kind), ['accepted', 'voided', 'voided'])
            assert.deepEqual(rb.skipped[1], { id: voided[1].id, object: 'edge', at: AT[0], seq: voided[1].seq, kind: 'voided' })
            assert.deepEqual(all(e), before)
        })

        it('同一批內重複之列只處理一次:邊、待判與帳各只動一次', async () => {
            const e = env()
            const plan = await planEdgeStockFix(e.at(0))
            const { rows } = await applyEdgeStockFix(e.at(0), plan)
            assert.deepEqual(rows.map((r) => r.object).sort(), ['edge', 'edge', 'edge-review', 'hold-resolved'])
            const rb = await rollbackEdgeStockFix(e.at(1), [...rows, ...readEdgeStockLedger(e.ledger)])
            assert.deepEqual([rb.restored, rb.errors, rb.conflicts], [4, [], []])
            assert.deepEqual(kinds(rb), [...rows].reverse().map((r) => [r.object, r.id, 'duplicate']))
            assert.equal(readJsonlRows(e.ledger).filter((r) => r.rollbackOf).length, 4)
        })

        it('沒有序號之舊列:同一時刻同一邊之兩次處置內容不同者各自回退;內容相同者只處理一次', async () => {
            const e = env()
            const [r1] = (await applyEdgeStockFix(e.at(0), { items: [{ object: 'edge', id: e.g.a.id }] })).rows
            const mid = { ...edgeOf(e, 'a'), reason: '后来改写之理由' }
            const last = { ...mid, reason: '後來改寫之理由' }
            const { seq: _s, ...one } = r1
            const two = { ...one, before: { edge: mid }, after: { edge: last } }
            await e.stores.relations.replace(last)
            fs.writeFileSync(e.ledger, `${JSON.stringify(one)}\n${JSON.stringify({ ...two, before: { edge: { ...mid, reason: r1.after.edge.reason } } })}\n`)
            const rows = readEdgeStockLedger(e.ledger)
            const rb = await rollbackEdgeStockFix(e.at(1), [...rows, rows[1]])
            assert.deepEqual([rb.restored, rb.errors, rb.conflicts, rb.skipped.map((x) => [x.kind, 'seq' in x])], [2, [], [], [['duplicate', false]]])
            assert.equal(edgeOf(e, 'a').reason, e.g.a.reason)
        })

        it('帳上沒有之列(帳另置或遺失者)照給定者回退', async () => {
            const e = env()
            const { rows } = await applyEdgeStockFix(e.at(0), { items: [{ object: 'edge', id: e.g.a.id }] })
            const rb = await rollbackEdgeStockFix(e.at(1), rows, { ledgerFile: `${e.dir}/other/ledger.jsonl` })
            assert.deepEqual([rb.restored, rb.skipped, edgeOf(e, 'a')], [1, [], e.g.a])
        })

        it('中止後以同一批帳列再執行:前次已回退者列 skipped、其兩端仍補交;restored 只計本次', async () => {
            const e = env()
            const plan = { items: (await planEdgeStockFix(e.at(0), { stds: ['RS3'] })).items }
            const { rows } = await applyEdgeStockFix(e.at(0), plan)
            // 第一條邊之回退列附上之後、第二條邊寫入之前中止
            let n = 0
            const relations = {
                ...e.stores.relations,
                replace: async (x) => {
                    if (++n === 2) throw new Error('中止')
                    return e.stores.relations.replace(x)
                }
            }
            const unlink = fs.unlinkSync
            fs.unlinkSync = () => {
                throw Object.assign(new Error('EPERM: operation not permitted'), { code: 'EPERM' })
            }
            let first = null
            try {
                first = await rollbackEdgeStockFix({ ...e.at(1), stores: { ...e.stores, relations } }, rows)
            }
            finally {
                fs.unlinkSync = unlink
            }
            assert.deepEqual([first.restored, first.errors.length, marksOf(e).length], [1, 1, 1])
            const again = await rollbackEdgeStockFix(e.at(2), rows)
            assert.deepEqual([again.restored, again.errors, kinds(again)], [1, [], [['edge', rows[1].id, 'rolledBack']]])
            assert.deepEqual(again.affected.toSorted(), ['n1', 'n2', 'n3'])
            assert.deepEqual([edgeOf(e, 'a'), edgeOf(e, 'b'), marksOf(e)], [e.g.a, e.g.b, []])
        })
    })

    describe('標記檔所記之未完帳列(C3)', () => {

        const mark = (e, kind, v) => fs.writeFileSync(`${e.ledger}.edge-${kind}.json`, JSON.stringify(v))

        it('不是字串、或處置帳上找不到:套用與回退皆於任何寫入之前拋出,標記檔與帳皆不動', async () => {
            const e = env()
            const plan = await planEdgeStockFix(e.at(0))
            const { rows } = await applyEdgeStockFix(e.at(0), { items: plan.items })
            fs.appendFileSync(e.ledger, `${JSON.stringify({ at: AT[0], seq: 90, object: 'note', id: 'n1', stds: ['SS1'], before: {}, after: {} })}\n`)
            const known = rowKeyOf(rows[0])
            const calls = { apply: () => applyEdgeStockFix(e.at(1), plan), rollback: () => rollbackEdgeStockFix(e.at(1), rows) }
            for (const [kind, call] of Object.entries(calls)) {
                for (const bad of [5, null, {}, [known], '', 'x', `${AT[0]}|77|edge|${e.g.a.id}`, `${AT[1]}|${rows[0].seq}|edge|${rows[0].id}`, `${AT[0]}|90|note|n1`]) {
                    const v = { ats: [], rows: [known, bad] }
                    mark(e, kind, v)
                    const before = all(e)
                    await assert.rejects(call(), new RegExp(`未完之執行之標記檔.*edge-${kind}\\.json.*1 列.*${STOCK_LEDGER_FILE}`), `${kind} ${JSON.stringify(bad)}`)
                    assert.deepEqual([all(e), JSON.parse(fs.readFileSync(`${e.ledger}.edge-${kind}.json`, 'utf8'))], [before, v])
                }
                fs.rmSync(`${e.ledger}.edge-${kind}.json`)
            }
        })

        it('處置帳整份不在而標記檔記有未完之列 → 拋;只有時刻而帳上無該時刻之列(標記後、記帳前中止)→ 照常,標記檔用畢刪除', async () => {
            const e = env()
            const plan = { items: (await planEdgeStockFix(e.at(0), { stds: ['RS3'] })).items }
            fs.mkdirSync(`${e.dir}/state`, { recursive: true })
            mark(e, 'apply', { ats: [AT[0]], rows: [`${AT[0]}|0|edge|${e.g.a.id}`] })
            const before = all(e)
            await assert.rejects(applyEdgeStockFix(e.at(1), plan), /未完之執行之標記檔/)
            assert.deepEqual(all(e), before)
            mark(e, 'apply', { ats: [AT[0]], rows: [] })
            const r = await applyEdgeStockFix(e.at(1), plan)
            assert.deepEqual([r.errors, r.rows.length, marksOf(e)], [[], 2, []])
            mark(e, 'rollback', { ats: [AT[2]], rows: [] })
            const rb = await rollbackEdgeStockFix(e.at(3), r.rows)
            assert.deepEqual([rb.errors, rb.restored, marksOf(e)], [[], 2, []])
        })

        it('所記之列其後已被回退或作廢者照常:沒有可續作者,標記檔用畢刪除', async () => {
            const e = env()
            const { rows } = await applyEdgeStockFix(e.at(0), { items: [{ object: 'edge', id: e.g.a.id }] }, { onEdgeFixed: () => ({ seen: 1 }) })
            const keys = readJsonlRows(e.ledger).filter((x) => !x.rollbackOf).map(rowKeyOf)
            assert.equal(keys.length, 2, '前提:作廢一列、有效一列')
            await rollbackEdgeStockFix(e.at(1), rows)
            mark(e, 'apply', { ats: [], rows: keys })
            const r = await applyEdgeStockFix(e.at(2), EMPTY)
            assert.deepEqual([r.errors, r.rows, marksOf(e), edgeOf(e, 'a')], [[], [], [], e.g.a])
        })
    })

    describe('結案前以現值重驗(C4)', () => {

        const planOf = async (e) => {
            const p = await planEdgeStockFix(e.at(0))
            assert.deepEqual(p.resolvable, [{ key: e.key, id: e.g.d.id, std: 'RS3' }], '前提')
            return { resolvable: p.resolvable }
        }
        /** 預演後之改動 → 說明 */
        const CHANGES = {
            又不合格: (e) => e.stores.relations.replace({ ...e.g.d, reason: BAD }),
            已不在: (e) => e.stores.relations.del(e.g.d.id),
        }
        /** 結案已寫入而回報失敗之待判集合(帳列留待重跑,與行程於此中止同一狀態) */
        const brokenAfter = (e, calls = []) => {
            const holds = {}
            for (const [k, statusOf] of Object.entries({ replace: (h) => h.status, patch: (id, f) => f.status })) {
                holds[k] = async (...a) => {
                    calls.push(statusOf(...a))
                    await e.stores.holds[k](...a)
                    throw new Error('中止')
                }
            }
            return { ...e.stores, holds: { ...e.stores.holds, ...holds } }
        }

        for (const [name, change] of Object.entries(CHANGES)) {
            it(`預演後邊${name}:不結案、不記帳,列 stale`, async () => {
                const e = env()
                const plan = await planOf(e)
                await change(e)
                const before = all(e)
                const r = await applyEdgeStockFix(e.at(1), plan)
                assert.deepEqual([r.stale, r.resolved, r.counts, r.rows, r.errors], [[e.g.d.id], [], {}, [], []])
                assert.deepEqual([all(e), marksOf(e)], [before, []])
            })

            it(`結案後、交付結果之前中止,其間邊${name}:續作時復原登錄、帳列作廢,列 stale`, async () => {
                const e = env()
                const plan = await planOf(e)
                const hold = e.stores.holds.dump()[0]
                const calls = []
                const r0 = await applyEdgeStockFix({ ...e.at(0), stores: brokenAfter(e, calls) }, plan)
                assert.deepEqual([calls, r0.errors.length, e.stores.holds.dump()[0].status, marksOf(e).length], [['resolved'], 1, 'resolved', 1])
                await change(e)
                const r = await applyEdgeStockFix(e.at(1), plan)
                assert.deepEqual([r.stale, r.resolved, r.counts, r.rows, r.errors], [[e.g.d.id], [], {}, [], []])
                assert.deepEqual([e.stores.holds.dump(), readEdgeStockLedger(e.ledger), marksOf(e)], [[hold], [], []])
                assert.equal(readJsonlRows(e.ledger).at(-1).voided, 'reopened')
            })
        }

        it('套用時之字形政策使該標準不適用者(未能判為合格):不結案,列 stale', async () => {
            const e = env()
            const plan = await planOf(e)
            const before = all(e)
            const r = await applyEdgeStockFix({ ...e.at(1), locale: 'en' }, plan)
            assert.deepEqual([r.stale, r.resolved, r.rows, r.errors, all(e)], [[e.g.d.id], [], [], [], before])
        })

        it('續作之復原登錄失敗:帳列不作廢、留待下次,再執行一次仍復原', async () => {
            const e = env()
            const plan = await planOf(e)
            const hold = e.stores.holds.dump()[0]
            await applyEdgeStockFix({ ...e.at(0), stores: brokenAfter(e) }, plan)
            await CHANGES.又不合格(e)
            const deny = async () => {
                throw new Error('寫入失敗')
            }
            const r1 = await applyEdgeStockFix({ ...e.at(1), stores: { ...e.stores, holds: { ...e.stores.holds, replace: deny, patch: deny } } }, plan)
            assert.deepEqual([r1.errors.length, r1.resolved, e.stores.holds.dump()[0].status, readEdgeStockLedger(e.ledger).length, marksOf(e).length], [1, [], 'resolved', 1, 1])
            const r2 = await applyEdgeStockFix(e.at(2), plan)
            assert.deepEqual([r2.stale, r2.resolved, r2.errors, e.stores.holds.dump(), readEdgeStockLedger(e.ledger), marksOf(e)], [[e.g.d.id], [], [], [hold], [], []])
        })

        it('續作時邊仍合格:結案列照交付;其間使用者另行裁示者不動', async () => {
            for (const ruled of [false, true]) {
                const e = env()
                const plan = await planOf(e)
                const r0 = await applyEdgeStockFix(e.at(0), plan)
                assert.deepEqual(r0.resolved, [e.key])
                fs.writeFileSync(`${e.ledger}.edge-apply.json`, JSON.stringify({ ats: [AT[0]], rows: [] }))
                if (ruled) {
                    await e.stores.holds.patch(e.key, { status: 'waived', waivedBy: '使用者', ruling: '保留' })
                    await e.stores.relations.replace({ ...e.g.d, reason: BAD })
                }
                const before = e.stores.holds.dump()
                const r = await applyEdgeStockFix(e.at(1), EMPTY)
                assert.deepEqual([r.resolved, r.stale, r.errors, e.stores.holds.dump(), marksOf(e)], [ruled ? [] : [e.key], [], [], before, []])
            }
        })
    })
})
