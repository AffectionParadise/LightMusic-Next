import { sleepTime, wallTime } from '../../../../core/sleepClock'
import { sourceName } from '../../../../shared/catalogue'
import type { SourceAccount } from '../../../../shared/sourceAccounts'
import { active, timestamp } from '../../../../shared/model'
import type { Shared } from '../../lib/appContract'
import type { IconName } from '../../ui/Controls'
import { speedControl } from '../settings/ToneControls'
import {
  matchCommands,
  numericArgument,
  parameterName,
  type parseQuery,
  type NumericParameter,
  type Searchable
} from './commandQuery'

import { extendedCommands } from './extendedCommands'
import { commandKey } from '../../../../shared/commandKeys'
export const modes = ['endAfterTrack', 'repeatOne', 'sequence', 'repeat', 'shuffle'] as const
export const modeLabels = ['播完暂停', '单曲循环', '顺序播放', '列表循环', '随机播放']
export const modeEnglish = ['Stop after track', 'Repeat one', 'Sequential', 'Repeat all', 'Shuffle']

export type PaletteContext = Shared & {
  accounts?: SourceAccount[]
  time: number
  position?: () => number
  total: number
  liked: boolean
  playPage: (lyrics: boolean) => void
  videoControls?: () => import('../video/Video').VideoControls | null
  restorePip?: () => void
  openQuality?: () => void
  selection?: () => import('../../ui/listControls').LibraryControls | undefined
  visit: (page: string, query?: string, kind?: string, source?: string) => void
}

export type Action = Searchable & {
  icon: IconName
  detail?: string
  shortcut?: string
  disabled?: string
  editing?: boolean
  run: () => void
}

