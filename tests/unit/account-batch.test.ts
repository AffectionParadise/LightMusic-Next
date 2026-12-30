import { randomUUID } from 'node:crypto'
import { expect, it } from 'vitest'
import { accountBatch } from '../../src/renderer/src/features/accounts/accountItemModel'
import { accountSchema } from '../../src/main/integrations/accountRequest'
import { accountBatchLimit, type PersonalItem } from '../../src/shared/sourceAccounts'

it('账号播放保留重复位置，下载资格和空选区分别计算', () => {
  const item: PersonalItem = { key: 'first', kind: 'song', title: '同一录音', video: true }
  const repeated = { ...item, key: 'second' }
  const missing = { ...item, key: 'third', unavailable: true, download: true }
  expect(accountBatch([item, missing, repeated], false, true)).toMatchObject({
    playable: [item, repeated], downloads: [missing], play: 'Play loaded videos', video: true
  })
  expect(accountBatch([], true, false)).toMatchObject({ playable: [], downloads: [], video: false, play: '播放所选' })
})

it('账号批量入口和主进程共用 500 行上限，连续播放和重复行键分别校验', () => {
  expect(accountBatchLimit).toBe(500)
  const base = { source: 'NC', revision: 1 }
  const items = Array.from({ length: 501 }, (): PersonalItem => ({ key: randomUUID(), kind: 'song', title: '样本' }))
  const keys = items.map(item => item.key)
  const tracks = (keys: string[]) => accountSchema.safeParse({ ...base, op: 'tracks', action: 'play', keys }).success
  for (const count of [500, 501]) {
    expect(accountBatch(items.slice(0, count), true, true).overLimit).toBe(count > 500)
    expect(tracks(keys.slice(0, count))).toBe(count <= 500)
  }
  expect(tracks([])).toBe(false)
  expect(tracks([keys[0], keys[0]])).toBe(false)
  expect(accountSchema.safeParse({ ...base, op: 'play', keys, key: keys[0] }).success).toBe(true)
})
