import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'
import { guideWave } from './guide-wave.mjs'

// 只使用隔离资料和本地音频。Windows 不占用系统音频设备，播放时钟仍由应用推进。
export async function launchStage(directory) {
  const id = 'e'.repeat(64)
  const path = join(directory, id + '.wav')
  writeFileSync(path, guideWave(60))
  writeFileSync(join(directory, id + '.lrc'), '[00:00.00]舞台恢复\n[00:10.00]继续播放')
  writeFileSync(join(directory, 'library.json'), JSON.stringify({
    version: 1, data: { [id]: { id, path, title: 'Test', artist: 'QA', format: 'WAV', duration: 60, qualityChecked: true } },
    lists: [{ id: 'local', kind: 'local', title: 'QA', ids: [id] }],
    current: id, queue: [{ id, key: id }],
    prefs: { autoCheckUpdates: false, onlineLyrics: false, hotSearch: false, output: 'browser',
      style: 'partita', visualizerFps: 60, powerSave: false, reduceFeedback: false, autoResume: false, followOS: false, followSystemMotion: false }
  }))
  // Linux 的透明度不可控，帧订阅依赖映射到测试桌面的窗口。
  const env = {
    ...process.env,
    LIGHTMUSIC_PROFILE: directory,
    LIGHTMUSIC_TEST_WINDOWS: process.env.LIGHTMUSIC_TEST_WINDOWS || (process.platform === 'linux' ? 'visible' : 'hidden')
  }
  delete env.ELECTRON_RUN_AS_NODE
  const args = [resolve('.'), '--mute-audio']
  if (process.platform === 'win32') args.push('--disable-audio-output')
  const software = env.FOLIA_SOFTWARE === '1'
  if (software) args.push('--use-gl=angle', '--use-angle=swiftshader')
  const app = await electron.launch({ args, env })
  return { app, id, software }
}

// 等待播放器确认目标动效。只依赖旧 iframe 的 mode，会在播放器已经自愈时继续等一个已销毁的文档。
export async function activeStage(page, mode) {
  const element = page.locator('main > iframe.folia[data-stage-state="ready"][data-stage-mode=' + JSON.stringify(mode) + ']')
  const handle = await element.elementHandle()
  try {
    const frame = await handle.contentFrame()
    assert.ok(frame && !frame.isDetached(), 'Folia stage detached before binding')
    await frame.waitForFunction(name => document.getElementById('stage')?.dataset.mode === name, mode)
    return frame
  } finally {
    await handle.dispose()
  }
}

// 进程间隔离和共享渲染器都会用到同一入口。舞台重建后 URL 未变，须核对文档的时间原点。
export async function bindStage(page, host) {
  let dev, target
  try {
    dev = await page.context().newCDPSession(host)
    target = 'stage'
  } catch (error) {
    if (!error.message.includes('does not have a separate CDP session')) throw error
    dev = await page.context().newCDPSession(page)
    target = 'shared'
  }
  const contexts = new Set()
  const remember = ({ context }) => {
    if (context.auxData?.isDefault) contexts.add(context.id)
  }
  dev.on('Runtime.executionContextCreated', remember)
  try {
    await dev.send('Runtime.enable')
    const origin = await host.evaluate(() => performance.timeOrigin)
    for (const contextId of contexts) {
      const { result } = await dev.send('Runtime.evaluate', {
        contextId,
        expression: 'document.getElementById("stage") && [location.href, performance.timeOrigin]',
        returnByValue: true
      })
      if (result.value?.[0] === host.url() && result.value[1] === origin)
        return { dev, stageContext: contextId, target }
    }
    throw new Error('unable to identify the active Folia document')
  } catch (error) {
    await dev.detach().catch(() => {})
    throw error
  } finally {
    dev.off('Runtime.executionContextCreated', remember)
  }
}
