import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { probes } from './folia-webgl-probe.mjs'

// 各个文件都由播放器的打开歌词命令读取，共用样本可对照普通页、桌面和动效舞台。
export function companionFiles(dir) {
  const mixed = join(dir, '异构')
  writeFileSync(
    mixed + '.json',
    JSON.stringify({
      data: {
        alignedWords: [
          { word: '[Verse]\n風', startS: 1, endS: 5 },
          { word: '\n終', startS: 8, endS: 10 }
        ]
      }
    })
  )
  writeFileSync(
    mixed + '.zh-Hans.lyricsfile.yaml',
    [
      "version: '1.0'",
      'lines:',
      '  - text: 微风',
      '    start_ms: 1000',
      '    end_ms: 5000',
      '    words:',
      '      - {text: 微, start_ms: 1000, end_ms: 4000}',
      '      - {text: 风, start_ms: 4000, end_ms: 5000}'
    ].join('\n')
  )
  writeFileSync(
    mixed + '.ja-Latn.sxf',
    JSON.stringify({
      version: '1.0',
      lyrics: [
        {
          text: 'kaze',
          start: 1000,
          end: 5000,
          segments: [
            { text: 'ka', start: 1000, end: 3000 },
            { text: 'ze', start: 3000, end: 5000 }
          ]
        }
      ]
    })
  )
  writeFileSync(
    mixed + '.ja-Hira.json',
    JSON.stringify({
      alignment: {
        characters: ['か', 'ぜ'],
        character_start_times_seconds: [1, 2],
        character_end_times_seconds: [2, 5]
      }
    })
  )
  const fia = join(dir, '工程.fia')
  const segment = (text, startTime, endTime) => ({ text, startTime, endTime })
  writeFileSync(
    fia,
    JSON.stringify({
      format: 'folia-lyricdata',
      version: 1,
      lyrics: {
        lines: [
          {
            fullText: '水',
            startTime: 1,
            endTime: 5,
            words: [segment('水', 1, 5)],
            alternateTexts: [
              { role: 'translation', language: 'en', text: 'Water' },
              {
                role: 'translation',
                language: 'zh',
                text: '水滴',
                syllables: [segment('水', 1, 4), segment('滴', 4, 5)]
              },
              {
                role: 'romanization',
                language: 'ja-Hira',
                text: 'みず',
                syllables: [segment('み', 1, 2), segment('ず', 2, 5)]
              },
              {
                role: 'romanization',
                language: 'ja-Latn',
                text: 'mizu',
                syllables: [segment('mi', 1, 3), segment('zu', 3, 5)]
              }
            ]
          },
          { fullText: '終', startTime: 8, endTime: 10, words: [] }
        ]
      }
    })
  )
  const vtt = join(dir, '语言.vtt')
  writeFileSync(
    vtt,
    [
      'WEBVTT',
      '',
      '00:01.000 --> 00:05.000',
      '<00:01.000>雨',
      '<lang zh-Hans>雨<00:04.000>水</lang>',
      '<lang ja-Latn>a<00:03.000>me</lang>',
      '<lang ja-Hira>あ<00:02.000>め</lang>',
      '',
      '00:08.000 --> 00:10.000',
      '終'
    ].join('\n')
  )
  const ass = join(dir, '分轨.ass')
  writeFileSync(
    ass,
    [
      '[Script Info]',
      '[Events]',
      'Dialogue: 0,0:00:01.00,0:00:05.00,Original,,0,0,0,,{\\k100}雪|ゆ{\\k300}#|き',
      'Dialogue: 0,0:00:01.00,0:00:05.00,Romaji,,0,0,0,,{\\k200}yu{\\k200}ki',
      'Dialogue: 0,0:00:01.00,0:00:05.00,Translation,,0,0,0,,{\\k300}白{\\k100}雪',
      'Dialogue: 0,0:00:08.00,0:00:10.00,Original,,0,0,0,,終'
    ].join('\n')
  )
  const overlap = join(dir, '重叠')
  writeFileSync(overlap + '.lrc', '[00:01]<0,4000>花\n[00:05]')
  writeFileSync(overlap + '.zh-Hans.lrc', '[00:01]<0,4000>花<3000,1000>朵')
  writeFileSync(overlap + '.ja-Latn.lrc', '[00:01]<0,4000>ha<2000,2000>na')
  writeFileSync(overlap + '.ja-Hira.lrc', '[00:01]<0,4000>は<1000,3000>な')
  return { mixed, ass, fia, vtt, overlap }
}

