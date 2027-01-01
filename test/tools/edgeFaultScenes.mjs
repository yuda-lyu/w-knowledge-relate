// edgeFaultScenes.mjs — 邊之存量處置與投影之中斷掃描:套用、回退(整批、逐列交付、含已回退之列)與待投影帳之投影,逐一於第 k 個磁碟或集合動作失敗後再執行一次
//   (不帶 .test. 中綴:共用層)
//
// 【一格】(作業, 第 k 個動作, 失敗之方式, 兩次之間有無他處之改動)。失敗之方式:throw 只壞該動作、kill 自該動作起全部不生效(＝行程中止);注入件取自摘要套件
//   (faultKit,經 captureForTest)。兩次執行之時刻不同(與正式之重跑相同);opt.again 給了者第二次亦失敗,第三次才正常。兩次之間之改動依作業而定(CHANGES)。
// 【判準:無他處改動】執行完之邊、待判、檢核紀錄、下游之快照、處置帳之有效列(序號除外)、狀態檔,以及交給呼叫端之結果(各次有回傳者之聯集:受影響之
//   筆記、待判、結案、帳列)皆與一次做完者相同;時刻以固定字樣取代後再比。逐列交付者每次呼叫之回傳各自交付:中止之前已回傳者呼叫端已收到,中止所在之那一次不算。
// 【判準:有他處改動】兩次之間把每條 RS3 邊之理由另改、把未結之待判一律豁免:兩者於再執行之後皆須原樣留著(不被覆寫、不被重開)。
// 【判準:結案之邊改為不合格(只在套用)】兩次之間把[已不再違反而結案]之邊改成又違反:執行完該待判須未結、帳上沒有其有效之結案列(首次已收到結案之回傳者,
//   結案與帳列須仍成對);其餘與一次做完者相同。
// 【判準:含已回退之列】交回退之帳列含[已回退而其後又以同一組值套用]之舊列與重複之列:又套用之邊與其帳列原樣留著,其餘照常回退。
// 【判準:投影】筆記 md 或另存檔之單一磁碟動作失敗者,同一次執行不拋、仍處理完其餘各篇,未寫成之篇在帳上;再執行之後 md、記錄、另存檔(檔名之日期除外)、帳
//   與一次做完者相同。
// 【下游】onEdgeFixed／onEdgeRolledBack 以一個快照集合模擬(邊 id → 簽章;動作計入注入):已換過者再次呼叫仍回同一物件(applyEdgeStockFix 之回呼契約)。
// 執行:unit-relate-interrupt.test.mjs 逐格斷言;亦可 node test/tools/edgeFaultScenes.mjs <暫存根> [作業名…] [--actions] [--again] 列出動作與不符之格。

import fs from 'node:fs'
import path from 'node:path'
import { deepStore, withFault } from './captureForTest.mjs'
import { writeMd } from './summarizeForTest.mjs'
import { isDirectRun, STATUS } from '../../src/core/capturePackage.mjs'
import { createRelateDomain } from '../../src/domain/relateDomain.mjs'
import { makeEdge } from '../../src/stores/edgeStore.mjs'
import { createCheckHasher } from '../../src/stores/checkMaterial.mjs'
import { relationTypesVersionOf } from '../../src/stores/edgeCheckKit.mjs'
import { planEdgeStockFix, applyEdgeStockFix, readEdgeStockLedger, rollbackEdgeStockFix } from '../../src/standards/stockFix.mjs'
import { RELATE_SECTION_TITLES, projectNotes } from '../../src/stores/noteProjection.mjs'
import { LEDGER_FILES, createDirtyLedger } from '../../src/stores/relateLedgers.mjs'

const DOMAIN = createRelateDomain({})
const LEDGER = 'stock-fix.jsonl'
const T0 = '2026-10-01T00:00:00+08:00'
const TURNS = ['2026-10-05T04:00:00+08:00', '2026-10-06T05:00:00+08:00', '2026-10-07T06:00:00+08:00']
const OTHER_REASON = '兩篇之結論由他處於兩次執行之間另行改寫'
const [C, T] = [DOMAIN.conflictType, '互補搭配']

