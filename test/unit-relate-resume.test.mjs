// unit-relate-resume.test.mjs — 使用者維運件中斷後重跑(還原筆記、撤回改寫):於每一個寫入點中斷,再執行一次之結果須與一次做完者相同
// 規則(出自 ops/noteOps 檔頭【撤銷與還原是兩種契約】與【revertEdgeRevision】):
//   R1 restoreNote:md 已寫而記錄未入庫時中斷者,重跑以現存之 md 重算記錄之同步欄位——記錄與 md 一致(不留未同步之假象),邊、墓碑、封存同一次做完者
//   R2 revertEdgeRevision:邊已改寫而段帳未追加時中斷者(現值已是改寫前之值而帳仍為套用),重跑補帳、結案,不再改寫;現值另被改動者仍拒
// 執行:自套件根 node <mocha> test/unit-relate-resume.test.mjs(暫存 test/_tmp/relate-resume-<pid>,測完即刪;不呼叫 AI)

import assert from 'node:assert/strict'
import fs from 'node:fs'
import { recLog, removeRoots, deepStore, sweepFaults } from './tools/captureForTest.mjs'
import { tmpRoot } from './tools/relateTestKit.mjs'
import { syncPendingOf, syncFieldsOf, syncHashOf, createNoteRestoreGate, resolveSummarizeVocab, writeMd } from './tools/summarizeForTest.mjs'
import { holdKey } from '../src/core/capturePackage.mjs'
import { readMd } from '../src/core/summarizePackage.mjs'
import { createRelateDomain } from '../src/domain/relateDomain.mjs'
import { makeEdge } from '../src/stores/edgeStore.mjs'
import { appendAudit, readAuditRows, openRelateLedgers, LEDGER_FILES } from '../src/stores/relateLedgers.mjs'
import { RS5 } from '../src/stores/relateHolds.mjs'
import { RS6 } from '../src/stores/edgeReviewPolicy.mjs'
import { deleteNote, restoreNote, revertEdgeRevision } from '../src/ops/noteOps.mjs'

let TMP = ''
const AT = '2026-11-01T00:00:00+08:00'
const NOW = '2026-11-02T00:00:00+08:00'
const clock = { iso8: () => NOW, stamp8: () => '20261102' }
const DOMAIN = createRelateDomain({})
const VOC = resolveSummarizeVocab({ categories: ['c', '其他'], claimTypes: ['實證研究'], evidenceLevels: ['高', '中', '低'] })
const REVERTED_REASON = '最後一筆已是撤回（其後無新改寫）'

