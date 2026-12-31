// 仅使用原创诊断短句，时间和明确给出的逐字区间均以毫秒为单位。
// 每个样本标明须保留的字段，不能据此断言已支持该格式的所有变体。
import { zipSync } from 'fflate'
export const cases = [],
  tags = []
const concat = (...values) => Buffer.concat(values.map((x) => Buffer.from(x)))
const hex = (h) => Buffer.from(h.replaceAll(' ', ''), 'hex')
const at = (text, time = 1000, extra = {}) => ({ text, at: time, ...extra })
const plain = (text) => at(text, -1)
const line = at('山风')
const words = [
  ['山', 1000, 1400],
  ['风', 1400, 2000]
]
const sung = { ...line, words }
const interval = { ...line, end: 2000 }
const timed = '[00:01.000]山风'
const enhanced = '[00:01.000]<00:01.000>山<00:01.400>风<00:02.000>'
const qrc = '[1000,1000]山(1000,400)风(1400,600)'
const krc = '[1000,1000]<0,400,0>山<400,600,0>风'
const yrc = '[1000,1000](1000,400,0)山(1400,600,0)风'
let family = 'LRC、语言轨与编码'
function sample(name, ext, body, expected = line, detect = false, aux) {
  cases.push({ family, name, ext, body, expected, detect, aux })
}
function json(name, obj, expected = line, ext = 'json') {
  sample(name, ext, JSON.stringify(obj), expected, true)
}
sample('普通 LRC', 'lrc', timed, line, true)
sample('重复行首', 'lrc', '[00:01.00][01:00.00]山风', at('山风\n山风', [1000, 60000]), true)
sample('增强 LRC 词首', 'elrc', enhanced, sung, true)
sample('词尾角标', 'lrc', '[00:01.000]山<00:01.400>风<00:02.000>', sung, true)
sample('EsLyric 方括号', 'eslrc', '[00:01.000]山[00:01.400]风[00:02.000]', sung, true)
sample('LRC A2', 'alrc', enhanced, sung, true)
sample('Salt Player', 'spl', '[00:01.000]山<00:01.400>风<00:02.000>', sung, true)
sample('带小时的行首', 'lrc', '[01:00:01.000]山风', at('山风', 3601000), true)
sample('分钟超过 59', 'lrc', '[60:01.000]山风', at('山风', 3601000))
sample('逗号小数', 'lrc', '[00:01,200]山风', at('山风', 1200))
sample('冒号小数', 'lrc', '[00:01:200]山风', at('山风', 1200))
sample('文件头偏移', 'lrc', '[offset:250]\n' + timed, at('山风', 750))
sample('文件尾全局偏移', 'lrc', timed + '\n[offset:250]', at('山风', 750))
sample('同刻双行，按独立译轨核对', 'lrc', timed + '\n[00:01.000]Breeze', { ...line, sub: 'Breeze' })
sample('AirLyrics 斜线译文', 'lrc', timed + ' / Breeze', { ...line, sub: 'Breeze' })
sample('LyricsX 译文附件', 'lrcx', timed + '\n[00:01.000][tr:en]Breeze', { ...line, sub: 'Breeze' }, true)
sample('LyricsX 时标附件', 'lrcx', timed + '\n[00:01.000][tt]<1000,0><1400,1><2000,2>', sung, true)
sample(
  'LyricsX 注音附件',
  'lrcx',
  '[00:01.00]風\n[00:01.00][fu]<かぜ,0,1>',
  at('風', 1000, { ruby: 'かぜ' })
)
sample(
  'LyricsX 罗马音附件',
  'lrcx',
  '[00:01.00]風\n[00:01.00][ro]<kaze,0,1>',
  at('風', 1000, { roman: 'kaze' })
)
sample('wshowlyrics 行首加方括号词首', 'lrcx', '[00:01.00][00:01.00]山[00:01.40]风', line, true)
sample('wshowlyrics 花括号注音', 'lrc', '[00:01.00]風{かぜ}', at('風', 1000, { ruby: 'かぜ' }))
sample(
  '同一歌词重复再唱',
  'lrc',
  '[00:01.000][00:10.000]<00:01.000>山<00:01.400>风<00:02.000>',
  at('山风\n山风', [1000, 10000], { words })
)
sample('波斯文与零宽不连字', 'lrc', '[00:01.000]می\u200cروم', at('می\u200cروم'))
sample('空格分隔 offset', 'lrc', '[offset: 250]\n' + timed, at('山风', 750))
sample(
  '小时数的增强词时标',
  'elrc',
  '[60:01.00]<01:00:01.000>山<01:00:01.400>风<01:00:02.000>',
  at('山风', 3601000, { words: words.map(([w, a, b]) => [w, a + 3600000, b + 3600000]) })
)
sample('遗留 LML', 'lml', timed)
sample('UTF-16LE 有 BOM', 'lrc', Buffer.from('\ufeff' + timed, 'utf16le'))
sample('UTF-16BE 有 BOM', 'lrc', Buffer.from('\ufeff' + timed, 'utf16le').swap16())
sample('UTF-16LE 无 BOM', 'lrc', Buffer.from(timed, 'utf16le'))
sample(
  'UTF-32LE 有 BOM',
  'lrc',
  concat(...Array.from('\ufeff' + timed, (c) => [c.charCodeAt(0) & 255, c.charCodeAt(0) >> 8, 0, 0]))
)
for (const [enc, h, text] of [
  ['GB18030', 'c9bd b7e7', '山风'],
  ['Big5', 'a473 adb7', '山風'],
  ['Shift_JIS', '8e52 9597', '山風'],
  ['EUC-KR', 'bbea b9d9 b6f7', '산바람'],
  ['Windows-1252', '436166e9', 'Café'],
  ['Windows-1251', 'c2e5f2e5f0', 'Ветер']
]) {
  const bytes = hex(h)
  if (new TextDecoder(enc).decode(bytes) !== text) throw Error('Invalid ' + enc + ' fixture')
  sample(enc, 'lrc', concat('[00:01.00]', bytes), at(text))
}
for (const [ext, key, value] of [
  ['trans.lrc', 'sub', 'Breeze'],
  ['translation.lrc', 'sub', 'Breeze'],
  ['t.lrc', 'sub', 'Breeze'],
  ['roma.lrc', 'roman', 'kaze'],
  ['romaji.lrc', 'roman', 'kaze'],
  ['kana.lrc', 'kana', 'かぜ'],
  ['furigana.lrc', 'kana', 'かぜ'],
  ['en.lrc', 'sub', 'Breeze'],
  ['zh-Hans.lrc', 'sub', '微风'],
  ['tlyric.lrc', 'sub', '微风'],
  ['trans.txt', 'sub', '微风'],
  ['romalrc.lrc', 'roman', 'kaze'],
  ['trans.ttml', 'sub', '微风']
]) {
  const aux = ext.endsWith('ttml')
    ? '<tt><body><p begin="1s">' + value + '</p></body></tt>'
    : '[00:01]' + value
  sample('伴随 .' + ext, 'lrc', timed, { ...line, [key]: value }, false, { [ext]: aux })
}