const byKey = (a, b) => (a < b ? -1 : a > b ? 1 : 0)
/** 第二次執行之失敗處(--again):兩種失敗交替、位置散布;可重現 */
export const AGAIN = (k) => ({ mode: k % 2 ? 'kill' : 'throw', at: 1 + (k * 37) % 23 })
/** 鍵序無關之文字 */
const canon = (v) => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => byKey(a, b))) : x))
const sigOf = (e) => `${e.type}|${e.reason}`

/** 產出鏈之舊值(帶新值所無之 promptFp:以深合併寫入者會殘留) */
const PRODUCED = { stamp: '20261001000000', stage: 'forward', seat: 'relate.ai', provider: 'a:b', promptFp: '5118f8f40bf0dc40', at: T0 }

const md = (id) => `# 標題${id}\n\n## 一句話重點\n\n${id} 之重點\n\n## 核心知識\n\n- 軌道之量測方法\n`

/**
 * 情境:九篇筆記、九條邊——RS3 修正三條(有沿革與舊產出鏈而檢核同步、沒有產出鏈而檢核不同步、衝突型而檢核同步)、須改寫理由三條(既有邊覆核〔曾結案〕、衝突核對
 *   兩條)、只剩沿革之字形一條、合格二條(一條由計畫明給修不了之 RS2、一條有已不再違反之未結待判)
 *
 * @param {String} dir 輸入目錄
 * @returns {Object} 回傳 { dir, base:集合, plan 之材料 }
 */
async function worldOf(dir) {
    const notes = ['n1', 'n2', 'n3', 'n4', 'n5', 'n6', 'n7', 'n8', 'n9'].map((id) => {
        const file = `${dir}/notes/${id}.md`
        writeMd(file, { title: `標題${id}`, slug: id }, md(id))
        return { id, title: `標題${id}`, concepts: ['軌道'], category: 'c', file, createdAt: T0, relatedAt: T0 }
    })
    const E = (from, to, type, reason, extra = {}) => ({ ...makeEdge({ from, to, type, reason, nowIso: T0 }), ...extra })
    const old = (from, to, reason) => ({ from, to, type: '前置概念', reason, createdAt: T0 })
    const g = {
        fixA: E('n1', 'n2', T, '两篇都讨论轨道之量测', { history: [old('n2', 'n1', '先理解轨道再看量测')], produced: PRODUCED, producedHistory: [PRODUCED] }),
        fixB: E('n4', 'n6', T, '两篇之后续量测方法互相补充'),
        fixC: E('n1', 'n3', C, '甲说轨道稳定；乙说轨道不稳定，两者结论相反'),
        toRS6: E('n2', 'n3', T, 'placeholder'),
        toRS4a: E('n5', 'n6', C, '同上'),
        toRS4b: E('n3', 'n4', C, '甲篇主張週期為 37 天；乙篇主張週期無規律'),
        historyOnly: E('n7', 'n8', T, '兩篇皆以近日點距離之量測方法比較軌道', { history: [old('n8', 'n7', ['旧理由之后续'])] }),
        given: E('n8', 'n9', T, '兩篇皆以近日點距離之量測方法比較軌道'),
        passed: E('n7', 'n9', T, '兩篇皆以近日點距離之量測方法比較軌道'),
    }
    const hold = (o) => ({ object: 'edge', reason: '前次', next: '前次', owner: 'user', deadline: '', since: T0, at: T0, tries: 0, ctx: {}, id: `edge:${o.oid}:${o.std}`, ...o })
    const byId = new Map(notes.map((n) => [n.id, n]))
    const { hashOf } = createCheckHasher({ byId, domain: DOMAIN, typesVer: relationTypesVersionOf(DOMAIN) })
    const check = (e, std, hash) => ({ id: `edge:${e.id}`, object: 'edge', oid: e.id, hash, results: { [std]: { v: 1, at: T0, status: STATUS.PASS, seats: 'p1|p2' } } })
    const w = {
        dir,
        g,
        base: {
            notes: deepStore(notes),
            relations: deepStore(Object.values(g)),
            holds: deepStore([
                hold({ oid: g.toRS6.id, std: 'RS6', status: 'resolved', resolvedAt: T0, how: '前次結案' }),
                hold({ oid: g.passed.id, std: 'RS3', status: 'open' }),
            ]),
            checks: deepStore([check(g.fixA, 'RS6', hashOf(g.fixA)), check(g.fixB, 'RS6', '另有未處理之變更'), check(g.fixC, 'RS4', hashOf(g.fixC))]),
            seen: deepStore([{ id: g.fixA.id, sig: sigOf(g.fixA) }, { id: g.fixC.id, sig: sigOf(g.fixC) }]),
        },
    }
    w.plan = await planEdgeStockFix(depsOf(w, w.base, 0), {})
    w.plan.unfixable.push({ id: g.given.id, std: 'RS2', detail: '他處所給' })
    const n = [w.plan.items.filter((x) => x.object === 'edge').length, w.plan.items.filter((x) => x.object === 'edge-review').length, w.plan.unfixable.length, w.plan.resolvable.length]
    if (canon(n) !== '[3,3,2,1]') throw new Error(`情境不成立：${canon(n)}`)
    return w
}

