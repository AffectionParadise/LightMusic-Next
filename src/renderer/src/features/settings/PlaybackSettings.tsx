import { Icon } from '../../ui/Controls'
import type { ReactNode } from 'react'
import { AudioLines, ChevronRight, Headphones, RadioTower } from 'lucide-react'
import { active, type State, type Prefs } from '../../../../shared/model'
import { mixPlan, playbackGain } from '../../../../core/playbackControl'
import { transitionGains } from '../../../../core/transition'
import { SegmentSetting } from '../../ui/Controls'
import { SettingExplanation } from './SettingExplanation'
import type { SectionRequest, SettingSection, SettingsTab } from './SettingsPanel'
import './playback.css'

type Controls = {
  s: State
  en: boolean
  go: (tab: SettingsTab, target?: SectionRequest) => void
  set: (patch: Partial<Prefs>) => void
  check: (key: keyof Prefs, label: string) => ReactNode
  range: (key: keyof Prefs, label: string, min: number, max: number, step?: number) => ReactNode
  segmented: (key: keyof Prefs, label: string, options: string[][]) => ReactNode
}

function OutputSummary({ s, en, go }: Pick<Controls, 's' | 'en' | 'go'>) {
  const cn = (zh: string, english: string) => (en ? english : zh)
  const p = s.prefs
  const fallback = s.outputFallback || s.deviceMissing
  const mode =
    fallback || p.output === 'browser'
      ? cn('系统共享', 'System shared')
      : p.output === 'exclusive'
        ? cn('WASAPI 独占', 'WASAPI exclusive')
        : cn('WASAPI 共享', 'WASAPI shared')
  return (
    <div className="playback-route">
      <Headphones size={22} aria-hidden />
      <div>
        <strong>{mode}</strong>
        <small>
          {fallback
            ? cn('所选设备不可用，暂用默认输出', 'Selected device unavailable, using default output')
            : s.outputInfo || cn('设备、采样率与输出模式', 'Device, sample rate and output mode')}
        </small>
      </div>
      <button className="pill" onClick={() => go('output')}>
        {cn('音频输出', 'Audio output')}
        <ChevronRight size={14} aria-hidden />
      </button>
      <button className="pill" onClick={() => go('engine')}>
        <Icon name="engineSettings" size={15} />
        {cn('引擎诊断', 'Diagnostics')}
      </button>
    </div>
  )
}

function BlendPreview({ s, en }: Pick<Controls, 's' | 'en'>) {
  const cn = (zh: string, english: string) => (en ? english : zh)
  const p = s.prefs
  const current = active(s)
  const next = s.next ? s.tracks[s.next] : undefined
  const bpm = s.tools?.notes.measurement?.bpm ?? current?.bpm
  const { seconds, bars } = mixPlan(p, bpm, next?.bpm)
  const power = p.crossfadeCurve === 'power'
  const curves = Array.from({ length: 41 }, (_, i) => transitionGains(i / 40, power))
  const unavailable =
    current?.video ||
    next?.video ||
    next?.missing ||
    s.tools?.b != null ||
    s.tools?.stopAt != null ||
    s.tools?.notes.speed ||
    s.mePlayback
  return (
    <div className="blend-preview">
      <svg viewBox="0 0 240 52" preserveAspectRatio="none" aria-hidden>
        <path className="blend-grid" d="M0 26H240 M60 2V50 M120 2V50 M180 2V50" />
        {[0, 1].map((n) => (
          <polyline key={n} points={curves.map((pair, i) => i * 6 + ',' + (49 - pair[n] * 46)).join(' ')} />
        ))}
      </svg>
      <div>
        <strong>
          {bars
            ? cn(bars + ' 小节', bars + (bars === 1 ? ' bar' : ' bars'))
            : cn('固定时长', 'Fixed length')}
          {' · '}
          {+seconds.toFixed(2)} s
        </strong>
        <small>
          {unavailable
            ? cn('当前播放条件不支持重叠', 'Overlap unavailable for this playback')
            : bars
              ? Math.round(bpm!) + ' → ' + Math.round(next!.bpm!) + ' BPM'
              : p.adaptiveMix
                ? cn(
                    '缺少节奏数据或时长不足，使用固定时长',
                    'Fixed length when tempo or time is insufficient'
                  )
                : cn('曲目过短或缓冲不足时缩短衔接', 'Short tracks or limited buffers reduce the overlap')}
        </small>
      </div>
    </div>
  )
}