family = '对齐标注与多语言歌词'
const alignedWords = words.map(([word, start, end]) => ({ word, startS: start / 1000, endS: end / 1000 }))
json('SunoAPI 逐词导出', { data: { alignedWords } }, sung)
json('ElevenLabs 字符时钟', {
  alignment: {
    characters: ['山', '风'],
    character_start_times_seconds: [1, 1.4],
    character_end_times_seconds: [1.4, 2]
  }
}, sung)
json('aeneas 词边界', { fragments: [{
  begin: '1.0', end: '2.0', lines: ['山风'],
  children: alignedWords.map(w => ({ begin: String(w.startS), end: String(w.endS), lines: [w.word] }))
}] }, sung)
sample('Sonic Visualiser 区间层', 'svl',
  '<sv><data><model type="sparse" dimensions="3" subtype="region" dataset="2" sampleRate="44100"/>' +
  '<dataset id="2"><point frame="44100" duration="44100" label="山风"/></dataset></data></sv>', interval)
sample('Aegisub 注音续音与分轨', 'ass', [
  '[Script Info]', '[Events]',
  'Dialogue: 0,0:00:01.00,0:00:02.00,Original,,0,0,0,,{\\k20}山|や{\\k20}#|ま{\\k60}风',
  'Dialogue: 0,0:00:01.00,0:00:02.00,Translation,,0,0,0,,译',
  'Dialogue: 0,0:00:01.00,0:00:02.00,Romaji,,0,0,0,,yama'
].join('\n'), { ...sung, ruby: 'やま', sub: '译', roman: 'yama' }, true)
sample('OpenLyrics 转写和翻译', 'xml', '<song><lyrics>' +
  '<verse name="v1" lang="ja"><lines><chord root="D">空</chord></lines></verse>' +
  '<verse name="v1" lang="ja" translit="en"><lines>sora</lines></verse>' +
  '<verse name="v1" lang="ja" translit="ja-Hira"><lines>そら</lines></verse>' +
  '<verse name="v1" lang="zh"><lines>天空</lines></verse></lyrics></song>',
  { ...plain('空'), sub: '天空', roman: 'sora', kana: 'そら' }, true)

