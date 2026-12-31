import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { rejectDraft } from './pv-close.mjs'

// 只暂扣宿主实际解码出的 PCM，编辑器仍经过原有的消息、文件和音频分析流程。
async function holdAudio(w, open, action) {
  const gate = await w.evaluateHandle(() => {
    const send = MessagePort.prototype.postMessage
    let resume
    MessagePort.prototype.postMessage = function (value, ...rest) {
      if (!resume && value?.result?.pcm?.byteLength) {
        resume = () => send.call(this, value, ...rest)
        return
      }
      return send.call(this, value, ...rest)
    }
    return {
      get waiting() { return !!resume },
      release() {
        MessagePort.prototype.postMessage = send
        resume?.()
      }
    }
  })
  try {
    const frame = await open()
    await w.waitForFunction(g => g.waiting, gate)
    await action(frame)
    return frame
  } finally {
    await gate.evaluate(g => g.release())
    await gate.dispose()
  }
}

export async function checkDrop({ w, open, answer, field, shot, audio, pick, waitFile, decision }) {
  const lyrics = { name: 'test.lrc', mimeType: 'text/plain', buffer: Buffer.from('[00:00.00]清晨') }
  const frame = await holdAudio(w, open, async editor => {
    await editor.locator('#view').drop({ files: lyrics })
    await answer('cancel')
    await editor.waitForFunction(() => !window.J.prompting())
  })
  await w.locator('.pv-top button.primary:enabled').waitFor()
  const info = await frame.evaluate(() => {
    const { audio, project } = window.J.ui
    return [audio && audio.duration * 48000, project.audioName, project.lyrics.split('\n').length]
  })
  console.log('取消替换歌词后的原音轨帧数、文件和歌词行数', info)
  assert.deepEqual(info, [18 * 48000 - 1, 'PV 0.wav', 7])
  await shot('drop-lyrics')
  await w.locator('.pv-top .fx-back').click()
  await field.waitFor({ state: 'detached' })

  // 音轨和放弃确认通过同一消息端口依次回到编辑器。先放行音轨，再选择继续编辑。
  const inspector = await (await w.locator('.fx-parameters iframe').elementHandle()).contentFrame()
  const retry = '临窗的灯火'
  const resumed = await holdAudio(w, open, async editor => {
    await editor.locator('#modePro').click()
    await rejectDraft(inspector, editor.locator('#lyrics'), retry, decision)
  })
  await answer('cancel')
  await resumed.waitForFunction(() => !window.J.busy())
  const restored = await resumed.evaluate(async () => {
    await window.J.audioReady()
    const { audio, project } = window.J.ui
    return [audio?.duration * 48000, project.audioName, project.lyrics]
  })
  console.log('放弃确认期间返回音轨，继续编辑后的帧数、文件和歌词', restored)
  await w.locator('.pv-top .fx-back').click()
  await field.waitFor({ state: 'detached' })

  const replacement = { name: 'manual.wav', mimeType: 'audio/wav', buffer: readFileSync(audio) }
  const next = await holdAudio(w, open, async editor => {
    await editor.locator('#modePro').click()
    await editor.locator('#view').drop({ files: [lyrics, replacement] })
    await answer('confirm')
    await editor.waitForFunction(() => window.J.ui.audio?.buffer && window.J.ui.project.audioName === 'manual.wav')
    // 旧宿主音轨仍在等待。导出的首秒应为手选的 550 Hz 单声道，不应混入宿主的 440 Hz。
    const path = await pick('manual-export.wav')
    await editor.locator('#pvWav').click()
    await w.locator('.pv-result').filter({ hasText: 'manual-export.wav' }).waitFor()
    const wav = await waitFile(path)
    assert.equal(wav.readUInt16LE(22), 1)
    const rate = wav.readUInt32LE(24)
    let cycles = 0
    for (let offset = 46; offset < 44 + rate * 2; offset += 2) {
      if (wav.readInt16LE(offset - 2) < 0 && wav.readInt16LE(offset) >= 0) cycles++
    }
    console.log('宿主音轨返回前手选 WAV 实际导出的首秒周期数', cycles)
    assert.ok(Math.abs(cycles - 550) <= 1)
    await w.locator('.pv-top button.primary:enabled').waitFor()
  })
  await w.locator('.pv-top button.primary:enabled').waitFor()
  assert.equal(await next.evaluate(() => window.J.ui.project.audioName), 'manual.wav')
  assert.match(await next.locator('#lyrics').inputValue(), /清晨/)
  await shot('drop-both')
  assert.deepEqual(restored, [18 * 48000 - 1, 'PV 0.wav', retry])
  console.log('同时拖入歌词与音频后仍保留手选音轨')
}
