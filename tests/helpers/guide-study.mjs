// Synthetic, non-personal material for a single participant or an install test.
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { deflateSync } from 'node:zlib'
import { guideWave } from './guide-wave.mjs'

export function prepareStudy(root) {
  const dir = join(root, '练习音乐')
  mkdirSync(dir)
  const files = [join(dir, '晨光.wav'), join(dir, '晚霞.wav')]
  for (const [index, file] of files.entries()) {
    const wave = guideWave(48)
    const notes = index ? [392, 330, 294, 262] : [262, 330, 392, 523]
    for (let i = 44; i < wave.length; i += 2) {
      const t = (i - 44) / 88200
      const beat = t / 0.75
      const phase = beat % 1
      const gain = Math.max(0, Math.min(1, phase * 24, (0.86 - phase) * 6))
      const hz = notes[Math.floor(beat) % notes.length]
      wave.writeInt16LE(Math.round(3200 * gain * Math.sin(2 * Math.PI * hz * t)), i)
    }
    writeFileSync(file, wave, { flag: 'wx' })
  }
  writeFileSync(join(dir, '晨光.lrc'), '[00:00]清晨的风\n[00:06]朝霞升起\n[00:12]沿着小路走到河边\n', {
    flag: 'wx'
  })
  mkdirSync(join(root, '空目录'))
  const legacy = join(root, '旧版样本')
  mkdirSync(legacy)
  const localPlaylists = [
    { localPlaylistIsDefault: true },
    { localPlaylistName: '迁移示例', localPlaylistMusicList: files }
  ]
  writeFileSync(
    join(legacy, 'config.lmd'),
    deflateSync(JSON.stringify({ localPlaylists, playQueue: files, currSong: 1 })),
    { flag: 'wx' }
  )
  return files
}

const parent = resolve('.scratch/runs/quick-start/study')
const times = ['actionSec', 'playSec', 'pickerSec', 'helpSec', 'hintSec']
const tasks = ['secondSolo', 'lyricsSolo', 'saveSolo', 'findSolo']

function prepare(code) {
  assert.match(code ?? '', /^(?:[AB](?:0[1-9]|10)|P(?:0[1-9]|[1-9]\d))$/, 'Use A01–A10, B01–B10 or P01–P99')
  mkdirSync(parent, { recursive: true })
  const root = join(parent, code)
  mkdirSync(root) // Never overwrite a previous session or reuse its profile.
  prepareStudy(root)
  const row = {
    code,
    status: 'pending',
    habit: null,
    keyboardOnly: null,
    ...Object.fromEntries([...times, ...tasks].map((field) => [field, null])),
    blockers: null
  }
  writeFileSync(join(root, 'record.json'), JSON.stringify(row, null, 2) + '\n', { flag: 'wx' })
  console.log('Prepared an empty folder, two synthetic tracks, one LRC and a legacy sample for', code)
}

// Count the ten assigned seats, including early exits. Never read pilot data.
export function summarize(group, read) {
  assert.match(group ?? '', /^[AB]$/)
  const pending = []
  let local = 0,
    keyboard = 0,
    action = 0,
    play = 0,
    second = 0,
    lyricsAndFavorite = 0,
    blockers = 0
  for (let i = 1; i <= 10; i++) {
    const code = group + String(i).padStart(2, '0')
    const row = read(code)
    if (row === undefined || row?.status === 'pending') {
      pending.push(code)
      continue
    }
    assert.equal(row.code, code)
    assert.ok(['complete', 'stopped', 'skipped', 'interrupted'].includes(row.status), code + ' status')
    assert.ok(['local', 'online'].includes(row.habit), code + ' habit')
    assert.equal(typeof row.keyboardOnly, 'boolean', code + ' keyboardOnly')
    for (const f of times)
      assert.ok(row[f] === null || (Number.isFinite(row[f]) && row[f] >= 0), code + ' ' + f)
    for (const f of tasks) assert.equal(typeof row[f], 'boolean', code + ' ' + f)
    assert.ok(Number.isSafeInteger(row.blockers) && row.blockers >= 0, code + ' blockers')
    if (row.status === 'skipped') {
      assert.ok(times.every((f) => row[f] === null) && tasks.every((f) => !row[f]), code + ' skipped')
    }
    if (row.playSec !== null) {
      assert.ok(row.actionSec !== null && row.playSec >= row.actionSec, code + ' play order')
      assert.ok(
        row.pickerSec !== null && row.pickerSec <= row.playSec - row.actionSec,
        code + ' picker duration'
      )
    }
    const solo = (sec, limit) => sec !== null && sec <= limit && (row.hintSec === null || sec < row.hintSec)
    local += Number(row.habit === 'local')
    keyboard += Number(row.keyboardOnly)
    action += Number(solo(row.actionSec, 10))
    play += Number(solo(row.playSec, 60))
    second += Number(row.secondSolo)
    lyricsAndFavorite += Number(row.lyricsSolo && row.saveSolo && row.findSolo)
    blockers += row.blockers
  }
  const ready = pending.length === 0 && local === 5 && keyboard >= 2
  const pass = action >= 9 && play >= 8 && second >= 8 && lyricsAndFavorite >= 8 && blockers === 0
  return {
    group,
    planned: 10,
    pending,
    local,
    keyboard,
    action,
    play,
    second,
    lyricsAndFavorite,
    blockers,
    result: blockers ? 'blocked' : !ready ? 'incomplete' : pass ? 'pass' : 'review'
  }
}

if (import.meta.main) {
  if (process.argv[2] === '--summary') {
    console.log(
      summarize(process.argv[3], (code) => {
        const path = join(parent, code, 'record.json')
        return existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : undefined
      })
    )
  } else prepare(process.argv[2])
}
