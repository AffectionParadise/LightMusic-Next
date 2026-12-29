import { expect, it } from 'vitest'
import { AccountVisit } from '../../src/renderer/src/features/accounts/accountVisit'
import { appendPage, updateAccountRow } from '../../src/renderer/src/features/accounts/pages'

it('keeps the selected account category when later pages omit the selector', () => {
  const variants = [{ id: '3006', name: '精选' }]
  const first = appendPage(undefined, {
    items: [{ kind: 'song', key: 'a', title: 'A' }],
    variants, selectedVariant: '3006', more: true
  }, 1, 'recommended')
  const last = { items: [], more: false }
  expect(appendPage(first, last, 2, 'recommended')).toMatchObject({ variants, selectedVariant: '3006' })
  expect(appendPage(first, { ...last, variants: [] }, 2, 'recommended').selectedVariant).toBeUndefined()
  expect(appendPage(undefined, last, 1, 'recommended').variants).toBeUndefined()
})

it('does not let a late page release a foreground command or its continuation', async () => {
  const visit = new AccountVisit()
  visit.continuation = 'old'
  const page = visit.start('append')!
  const late = Promise.resolve().then(() => {
    if (visit.owns(page)) visit.continuation = 'stale'
    return visit.finish(page)
  })
  const command = visit.start('command')!
  expect(visit.continuation).toBeUndefined()
  expect(visit.start('replace')).toBeUndefined()
  expect(visit.start('append')).toBeUndefined()
  expect(await late).toBe(false)
  expect(visit.owns(command)).toBe(true)
  expect(visit.finish(command)).toBe(true)
})

it('ignores an old observer callback after a manual page load with the same foreground version', () => {
  const visit = new AccountVisit()
  const version = visit.version
  const seen: number[] = []
  const stale = visit.nextPage(() => seen.push(2))
  const page = visit.start('append')!
  stale()
  visit.finish(page)
  stale()
  visit.nextPage(() => seen.push(3))()
  expect(seen).toEqual([3])
  expect(visit.version).toBe(version)
})

it('invalidates queued work, confirmation and video fallback on exit and reentry', () => {
  const visit = new AccountVisit()
  const old = visit.start('likeStatus')!
  const inspect = visit.inspect()
  const newest = visit.inspect()
  expect(inspect()).toBe(false)
  expect(newest()).toBe(true)
  const stale = visit.nextPage(() => { throw Error('退出后不应继续翻页') })
  visit.cancel()
  stale()
  expect(newest()).toBe(false)
  expect(visit.finish(old)).toBe(false)
  const current = visit.start('likeStatus')!
  expect(current.version).not.toBe(old.version)
  const replace = visit.start('replace')!
  expect(visit.finish(current)).toBe(false)
  expect(visit.owns(replace)).toBe(true)
})

it('applies confirmed cloud updates by occurrence and keeps the original page number', () => {
  const item = { kind: 'song' as const, key: 'a', title: 'A', identity: 'one' }
  const data = appendPage(undefined, {
    items: [item, { ...item, key: 'b' }], more: false
  }, 1, 'playlist')
  const base = { key: 'a', source: 'NC' as const, revision: 1 }
  const remove = { ...base, op: 'member' as const, value: false, list: 'my-list' }
  expect(updateAccountRow(data, 'playlist', remove)?.items.map((i) => i.key)).toEqual(['b'])
  expect(updateAccountRow(data, 'playlist', { ...remove, value: true })).toBe(data)
  expect(updateAccountRow(data, 'playlist', { ...remove, key: 'gone' })).toBe(data)
  expect(updateAccountRow(undefined, 'playlist', remove)).toBeUndefined()
  expect(updateAccountRow(data, 'playlist', { ...base, op: 'like', value: false })).toBe(data)
  expect(updateAccountRow(data, 'likes', { ...base, op: 'like', value: false })?.items).toHaveLength(1)
  expect(updateAccountRow(data, 'playlist', { ...base, op: 'subscribe', value: true })?.items[0].subscription).toBe(true)
  const dislike = { ...base, op: 'dislike' as const }
  expect(updateAccountRow(data, 'fm', dislike, item)?.items).toHaveLength(1)
  const fresh = { ...item, key: 'new', identity: 'two' }
  expect(updateAccountRow(data, 'fm', dislike, fresh)?.items[0]).toMatchObject({ ...fresh, page: 1 })
  expect(data.items[0]).toEqual({ ...item, page: 1 })
})
