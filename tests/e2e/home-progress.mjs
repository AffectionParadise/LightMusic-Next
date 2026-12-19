// Two isolated installations with differently named copies of the same long recording.
import { _electron as electron } from 'playwright'
import { mkdtempDisposableSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'

const root = mkdtempDisposableSync(join(tmpdir(), 'lm-progress-'))
const progress = join(root.path, 'transfer.json')
const wav = Buffer.alloc(44 + 16000 * 620)
wav.write('RIFF')
wav.writeUInt32LE(wav.length - 8, 4)
wav.write('WAVEfmt ', 8)
wav.writeUInt32LE(16, 16)
wav.writeUInt16LE(1, 20)
wav.writeUInt16LE(1, 22)
wav.writeUInt32LE(8000, 24)
wav.writeUInt32LE(16000, 28)
wav.writeUInt16LE(2, 32)
wav.writeUInt16LE(16, 34)
wav.write('data', 36)
wav.writeUInt32LE(wav.length - 44, 40)
async function run(source) {
  const name = source ? 'original' : 'copy'
  const path = join(root.path, name + '.wav')
  writeFileSync(path, wav)
  const app = await electron.launch({
    args: [resolve('.'), '--mute-audio'],
    env: { ...process.env, LIGHTMUSIC_PROFILE: join(root.path, name), LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
  })
  try {
    const w = await app.firstWindow()
    await w.waitForSelector('main')
    const state = () => w.evaluate(() => window.light.initial())
    const send = (c) => w.evaluate((c) => window.light.send(c), c)
    const pick = (file) =>
      app.evaluate(({ dialog }, file) => {
        dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] })
        dialog.showSaveDialog = async () => ({ canceled: false, filePath: file })
      }, file)
    const exportRecord = async (file) => {
      await pick(file)
      assert.equal(await send({ type: 'home', action: 'export' }), '')
      return JSON.parse(readFileSync(file, 'utf8')).records[0]
    }
    const waitFor = async (check) => {
      for (let i = 0; i < 100; i++) {
        const s = await state()
        if (check(s)) return s
        await w.waitForTimeout(80)
      }
      assert.fail('playback state timeout')
    }
    await pick(path)
    await send({ type: 'files' })
    const id = (await state()).lists.find((l) => l.id === 'local').ids[0]
    assert.ok(id)
    await send({ type: 'play', ids: [id] })
    const { session } = await waitFor((s) => s.playing && s.time > 0.25 && !s.error)
    const position = source ? 74 : 23
    await send({ type: 'seek', session, time: position })
    await waitFor((s) => s.time > position + 0.3)
    await send({ type: 'toggle' })
    const paused = await waitFor((s) => !s.playing)
    assert.ok(paused.time >= position)
    const mark = (value, label) => send({ type: 'playbackTools', session, action: 'mark', value, label })
    await mark(position, name)
    if (source) {
      await send({ type: 'stop' })
      const record = await exportRecord(progress)
      assert.equal(record.marks[0].label, name)
      assert.ok(record.position >= position)
      return record
    }
    const preview = async () => {
      await pick(progress)
      assert.equal(await send({ type: 'home', action: 'preview' }), '')
      return (await state()).home.preview
    }
    const merge = (key) => send({ type: 'home', action: 'merge', value: key })
    const [change] = await preview()
    assert.ok(change && change.current < change.position && change.marks === 2)
    await mark(15, 'local edit')
    assert.match(await merge(change.key), /重新预览/)
    const [latest] = await preview()
    assert.equal(latest.marks, 3)
    assert.equal(await merge(latest.key), '')
    const applied = await state()
    assert.ok(!applied.playing)
    assert.deepEqual(
      applied.tools.notes.marks.map((m) => m.label),
      ['local edit', 'copy', 'original']
    )
    await send({ type: 'stop' })
    const result = await exportRecord(join(root.path, 'merged.json'))
    console.log(
      'seconds before / imported / active / re-exported',
      paused.time,
      latest.position,
      applied.time,
      result.position
    )
    assert.ok(
      Math.abs(result.position - latest.position) < 0.25,
      'stopping the current track erased imported progress'
    )
    assert.ok(
      Math.abs(applied.time - latest.position) < 0.25,
      'paused playhead did not follow imported progress'
    )
    assert.deepEqual(await preview(), [])
    await send({ type: 'play', ids: [id] })
    const resumed = await waitFor((s) => s.playing && s.time >= latest.position && !s.error)
    assert.ok(resumed.time < latest.position + 3)
    console.log('PASS fingerprint, stale preview, bookmark merge, paused position and resume')
    return result
  } finally {
    await app.close()
  }
}
try {
  const a = await run(true)
  const b = await run(false)
  assert.equal(a.key, b.key)
} finally {
  root.remove()
}