const depsOf = (w, stores, turn) => ({ stores, dirs: { state: `${w.dir}/state` }, clock: { iso8: () => TURNS[turn], stamp8: () => `2026100${turn + 5}` }, domain: DOMAIN })

/** 下游之快照(檔頭【下游】) */
const hooksOf = (seen) => ({
    onEdgeFixed: async (before, after) => {
        const s = await seen.get(before.id)
        const [from, to] = [sigOf(before), sigOf(after)]
        if (!s || ![from, to].includes(s.sig)) return undefined
        if (s.sig === from) await seen.replace({ id: before.id, sig: to })
        return { seen: { from, to } }
    },
    onEdgeRolledBack: async (row) => {
        const s = row.seen ? await seen.get(row.id) : null
        if (s && s.sig === row.seen.to) await seen.replace({ id: row.id, sig: row.seen.from })
    },
})

const apply = (w, stores, turn) => applyEdgeStockFix(depsOf(w, stores, turn), w.plan, { onEdgeFixed: hooksOf(stores.seen).onEdgeFixed })
const rollbackOpt = (stores) => ({ onEdgeRolledBack: hooksOf(stores.seen).onEdgeRolledBack })
const ledgerRows = (w) => readEdgeStockLedger(`${w.dir}/state/${LEDGER}`)
const appliedWorldOf = async (dir) => {
    const w = await worldOf(dir)
    const r = await apply(w, w.base, 0)
    if (r.errors.length || r.rows.length !== 9) throw new Error(`前提不成立：${canon([r.errors, r.rows.length])}`)
    w.rows = r.rows
    return w
}
/** 套用後把 fixA 回退、再以同一時刻套用(值與前次全同,只有處置帳看得出是另一次);rows 仍為首次之帳列 */
const reappliedWorldOf = async (dir) => {
    const w = await appliedWorldOf(dir)
    const mine = w.rows.filter((x) => x.id === w.g.fixA.id)
    // 回退另取一時刻:與其後掃描之首次執行同時刻者,其結果會被當成該次未交付者而補交
    const back = await rollbackEdgeStockFix(depsOf(w, w.base, 0), mine, { ...rollbackOpt(w.base), at: '2026-10-04T03:00:00+08:00' })
    const r = await applyEdgeStockFix(depsOf(w, w.base, 0), { items: w.plan.items.filter((x) => x.id === w.g.fixA.id) }, { onEdgeFixed: hooksOf(w.base.seen).onEdgeFixed })
    if (mine.length !== 1 || back.restored !== 1 || r.errors.length || r.rows.length !== 1) throw new Error(`前提不成立：${canon([mine.length, back, r.errors])}`)
    w.fixedA = canon(await w.base.relations.get(w.g.fixA.id))
    return w
}

/** 待投影帳 */
const dirtyOf = (dir) => createDirtyLedger(`${dir}/state/${LEDGER_FILES.dirty}`)

