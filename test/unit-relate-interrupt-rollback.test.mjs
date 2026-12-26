// unit-relate-interrupt-rollback.test.mjs — 邊之存量回退之中斷後重跑(套用之掃描、工具之鑑別力與單項案例見 unit-relate-interrupt)
// 規則(出自 standards/stockFix 檔頭【寫入之順序】【中斷後重跑】【回退逐列】):
//   B1 整批交付、逐列交付、帳列含已回退者與重複者三種用法,第 k 個動作拋錯、或行程於第 k 個動作之前中止者,再執行一次之後與一次做完者相同(判準同 unit-relate-interrupt 之 I1、I2);
//      第二次亦失敗者,第三次之後亦同;已回退而其後又套用之邊原樣留著(檔頭【已回退之列】)
//   B2 已附回退列而結果未交付者,其兩端於下次補交:逐列交付者於最後以空陣列再呼叫一次收取;補交只一次
//   B3 寫回之邊與處置前逐鍵相同(整筆寫入;不殘留處置所加之產出鏈)
// 執行:自套件根 node <mocha> test/unit-relate-interrupt-rollback.test.mjs(暫存 test/_tmp/relate-interrupt-rb-<pid>,測完即刪;不呼叫 AI)

import assert from 'node:assert/strict'
import fs from 'node:fs'
import { deepStore } from './tools/summarizeForTest.mjs'
import { STOCK_LEDGER_FILE } from './tools/captureForTest.mjs'
import { tmpRoot, removeRoots } from './tools/relateTestKit.mjs'
import { EDGE_SCENES, AGAIN, scanEdgeScene } from './tools/edgeFaultScenes.mjs'
import { createRelateDomain } from '../src/domain/relateDomain.mjs'
import { makeEdge } from '../src/stores/edgeStore.mjs'
import { planEdgeStockFix, applyEdgeStockFix, readEdgeStockLedger, rollbackEdgeStockFix } from '../src/standards/stockFix.mjs'

const T0 = '2026-10-01T00:00:00+08:00'
/** 回退情境必有之動作:[說明, 動作名, 最少次數] */
const KEY_ACTIONS = [
    ['寫邊', /^relations\.replace /, 2],
    ['附寫處置帳', /^(?:openSync|appendFileSync) stock-fix\.jsonl$/, 6],
    ['建標記檔', /^renameSync .*→stock-fix\.jsonl\.edge-rollback\.json$/, 1],
    ['刪標記檔', /^unlinkSync stock-fix\.jsonl\.edge-rollback\.json$/, 1],
]
let TMP = ''

describe('unit-relate-interrupt-rollback', function() {

    this.timeout(600_000)

    before(() => {
        TMP = tmpRoot('relate-interrupt-rb')
    })
    after(() => removeRoots([TMP]))

    for (const scene of EDGE_SCENES.slice(1)) {
        for (const again of [false, true]) {
            it(`${scene.name}，${again ? '第二次亦失敗、第三次才正常' : '再執行一次'}:與一次做完相同,他處之改動不被覆寫(B1)`, async () => {
                const r = await scanEdgeScene(scene, `${TMP}/${EDGE_SCENES.indexOf(scene)}${again}`, again ? { again: AGAIN } : {})
                // 情境與注入有效:寫邊、附寫處置帳、建與刪標記檔皆在注入範圍內(不以總數判:附寫一列之檔案動作數隨抓取套件之版本而異)
                for (const [what, re, min] of KEY_ACTIONS) {
                    const n = r.actions.filter((x) => re.test(x)).length
                    assert.ok(n >= min, `${what}不在注入範圍內:${n}`)
                }
                assert.deepEqual([r.changes, r.cells], [['', '他處改動'], r.actions.length * 4])
                assert.deepEqual(r.bad, [])
            })
        }
    }

    it('中止於附回退列之後:以空陣列再呼叫即補交兩端,且只補交一次;邊與處置前逐鍵相同(B2、B3)', async () => {
        const dir = `${TMP}/one`
        const edge = makeEdge({ from: 'n1', to: 'n2', type: '互補搭配', reason: '两篇都讨论轨道之量测', nowIso: T0 })
        const stores = { notes: deepStore([]), relations: deepStore([edge]) }
        const depsAt = (iso) => ({ stores, dirs: { state: `${dir}/state` }, clock: { iso8: () => iso, stamp8: () => '20261005' }, domain: createRelateDomain({}) })
        const ledger = `${dir}/state/${STOCK_LEDGER_FILE}`
        const deps = depsAt('2026-10-05T04:00:00+08:00')
        const plan = await planEdgeStockFix(deps, { stds: ['RS3'] })
        assert.deepEqual((await applyEdgeStockFix(deps, plan)).errors, [])
        const later = depsAt('2026-10-06T04:00:00+08:00')
        // 刪標記檔為最後一個動作:中止於此即[已附回退列而標記檔仍在]
        const unlink = fs.unlinkSync
        fs.unlinkSync = () => {
            throw Object.assign(new Error('EPERM: operation not permitted'), { code: 'EPERM' })
        }
        try {
            await rollbackEdgeStockFix(later, readEdgeStockLedger(ledger)).catch(() => null)
        }
        finally {
            fs.unlinkSync = unlink
        }
        assert.deepEqual([stores.relations.dump(), readEdgeStockLedger(ledger)], [[edge], []])
        const again = await rollbackEdgeStockFix(depsAt('2026-10-07T04:00:00+08:00'), [])
        assert.deepEqual([again.restored, again.affected, again.errors], [0, ['n1', 'n2'], []])
        assert.deepEqual((await rollbackEdgeStockFix(depsAt('2026-10-08T04:00:00+08:00'), [])).affected, [])
    })
})