export function playerCommands(
  ctx: PaletteContext,
  parsed: ReturnType<typeof parseQuery>,
  edit: (text: string) => void
): Action[] {
  const { s, en, time, total, send, set, open, visit, playPage, liked } = ctx
  const tr = (zh: string, english: string) => (en ? english : zh)
  const p = s.prefs
  const t = active(s)
  const noTrack = !t ? tr('请先播放歌曲', 'Play a track first') : undefined
  const noQueue = !s.queue.length ? tr('队列为空', 'Queue is empty') : undefined
  const noTools = noTrack || (!s.tools ? tr('播放工具不可用', 'Playback tools unavailable') : undefined)
  const volumeKey = t?.video && p.separateVideoVolume ? 'videoVolume' : 'volume'
  const speed = speedControl(ctx)
  const maxSpeed = speed.override ? 3 : 2
  const step = t?.video ? p.videoSeek : p.seekStep
  const volume = Math.round(p[volumeKey] * 100)
  const query = parsed.text
  const list: Action[] = []
  function add(
    id: string,
    icon: IconName,
    zh: string,
    english: string,
    aliases: string,
    run: () => void,
    extra: Pick<Action, 'detail' | 'shortcut' | 'disabled' | 'editing'> = {}
  ) {
    list.push({ id, icon, zh, en: english, aliases, run, ...extra })
  }

  if (parsed.id === 'search') return extendedCommands(ctx, parsed, edit)
  const playbackBlocked = noQueue && !s.lists[0]?.ids.length ? noQueue : undefined
  const redundant = s.playing ? /^(播放|play|bf)$/i : /^(暂停|pause|zt)$/i
  add(
    'toggle',
    s.playing ? 'pause' : 'play',
    s.playing ? '暂停' : '播放',
    s.playing ? 'Pause' : 'Play',
    '播放 暂停 play pause bf zt',
    () => send({ type: 'toggle' }),
    {
      shortcut: p.keyToggle,
      detail: t?.title,
      disabled:
        playbackBlocked ||
        (!parsed.id && redundant.test(query)
          ? s.playing
            ? tr('正在播放', 'Already playing')
            : tr('已暂停', 'Already paused')
          : undefined)
    }
  )
  add('next', 'next', '下一首', 'Next track', '下一曲 xyq xys', () => send({ type: 'next' }), {
    shortcut: p.keyNext,
    disabled: noQueue
  })
  add(
    'previous',
    'previous',
    '上一首',
    'Previous track',
    '上一曲 syq sys prev',
    () => send({ type: 'previous' }),
    { shortcut: p.keyPrev, disabled: noQueue }
  )
  add(
    'find',
    'queueSearch',
    '在队列中选歌',
    'Find in queue',
    '队列 dl queue 切歌 qg',
    () => edit(parameterName('queue', en) + ' '),
    { detail: String(s.queue.length), disabled: noQueue, editing: true }
  )
  add('search', 'search', '搜索歌曲', 'Search music', '搜歌 ss sou', () => visit('search'), {
    detail: tr('搜索 歌名', 'search title')
  })
  add(
    'like',
    liked ? 'favorited' : 'favorite',
    liked ? '取消收藏' : '收藏当前歌曲',
    liked ? 'Unlike' : 'Like track',
    '喜欢 like sc love',
    () => t && send({ type: 'like', ids: [t.id] }),
    { disabled: noTrack }
  )
  add(
    'mute',
    p.mute ? 'unmute' : 'mute',
    p.mute ? '取消静音' : '静音',
    p.mute ? 'Unmute' : 'Mute',
    'jy',
    () => set({ mute: !p.mute }),
    { shortcut: p.keyMute }
  )
  const seek = (value: number) =>
    send({ type: 'seek', session: s.session, time: Math.max(0, Math.min(total, value)) })
  const noSeek = noTrack || (!total ? tr('时长未知', 'Duration unknown') : undefined)
  function numberCommand(
    id: NumericParameter,
    icon: IconName,
    zh: string,
    english: string,
    aliases: string,
    example: string,
    apply: (value: number) => void,
    disabled?: string,
    defaultAction?: () => void,
    shortcut?: string
  ) {
    const name = parameterName(id, en)
    const detail = name + ' ' + example
    if (parsed.id !== id) {
      add(id, icon, zh, english, aliases, defaultAction ?? (() => edit(name + ' ')), {
        detail,
        disabled,
        shortcut,
        editing: !defaultAction
      })
      return
    }
    const value = numericArgument(id, query, maxSpeed, volume)
    const invalid = value === undefined || (id === 'seek' && value > total)
    const target = invalid
      ? ''
      : '  →  ' +
        (id === 'volume'
          ? value + '%'
          : id === 'speed'
            ? value + '×'
            : id === 'sleep'
              ? value
                ? value + tr(' 分钟', ' min')
                : tr('取消', 'Off')
              : id === 'pitch'
                ? String(value)
                : id === 'offset'
                  ? value + ' s'
                  : timestamp(value))
    add(
      id,
      icon,
      zh + target,
      english + target,
      '',
      () => {
        if (!invalid) apply(value)
      },
      {
        disabled: disabled || (invalid ? tr('示例 · ', 'Try · ') + detail : undefined)
      }
    )
  }
  const vol = ' · ' + volume + '%'
  numberCommand('volume', 'volume', '音量' + vol, 'Volume' + vol, 'vol yl 音量调节', '35', (v) =>
    set({ [volumeKey]: v / 100, mute: false })
  )
  numberCommand(
    'speed',
    'speed',
    '播放速度 · ' + speed.value + '×',
    'Speed · ' + speed.value + '×',
    '倍速 bs rate',
    '1.25',
    speed.change
  )
  numberCommand(
    'seek',
    'cueSeek',
    '跳转到指定时间',
    'Seek to time',
    '进度 定位 jd',
    timestamp(Math.min(total, 80)),
    seek,
    noSeek
  )
  numberCommand(
    'forward',
    'skipAhead',
    '快进',
    'Forward',
    'kj ff',
    String(step),
    (v) => seek((ctx.position?.() ?? time) + v),
    noSeek,
    () => seek((ctx.position?.() ?? time) + step),
    p.keyForward
  )
  numberCommand(
    'rewind',
    'skipBack',
    '快退',
    'Rewind',
    '后退 kt rw',
    String(step),
    (v) => seek((ctx.position?.() ?? time) - v),
    noSeek,
    () => seek((ctx.position?.() ?? time) - step),
    p.keyRewind
  )
  numberCommand('pitch', 'trackPitch', '变调', 'Pitch', '音调 半音', '2', (v) => set({ pitch: v }))
  numberCommand('offset', 'lyricTiming', '歌词偏移', 'Lyric offset', '延迟 校准', '0.5', (v) =>
    set({ offset: v })
  )
  const sleep = (value: number) =>
    send({ type: 'playbackTools', session: s.session, action: 'sleep', value, sleep: { id: s.tools?.sleepId ?? 0 } })
  if (parsed.id === 'sleep') {
    const schedule = /^--(tracks|at|at-end|finish)\s+(\S+)$/i.exec(query)
    if (schedule) {
      const mode = schedule[1].toLowerCase(),
        raw = schedule[2]
      const at = mode.startsWith('at')
      const value = at
        ? wallTime(raw)
        : /^\d+$/.test(raw) && +raw <= (mode === 'tracks' ? 99 : 1440)
          ? +raw
          : undefined
      const title = at && value ? sleepTime(value, en) : raw + (mode === 'tracks' ? tr(' 首', ' tracks') : at ? '' : tr(' 分钟', ' minutes'))
      add(
        'sleep',
        'sleep',
        '定时停止 · ' + title,
        'Sleep timer · ' + title,
        '',
        () => {
          if (value)
            send({ type: 'playbackTools', session: s.session, action: 'sleep', value, label: mode,
              sleep: { id: s.tools?.sleepId ?? 0 } })
        },
        {
          disabled: noTools || (s.tools?.live && mode !== 'at'
            ? tr('直播请按时间暂停', 'Use a time limit for live streams')
            : !value ? tr('检查数量或时间', 'Check count or time') : undefined),
          detail: mode === 'finish' || mode === 'at-end' ? tr('播完本曲', 'Finish track') : undefined
        }
      )
      return list.filter((item) => item.id === 'sleep')
    }
  }
  numberCommand('sleep', 'sleep', '定时停止', 'Sleep timer', '定时关闭 ds', '30', sleep, noTools)
  if (parsed.id) {
    const found = list.filter((item) => item.id === parsed.id)
    return found.length ? found : extendedCommands(ctx, parsed, edit)
  }
  const unavailable = tr('当前不可用', 'Unavailable')
  add('cancelTimer', 'cancelTimer', '取消定时', 'Cancel sleep timer', '关闭定时', () => sleep(0), {
    disabled: s.tools?.timer || s.tools?.remainingTracks ? undefined : unavailable
  })
  add('stop', 'stopPlayback', '停止播放', 'Stop playback', 'tz', () => send({ type: 'stop' }), {
    disabled: t?.video ? unavailable : noTrack
  })
  modes.forEach((icon, i) =>
    add(
      icon,
      icon,
      modeLabels[i],
      modeEnglish[i],
      '播放模式 mode ' + ['bwtz', 'dqxh', 'sxbf', 'lbxh', 'sjbf'][i],
      () => set({ mode: 100 + i }),
      { detail: p.mode === 100 + i ? tr('当前模式', 'Current mode') : undefined }
    )
  )

  add('player', 'expandCover', '打开播放页', 'Now playing', '封面 bfy cover', () => playPage(false), {
    disabled: noTrack
  })
  add('lyrics', 'lyricsView', '查看歌词', 'Show lyrics', 'gc', () => playPage(true), {
    disabled: noTrack
  })
  add(
    'desktop',
    'desktop',
    s.desktop ? '关闭桌面歌词' : '开启桌面歌词',
    s.desktop ? 'Hide desktop lyrics' : 'Show desktop lyrics',
    'zmgc',
    () => send({ type: 'desktop' }),
    { shortcut: p.keyDesktop }
  )
  add('mini', 'mini', '迷你模式', 'Mini player', 'mn', () => send({ type: 'mini' }), {
    shortcut: p.keyMini
  })
  add(
    'island',
    'musicIsland',
    s.island ? '关闭音乐岛' : '开启音乐岛',
    s.island ? 'Hide Music Island' : 'Show Music Island',
    'yyd',
    () => send({ type: 'island' })
  )
  add(
    'findIsland',
    'findIsland',
    '找回音乐岛',
    'Move Music Island to this display',
    '找回 移回 窗口不见了 音乐岛 zhyyd find missing island window',
    () => send({ type: 'islandPosition', action: 'find' })
  )
  add('queuePanel', 'queue', '打开播放队列', 'Open play queue', 'bfdl', () => open('queue'))
  add(
    'info',
    t?.video ? 'videoInfo' : 'songInfo',
    '当前曲目信息',
    'Track details',
    '歌曲信息 属性 tags',
    () => open('info'),
    { disabled: noTrack }
  )
  add('sourceChoice', 'sourceSwitch', '手动换源', 'Switch source', '音源 hy', () => open('sourceChoice'), {
    disabled: t?.source ? undefined : unavailable
  })
  add(
    'playbackTools',
    'playbackTools',
    '播放工具',
    'Playback tools',
    '循环 书签 ab',
    () => open('playbackTools'),
    { disabled: noTools }
  )
  add('effects', 'effects', '音效', 'Audio effects', '均衡器 eq yx 音调', () => open('effects'))
  add('spectrum', 'spectrum', '频谱设置', 'Spectrum settings', 'pp', () => open('spectrum'))
  add('theme', 'palette', '主题与配色', 'Themes', '外观 ztps color', () => open('theme'))
  add('settings', 'settings', '设置', 'Settings', '偏好设置 sz preferences', () => open('settings'))
  add('local', 'local', '本地音乐', 'Local music', '曲库 library bd', () => visit('local'))
  add('liked', 'likedLibrary', '我的收藏', 'Favorites', '喜欢的歌 wdsc', () => visit('liked'))
  add('history', 'history', '播放历史', 'History', '最近播放 ls', () => visit('history'))
  add('downloads', 'downloads', '下载管理', 'Downloads', 'xz', () => visit('downloads'))
  add('discover', 'hall', '推荐', 'Discover', '推荐歌曲 tj', () => visit('discover'), {
    disabled: p.recommendTabEnabled ? undefined : unavailable
  })
  add('files', 'file', '添加歌曲文件', 'Add files', '导入歌曲 import', () => send({ type: 'files' }))
  add('folder', 'addFolder', '添加文件夹', 'Add folder', '导入目录 import', () => send({ type: 'folder' }))
  add('podcast', 'podcast', '播客订阅', 'Podcasts', 'bk', () => open('podcast'))
  add('homeLibrary', 'homeLibrary', '家庭媒体库', 'Home library', '家庭音乐', () => open('homeLibrary'))
  add('musicAccounts', 'users', '音源账号', 'Music accounts', '登录 扫码 退出 sign in', () => open('settings:sources'))
  add('donate', 'donate', '捐赠', 'Donate', '赞助 支持作者 打赏 咖啡 微信 支付宝 jz support coffee', () => open('donate'))
  for (const a of ctx.accounts ?? []) {
    if (a.phase !== 'active') continue
    const name = sourceName(a.source)
    add('personal-' + a.source, 'users', name + ' · 打开个人页', name + ' · My music', a.source + ' 账号', () => visit('account', String(a.revision), 'browse', a.source))
    if (a.sync) add('sync-' + a.source, 'users', name + ' · 预览收藏同步', name + ' · Preview sync', a.source + ' 云端喜欢', () => visit('account', String(a.revision), 'sync', a.source))
  }
  list.push(...extendedCommands(ctx, parsed, edit))
  for (const item of list) item.shortcut = commandKey(p, item.id, s.windowing?.platform === 'darwin')
  return matchCommands(list, query)
}