/**
 * 投影之情境:六篇——須寫 md 三篇(其一曾被手改而須另存)、須清去兩章一篇、已同步而只補記錄一篇、記錄已不存在一篇——全在待投影帳上
 *
 * @param {String} dir 輸入目錄
 * @returns {Promise} 回傳 { dir, base:集合 }
 */
async function projectWorldOf(dir) {
    const E = (from, to, type, reason) => makeEdge({ from, to, type, reason, nowIso: T0 })
    const edges = [E('n1', 'n2', T, '兩篇皆以近日點距離之量測方法比較軌道'), E('n2', 'n3', C, '甲篇主張週期為 37 天；乙篇主張週期無規律')]
    const notes = ['n1', 'n2', 'n3', 'n4', 'n5'].map((id) => {
        const file = `${dir}/notes/${id}.md`
        writeMd(file, { title: `標題${id}`, slug: id }, id === 'n4' ? `${md(id)}\n## ${RELATE_SECTION_TITLES.relations}\n\n- [互補搭配] → [[n9]] 標題n9：已撤出之邊\n` : md(id))
        return { id, title: `標題${id}`, concepts: ['軌道'], category: 'c', file, createdAt: T0, relatedAt: T0, ...(id === 'n2' ? { projHash: '另有手改' } : {}) }
    })
    dirtyOf(dir).add([...notes.map((n) => n.id), 'gone'])
    return { dir, base: { notes: deepStore(notes), relations: deepStore(edges) } }
}

/**
 * 作業:{ name, setup(dir), run(w, stores, turn, tell)(每次呼叫之回傳交 tell), noticeOf(回傳) → 交給呼叫端之項目, errorsOf(回傳),
 *   changes?:Array(兩次之間之改動,CHANGES 之鍵;未給為 ['', '他處改動']), keeps?:(w)=>不符之說明之陣列(執行完另須成立者;有改動之格不查),
 *   afterFirst?:(w, first, once)=>不符之說明之陣列(只壞一個動作之首次執行之後), writesMd?:Boolean(作業改寫筆記 md:逐格還原並列入結果) }
 */
export const EDGE_SCENES = [
    {
        name: '套用',
        setup: worldOf,
        changes: ['', '他處改動', '結案之邊改為不合格'],
        run: async (w, stores, turn, tell) => tell(await apply(w, stores, turn)),
        noticeOf: (r) => [...r.affected.map((x) => `受影響 ${x}`), ...r.held.map((x) => `待判 ${x.key}`), ...r.resolved.map((x) => `結案 ${x}`), ...r.rows.map((x) => `帳列 ${x.object} ${x.id}`)],
        errorsOf: (r) => r.errors,
    },
    {
        name: '回退',
        setup: appliedWorldOf,
        run: async (w, stores, turn, tell) => tell(await rollbackEdgeStockFix(depsOf(w, stores, turn), ledgerRows(w), rollbackOpt(stores))),
        noticeOf: (r) => r.affected.map((x) => `受影響 ${x}`),
        errorsOf: (r) => [...r.errors, ...r.conflicts],
    },
    {
        name: '回退（逐列交付）',
        setup: appliedWorldOf,
        // 使用端依帳之逆序逐列交付;一列列錯者照續其餘;最後以空陣列收取前次中止者之補交
        run: async (w, stores, turn, tell) => {
            for (const rows of [...ledgerRows(w).reverse().map((x) => [x]), []]) tell(await rollbackEdgeStockFix(depsOf(w, stores, turn), rows, rollbackOpt(stores)))
        },
        noticeOf: (r) => r.affected.map((x) => `受影響 ${x}`),
        errorsOf: (r) => [...r.errors, ...r.conflicts],
    },
    {
        name: '回退（含已回退之列）',
        setup: reappliedWorldOf,
        run: async (w, stores, turn, tell) => {
            const again = w.rows.filter((x) => [w.g.fixA.id, w.g.fixB.id].includes(x.id))
            tell(await rollbackEdgeStockFix(depsOf(w, stores, turn), [...w.rows, ...again], rollbackOpt(stores)))
        },
        noticeOf: (r) => r.affected.map((x) => `受影響 ${x}`),
        errorsOf: (r) => [...r.errors, ...r.conflicts],
        keeps: (w) => {
            const edge = w.base.relations.dump().find((x) => x.id === w.g.fixA.id)
            const left = ledgerRows(w).map((x) => x.id)
            return [...(canon(edge) === w.fixedA ? [] : ['又套用之邊被回退']), ...(canon(left) === canon([w.g.fixA.id]) ? [] : [`又套用之帳列以外者應皆已回退，現為 ${canon(left)}`])]
        },
    },
]

