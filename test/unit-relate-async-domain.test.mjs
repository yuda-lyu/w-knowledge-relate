// unit-relate-async-domain.test.mjs — 注入之 domain 之提示詞函數可回傳 Promise:每一處皆等待其完成才送出
// 規則(出自 stages 各段之 JSDoc 與 README §7):
//   D1 domain 之 buildPrompt、buildReevalPrompt、buildConflictCheckPrompt、buildEdgeReviewPrompt 可回傳字串或 Promise;AI 收到之提示詞一律為字串,呼叫之次序、次數、席位、
//      報告、日誌與落庫結果和同步之 domain 完全相同(正向、反向、輪巡;重評、衝突核對、既有邊覆核各三席)
//   D2 組字被拒絕者不送出該次呼叫;該批計失敗,其餘段照跑
//   D3 重評之第三席:等待組字期間並行之頁已遇第三席中止者,不再叫第三席
// 執行:自套件根 node <mocha> test/unit-relate-async-domain.test.mjs(暫存 test/_tmp/relate-async-domain-<pid>,測完即刪;不呼叫 AI)

import assert from 'node:assert/strict'
import fs from 'node:fs'
import { memStore, recLog } from './tools/captureForTest.mjs'
import { bagCtx, writeMd } from './tools/summarizeForTest.mjs'
import { tmpRoot, removeRoots, scriptedAi, relateAnswer } from './tools/relateTestKit.mjs'
import { resolveRelateSettings } from '../src/core/relateSettings.mjs'
import { createRelateDomain } from '../src/domain/relateDomain.mjs'
import { makeEdge } from '../src/stores/edgeStore.mjs'
import { stageRelate } from '../src/stages/relateStage.mjs'

const NOW = '2026-10-05T10:00:00+08:00'
const OLD = '2026-01-05T00:00:00+08:00'
const V = '2026-02-01T00:00:00+08:00'
const DOMAIN = createRelateDomain({})
const C = DOMAIN.conflictType
const [T0, T1] = DOMAIN.relationTypes.filter((t) => t !== C)
const REASON = '兩篇皆以波動度調整部位，屬同一機制之延伸'
let TMP = ''

/** 提示詞函數改為回傳 Promise(過一個計時器回合才完成)之同一 domain;其餘成員不變;edit 可改寫個別成員之結果 */
const asyncOf = (domain, edit = {}) => Object.fromEntries(Object.entries(domain).map(([k, f]) => [k, /^build\w*Prompt$/.test(k)
    ? async (...a) => {
        const s = f(...a)
        await new Promise((resolve) => setTimeout(resolve, 1))
        return edit[k] ? edit[k](s) : s
    }
    : f]))

/**
 * 一輪關聯子階段,六段皆有工作:n1 未關聯(正向;反向之舊筆記)、n2～n5 已關聯(輪巡)、n6 內容已更新而有兩條邊(重評)、一條衝突邊(核對)、三條一般邊(覆核)
 *
 * @param {Object} domain 輸入 domain
 * @param {String} tag 輸入情境名(暫存夾)
 * @param {Function} [answer] 輸入 (role, callOpt, items) => 作答(未給者:第一席 keep、第二席 retire、第三席 keep)
 * @param {Integer} [pageSize=1] 輸入重評一頁之邊數
 * @returns {Object} 回傳 { calls:[[角色, 席位, 提示詞]], report, log, stores }
 */
async function runWith(domain, tag, answer, pageSize = 1) {
    const dir = `${TMP}/${tag}`
    const notes = memStore(['n1', 'n2', 'n3', 'n4', 'n5', 'n6'].map((id) => {
        const file = `${dir}/notes/${id}.md`
        writeMd(file, { title: `標題${id}`, slug: id }, `# 標題${id}\n\n## 一句話重點\n\n${id} 之重點\n\n## 核心知識\n\n- ${id} 之要點`)
        // n5 不在 n1 之正向候選(前 3 名為 n2～n4),而 n1 在 n5 之前 3 名 → 反向
        const concepts = { n1: ['p', 'q', 'r', 's'], n5: ['p', 'q'], n6: ['p'] }[id] || ['p', 'r', 's']
        const extra = { n1: { relatedAt: '', createdAt: '2026-09-01T00:00:00+08:00' }, n6: { knowledgeChangedAt: V, relatedKnowledgeAt: V } }[id]
        return { id, title: `標題${id}`, category: 'c', summary: `${id} 之重點`, concepts, createdAt: '2026-01-01T00:00:00+08:00', relatedAt: '2026-03-01T00:00:00+08:00', file, ...extra }
    }))
    const E = (from, to, type) => makeEdge({ from, to, type, reason: type === C ? '甲說高波動期失效；乙說高波動期更強' : REASON, nowIso: OLD })
    const relations = memStore([E('n6', 'n2', T0), E('n3', 'n6', T1), E('n4', 'n5', C), E('n2', 'n3', T0), E('n3', 'n4', T1)])
    const [holds, checks] = [memStore(), memStore()]
    const calls = []
    const verdict = (seat) => (seat === 'second' ? 'retire' : 'keep')
    const ai = scriptedAi((role, prompt, co, items) => {
        calls.push([role, co.segment === undefined ? '' : `${co.segment}:${co.seat}`, typeof prompt === 'string' ? prompt : `〔不是字串：${Object.prototype.toString.call(prompt)}〕`])
        const own = answer?.(role, co, items)
        if (own !== undefined) return own
        if (role === 'relate') return relateAnswer(items, { 標題n1: [{ to: '標題n2', type: T0, reason: REASON }] })
        const why = '兩篇只是題材撞名，沒有共同的機制或參數'
        if (role === 'reeval') return items.map((t) => ({ index: t.index, verdicts: t.neighbors.map((n) => ({ to: n.slug, verdict: verdict(co.seat), reason: why })) }))
        return items.map((t) => ({ index: t.index, verdict: verdict(co.seat), reason: why }))
    })
    const settings = resolveRelateSettings({
        ai: { parallel: 2, timeoutMs: 300_000, providerTimeouts: {} },
        relate: {
            rounds: 1,
            notesPerCall: 2,
            candidatesPerNote: 3,
            ai: { use: 's:f' },
            reverse: { perRun: 2 },
            rotation: { perRun: 2 },
            reeval: { perRun: 2, pageSize, ai: { first: { use: 's:a' }, second: { use: 's:b' }, third: { use: 's:c' } } },
            standards: { conflictCheck: { enabled: true, perRun: 5 }, edgeReview: { enabled: true, perRun: 5 }, ai: { first: { use: 's:a' }, second: { use: 's:b' }, third: { use: 's:c' } } },
        },
    })
    const log = recLog()
    const clock = { iso8: () => NOW, ymd8: () => '2026-10-05', stamp8: () => '20261005100000' }
    const deps = { stores: { notes, relations, holds, checks }, settings, ai: null, clock, dirs: { state: `${dir}/state`, relations: `${dir}/relations` }, domains: { relate: domain } }
    const r = await stageRelate({ callAI: ai.callJson }).run(bagCtx(deps, log))
    const stateOf = () => fs.readdirSync(`${dir}/state`).sort().map((f) => [f, fs.readFileSync(`${dir}/state/${f}`, 'utf8')])
    const rows = {}
    for (const [k, s] of Object.entries(deps.stores)) rows[k] = await s.select()
    return JSON.parse(JSON.stringify({ calls, stats: r.stats, detail: r.detail, log: log.lines, rows, state: stateOf() }).replaceAll(dir, '<dir>'))
}

