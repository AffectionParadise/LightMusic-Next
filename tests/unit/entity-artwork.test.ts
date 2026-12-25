import { expect, it, vi } from 'vitest'
import { backup, resourceFavorites } from '../../src/core/legacy'
import { EntityArtwork } from '../../src/main/library/entityArtwork'
import { entityKey, type Entity } from '../../src/shared/model'

const cover = 'https://p1.music.126.net/test/cover.jpg'
const portrait = 'https://thirdqq.qlogo.cn/g?b=qq&k=picture&s=100'
const playlist: Entity = { source: 'NC', id: '72', name: 'A', by: 'B', kind: 'playlist' }
const tile = (item: Entity) => 'tile-' + entityKey(item)

it('keeps durable artwork across sparse account/detail data, saving, restart and Java export', () => {
  const saved: Entity[] = []
  const directory = new EntityArtwork(() => saved, vi.fn(), vi.fn())
  for (const kind of ['album', 'playlist', 'rank', 'radio', 'artist', 'user'] as const) {
    const person = kind === 'user'
    const item = { ...playlist, kind, source: person ? 'QQ' : 'NC' }
    const image = person ? portrait : cover
    directory.register({ ...item, image: image + (person ? '&' : '?') + 'private=omit' })
    directory.register({ ...item, image: 'light://art/avatar-account-session' })
    const favorite = directory.entities.get(entityKey(item))!
    expect(favorite.image).toBe(image)
    saved.push(favorite)
  }
  expect(directory.register({ ...playlist, source: 'KG' }).image).toBeUndefined()
  const raw = { playlistCollection: [{ source: 0, id: '72', name: 'A', extra: 'keep' }] }
  const exported = JSON.parse(backup([], {}, raw, saved))
  expect(exported.playlistCollection[0]).toMatchObject({ extra: 'keep', coverImgUrl: cover })
  const restored = resourceFavorites(exported)
  expect(restored).toHaveLength(6)
  const restarted = new EntityArtwork(() => restored, vi.fn(), vi.fn())
  for (const item of restored) {
    restarted.register(item)
    expect(restarted.art.get(tile(item))).toBe(item.kind === 'user' ? portrait : cover + '?param=320y320')
  }
})

it('persists a changed directory image only after verification, even when responses arrive out of order', () => {
  const item = { ...playlist, image: cover }
  const saved = [item]
  const changed = vi.fn()
  const directory = new EntityArtwork(() => saved, vi.fn(), changed)
  directory.register(item)
  directory.register({ ...item, image: cover + '.first' })
  const first = directory.registered(tile(item))
  directory.register({ ...item, image: cover + '.second' })
  const second = directory.registered(tile(item))
  expect(item.image).toBe(cover)
  if (typeof first !== 'object' || typeof second !== 'object') throw Error('missing verification')
  expect(first.fallback).toBe(cover + '?param=320y320')
  first.accept()
  expect(changed).not.toHaveBeenCalled()
  second.accept()
  expect(item.image).toBe(cover + '.second')
  expect(changed).toHaveBeenCalledTimes(1)
})

it('restores approved relative paths and discards session-only URLs in older collections', () => {
  const items = resourceFavorites({ radioCollection: [
    { source: 5, id: 1, coverImgUrl: 'storages/album/pic.jpg' },
    { source: 7, id: 2, image: '/covers/2.jpg' },
    { source: 0, id: 3, image: 'light://art/avatar-account-old' }
  ] })
  expect(items.map(item => item.image)).toEqual([
    'https://imagev2.xmcdn.com/storages/album/pic.jpg',
    'https://static.missevan.com/covers/2.jpg',
    undefined
  ])
})

it('looks up only saved entities, coalesces requests and commits only after a successful image response', async () => {
  const item = { ...playlist, image: cover + '.old' }
  const saved = [item]
  const lookup = vi.fn(async () => ({ ...playlist, image: cover }))
  const changed = vi.fn()
  const directory = new EntityArtwork(() => saved, lookup, changed)
  directory.register(item)
  const signal = new AbortController().signal
  expect(directory.recover('tile-KG-playlist-72', signal)).toBeUndefined()
  expect(directory.recover('avatar-account-session', signal)).toBeUndefined()
  const task = directory.recover(tile(item), signal)
  expect(directory.recover(tile(item), signal)).toBe(task)
  const result = await task
  expect(result?.src).toBe(cover + '?param=320y320')
  expect(lookup).toHaveBeenCalledTimes(1)
  expect(item.image).toBe(cover + '.old')
  expect(changed).not.toHaveBeenCalled()
  result!.accept()
  result!.accept()
  expect(item.image).toBe(cover)
  expect(directory.art.get(tile(item))).toBe(result!.src)
  expect(changed).toHaveBeenCalledTimes(1)
  expect(directory.recover(tile(item), signal)).toBeUndefined()
})

it('ignores cancelled, mismatched or unsafe results and never restores a removed favorite', async () => {
  const item = { ...playlist }
  let saved = [item]
  const changed = vi.fn()
  const lookup = vi.fn(async () => ({ ...item, image: cover }))
  const directory = new EntityArtwork(() => saved, lookup, changed)
  const control = new AbortController()
  const task = directory.recover(tile(item), control.signal)
  control.abort()
  expect(await task).toBeUndefined()
  const signal = new AbortController().signal
  const repair = await directory.recover(tile(item), signal)
  expect(repair).toBeDefined()
  saved = [{ ...item }]
  repair!.accept()
  for (const invalid of [{ ...item, source: 'KG', image: cover }, { ...item, image: 'file:///invalid' }]) {
    saved = [{ ...item }]
    lookup.mockResolvedValueOnce(invalid)
    expect(await directory.recover(tile(item), signal)).toBeUndefined()
  }
  expect(changed).not.toHaveBeenCalled()
  expect(directory.art.size).toBe(0)
})

it('limits parallel detail calls and discards results superseded by a visible directory card', async () => {
  const saved = Array.from({ length: 9 }, (_, i) => ({ ...playlist, id: String(i + 1) }))
  let active = 0, peak = 0
  const changed = vi.fn()
  const directory = new EntityArtwork(() => saved, async item => {
    peak = Math.max(peak, ++active)
    await new Promise(resolve => setTimeout(resolve, 1))
    active--
    return { ...item, image: cover }
  }, changed)
  const tasks = saved.map(item => directory.recover(tile(item), new AbortController().signal))
  directory.register({ ...saved[0], image: cover + '.new' })
  const results = await Promise.all(tasks)
  expect(peak).toBe(3)
  expect(results[0]).toBeUndefined()
  expect(results.filter(Boolean)).toHaveLength(8)
  expect(saved[0].image).toBe(cover + '.new')
  expect(changed).toHaveBeenCalledTimes(1)
})