function GainStatus({ s, en }: Pick<Controls, 's' | 'en'>) {
  const { db, source } = playbackGain(s.prefs, active(s), s.tools?.notes)
  const labels: Record<string, string[]> = {
    albumTarget: ['专辑手动目标', 'Custom album target'],
    trackTarget: ['本曲手动目标', 'Custom track target'],
    measured: ['本曲响度分析', 'Measured loudness'],
    track: ['单曲标签', 'Track tag'],
    album: ['专辑标签', 'Album tag'],
    missing: ['暂无可用增益数据，保持原音量', 'No gain data, original level'],
    off: ['音效处理已关闭', 'Audio effects bypassed']
  }
  if (source === 'off' && !s.prefs.replay) return null
  return (
    <p className="playback-gain">
      <AudioLines size={15} aria-hidden />
      {labels[source][en ? 1 : 0]}
      <b>
        {db > 0 ? '+' : ''}
        {db.toFixed(1)} dB
      </b>
    </p>
  )
}

export function playbackSections({
  s,
  en,
  set,
  check,
  range,
  segmented,
  go
}: Controls): SettingSection[] {
  const p = s.prefs
  const cn = (zh: string, english: string) => (en ? english : zh)
  const gainLabel = cn('响度平衡', 'Normalize volume')
  return [
    {
      title: cn('输出与衔接', 'Transitions'),
      keywords:
        '音频输出 播放引擎 设备 提前准备下一曲 在线预读 preload 过渡动画 卡片描边 屏幕圆环 交叉淡化时长 淡化曲线 按节奏调整衔接时长 无缝播放 自动混音 智能混音 BPM Automix gapless crossfade fade curve ring transition audio output engine',
      body: (
        <>
          <OutputSummary s={s} en={en} go={go} />
          {segmented('transition', cn('歌曲衔接', 'Track transition'), [
            ['normal', cn('普通', 'Normal')],
            ['gapless', cn('无缝', 'Gapless')],
            ['crossfade', cn('交叉淡化', 'Crossfade')]
          ])}
          {p.transition === 'normal' && (
            <>
              {check('preload', cn('预加载下一首', 'Preload next track'))}
              {range('fade', cn('曲首曲尾淡化 ms', 'Fade duration ms'), 0, 5000, 100)}
            </>
          )}
          {range('preloadSeconds', cn('提前准备下一曲（秒）', 'Prepare next track (s)'), 5, 90)}
          {p.transition === 'gapless' && (
            <p>
              {cn(
                '自动预读下一首。直播、视频和预读失败时使用普通切歌。',
                'Prepares the next track. Live streams, video and failed preloads use normal transitions.'
              )}
            </p>
          )}
          {p.transition === 'crossfade' && (
            <>
              <BlendPreview s={s} en={en} />
              {range('crossfadeSeconds', cn('交叉淡化时长（秒）', 'Crossfade (s)'), 1, 12)}
              {segmented('crossfadeCurve', cn('淡化曲线', 'Fade curve'), [
                ['power', cn('等功率', 'Equal power')],
                ['linear', cn('等增益', 'Equal gain')]
              ])}
              {check('adaptiveMix', cn('按节奏调整衔接时长', 'Adapt overlap to tempo'))}
              {check('mixRing', cn('过渡动画 · 屏幕圆环', 'Transition ring'))}
              {check('mixCard', cn('过渡动画 · 歌曲卡片描边', 'Highlight track card'))}
              {(p.mixCard || p.mixRing) && (
                <p>
                  {cn(
                    '实际重叠满 5 秒时显示，按任意键隐藏。减少控件动效时不显示。',
                    'Shown for overlaps of at least 5 s unless feedback motion is reduced. Press any key to dismiss.'
                  )}
                </p>
              )}
            </>
          )}
        </>
      )
    },
    {
      title: cn('声音与解码', 'Sound'),
      keywords:
        '响度上限 专辑 单曲 LUFS 智能平衡 ReplayGain 解码 转码 平滑 暂停淡出 恢复淡入 停止淡出 音效 fade stop pause resume decode transcode',
      body: (
        <>
          <SettingExplanation pref="replay" title={gainLabel} en={en}>
            <SegmentSetting
              title={gainLabel}
              value={!p.replay ? 'off' : p.smartGain ? 'smart' : p.albumGain ? 'album' : 'track'}
              options={[
                ['off', cn('关闭', 'Off')],
                ['smart', cn('智能', 'Smart')],
                ['track', cn('单曲', 'Track')],
                ['album', cn('专辑', 'Album')]
              ]}
              change={(mode) =>
                set({
                  replay: mode !== 'off',
                  smartGain: mode === 'smart',
                  albumGain: mode === 'album' || (mode !== 'track' && p.albumGain)
                })
              }
            />
          </SettingExplanation>
          <GainStatus s={s} en={en} />
          {p.replay &&
            p.smartGain &&
            range('smartTarget', cn('响度上限（LUFS）', 'Loudness ceiling (LUFS)'), -23, -10)}
          {p.replay && p.smartGain && (
            <p>
              {cn(
                '优先使用「播放工具 → 播放偏好」中的本曲响度分析，其次读取单曲增益标签。只降低过响的曲目。',
                'Uses analysis from Playback tools, then the track gain tag. Only attenuates loud tracks.'
              )}
            </p>
          )}
          {check('smoothPause', cn('平滑播放与暂停', 'Smooth play and pause'))}
          {p.smoothPause && (
            <>
              {range('pauseFadeMs', cn('暂停淡出（毫秒）', 'Pause fade-out (ms)'), 20, 1000, 5)}
              {range('resumeFadeMs', cn('恢复淡入（毫秒）', 'Resume fade-in (ms)'), 20, 1000, 5)}
              {p.output !== 'browser' && (
                <p>
                  {cn(
                    '暂停和恢复淡化仅用于系统共享输出。',
                    'Pause and resume fades require system shared output.'
                  )}
                </p>
              )}
            </>
          )}
          {check('fadeStop', cn('停止播放时淡出', 'Fade on stop'))}
          {p.fadeStop && range('stopFadeMs', cn('停止淡出（毫秒）', 'Stop fade-out (ms)'), 50, 2000, 10)}
          {check(
            'transcodeFallback',
            cn('本地音频解码失败时自动转码', 'Transcode on local decode failure')
          )}
          {check('keepEffects', cn('切歌时保留音效参数', 'Keep effects between songs'))}
        </>
      )
    },
    {
      title: cn('播放队列', 'Queue'),
      keywords: '双击 随机播放 一轮不重复 入队 歌曲 顺序 队列 跳过失败 queue add next shuffle',
      body: (
        <>
          {segmented('queuePlacement', cn('默认入队位置', 'Add to queue'), [
            ['append', cn('队尾', 'End')],
            ['insert', cn('下一首', 'Play next')]
          ])}
          {segmented('doubleClick', cn('双击歌曲时', 'Double-click a track'), [
            ['source', cn('跟随来源列表', 'Follow source')],
            ['replace', cn('替换队列', 'Replace queue')],
            ['next', cn('插入下一首并播放', 'Insert next and play')],
            ['append', cn('追加到队尾并播放', 'Append and play')]
          ])}
          {check(
            'shuffleRoundNoRepeat',
            cn('随机播放时一轮不重复', 'Play each entry once per shuffle round')
          )}
          <button className="playback-jump" onClick={() => go('sources', { pref: 'skipFailed' })}>
            <RadioTower size={16} aria-hidden />
            {cn('音源设置', 'Source settings')}
            <small>
              {p.skipFailed
                ? cn('连续跳过上限 ', 'Skip limit ') + p.skipLimit
                : cn('失败时停止', 'Stop on failure')}
            </small>
            <ChevronRight size={16} aria-hidden />
          </button>
        </>
      )
    },
    {
      title: cn('播放行为', 'Behavior'),
      keywords: '播放控制 启动 进度 休眠 麦克风 语音 快进 剩余时间 sleep microphone resume seek',
      body: (
        <>
          {check('autoResume', cn('启动时自动继续播放', 'Resume playback at startup'))}
          {check('savePosition', cn('记住播放进度', 'Remember position'))}
          {check('preventDisplaySleep', cn('播放时保持屏幕常亮', 'Keep display awake during playback'))}
          {p.preventDisplaySleep && (
            <p role="status">
              {s.displayAwake
                ? cn('已阻止显示器休眠', 'Display sleep inhibited')
                : s.playing
                  ? cn('当前未阻止休眠', 'Display sleep not inhibited')
                  : cn('播放时生效，暂停或停止后释放。', 'Released while paused or stopped.')}
            </p>
          )}
          {s.nativeOutput &&
            check('voiceInputPause', cn('麦克风被占用时暂停播放', 'Pause while microphone is in use'))}
          {s.nativeOutput && p.voiceInputPause && (
            <p role="status">
              {s.voiceStatus === 'unavailable'
                ? cn(
                    'Windows 未提供占用状态，请手动控制播放。',
                    'No microphone status from Windows. Control playback manually.'
                  )
                : s.voiceStatus === 'paused'
                  ? cn('已暂停。麦克风空闲后自动恢复。', 'Paused until the microphone is idle.')
                  : cn(
                      '仅读取 Windows 占用状态，不录音。主动恢复播放将忽略本次占用。',
                      'Checks Windows usage status only. No recording. Resume manually to ignore this use.'
                    )}
            </p>
          )}
          {range('seekStep', cn('快进步长（秒）', 'Seek step (s)'), 1, 60)}
          {check('remaining', cn('显示歌曲剩余时间', 'Show time left in song'))}
        </>
      )
    }
  ]
}
