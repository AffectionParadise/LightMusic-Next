import { expect, it } from 'vitest'
import { defaults } from '../../src/shared/model'
import { commandSchema } from '../../src/main/commands'
import { update, restorePreferences } from '../../src/main/preferences/preferences'
import { readReminder, suppressUpdate, day } from '../../src/shared/update'
import { releaseEntries } from '../../src/main/updateHistory'
import { answerDecision, ask, connectDecisions, disconnectDecisions } from '../../src/main/decision'

it('migrates stable defaults and bounds saved update configuration and commands', () => {
  const p = structuredClone(defaults)
  restorePreferences(p, { autoDownloadUpdates: true })
  expect([p.updateChannel, p.updateReminder]).toEqual(['stable', ''])
  for (const value of [
    'nightly',
    'https://elsewhere',
    'preview:1.2.3:-1',
    'stable:0.0.1:9999999999999999'
  ]) {
    update(p, { updateChannel: value, updateReminder: value })
    expect([p.updateChannel, p.updateReminder]).toEqual(['stable', ''])
  }
  const chosen = { updateChannel: 'preview', updateReminder: 'preview:1.2.3:0' }
  update(p, chosen)
  const restored = structuredClone(defaults)
  restorePreferences(restored, JSON.parse(JSON.stringify(p)))
  expect(restored).toMatchObject(chosen)
  update(restored, { updateChannel: defaults.updateChannel, updateReminder: '' })
  expect([restored.updateChannel, restored.updateReminder]).toEqual(['stable', ''])
  for (const action of ['cancel', 'clearCache', 'history', 'closeHistory']) {
    expect(commandSchema.safeParse({ type: 'updateAction', action }).success).toBe(true)
    expect(commandSchema.safeParse({ type: 'updateAction', action, path: 'unsafe' }).success).toBe(false)
  }
  expect(commandSchema.safeParse({ type: 'settings', patch: { updateChannel: 'edge' } }).success).toBe(
    false
  )
  expect(commandSchema.safeParse({ type: 'settings', patch: { updateReminder: 'unsafe' } }).success).toBe(
    false
  )
})

it('only suppresses a matching signed release until its deadline or the next version', () => {
  const now = 1800000000000
  const later = 'stable:1.2.3:' + (now + day)
  expect(suppressUpdate(later, 'stable', '1.2.3', now)).toBe(true)
  expect(suppressUpdate(later, 'stable', '1.2.3', now + day)).toBe(false)
  expect(suppressUpdate(later, 'preview', '1.2.3', now)).toBe(false)
  expect(suppressUpdate('preview:1.2.3:0', 'preview', '1.2.3', now)).toBe(true)
  expect(suppressUpdate('preview:1.2.3:0', 'preview', '1.2.4', now)).toBe(false)
  expect(readReminder(null)).toBeUndefined()
})

it('only accepts update answers for a release decision with the current token', async () => {
  let token = ''
  connectDecisions((item) => {
    token = item.token
  })
  try {
    const other = ask({ kind: 'trash', title: 'Other', description: '', confirm: 'OK' })
    answerDecision(token, 'skipUpdate')
    answerDecision(token, 'cancel')
    expect(await other).toBe('cancel')
    const stale = token
    const release = ask({
      kind: 'install',
      title: 'Update',
      description: '',
      release: { notes: '', version: '2.3.4', size: 2 }
    })
    answerDecision(stale, 'remindUpdate')
    answerDecision(token, 'skipUpdate')
    expect(await release).toBe('skipUpdate')
  } finally {
    disconnectDecisions()
  }
})

it('bounds release history and ignores drafts, non-version tags and issuer-supplied download URLs', () => {
  expect(
    releaseEntries([null, {}, { draft: true, tag_name: 'v3.0.0' }, { tag_name: 'v1.0.0/test' }])
  ).toEqual([])
  const entry = {
    tag_name: 'v1.0.1',
    published_at: '2026-12-19T00:00:00Z',
    prerelease: true,
    body: '文'.repeat(9000),
    assets: [{ url: 'unsafe' }]
  }
  const rows = releaseEntries(Array(50).fill(entry))
  expect(rows).toHaveLength(20)
  expect(rows[0]).toEqual({
    date: '2026-12-19',
    version: '1.0.1',
    preview: true,
    notes: '文'.repeat(7999) + '…'
  })
  expect(() => releaseEntries({})).toThrow()
})