// 三条副轨的切分点各不相同。仅有整行的源不应该获得虚构的逐字进度。
function roles(translation, romanization, kana) {
  const track = (value, at) => (typeof value === 'string' ? [value, '', null] : [...value, at])
  return {
    translation: track(translation, 4),
    romanization: track(romanization, 3),
    kana: track(kana, 2)
  }
}

export function stageFiles(dir) {
  const { mixed, ass, fia, vtt, overlap } = companionFiles(dir)
  const cases = [
    {
      name: 'alignedWords',
      path: mixed + '.json',
      main: '風',
      roles: roles(['微', '风'], ['ka', 'ze'], ['か', 'ぜ'])
    },
    { name: 'ASS', path: ass, main: '雪', roles: roles(['白', '雪'], ['yu', 'ki'], ['ゆ', 'き']) },
    { name: 'FIA', path: fia, main: '水', roles: roles(['水', '滴'], ['mi', 'zu'], ['み', 'ず']) },
    { name: 'WebVTT', path: vtt, main: '雨', roles: roles(['雨', '水'], ['a', 'me'], ['あ', 'め']) }
  ]
  function add(name, ext, content, main, tracks, external = true, wordSplit) {
    const stem = join(dir, name)
    const path = stem + '.' + ext
    writeFileSync(path, typeof content === 'string' ? content : JSON.stringify(content))
    cases.push({ name, path, main, roles: tracks, wordSplit })
    if (!external) return
    for (const [role, suffix] of [
      ['translation', 'zh-Hans'],
      ['romanization', 'ja-Latn'],
      ['kana', 'ja-Hira']
    ]) {
      const [a, b, split] = tracks[role]
      if (!split || (Array.isArray(external) && !external.includes(role))) continue
      const ms = (split - 1) * 1000
      writeFileSync(
        stem + '.' + suffix + '.lrc',
        '[00:01]<0,' + ms + '>' + a + '<' + ms + ',' + (4000 - ms) + '>' + b
      )
    }
  }
  add(
    'ElevenLabs',
    'json',
    {
      alignment: {
        characters: ['月'],
        character_start_times_seconds: [1],
        character_end_times_seconds: [5]
      }
    },
    '月',
    roles(['月', '亮'], ['tsu', 'ki'], ['つ', 'き'])
  )
  add(
    'forced',
    'json',
    { characters: [{ text: '雲', start: 1, end: 5 }], words: [{ text: '雲', start: 1, end: 5 }] },
    '雲',
    roles(['云', '朵'], ['ku', 'mo'], ['く', 'も'])
  )
  add(
    'aeneas',
    'json',
    {
      fragments: [
        {
          begin: '1',
          end: '5',
          lines: ['星'],
          children: [{ begin: '1', end: '5', lines: ['星'] }]
        }
      ]
    },
    '星',
    roles(['星', '辰'], ['ho', 'shi'], ['ほ', 'し'])
  )
  for (const [dim, subtype, name] of [
    [1, '', 'SVL-point'],
    [2, 'text', 'SVL-text'],
    [3, 'region', 'SVL-region']
  ]) {
    const main = ['', '鳥', '森', '川'][dim]
    const tracks = [
      null,
      roles(['飞', '鸟'], ['to', 'ri'], ['と', 'り']),
      roles(['森', '林'], ['mo', 'ri'], ['も', 'り']),
      roles(['河', '流'], ['ka', 'wa'], ['か', 'わ'])
    ][dim]
    add(
      name,
      'svl',
      '<sv><data><model id="1" type="sparse" dimensions="' +
        dim +
        '" subtype="' +
        subtype +
        '" dataset="2" sampleRate="48000"/><dataset id="2"><point frame="48000" ' +
        (dim === 3 ? 'duration="192000" ' : '') +
        'label="' +
        main +
        '"/><point frame="240000" duration="96000" label="終"/></dataset></data></sv>',
      main,
      tracks
    )
  }
  add(
    'SXF',
    'sxf',
    {
      version: '1.0',
      lyrics: [
        {
          start: 1000,
          end: 5000,
          text: '朝',
          translations: [
            { lang: 'en', text: 'morning' },
            { lang: 'ja-Latn', text: 'asa' },
            { lang: 'ja-Hira', text: 'あさ' },
            { lang: 'zh-Hans', text: '清晨' }
          ]
        }
      ]
    },
    '朝',
    roles('清晨', 'asa', 'あさ'),
    false
  )
  add(
    'ColorLyrics',
    'json',
    {
      lyrics: {
        syncType: 'LINE_SYNCED',
        lines: [
          { words: '春', startTimeMs: '1000' },
          { words: '終', startTimeMs: '5000' }
        ],
        alternatives: [
          { language: 'zh', lines: ['春天', ''] },
          { language: 'ja-Latn', lines: ['haru', ''] },
          { language: 'ja-Hira', lines: ['はる', ''] }
        ]
      }
    },
    '春',
    roles('春天', 'haru', 'はる'),
    false
  )
  add(
    'AMLL',
    'amll',
    [
      {
        startTime: 1000,
        endTime: 5000,
        romanLyric: 'yamakawa',
        translatedLyric: '山河',
        words: [
          { word: '山', startTime: 1000, endTime: 3000, romanWord: 'yama' },
          { word: '川', startTime: 3000, endTime: 5000 }
        ]
      }
    ],
    '山川',
    roles('山河', 'yamakawa', ['やま', 'かわ']),
    true,
    3
  )
  add(
    'TTML-nested',
    'ttml',
    '<tt><body><p begin="1s" end="5s">' +
      '<span begin="1s" end="3s">青<span ttm:role="x-roman">ao</span><span ttm:role="x-kana">あお</span></span>' +
      '<span begin="3s" end="5s">空<span ttm:role="x-roman">zora</span><span ttm:role="x-kana">ぞら</span></span>' +
      '<span ttm:role="x-translation" xml:lang="zh">蓝天</span></p></body></tt>',
    '青空',
    { ...roles('蓝天', ['ao', 'zora'], 'あおぞら'), kana: ['あお', 'ぞら', 3] },
    false,
    3
  )
  // 助词发音和字面不同。独立读音轨有自己的时钟，不应被上标复原的原文替换。
  add(
    'LRC-kana',
    'lrc',
    '[00:01]<0,4000>海へ\n[00:05]',
    '海へ',
    roles(['向', '海'], ['umi', 'e'], ['うみ', 'え'])
  )
  add(
    'SSA',
    'ssa',
    [
      '[Script Info]',
      '[Events]',
      'Dialogue: 0,0:00:01.00,0:00:05.00,Original,,0,0,0,,{\\k400}犬',
      'Dialogue: 0,0:00:01.00,0:00:05.00,Kana,,0,0,0,,{\\k100}い{\\k300}ぬ',
      'Dialogue: 0,0:00:01.00,0:00:05.00,Romaji,,0,0,0,,{\\k200}i{\\k200}nu',
      'Dialogue: 0,0:00:01.00,0:00:05.00,Translation,,0,0,0,,{\\k300}小{\\k100}狗'
    ].join('\n'),
    '犬',
    roles(['小', '狗'], ['i', 'nu'], ['い', 'ぬ']),
    false
  )
  add(
    'TTML-group',
    'ttml',
    '<tt><body><p begin="1s" end="5s"><span tts:ruby="container" begin="1s" end="5s">' +
      '<span tts:ruby="baseContainer"><span tts:ruby="base">日</span><span tts:ruby="base">日</span></span>' +
      '<span tts:ruby="textContainer"><span tts:ruby="text" begin="1s" end="2s">ひ</span>' +
      '<span tts:ruby="text" begin="2s" end="5s">び</span></span></span>' +
      '<span ttm:role="x-roman"><span begin="1s" end="3s">hi</span><span begin="3s" end="5s">bi</span></span>' +
      '<span ttm:role="x-translation"><span begin="1s" end="4s">每</span><span begin="4s" end="5s">天</span></span>' +
      '</p></body></tt>',
    '日日',
    roles(['每', '天'], ['hi', 'bi'], ['ひ', 'び']),
    false
  )
  add(
    'YAML',
    'lyricsfile.yaml',
    "version: '1.0'\nlines:\n  - text: 猫\n    start_ms: 1000\n    end_ms: 5000\n    words:\n      - {text: 猫, start_ms: 1000, end_ms: 5000}",
    '猫',
    roles(['小', '猫'], ['ne', 'ko'], ['ね', 'こ'])
  )
  add(
    'ALRC',
    'alrc',
    '{@singer:A}\n[00:01]<00:01.00>夢<00:05.00>\n[00:05]#INSTRUMENTAL',
    '夢',
    roles(['梦', '境'], ['yu', 'me'], ['ゆ', 'め'])
  )
  add(
    'LAB',
    'lab',
    '0 10000000 sil\n10000000 50000000 秋\n50000000 60000000 pau',
    '秋',
    roles(['秋', '天'], ['a', 'ki'], ['あ', 'き'])
  )
  add(
    'LDDC',
    'json',
    {
      version: 1,
      info: {},
      tags: {},
      lyrics: {
        orig: [[1000, 5000, [[1000, 5000, '夏']]]],
        ts: [
          [
            1000,
            5000,
            [
              [1000, 4000, '夏'],
              [4000, 5000, '日']
            ]
          ]
        ],
        roma: [
          [
            1000,
            5000,
            [
              [1000, 3000, 'na'],
              [3000, 5000, 'tsu']
            ]
          ]
        ]
      }
    },
    '夏',
    roles(['夏', '日'], ['na', 'tsu'], ['な', 'つ']),
    ['kana']
  )
  add(
    'LRC-punctuation',
    'lrc',
    '[00:01]<0,4000>夜へ！\n[00:05]',
    '夜へ！',
    roles(['入', '夜'], ['yoru', 'e'], ['ヨル', 'エ'])
  )
  add(
    'LDDC-ASS',
    'ass',
    [
      '[Script Info]',
      '; Script generated by LDDC',
      '[Events]',
      'Dialogue: 0,0:00:01.00,0:00:05.00,orig,,0,0,0,,{\\k400}海',
      'Dialogue: 0,0:00:01.00,0:00:05.00,roma,,0,0,0,,{\\k200}u{\\k200}mi',
      'Dialogue: 0,0:00:01.00,0:00:05.00,ts,,0,0,0,,{\\k300}大{\\k100}海'
    ].join('\n'),
    '海',
    roles(['大', '海'], ['u', 'mi'], ['う', 'み']),
    ['kana']
  )
  cases.push({
    name: 'LRC-overlap',
    path: overlap + '.lrc',
    main: '花',
    roles: roles(['花', '朵'], ['ha', 'na'], ['は', 'な']),
    overlap: true
  })
  // 同一 UTF-16 总长度下分别提供完整字符和断开的代理对，第二种只能整行处理。
  for (const valid of [true, false]) {
    const words = valid ? '𠮷野' : '𠮷田'
    add(
      valid ? 'ColorLyrics-UTF16' : 'ColorLyrics-invalid',
      'json',
      {
        syncType: 'SYLLABLE_SYNCED',
        lines: [
          {
            words,
            startTimeMs: '1000',
            endTimeMs: '5000',
            syllables: [
              { numChars: valid ? 2 : 1, startTimeMs: '1000' },
              { numChars: valid ? 1 : 2, startTimeMs: '3000' }
            ]
          },
          { words: '終', startTimeMs: '5000' }
        ]
      },
      words,
      valid
        ? roles(['吉', '野'], ['yoshi', 'no'], ['よし', 'の'])
        : roles(['吉', '田'], ['yoshi', 'da'], ['よし', 'だ']),
      true,
      // 断开的代理对丢弃源音节。舞台用完整字符按 2:1 的 UTF-16 长度模拟进度。
      valid ? 3 : 1 + (4 * 2) / 3
    )
  }
  const voice = {
    startTime: 1,
    endTime: 5,
    words: [],
    alternateTexts: [
      { role: 'translation', language: 'en', text: 'Sky' },
      { role: 'translation', language: 'zho-Hans', text: '天空' },
      { role: 'romanization', language: 'ja-Hira', text: '  ' },
      { role: 'romanization', language: 'ja-Hira', text: 'そら' },
      { role: 'romanization', language: 'ja-Latn', text: 'sora' }
    ]
  }
  add(
    'FIA-alternates',
    'fia',
    {
      format: 'folia-lyricdata',
      version: 1,
      lyrics: {
        lines: [
          { ...voice, fullText: '空', backgroundVocals: [{ ...voice, startTime: 3, text: '空' }] },
          { fullText: '終', startTime: 8, endTime: 10, words: [] }
        ]
      }
    },
    '空',
    roles('天空', 'sora', 'そら'),
    false
  )
  cases.at(-1).harmonyFrom = 3
  add(
    'TTML-complete',
    'ttml',
    '<tt><body><p begin="1s" end="5s"><span begin="1s" end="3s">山' +
      '<span ttm:role="x-translation" xml:lang="zh-hans">大山</span></span>' +
      '<span begin="3s" end="5s">川</span>' +
      '<span ttm:role="x-translation" xml:lang="zh-Hans">大山河川</span></p></body></tt>',
    '山川',
    roles('大山河川', ['yama', 'kawa'], ['やま', 'かわ']),
    true,
    3
  )
  return cases
}

