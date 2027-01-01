import { numberChoice } from './numberChoice'
import { type Controls, AutoMixPanel, BlendPreview } from './AutoMixPanel'
import { Headphones, ChevronRight, AudioLines } from 'lucide-react'
import { NavigationRow } from '../../ui/NavigationRow'
import { Icon, SegmentSetting } from '../../ui/Controls'
import { playbackGain } from '../../../../core/playbackControl'
import { autoMixCueSeconds, crossfadeCueSeconds, useOverlapCue } from '../../../../core/transition'
import { active } from '../../../../shared/model'
import { outputPresentation } from '../../../../shared/streamFormat'
import { useMotion } from '../../lib/useMotion'
import { useSyncExternalStore } from 'react'
import { gainMeter } from '../../audio/gainMeter'
import { Reveal } from '../../ui/Disclosure'
import type { SettingSection } from './SettingsPanel'
import { SettingExplanation } from './SettingExplanation'
import './playback.css'

function MixCueNote({ s, en }: Pick<Controls, 's' | 'en'>) {
  const p = s.prefs
  const { feedback } = useMotion(p)
  // 先按设置上限排除一定不会显示的情形，实际重叠仍由音频引擎按曲长和缓冲决定。
  const possible = useOverlapCue(p.transition, p.crossfadeSeconds)
  const short = p.transition === 'crossfade' && !possible
  const cn = (zh: string, english: string) => en ? english : zh
  const notes = []
  if (feedback) notes.push(cn(
    '当前已减少动画，暂不显示过渡动画。可在「动画与性能」检查减少动画和控件反馈设置。',
    'Transition animations are paused. Check reduced motion and control feedback in Motion & performance.'
  ))
  if (short) notes.push(cn(
    `交叉淡化时长低于 ${crossfadeCueSeconds} 秒，无法显示过渡动画。请先调到 ${crossfadeCueSeconds} 秒或以上。`,
    `The crossfade is too short for animations. Set the duration to at least ${crossfadeCueSeconds} s.`
  ))
  if (!notes.length) {
    notes.push(p.transition === 'automix' ? cn(
      `动画跟随混音进度。衔接不足 ${autoMixCueSeconds} 秒或无缝切换时，下一首开始播放后显示 ${autoMixCueSeconds} 秒。`,
      `The animation follows AutoMix. For gapless changes or overlaps under ${autoMixCueSeconds} s, it appears for ${autoMixCueSeconds} s when the next track starts.`
    ) : cn(
      `两曲准备好重叠播放至少 ${crossfadeCueSeconds} 秒时显示。按节奏调整后，实际重叠可能更短。`,
      `Both tracks must be ready for at least ${crossfadeCueSeconds} s of overlap. Tempo adjustment can shorten it.`
    ))
    notes.push(cn('手动切歌时不显示。按任意键隐藏。', 'Manual skips show no animation. Press any key to dismiss.'))
  }
  return <p role="status">{notes.join(en ? ' ' : '')}</p>
}

