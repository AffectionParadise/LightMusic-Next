import { expect, it, vi } from 'vitest'
import { createLiziSession } from '../../src/folia/liziSession'

it.each(['lizi-542-thunderhead', 'lizi-552-rainpavilion', 'lizi-604-noir', 'lizi-621-overpass'])(
  '相同时间换歌词时 %s 交接快照，不重建画布或提前切换原词',
  id => {
    const first = {
      lines: [{ startTime: 1, endTime: 5, fullText: '天' }],
      song: { title: '样本' }, seed: '一', staticMode: false
    }
    const session = createLiziSession(id, first)!
    expect(createLiziSession(id, { ...first, staticMode: true })).toBeUndefined()
    const view = session.context
    const read = view.readLiziSong
    const original = read()
    session.commit(structuredClone(first))
    expect(read()).toBe(original)
    session.commit({ ...first, lines: [{ ...first.lines[0], fullText: '雨' }] })
    expect(session.context).toBe(view)
    expect(read().lines[0].fullText).toBe('雨')
    expect(original.lines[0].fullText).toBe('天')
    session.commit(first)
    expect(read().lines[0].fullText).toBe('天')
  }
)

it('高密度屏的软件场景限制像素量，切出后恢复设备倍率且不残留监听器', async () => {
  const source = '../../src/folia/sampling.js'
  const { installSampling } = await import(source)
  const removeEventListener = vi.fn()
  const addEventListener = vi.fn()
  const surface = { devicePixelRatio: 2, removeEventListener, addEventListener }
  vi.stubGlobal('document', { documentElement: { dataset: {} } })
  vi.stubGlobal('window', surface)
  vi.stubGlobal('HTMLCanvasElement', class {})
  try {
    const restore = installSampling(false, false, 0.5, true, true)
    expect(surface.devicePixelRatio).toBe(1)
    restore()
    expect(surface.devicePixelRatio).toBe(2)
    const release = installSampling(false, false, 0.5, true, false)
    expect(surface.devicePixelRatio).toBe(2)
    release()
    expect(addEventListener).not.toHaveBeenCalled()
  } finally {
    vi.unstubAllGlobals()
  }
})
