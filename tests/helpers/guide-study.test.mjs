import test from 'node:test'
import assert from 'node:assert/strict'
import { summarize } from './guide-study.mjs'

// In-memory examples only. Never mix benchmark data with field observations.
function run(change = () => ({})) {
  return summarize('B', (code) => {
    const index = Number(code.slice(1))
    const edits = change(index)
    if (edits === undefined) return
    return {
      code,
      status: 'complete',
      habit: index <= 5 ? 'local' : 'online',
      keyboardOnly: index >= 9,
      actionSec: 10,
      playSec: 60,
      pickerSec: 20,
      helpSec: null,
      hintSec: null,
      secondSolo: true,
      lyricsSolo: true,
      saveSolo: true,
      findSolo: true,
      blockers: 0,
      ...edits
    }
  })
}
test('inclusive deadlines, interruptions, combined tasks and help timing', () => {
  const result = run((i) => ({
    status: i === 1 ? 'interrupted' : 'complete',
    hintSec: i === 1 ? 10 : i === 2 ? 60 : null,
    helpSec: 8,
    secondSolo: i > 2,
    lyricsSolo: i !== 1,
    findSolo: i !== 2
  }))
  assert.deepEqual([result.action, result.play, result.second, result.lyricsAndFavorite], [9, 8, 8, 8])
  assert.equal(result.result, 'pass')
  assert.equal(run((i) => ({ playSec: i < 4 ? 61 : 60 })).result, 'review')
  assert.equal(run((i) => ({ blockers: Number(i === 3) })).result, 'blocked')
})
test('missing seats, early exits and wrong quotas cannot inflate the sample', () => {
  const missing = run((i) => (i === 2 ? undefined : {}))
  assert.deepEqual(missing.pending, ['B02'])
  assert.equal(missing.result, 'incomplete')
  assert.equal(run(() => ({ keyboardOnly: false })).result, 'incomplete')
  assert.equal(run(() => ({ habit: 'online' })).result, 'incomplete')
  const skipped = run((i) =>
    i < 3
      ? {
          status: 'skipped',
          actionSec: null,
          playSec: null,
          pickerSec: null,
          secondSolo: false,
          saveSolo: false,
          findSolo: false,
          lyricsSolo: false
        }
      : {}
  )
  assert.deepEqual([skipped.planned, skipped.action, skipped.result], [10, 8, 'review'])
})
test('reject invalid observations and pilot IDs', () => {
  assert.throws(() => run(() => ({ playSec: 5 })))
  assert.throws(() => run(() => ({ pickerSec: 55 })))
  assert.throws(() => run(() => ({ secondSolo: null })))
  assert.throws(() => run(() => ({ status: 'skipped' })))
  assert.throws(() => summarize('P', () => undefined))
})