function OutputSummary({ s, en, go }: Pick<Controls, 's' | 'en' | 'go'>) {
  const cn = (zh: string, english: string) => (en ? english : zh)
  const { mode, warning, provider, info } = outputPresentation(s, en)
  return (
    <div className="playback-route">
      <Headphones size={22} aria-hidden />
      <div>
        <strong>{mode}</strong>
        <small>{[provider, warning, info].filter(Boolean).join(' ') ||
          cn('设备、采样率与输出模式', 'Device, sample rate and output mode')}</small>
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

function GainStatus({ s, en }: Pick<Controls, 's' | 'en'>) {
  const base = playbackGain(s.prefs, active(s), s.tools?.notes)
  const estimate = useSyncExternalStore(gainMeter.subscribe,gainMeter.get)
  const smart = base.source==='missing' && s.prefs.smartGain && active(s)
  const db = smart && estimate ? estimate.db : base.db
  const source = smart ? estimate ? 'live' : 'pending' : base.source
  const labels: Record<string, string[]> = {
    albumTarget: ['专辑手动目标', 'Custom album target'],
    trackTarget: ['本曲手动目标', 'Custom track target'],
    measured: ['本曲响度分析', 'Measured loudness'],
    albumAnalysis: ['专辑响度分析','Measured album'],
    pending: ['暂无读数，保持原音量','No reading yet, original level'],
    live: ['实时估计 · 有效 ' + estimate?.seconds + ' 秒','Live estimate · ' + estimate?.seconds + ' s of audio'],
    track: ['单曲标签', 'Track tag'],
    album: ['专辑标签', 'Album tag'],
    missing: ['暂无可用增益数据，保持原音量', 'No gain data, original level'],
    off: ['音效处理已关闭', 'Audio effects bypassed']
  }
  return (
    <Reveal>
      {(source !== 'off' || s.prefs.replay) && (
        <p className="playback-gain">
          <AudioLines size={15} aria-hidden />
          {labels[source][en ? 1 : 0]}
          <b>
            {db > 0 ? '+' : ''}
            {db.toFixed(1)} dB
          </b>
        </p>
      )}
    </Reveal>
  )
}

export function playbackSections({ s, en, set, check, range, segmented, go }: Controls): SettingSection[] {
  const p = s.prefs
  const cn = (zh: string, english: string) => (en ? english : zh)
  const gainLabel = cn('响度平衡', 'Normalize volume')
  return [
    {
      title: cn('输出与衔接', 'Transitions'),
      keywords:
        '音频输出 播放引擎 设备 提前准备下一曲 在线预读 preload 过渡动画 卡片描边 屏幕圆环 交叉淡化时长 淡化曲线 按节奏调整衔接时长 无缝播放 自动混音 智能混音 交接 低频 调性 变速 对拍 副歌 混响 小节 前奏 人声 模型 Beat This S-KEY MDX-Net tempo model vocal bass DJ BPM Automix gapless crossfade fade curve ring transition audio output engine',
      body: (
        <>
          <OutputSummary s={s} en={en} go={go} />
          {segmented('transition', cn('歌曲衔接', 'Track transition'), [
            ['normal', cn('普通', 'Normal')],
            ['gapless', cn('无缝', 'Gapless')],
            ['crossfade', cn('交叉淡化', 'Crossfade')],
            ['automix', cn('智能混音', 'AutoMix')]
          ])}
          <Reveal>
            {p.transition === 'normal' && (
              <>
                {check('preload', cn('预加载下一首', 'Preload next track'))}
                {range('fade', cn('曲首曲尾淡化 ms', 'Fade duration ms'), 0, 5000, 100)}
              </>
            )}
          </Reveal>
          {range('preloadSeconds', cn('提前准备下一曲（秒）', 'Prepare next track (s)'), 5, 90)}
          <Reveal>
            {p.transition === 'gapless' && (
              <p>
                {cn(
                  '自动预读下一首。直播、视频和预读失败时使用普通切歌。',
                  'Prepares the next track. Live streams, video and failed preloads use normal transitions.'
                )}
              </p>
            )}
          </Reveal>
          <Reveal>
            {p.transition === 'automix' && <AutoMixPanel {...{ s, en, segmented, check, range, set }} />}
          </Reveal>
          <Reveal>
            {p.transition === 'crossfade' && (
              <>
                <BlendPreview s={s} en={en} />
                {range('crossfadeSeconds', cn('交叉淡化时长（秒）', 'Crossfade (s)'), 1, 12)}
                {segmented('crossfadeCurve', cn('淡化曲线', 'Fade curve'), [
                  ['power', cn('等功率', 'Equal power')],
                  ['linear', cn('等增益', 'Equal gain')]
                ])}
                {check('adaptiveMix', cn('按节奏调整衔接时长', 'Adapt overlap to tempo'))}
              </>
            )}
          </Reveal>
          <Reveal>
            {['crossfade', 'automix'].includes(p.transition) && (
              <>
                <div className="mix-choices">
                  {check('mixRing', cn('过渡动画 · 屏幕圆环', 'Transition ring'))}
                  {check('mixCard', cn('过渡动画 · 歌曲卡片描边', 'Highlight track card'))}
                </div>
                <Reveal>
                  {(p.mixCard || p.mixRing) && <MixCueNote s={s} en={en} />}
                </Reveal>
              </>
            )}
          </Reveal>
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
          <Reveal>
            {p.replay &&
              p.smartGain &&
              range('smartTarget', cn('响度上限（LUFS）', 'Loudness ceiling (LUFS)'), -23, -10)}
          </Reveal>
          <Reveal>
            {p.replay && p.smartGain && (
              <p>
                {cn(
                  '优先使用本曲分析，其次读取单曲和专辑增益标签，再参考专辑分析。都没有时按有效播放时间分段估计，跳转后重新计算。只降低过响的曲目。',
                  'Uses track analysis, track or album tags, then album analysis. Otherwise estimates during playback and restarts on seek. Only turns loud tracks down.'
                )}
              </p>
            )}
          </Reveal>
          {check('smoothPause', cn('平滑播放与暂停', 'Smooth play and pause'))}
          <Reveal>
            {p.smoothPause && (
              <>
                {range('pauseFadeMs', cn('暂停淡出（毫秒）', 'Pause fade-out (ms)'), 20, 1000, 5)}
                {range('resumeFadeMs', cn('恢复淡入（毫秒）', 'Resume fade-in (ms)'), 20, 1000, 5)}
                <Reveal>
                  {p.output !== 'browser' && (
                    <p>
                      {cn(
                        '暂停和恢复淡化仅用于系统共享输出。',
                        'Pause and resume fades require system shared output.'
                      )}
                    </p>
                  )}
                </Reveal>
              </>
            )}
          </Reveal>
          {check('fadeStop', cn('停止播放时淡出', 'Fade on stop'))}
          <Reveal>{p.fadeStop && range('stopFadeMs', cn('停止淡出（毫秒）', 'Stop fade-out (ms)'), 50, 2000, 10)}</Reveal>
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
          {check('filteredQueue',cn('筛选后点歌只播放结果','Only queue filtered results on track click'))}
          {segmented('clickView',cn('点歌后进入','After choosing a song'),[
            ['stay',cn('留在当前页','Stay')],['player',cn('播放页','Player')],['covers',cn('封面选歌','Covers')]
          ])}
          {segmented('queueInitialTab', cn('队列初始标签', 'Initial queue tab'), [
            ['auto', cn('自动', 'Auto')], ['all', cn('全部', 'All')], ['plan', cn('接下来', 'Up next')], ['played', cn('已播', 'Played')]
          ])}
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
          <NavigationRow
            className="playback-jump"
            icon="sourceSettings"
            label={cn('音源设置', 'Source settings')}
            onClick={() => go('sources', { pref: 'skipFailed', focus: true })}
            detail={
              p.skipFailed
                ? cn('连续跳过上限 ', 'Skip limit ') + p.skipLimit
                : cn('失败时停止', 'Stop on failure')
            }
          />
        </>
      )
    },
    {
      title: cn('播放行为', 'Behavior'),
      keywords: '播放控制 启动 进度 休眠 麦克风 语音 快进 剩余时间 sleep microphone resume seek',
      entries: [
        { label: cn('记住多长的节目', 'Minimum length to resume'), pref: 'longMediaMinutes',
          aliases: '长音频 长节目续播 播客 续播门槛 podcast audiobook long media' },
        { label: cn('每次调节音量（百分点）', 'Volume step (percentage points)'), pref: 'volumeStepPercent',
          aliases: '音量步长 滚轮调音 volume increment wheel' }
      ],
      body: (
        <>
          {segmented('previousBehavior', cn('上一首按键行为', 'Previous button'), [
            ['previous', cn('始终上一首', 'Previous track')], ['restart', cn('超过 3 秒先重播', 'Restart after 3 s')]
          ])}
          {check('autoResume', cn('启动时自动继续播放', 'Resume playback at startup'))}
          {check('savePosition', cn('记住播放进度', 'Remember position'))}
          {check('rememberLongMedia', cn('记住长节目进度', 'Remember long media'))}
          {numberChoice(en, 'longMediaMinutes', cn('记住多长的节目', 'Minimum length to resume'), p.longMediaMinutes,
            [5, 10, 20, 30, 60], n => n + cn(' 分钟', ' min'), longMediaMinutes => set({ longMediaMinutes }), !p.rememberLongMedia)}
          {numberChoice(en, 'resumeRewindSeconds', cn('续播时回听', 'Rewind on resume'), p.resumeRewindSeconds,
            [0, 3, 5, 10, 15], n => n ? n + cn(' 秒', ' s') : cn('不回听', 'Off'),
            resumeRewindSeconds => set({ resumeRewindSeconds }), !p.rememberLongMedia)}
          {range('volumeStepPercent', cn('每次调节音量（百分点）', 'Volume step (percentage points)'), 1, 10)}
          <p className="pref-note">{cn('例如，调高一次', 'One step up')} · 40% → {40 + p.volumeStepPercent}%</p>
          {check('preventDisplaySleep', cn('播放时保持屏幕常亮', 'Keep display awake during playback'))}
          <Reveal>
            {p.preventDisplaySleep && (
              <p role="status">
                {s.displayAwake
                  ? cn('已阻止显示器休眠', 'Display sleep inhibited')
                  : s.playing
                    ? cn('当前未阻止休眠', 'Display sleep not inhibited')
                    : cn('播放时生效，暂停或停止后释放。', 'Released while paused or stopped.')}
              </p>
            )}
          </Reveal>
          {s.nativeOutput &&
            check('voiceInputPause', cn('麦克风被占用时暂停播放', 'Pause while microphone is in use'))}
          <Reveal>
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
          </Reveal>
          {range('seekStep', cn('快进步长（秒）', 'Seek step (s)'), 1, 60)}
          {check('remaining', cn('显示歌曲剩余时间', 'Show time left in song'))}
        </>
      )
    }
  ]
}
