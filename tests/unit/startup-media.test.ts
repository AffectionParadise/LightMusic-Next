import { beforeEach, expect, it, vi } from 'vitest'
import { empty } from '../../src/shared/model'
import { restoreMedia } from '../../src/main/lifecycle/startupMedia'
import { restoreLx } from '../../src/main/integrations/lx'
import { expireEpisodes } from '../../src/services/library/episodeRetention'

vi.mock('electron', () => ({ app: {}, shell: {} }))
vi.mock('../../src/main/system', () => ({ proxy: vi.fn(), trimCache: vi.fn() }))
vi.mock('../../src/main/integrations/systemMediaControls', () => ({ registerSystemMedia: vi.fn() }))
vi.mock('../../src/main/integrations/lx', () => ({ restoreLx: vi.fn() }))
vi.mock('../../src/services/library/episodeRetention', () => ({ expireEpisodes: vi.fn() }))

beforeEach(() => { vi.resetAllMocks() })
it.each(['early', 'expiry', 'lx', 'finish'])('启动恢复与退出互斥 %s', async stage => {
  let closing = stage === 'early'
  const lib = { s: empty(), data: {}, later: vi.fn() }
  const podcasts = { view: vi.fn(), cleanup: true }
  const prepareDesktop = vi.fn()
  const repairTracks = vi.fn()
  vi.mocked(expireEpisodes).mockImplementationOnce(async (_root, _s, _data, _trash, enabled) => {
    closing = stage === 'expiry'
    expect(enabled()).toBe(!closing)
  })
  vi.mocked(restoreLx).mockImplementationOnce(async () => { closing = stage === 'lx' })
  await restoreMedia({ lib, podcasts, profile: 'test', isExiting: () => closing, prepareDesktop, repairTracks })
  const resume = stage === 'lx' || stage === 'finish'
  expect(expireEpisodes).toHaveBeenCalledTimes(stage === 'early' ? 0 : 1)
  expect(prepareDesktop).toHaveBeenCalledTimes(resume ? 1 : 0)
  expect(lib.later).toHaveBeenCalledTimes(resume ? 1 : 0)
  expect(restoreLx).toHaveBeenCalledTimes(resume ? 1 : 0)
  expect(repairTracks).toHaveBeenCalledTimes(stage === 'finish' ? 1 : 0)
})