/** 正規化後之文字:去掉暫存根與時戳(各格之目錄不同) */
const norm = (s, dir) => String(s).replaceAll(dir, '<dir>').replaceAll(dir.replace(/\//g, '\\\\'), '<dir>')
/** 目錄下各檔(相對路徑 → 內容;帳檔之時刻以固定時鐘寫入,逐格相同) */
const filesOf = (dir, sub) => (fs.existsSync(`${dir}/${sub}`) ? fs.readdirSync(`${dir}/${sub}`).sort().map((f) => [f, norm(fs.readFileSync(`${dir}/${sub}/${f}`, 'utf8'), dir)]) : [])
const linesOf = (file, dir) => readAuditRows(file).map((r) => norm(JSON.stringify(r), dir))

/** 注入中斷之環境:deps 之集合取自呼叫者(sweepFaults 給計數之外包) */
const depsOf = (w, stores, extra = {}) => ({ stores, dirs: { state: `${w.dir}/state` }, clock, log: recLog(), domain: DOMAIN, ...extra })

describe('unit-relate-resume', function() {

    this.timeout(600_000)

    before(() => {
        TMP = tmpRoot('relate-resume')
    })
    after(() => removeRoots([TMP]))

    it('restoreNote:還原閘改寫 md(標題轉正體)之中斷於任一寫入點,再執行一次之後記錄、md、邊、墓碑、封存與一次做完者相同,記錄不留未同步之差異(R1)', async () => {
        const body = (title) => `# ${title}\n\n## 一句話重點\n\n动量之重点\n\n## 品质与证据标注\n\n- 內容類型：實證研究\n- 證據等級：中\n\n## 核心知識\n\n- 要點\n`
        const scene = {
            name: '還原',
            setup: async (dir) => {
                const file = `${dir}/notes/g.md`
                writeMd(file, { title: '动量之风险', slug: 'g', concepts: ['動量', '風險'], claim_type: '實證研究', evidence_level: '中', 標籤: '甲' }, body('动量之风险'))
                writeMd(`${dir}/notes/b.md`, { title: '標題b', slug: 'b' }, '# 標題b')
                const md = readMd(file)
                const stores = {
                    notes: deepStore([
                        { id: 'g', title: '动量之风险', concepts: ['動量', '風險'], summary: '动量之重点', category: 'c', createdAt: AT, relatedAt: AT, file, syncHash: syncHashOf(syncFieldsOf(md)) },
                        { id: 'b', title: '標題b', concepts: ['動量'], category: 'c', createdAt: AT, relatedAt: AT, file: `${dir}/notes/b.md` },
                    ]),
                    relations: deepStore([makeEdge({ from: 'g', to: 'b', type: '互補搭配', reason: '兩篇共用同一組成交量指標', nowIso: AT })]),
                    holds: deepStore([]),
                    checks: deepStore([]),
                }
                await deleteNote(depsOf({ dir }, stores), 'g', { reason: '測試刪除', project: false })
                return { dir, stores }
            },
            run: (w, stores, i) => {
                // 前次已做完(注入之失敗由套件內部吸收、封存已歸檔):再呼叫只會回「找不到封存」,不是續作之對象
                if (i > 0 && !fs.existsSync(`${w.dir}/state/deleted-notes/g.json`)) return null
                return restoreNote(depsOf(w, stores, { noteGate: createNoteRestoreGate({ stores, vocab: VOC, clock }) }), 'g', { project: false })
            },
            snapshotOf: (w) => {
                const rec = w.stores.notes.dump().find((x) => x.id === 'g') || null
                const file = `${w.dir}/notes/g.md`
                const md = fs.existsSync(file) ? readMd(file) : null
                return {
                    record: norm(JSON.stringify(rec), w.dir),
                    pending: String(!!rec && !!md && syncPendingOf(rec, md)),
                    md: md ? fs.readFileSync(file, 'utf8') : '',
                    edges: JSON.stringify(w.stores.relations.dump()),
                    tombstone: String(openRelateLedgers(`${w.dir}/state`).tombstones.has('g')),
                    archive: JSON.stringify(filesOf(w.dir, 'state/deleted-notes').map(([f]) => f.replace(/\d{8}(-\d+)?/g, 'STAMP'))),
                }
            },
        }
        const r = await sweepFaults(scene, `${TMP}/restore`)
        assert.ok(r.actions.some((a) => /^writeFileSync .*g\.md|^renameSync .*→g\.md$/.test(a)), `md 之寫入在注入範圍內:${r.actions.join(';')}`)
        assert.deepEqual(r.bad, [])
    })

    it('restoreNote:中斷後使用者改過 md 者不覆寫、不以改過之值同步記錄(留給內容同步偵測)', async () => {
        const dir = `${TMP}/edited`
        const file = `${dir}/notes/g.md`
        const title = '动量之风险'
        writeMd(file, { title, slug: 'g', concepts: ['動量', '風險'], claim_type: '實證研究', evidence_level: '中' }, `# ${title}\n\n## 一句話重點\n\n动量之重点\n\n## 品質與證據標注\n\n- 內容類型：實證研究\n- 證據等級：中\n\n## 核心知識\n\n- 要點\n`)
        const rec0 = { id: 'g', title, concepts: ['動量', '風險'], summary: '动量之重点', category: 'c', createdAt: AT, relatedAt: AT, file, syncHash: syncHashOf(syncFieldsOf(readMd(file))) }
        const stores = { notes: deepStore([rec0]), relations: deepStore([]), holds: deepStore([]), checks: deepStore([]) }
        const deps = depsOf({ dir }, stores, { noteGate: createNoteRestoreGate({ stores, vocab: VOC, clock }) })
        await deleteNote(deps, 'g', { reason: '測試刪除', project: false })
        const insert = stores.notes.insertNew
        stores.notes.insertNew = async () => {
            throw new Error('模擬中斷')
        }
        await assert.rejects(() => restoreNote(deps, 'g', { project: false }), /模擬中斷/)
        stores.notes.insertNew = insert
        const edited = fs.readFileSync(file, 'utf8').replace('# 動量之風險', '# 動量之風險(手改)').replace(/title: ".*"/, 'title: "手改之標題"')
        fs.writeFileSync(file, edited, 'utf8')
        await restoreNote(deps, 'g', { project: false })
        const rec = (await stores.notes.get('g'))
        assert.equal(fs.readFileSync(file, 'utf8'), edited, '手改之 md 不動')
        assert.equal(syncPendingOf(rec, readMd(file)), true, '記錄不以手改之值同步,留給內容同步偵測')
    })

    for (const [ledger, std, from, to, outcome] of [
        ['reeval', RS5, { type: '前置概念', reason: '兩篇皆以波動度調整部位，屬同一機制之延伸' }, { type: '互補搭配', reason: '甲之波動度目標化提供乙之部位縮放所需之波動度估計' }, 'applied'],
        ['edgeReview', RS6, { type: '前置概念', reason: '兩篇皆以波動度調整部位，屬同一機制之延伸' }, { type: '互補搭配', reason: '甲之波動度目標化提供乙之部位縮放所需之波動度估計' }, 'retype'],
    ]) {
        it(`revertEdgeRevision(${ledger}):於任一寫入點中斷,再執行一次之後邊、待判、檢核、段帳與一次做完者相同;其後再執行只回「已是撤回」(R2)`, async () => {
            const e0 = makeEdge({ from: 'a', to: 'b', ...to, nowIso: '2026-11-01T12:00:00+08:00' })
            const scene = {
                name: `撤回-${ledger}`,
                setup: async (dir) => {
                    const stores = {
                        notes: deepStore([{ id: 'a', title: '甲', createdAt: AT }, { id: 'b', title: '乙', createdAt: AT }]),
                        relations: deepStore([e0]),
                        holds: deepStore([{ id: holdKey(std.objectEdge, e0.id, std.std), object: std.objectEdge, oid: e0.id, std: std.std, status: 'open', owner: 'user', reason: 'r', next: 'n', since: AT, at: AT, tries: 0, ctx: { from: 'a', to: 'b' } }]),
                        checks: deepStore([]),
                    }
                    appendAudit(`${dir}/state/${LEDGER_FILES[ledger]}`, { at: '2026-11-01T12:00:00+08:00', note: 'a', version: AT, edgeId: e0.id, edge: { from: 'a', to: 'b', ...from }, written: to, outcome })
                    return { dir, stores }
                },
                run: (w, stores) => revertEdgeRevision(depsOf(w, stores), e0.id, { apply: true, project: false }),
                snapshotOf: (w) => ({
                    edges: JSON.stringify(w.stores.relations.dump()),
                    holds: JSON.stringify(w.stores.holds.dump().map((h) => [h.id, h.status, h.how])),
                    checks: JSON.stringify(w.stores.checks.dump()),
                    ledger: JSON.stringify(linesOf(`${w.dir}/state/${LEDGER_FILES[ledger]}`, w.dir).map((l) => JSON.parse(l)).map((x) => [x.outcome, x.written, x.revertOf, x.edge])),
                }),
                errorsOf: (r) => (r.applied || r.reason === REVERTED_REASON ? [] : [r.reason]),
            }
            const r = await sweepFaults(scene, `${TMP}/revert-${ledger}`)
            assert.ok(r.actions.some((a) => /^relations\.(patch|replace) /.test(a)), '寫邊在注入範圍內')
            assert.deepEqual(r.bad, [])
            // 一次做完者之帳:追加一列,記撤回前之值(edge)、寫回之值(written)與所撤之改寫
            const one = await scene.setup(`${TMP}/revert-once-${ledger}`)
            await scene.run(one, one.stores)
            const rows = readAuditRows(`${one.dir}/state/${LEDGER_FILES[ledger]}`)
            assert.deepEqual(rows.slice(1).map((x) => [x.outcome, x.revertOf, x.edge, x.written]), [['reverted', '2026-11-01T12:00:00+08:00', { from: 'a', to: 'b', ...to }, from]])
        })
    }

    it('revertEdgeRevision:端點筆記已不在者拒,邊不動、不追加帳', async () => {
        const dir = `${TMP}/gone`
        const from = { type: '前置概念', reason: '兩篇皆以波動度調整部位，屬同一機制之延伸' }
        const to = { type: '互補搭配', reason: '甲之波動度目標化提供乙之部位縮放所需之波動度估計' }
        const e0 = makeEdge({ from: 'a', to: 'b', ...to, nowIso: AT })
        const stores = { notes: deepStore([{ id: 'a', title: '甲' }]), relations: deepStore([e0]), checks: deepStore([]) }
        const file = `${dir}/state/${LEDGER_FILES.reeval}`
        appendAudit(file, { at: AT, note: 'a', version: AT, edgeId: e0.id, edge: { from: 'a', to: 'b', ...from }, written: to, outcome: 'applied' })
        const r = await revertEdgeRevision(depsOf({ dir }, stores), e0.id, { apply: true, project: false })
        assert.deepEqual([r.applied, r.revertible, r.reason], [false, false, '端點筆記不在（已刪除）'])
        assert.deepEqual(stores.relations.dump(), [e0])
        assert.equal(readAuditRows(file).length, 1)
    })

    it('revertEdgeRevision:現值既非套用之寫入值亦非改寫前之值(其後另被改動)仍拒,不追加帳', async () => {
        const dir = `${TMP}/other`
        const from = { type: '前置概念', reason: '兩篇皆以波動度調整部位，屬同一機制之延伸' }
        const to = { type: '互補搭配', reason: '甲之波動度目標化提供乙之部位縮放所需之波動度估計' }
        const e0 = makeEdge({ from: 'a', to: 'b', ...to, nowIso: AT })
        const stores = { notes: deepStore([{ id: 'a', title: '甲' }, { id: 'b', title: '乙' }]), relations: deepStore([{ ...e0, reason: '使用者其後另行改寫之理由' }]), checks: deepStore([]) }
        const file = `${dir}/state/${LEDGER_FILES.reeval}`
        appendAudit(file, { at: AT, note: 'a', version: AT, edgeId: e0.id, edge: { from: 'a', to: 'b', ...from }, written: to, outcome: 'applied' })
        const r = await revertEdgeRevision(depsOf({ dir }, stores), e0.id, { apply: true, project: false })
        assert.deepEqual([r.applied, r.revertible, r.reason], [false, false, '現值已非該次改寫之結果（其後另被改動，不覆寫）'])
        assert.equal(readAuditRows(file).length, 1)
    })
})