describe('unit-relate-async-domain', function() {

    before(() => {
        TMP = tmpRoot('relate-async-domain')
    })
    after(() => removeRoots([TMP]))

    it('六段(三席者三席皆叫):回傳 Promise 之 domain 與同步者之提示詞、呼叫、報告、日誌、落庫結果完全相同(D1)', async () => {
        const a = await runWith(DOMAIN, 'sync')
        const b = await runWith(asyncOf(DOMAIN), 'async')
        const seats = [...new Set(a.calls.map(([role, seat]) => `${role} ${seat}`))].sort()
        const want = ['conflictCheck', 'edgeReview', 'reeval'].flatMap((x) => ['first', 'second', 'third'].map((s) => `${x} ${x}:${s}`))
        assert.deepEqual(seats.filter((x) => !x.startsWith('relate ')), want)
        assert.deepEqual(seats.filter((x) => x.startsWith('relate ')), ['relate forward:proposer', 'relate reverse:proposer', 'relate rotation:proposer'])
        assert.ok(a.calls.every(([, , p]) => p.length > 100 && !p.startsWith('〔')), '對照組之提示詞為字串')
        assert.deepEqual(b.calls.filter(([, , p]) => p.startsWith('〔')), [], 'AI 收到之提示詞皆為字串')
        assert.deepEqual(b, a)
    })

    it('重評一頁多條邊:第二席收到的是次序打散之提示詞,與同步之 domain 相同(D1)', async () => {
        const a = await runWith(DOMAIN, 'page-sync', undefined, 4)
        const b = await runWith(asyncOf(DOMAIN), 'page-async', undefined, 4)
        const [first, second] = ['first', 'second'].map((s) => a.calls.filter(([, seat]) => seat === `reeval:${s}`).map(([, , p]) => p))
        assert.deepEqual([first.length, second.length], [1, 1])
        assert.notEqual(second[0], first[0], '前提:兩席之邊之次序不同')
        assert.deepEqual(b, a)
    })

    it('組字被拒絕:該次呼叫不送出、計失敗,其餘段照跑(D2)', async () => {
        const bad = asyncOf(DOMAIN, { buildReevalPrompt: () => Promise.reject(new Error('組字失敗')) })
        const r = await runWith(bad, 'reject')
        assert.deepEqual([r.calls.some(([role]) => role === 'reeval'), r.calls.some(([role]) => role === 'edgeReview'), r.stats.fail > 0], [false, true, true])
        assert.ok(r.log.some((l) => /組字失敗/.test(l)), r.log.join('\n'))
    })

    it('重評之第三席:並行之兩頁同時等待組字,先完成者之第三席中止(額度)後,另一頁不再叫第三席(D3)', async () => {
        let n = 0
        // 第三席之提示詞(第三次起):第二頁較慢完成,此時第一頁之第三席已中止
        const slow = {
            ...asyncOf(DOMAIN),
            buildReevalPrompt: async (items) => {
                const s = DOMAIN.buildReevalPrompt(items)
                const mine = ++n
                await new Promise((resolve) => setTimeout(resolve, mine <= 4 ? 1 : mine === 5 ? 5 : 60))
                return s
            }
        }
        const r = await runWith(slow, 'third', (role, co) => (role === 'reeval' && co.seat === 'third' ? 'skip' : undefined))
        assert.equal(n, 6, '前提:兩頁皆組第三席之提示詞')
        assert.equal(r.calls.filter(([, seat]) => seat === 'reeval:third').length, 1)
    })
})