/** 投影之作業(同一形狀;與存量處置之作業分列,格數與動作數各自斷言) */
export const PROJECT_SCENE = {
    name: '投影',
    setup: projectWorldOf,
    changes: [''],
    writesMd: true,
    run: async (w, stores, turn, tell) => {
        const dirty = dirtyOf(w.dir)
        tell(await projectNotes({ ...depsOf(w, stores, turn), log: { info: () => {}, warn: () => {} } }, dirty.ids(), { ledger: dirty }))
    },
    noticeOf: () => [],
    errorsOf: (r) => [...(r.skipped ?? []), ...r.failedSample],
    afterFirst: (w, first, once) => {
        // 帳與集合之失敗照舊拋出(整批停下);筆記 md 與另存檔之磁碟動作只影響該篇
        if (!/^\w+Sync /.test(first.fired) || first.fired.includes(LEDGER_FILES.dirty)) return []
        if (first.error) return [`一篇之 md 失敗而整批拋出 ${first.error.message}`]
        const got = resultOf(w, true)
        const left = dirtyOf(w.dir).ids()
        const undone = w.base.notes.dump().map((n) => n.id).filter((id) => [`筆記 ${id}.md`, `notes ${id}`].some((x) => got[x] !== once.result[x]))
        return [...(undone.length > 1 ? [`首次執行未處理 ${undone.join('、')}`] : []), ...undone.filter((id) => !left.includes(id)).map((id) => `未寫成之 ${id} 不在帳上`)]
    },
}

const plain = (w, text) => text.replaceAll(w.dir, '<夾>').replace(/\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)/g, '<時刻>')

/** 執行完之結果:項目 → 文字(檔頭【判準】);md:另列筆記 md 與另存檔 */
function resultOf(w, md = false) {
    const out = {}
    for (const [name, store] of Object.entries(w.base)) for (const r of store.dump()) out[`${name} ${r.id}`] = plain(w, canon(r))
    const state = `${w.dir}/state`
    const files = fs.existsSync(state) ? fs.readdirSync(state, { recursive: true }).map((f) => String(f).replace(/\\/g, '/')).filter((f) => fs.statSync(`${state}/${f}`).isFile()) : []
    if (md) for (const f of fs.readdirSync(`${w.dir}/notes`).filter((x) => !x.endsWith('.tmp'))) out[`筆記 ${f}`] = plain(w, fs.readFileSync(`${w.dir}/notes/${f}`, 'utf8'))
    out['處置帳之有效列'] = (files.includes(LEDGER) ? ledgerRows(w) : []).map(({ seq, ...r }) => plain(w, canon(r))).sort(byKey).join('\n')
    // 原子寫入之暫存檔於中止時會留下,不屬結果
    for (const f of files.filter((x) => x !== LEDGER && !x.endsWith('.tmp'))) out[`狀態檔 ${f.replace(/-2026\d{4}(?=\.md$)/, '-<日>')}`] = plain(w, fs.readFileSync(`${state}/${f}`, 'utf8'))
    return out
}

/** 他處於兩次執行之間之改動;回傳仍原樣留著與否之檢查 */
async function changeElsewhere(w) {
    const ids = [w.g.fixA.id, w.g.fixB.id, w.g.fixC.id]
    for (const id of ids) await w.base.relations.replace({ ...(await w.base.relations.get(id)), reason: OTHER_REASON })
    const open = w.base.holds.dump().filter((h) => h.status === 'open')
    for (const h of open) await w.base.holds.replace({ ...h, status: 'waived', waivedAt: T0, waivedBy: '使用者', ruling: '保留' })
    return () => [
        ...w.base.relations.dump().filter((e) => ids.includes(e.id) && e.reason !== OTHER_REASON).map((e) => `邊 ${e.id} 被覆寫`),
        ...w.base.holds.dump().filter((h) => open.some((x) => x.id === h.id) && h.status !== 'waived').map((h) => `待判 ${h.id} 之豁免被改寫`),
    ]
}

