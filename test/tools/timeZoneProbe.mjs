// timeZoneProbe.mjs — 時區探針:於本行程之主機時區(環境變數 TZ)以固定一組輸入呼叫本套件接受時刻字串之入口,輸出 JSON
//
// unit-relate-time-params〈與主機時區無關〉以子行程於多個時區執行本檔,比對各區結果相同(語意固定者不得隨主機時區而異)。
// 直接執行:node test/tools/timeZoneProbe.mjs <暫存資料夾>(只寫該資料夾內之處置帳夾具;不連網、不呼叫 AI)

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { memStore } from './captureForTest.mjs'
import { resolveRelateSettings } from '../../src/core/relateSettings.mjs'
import { createRelateDomain } from '../../src/domain/relateDomain.mjs'
import { relateHoldDeadlineOf } from '../../src/stores/relateHolds.mjs'
import { applyEdgeStockFix, readEdgeStockLedger } from '../../src/standards/stockFix.mjs'
import { maintainRelations } from '../../src/stages/relateMaintain.mjs'
import { edgesByProvenance } from '../../src/ops/provenanceOps.mjs'

/** 餵給各入口之同一組輸入(帶時差者與不帶時差者) */
export const TIME_INPUTS = Object.freeze([
    '2026-11-08T10:00:00+08:00', '2026-11-08T02:00:00Z', '2026-11-08T02:00:00.500Z',
    '2026-11-08T10:00:00', '2026-11-08', '2026-11-08T10:00:00+0800', '2026-02-30T00:00:00Z', '2026-11-08T10:00:00.5+08:00',
])

const tried = async (fn) => {
    try {
        return await fn()
    }
    catch {
        return 'ERR'
    }
}

/**
 * 於本行程之時區跑各入口
 *
 * @param {String} dir 輸入暫存資料夾(寫入處置帳夾具)
 * @returns {Promise} 回傳 Promise，resolve 回傳 { offsets:[一月之偏移, 七月之偏移], provenanceOrder, entries:{ 輸入: 各入口之結果 } }
 * @example
 * need test in nodejs.
 */
export async function probeTimeEntries(dir) {
    fs.mkdirSync(dir, { recursive: true })
    // 產出者之 at:e1 帶 +08:00(＝02:00Z)、e2 不帶時差之舊值(依主機時區解讀者在各區落在不同時刻)、e3 帶 Z(03:00Z)
    const P = (at) => ({ v: 1, stamp: null, stage: 'relate', seat: null, provider: null, pkg: 'w-demo@1.0.0', at })
    const edges = [['e1', '2026-11-08T10:00:00+08:00'], ['e2', '2026-11-08T05:00:00'], ['e3', '2026-11-08T03:00:00Z']]
        .map(([id, at]) => ({ id, from: 'a', to: 'b', type: 't', produced: P(at), producedHistory: [P(at)] }))
    const deps = { stores: { relations: { select: async () => edges } } }
    const ledger = path.join(dir, 'stock-fix.jsonl')
    const rows = [['r1', '2026-11-08T10:00:00+08:00'], ['r2', '2026-11-08T01:00:00Z']].map(([id, at]) => ({ at, object: 'edge', id, stds: ['RS3'], changes: [], before: { edge: { id } } }))
    fs.writeFileSync(ledger, `${rows.map((r) => JSON.stringify(r)).join('\n')}\n`, 'utf8')
    const fixDeps = { stores: { relations: memStore([]), notes: memStore([]), holds: memStore([]) }, domain: createRelateDomain({}), dirs: { state: path.join(dir, 'state') } }
    const maintain = (nowIso) => maintainRelations({ stores: fixDeps.stores, edges: [], byId: new Map(), ledgers: null, domain: fixDeps.domain, stateDir: fixDeps.dirs.state, nowIso, log: { info: () => {}, warn: () => {} }, edgeReviewOn: true })

    const entries = {}
    for (const v of TIME_INPUTS) {
        entries[v] = {
            since: await tried(async () => (await edgesByProvenance(deps, { since: v })).map((x) => x.edgeId).join(',')),
            until: await tried(async () => (await edgesByProvenance(deps, { until: v })).map((x) => x.edgeId).join(',')),
            ledgerSince: await tried(() => readEdgeStockLedger(ledger, { since: v }).map((x) => x.id).join(',')),
            applyAt: await tried(async () => (await applyEdgeStockFix(fixDeps, { items: [] }, { at: v, ledgerFile: ledger })).at),
            maintain: await tried(async () => (await maintain(v)).typeOffList),
            deadlineOf: await tried(() => relateHoldDeadlineOf(v)),
            setting: await tried(() => resolveRelateSettings({ relate: { standards: { edgeReview: { deadline: v } } } }).relate.standards.edgeReview.deadline),
        }
    }
    return {
        offsets: [new Date(Date.UTC(2026, 0, 15)).getTimezoneOffset(), new Date(Date.UTC(2026, 6, 15)).getTimezoneOffset()],
        provenanceOrder: (await edgesByProvenance(deps)).map((x) => x.edgeId),
        entries,
    }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    probeTimeEntries(process.argv[2]).then((r) => process.stdout.write(JSON.stringify(r)))
}