family = '逐字歌词与平台封装'
sample('网易云 YRC', 'yrc', yrc, sung, true)
sample('QQ QRC 明文', 'qrc', qrc, sung, true)
sample('酷狗 KRC 明文', 'krc', krc, sung, true)
sample('酷我 LRCX', 'lrcx', '[00:01]<400,-400>山<1000,-200>风', sung, true)
sample('咪咕 MRC 明文', 'mrc', qrc, sung, true)
// 整行持续到末音节结束之后，可独立核对声明的行结束时间。
for (const [ext, value] of [
  ['qrc', qrc],
  ['krc', krc],
  ['yrc', yrc],
  ['mrc', qrc]
])
  sample('整句长于末音节', ext, value.replace('[1000,1000]', '[1000,1500]'), { ...sung, end: 2500 })
sample('TRC', 'trc', '[00:01.00]<400>山<600>风', sung, true)
sample('KSC', 'ksc', "karaoke.add('00:01.000','00:02.000','山风','400,600');", sung, true)
sample(
  'KSC 组合字符',
  'ksc',
  "karaoke.add('00:01.000','00:02.000','a\u0301风','400,600');",
  at('a\u0301风', 1000, { words: [['a\u0301', 1000, 1400], words[1]] })
)
sample('Lyricify Syllable', 'lys', '[0]山(1000,400)风(1400,600)', sung, true)
sample('Lyricify Lines', 'lyl', '[type:LyricifyLines]\n[1000,2000]山风', interval, true)
sample(
  'Lyricify Quick Export',
  'lqe',
  '[Lyricify Quick Export]\n[version:1.0]\n\n[lyrics: format@Lyricify Syllable]\n[4]山(1000,400)风(1400,600)',
  sung,
  true
)
sample(
  'QRC 多个 LyricContent',
  'qrc',
  '<QrcInfos><Lyric_1 LyricContent="' + qrc + '"/><Lyric_2 LyricContent="[00:01]Breeze"/></QrcInfos>',
  { ...sung, sub: 'Breeze' },
  true
)
const lang = Buffer.from(JSON.stringify({ content: [{ type: 1, lyricContent: [['Breeze']] }] })).toString(
  'base64'
)
for (const ext of ['krc', 'lrc'])
  sample('带 language 的 KRC', ext, '[language:' + lang + ']\n' + krc, { ...sung, sub: 'Breeze' }, true)
json(
  '网易云原词与译音',
  { yrc: { lyric: yrc }, ytlrc: { lyric: '[00:01]Breeze' }, yromalrc: { lyric: '[00:01]kaze' } },
  { ...sung, sub: 'Breeze', roman: 'kaze' }
)
json(
  'LX 常规与逐字并存',
  { lxlyric: krc, lyric: timed, tlyric: '[00:01]Breeze' },
  { ...sung, sub: 'Breeze' }
)
json('酷我 lrclist', { lrclist: [{ time: '1.0', lineLyric: '山风' }] })
json('李志 lines', { lines: [{ time: 1, text: '山风' }] })
json('LRCLIB 同步及纯文本', { plainLyrics: '山风', syncedLyrics: timed })
json('LRCLIB 仅纯文本', { plainLyrics: '山风', syncedLyrics: null }, plain('山风'))
const yaml =
  'version: "1.0"\nmetadata:\n  title: Test\n  artist: A\nlines:\n  - text: 山风\n    start_ms: 1000\n    end_ms: 2000\n    words:\n      - {text: 山, start_ms: 1000, end_ms: 1400}\n      - {text: 风, start_ms: 1400, end_ms: 2000}'
