import '../helpers/test-output.mjs'
import { guideWave } from '../helpers/guide-wave.mjs'
import { _electron as electron } from 'playwright'
import { mkdirSync, mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve, join } from 'node:path'
import assert from 'node:assert/strict'

const out = resolve(process.env.LIGHTMUSIC_SHOTS || '.scratch/runs/icon-interactions')
mkdirSync(out, { recursive: true })
const folder = mkdtempDisposableSync(join(tmpdir(), 'lm-icon-controls-'))
const profile = folder.path
const id = 'b'.repeat(64)
const audio = join(profile, 'sample.wav')
writeFileSync(audio, guideWave(6))
writeFileSync(join(profile, 'library.json'), JSON.stringify({
  version: 1,
  lists: [
    { id: 'local', kind: 'local', title: '本地音乐', ids: [id] },
    { id: 'liked', kind: 'collection', title: '我的收藏', ids: [] }
  ],
  data: {
    [id]: {
      id, path: audio, title: '长标题遮罩检查'.repeat(10), artist: '本地样本', album: '',
      duration: 6, format: 'WAV'
    }
  },
  queue: [{ id, key: 'one' }, { id, key: 'two' }],
  current: 'one',
  history: [id],
  prefs: { onlineLyrics: false, autoResume: false, hotSearch: false, autoCheckUpdates: false }
}))
const app = await electron.launch({
  args: [resolve('.'), '--mute-audio', '--force-device-scale-factor=1'],
  env: {
    ...process.env,
    LIGHTMUSIC_PROFILE: profile,
    LIGHTMUSIC_TEST_WINDOWS: 'hidden'
  }
})

const rows = []
try {
  const w = await app.firstWindow()
  await w.waitForSelector('main')
  w.setDefaultTimeout(6500)
  const button = (name) => w.getByRole('button', { name, exact: true }).first()
  const palette = w.locator('dialog.command-palette')
  await button('主菜单').click()
  await w.getByRole('menuitem', { name: '命令面板', exact: true }).click()
  const options = palette.locator('[data-command]')
  await options.first().waitFor()
  await palette.screenshot({ path: join(out, 'commands.png'), animations: 'disabled' })
  const count = await options.count()
  assert.ok(count > 0)
  // Use physical down/up on the glyph. Intercept the resulting click only during the
  // hit-test sweep. Never run arbitrary commands (quit, delete, system integration).
  // Individual safe actions are executed and checked after the listener is removed.
  const probe = await palette.evaluateHandle((dialog) => {
    let target
    const observe = (e) => {
      if (!dialog.contains(e.target)) return
      e.stopImmediatePropagation()
      e.preventDefault()
      const item = e.target.closest('[data-command]')
      if (e.isTrusted && item) target = item.dataset.command
    }
    window.addEventListener('click', observe, true)
    return {
      take() {
        const command = target
        target = undefined
        return command
      },
      dispose() { window.removeEventListener('click', observe, true) }
    }
  })
  for (let i = 0; i < count; i++) {
    const point = await w.evaluate((index) => {
      const item = document.querySelector('#command-results').children[index]
      item.scrollIntoView({ block: 'center', behavior: 'instant' })
      const icon = item.querySelector('[data-icon]')
      const r = icon.getBoundingClientRect()
      return { x: r.x + r.width / 2, y: r.y + r.height / 2, command: item.dataset.command }
    }, i)
    await w.mouse.move(point.x, point.y)
    await w.waitForFunction(({ x, y, command }) => {
      const option = document.elementFromPoint(x, y)?.closest('[data-command]')
      return option?.dataset.command === command && option.matches(':hover[aria-selected=true]')
    }, point)
    await w.mouse.down()
    const result = await w.evaluate(({ x, y }) => {
      const item = document.elementFromPoint(x, y)?.closest('[data-command]')
      if (!item) return null
      const icon = item.querySelector('[data-icon]')
      const r = item.getBoundingClientRect()
      const g = icon.getBoundingClientRect()
      const style = getComputedStyle(icon)
      return {
        command: item.dataset.command,
        width: Math.round(r.width), height: Math.round(r.height),
        key: icon.dataset.icon,
        label: item.querySelector('.command-label').textContent,
        size: Math.round(g.width),
        inset: Math.min(g.left - r.left, r.right - g.right, g.top - r.top, r.bottom - g.bottom),
        visible: style.maskImage !== 'none' && +style.opacity > 0 && style.visibility === 'visible',
        hover: item.matches(':hover') && item.getAttribute('aria-selected') === 'true',
        pressed: item.matches(':active'),
        disabled: item.getAttribute('aria-disabled') === 'true'
      }
    }, point)
    await w.mouse.up()
    assert.equal(await probe.evaluate((p) => p.take()), point.command, 'click missed ' + point.command)
    assert.equal(result?.command, point.command, JSON.stringify({ point, result }))
    rows.push({ ...result, hitClick: true })
  }
  await probe.evaluate((p) => p.dispose())
  await probe.dispose()
  const failed = rows.filter((r) => !r.visible || !r.hover || !r.pressed || r.inset < 5 || r.size < 15)
  assert.deepEqual(failed.slice(0, 4), [])
  console.log('PASS trusted click targets and selection feedback for', rows.length, 'command rows')
  await w.keyboard.press('Escape')
  await palette.waitFor({ state: 'hidden' })
} finally {
  writeFileSync(join(out, 'interactions.json'), JSON.stringify(rows, null, 2))
  await app.close()
  folder.remove()
}
