// unit-relate-note-file.test.mjs — 寫回既有之筆記 md:屬性區塊有問題者略過、寫入當下全文與讀到者不同即不寫(投影、筆記還原)
// 規則(出自 stores/noteProjection 檔頭【寫入前之兩道查核】、ops/noteOps 檔頭【寫回既有之筆記 md】):
//   N1 須改寫之篇,其 md 屬性區塊讀不到或不完整 → 不寫檔、不另存、不改記錄、留帳;projectNotes 之 frontMissing 與 skipped 列明,一行 WARN(必看字樣)。修正後下次投影即補
//   N2 內容本無須改寫之篇不受 N1 影響(照出帳)
//   N3 讀取後、寫入前 md 被改動(含長度與修改時刻皆相同者、檔案被刪者)→ 不寫檔、不另存、不改記錄、留帳;mdChanged 與 skipped 列明,一行 WARN(已知類)。下次以改動後之內容投影
//   N4 還原筆記:現存之 md 於筆記標準判定期間被改動、原本不在而其間出現者 → 拋,md 不動、記錄不入庫;重新執行即依現況還原
//   N5 還原筆記:須寫回修正而屬性區塊有問題者 → 拋(預演列 refused),先於任何寫入
//   N6 寫檔失敗(筆記正被他程式開著等)只影響該篇:md 維持原內容、不留另存檔、不改記錄、留帳,writeFailed 與 skipped(含錯誤代碼)列明,一行 WARN(已知類),其後各篇照投影;
//      筆記集合寫入失敗仍拋,已知未寫成者先入帳
//   N7 給了待投影帳者,未寫成之篇(讀不到、屬性區塊有問題、被改動、寫檔失敗)一律入帳——原本不在帳內者亦然(projectAll 之 all);backlog 隨之反映
//   N8 總覽寫檔失敗:子階段記失敗並記待重建(只因重標而重建者亦然),下輪即補
//   N9 比對與寫入之間沒有等待;src 內改寫筆記 md 者皆經摘要套件之 replaceNoteFile(直接寫檔之站點逐一列明)
// 執行:自套件根 node <mocha> test/unit-relate-note-file.test.mjs(暫存 test/_tmp/relate-note-file-<pid>,測完即刪;不呼叫 AI)

import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { memStore, genClockTZ, recLog, lexSource, sourceFilesOf } from './tools/captureForTest.mjs'
import { bagCtx, writeMd } from './tools/summarizeForTest.mjs'
import { PKG_ROOT, tmpRoot, removeRoots } from './tools/relateTestKit.mjs'
import { readMd, SUMMARIZE_CTX_FLAGS } from '../src/core/summarizePackage.mjs'
import { createRelateDomain } from '../src/domain/relateDomain.mjs'
import { makeEdge } from '../src/stores/edgeStore.mjs'
import { openRelateLedgers, indexDirtyOf } from '../src/stores/relateLedgers.mjs'
import { projectNote, projectNotes, sectionsHashOf } from '../src/stores/noteProjection.mjs'
import { stageRelateProject } from '../src/stages/projectStage.mjs'
import { stageRelationIndex } from '../src/stages/relationIndexStage.mjs'
import { relateSummaryOf } from '../src/relateObject.mjs'
import { projectAffected } from '../src/ops/projectOps.mjs'
import { deleteNote, undoDeleteNote, restoreNote, projectAll } from '../src/ops/noteOps.mjs'
import { RELATE_LOG_KNOWN, RELATE_LOG_MUST_SEE } from '../src/logContract.mjs'

const DOMAIN = createRelateDomain({})
const AT = '2026-10-01T00:00:00+08:00'
const BODY = '# 標題\n\n## 核心知識\n\n- 要點'
const clock = genClockTZ('Asia/Taipei')
let TMP = ''
let seq = 0

/** 屬性區塊有問題之 md 全文 → 說明 */
const BAD_FRONT = {
    沒有區塊: [BODY, /讀不到屬性區塊/],
    區塊未關閉: [`---\ntitle: "標題"\n\n${BODY}`, /讀不到屬性區塊/],
    起首另有一段: [`---\ncategory: "c"\n---\n\n---\ntitle: "標題"\n---\n\n${BODY}`, /本文起首另有一段屬性區塊/],
    沒有標題: [`---\ncategory: "c"\n---\n\n${BODY}`, /沒有標題/],
    概念分行列出: [`---\ntitle: "標題"\nconcepts:\n  - 甲\n  - 乙\n---\n\n${BODY}`, /concepts 讀不成陣列/],
}