sample('Lyricsfile 1.0 草案', 'lyricsfile.yaml', yaml, sung, true)
json('LRCLIB 含 Lyricsfile', { lyricsfile: yaml, plainLyrics: '山风', syncedLyrics: timed }, sung)
json('歌词字符串数组', ['山', '风'], at('山\n风', [-1, -1]))
json('网易云嵌套 data', { data: { yrc: { lyric: yrc }, lrc: { lyric: timed } } }, sung)
json('逐字为空时保留普通歌词', { yrc: { lyric: '[1000,500](1000,500,0)' }, lrc: { lyric: timed } })
const spotify = {
  syncType: 'LINE_SYNCED',
  lines: [{ startTimeMs: '1000', words: '山风', syllables: [], endTimeMs: '0' }]
}
json('Spotify Color Lyrics 外层', { lyrics: spotify })
json('Spotify lines 内层', spotify)
json(
  'Spotify 无同步正文',
  { lyrics: { syncType: 'UNSYNCED', lines: [{ words: '山风', startTimeMs: '0' }] } },
  plain('山风')
)
json('Musixmatch 歌词体', { lyrics_body: '山风' }, plain('山风'))
json('Musixmatch 字幕体', { subtitle_body: timed })
const rich = [
  {
    ts: 1,
    te: 2,
    x: '山风',
    l: [
      { c: '山', o: 0 },
      { c: '风', o: 0.4 }
    ]
  }
]
json('Musixmatch RichSync 数组', rich, sung)
json('Musixmatch RichSync 字符串', { richsync_body: JSON.stringify(rich) }, sung)
json('QQ Base64 歌词字段', { lyric: Buffer.from(timed).toString('base64') })
json(
  'QQ 三轨 Base64',
  {
    crypt: 0,
    lyric: Buffer.from(timed).toString('base64'),
    trans: Buffer.from('[00:01]Breeze').toString('base64'),
    roma: Buffer.from('[00:01]kaze').toString('base64')
  },
  { ...line, sub: 'Breeze', roman: 'kaze' }
)
json('酷狗 content 外层', { content: Buffer.from(krc).toString('base64') }, sung)
json(
  '汽水 Web 歌词外层',
  { lyric: { content: krc, translations: { cn: '[00:01]微风' } } },
  { ...sung, sub: '微风' }
)
sample('QRC 单层 XML', 'qrc', '<QrcInfos><Lyric_1 LyricContent="' + qrc + '"/></QrcInfos>', sung, true)
json('对象内嵌 TTML', { lyrics: '<tt><body><p begin="1s">山风</p></body></tt>' })
json('嵌套 data.lyric', { data: { lyric: timed } })
json('subtitles 与纯词并存', { lyrics: '山风', subtitles: timed })
json('Musixmatch 接口消息外层', { message: { body: { subtitle: { subtitle_body: timed } } } })
json('无歌词的状态对象', { message: 'ok', code: 0 }, { reject: true })
json('秒区间数组', [{ start: 1, end: 2, text: '山风' }], interval)
json('毫秒区间数组', [{ startMs: 1000, endMs: 2000, text: '山风' }], interval)
json('JSON Lines 单条', { start: 1, end: 2, text: '山风' }, interval, 'jsonl')

family = 'AMLL、TTML 与定时副轨'
const amll = [
  {
    startTime: 1000,
    endTime: 2000,
    words: words.map(([word, startTime, endTime]) => ({ word, startTime, endTime })),
    translatedLyric: 'Breeze',
    romanLyric: 'kaze'
  }
]
const annotated = { ...sung, sub: 'Breeze', roman: 'kaze' }
json('AMLL 数组', amll, annotated, 'amll')
json('AMLL 双后缀', { lyricLines: amll }, annotated, 'amll.json')
json('AMLL data.lines', { data: { lines: amll } }, annotated)
json(
  'AMLL 双人及和声',
  [
    { ...amll[0], isDuet: true },
    { isBG: true, words: [{ word: '回', startTime: 1200, endTime: 1800 }] }
  ],
  { ...annotated, side: 'end', bg: '回' }
)
const ns =
  'xmlns="http://www.w3.org/ns/ttml" xmlns:ttm="http://www.w3.org/ns/ttml#metadata" xmlns:ttp="http://www.w3.org/ns/ttml#parameter" xmlns:tts="http://www.w3.org/ns/ttml#styling"'