/** 已不再違反而結案之邊(passed)於兩次之間又違反;回傳執行完之檢查(檔頭【判準:結案之邊改為不合格】) */
async function breakPassed(w, first, once) {
    const id = w.g.passed.id
    const key = `edge:${id}:RS3`
    await w.base.relations.replace({ ...(await w.base.relations.get(id)), reason: '两篇之后续量测方法互相补充' })
    const told = first.told.some((r) => r.resolved.includes(key))
    return () => {
        const status = w.base.holds.dump().find((h) => h.id === key).status
        const row = ledgerRows(w).some((r) => r.id === key || r.id === id)
        const got = resultOf(w)
        const mine = (x) => x.includes(id)
        const lines = (r) => r['處置帳之有效列'].split('\n').filter((x) => !mine(x)).join('\n')
        return [
            ...((told ? (status === 'resolved') === row : status === 'open' && !row) ? [] : [`又違反之邊之待判為 ${status}、結案列${row ? '仍有效' : '不在'}（首次${told ? '已' : '未'}回傳結案）`]),
            ...Object.keys(once.result).filter((x) => !mine(x) && x !== '處置帳之有效列' && got[x] !== once.result[x]).map((x) => `${x} 不同`),
            ...(lines(got) === lines(once.result) ? [] : ['處置帳之其他有效列不同']),
        ]
    }
}

/** 兩次執行之間之改動:名稱 → (w, first, once) => 執行完之檢查(null＝無改動) */
const CHANGES = { '': null, '他處改動': changeElsewhere, '結案之邊改為不合格': breakPassed }

const setOf = (scene, results) => [...new Set(results.flatMap(scene.noticeOf))].sort(byKey)
const marksOf = (state) => (fs.existsSync(state) ? fs.readdirSync(state) : []).filter((f) => /-(apply|rollback)\.json$/.test(f))
const diffOf = (a, b) => [...a.filter((x) => !b.includes(x)).map((x) => `少 ${x}`), ...b.filter((x) => !a.includes(x)).map((x) => `多 ${x}`)]

/**
 * 掃描一個作業之每一格(檔頭【一格】)
 *
 * @param {Object} scene 輸入 EDGE_SCENES 之一項或 PROJECT_SCENE
 * @param {String} root 輸入暫存目錄(用畢即刪)
 * @param {Object} [opt={}] 輸入 { again:(k)=>({ mode, at })(第二次執行之失敗處) }
 * @returns {Promise} 回傳 Promise,resolve 回傳 { name, actions:Array(一次做完之動作), changes:Array(兩次之間之改動), cells:Integer(動作 × 2 種失敗 × 改動), bad:Array(不符之格之說明) }
 */
