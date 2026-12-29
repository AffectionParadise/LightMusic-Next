// 首次启动关闭软硬件 GL，第二次启动同一播放器须有可用的 WebGL2 设备。
import { _electron as electron } from 'playwright'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { guideWave } from '../helpers/guide-wave.mjs'
import assert from 'node:assert/strict'
using profile = mkdtempDisposableSync(join(tmpdir(), 'lm-stage-player-'))
const id = 'b'.repeat(64)
const path = join(profile.path, id + '.wav')
writeFileSync(path, guideWave(90))
writeFileSync(
  join(profile.path, id + '.lrc'),
  '[00:00.00]Opening\n[00:20.00]Second\n[00:40.00]Third\n[01:00.00]Fourth'
)
writeFileSync(
  join(profile.path, 'library.json'),
  JSON.stringify({
    version: 1,
    data: {
      [id]: {
        id,
        path,
        title: 'Preview',
        artist: 'Test',
        album: 'QA',
        format: 'WAV',
        duration: 90,
        qualityChecked: true
      }
    },
    current: id,
    queue: [{ id, key: id }],
    lists: [{ id: 'local', kind: 'local', title: 'Local', ids: [id] }],
    prefs: {
      autoCheckUpdates: false,
      onlineLyrics: false,
      autoResume: false,
      hotSearch: false,
      output: 'browser',
      followOS: false,
      followSystemMotion: false,
      style: 'partita',
      mode: 101
    }
  })
)
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
for (const disable of [true, false]) {
  const app = await electron.launch({
    args: [
      resolve('.'),
      '--mute-audio',
      ...(disable ? ['--disable-gpu', '--disable-software-rasterizer'] : [])
    ],
    env
  })
  try {
    const w = await app.firstWindow()
    w.setDefaultTimeout(10000)
    await w.locator('main > header').waitFor()
    const state = () => w.evaluate(() => window.light.initial())
    const send = (cmd) => w.evaluate((c) => window.light.send(c), cmd)
    assert.equal((await state()).prefs.style, disable ? 'partita' : 'diorama')
    const available = await w.evaluate(() => {
      const gl = document.createElement('canvas').getContext('webgl2')
      gl?.getExtension('WEBGL_lose_context')?.loseContext()
      return !!gl
    })
    assert.equal(available, !disable)
    await send({ type: 'play', ids: [id] })
    await w.getByRole('button', { name: '打开播放页' }).click()
    const frame = w.locator('main > iframe.folia')
    const root = await frame.elementHandle()
    const host = await root.contentFrame()
    const session = (await state()).session
    let previous = (await state()).time
    for (const style of disable
      ? ['diorama', 'monet', 'mod:lizi-559-highway:stage', 'diorama', 'mod:lizi-559-highway:stage', 'diorama']
      : ['diorama', 'mod:lizi-559-highway:stage', 'partita']) {
      await send({ type: 'settings', patch: { style } })
      const expected = disable && style !== 'monet' ? 'partita' : style
      await host.waitForFunction(
        (mode) => document.getElementById('stage')?.dataset.mode === mode,
        expected
      )
      await frame.and(w.locator(`[data-stage-state=ready][data-stage-mode="${style}"]`)).waitFor()
      assert.equal(await frame.getAttribute('data-stage-mode'), style)
      assert.equal(await frame.getAttribute('data-stage-state'), 'ready')
      // 在 Node 轮询异步 IPC 结果，避免在浏览器动画帧判断中直接检查 Promise 对象。
      const deadline = Date.now() + 10000
      let current = await state()
      while (current.time <= previous + 0.3 && Date.now() < deadline) {
        await w.waitForTimeout(80)
        current = await state()
      }
      assert.ok(current.time > previous + 0.3, style + ' playback stalled')
      assert.equal(current.prefs.style, style)
      assert.equal(current.session, session)
      previous = current.time
      assert.ok(await root.evaluate((el) => el.isConnected))
      if (disable && expected === 'partita')
        await host.waitForFunction(() =>
          document.getElementById('stage').textContent.replace(/\s/g, '').includes('Opening')
        )
      if (!disable && expected === 'diorama')
        await host.locator('canvas').first().waitFor({ state: 'attached' })
      console.log('PASS', disable ? 'No WebGL2' : 'Restored', style, expected, current.time)
    }
    if (!disable) {
      // 统计实际提交给驱动的着色器字符串。SHADER_NAME 数字后缀变化不应为相同 GLSL 生成新键。
      await host.evaluate(() => {
        const raw = new Set()
        const stable = new Set()
        let submitted = 0
        const api = WebGL2RenderingContext.prototype
        const source = api.shaderSource
        api.shaderSource = function (shader, text) {
          if (text.includes('#define SHADER_NAME ')) {
            raw.add(text)
            stable.add(text.replace(/(#define SHADER_NAME [^\n]+-(?:vertex|fragment))-\d+\b/g, '$1'))
            submitted++
          }
          return source.call(this, shader, text)
        }
        window.shaderCounts = () => ({ raw: raw.size, stable: stable.size, submitted })
      })
      const counts = []
      for (let i = 0; i < 5; i++) {
        const start = await host.evaluate(() => window.shaderCounts().submitted)
        for (const style of ['mod:huajian:stage', 'partita']) {
          await send({ type: 'settings', patch: { style } })
          await host.waitForFunction((mode) => document.getElementById('stage')?.dataset.mode === mode, style)
          if (style === 'mod:huajian:stage')
            await host.waitForFunction((n) => window.shaderCounts().submitted > n, start)
          await w.waitForTimeout(600)
        }
        counts.push(await host.evaluate(() => window.shaderCounts()))
      }
      console.log('Huajian shader sources', JSON.stringify(counts))
      assert.equal(counts.at(-1).raw, counts.at(-1).stable, 'duplicate shader debug labels')
      assert.equal((await state()).session, session)
      // 观察传给 GL 的离屏文字画布，使用弱引用以免测量本身阻碍位图释放。
      await host.evaluate(() => {
        const api = WebGL2RenderingContext.prototype
        const rasters = new Set()
        const restore = []
        for (const name of ['texImage2D', 'texSubImage2D']) {
          const upload = api[name]
          api[name] = function (...args) {
            const source = args.at(-1)
            if (this.canvas.dataset?.foliaScene === 'diorama' && source instanceof HTMLCanvasElement &&
                !source.isConnected && source.width && source.height)
              rasters.add(new WeakRef(source))
            return upload.apply(this, args)
          }
          restore.push(() => { api[name] = upload })
        }
        window.checkRasters = (finish) => {
          if (finish) restore.forEach((reset) => reset())
          const alive = Array.from(rasters).map((ref) => ref.deref()).filter(Boolean)
          return { uploads: rasters.size, pixels: alive.reduce((n, c) => n + c.width * c.height, 0) }
        }
      })
      await send({ type: 'settings', patch: { style: 'diorama' } })
      await host.waitForFunction(() => window.checkRasters(false).pixels > 0)
      const before = await host.evaluate(() => window.checkRasters(false))
      await send({ type: 'settings', patch: { style: 'partita' } })
      await host.waitForFunction(() => document.getElementById('stage')?.dataset.mode === 'partita')
      await host.waitForFunction(() => window.checkRasters(false).pixels === 0)
      const after = await host.evaluate(() => window.checkRasters(true))
      assert.ok(before.uploads > 0 && before.pixels > 0)
      assert.equal(after.pixels, 0, 'Diorama kept a raster after unmount')
      console.log('Diorama raster pixels', before.pixels, after.pixels)
      // 让正在运行的 Machi 画布报告未完成帧。轮询内释放栅栏仅代表 500 毫秒保护超时，
      // 因此只统计轮询之外的显式重置。
      await send({ type: 'settings', patch: { style: 'machi' } })
      await host.waitForFunction(() => document.getElementById('stage')?.dataset.mode === 'machi')
      await host.evaluate(() => {
        const gl = WebGL2RenderingContext.prototype
        const wait = gl.clientWaitSync
        const remove = gl.deleteSync
        const submit = gl.fenceSync
        const fences = new WeakSet()
        const polling = new WeakSet()
        const busy = window.machiProbe = { waits: 0, cleared: 0, frames: 0 }
        gl.fenceSync = function (...args) {
          const fence = submit.apply(this, args)
          if (fence && this.canvas.isConnected) {
            fences.add(fence)
            busy.frames++
          }
          return fence
        }
        gl.clientWaitSync = function (fence, flags, timeout) {
          if (!fences.has(fence)) return wait.call(this, fence, flags, timeout)
          polling.add(fence)
          queueMicrotask(() => polling.delete(fence))
          busy.waits++
          return this.TIMEOUT_EXPIRED
        }
        gl.deleteSync = function (fence) {
          if (fences.has(fence) && !polling.has(fence)) busy.cleared++
          return remove.call(this, fence)
        }
        window.restoreMachiProbe = () => {
          gl.clientWaitSync = wait
          gl.deleteSync = remove
          gl.fenceSync = submit
        }
      })
      await host.waitForFunction(() => window.machiProbe.waits > 0)
      const refresh = async (command) => {
        const before = await host.evaluate(() => window.machiProbe)
        await send(command)
        await host.waitForFunction(
          (prior) => window.machiProbe.cleared > prior.cleared && window.machiProbe.frames > prior.frames,
          before
        )
        console.log('Machi refresh', command.type, await host.evaluate(() => window.machiProbe))
      }
      await refresh({ type: 'toggle' })
      assert.equal((await state()).playing, false)
      await refresh({ type: 'seek', time: 25, session })
      assert.equal((await state()).playing, false)
      await host.evaluate(() => window.restoreMachiProbe())
      await send({ type: 'toggle' })
      // 模拟第二个栅栏迟迟未就绪。Machi 已脱离的 GL 资源仍在等待删除时，新画布就应能绘制。
      await host.evaluate(() => {
        const outgoing = document.querySelector('canvas[data-folia-scene="machi"]').getContext('webgl2')
        const wait = outgoing.clientWaitSync.bind(outgoing)
        const fenceSync = outgoing.fenceSync.bind(outgoing)
        let deletion
        outgoing.fenceSync = (...args) => {
          const fence = fenceSync(...args)
          if (!outgoing.canvas.isConnected) deletion = fence
          return fence
        }
        const busy = window.retiring = { polls: 0, lost: false, drawn: false, hold: true }
        outgoing.canvas.addEventListener('webglcontextlost', () => { busy.lost = true }, { once: true })
        outgoing.clientWaitSync = (fence, flags, timeout) => {
          if (busy.hold && fence === deletion) {
            busy.polls++
            return outgoing.TIMEOUT_EXPIRED
          }
          return wait(fence, flags, timeout)
        }
        const api = WebGL2RenderingContext.prototype
        const draw = api.drawElements
        api.drawElements = function (...args) {
          const result = draw.apply(this, args)
          if (this.canvas.dataset?.foliaScene === 'diorama' && this.canvas.isConnected) {
            busy.drawn = true
            api.drawElements = draw
          }
          return result
        }
      })
      await send({ type: 'settings', patch: { style: 'diorama' } })
      await host.waitForFunction(() => window.retiring.polls && window.retiring.drawn)
      const premature = await host.evaluate(() => {
        window.retiring.hold = false
        return window.retiring.lost
      })
      assert.equal(premature, false, 'forced loss over outstanding Machi commands')
      await host.waitForFunction(() => window.retiring.lost)
      console.log('Machi → Diorama', await host.evaluate(() => window.retiring))
      await send({ type: 'settings', patch: { style: 'partita' } })
      await host.waitForFunction(() => document.getElementById('stage')?.dataset.mode === 'partita')
      assert.equal((await state()).session, session)
      assert.ok((await state()).playing)
    }
    assert.ok((await state()).time > 0)
  } finally {
    await app.close()
  }
}