const para = '<p begin="1s" end="2s">山风</p>'
const tt = (p, attrs = '', head = '') =>
  '<tt ' + ns + ' ' + attrs + '>' + head + '<body><div>' + p + '</div></body></tt>'
for (const ext of ['ttml', 'amll', 'amll.ttml', 'xml', 'dfxp', 'itt', 'tt', 'ismt', 'lrc'])
  sample('TTML 基本区间', ext, tt(para), interval, ext === 'ttml')
sample(
  '任意合法 XML 前缀',
  'ttml',
  '<t:tt xmlns:t="http://www.w3.org/ns/ttml"><t:body><t:div><t:p begin="1s" end="2s">山风</t:p></t:div></t:body></t:tt>',
  interval,
  true
)
sample(
  'TTML 帧时钟',
  'ttml',
  tt('<p begin="00:00:01:00" end="00:00:02:00">山风</p>', 'ttp:frameRate="25"'),
  interval
)
sample('TTML tick 时钟', 'ttml', tt('<p begin="100t" end="200t">山风</p>', 'ttp:tickRate="100"'), interval)
sample(
  '父容器相对时钟',
  'ttml',
  tt('<div begin="5s">' + para + '</div>'),
  at('山风', 6000, { end: 7000 }),
  true
)
sample(
  '顺序容器 seq',
  'ttml',
  tt('<div timeContainer="seq"><p dur="1s">山</p><p dur="1s">风</p></div>'),
  at('山\n风', [0, 1000])
)
sample(
  'TTML 相对音节',
  'ttml',
  tt(
    '<p begin="1s" end="2s"><span begin="0s" dur="400ms">山</span><span begin="400ms" dur="600ms">风</span></p>'
  ),
  sung
)
sample(
  '音乐 TTML 绝对音节',
  'ttml',
  tt(
    '<p begin="1s" end="2s"><span begin="1s" dur="400ms">山</span><span begin="1400ms" dur="600ms">风</span></p>'
  ),
  sung,
  true
)
sample(
  'AMLL 内联多轨',
  'ttml',
  tt(
    '<p begin="1s" end="2s">山风<span ttm:role="x-translation">Breeze</span><span ttm:role="x-roman">kaze</span><span ttm:role="x-bg" begin="1s">回</span></p>'
  ),
  { ...line, sub: 'Breeze', roman: 'kaze', bg: '回' }
)
sample(
  '同句两种翻译，期望保留中文',
  'ttml',
  tt(
    '<p begin="1s" end="2s">山风<span ttm:role="x-translation" xml:lang="zh">微风</span><span ttm:role="x-translation" xml:lang="en">Breeze</span></p>'
  ),
  { ...line, sub: '微风' }
)
sample(
  '日语 ruby',
  'ttml',
  tt(
    '<p begin="1s"><span tts:ruby="container"><span tts:ruby="base">風</span><span tts:ruby="text">かぜ</span></span></p>'
  ),
  at('風', 1000, { ruby: 'かぜ' })
)
sample(
  '拼音 ruby',
  'ttml',
  tt(
    '<p begin="1s"><span tts:ruby="container"><span tts:ruby="base">风</span><span tts:ruby="text">fēng</span></span></p>'
  ),
  at('风', 1000, { ruby: 'fēng' })
)

family = '字幕与转写中的歌词'
const arrow = '00:00:01.000 --> 00:00:02.000\n'
sample(
  'SRT 双行译文',
  'srt',
  '1\n' + arrow.replaceAll('.', ',') + '山风\nBreeze',
  { ...interval, sub: 'Breeze' },
  true
)
sample('WebVTT 行内时标', 'vtt', 'WEBVTT\n\n' + arrow + '山<00:01.400>风', sung, true)
sample('WebVTT 长后缀', 'webvtt', 'WEBVTT\n\n' + arrow + '山风', interval, true)
sample('SBV 逗号区间', 'sbv', '0:00:01.000,0:00:02.000\n山风', interval, true)
sample(
  'SSA Marked 字段',
  'ssa',
  '[Script Info]\nScriptType: v4.00\n[Events]\nDialogue: Marked=0,0:00:01.00,0:00:02.00,Default,,0,0,0,,山风',
  interval,
  true
)
sample(
  'SAMI 长后缀',
  'sami',
  '<SAMI><BODY><SYNC Start=1000><P>山风<SYNC Start=2000><P>&nbsp;</BODY></SAMI>',
  interval
)
sample('SRT 同语跨行不作译文', 'srt', '1\n' + arrow.replaceAll('.', ',') + '山\n风', interval)
sample(
  'Podcast 字幕分段',
  'json',
  JSON.stringify({ version: '1.0.0', segments: [{ startTime: 1, endTime: 2, body: '山风' }] }),
  interval,
  true
)
sample(
  'WebVTT ruby',
  'vtt',
  'WEBVTT\n\n' + arrow + '<ruby>風<rt>かぜ</rt></ruby>',
  at('風', 1000, { ruby: 'かぜ' })
)
const ass =
  '[Script Info]\nScriptType: v4.00+\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\nDialogue: 0,0:00:01.00,0:00:02.00,Default,,0,0,0,,'
