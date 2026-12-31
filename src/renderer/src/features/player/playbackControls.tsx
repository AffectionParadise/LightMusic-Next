import { Btn } from '../../ui/Btn'
import { verticalWheel } from '../../lib/wheel'
import { isXmLive } from '../../../../shared/ximalaya'
import { VolumeValue } from '../../ui/ExactValue'
import { settingHelp } from '../settings/settingHelp'
import { Icon, PlaybackToggleIcon } from '../../ui/Controls'
import { speedControl } from '../settings/ToneControls'
import { Choice, MenuButton } from '../../ui/Popups'
import { rangeStyle } from '../../ui/Inputs'
import { Progress } from '../../ui/Progress'
import { active } from '../../../../shared/model'
import { quickPlaybackRates } from '../../../../shared/playbackTools'
import { regularPreset, regularPresetLabel, type RegularAppearance } from '../../../../shared/regularAppearance'
import { role } from '../../audio/audio'
import { LyricStatus } from '../lyrics/LyricStatus'
import { modes, modeLabels, modeEnglish } from '../commands/playerCommands'
import type { Shared } from '../../lib/appContract'
import type { Toast } from '../commands/useCommandFeedback'

type Options = {
  shared: Shared
  time: number
  total: number
  full: boolean
  animated: boolean
  liked: boolean
  note: (value: Toast) => void
  drag: React.ComponentProps<typeof Progress>['drag']
  dragTo: React.ComponentProps<typeof Progress>['dragTo']
}

function NormalLyricsEntry({ look, en, open }: Pick<Shared, 'en' | 'open'> & { look: RegularAppearance }) {
  const preset = regularPresetLabel(regularPreset(look), en)
  const hint = en
    ? `${preset} · Preview and adjust typography, scrolling and word highlighting`
    : `${preset} · 预览并调整排版、换行和逐字高亮`
  return (
    <Choice icon="styleControls" hint={hint} click={() => open('style:current')}>
      <span className="normal-lyrics-entry">
        {en ? 'Normal lyric controls' : '普通歌词参数'}
        <small aria-hidden="true">{preset}</small>
      </span>
    </Choice>
  )
}

