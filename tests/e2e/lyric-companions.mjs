import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'

// 静音数据只提供音频时钟。各副轨刻意错开分界点，避免主词的进度碰巧通过检查。
function silence() {
  const data = Buffer.alloc(44 + 44100 * 2 * 24)
  data.write('RIFF')
  data.writeUInt32LE(data.length - 8, 4)
  data.write('WAVEfmt ', 8)
  data.writeUInt32LE(16, 16)
  data.writeUInt16LE(1, 20)
  data.writeUInt16LE(1, 22)
  data.writeUInt32LE(44100, 24)
  data.writeUInt32LE(88200, 28)
  data.writeUInt16LE(2, 32)
  data.writeUInt16LE(16, 34)
  data.write('data', 36)
  data.writeUInt32LE(data.length - 44, 40)
  return data
}

const root = resolve(process.env.LIGHTMUSIC_TEST_BUILD || '.')
const dir = mkdtempSync(join(tmpdir(), '轻音副轨-'))
const profile = join(dir, 'profile')
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
delete env.ELECTRON_RENDERER_URL
let app
try {
  mkdirSync(profile)
  const file = join(dir, '同步')
  writeFileSync(file + '.wav', silence())
  writeFileSync(file + '.lrc', '[00:01]<0,4000>空\n[00:05]\n[00:08]終')
  writeFileSync(file + '.zh-Hans.lrc', '[00:01]<0,3000>天<3000,1000>空')
  writeFileSync(file + '.ja-Latn.lrc', '[00:01]<0,2000>so<2000,2000>ra')
  writeFileSync(file + '.kana.lrc', '[00:01]<0,1000>そ<1000,3000>ら')
  const manual = join(dir, '手动.ttml')
  writeFileSync(
    manual,
    '<tt><body><p begin="1s" end="5s">' +
      '<span begin="1s" end="5s" tts:ruby="container"><span tts:ruby="base">山</span>' +
      '<span tts:ruby="textContainer"><span begin="1s" end="2s" tts:ruby="text">や</span>' +
      '<span begin="2s" end="5s" tts:ruby="text">ま</span></span></span>' +
      '<span ttm:role="x-roman"><span begin="1s" end="3s">ya</span><span begin="3s" end="5s">ma</span></span>' +
      '<span ttm:role="x-translation"><span begin="1s" end="4s">高</span><span begin="4s" end="5s">山</span></span>' +
      '</p><p begin="8s" end="10s">終</p></body></tt>'
  )
  writeFileSync(
    join(profile, 'library.json'),
    JSON.stringify({
      version: 1,
      data: {
        a: {
          id: 'a',
          title: '同步',
          artist: '测试',
          album: '',
          path: file + '.wav',
          filename: '同步.wav',
          duration: 24,
          format: 'WAV'
        }
      },
      lists: [{ id: 'local', kind: 'local', title: '本地音乐', ids: ['a'] }],
      prefs: {
        language: 'zh',
        followOS: false,
        autoCheckUpdates: false,
        style: 'normal',
        onlineLyrics: false,
        wordByWord: true,
        simulateLyrics: false,
        furigana: true,
        translation: true,
        romaji: true,
        deskMode: 'dual',
        lyricHideOriginal: false,
        lyricReadingFirst: false,
        offset: 0,
        fade: 0,
        output: 'browser'
      }
    })
  )
  app = await electron.launch({ args: [root, '--mute-audio'], cwd: root, env })
  const w = await app.firstWindow()
  const errors = []
  w.on('pageerror', (e) => {
    errors.push(e.message)
    console.error(e.stack)
  })
  w.setDefaultTimeout(10000)
  await w.waitForSelector('main')
  const read = () => w.evaluate(() => window.light.initial())
  const send = (c) => w.evaluate((c) => window.light.send(c), c)
  await send({ type: 'play', ids: ['a'], index: 0 })
  await w.waitForFunction(() => Number(document.querySelector('#audio-system')?.dataset.clock) > 0.1)
  // 解码器首次报告时钟与主进程确认时长并非同一事件。等播放和歌词都就绪后再暂停、定位。
  await w.waitForFunction(async () => {
    const state = await window.light.initial()
    return state.playing && state.duration > 5 && state.lines.some((l) => l.roman === 'sora')
  })
  const pause = async () => {
    if ((await read()).playing) await send({ type: 'toggle' })
    await w.waitForFunction(async () => !(await window.light.initial()).playing)
  }
  await pause()
  const { session } = await read()
  await w
    .getByRole('button', { name: '打开播放页', exact: true })
    .first()
    .evaluate((el) => el.click())
  try {
    await w.waitForSelector('.lyric-scroll', { state: 'attached' })
  } catch (error) {
    console.log(
      await w.evaluate(async () => {
        const s = await window.light.initial()
        return {
          rows: s.lines.length,
          time: s.time,
          playing: s.playing,
          duration: s.duration,
          clock: document.querySelector('#audio-system')?.dataset.clock,
          style: s.prefs.style,
          page: document.querySelector('main')?.className,
          layouts: [
            ...document.querySelectorAll(
              '.lyric-scroll, .open-cover, .qs-player, .words, .playpage, .fx-screen, [role=dialog]'
            )
          ].map((n) => [n.className, n.getAttribute('aria-label')]),
          cover: document.querySelector('.open-cover')?.getAttribute('aria-label')
        }
      }),
      errors
    )
    throw error
  }
  const seek = async (time) => {
    await send({ type: 'seek', time, session })
    try {
      await w.waitForFunction(
        (t) => Math.abs(Number(document.querySelector('#audio-system')?.dataset.clock) - t) < 0.02,
        time
      )
    } catch (error) {
      const state = await read()
      console.log({
        time,
        session,
        currentSession: state.session,
        playing: state.playing,
        duration: state.duration,
        timeInPlayer: state.time,
        error: state.error,
        clock: await w.locator('#audio-system').getAttribute('data-clock'),
        errors
      })
      throw error
    }
  }
  const row = w.locator('.lyric-scroll .singing[data-voice="lead"]').first()
  async function sample() {
    return row.evaluate((el) => {
      const progress = (key) =>
        [...el.querySelectorAll('[data-track="' + key + '"] .word')].map((word) =>
          Math.round(parseFloat(word.style.getPropertyValue('--progress')))
        )
      const notes = [...el.querySelectorAll('rt .lyric-reading-piece')]
      return {
        text: el.textContent,
        main: progress('text'),
        sub: progress('sub'),
        roman: progress('roman'),
        notes: notes.map((n) => Math.round(parseFloat(n.style.opacity) * 100))
      }
    })
  }
  let desk
  const checkDesk = async ({ main, sub, roman, notes }) => {
    await desk.waitForFunction(
      (values) => {
        const items = [...document.querySelectorAll('.desk-lines rt .lyric-reading-piece')]
        const progress = [...document.querySelectorAll('.desk-lines .desktop-line .word')].map((el) =>
          Math.round(parseFloat(el.style.getPropertyValue('--progress')))
        )
        return (
          items.length === 2 &&
          items.every((el, i) => Math.round(Number(el.style.opacity) * 100) === values.notes[i]) &&
          progress.length === values.clocks.length &&
          progress.every((v, i) => v === values.clocks[i])
        )
      },
      { notes, clocks: [...main, ...roman, ...sub] }
    )
  }
  async function open(path) {
    await app.evaluate(({ dialog }, file) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] })
    }, path)
    await send({ type: 'openLyrics' })
  }
  for (const manualFile of [false, true]) {
    if (manualFile) await open(manual)
    await seek(2.5)
    await row.filter({ hasText: manualFile ? 'yama' : 'sora' }).waitFor({ state: 'attached' })
    const first = await sample()
    console.log(manualFile ? 'TTML' : 'LRC', first)
    assert.deepEqual(first.main, [38])
    assert.deepEqual(first.sub, [50, 0])
    assert.deepEqual(first.roman, [75, 0])
    assert.deepEqual(first.notes, [100, 55])
    if (!desk) {
      const next = app.waitForEvent('window', { timeout: 10000 })
      await send({ type: 'desktop' })
      desk = await next
      desk.setDefaultTimeout(8000)
      desk.on('pageerror', (e) => errors.push(e.message))
    }
    await checkDesk(first)
    await w.waitForTimeout(260)
    assert.deepEqual(await sample(), first)
    await seek(4.5)
    const second = await sample()
    assert.deepEqual(second.main, [88])
    assert.deepEqual(second.roman, [100, 75])
    assert.deepEqual(second.sub, [100, 50])
    assert.deepEqual(second.notes, [100, 91])
    await checkDesk(second)
    await seek(2.5)
    assert.deepEqual(await sample(), first)
    await checkDesk(first)
    await send({ type: 'toggle' })
    await w.waitForFunction(() => Number(document.querySelector('#audio-system')?.dataset.clock) > 3.25)
    await pause()
    const live = await sample()
    assert.ok(live.roman[1] > 0 && live.notes[1] > first.notes[1] && live.sub[0] > first.sub[0])
  }
  // 四种新入口均经真实文件选择命令加载，并检查浏览器已绘制的主词。
  const jsonTrack = (text) => [[1000, 5000, [[1000, 5000, text]]]]
  const assTrack = (role, text) => 'Dialogue: 0,0:00:01.00,0:00:05.00,' + role + ',,0,0,0,,{\\k400}' + text
  const inputs = [
    [
      'json',
      'JSON',
      JSON.stringify({
        version: 1,
        info: {},
        tags: {},
        lyrics: {
          orig: jsonTrack('JSON'),
          ts: jsonTrack('译甲'),
          roma: jsonTrack('jia')
        }
      }),
      '译甲',
      'jia'
    ],
    [
      'ass',
      'ASS',
      [
        '[Script Info]',
        '; Script generated by LDDC',
        '[Events]',
        assTrack('orig', 'ASS'),
        assTrack('ts', '译乙'),
        assTrack('roma', 'yi')
      ].join('\n'),
      '译乙',
      'yi'
    ],
    ['alrc', 'ALRC', '{@singer:A}\n[00:01][00:06]<00:01.00>ALRC<00:05.00>{#vocal:<00:01.50>BG}\n[00:05]#INSTRUMENTAL\n[00:10]#INSTRUMENTAL'],
    ['lab', 'LAB', '0 10000000 sil\n10000000 50000000 LAB\n50000000 60000000 pau']
  ]
  for (const [ext, text, contents, sub, roman] of inputs) {
    const path = join(dir, text + '.' + ext)
    writeFileSync(path, contents)
    await open(path)
    await seek(2)
    await row.filter({ hasText: text }).waitFor({ state: 'attached' })
    const first = await sample()
    assert.deepEqual(first.main, [25])
    if (sub) {
      assert.ok(first.text.includes(sub) && first.text.includes(roman))
      assert.deepEqual(first.sub, [25])
      assert.deepEqual(first.roman, [25])
    }
    if (ext === 'alrc') {
      const leads = (await read()).lines.filter(l => l.text === text)
      assert.equal(leads[0]?.backing?.[0].text, 'BG')
      assert.equal(leads[1]?.backing?.[0].words[0].startTime, 6.5)
      await seek(7)
      assert.deepEqual((await sample()).main, [25])
      await seek(9)
      assert.deepEqual((await sample()).main, [75])
      console.log('通过复唱和伴唱逐字时钟检查')
    }
    await seek(4)
    assert.deepEqual((await sample()).main, [75])
    await send({ type: 'toggle' })
    await w.waitForFunction(() => Number(document.querySelector('#audio-system')?.dataset.clock) > 4.15)
    await pause()
    assert.ok((await sample()).main[0] > 75)
    console.log('通过文件导入、双点定位和恢复播放', ext)
  }
  assert.deepEqual(errors, [])
  console.log('通过自动匹配、手动导入、独立扫词、暂停、前跳、回退、恢复播放及桌面注音检查')
} finally {
  await app?.close()
  rmSync(dir, { force: true, recursive: true, maxRetries: 4 })
}