sample('ASS k 与 kf', 'ass', ass + '{\\k40}山{\\kf60}风', sung, true)
sample('ASS 绝对 kt', 'ass', ass + '{\\kt0\\k20}山{\\kt40\\k60}风', {
  ...line,
  words: [['山', 1000, 1200], words[1]]
})
sample(
  'SAMI 多语言',
  'smi',
  '<SAMI><BODY><SYNC Start=1000><P Class=zh>山风<P Class=en>Breeze<SYNC Start=2000><P>&nbsp;</BODY></SAMI>',
  { ...interval, sub: 'Breeze' },
  true
)
sample(
  'YouTube SRV3 的分段偏移',
  'srv3',
  '<timedtext format="3"><body><p t="1000" d="1000"><s t="0">山</s><s t="400">风</s></p></body></timedtext>',
  sung,
  true
)
json(
  'YouTube JSON3 的分段偏移',
  {
    events: [
      {
        tStartMs: 1000,
        dDurationMs: 1000,
        segs: [
          { utf8: '山', tOffsetMs: 0 },
          { utf8: '风', tOffsetMs: 400 }
        ]
      }
    ]
  },
  sung,
  'json3'
)
json('B 站 BCC', { body: [{ from: 1, to: 2, location: 2, content: '山风' }] }, interval, 'bcc')
json(
  'Whisper 句内词级区间',
  {
    segments: [
      {
        start: 1,
        end: 2,
        text: '山风',
        words: words.map(([word, start, end]) => ({ word, start: start / 1000, end: end / 1000 }))
      }
    ]
  },
  sung
)
json('WhisperX word_segments', { word_segments: [{ word: '山风', start: 1, end: 2 }] }, interval)
sample('纯文本带换行', 'txt', '山\n风', at('山\n风', [-1, -1]), true)
sample('无歌词错误页', 'lrc', '<html>not music</html>', { reject: true }, true)
sample('无正文时间戳', 'lrc', '[00:01.000]', { reject: true }, true)

family = '歌唱游戏、曲谱与和弦'
const game = '#TITLE:Test\n#ARTIST:A\n#MP3:song.mp3\n#BPM:150\n#GAP:1000\n'
const notes = ': 0 4 60 山\n: 4 6 62 风\n- 11\nE'
sample('UltraStar TXT', 'txt', game + notes, sung)
sample('UltraStar 对唱 P2', 'txt', game + 'P2\n' + notes, { ...sung, side: 'end' })
sample('UltraStar 仅金色说唱 G', 'txt', game + notes.replaceAll(': ', 'G '), sung)
sample(
  'SingStar XML',
  'xml',
  '<MELODY Version="1" Tempo="120" Resolution="Semiquaver"><SENTENCE><NOTE Duration="8" Lyric="山风" MidiNote="61"/></SENTENCE></MELODY>',
  at('山风', 0)
)
sample('Happy Lyrics 明文记法', 'hrc', "haplayer.lrc('<1000,2000>','<山><风>','<400,600>');", sung)
const chord = '{title:Test}\n[C]山[G]风'
for (const ext of ['cho', 'chopro', 'chordpro', 'crd', 'chord', 'pro', 'txt'])
  sample('ChordPro', ext, chord, plain('山风'))
sample('LilyPond', 'ly', '\\lyricmode { 山 -- 风 }', plain('山风'))
sample('ABC', 'abc', 'X:1\nK:C\nCD\nw:山-风', plain('山风'))
sample(
  'MEI',
  'mei',
  '<mei><music><measure><note><verse><syl>山风</syl></verse></note></measure></music></mei>',
  plain('山风')
)
const note =
  '<note><pitch><step>C</step><octave>4</octave></pitch><duration>1</duration><lyric number="1"><text>山风</text></lyric></note>'
