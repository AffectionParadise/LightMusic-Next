import { describe, expect, it, vi } from 'vitest'
import { wordProgress } from '../../src/core/lyrics'
import { sourceFurigana } from '../../src/core/furigana'
import { captionIntervals } from '../../src/folia/captionIntervals'
import { captionContent, stageDecoration, stageTimeline } from '../../src/core/foliaCaptions'
import { stageSelections } from '../../src/folia/stageSelections'
import { foliaDisplayDefaults as display, stageModes } from '../../src/shared/foliaPresentation'
import type { Line } from '../../src/shared/lyricLine'
import modes from '../fixtures/folia-57.json'

const all = { translation: true, romanization: true, kana: true, timed: true }
const word = (text: string, startTime: number, endTime: number) => ({ text, startTime, endTime })
const lyric: Line = {
  time: 1, endTime: 5, text: '空へ', words: [word('空', 1, 4), word('へ', 4, 5)],
  sub: '向天空', subWords: [word('向', 1, 2), word('天空', 2, 5)],
  roman: 'sora e', romanWords: [word('sora ', 1, 3), word('e', 3, 5)],
  furigana: [{ start: 0, end: 1, reading: 'そら', words: [word('そ', 1, 2), word('ら', 2, 4)] }],
  alternateTexts: [{ role: 'translation', text: '向天空' }, { role: 'kana', text: 'そらへ' }]
}