export async function scanEdgeScene(scene, root, opt = {}) {
    // 一次執行;told:呼叫端收到之回傳。中止所在之那一次呼叫即使有回傳(錯誤已逐列攔下,或中止於最後之清理)亦不算收到
    const turnOf = async (w, i, fault = {}) => {
        const told = []
        const r = await withFault({ root: w.dir, stores: w.base, ...fault }, (stores) => scene.run(w, stores, i, (x) => told.push(x)))
        if (r.killed && told.length && (marksOf(`${w.dir}/state`).length || scene.errorsOf(told.at(-1)).length)) told.pop()
        return { ...r, told }
    }
    const dir = path.resolve(root).replace(/\\/g, '/')
    fs.mkdirSync(dir, { recursive: true })
    const world = await scene.setup(dir)
    const md = scene.writesMd === true
    const changes = scene.changes ?? ['', '他處改動']
    const keeps = scene.keeps ?? (() => [])
    // 情境只建一次,每格由此還原(集合之記錄與狀態檔;筆記 md 只有改寫它之作業才還原)
    const state = `${dir}/state`
    const rows0 = Object.entries(world.base).map(([k, s]) => [k, s.dump()])
    const files0 = fs.existsSync(state) ? fs.readdirSync(state).map((f) => [f, fs.readFileSync(`${state}/${f}`)]) : []
    const notes = `${dir}/notes`
    const mds0 = md ? fs.readdirSync(notes).map((f) => [f, fs.readFileSync(`${notes}/${f}`)]) : []
    const inWorld = (fn) => {
        fs.rmSync(state, { recursive: true, force: true })
        if (md) {
            fs.rmSync(notes, { recursive: true, force: true })
            fs.mkdirSync(notes)
            for (const [f, text] of mds0) fs.writeFileSync(`${notes}/${f}`, text)
        }
        if (files0.length) fs.mkdirSync(state)
        for (const [f, text] of files0) fs.writeFileSync(`${state}/${f}`, text)
        return fn({ ...world, base: Object.fromEntries(rows0.map(([k, rows]) => [k, deepStore(rows)])) })
    }
    const once = await inWorld(async (w) => {
        const r = await turnOf(w, 0)
        if (r.error) throw r.error
        const errs = r.told.flatMap(scene.errorsOf)
        if (errs.length) throw new Error(`${scene.name}：沒有注入之執行即列錯：${canon(errs)}`)
        return { log: r.log, result: resultOf(w, md), notice: setOf(scene, r.told), marks: marksOf(state), kept: keeps(w) }
    })
    const bad = [...(once.marks.length ? [`一次做完而留下標記檔：${once.marks.join('、')}`] : []), ...once.kept.map((x) => `一次做完者 ${x}`)]
    let cells = 0
    for (let k = 1; k <= once.log.length; k++) {
        for (const mode of ['throw', 'kill']) {
            for (const change of changes) {
                cells++
                const why = await inWorld(async (w) => {
                    const first = await turnOf(w, 0, { mode, at: k })
                    if (!first.fired) return ['未觸發']
                    const early = mode === 'throw' ? scene.afterFirst?.(w, first, once) ?? [] : []
                    if (early.length) return early
                    const kept = change ? await CHANGES[change](w, first, once) : null
                    const mid = opt.again ? await turnOf(w, 1, opt.again(k)) : null
                    const last = await turnOf(w, mid ? 2 : 1)
                    if (last.error) return [`重跑拋錯 ${last.error.message}`]
                    if (kept) return kept()
                    const errs = last.told.flatMap(scene.errorsOf)
                    const out = errs.length ? [`重跑列錯 ${canon(errs)}`] : []
                    const got = resultOf(w, md)
                    out.push(...keeps(w))
                    out.push(...[...new Set([...Object.keys(once.result), ...Object.keys(got)])].filter((x) => once.result[x] !== got[x]).map((x) => `${x} 不同`))
                    out.push(...diffOf(once.notice, setOf(scene, [first, mid, last].flatMap((r) => r?.told ?? []))))
                    return out
                })
                if (why.length) bad.push(`k=${k} ${mode}${change ? `＋${change}` : ''} [${once.log[k - 1]}] ${why.join('；')}`)
            }
        }
    }
    fs.rmSync(dir, { recursive: true, force: true })
    return { name: scene.name, actions: once.log, changes, cells, bad }
}

if (isDirectRun(import.meta.url)) {
    const [root, ...rest] = process.argv.slice(2)
    if (!root) throw new Error('需要暫存根目錄')
    const names = rest.filter((x) => !x.startsWith('--'))
    const opt = rest.includes('--again') ? { again: AGAIN } : {}
    for (const scene of [...EDGE_SCENES, PROJECT_SCENE].filter((x) => !names.length || names.includes(x.name))) {
        const r = await scanEdgeScene(scene, path.join(root, scene.name), opt)
        console.log(`${r.name}：動作 ${r.actions.length}、掃 ${r.cells} 格、不符 ${r.bad.length} 格`)
        if (rest.includes('--actions')) r.actions.forEach((a, i) => console.log(`    ${i + 1} ${a}`))
        for (const b of r.bad) console.log(`  ${b}`)
    }
}

export default { EDGE_SCENES, PROJECT_SCENE, scanEdgeScene }
