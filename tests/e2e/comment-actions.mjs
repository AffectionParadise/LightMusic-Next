import { watchHover } from '../helpers/hover-return.mjs'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'
import { renderSVG } from 'uqr'
import { checkTextarea } from '../helpers/browser-ui.mjs'

// 读写仅用本地样本，评论和投票均不外发。
const shots = process.env.LIGHTMUSIC_SHOTS
if (shots) mkdirSync(shots, { recursive: true })

async function check(source, qrOnly = false) {
  const profile = mkdtempDisposableSync(join(tmpdir(), 'lm-comment-actions-'))
  const track = {
    id: source + '-11', title: '水为媒', artist: '礼越', duration: 185, format: source, source,
    remote: { id: '11', ...(source === 'KG' && { kgMixId: '11', hash: 'a'.repeat(32) }) }
  }
  writeFileSync(join(profile.path, 'library.json'), JSON.stringify({
    version: 1,
    prefs: { autoResume: false, autoCheckUpdates: false, hotSearch: false, suggest: false,
      onlineLyrics: false, followOS: false, appearanceMode: 'dark' },
    lists: [
      { id: 'local', kind: 'local', title: '本地音乐', ids: [] },
      { id: 'liked', kind: 'collection', title: '我喜欢', ids: [] }
    ],
    data: { [track.id]: track },
    queue: [{ id: track.id, key: 'k1' }],
    current: 'k1'
  }))
  const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
  delete env.ELECTRON_RUN_AS_NODE
  let app
  try {
    app = await electron.launch({ args: [resolve('.'), '--mute-audio', '--disable-audio-output'], env })
    const w = await app.firstWindow()
    w.setDefaultTimeout(8500)
    const errors = []
    w.on('pageerror', e => errors.push(e.message))
    await w.waitForSelector('main')
    const qr = qrOnly && 'data:image/svg+xml;base64,' + Buffer.from(renderSVG('Local comment layout')).toString('base64')
    await app.evaluate(({ ipcMain }, { source, qr }) => {
      globalThis.writes = []
      globalThis.reads = []
      const accounts = [{
        source, phase: qr ? 'guest' : 'active', revision: 32, name: '云村听众小岚', feeds: [], likes: true, sync: true,
        comments: true, editPlaylists: false, sessionControls: false
      }]
      ipcMain.removeHandler('source-account')
      ipcMain.handle('source-account', async (_, q) => {
        if (q.op === 'status') return { accounts }
        if (qr) {
          const [row] = accounts
          if (q.revision !== row.revision) throw Error('Stale comment login')
          if (q.op === 'check') return { accounts, error: 'pending' }
          if (!['login', 'refreshQr', 'disconnect'].includes(q.op)) throw Error('Unexpected operation')
          if (source === 'NC') {
            if (q.op === 'login' && !q.official) throw Error('Expected official website')
            row.revision++
            row.phase = q.official ? 'pending' : 'guest'
            row.officialLogin = q.official ? 'pending' : undefined
            return { accounts }
          }
          row.phase = q.op === 'disconnect' ? 'guest' : 'pending'
          row.revision++
          return { accounts, qr: row.phase === 'pending' ? qr + '#' + row.revision : undefined }
        }
        if (q.op === 'trackLike' && q.value === undefined) return { accounts, liked: false }
        if (q.op !== 'comment') throw Error('Unexpected operation')
        globalThis.writes.push(q)
        await new Promise(resolve => setTimeout(resolve, 80))
        if (globalThis.failWrite) {
          globalThis.failWrite = false
          return { accounts, error: 'network' }
        }
        return { accounts }
      })
      const rows = [
        ['北屿', '喜欢这首歌里清亮的笛声，像在水面上轻轻点了一下。', '浙江'],
        ['夏至未至', '耳机里能听到很多细节。', '四川'],
        ['拾光', '今晚的单曲循环。', '广东'],
        ['一叶小舟', '前奏一响就想起那年夏天。', '江苏']
      ]
      ipcMain.removeHandler('discover')
      ipcMain.handle('discover', (_, kind, term, page) => {
        if (kind !== 'comments') return { items: [], songs: [] }
        globalThis.reads.push([term, page])
        const threads = Array.from({ length: 12 }, (_, i) => {
          const [author, text, location] = rows[i % rows.length]
          const id = String(page * 100 + i)
          return {
            id, author, text, location, timestamp: Date.now() - (i + 1) * 3700000,
            likes: [351, 9, 0, 26][i % 4], mine: i === 2,
            likedByMe: source === 'QQ' && i === 1 ? undefined : i === 0,
            replies: i ? [] : [{ author: '晚风', text: '我也很喜欢', likes: 2, replies: [] }]
          }
        })
        return { items: [], songs: [], threads, more: page === 1, total: 9902 }
      })
    }, { source, qr })
    const panel = w.locator('.comment-panel')
    const snap = async (name) => {
      if (!shots) return
      await w.mouse.move(0, 0)
      await w.waitForTimeout(350)
      await panel.screenshot({ path: join(shots, name + '.png') })
    }
    await w.locator('.track-more:visible').first().click()
    await w.getByRole('menuitem', { name: /歌曲评论|查看评论/ }).first().click()
    if (qrOnly && source === 'NC') {
      await w.setViewportSize({ width: 346, height: 246 })
      const official = panel.getByRole('button', { name: '在官网登录' })
      await official.click()
      await panel.getByText('请在网易云窗口完成登录。').waitFor()
      assert.equal(await panel.locator('.account-qr').count(), 0)
      await panel.getByRole('button', { name: '取消登录' }).click()
      await official.waitFor()
      assert.ok(await panel.evaluate(el => el.scrollWidth <= el.clientWidth + 1))
      assert.deepEqual(errors, [])
      console.log('PASS direct NetEase website sign-in and cancellation from comments')
      return
    }
    if (qrOnly) {
      const signIn = panel.getByRole('button', { name: /登录.*后评论/ })
      await signIn.click()
      const photo = panel.locator('.account-qr img')
      await photo.evaluate(el => el.decode())
      for (const [width, height] of [[494, 480], [346, 465], [346, 246]]) {
        await w.setViewportSize({ width, height })
        assert.ok(await panel.evaluate(el => el.scrollWidth <= el.clientWidth + 1 &&
          (el.scrollHeight <= el.clientHeight + 1 || getComputedStyle(el).overflowY === 'auto')))
        await photo.scrollIntoViewIfNeeded()
        assert.ok(await photo.evaluate(el => {
          const view = el.closest('.comment-panel').getBoundingClientRect()
          const box = el.getBoundingClientRect()
          return box.top >= view.top && box.bottom <= view.bottom && box.width >= 120
        }), 'QR image clipped at ' + width)
        const previous = await photo.getAttribute('src')
        await panel.getByRole('button', { name: '刷新二维码' }).click()
        await w.waitForFunction(before => {
          const img = document.querySelector('.comment-panel .account-qr img')
          return img && img.src !== before && img.complete && img.naturalWidth > 0
        }, previous)
      }
      await panel.getByRole('button', { name: '取消登录' }).click()
      await signIn.waitFor()
      assert.equal(await photo.count(), 0)
      assert.ok(await panel.evaluate(el => el.scrollWidth <= el.clientWidth + 1))
      assert.deepEqual(errors, [])
      console.log('PASS QR refresh and cancellation from compact comment panels')
      return
    }
    const top = panel.locator('.comment-editor')
    const input = top.locator('textarea')
    await checkTextarea(w, input)
    const body = panel.locator('.body')
    const rows = body.locator(':scope > .comment-row')
    const first = rows.first()
    const second = rows.nth(1)
    const vote = first.locator('.comment-heart')
    const checkActionBounds = async () => {
      const fits = await body.locator('.comment-actions').evaluateAll(groups =>
        groups.length > 0 && groups.every(group => {
          const meta = group.closest('.comment-meta').getBoundingClientRect()
          return [...group.querySelectorAll('button')].every(button => {
            const box = button.getBoundingClientRect()
            return box.left >= meta.left - 1 && box.right <= meta.right + 1 &&
              box.top >= meta.top - 1 && box.bottom <= meta.bottom + 1
          })
        })
      )
      assert.ok(fits, 'Comment actions must stay inside the author and time row')
    }
    const writes = () => app.evaluate(() => globalThis.writes)
    const reads = () => app.evaluate(() => globalThis.reads)
    await vote.waitFor()
    await rows.nth(13).waitFor()
    assert.ok((await reads()).every(([, page]) => page <= 2))
    await top.locator('.comment-send:disabled').waitFor()
    await snap(source + '-comments')
    await checkActionBounds()
    assert.equal(await vote.getAttribute('aria-pressed'), 'true')
    assert.equal(await first.locator('.comment-likes').count(), 0)
    assert.equal(await vote.isDisabled(), source === 'KG')
    assert.equal(await second.locator('.comment-heart').isDisabled(), source !== 'NC')
    await input.fill('独立的草稿')
    const reply = first.locator('.comment-reply')
    const editor = first.locator('.comment-composer')
    const inline = editor.locator('textarea')
    const replyExit = await watchHover(reply, { label: source + ' inline reply' })
    await reply.click()
    await inline.waitFor()
    assert.ok(await inline.evaluate(el => el === document.activeElement))
    await inline.fill('我也喜欢这一段！')
    await snap(source + '-reply')
    await inline.press('Escape')
    assert.ok(await reply.evaluate(el => el === document.activeElement))
    assert.ok(await panel.isVisible())
    await replyExit()
    await second.locator('.comment-reply').click()
    assert.equal(await second.locator('textarea').inputValue(), '')
    await second.locator('textarea').fill('第二条')
    await reply.click()
    assert.equal(await inline.inputValue(), '我也喜欢这一段！')
    assert.equal(await input.inputValue(), '独立的草稿')
    await editor.getByRole('button', { name: '取消回复' }).click()
    await editor.waitFor({ state: 'detached' })
    if (source !== 'KG') {
      const initial = await reads()
      await vote.click()
      await first.locator('.comment-heart[aria-pressed="false"]').waitFor()
      assert.equal(await vote.innerText(), '350')
      await vote.click()
      await first.locator('.comment-heart[aria-pressed="true"]').waitFor()
      assert.equal(await vote.innerText(), '351')
      assert.deepEqual(await reads(), initial)
      assert.deepEqual((await writes()).map(q => [q.action, q.comment]), [['unlike','100'],['like','100']])
    }
    await reply.click()
    await inline.press('Control+Enter')
    await first.getByText(/已提交/).waitFor()
    assert.equal(await input.inputValue(), '独立的草稿')
    const write = (await writes()).at(-1)
    assert.deepEqual([write.source, write.action, write.comment, write.content, write.revision, write.song],
      [source, 'reply', '100', '我也喜欢这一段！', 32, '11'])
    assert.deepEqual(errors, [])
    console.log('PASS', source, 'vote capability, draft isolation, inline keyboard reply')
    if (source !== 'NC') return
    await first.locator('summary').click()
    await first.getByText('我也很喜欢').waitFor()
    const voteExit = await watchHover(vote)
    await app.evaluate(() => { globalThis.failWrite = true })
    await vote.click()
    await first.getByText('无法验证平台响应，请稍后重试').waitFor()
    assert.equal(await vote.getAttribute('aria-pressed'), 'true')
    assert.equal(await vote.innerText(), '351')
    await voteExit()
    const notice = first.locator('.comment-notice')
    await notice.waitFor()
    assert.ok(await notice.evaluate(el => el.parentElement.matches('.reveal-block:not([inert])') &&
      el.scrollHeight <= el.clientHeight + 1 && el.scrollWidth <= el.clientWidth + 1))
    assert.ok(await first.getByText('我也很喜欢').isVisible())
    await first.locator('summary').click()
    await second.locator('.comment-reply').click()
    await notice.waitFor({ state: 'detached' })
    const other = second.locator('textarea')
    assert.equal(await other.inputValue(), '第二条')
    await app.evaluate(() => { globalThis.failWrite = true })
    await second.locator('.comment-send').click()
    await second.getByText('无法验证平台响应，请稍后重试').waitFor()
    assert.equal(await other.inputValue(), '第二条')
    await second.locator('.field-clear').click()
    assert.equal(await other.inputValue(), '')
    assert.ok(await other.evaluate(el => el === document.activeElement))
    await other.press('Escape')
    const mine = rows.nth(2).locator('.comment-delete')
    await mine.click()
    const confirm = w.locator('dialog.decision[open]')
    await confirm.getByText('删除这条评论？').waitFor()
    await confirm.getByRole('button', { name: '取消', exact: true }).click()
    const before = (await writes()).length
    await mine.click()
    await confirm.getByRole('button', { name: '删除', exact: true }).click()
    await top.getByText('已删除评论').waitFor()
    assert.equal((await writes()).length, before + 1)
    assert.equal((await writes()).at(-1).action, 'delete')
    await panel.locator('.comment-toolbar').getByText('9,901').waitFor()
    assert.equal(await input.inputValue(), '独立的草稿')
    console.log('PASS failure preserves count, floor and draft, clear/focus, delete confirmation')

    await body.evaluate(el => el.scrollTop = el.scrollHeight)
    const later = rows.nth(13)
    await later.waitFor()
    await later.scrollIntoViewIfNeeded()
    await later.locator('.comment-reply').click()
    await later.locator('textarea').fill('后续页的回复')
    await later.locator('.comment-send').click()
    await later.getByText(/已提交/).waitFor()
    assert.equal((await writes()).at(-1).comment, '202')
    assert.equal((await reads()).at(-1)[1], 2)
    await later.locator('.comment-notice').scrollIntoViewIfNeeded()
    const offset = await body.evaluate(el => el.scrollTop)
    assert.ok(offset > 0)
    await later.locator('.comment-heart').click()
    await later.locator('.comment-heart[aria-pressed="true"]').waitFor()
    assert.equal(await body.evaluate(el => el.scrollTop), offset)
    console.log('PASS page two reply and like preserve the current list')

    await input.fill(' ')
    assert.ok(await top.locator('.comment-send').isDisabled())
    await input.fill('试'.repeat(160))
    assert.equal((await input.inputValue()).length, 140)
    await input.fill('第一行')
    await input.press('Enter')
    await w.keyboard.insertText('第二行')
    const previous = (await writes()).length
    await input.dispatchEvent('keydown', { key: 'Enter', ctrlKey: true, isComposing: true })
    assert.equal((await writes()).length, previous)
    await top.locator('.comment-send').evaluate(button => {button.click();button.click()})
    await top.getByText(/已提交/).waitFor()
    assert.equal((await writes()).length, previous + 1)
    assert.equal((await writes()).at(-1).action, 'post')
    assert.equal((await writes()).at(-1).content, '第一行\n第二行')
    assert.equal(await input.inputValue(), '')
    console.log('PASS max length, whitespace, IME, multiline submit and double-click protection')

    await w.setViewportSize({ width: 494, height: 574 })
    await w.evaluate(() => window.light.send({ type: 'settings', patch: {
      language: 'en', theme: 'day', appearanceMode: 'light', followOS: false, reduce: true
    } }))
    await w.locator('main.light').waitFor()
    await first.getByRole('button', { name: 'Reply' }).click()
    await inline.fill('Listening again.')
    await snap('light-compact')
    for (const box of [top, editor]) {
      const fit = await box.evaluate(el => {
        const field = el.querySelector('textarea').getBoundingClientRect()
        const send = el.querySelector('.comment-send').getBoundingClientRect()
        return send.left < field.right && send.top - field.bottom < 12 &&
          [...el.querySelectorAll('.comment-composer,.comment-compose-bar')].every(n => n.scrollWidth <= n.clientWidth)
      })
      assert.ok(fit)
    }
    assert.ok(await panel.evaluate(el => el.scrollWidth <= el.clientWidth))
    await w.setViewportSize({ width: 346, height: 246 })
    await editor.scrollIntoViewIfNeeded()
    await snap('tiny')
    await checkActionBounds()
    assert.ok(await first.evaluate(row => {
      const text = row.querySelector('.comment-text')
      const box = text.getBoundingClientRect()
      const avatar = row.querySelector('.comment-avatar').getBoundingClientRect()
      return box.top >= avatar.bottom && box.width >= row.clientWidth - 1 &&
        text.scrollWidth <= text.clientWidth + 1
    }), 'Narrow comments must have the full row below the avatar')
    assert.ok(await editor.evaluate(el => {
      const view = el.closest('.comment-panel').getBoundingClientRect()
      const box = el.getBoundingClientRect()
      return box.top >= view.top && box.bottom <= view.bottom
    }))
    assert.ok(await panel.evaluate(el => el.scrollWidth <= el.clientWidth))
    assert.ok(await body.evaluate(el => el.clientHeight >= 150 && el.scrollWidth <= el.clientWidth))
    assert.ok(await editor.locator('.comment-compose-bar').evaluate(el => el.scrollWidth <= el.clientWidth))
    await w.setViewportSize({ width: 800, height: 620 })
    await inline.press('Escape')
    await w.keyboard.press('Escape')
    await panel.waitFor({ state: 'detached' })
    assert.deepEqual(errors, [])
    console.log('PASS English light theme, narrow viewport, reduced motion and Escape')
  } finally {
    if (app) await app.close()
    profile.remove()
  }
}

await check('NC', true)
await check('QQ', true)
for (const source of ['NC', 'QQ', 'KG']) await check(source)