describe('Folia 逐行副轨', () => {
  it.each([['海へ', 'うみ', 'え'], ['空は', 'ソラ', 'ワ'], ['水を', 'みず', 'お']])(
    '整轨助词的读音和独立时钟优先，%s 的汉字上标只绑定自己的音节', (text, head, tail) => {
      const kanaWords = [word(head, 1, 2), word(tail, 2, 5)]
      const line: Line = { time: 1, text, words: [word(text, 1, 5)], kana: head + tail, kanaWords }
      line.furigana = sourceFurigana(line, true, true)
      expect(line.furigana?.[0].words).toMatchObject([{ startTime: 1, endTime: 2 }])
      expect(stageTimeline([line], 6, display, all).captions?.[0]).toEqual([
        expect.objectContaining({ track: 'kana', text: head + tail, pieces: kanaWords })
      ])
    }
  )
  it('原文标点不应吞掉整行片假名或替换助词，稀疏注音仍保留原句标点', () => {
    const kanaWords = [word('ヨル', 1, 2), word('エ', 2, 5)]
    const line: Line = { text: '夜へ！', time: 1, words: [], kana: 'ヨルエ', kanaWords }
    line.furigana = sourceFurigana(line, true, true)
    const kana = (value: Line) => stageTimeline([value], 6, display, all).captions?.[0][0]
    expect(kana(line)).toMatchObject({ text: 'ヨルエ', pieces: kanaWords })
    expect(kana({ ...line, text: '夜！', kana: 'よる', kanaWords: [word('よる', 1, 2)] })?.text).toBe('よる！')
  })
  it('副轨音节重叠时，保留原先速度并在下一音节起唱时补齐，回跳可逆', () => {
    const track = [word('海', 1, 5), word('洋', 4, 5)]
    for (const [time, a, b] of [[2.5, 0.375, 0], [4, 1, 0], [4.5, 1, 0.5], [2.5, 0.375, 0]])
      expect([wordProgress(track, 0, time), wordProgress(track, 1, time)]).toEqual([a, b])
  })
  it('仅有汉字读音时保留未计时的送假名，不借用汉字的时间', () => {
    const source = { ...lyric, kana: 'そら', kanaWords: lyric.furigana![0].words }
    expect(stageTimeline([source], 6, display, all).captions?.[0][0]).toMatchObject({
      track: 'kana', text: 'そらへ', pieces: [...source.kanaWords!, word('へ', -1, -1)]
    })
  })
  it('固定实测清单，不能静默跳过缺失的样式', () => {
    expect(new Set(modes).size).toBe(57)
    expect(stageModes).toEqual(expect.arrayContaining(modes))
  })
  it('按有效主词索引发送三轨，保留各轨独立时钟和读音后的原文', () => {
    const { lines, captions } = stageTimeline([{ text: '标题', time: -1, words: [] }, lyric], 9, display, all)
    expect(lines).toHaveLength(1)
    expect(lines[0].translation).toBeUndefined()
    expect(lines[0].alternateTexts).toBeUndefined()
    expect(lines[0].romanization).toBeUndefined()
    expect(captions?.[0].map(r => [r.track, r.text, r.pieces])).toEqual([
      ['kana', 'そらへ', [...lyric.furigana![0].words!, word('へ', -1, -1)]],
      ['romanization', 'sora e', lyric.romanWords],
      ['translation', '向天空', lyric.subWords]
    ])
    expect(lyric.alternateTexts).toHaveLength(2)
  })
  it('自动时尊重各开关，关字幕、空行或仅有间奏时不创建副轨', () => {
    const project = (options: typeof all) => stageTimeline([lyric], 9, display, options).captions
    expect(project({ ...all, romanization: false, kana: false })?.[0].map(r => r.track)).toEqual(['translation'])
    expect(project({ ...all, translation: false })?.[0].map(r => r.track)).toEqual(['kana', 'romanization'])
    expect(project({ ...all, translation: false, kana: false, romanization: false })).toBeNull()
    expect(stageTimeline([lyric], 9, { ...display, subtitles: false }, all).captions).toBeNull()
    expect(stageTimeline([{ ...lyric, kind: 'instrumental' }], 9, display, all).captions).toBeNull()
    expect(stageTimeline([], 0, display, all).captions).toBeNull()
  })
  it('手动行序独立于自动开关，预告跳过间奏，不串入上句的音节', () => {
    const lines: Line[] = [lyric, { kind: 'instrumental', time: 5, text: '···', words: [] },
      { time: 8, text: '山', words: [] }]
    const layout = { ...display, rows: 'current+translation+next' }
    const { captions } = stageTimeline(lines, 10, layout, { ...all, translation: false })
    expect(captions?.[0].map(r => r.text)).toEqual(['空へ', '向天空', '山'])
    expect(captions?.[0][2].pieces).toBeUndefined()
    expect(captions?.[1]).toEqual([])
    expect(captions?.[2].map(r => r.text)).toEqual(['山'])
    expect(stageTimeline(lines, 10, { ...display, content: 'romanization' }, all).captions?.[0])
      .toMatchObject([{ text: 'sora e' }])
  })
  it('不为残缺、错配或关闭的音节编造进度，仍保留整行正文与原有罗马音轨', () => {
    const line = { ...lyric, subWords: [word('天空', 1, 4)], roman: undefined,
      providedRoman: 'so ra', providedRomanWords: [word('so ', 1, 2), word('ra', 2, 5)] }
    const { captions } = stageTimeline([line], 9, display, all)
    expect(captions?.[0][1].pieces).toEqual(line.providedRomanWords)
    expect(captions?.[0][2]).toMatchObject({ text: '向天空', pieces: undefined })
    expect(stageTimeline([line], 9, display, { ...all, timed: false }).captions?.[0].every(r => !r.pieces)).toBe(true)
  })
  it('保留和声自己的起止时间，禁用和声时不渲染其副轨', () => {
    const lead = { ...lyric, backing: [{ time: 2, endTime: 3, text: '風', sub: '风', words: [] }] }
    expect(stageTimeline([lead], 8, display, all).captions?.[0].at(-1))
      .toMatchObject({ text: '风', from: 2, to: 3, harmony: true })
    expect(stageTimeline([lead], 8, { ...display, harmony: false }, all).captions?.[0]).toHaveLength(3)
  })
  it('跨句和声包含首尾，主唱的空白段与回跳不截断和声', () => {
    const lead = { ...lyric, backing: [{ time: 0, endTime: 8, text: '風', sub: '风', words: [] }] }
    const second = { time: 6, text: '山', sub: '高山', words: [], endTime: 9 }
    const { captions } = stageTimeline([lead, second], 10, display, all)
    const clock = captionIntervals(captions!)
    const text = (time: number, start?: number) => clock.rows(clock.locate(time), start).map(r => r.text)
    expect(text(0)).toEqual(['风'])
    expect(text(5, 1)).toEqual(['そらへ', 'sora e', '向天空', '风'])
    expect(text(5.01)).toEqual(['风'])
    expect(text(8, 6)).toEqual(['高山', '风'])
    expect(text(8.001, 6)).toEqual(['高山'])
    expect(text(0.5)).toEqual(['风'])
  })
  it('相同起点、不同终点的合唱行独立退场，缺译文不额外消耗预告行', () => {
    const missing = { ...lyric, sub: undefined }
    const lines = [missing, { ...lyric, endTime: 7 }, { ...lyric, time: 8, endTime: 10, text: '终' }]
    const layout = { ...display, rows: 'current+translation+next', upcoming: true }
    const { captions } = stageTimeline(lines, 10, layout, all)
    expect(captions?.[0].filter(r => r.track === 'next')).toHaveLength(1)
    const clock = captionIntervals(captions!)
    expect(clock.rows(clock.locate(6), 1)).toEqual(captions![1])
  })
  it('动效专属开关在自动布局下生效，独立场景文字只接收单轨', () => {
    const mode = 'mod:visualizer-jump:jump-course'
    const params = { translationMode: 'off' }
    expect(captionContent(display, mode, params)).toBe('off')
    expect(captionContent({ ...display, rows: 'translation' }, mode, params)).toBe('auto')
    expect(stageDecoration('claddagh')).toBeUndefined()
    const decoration = stageDecoration('claddagh', { tuning: { showTranslation: true } })
    const { lines } = stageTimeline([lyric], 6, display, { ...all, decoration })
    expect(lines[0].translation).toBe('向天空')
    expect(lines[0].romanization).toBeUndefined()
    expect(lines[0].alternateTexts).toBeUndefined()
  })
  it('米偌在纸面和透明模式都能交换原词与译文，保留主副字轴和缺译行', () => {
    const source = [lyric, { time: 5, text: '未翻译', words: [] }, { time: 6, text: '原文', sub: '…', words: [] }]
    for (const transparent of [true, false]) {
      const decoration = stageDecoration('miro', { tuning: { transparent, swapTranslation: true } })
      const options = { ...all, decoration }
      const { lines, captions } = stageTimeline(source, 8, { ...display, rows: 'current+translation' }, options)
      expect(lines[0]).toMatchObject({ fullText: lyric.text, translation: lyric.sub,
        alternateTexts: [{ role: 'translation', text: lyric.sub, syllables: lyric.subWords }] })
      expect(captions?.[0].map(row => [row.text, row.pieces])).toEqual([
        [lyric.sub, lyric.subWords], [lyric.text, lyric.words]
      ])
      expect(captions?.[1][0].text).toBe('未翻译')
      expect(captions?.[2][0].text).toBe('原文')
      const hidden = stageTimeline(source, 8, { ...display, subtitles: false }, options)
      expect(hidden.lines[0].translation).toBe(lyric.sub)
      expect(hidden.captions).toBeNull()
    }
    expect(stageDecoration('miro', { tuning: { swapTranslation: false } })).toBeUndefined()
  })
  it('快速切换同时合并主轨与副轨，显式清空和切歌都不会带回旧内容', () => {
    vi.useFakeTimers()
    try {
      const apply = vi.fn()
      const stage = stageSelections(apply)
      const base = { mode: modes[0], seed: '一', animateStyleSwitch: true }
      const tracks = stageTimeline([lyric], 8, display, all)
      stage.select(base)
      stage.select({ ...base, mode: modes[1], ...tracks })
      stage.select({ ...base, mode: modes[2] })
      vi.advanceTimersByTime(80)
      expect(apply).toHaveBeenLastCalledWith({ ...base, mode: modes[2], ...tracks })
      stage.select({ ...base, lines: [], captions: null })
      stage.select({ ...base, mode: modes[3] })
      vi.advanceTimersByTime(80)
      expect(apply).toHaveBeenLastCalledWith({ ...base, mode: modes[3], lines: [], captions: null })
      stage.select({ ...base, ...tracks })
      stage.select({ ...base, seed: '二' })
      vi.advanceTimersByTime(100)
      expect(apply).toHaveBeenLastCalledWith({ ...base, seed: '二' })
    } finally {
      vi.useRealTimers()
    }
  })
})
