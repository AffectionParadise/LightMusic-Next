import { describe, expect, it } from 'vitest'
import { lyricPlaybackRate, lyricReaderClassName, lyricSeekTime } from '../../src/renderer/src/features/lyrics/lyricsModel'

describe('歌词阅读器模型', () => {
  it('显示与跳转使用合并后的秒偏移，并将负位置限制到歌曲开头', () => {
    expect(lyricSeekTime(0.1, 0.15)).toBe(0)
    expect(lyricSeekTime(10, 0.25)).toBe(9.75)
    expect(lyricSeekTime(10, -0.125)).toBe(10.125)
    expect(lyricSeekTime(0, 0)).toBe(0)
  })

  it('按预览、练习、视频和普通播放优先级选择速度', () => {
    const queue = [{ key: 'video-key', id: 'video' }, { key: 'audio-key', id: 'audio' }]
    const tracks = { video: { video: true }, audio: { video: false } } as never
    expect(lyricPlaybackRate({ preview: true, speed: 1.1, videoSpeed: 0.8, notesSpeed: 1.4, queue, current: 'video-key', tracks })).toBe(1.1)
    expect(lyricPlaybackRate({ preview: false, speed: 1.1, videoSpeed: 0.8, notesSpeed: 1.4, queue, current: 'video-key', tracks })).toBe(1.4)
    expect(lyricPlaybackRate({ preview: false, speed: 1.1, videoSpeed: 0.8, notesSpeed: 0, queue, current: 'video-key', tracks })).toBe(0.8)
    expect(lyricPlaybackRate({ preview: false, speed: 1.1, videoSpeed: 0.8, notesSpeed: 0, queue, current: 'audio-key', tracks })).toBe(1.1)
  })

  it('按阅读状态生成稳定类名', () => {
    expect(lyricReaderClassName({ reduced: true, reading: true, synced: false, playing: true }))
      .toBe('lyric-scroll low-motion reading untimed playing')
    expect(lyricReaderClassName({ reduced: false, reading: false, synced: true, playing: false }))
      .toBe('lyric-scroll')
  })
})