const measure =
  '<attributes><divisions>1</divisions></attributes><direction><sound tempo="60"/></direction>' + note
const parts = '<part-list><score-part id="P1"><part-name>A</part-name></score-part></part-list>'
const score =
  '<score-partwise>' +
  parts +
  '<part id="P1"><measure number="1">' +
  measure +
  '</measure></part></score-partwise>'
const music = at('山风', 0, { words: [['山风', 0, 1000]] })
sample('MusicXML partwise', 'musicxml', score, music)
sample(
  'MusicXML timewise',
  'musicxml',
  '<score-timewise>' +
    parts +
    '<measure number="1"><part id="P1">' +
    measure +
    '</part></measure></score-timewise>',
  music
)
sample(
  'MusicXML 第二段也保留',
  'musicxml',
  score.replace('</note>', '<lyric number="2"><text>河水</text></lyric></note>'),
  at('山风\n河水', [0, 0])
)
const manifest = Buffer.from(
  '<container><rootfiles><rootfile full-path="song.musicxml"/></rootfiles></container>'
)
for (const extra of [false, true]) {
  const files = { 'META-INF/container.xml': manifest, 'song.musicxml': Buffer.from(score) }
  if (extra) files['layout.xml'] = Buffer.from('<layout/>')
  sample(extra ? 'MXL 主谱与额外 XML' : 'MXL 单谱', 'mxl', zipSync(files), music)
}
sample(
  'OpenLyrics XML',
  'xml',
  '<song xmlns="http://openlyrics.info/namespace/2009/song" version="0.8"><properties><titles><title>A</title></titles></properties><lyrics><verse name="v1"><lines>山风</lines></verse></lyrics></song>',
  plain('山风')
)
sample(
  'OpenSong XML',
  'xml',
  '<song><title>A</title><lyrics>[V1]\n.C\n 山风</lyrics></song>',
  plain('山风')
)
const cdg = concat([9, 1], Buffer.alloc(22))
sample('CD+G 指令识别', 'cdg', cdg, { graphic: true })
sample('ZIP 单 CDG', 'zip', zipSync({ 'test.cdg': cdg }), { graphic: true })
sample('ZIP 多 CDG 主动拒绝', 'zip', zipSync({ 'a.cdg': cdg, 'b.cdg': cdg }), { reject: true })

function midi(type, format = 0) {
  const events = concat([0x81, 0x40, 255, type, 3], '山', [96, 255, type, 3], '风', hex('00 ff 2f 00'))
  return concat(
    'MThd',
    hex('00000006 0000 0001 0060').map((b, i) => (i === 5 ? format : b)),
    'MTrk',
    [0, 0, 0, events.length],
    events
  )
}
sample('SMF 0 Lyric 事件', 'mid', midi(5))
sample('KAR Text 事件', 'kar', midi(1))
sample('SMF 1 Lyric 事件', 'midi', midi(5, 1))
sample('SMF 2 独立序列', 'midi', midi(5, 2))
const mid = midi(5)
sample(
  'RIFF RMID',
  'rmi',
  concat('RIFF', [12 + mid.length, 0, 0, 0], 'RMIDdata', [mid.length, 0, 0, 0], mid)
)

// 最小音频帧和标签，不使用外部媒体、来源代码或凭据。
const audio = Buffer.concat(Array.from({ length: 6 }, () => concat(hex('fffb9000'), Buffer.alloc(413))))
function tag(name, body, expected, ext = 'mp3') {
  tags.push({ name, ext, body, expected })
}
function id3(id, payload) {
  const v2 = id.length === 3
  const frame = concat(id, v2 ? [0, 0, payload.length] : [0, 0, 0, payload.length, 0, 0], payload)
  if (frame.length >= 128) throw Error('Test ID3 exceeds single-byte syncsafe size')
  return concat('ID3', [v2 ? 2 : 3, 0, 0, 0, 0, 0, frame.length], frame, audio)
}
const text = at('Sky')
for (const id of ['USLT', 'ULT']) tag('ID3 ' + id, id3(id, concat([0], 'eng', [0], '[00:01.00]Sky')), text)
for (const id of ['SYLT', 'SLT'])
  tag('ID3 ' + id, id3(id, concat([0], 'eng', [2, 1, 0], 'Sky', hex('00 000003e8'))), text)