export function playbackControls({ shared, time, total, full, animated, liked, note, drag, dragTo }: Options) {
  const { s, en, send, set, open } = shared
  const p = s.prefs
  const t = active(s)
  const volumeKey = t?.video && p.separateVideoVolume ? 'videoVolume' : 'volume'
  const mode = p.mode - 100
  const cn = (a: string, b: string) => (en ? b : a)
  const toggle = (
    <Btn
      title={s.playing ? cn('暂停', 'Pause') : cn('播放', 'Play')}
      cls="play"
      click={() => send({ type: 'toggle' })}
    >
      <PlaybackToggleIcon playing={s.playing} />
    </Btn>
  )
  const seekButton = (forward: boolean) => (
    <Btn
      title={
        (forward ? cn('快进', 'Forward') : cn('快退', 'Rewind')) +
        ' ' +
        (t?.video ? p.videoSeek : p.seekStep) +
        's'
      }
      disabled={!t}
      click={() =>
        send({
          type: 'seek',
          time: time + (forward ? 1 : -1) * (t?.video ? p.videoSeek : p.seekStep),
          session: s.session
        })
      }
    >
      <Icon name={forward ? 'skipAhead' : 'skipBack'} />
    </Btn>
  )
  const seekButtons = p.showSeekButtons && role === 'main'
  const skip = (
    <>
      <Btn title={cn('上一首', 'Previous')} click={() => send({ type: 'previous' })}>
        <Icon name="previousSolid" />
      </Btn>
      {seekButtons && seekButton(false)}
      {toggle}
      {seekButtons && seekButton(true)}
      <Btn title={cn('下一首', 'Next')} click={() => send({ type: 'next' })}>
        <Icon name="nextSolid" />
      </Btn>
    </>
  )
  const like = (
    <Btn
      title={liked ? cn('取消收藏', 'Unlike') : cn('收藏', 'Like')}
      cls={liked ? 'on heart-button' : 'heart-button'}
      pressed={liked}
      click={() => t && send({ type: 'like', ids: [t.id] })}
      disabled={!t}
    >
      <Icon name={liked ? 'favorited' : 'favorite'} />
    </Btn>
  )
  const VolumeReadout = animated ? 'span' : 'output'
  const volume = (
    <div
      className="volume"
      style={rangeStyle(p[volumeKey])}
      onWheel={(e) => {
        if (!verticalWheel(e) || e.currentTarget.querySelector('.exact-editor input:focus')) return
        e.stopPropagation()
        send({ type: 'volumeStep', direction: e.deltaY < 0 ? 1 : -1 })
      }}
    >
      <Btn
        pressed={p.mute}
        title={p.mute ? cn('取消静音', 'Unmute') : cn('静音', 'Mute')}
        click={() => set({ mute: !p.mute })}
      >
        <Icon name={p.mute || !p[volumeKey] ? 'mute' : 'volume'} />
      </Btn>
      <input
        type="range"
        min={0}
        max={1}
        step={0.01}
        value={p[volumeKey]}
        aria-label={cn('音量', 'Volume')}
        aria-description={settingHelp(volumeKey, en)}
        data-tip={settingHelp(volumeKey, en)}
        aria-valuetext={Math.round(100 * p[volumeKey]) + '%'}
        onKeyDown={(e) => {
          if (e.key !== 'Escape') e.stopPropagation()
          if (e.key === 'PageUp' || e.key === 'PageDown') {
            e.preventDefault()
            send({ type: 'volumeStep', direction: e.key === 'PageUp' ? 1 : -1 })
          }
        }}
        onChange={(e) => set({ [volumeKey]: +e.target.value, mute: false })}
      />
      <VolumeReadout>
        <VolumeValue en={en} value={p[volumeKey]} change={(v) => set({ [volumeKey]: v, mute: false })} />
      </VolumeReadout>
    </div>
  )
  const names = en ? modeEnglish : modeLabels
  const modeItems = modes.map((icon, i) => (
    <Choice
      key={icon}
      icon={icon}
      hint={settingHelp('mode', en)}
      active={i === mode}
      click={() => {
        if (mode !== i) {
          set({ mode: 100 + i })
          note({ message: names[i], kind: 'mode', icon })
        }
      }}
    >
      {names[i]}
    </Choice>
  ))
  const modesBtn = (
    <MenuButton title={names[mode]} content={modeItems}>
      <Icon name={modes[mode] || 'repeat'} />
      {animated && <span>{names[mode]}</span>}
    </MenuButton>
  )
  const { value: speed, change: changeSpeed, help: speedHelp } = speedControl(shared)
  const speedItems = (
    <>
      {quickPlaybackRates.map((n) => (
        <Choice
          key={n}
          icon="speed"
          hint={settingHelp(speedHelp, en)}
          active={speed === n}
          click={() => changeSpeed(n)}
        >
          {n === 1 ? cn('正常速度', 'Normal') : n + '×'}
        </Choice>
      ))}
      <hr />
      <Choice icon="speedPitch" click={() => open('effects')}>
        {cn('速度与变调', 'Speed and pitch')}
      </Choice>
    </>
  )
  const speeds = (
    <MenuButton title={cn('播放速度', 'Playback speed')} cls="rate-button" content={speedItems}>
      {animated || speed === 1 ? <Icon name="speed" /> : <small>{speed}×</small>}
      {animated && (
        <span>
          {cn('速度', 'Speed')} · {speed}×
        </span>
      )}
    </MenuButton>
  )
  const lyricOptions = (
    <MenuButton
      title={cn('歌词选项', 'Lyric options')}
      menuClass={!animated && p.style === 'normal' ? cn('normal-lyrics-menu', 'normal-lyrics-menu is-english') : undefined}
      content={
        <>
          {!animated && !t?.video && !s.lyricGraphic && <LyricStatus s={s} time={time} en={en} />}
          {!animated && (
            <>
              <Choice icon="style" hint={settingHelp('style', en)} click={() => open('style')}>
                {cn('歌词样式', 'Lyric style')}
              </Choice>
              {p.style === 'normal' && <NormalLyricsEntry look={p.regularLook} en={en} open={open} />}
              <Choice icon="background" click={() => open(full ? 'background:player' : 'background:home')}>
                {cn('背景', 'Background')}
              </Choice>
              <hr />
            </>
          )}
          <Choice
            icon="desktop"
            hint={settingHelp('desktop', en)}
            toggle
            active={s.desktop}
            click={() => send({ type: 'desktop' })}
          >
            {cn('桌面歌词', 'Desktop lyrics')}
          </Choice>
          {p.lock && (
            <Choice icon="unlock" click={() => send({ type: 'unlock' })}>
              {cn('解锁桌面歌词', 'Unlock desktop lyrics')}
            </Choice>
          )}
          {s.desktop && (
            <Choice icon="recenter" click={() => send({ type: 'recenter' })}>
              {cn('移回桌面歌词', 'Recenter desktop lyrics')}
            </Choice>
          )}
          <Choice
            icon="translate"
            toggle
            hint={settingHelp('translation', en)}
            active={p.translation}
            click={() => set({ translation: !p.translation })}
          >
            {cn('翻译', 'Translation')}
          </Choice>
          <Choice
            icon="romaji"
            toggle
            hint={settingHelp('romaji', en)}
            active={p.romaji}
            click={() => set({ romaji: !p.romaji })}
          >
            {cn('罗马音', 'Romanization')}
          </Choice>
          <Choice
            icon="furigana"
            toggle
            hint={settingHelp('furigana', en)}
            active={p.furigana}
            click={() => set({ furigana: !p.furigana })}
          >
            {cn('日语假名注音', 'Japanese furigana')}
          </Choice>
          <Choice
            icon="traditional"
            toggle
            hint={settingHelp('traditionalLyric', en)}
            active={p.traditionalLyric}
            click={() => set({ traditionalLyric: !p.traditionalLyric })}
          >
            {cn('繁体歌词', 'Traditional Chinese')}
          </Choice>
          <hr />
          <Choice
            icon="wordHighlight"
            toggle
            hint={settingHelp('wordByWord', en)}
            active={p.wordByWord}
            click={() => set({ wordByWord: !p.wordByWord })}
          >
            {cn('逐字高亮', 'Word-by-word highlighting')}
          </Choice>
          <Choice
            icon="simulatedWords"
            toggle
            hint={settingHelp('simulateLyrics', en)}
            active={p.simulateLyrics}
            click={() => set({ simulateLyrics: !p.simulateLyrics })}
          >
            {cn('普通歌词模拟逐字', 'Simulate word timing')}
          </Choice>
        </>
      }
    >
      <Icon name="lyricsOptions" />
      {animated && <span>{cn('歌词选项', 'Lyric options')}</span>}
    </MenuButton>
  )
  const pos = drag && drag.session === s.session ? drag.time : time
  const liveFm = isXmLive(t)
  const progress = (
    <Progress
      {...shared}
      liveFm={liveFm}
      time={time}
      total={total}
      video={!!t?.video}
      drag={drag}
      dragTo={dragTo}
    />
  )
  const effects = (
    <Btn title={cn('音效', 'Effects')} cls="effects-trigger" click={() => open('effects')}>
      <Icon name="effects" />
      {animated && <span>{cn('音效', 'Effects')}</span>}
    </Btn>
  )
  const queue = (
    <Btn
      title={cn('播放队列', 'Play queue')}
      hint={
        s.queueView?.next
          ? cn('下一首 · ', 'Next · ') +
            (s.tracks[s.queue.find((e) => e.key === s.queueView?.next)?.id ?? '']?.title ?? '')
          : String(s.queue.length)
      }
      cls="queue-trigger"
      click={() => open('queue')}
    >
      <Icon name="queue" />
      {animated && <span>{cn('播放队列', 'Play queue')}</span>}
    </Btn>
  )
  return { skip, like, volume, modesBtn, speeds, lyricOptions, pos, liveFm, progress, effects, queue }
}