// 两套播放器测试使用同一桌面协议和渲染后端。
export function companionArgs(root, env) {
  const desktop =
    env.LIGHTMUSIC_UI_DESKTOP ??
    (process.platform === 'linux' ? (env.WAYLAND_DISPLAY ? 'wayland' : 'x11') : process.platform)
  const args = [root, '--mute-audio']
  if (process.platform === 'linux') args.push('--ozone-platform=' + desktop)
  const backend = env.FOLIA_GL_BACKEND ??
    (process.platform === 'linux' || env.FOLIA_SOFTWARE === '1' ? 'swift' : 'system')
  if (!Object.hasOwn(probes, backend)) throw Error('未知图形后端 ' + backend)
  // 托管 Intel 批次将窗口合成倍率固定为一倍，减少软件绘制的额外像素。
  // 单独执行的硬件验证仍沿用实际显示器，测试记录播放器读到的尺寸和倍率。
  if (desktop === 'mac-intel' && env.CI && env.FOLIA_INTEL_BATCH)
    args.push('--force-device-scale-factor=1')
  args.push(...probes[backend])
  const software = args.some(arg => arg.startsWith('--use-angle=swiftshader') || arg === '--disable-gpu')
  if (env.FOLIA_TEST_NO_GL === '1') args.push('--disable-gpu', '--disable-software-rasterizer')
  return { args, desktop, software }
}