tag(
  'ID3 SYLT 每音节无空白',
  id3('SYLT', concat([0], 'eng', [2, 1, 0], 'S', hex('00 000003e8'), 'ky', hex('00 00000578'))),
  text
)
tag('ID3 TXXX LYRICS', id3('TXXX', concat([0], 'LYRICS', [0], '[00:01.00]Sky')), text)
const id1 = concat('TAG', Buffer.alloc(125))
tag('Lyrics3 v1', concat(audio, 'LYRICSBEGINSkyLYRICSEND', id1), plain('Sky'))
const body = 'LYRICSBEGININD0000211LYR00010[00:01]Sky'
tag('Lyrics3 v2', concat(audio, body, String(body.length).padStart(6, '0'), 'LYRICS200', id1), text)
function flac(key, value) {
  const entry = Buffer.from(key + '=' + value)
  const length = Buffer.alloc(4)
  length.writeUInt32LE(entry.length)
  const meta = concat(hex('01000000 41 01000000'), length, entry)
  const stream = concat(hex('1000 1000 000000 000000 0ac442f0 0000ac44'), Buffer.alloc(16))
  const header = Buffer.alloc(4)
  header[0] = 132
  header.writeUIntBE(meta.length, 1, 3)
  return concat('fLaC', hex('00000022'), stream, header, meta)
}
for (const key of ['LYRICS', 'UNSYNCEDLYRICS', 'SYNCEDLYRICS', 'LYRICS-eng', 'LYRICS:eng'])
  tag('FLAC ' + key, flac(key, timed), line, 'flac')
tag('FLAC LYRICS 全局偏移', flac('LYRICS', '[offset:250]\n' + timed), at('山风', 750), 'flac')
tag('FLAC LYRICS 增强逐字', flac('LYRICS', enhanced), sung, 'flac')
tag(
  'FLAC LYRICS 多重行首',
  flac('LYRICS', '[00:01.00][00:11.00]山风'),
  at('山风\n山风', [1000, 11000]),
  'flac'
)
tag('FLAC LYRICS TTML', flac('LYRICS', tt(para)), interval, 'flac')
tag('FLAC LYRICS YRC', flac('LYRICS', yrc), sung, 'flac')
tag('FLAC LYRICS TRC', flac('LYRICS', '[00:01.00]<400>山<600>风'), sung, 'flac')
tag(
  'ID3 SYLT MPEG 帧',
  id3('SYLT', concat([0], 'eng', [1, 1, 0], 'Sky', hex('00 00000064'))),
  at('Sky', Math.round((100 * 1152 * 1000) / 44100))
)
tag(
  'ID3 SYLT 同步换行',
  id3('SYLT', concat([0], 'eng', [2, 1, 0], 'Sky', hex('00 000003e8'), '\nSea', hex('00 000007d0'))),
  at('Sky\nSea', [1000, 2000])
)

// 仅含元数据的 ISO BMFF 和带 ID3 的静音 PCM，用来验证标签读取，不测试播放。
function atom(kind, ...data) {
  const value = concat(Buffer.from(kind, 'latin1'), ...data)
  const size = Buffer.alloc(4)
  size.writeUInt32BE(value.length + 4)
  return concat(size, value)
}
const ftyp = atom('ftyp', 'M4A ', Buffer.alloc(4), 'isom')
const item = atom('data', hex('00000001 00000000'), timed)
const info = atom('ilst', atom('©lyr', item))
tag('M4A ©lyr', concat(ftyp, atom('moov', atom('udta', atom('meta', Buffer.alloc(4), info)))), line, 'm4a')
function chunk(kind, data) {
  const size = Buffer.alloc(4)
  size.writeUInt32LE(data.length)
  return concat(kind, size, data, Buffer.alloc(data.length % 2))
}
const pcm = chunk('fmt ', hex('0100 0100 401f0000 803e0000 0200 1000'))
const frame = id3('USLT', concat([0], 'eng', [0], '[00:01.00]Sky')).subarray(0, -audio.length)
tag(
  'WAV ID3 USLT',
  chunk('RIFF', concat('WAVE', pcm, chunk('ID3 ', frame), chunk('data', Buffer.alloc(32000)))),
  text,
  'wav'
)