/**
 * 筆記 n1～n3(有 md)與邊 n1–n2;記錄帶上次投影之雜湊(與現況不符:照寫即另存手改)
 * @returns {Object} 回傳 { dir, deps, notes, file:(id)=>路徑, ledgers, log, manual:()=>另存檔名陣列 }
 */
async function env() {
    const dir = `${TMP}/e${++seq}`
    const file = (id) => `${dir}/notes/${id}.md`
    const notes = memStore(['n1', 'n2', 'n3'].map((id) => {
        writeMd(file(id), { title: `標題${id}`, slug: id, concepts: ['甲'] }, BODY)
        return { id, title: `標題${id}`, concepts: ['甲'], category: 'c', file: file(id), createdAt: AT, relatedAt: AT, projHash: '上次之雜湊' }
    }))
    const relations = memStore([makeEdge({ from: 'n1', to: 'n2', type: '互補搭配', reason: '兩篇共用同一量測方法', nowIso: AT })])
    const log = recLog()
    const deps = { stores: { notes, relations }, dirs: { state: `${dir}/state` }, clock, log, domain: DOMAIN }
    const ledgers = openRelateLedgers(deps.dirs.state)
    ledgers.touch(['n1', 'n2', 'n3'])
    const manual = () => (fs.existsSync(`${dir}/state/relate-manual`) ? fs.readdirSync(`${dir}/state/relate-manual`) : [])
    return { dir, deps, notes, file, ledgers, log, manual }
}
/**
 * 期間內改名至指定檔者一律 EPERM(Windows:目標正被他程式開著)
 * @param {RegExp} re 輸入目標路徑
 * @param {Function} fn 輸入作業 async () => 結果
 * @returns {Promise} 回傳 fn 之結果
 */
async function whileOpen(re, fn) {
    const real = fs.renameSync
    fs.renameSync = (from, to) => {
        if (re.test(String(to).replaceAll('\\', '/'))) throw Object.assign(new Error(`EPERM: operation not permitted, rename '${from}' -> '${to}'`), { code: 'EPERM' })
        return real(from, to)
    }
    try {
        return await fn()
    }
    finally {
        fs.renameSync = real
    }
}
const pendingOf = (e) => openRelateLedgers(e.deps.dirs.state).dirty.ids().sort()
const warnsOf = (e) => e.log.lines.filter((l) => /^WARN/.test(l))
const matchAny = (list, line) => list.filter((x) => new RegExp(x).test(line))
/** 記錄之標題被讀取時(本篇已讀、尚未寫)執行 fn 一次 */
const onTitleRead = (rec, fn) => {
    const title = rec.title
    let done = false
    return Object.defineProperty(rec, 'title', {
        enumerable: true,
        get: () => {
            if (!done) {
                done = true
                fn()
            }
            return title
        }
    })
}

