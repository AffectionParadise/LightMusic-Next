import { it, expect } from 'vitest'
import { existsSync, mkdtempDisposableSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { captionFile } from '../../src/services/lyrics/captionFile'
import { readLyrics } from '../../src/services/lyrics/localLyrics'
import { available, convert } from '../../src/services/lyrics/captionEngine'
import { asLyrics } from '../../src/services/lyrics/extraText'
import { subtitleExtensions } from '../../src/shared/lyricFiles'
const root = resolve('.scratch/runs/format-corpus')
it(
  'reports both detected and mismatched caption families from the local corpus',
  async () => {
    expect(available() && existsSync(join(root, 'index.json'))).toBe(true)
    const { written, missing } = JSON.parse(readFileSync(join(root, 'index.json'), 'utf8')) as {
      written: { name: string; file: string }[]
      missing: string[]
    }
    const result: Record<string, string[]> = {
      matched: [],
      text: [],
      timing: [],
      missing: [],
      unsupported: []
    }
    // 区分直接导入与用户辅助结果。第二轮调整的时间不计入首轮兼容性统计。
    const assisted: Record<string, string[]> = { frames: [], fromEnd: [], fromStart: [], unresolved: [] }
    // 转换进程超时和成功返回空轨都要判失败，保留阶段与耗时，避免只报告缺失的文件总数。
    const inspect = async (stage: '直接导入' | '辅助导入', ...args: Parameters<typeof captionFile>) => {
      const start = performance.now()
      const file = args[0].slice(root.length + 1)
      try {
        const tracks = await captionFile(...args)
        if (!tracks[0]?.cues.length) console.error(stage, file, '空轨', Math.round(performance.now() - start))
        return tracks
      } catch (error) {
        const { name, code, killed, signal } = error as NodeJS.ErrnoException & { killed?: boolean; signal?: string }
        console.error(stage, file, { name, code, killed, signal, ms: Math.round(performance.now() - start) })
        return []
      }
    }
    const check = (rows: Awaited<ReturnType<typeof captionFile>>[number]['cues']) => {
      if (rows.length !== 5) return 'missing'
      if (
        rows.some(
          (r, j) => r.text.replace(/\s+/g, ' ').trim().toLowerCase() !== 'line ' + (j + 1) + ' orange'
        )
      )
        return 'text'
      if (
        rows.some(
          (r, j) => Math.abs(r.start - (2 + j * 4)) > 0.055 || Math.abs(r.end - (4.5 + j * 4)) > 0.055
        )
      )
        return 'timing'
      return 'matched'
    }
    let i = 0
    await Promise.all(
      Array.from({ length: 4 }, async () => {
        while (i < written.length) {
          const { name, file } = written[i++]
          if (!subtitleExtensions.includes(file.split('.').at(-1)!)) {
            result.unsupported.push(file)
            continue
          }
          // Phoenix 写入器使用帧号，导入对话框还可选择十分之一秒。
          const tracks = await inspect(
            '直接导入',
            join(root, file),
            25,
            'auto',
            undefined,
            file.endsWith('.pjs')
          )
          const rows = tracks[0]?.cues || []
          const status = check(rows)
          result[status].push(status === 'matched' ? name : file)
          if (status === 'timing') {
            // 生成器在迭代中途改变全局帧率。UTX 和方括号变体均未嵌入帧率。
            const frames = ['UnknownSubtitle70', 'UtxFrames'].includes(name)
            const fromEnd = name.startsWith('F4')
            const adjusted = await inspect(
              '辅助导入',
              join(root, file),
              frames ? 24 : 25,
              'auto',
              undefined,
              frames,
              frames ? {} : { holdSeconds: 2.5, anchorEnd: fromEnd }
            )
            const kind = frames ? 'frames' : fromEnd ? 'fromEnd' : 'fromStart'
            assisted[check(adjusted[0]?.cues || []) === 'matched' ? kind : 'unresolved'].push(file)
          }
        }
      })
    )
    for (const [key, list] of Object.entries(result)) {
      list.sort()
      console.log(key, list.length)
    }
    for (const [key, list] of Object.entries(assisted)) {
      list.sort()
      console.log('assisted', key, list.length)
    }
    writeFileSync(join(root, 'assisted.json'), JSON.stringify(assisted, null, 2))
    writeFileSync(join(root, 'report.json'), JSON.stringify({ ...result, noSample: missing }, null, 2))
    expect(result.matched.length).toBeGreaterThanOrEqual(295)
    expect(result.text).toEqual([])
    expect(result.missing).toEqual([])
    expect(result.unsupported).toEqual([])
    expect(assisted.unresolved).toEqual([])
    expect(written.length).toBeGreaterThanOrEqual(349)
  },
  240000
)
it.each([
  ['broadcast/Ebu.stl', 25],
  ['broadcast/DvbTeletext.dvbttx', 25],
  ['broadcast/MacCaption10.mcc', 30000 / 1001],
  ['broadcast/ScenaristClosedCaptions.scc', 30000 / 1001],
  ['broadcast/ScenaristClosedCaptionsDropFrame.scc', 30000 / 1001],
  ['binary/CaptionsInc.cin', 25],
  ['binary/Ultech130.ult', 25],
  ['binary/Ultech130.uld', 25],
  ['binary/Pac.pac', 25],
  ['binary/PacUnicode.fpc', 25],
  ['binary/Cavena890.890', 25],
  ['binary/Ayato.aya', 25]
] as const)(
  'reads encoded sample %s with its project frame rate',
  async (file, hz) => {
    const path = join(root, file)
    const [track] = await captionFile(path, hz)
    expect(track.cues.map((c) => c.text)).toEqual(['Sky', 'Water'])
    const { lyric } = await readLyrics(path)
    expect(lyric).toContain('Sky')
    expect(lyric).toContain('Water')
    if (file.startsWith('binary/')) expect(lyric).toBe(asLyrics(track.cues).lyric)
    for (const [i, c] of track.cues.entries()) {
      expect(Math.abs(c.start - [3, 7.6][i])).toBeLessThanOrEqual(0.055)
      expect(Math.abs(c.end - [6.3, 9.1][i])).toBeLessThanOrEqual(0.055)
    }
  },
  15000
)

it('PAC 二进制读取采用本次工程的帧率', async () => {
  const [track] = await captionFile(join(root, 'binary/Pac.pac'), 30)
  expect(track.label).toContain('PAC')
  expect(track.cues[1]).toMatchObject({ text: 'Water', start: 7.5, end: 9.1 })
}, 15000)

it.each([
  ['UnknownSubtitle57.txt', 'Unknown 57', 4.48],
  // 这种格式按字数推算结束点，替换为两个汉字后第一句持续一秒。
  ['UnknownSubtitle67.xml', 'Unknown 67', 3],
  ['UnknownSubtitle93.txt', 'Unknown 93', 4.5],
  ['UnknownSubtitle95.txt', 'Unknown 95', 4.48],
  ['UnknownSubtitle96.txt', 'Unknown 96', 4.48]
] as const)('结构化字幕 %s 更名后仍按原生格式读取完整轨道', async (original, label, firstEnd) => {
  using temp = mkdtempDisposableSync(join(tmpdir(), 'lm-caption-text-'))
  const path = join(temp.path, '任意文件名' + (original.endsWith('.txt') ? '.txt' : '.xml'))
  const data = readFileSync(join(root, original), 'utf8').replaceAll('Orange', '橘色')
  writeFileSync(path, data)
  const [track] = await convert(path, 25)
  expect(track.label).toBe(label)
  expect(track.cues).toHaveLength(5)
  expect(track.cues[0]).toMatchObject({ text: 'Line 1 橘色', start: 2, end: firstEnd })
  expect(track.cues[4]).toMatchObject({ text: 'Line 5 橘色', start: 18 })
}, 15000)

it('后缀不符时回退到文本探测，重写同一路径后拒绝截断文件', async () => {
  using temp = mkdtempDisposableSync(join(tmpdir(), 'lm-caption-pac-'))
  const path = join(temp.path, '字幕.PAC')
  writeFileSync(path, '1\n00:00:02,500 --> 00:00:03,000\ntext\n\n2\n00:00:04,000 --> 00:00:05,000\nend\n')
  const [track] = await convert(path)
  expect(track.label).toBe('SubRip')
  expect(track.cues[0]).toMatchObject({ text: 'text', start: 2.5, end: 3 })
  writeFileSync(path, readFileSync(join(root, 'binary/Pac.pac')).subarray(0, 27))
  await expect(convert(path)).rejects.toMatchObject({ code: 3 })
}, 15000)

it('取消发生在预检期间时停止读取，后续未取消的导入仍校验 XML 声明', async () => {
  using temp = mkdtempDisposableSync(join(tmpdir(), 'lm-caption-abort-'))
  const path = join(temp.path, '字幕.fpc')
  writeFileSync(path, '<!DOCTYPE captions>', 'utf16le')
  const controller = new AbortController()
  const pending = convert(path, 25, controller.signal)
  controller.abort()
  await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
  await expect(convert(path)).rejects.toThrow('Unsupported XML declaration')
})
