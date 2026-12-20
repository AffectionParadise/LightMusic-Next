// Exercise direct song import first. Report assisted timings separately.
import { createServer } from 'vite'
import { mkdtempDisposableSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, extname, join } from 'node:path'
import { parseFile } from 'music-metadata'
import { cases, tags } from '../tests/fixtures/lyric-format-cases.mjs'

const dev = await createServer({
  configFile: false,
  server: { middlewareMode: true, watch: null, ws: false },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true }
})
const out = []
const emit = (...rows) => out.push(...rows)
const dash = '—'
const ok = '通过'
const missing = '未命中'
const refused = '拒读'
const unique = (values) => [...new Set(values)]
const count = (results) => {
  const statuses = results.map((x) =>
    [ok, missing, refused, '无入口', '误收'].includes(x) ? x : '字段差异'
  )
  return unique(statuses)
    .map((r) => r + ' ' + statuses.filter((v) => v === r).length)
    .join('，')
}
const tick = (s) => '`' + s + '`'

try {
  const { songFileExtensions, readLyrics, sidecar } = await dev.ssrLoadModule(
    '/src/services/lyrics/localLyrics.ts'
  )
  const { readableLyrics, songExtensions, legacyLyric, lyricFormats } =
    await dev.ssrLoadModule('/src/shared/lyricFiles.ts')
  const { parseLyric } = await dev.ssrLoadModule('/src/core/lyrics.ts')
  const { sourceLyrics } = await dev.ssrLoadModule('/src/services/lyrics/sourceLyrics.ts')
  const { available } = await dev.ssrLoadModule('/src/services/lyrics/captionEngine.ts')
  const { resolveLyrics } = await dev.ssrLoadModule('/src/services/lyrics/songLyrics.ts')
  const { fileLyrics } = await dev.ssrLoadModule('/src/services/lyrics/embeddedLyrics.ts')
  const manual = unique([...songFileExtensions, ...readableLyrics])
  const candidates = unique([...songExtensions, legacyLyric, 'amll.json', 'amll.ttml'])
  const checkResults = process.argv.includes('--check')
  function lines(data) {
    return parseLyric(data.lyric, data.translation, data.roman, data.voices, data.kana).filter(
      (l) => !l.kind
    )
  }

  async function corpus() {
    if (!available()) throw Error('Build the caption engine first')
    const root = '.scratch/runs/format-corpus'
    const { written, missing: absent } = JSON.parse(readFileSync(join(root, 'index.json'), 'utf8'))
    const groups = new Map()
    let index = 0
    const assisted = new Map()
    async function check(file, options) {
      if (basename(file) !== file || !/^[^:/\\]+[.]\w+$/.test(file)) throw Error('Invalid fixture name')
      if (!manual.includes(extname(file).slice(1))) return '无入口'
      const data = await readLyrics(join(root, file), undefined, options).catch((error) => {
        if (error.code) throw error
      })
      if (!data) return refused
      const rows = lines(data)
      if (
        rows.length !== 5 ||
        rows.some(
          (l, i) =>
            l.before?.length ||
            l.after?.length ||
            l.text.trim().replace(/\s+/g, ' ').toLowerCase() !== 'line ' + (i + 1) + ' orange'
        )
      )
        return '正文或行数'
      if (rows.some((l, i) => !(Math.abs(l.time - (2 + 4 * i)) <= 0.055))) return '行首'
      if (rows.some((l, i) => !(Math.abs(l.endTime - (4.5 + 4 * i)) <= 0.055))) return '行尾缺失或偏差'
      return ok
    }
    await Promise.all(
      Array.from({ length: 3 }, async () => {
        while (index < written.length) {
          const { name, file } = written[index++]
          const result = await check(file)
          if (!groups.has(result)) groups.set(result, [])
          groups.get(result).push(file)
          if (result !== ok) {
            // Same explicit import settings as the separate video corpus test.
            const frames = ['UnknownSubtitle70', 'UtxFrames'].includes(name) || file.endsWith('.pjs')
            const fromEnd = name.startsWith('F4')
            const second = await check(
              file,
              frames
                ? { fps: file.endsWith('.pjs') ? 25 : 24, pjsFrames: true }
                : { holdSeconds: 2.5, anchorEnd: fromEnd }
            )
            const mode =
              second !== ok ? '仍有差异' : frames ? '指定帧率' : fromEnd ? '按尾补时' : '按首补时'
            if (!assisted.has(mode)) assisted.set(mode, [])
            assisted.get(mode).push(file)
          }
        }
      })
    )
    emit(
      '## 字幕样本从歌曲入口读取',
      '',
      '按[字幕语料用例](../../../tests/unit/caption-corpus.test.ts)的五句正文与起止时间核对，容差 55 毫秒。未套用视频页的帧率或推算选项。每个文件只列第一项偏差。',
      ''
    )
    for (const [key, list] of [...groups].sort(([a], [b]) => a.localeCompare(b, 'en'))) {
      emit('### ' + key + ' · ' + list.length, '', list.sort().map(tick).join('、'), '')
    }
    emit(
      '## 指定导入参数后重试',
      '',
      '仅重试上面的差异项。按已知样本设置 24 或 25 fps 帧计数，或 2.5 秒固定时长，单列结果，不计入直接通过数。',
      ''
    )
    for (const [key, list] of [...assisted].sort(([a], [b]) => a.localeCompare(b, 'en'))) {
      emit('### ' + key + ' · ' + list.length, '', list.sort().map(tick).join('、'), '')
    }
    if (
      checkResults &&
      (written.length < 349 ||
        (groups.get(ok)?.length ?? 0) < 295 ||
        assisted.has('仍有差异') ||
        [...assisted.values()].flat().length + (groups.get(ok)?.length ?? 0) !== written.length)
    )
      process.exitCode = 1
    emit('### 通用生成器未提供样本 · ' + absent.length, '', absent.sort().map(tick).join('、'), '')
    emit('另有广播样本，独立核对两句正文，未计入上面的五句对照。', '')
    for (const file of [
      'Ebu.stl',
      'DvbTeletext.dvbttx',
      'MacCaption10.mcc',
      'ScenaristClosedCaptions.scc',
      'ScenaristClosedCaptionsDropFrame.scc'
    ]) {
      const data = await readLyrics(join(root, 'broadcast', file))
      if (
        checkResults &&
        lines(data)
          .map((r) => r.text)
          .join(' ') !== 'Sky Water'
      )
        process.exitCode = 1
      emit(
        '- ' +
          tick(file) +
          ' ' +
          (lines(data)
            .map((r) => r.text)
            .join(' ') === 'Sky Water'
            ? ok
            : '正文差异')
      )
    }
    console.error('Corpus', written.length, Object.fromEntries([...groups].map(([k, v]) => [k, v.length])))
  }

  const ms = (n) => Math.round(n * 1000)
  // Expectations are taken from the fixture, never from a second run of the decoder.
  function verify(data, expected) {
    if (!data) return expected.reject ? ok : missing
    if (expected.reject) return '误收'
    if (expected.graphic) return data.graphic?.length ? ok : '无图形'
    const rows = lines(data)
    const first = rows[0]
    if (!first) return '无正文'
    const diff = []
    if (
      rows.map((l) => l.text.trim()).join('\n') !== expected.text ||
      rows.some((l) => l.before?.length || l.after?.length)
    )
      diff.push('正文')
    const times = rows.map((l) => (l.time < 0 ? -1 : ms(l.time)))
    if (times.join() !== String(expected.at)) diff.push('行首')
    if (expected.end != null && ms(first.endTime) !== expected.end) diff.push('行尾')
    if (
      expected.words &&
      JSON.stringify(first.words.map((w) => [w.text, ms(w.startTime), ms(w.endTime)])) !==
        JSON.stringify(expected.words)
    )
      diff.push('逐字')
    for (const [key, name] of [
      ['sub', '译'],
      ['roman', '音'],
      ['kana', '假名'],
      ['side', '声部']
    ])
      if (expected[key] != null && first[key] !== expected[key]) diff.push(name)
    if (expected.bg && first.backing?.[0]?.text !== expected.bg) diff.push('和声')
    if (expected.ruby && first.furigana?.[0]?.reading !== expected.ruby) diff.push('注音')
    return diff.join('、') || ok
  }
  async function probe(load, expected) {
    let data
    try {
      data = await load()
    } catch (error) {
      if (['ENOENT', 'EPERM', 'EACCES', 'EIO', 'EMFILE'].includes(error?.code)) throw error
      return expected.reject ? ok : refused
    }
    return verify(data, expected)
  }
  function goal(e) {
    if (e.reject) return '应拒绝'
    if (e.graphic) return '图形'
    const main = [e.at].flat().every((t) => t === -1)
      ? '文本'
      : e.words
        ? e.end
          ? '逐字及行尾'
          : '逐字'
        : e.end
          ? '区间'
          : '逐行'
    return [
      main,
      e.sub && '译',
      e.roman && '音',
      e.kana && '假名',
      e.side && '声部',
      e.bg && '和声',
      e.ruby && '注音'
    ]
      .filter(Boolean)
      .join('+')
  }
  emit(
    '# 歌词格式逐例回读',
    '',
    '[排查报告](../lyric-format-audit.md) · [样本与期望值](../../../tests/fixtures/lyric-format-cases.mjs) · [复测脚本](../../../scripts/audit-lyric-formats.mjs)',
    '',
    '采用合成数据。单元格列出与样本期望不符的字段。通过只覆盖所列特征。拒读表示读取器抛错，未命中表示没有返回候选，— 表示不适用或未测。副轨行只测同目录自动关联。',
    '',
    '## 文件与无后缀载荷',
    '',
    '打开文件可选 ' +
      manual.length +
      ' 种后缀，同名候选列表 ' +
      candidates.length +
      ' 种，下载允许 ' +
      lyricFormats.length +
      ' 种。字幕扩展引擎' +
      (available() ? '可用。' : '未安装。'),
    '',
    '仅在手动列表内的后缀有 ' +
      manual
        .filter((x) => !candidates.includes(x))
        .map(tick)
        .join('、') +
      '。复合后缀也计入同名候选。',
    ''
  )
  const totals = [[], [], []]
  const temp = mkdtempDisposableSync(join(tmpdir(), 'lm-lyrics-audit-'))
  try {
    let group,
      number = 0
    for (const { family, name, ext, body, expected, aux, detect } of cases) {
      if (family !== group) {
        group = family
        emit(
          '### ' + group,
          '',
          '| 样本 | 后缀 | 核对目标 | 手动 | 同名 | 无后缀 |',
          '| --- | --- | --- | --- | --- | --- |'
        )
      }
      const base = join(temp.path, 'sample' + ++number)
      const file = base + '.' + ext
      const data = Buffer.from(body)
      writeFileSync(file, data)
      for (const [suffix, text] of Object.entries(aux || {})) writeFileSync(base + '.' + suffix, text)
      const direct = aux
        ? dash
        : manual.includes(ext.split('.').at(-1))
          ? await probe(() => readLyrics(file), expected)
          : '无入口'
      const auto = await probe(() => sidecar(base + '.flac'), expected)
      const sniff = detect ? await probe(() => sourceLyrics(data), expected) : dash
      const result = [direct, auto, sniff]
      result.forEach((v, i) => {
        if (v !== dash) totals[i].push(v)
      })
      emit('| ' + [name, tick(ext), goal(expected), ...result].join(' | ') + ' |')
      if (cases[number]?.family !== group) emit('')
    }
    const untested = lyricFormats.filter(
      (ext) => !cases.some((c) => c.ext === ext && !c.aux && !c.expected.reject)
    )
    if (untested.length) throw Error('Missing format fixtures: ' + untested.join(', '))
    for (const [i, title] of ['手动', '同名', '无后缀'].entries())
      emit(title + '共 ' + totals[i].length + ' 项，' + count(totals[i]) + '。', '')
    emit(
      '## 音频标签',
      '',
      '使用最小媒体样本，通过 music-metadata、扫描器 fileLyrics 和关闭联网的 resolveLyrics。标签列为 common.lyrics 条目数。',
      '',
      '| 样本 | 标签 | 核对目标 | 结果 |',
      '| --- | ---: | --- | --- |'
    )
    const embedded = []
    for (const { name, ext, body, expected } of tags) {
      const file = join(temp.path, 'tag' + ++number + '.' + ext)
      writeFileSync(file, body)
      const metadata = await parseFile(file, { duration: true, includeChapters: true })
      const { common } = metadata
      const lyric = await fileLyrics(file, metadata)
      const result = await probe(
        () => resolveLyrics({ path: file, lyric }, false, new AbortController().signal, {}),
        expected
      )
      embedded.push(result)
      emit('| ' + [name, common.lyrics?.length ?? 0, goal(expected), result].join(' | ') + ' |')
    }
    if (checkResults && [...totals.flat(), ...embedded].some((v) => v !== ok)) process.exitCode = 1
    emit('', '标签共 ' + embedded.length + ' 项，' + count(embedded) + '。', '')
    emit(
      '## 错标载荷',
      '',
      '向 sourceLyrics 显式传入指定格式和字符串 ' + tick('corrupt') + '，按现有拒收测试核对。',
      ''
    )
    for (const ext of ['yrc', 'qrc', 'krc', 'lrcx', 'mrc']) {
      const result = await probe(() => sourceLyrics('corrupt', ext), { reject: true })
      if (checkResults && result !== ok) process.exitCode = 1
      emit('- ' + tick(ext) + ' ' + result)
    }
    emit('')
  } finally {
    temp.remove()
  }
  if (process.argv.includes('--corpus')) await corpus()
  process.stdout.write(out.join('\n').trimEnd() + '\n')
} finally {
  await dev.close()
}