describe('unit-relate-note-file', function() {

    before(() => {
        TMP = tmpRoot('relate-note-file')
    })
    after(() => removeRoots([TMP]))

    describe('投影', () => {

        for (const [name, [text, why]] of Object.entries(BAD_FRONT)) {
            it(`屬性區塊有問題(${name}):該篇不寫、不另存、記錄不改、留帳並列明,其餘照投影;修正後下次即補(N1)`, async () => {
                const e = await env()
                fs.writeFileSync(e.file('n1'), text)
                const rec = await e.notes.get('n1')
                const det = await projectNotes(e.deps, e.ledgers.dirty.ids(), { ledger: e.ledgers.dirty })
                assert.equal(fs.readFileSync(e.file('n1'), 'utf8'), text)
                assert.deepEqual(await e.notes.get('n1'), rec)
                assert.deepEqual([det.projected, det.failed, det.frontMissing, 'mdChanged' in det, det.skipped.map((x) => [x.id, x.kind])], [2, 0, 1, false, [['n1', 'frontMissing']]])
                assert.match(det.skipped[0].why, why)
                assert.deepEqual([pendingOf(e), e.manual().length], [['n1'], 1], '另存者只有 n2')
                const lines = warnsOf(e).filter((l) => /屬性區塊/.test(l))
                assert.equal(lines.length, 1, warnsOf(e).join('\n'))
                assert.match(lines[0], /關聯投影：1 篇之 md 屬性區塊讀不到或不完整，未寫入（例 n1：/)
                assert.equal(matchAny(RELATE_LOG_MUST_SEE, lines[0]).length, 1, '必看字樣')
                writeMd(e.file('n1'), { title: '標題n1', slug: 'n1', concepts: ['甲'] }, BODY)
                const again = await projectNotes(e.deps, pendingOf(e), { ledger: openRelateLedgers(e.deps.dirs.state).dirty })
                assert.deepEqual([again.projected, again.changed, 'skipped' in again, pendingOf(e)], [1, 1, false, []])
                assert.deepEqual(readMd(e.file('n1')).front.related, ['n2'])
            })
        }

        it('內容本無須改寫之篇(沒有邊、沒有兩章):屬性區塊有問題者亦照出帳、不列(N2)', async () => {
            const e = await env()
            fs.writeFileSync(e.file('n3'), BODY)
            const det = await projectNotes(e.deps, e.ledgers.dirty.ids(), { ledger: e.ledgers.dirty })
            assert.deepEqual([det.projected, 'frontMissing' in det, pendingOf(e), fs.readFileSync(e.file('n3'), 'utf8')], [3, false, [], BODY])
        })

        it('讀取後、寫入前被改動(長度與修改時刻皆相同):不寫、不另存、記錄不改、留帳並列明;下次以改動後之內容投影(N3)', async () => {
            const e = await env()
            const before = fs.readFileSync(e.file('n1'), 'utf8')
            const user = before.replace('要點', '另寫')
            const st = fs.statSync(e.file('n1'))
            const notes = (await e.notes.select()).map((n) => ({ ...n }))
            onTitleRead(notes.find((n) => n.id === 'n2'), () => {
                fs.writeFileSync(e.file('n1'), user)
                fs.utimesSync(e.file('n1'), st.atime, st.mtime)
            })
            const det = await projectNotes(e.deps, ['n1'], { ledger: e.ledgers.dirty, notes })
            assert.equal(fs.statSync(e.file('n1')).size, st.size, '前提:長度相同')
            assert.equal(fs.readFileSync(e.file('n1'), 'utf8'), user)
            assert.deepEqual([det.projected, det.changed, det.manual, det.mdChanged, 'frontMissing' in det, det.skipped.map((x) => [x.id, x.kind]), e.manual()], [0, 0, 0, 1, false, [['n1', 'mdChanged']], []])
            assert.deepEqual([(await e.notes.get('n1')).projHash, pendingOf(e).includes('n1')], ['上次之雜湊', true])
            const lines = warnsOf(e).filter((l) => /被改動/.test(l))
            assert.equal(lines.length, 1, warnsOf(e).join('\n'))
            assert.deepEqual([matchAny(RELATE_LOG_KNOWN, lines[0]).length, matchAny(RELATE_LOG_MUST_SEE, lines[0]).length], [1, 0], '已知類')
            const again = await projectNotes(e.deps, ['n1'], { ledger: e.ledgers.dirty })
            const md = readMd(e.file('n1'))
            assert.deepEqual([again.projected, again.changed, md.body.includes('- 另寫'), md.front.related], [1, 1, true, ['n2']])
        })

        it('讀取後檔案被刪者不重建;projectNote 回傳 skip 與說明(N3)', async () => {
            const e = await env()
            const edges = await e.deps.stores.relations.select()
            const r = projectNote(await e.notes.get('n1'), edges, () => {
                fs.rmSync(e.file('n1'), { force: true })
                return ''
            }, { manualDir: `${e.dir}/manual` })
            assert.deepEqual([r.ok, r.changed, r.skip, /於讀取後被改動/.test(r.why)], [false, false, 'mdChanged', true])
            assert.deepEqual([fs.existsSync(e.file('n1')), fs.existsSync(`${e.dir}/manual`)], [false, false])
        })

        it('投影子階段:兩類各計入報告之 detail 與 fail;沒有此類者不附鍵', async () => {
            const run = async (e) => stageRelateProject({}).run(bagCtx({ ...e.deps, domains: { relate: DOMAIN } }, e.log))
            const ok = await run(await env())
            assert.deepEqual([ok.stats.fail, 'frontMissing' in ok.detail, 'mdChanged' in ok.detail, 'skipped' in ok.detail], [0, false, false, false])
            const e = await env()
            fs.writeFileSync(e.file('n1'), BODY)
            const real = e.notes.select
            // 子階段自讀筆記集合:n1 之標題只於投影 n2 時讀取(此時 n2 之 md 已讀、尚未寫)
            e.notes.select = async (...a) => {
                const rows = (await real(...a)).map((n) => ({ ...n }))
                onTitleRead(rows.find((n) => n.id === 'n1'), () => fs.appendFileSync(e.file('n2'), '\n使用者另加一行'))
                return rows
            }
            const r = await run(e)
            assert.deepEqual([r.detail.frontMissing, r.detail.mdChanged, r.detail.failed, r.stats.fail, r.detail.backlog, 'skipped' in r.detail], [1, 1, 0, 2, 2, false], JSON.stringify(r.detail))
            assert.ok(fs.readFileSync(e.file('n2'), 'utf8').endsWith('使用者另加一行'))
        })
    })

    describe('寫檔失敗', () => {

        it('一篇正被他程式開著:該篇不寫、記錄不改、不留另存檔、留帳並列明(含代碼),其後各篇照投影;關閉後下次即補(N6)', async () => {
            const e = await env()
            const [text, rec] = [fs.readFileSync(e.file('n1'), 'utf8'), await e.notes.get('n1')]
            const det = await whileOpen(/\/n1\.md$/, () => projectNotes(e.deps, e.ledgers.dirty.ids(), { ledger: e.ledgers.dirty }))
            assert.deepEqual([det.projected, det.changed, det.failed, det.writeFailed, det.manual, det.skipped.map((x) => [x.id, x.kind])], [2, 1, 0, 1, 1, [['n1', 'writeFailed']]])
            assert.match(det.skipped[0].why, /EPERM/)
            assert.deepEqual([fs.readFileSync(e.file('n1'), 'utf8'), await e.notes.get('n1'), pendingOf(e)], [text, rec, ['n1']])
            assert.deepEqual([e.manual().length, e.manual().some((f) => f.startsWith('n1-'))], [1, false], '沒有覆寫即沒有須另存者')
            assert.equal(fs.readdirSync(`${e.dir}/notes`).length, 3, '不留暫存檔')
            assert.deepEqual(readMd(e.file('n2')).front.related, ['n1'])
            const lines = warnsOf(e).filter((l) => /寫檔失敗/.test(l))
            assert.equal(lines.length, 1, warnsOf(e).join('\n'))
            assert.match(lines[0], /關聯投影：1 篇之 md 寫檔失敗，維持原內容（例 n1：[^）]*EPERM/)
            assert.deepEqual([matchAny(RELATE_LOG_KNOWN, lines[0]).length, matchAny(RELATE_LOG_MUST_SEE, lines[0]).length], [1, 0], '已知類')
            const again = await projectNotes(e.deps, pendingOf(e), { ledger: openRelateLedgers(e.deps.dirs.state).dirty })
            assert.deepEqual([again.projected, 'writeFailed' in again, 'skipped' in again, pendingOf(e), readMd(e.file('n1')).front.related], [1, false, false, [], ['n2']])
        })

        it('同一時戳兩次手改另存:第二份另取檔名,第一份原樣保留', async () => {
            const e = await env()
            const edges = await e.deps.stores.relations.select()
            const cfg = { manualDir: `${e.dir}/manual`, stamp: '20270102' }
            const first = fs.readFileSync(e.file('n1'), 'utf8')
            const r1 = projectNote(await e.notes.get('n1'), edges, () => '', cfg)
            const edited = fs.readFileSync(e.file('n1'), 'utf8') + '\n- 手改一行\n'
            fs.writeFileSync(e.file('n1'), edited, 'utf8')
            const r2 = projectNote({ ...(await e.notes.get('n1')), projHash: r1.projHash }, edges, () => '', cfg)
            assert.deepEqual([r1.manual, r2.manual, r1.backup !== r2.backup], [true, true, true], `${r1.backup} ${r2.backup}`)
            assert.deepEqual([fs.readFileSync(r1.backup, 'utf8'), fs.readFileSync(r2.backup, 'utf8')], [first, edited])
        })

        it('重讀、另存、改名任一步失敗皆同(projectNote 不拋);參數給錯者仍拋(N6)', async () => {
            for (const op of ['readFileSync', 'copyFileSync', 'mkdirSync', 'renameSync']) {
                const e = await env()
                const edges = await e.deps.stores.relations.select()
                const text = fs.readFileSync(e.file('n1'), 'utf8')
                const real = fs[op]
                let n = 0
                fs[op] = (...a) => {
                    // 第一次讀檔為本篇之讀取;其後為寫入前之重讀
                    if (/n1|manual/.test(String(a[0])) && ++n > (op === 'readFileSync' ? 1 : 0)) throw Object.assign(new Error('EBUSY: resource busy or locked'), { code: 'EBUSY' })
                    return real(...a)
                }
                let r = null
                try {
                    r = projectNote(await e.notes.get('n1'), edges, () => '', { manualDir: `${e.dir}/manual` })
                }
                finally {
                    fs[op] = real
                }
                // 建目錄失敗者於其後之複製得 ENOENT
                assert.deepEqual([r.ok, r.changed, r.skip, /EBUSY|ENOENT/.test(r.why), fs.readFileSync(e.file('n1'), 'utf8')], [false, false, 'writeFailed', true, text], op)
                assert.deepEqual(fs.existsSync(`${e.dir}/manual`) ? fs.readdirSync(`${e.dir}/manual`) : [], [], op)
            }
            assert.throws(() => projectNote({ file: 'x' }, [], () => '', { manualDir: 5 }), /invalid cfg\.manualDir/)
        })

        it('說明含錯誤代碼(訊息已有者不重複)、為單行且不過長', async () => {
            const e = await env()
            const whyOf = async (err) => {
                const real = fs.copyFileSync
                fs.copyFileSync = () => {
                    throw err
                }
                try {
                    return (await projectNotes(e.deps, ['n1'], {})).skipped[0].why
                }
                finally {
                    fs.copyFileSync = real
                }
            }
            assert.equal(await whyOf(Object.assign(new Error('ENOSPC: no space left'), { code: 'ENOSPC' })), 'ENOSPC: no space left')
            assert.equal(await whyOf(Object.assign(new Error('磁碟已滿'), { code: 'ENOSPC' })), 'ENOSPC：磁碟已滿')
            const long = await whyOf(new Error(`第一行\n${'長'.repeat(900)}`))
            assert.ok(long.startsWith('第一行 長') && long.length <= 200, long)
        })

        it('筆記集合寫入失敗仍拋;其前未寫成者與 md 已寫而記錄未寫者皆已入帳(N6、N7)', async () => {
            const e = await env()
            e.ledgers.dirty.remove(['n1', 'n2', 'n3'])
            e.notes.patch = async () => {
                throw new Error('集合寫不進')
            }
            await assert.rejects(whileOpen(/\/n1\.md$/, () => projectNotes(e.deps, ['n1', 'n2', 'n3'], { ledger: e.ledgers.dirty })), /集合寫不進/)
            assert.deepEqual([pendingOf(e), readMd(e.file('n2')).front.related], [['n1', 'n2'], ['n1']])
        })

        it('投影子階段:計入報告之 detail、fail 與摘要行之投影失敗;ok 維持真(下輪即補)', async () => {
            const e = await env()
            const r = await whileOpen(/\/n1\.md$/, async () => stageRelateProject({}).run(bagCtx({ ...e.deps, domains: { relate: DOMAIN } }, e.log)))
            assert.deepEqual([r.ok, r.detail.writeFailed, r.detail.failed, r.stats.fail, r.detail.backlog, 'skipped' in r.detail], [true, 1, 0, 1, 1, false], JSON.stringify(r.detail))
            const relate = { stats: { aiCalls: 0 }, detail: { targets: 0, edges: 0, conflicts: 0 } }
            assert.match(relateSummaryOf({ relate, project: r }), /｜投影失敗 1$/)
        })

        it('總覽寫檔失敗:子階段記失敗並記待重建(只因重標而重建者亦然),下輪即補並清旗標(N8)', async () => {
            for (const name of ['index.md', 'graph.json']) {
                const e = await env()
                const dirs = { ...e.deps.dirs, relations: `${e.dir}/relations` }
                const ctxOf = (tagged) => {
                    const ctx = bagCtx({ ...e.deps, dirs, settings: { relationIndexTitle: '總覽' } }, e.log)
                    if (tagged) ctx.set(SUMMARIZE_CTX_FLAGS.tagChanged, 1)
                    return ctx
                }
                const stage = stageRelationIndex()
                e.ledgers.state.set({ indexDirty: false })
                assert.deepEqual([stage.when(ctxOf(true)), stage.when(ctxOf(false))], [true, false], '前提:只因重標而重建')
                const r = await whileOpen(new RegExp(`/${name}$`), () => stage.run(ctxOf(true)))
                assert.deepEqual([r.ok, r.stats.fail, indexDirtyOf(dirs.state), stage.when(ctxOf(false))], [false, 1, true, true], name)
                const again = await stage.run(ctxOf(false))
                assert.deepEqual([again.ok, indexDirtyOf(dirs.state), fs.readdirSync(dirs.relations).sort()], [true, false, ['graph.json', 'index.md']])
            }
        })
    })

    describe('待投影帳(N7)', () => {

        /** 使 n1 未寫成之四種情形 → 種類(讀不到者為 failed) */
        const FAILS = {
            讀不到: [(e) => fs.rmSync(e.file('n1')), 'failed'],
            屬性區塊有問題: [(e) => fs.writeFileSync(e.file('n1'), BODY), 'frontMissing'],
            讀取後被改動: [(e) => onTitleRead(e.notes.rows.n2, () => fs.appendFileSync(e.file('n1'), '另加')), 'mdChanged'],
            寫檔失敗: [() => {}, 'writeFailed'],
        }

        for (const [name, [make, kind]] of Object.entries(FAILS)) {
            it(`全庫投影而一篇${name}:原本不在帳內者亦入帳,backlog 隨之反映;排除後只投影該篇即補`, async () => {
                const e = await env()
                e.ledgers.dirty.remove(['n1', 'n2', 'n3'])
                const rows = (await e.notes.select()).map((n) => ({ ...n }))
                e.notes.rows = Object.fromEntries(rows.map((n) => [n.id, n]))
                const deps = { ...e.deps, stores: { ...e.deps.stores, notes: { ...e.notes, select: async () => rows } } }
                const before = fs.readFileSync(e.file('n1'), 'utf8')
                make(e)
                const r = await whileOpen(kind === 'writeFailed' ? /\/n1\.md$/ : /^$/, () => projectAll(deps, { all: true }))
                assert.deepEqual([r.total, r.projected, r[kind], r.backlog, pendingOf(e)], [3, 2, 1, 1, ['n1']], JSON.stringify(r))
                fs.writeFileSync(e.file('n1'), before)
                const again = await projectAll(e.deps, {})
                assert.deepEqual([again.total, again.projected, again.backlog, pendingOf(e), readMd(e.file('n1')).front.related], [1, 1, 0, [], ['n2']])
            })
        }

        it('沒有給帳者不開帳;已在帳內者不重寫帳檔;受影響之投影(projectAffected)同樣留帳', async () => {
            const e = await env()
            const file = `${e.deps.dirs.state}/relate-dirty.json`
            e.ledgers.dirty.remove(['n1', 'n2', 'n3'])
            await whileOpen(/\/n1\.md$/, () => projectNotes(e.deps, ['n1'], {}))
            assert.equal(fs.existsSync(file), false)
            await whileOpen(/\/n1\.md$/, () => projectAffected(e.deps, ['n1', 'n2']))
            assert.deepEqual(pendingOf(e), ['n1'])
            let writes = 0
            const real = fs.renameSync
            fs.renameSync = (from, to) => {
                if (String(to).endsWith('relate-dirty.json')) writes++
                return real(from, to)
            }
            try {
                await whileOpen(/\/n1\.md$/, () => projectNotes(e.deps, ['n1'], { ledger: openRelateLedgers(e.deps.dirs.state).dirty }))
            }
            finally {
                fs.renameSync = real
            }
            assert.deepEqual([writes, pendingOf(e)], [0, ['n1']])
        })
    })

    describe('單篇之維運:寫 md 失敗即拋,重新執行即續完', () => {

        const gate = { check: async ({ md }) => ({ violations: [], undetermined: [], results: [], changes: [], mdChanged: true, md: { front: { ...md.front, title: '修正後' }, body: md.body }, recordPatch: { title: '修正後' }, contentChanged: false, titleChanged: false }) }

        it('還原筆記之寫回、撤銷刪除之放回:拋錯時記錄未入庫、封存仍在;關閉後重新執行即完成', async () => {
            const e = await env()
            const deps = { ...e.deps, noteGate: gate }
            await deleteNote(deps, 'n3', { reason: '測試刪除', project: false })
            await assert.rejects(whileOpen(/\/n3\.md$/, () => restoreNote(deps, 'n3', { project: false })), /EPERM/)
            assert.equal(await e.notes.get('n3') ?? null, null)
            await restoreNote(deps, 'n3', { project: false })
            assert.deepEqual([(await e.notes.get('n3')).title, readMd(e.file('n3')).front.title], ['修正後', '修正後'])
            await deleteNote(deps, 'n3', { reason: '測試刪除', project: false })
            await assert.rejects(whileOpen(/\/n3\.md$/, () => undoDeleteNote(deps, 'n3', { project: false })), /EPERM/)
            assert.equal(await e.notes.get('n3') ?? null, null)
            await undoDeleteNote(deps, 'n3', { project: false })
            assert.deepEqual([(await e.notes.get('n3')).id, fs.existsSync(e.file('n3'))], ['n3', true])
        })

        it('刪除筆記:封存之複製或 md 之刪除失敗即拋,重新執行即刪完;鄰居仍在待投影帳', async () => {
            for (const [op, target] of [['copyFileSync', 0], ['rmSync', 0]]) {
                const e = await env()
                e.ledgers.dirty.remove(['n1', 'n2', 'n3'])
                const real = fs[op]
                fs[op] = (...a) => {
                    if (/\/n1\.md$/.test(String(a[target]).replaceAll('\\', '/'))) throw Object.assign(new Error('EPERM: operation not permitted'), { code: 'EPERM' })
                    return real(...a)
                }
                try {
                    await assert.rejects(deleteNote(e.deps, 'n1', { reason: '測試刪除', project: false }), /EPERM/, op)
                }
                finally {
                    fs[op] = real
                }
                assert.equal(fs.existsSync(e.file('n1')), true, op)
                await deleteNote(e.deps, 'n1', { reason: '測試刪除', project: false })
                assert.deepEqual([fs.existsSync(e.file('n1')), await e.notes.get('n1') ?? null, pendingOf(e)], [false, null, ['n2']], op)
            }
        })
    })

    describe('還原筆記', () => {

        /** 封存後之一篇(n3)與會改寫 md 之筆記標準閘;during 於判定期間執行 */
        const archived = async (during = () => {}) => {
            const e = await env()
            await deleteNote(e.deps, 'n3', { reason: '測試刪除', project: false })
            const noteGate = {
                check: async ({ md }) => {
                    during(e)
                    return { ...PASSED, mdChanged: true, md: { front: { ...md.front, title: '修正後' }, body: `${md.body}\n修正` }, recordPatch: { title: '修正後' } }
                }
            }
            return { ...e, deps: { ...e.deps, noteGate } }
        }
        const PASSED = { violations: [], undetermined: [], results: [], changes: [], mdChanged: false, recordPatch: {}, contentChanged: false, titleChanged: false }
        const NOTE = `---\ntitle: "使用者所放"\n---\n\n${BODY}\n使用者之列`

        it('現存之 md 於判定期間被改動 → 拋,md 不動、記錄不入庫;重新執行即依現況還原(N4)', async () => {
            let once = true
            const e = await archived((x) => {
                if (once) fs.appendFileSync(x.file('n3'), '判定期間另加')
                once = false
            })
            fs.writeFileSync(e.file('n3'), NOTE)
            await assert.rejects(restoreNote(e.deps, 'n3', { project: false }), /還原筆記 n3：md 於讀取後被改動，未寫入/)
            assert.deepEqual([fs.readFileSync(e.file('n3'), 'utf8'), await e.notes.get('n3') ?? null], [`${NOTE}判定期間另加`, null])
            await restoreNote(e.deps, 'n3', { project: false })
            const md = readMd(e.file('n3'))
            assert.deepEqual([md.front.title, /使用者之列判定期間另加\n修正$/.test(md.body.trimEnd()), (await e.notes.get('n3')).title], ['修正後', true, '修正後'])
        })

        it('原本不在之 md 於判定期間出現 → 拋,不覆寫、記錄不入庫(N4)', async () => {
            const e = await archived((x) => fs.writeFileSync(x.file('n3'), NOTE))
            assert.equal(fs.existsSync(e.file('n3')), false, '前提:刪除後 md 不在')
            await assert.rejects(restoreNote(e.deps, 'n3', { project: false }), /還原筆記 n3：md 於讀取後被改動，未寫入/)
            assert.deepEqual([fs.readFileSync(e.file('n3'), 'utf8'), await e.notes.get('n3') ?? null], [NOTE, null])
        })

        it('須寫回修正而屬性區塊有問題 → 拋(預演列 refused),先於任何寫入;無須寫回者不受影響(N5)', async () => {
            const e = await archived()
            fs.writeFileSync(e.file('n3'), BODY)
            const stateOf = () => fs.readdirSync(e.deps.dirs.state).sort().map((f) => [f, fs.statSync(`${e.deps.dirs.state}/${f}`).isFile() ? fs.readFileSync(`${e.deps.dirs.state}/${f}`, 'utf8') : ''])
            const before = stateOf()
            const dry = await restoreNote(e.deps, 'n3', { dryRun: true })
            assert.match(dry.refused, /還原筆記 n3：md 之屬性區塊有問題（讀不到屬性區塊），修正後無法安全寫回——不還原/)
            // 請使用者修正者為現存之 md(非封存之副本)
            assert.equal(path.resolve(/（修正 (.+) 之檔首屬性區塊後重新執行）/.exec(dry.refused)?.[1] ?? ''), path.resolve(e.file('n3')), dry.refused)
            await assert.rejects(restoreNote(e.deps, 'n3', { project: false }), /md 之屬性區塊有問題（讀不到屬性區塊），修正後無法安全寫回——不還原/)
            assert.deepEqual([fs.readFileSync(e.file('n3'), 'utf8'), await e.notes.get('n3') ?? null, stateOf()], [BODY, null, before])
            const plain = { check: async ({ md }) => ({ ...PASSED, md }) }
            await restoreNote({ ...e.deps, noteGate: plain }, 'n3', { project: false })
            assert.deepEqual([fs.readFileSync(e.file('n3'), 'utf8'), (await e.notes.get('n3')).id], [BODY, 'n3'])
        })
    })

    it('比對與寫入之間沒有等待:projectNote 為同步函數;src 內直接寫檔之站點逐一列明(N9)', () => {
        assert.equal(projectNote.constructor.name, 'Function')
        assert.equal(sectionsHashOf('').length, 40)
        const sites = {}
        for (const f of sourceFilesOf(`${PKG_ROOT}/src`)) {
            const n = (lexSource(fs.readFileSync(`${PKG_ROOT}/src/${f}`, 'utf8')).skeleton.match(/(?<!function )\b(?:writeMd|replaceNoteFile|writeFileAtomic|writeFileSync|appendFileSync|copyFileSync|renameSync)\(/g) || []).map((x) => x.slice(0, -1)).sort()
            if (n.length) sites[f] = n
        }
        assert.deepEqual(Object.entries(sites).filter(([, n]) => n.includes('writeMd')), [], 'writeMd 不比對即覆寫,一律不用')
        // noteOps:封存副本(copyFileSync、writeFileAtomic)、封存歸檔(renameSync)、md 不在時放回(writeFileAtomic 三處)、還原之修正寫回(replaceNoteFile)
        assert.deepEqual([sites['stores/noteProjection.mjs'], sites['ops/noteOps.mjs']], [['copyFileSync', 'replaceNoteFile'], ['copyFileSync', 'renameSync', 'replaceNoteFile', 'writeFileAtomic', 'writeFileAtomic', 'writeFileAtomic', 'writeFileAtomic']])
    })
})
