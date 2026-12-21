import { spectrumIcons } from '../../ui/Controls'
import { spectrumEnglish, spectrumNames, spectrumTypes } from '../../../../core/spectrum'
import { active, timestamp, type Prefs } from '../../../../shared/model'
import { audioLevels, audioNames, preferredAudio } from '../../../../shared/quality'
import { eqPresets } from '../../../../shared/eqPresets'
import { sceneIcons } from '../effects/sceneIcons'
import { scenes } from '../../../../shared/listening'
import type { ToolCommand } from '../../../../shared/playbackTools'
import { parameterName, type parseQuery } from './commandQuery'
import type { Action, PaletteContext } from './playerCommands'
import { presetSettings } from '../effects/presetSettings'

export function mediaCommands(
  ctx: PaletteContext,
  parsed: ReturnType<typeof parseQuery>,
  edit: (q: string) => void
) {
  const { s, en, send, set, open, visit, total, time } = ctx
  const t = active(s),
    tools = s.tools,
    p = s.prefs
  const tr = (zh: string, english: string) => (en ? english : zh)
  const first = !t ? tr('请先播放曲目', 'Play a track first') : undefined
  const unavailable = tr('当前不可用', 'Unavailable')
  const video = t?.video && tools ? undefined : tr('请先播放视频', 'Play a video first')
  const timed = first || (!total ? tr('时长未知', 'Duration unknown') : undefined)
  const list: Action[] = []
  const add = (
    id: string,
    icon: Action['icon'],
    zh: string,
    english: string,
    run: Action['run'],
    disabled?: string,
    detail?: string,
    editing = false
  ) => list.push({ id, icon, zh, en: english, run, disabled, detail, editing })
  const seek = (value: number) => send({ type: 'seek', session: s.session, time: value })
  const tool = (action: ToolCommand['action'], value?: number, label?: string) =>
    send({ type: 'playbackTools', session: s.session, action, value, label })
  const current = tr('当前', 'Current')
  const marks = tools?.notes.marks ?? [],
    chapters = tools?.chapters ?? []
  if (parsed.id === 'presets' || parsed.id === 'chapters' || parsed.id === 'bookmarks') {
    const query = parsed.text.toLowerCase()
    const matches = (label: string, i: number) =>
      /^#\d+$/.test(query) ? i + 1 === Number(query.slice(1)) : label.toLowerCase().includes(query)
    if (parsed.id === 'presets') {
      s.presets.forEach((preset, i) => {
        if (matches(preset.name, i))
          add(
            'preset-' + i,
            'fxPreset',
            preset.name,
            preset.name,
            () => set(presetSettings(preset)),
            undefined,
            '#' + (i + 1)
          )
      })
    } else {
      const isChapter = parsed.id === 'chapters'
      const rows = isChapter ? chapters : marks
      rows.forEach(({ label, time }, i) => {
        if (matches(label, i))
          add(
            'point-' + i,
            isChapter ? 'chapters' : 'bookmarkJump',
            label,
            label,
            () => seek(time),
            timed,
            '#' + (i + 1) + ' · ' + timestamp(time)
          )
      })
    }
    return list
  }
  for (const [id, icon, zh, english, count] of [
    ['presets', 'fxPreset', '已保存的音效预设', 'Saved sound presets', s.presets.length],
    ['bookmarks', 'bookmarkJump', '跳到书签', 'Jump to bookmark', marks.length],
    ['chapters', 'chapters', '跳到章节', 'Jump to chapter', chapters.length]
  ] as const) {
    add(
      id,
      icon,
      zh,
      english,
      () => edit(parameterName(id, en) + ' '),
      count ? undefined : tr('暂无记录', 'No entries'),
      String(count),
      true
    )
  }
  add(
    'restart',
    'playFromStart',
    '从头播放当前曲目',
    'Restart track',
    () => {
      seek(0)
      if (!s.playing) send({ type: 'toggle' })
    },
    timed
  )
  add(
    'sleepOptions',
    'sleepOptions',
    '定时停止选项',
    'Sleep timer options',
    () => open('sleepTimer'),
    tools ? first : unavailable
  )
  add(
    'endOfTrack',
    'stopAfter',
    '本曲结束后停止一次',
    'Sleep after this track',
    () => send({ type: 'playbackTools', session: s.session, action: 'sleep', value: 1, label: 'current',
      sleep: { id: tools?.sleepId ?? 0 } }),
    tools?.live ? tr('直播没有固定结尾', 'Live streams have no fixed end') : tools ? first : unavailable
  )
  add(
    'importChapters',
    'importChapters',
    '导入章节',
    'Import chapters',
    () => tool('importChapters'),
    tools ? first : unavailable
  )
  for (const [name, rows, zh] of [
    ['chapter', chapters, '章节'],
    ['bookmark', marks, '书签']
  ] as const) {
    const before = rows.findLast((x) => x.time < time - 0.5)
    const after = rows.find((x) => x.time > time + 0.1)
    add(
      name + 'Previous',
      name === 'chapter' ? 'chapterPrevious' : 'bookmarkPrevious',
      '上一个' + zh,
      'Previous ' + name,
      () => before && seek(before.time),
      timed || (!before ? unavailable : undefined),
      before?.label
    )
    add(
      name + 'Next',
      name === 'chapter' ? 'chapterNext' : 'bookmarkNext',
      '下一个' + zh,
      'Next ' + name,
      () => after && seek(after.time),
      timed || (!after ? unavailable : undefined),
      after?.label
    )
  }
  const chapter = chapters.findLast((x) => x.time <= time)
  add(
    'chapterLoop',
    'chapterLoop',
    '循环当前章节',
    'Loop current chapter',
    () => tool('chapterLoop', chapter?.time),
    timed || (!chapter ? unavailable : undefined),
    chapter?.label
  )
  add(
    'reloadTags',
    'reloadTags',
    '重新读取当前文件标签',
    'Reload file tags',
    () => send({ type: 'refreshTracks', items: [t.id] }),
    first || (t?.source ? tr('仅本地文件', 'Local files only') : undefined)
  )
  add(
    'currentArtist',
    'currentArtist',
    '搜索当前歌手',
    'Search current artist',
    () => visit('search', t.artist, 'artist'),
    t?.artist ? undefined : unavailable,
    t?.artist
  )
  add(
    'currentAlbum',
    'currentAlbum',
    '搜索当前专辑',
    'Search current album',
    () => visit('search', t.album, 'album'),
    t?.album ? undefined : unavailable,
    t?.album
  )
  for (const [id, key, value, icon, zh, english] of [
    ['normalTransition', 'transition', 'normal', 'transitionNormal', '正常衔接', 'Normal transition'],
    ['gapless', 'transition', 'gapless', 'gapless', '无缝播放', 'Gapless playback'],
    ['autoMix', 'transition', 'automix', 'autoMix', '智能混音', 'AutoMix'],
    ['crossfade', 'transition', 'crossfade', 'crossfade', '交叉淡化', 'Crossfade'],
    ['videoStop', 'videoMode', 'stop', 'videoStop', '视频播完停止', 'Stop after video'],
    ['videoRepeat', 'videoMode', 'repeat', 'videoRepeat', '视频循环播放', 'Repeat video'],
    ['videoNext', 'videoMode', 'next', 'videoNext', '自动播放下一个视频', 'Play next video automatically']
  ] as const)
    add(
      id,
      icon,
      zh,
      english,
      () => set({ [key]: value }),
      undefined,
      p[key] === value ? current : undefined
    )
  for (const [id, zh, english, patch] of [
    ['followSystem', '跟随系统外观', 'Follow system appearance', { followOS: true }],
    ['lightMode', '切到浅色模式', 'Light mode', { appearanceMode: 'light', followOS: false }],
    ['darkMode', '切到深色模式', 'Dark mode', { appearanceMode: 'dark', followOS: false }]
  ] as const)
    add(id, id, zh, english, () => set(patch))
  const recording = s.actualRecording || t
  const quality = recording?.source && !recording.video && !s.mePlayback
  add(
    'quality',
    'qualitySwitch',
    '切换本次播放音质',
    'Switch track quality',
    () => ctx.openQuality?.(),
    quality
      ? undefined
      : tr('仅支持可切换音质的在线歌曲', 'Requires an online track with switchable quality'),
    s.actualQuality
  )
  const tiers = ['standard', 'high', 'super', 'lossless', 'hires', 'atmosphere', 'master']
  audioLevels.forEach((tier, i) => {
    const [zh, english] = audioNames[i]
    const override = i < 3 && p.preferLossless
    add(
      'quality-' + tiers[i],
      'qualityPreference',
      '播放音质偏好 · ' + zh,
      'Quality · ' + english,
      () => set(override ? { playQuality: tier, preferLossless: false } : { playQuality: tier }),
      undefined,
      override
        ? tr('同时关闭优先无损', 'Turns off Prefer lossless')
        : preferredAudio(p) === tier
          ? current
          : undefined
    )
  })
  const controls = ctx.videoControls?.()
  const showing = controls ? undefined : tr('请先展开视频', 'Open the video player first')
  add(
    'videoFit',
    'videoFit',
    '完整显示或裁剪填满',
    'Fit or fill video',
    () => controls?.toggleFit(),
    showing
  )
  add(
    'videoStats',
    'videoStats',
    '视频播放统计与循环',
    'Video statistics and repeat',
    () => controls?.toggleStats(),
    showing
  )
  add(
    'pip',
    ctx.restorePip || (typeof document !== 'undefined' && document.pictureInPictureElement) ? 'exitPip' : 'enterPip',
    ctx.restorePip ? '退出画中画' : '切换画中画',
    ctx.restorePip ? 'Exit picture in picture' : 'Picture in picture',
    ctx.restorePip || (() => void controls?.picture()),
    ctx.restorePip ? undefined : showing
  )
  add(
    'videoFocus',
    'videoFocus',
    '视频专注模式',
    'Focus on video',
    () => set({ videoFocus: !p.videoFocus }),
    video
  )
  add(
    'videoOnly',
    'videoOnly',
    '隐藏视频顶部曲目信息',
    'Hide video header',
    () => set({ videoOnly: !p.videoOnly }),
    video
  )
  add('closeVideo', 'close', '关闭视频', 'Close video', () => send({ type: 'closeVideo' }), video)
  add('signalPath', 'signalPath', '查看音频信号链路', 'Audio signal path', () => open('settings:engine'))
  const windowsOnly = s.nativeOutput ? undefined : tr('需要可用的 WASAPI 输出', 'Requires WASAPI output')
  for (const [id, output, zh, english] of [
    ['outputSystem', 'browser', '系统共享', 'System mixer'],
    ['outputShared', 'shared', 'WASAPI 共享', 'WASAPI shared'],
    ['outputExclusive', 'exclusive', 'WASAPI 独占', 'WASAPI exclusive']
  ] as const) {
    add(
      id,
      id,
      '输出 · ' + zh,
      'Output · ' + english,
      () => set({ output }),
      output === 'browser' ? undefined : windowsOnly,
      p.output === output ? current : undefined
    )
  }
  add(
    'exclusiveToggle',
    'exclusiveToggle',
    '切换 WASAPI 独占与共享',
    'Toggle WASAPI exclusive',
    () => set({ output: p.output === 'exclusive' ? 'shared' : 'exclusive' }),
    windowsOnly
  )
  for (const online of [false, true]) {
    const priority = online ? 'online' : 'local'
    add(
      online ? 'onlineLyricsFirst' : 'localLyricsFirst',
      online ? 'preferredLyrics' : 'localLyrics',
      online ? '在线歌词优先' : '本地歌词优先',
      online ? 'Online lyrics first' : 'Local lyrics first',
      () => set({ localLyricsPriority: priority }),
      !p.onlineLyrics ? tr('请先允许联网匹配歌词', 'Enable online lyrics first') : undefined,
      p.localLyricsPriority === priority ? current : undefined
    )
  }
  spectrumTypes.forEach((spectrumType, i) => {
    add(
      'spectrum-' + spectrumType,
      spectrumIcons[spectrumType],
      '频谱 · ' + spectrumNames[i],
      'Spectrum · ' + spectrumEnglish[i],
      () => set({ spectrumType, spectrum: true }),
      undefined,
      p.spectrum && p.spectrumType === spectrumType ? current : undefined
    )
  })
  for (const [id, spectrumResponse, zh] of [
    ['Smooth', 'smooth', '平滑'],
    ['Balanced', 'balanced', '均衡'],
    ['Fast', 'fast', '快速']
  ] as const) {
    add(
      'spectrum' + id,
      spectrumResponse === 'fast' ? 'spectrumFast' : spectrumResponse === 'smooth' ? 'spectrumSmooth' : 'spectrumResponse',
      '频谱响应 · ' + zh,
      'Spectrum response · ' + id,
      () => set({ spectrumResponse }),
      undefined,
      p.spectrumResponse === spectrumResponse ? current : undefined
    )
  }
  const gain = !p.replay ? 'Off' : p.smartGain ? 'Auto' : p.albumGain ? 'Album' : 'Track'
  for (const [mode, zh, english] of [
    ['Off', '关闭', 'Off'],
    ['Track', '单曲', 'Track'],
    ['Album', '优先专辑', 'Album'],
    ['Auto', '智能平衡', 'Smart balance']
  ] as const) {
    const settings: Partial<Prefs> =
      mode === 'Off'
        ? { replay: false }
        : { effectsOn: true, replay: true, smartGain: mode === 'Auto', albumGain: mode === 'Album' }
    add(
      'replaygain' + mode,
      'replaygain',
      '响度匹配 · ' + zh,
      'ReplayGain · ' + english,
      () => set(settings),
      undefined,
      gain === mode ? current : undefined
    )
  }
  for (const scene of scenes) {
    add(
      'sound-' + scene.id,
      sceneIcons[scene.id],
      '推荐音效 · ' + scene.zh,
      'Sound · ' + scene.en,
      () => set(scene.id === 'off' ? scene.patch : { ...scene.patch, effectsOn: true }),
      undefined,
      scene.id === p.soundScene ? current : undefined
    )
  }
  for (const eq of eqPresets) {
    add(
      'eq-' + eq.id.replaceAll('_', '-'),
      'eqGraphic',
      '均衡器 · ' + eq.zh,
      'EQ · ' + eq.en,
      () => set({ effectsOn: true, parametric: false, eq: [...eq.gains] }),
      undefined,
      !p.parametric && eq.gains.every((gain, i) => gain === p.eq[i]) ? current : undefined
    )
  }
  for (const [id, key, step, min, max, zh, english] of [
    ['lyricLarger', 'fontSize', 2, 16, 52, '增大歌词字号', 'Larger lyrics'],
    ['lyricSmaller', 'fontSize', -2, 16, 52, '减小歌词字号', 'Smaller lyrics'],
    ['deskLarger', 'deskSize', 2, 16, 70, '增大桌面歌词字号', 'Larger desktop lyrics'],
    ['deskSmaller', 'deskSize', -2, 16, 70, '减小桌面歌词字号', 'Smaller desktop lyrics']
  ] as const) {
    const size = Math.max(min, Math.min(max, p[key] + step))
    add(
      id,
      key === 'deskSize' ? (step > 0 ? 'deskLarger' : 'deskSmaller') : step > 0 ? 'fontLarger' : 'fontSmaller',
      zh,
      english,
      () => set({ [key]: size }),
      size === p[key] ? unavailable : undefined,
      p[key] + ' → ' + size
    )
  }
  add('lyricReset', 'lyricReset', '重置歌词偏移', 'Reset lyric offset', () => set({ offset: 0 }))
  add('deskDual', 'deskDual', '切换桌面歌词单双行', 'Toggle two-line desktop lyrics', () =>
    set({ deskMode: p.deskMode === 'single' ? 'dual' : 'single' })
  )
  add(
    'loadCaption',
    'loadCaption',
    '加载主字幕',
    'Load primary subtitles',
    () => send({ type: 'subtitle', id: t.id }),
    video
  )
  add(
    'loadSecondary',
    'loadSecondary',
    '添加副字幕',
    'Load secondary subtitles',
    () => send({ type: 'subtitle', id: t.id, name: 'secondary' }),
    video
  )
  add(
    'embeddedCaptions',
    'embeddedCaptions',
    '读取内嵌字幕',
    'Read embedded subtitles',
    () => send({ type: 'subtitle', id: t.id, name: 'embedded' }),
    video || (t?.source ? unavailable : undefined)
  )
  for (const [id, action, zh, english] of [
    ['nextCaption', 'primary', '切换主字幕', 'Cycle primary subtitles'],
    ['nextSecondary', 'secondary', '切换副字幕', 'Cycle secondary subtitles']
  ] as const) {
    const labels = tools?.captionLabels ?? [],
      next = (tools?.[action] ?? -1) + 1
    add(
      id,
      id,
      zh,
      english,
      () => tool(action, next < labels.length ? next : -1),
      video || (!labels.length ? unavailable : undefined),
      labels[next] ?? tr('关闭', 'Off')
    )
  }
  add(
    'captionsOff',
    'captionsOff',
    '关闭主副字幕',
    'Hide both subtitles',
    () => {
      tool('primary', -1)
      tool('secondary', -1)
    },
    video
  )
  for (const [id, delta, zh, english] of [
    ['captionEarlier', 0.1, '字幕提前 0.1 秒', 'Subtitles earlier'],
    ['captionLater', -0.1, '字幕延后 0.1 秒', 'Subtitles later'],
    ['captionReset', 0, '重置字幕偏移', 'Reset subtitle offset']
  ] as const) {
    const value = delta ? Math.max(-30, Math.min(30, Number((p.subtitleOffset + delta).toFixed(2)))) : 0
    add(id, id, zh, english, () => set({ subtitleOffset: value }), video, value + ' s')
  }
  return list
}
