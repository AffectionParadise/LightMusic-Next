import { expect, it, vi } from 'vitest'
import { directorDefaults, tempoDefaults } from '../../src/shared/foliaDirector'
import { empty } from '../../src/shared/model'
import { tempoAccess } from '../../src/main/assembly/media'

vi.mock('../../src/main/playback/media', () => ({}))
vi.mock('../../src/services/catalogue/discover', () => ({}))
vi.mock('../../src/services/catalogue/sheets', () => ({}))

it('节拍读取按会话、任务、实际曲目和当前隐私设置复核，不使用队列键当曲目编号', () => {
  const s = empty()
  const pending = { session: 8, job: 42 }
  const access = () => tempoAccess(s, pending, 'one', 8, 42)
  s.session = 8
  expect(access()).toBeUndefined()
  s.current = 'item'
  s.queue = [{ key: 'item', id: 'one' }]
  s.tracks.one = { id: 'one', title: '', artist: '', album: '', source: 'QQ', format: 'QQ', duration: 60 }
  expect(access()).toBe('cached')
  s.prefs.foliaDisplay.director = { ...directorDefaults, detection: { ...tempoDefaults, online: true } }
  expect(access()).toBe('online')
  expect(tempoAccess(s, pending, 'item', 8, 42)).toBeUndefined()
  expect(tempoAccess(s, pending, 'one', 8, 41)).toBeUndefined()
  expect(tempoAccess(s, undefined, 'one', 8, 42)).toBeUndefined()
  s.privateTrack = true
  expect(access()).toBeUndefined()
  s.privateTrack = false
  s.privateSession = true
  expect(access()).toBeUndefined()
  s.privateSession = false
  s.session++
  expect(access()).toBeUndefined()
})
