import { useState, type ComponentProps } from 'react'
import { canPlaceLyric, readLyricClock, type LyricGap, type lyricGaps } from '../../../../core/lyricSync'
import { stamp } from '../../../../core/neteaseLyrics'
import { Lyrics } from './lyrics'
import { Icon } from '../../ui/Controls'
import { ClearField } from '../../ui/Inputs'

export type Props = ComponentProps<typeof Lyrics> & {
  title: string
  review: ReturnType<typeof lyricGaps>
  close: () => void
}

export function Timing({
  gap,
  index,
  en,
  s,
  time,
  total,
  applied
}: Pick<Props, 'en' | 's' | 'time' | 'total'> & {
  gap: LyricGap
  index: number
  applied: () => void
}) {
  const [value, setValue] = useState('')
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const ms = readLyricClock(value)
  const offset = s.prefs.offset
  const valid = ms !== undefined && canPlaceLyric(gap, ms, total, offset)
  const cn = (zh: string, english: string) => (en ? english : zh)
  const edit = (text: string) => {
    setValue(text)
    setFailed(false)
  }
  const apply = async () => {
    if (!valid || busy || !s.lyricRevision) return
    setBusy(true)
    try {
      const reply = await window.light.send({
        type: 'placeLyric',
        session: s.session,
        revision: s.lyricRevision,
        index,
        ms
      })
      if (reply === 'ok') applied()
      else setFailed(true)
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }
  const hint = s.loadingLyrics
    ? cn('歌词加载中，请稍候。', 'Waiting for lyrics to load.')
    : failed
      ? cn('未能应用，请重新核对当前歌词。', 'Could not apply. Check the current lyrics.')
      : !value
        ? cn('仅本次播放生效，原文件保持不变。', 'For this session only. The source file stays unchanged.')
        : ms === undefined
          ? cn('请使用分:秒.毫秒，例如 01:24.500。', 'Use mm:ss.mmm, for example 01:24.500.')
          : !valid
            ? cn(
                '时间需在歌曲范围内，且位于相邻两句之间。',
                'Choose a time within the song and between the surrounding lines.'
              )
            : cn('对应播放时间 ', 'Playback position ') +
              stamp(Math.round(ms - offset * 1000)).slice(1, -1) +
              cn(' · 仅本次播放', ' · This session only')
  return (
    <div className="sync-timing">
      <div className="sync-timing-label">
        <Icon name="lyricTiming" size={16} />
        {cn('补充时间标签', 'Set line timing')}
      </div>
      <div className="sync-actions">
        <ClearField
          className="pattern"
          aria-label={cn('歌词时间标签', 'Lyric timestamp')}
          clearLabel={cn('清空时间标签', 'Clear timestamp')}
          spellCheck={false}
          autoComplete="off"
          placeholder="00:00.000"
          maxLength={14}
          value={value}
          disabled={busy}
          change={edit}
          aria-invalid={!!value && !valid}
          aria-describedby="sync-feedback"
        />
        <button
          type="button"
          className="pill"
          disabled={busy || time + offset < 0}
          onClick={() => edit(stamp(Math.round((time + offset) * 1000)).slice(1, -1))}
        >
          <Icon name="seekLine" size={15} />
          {cn('取当前时间', 'Use playhead')}
        </button>
        <button
          type="button"
          className="pill primary"
          disabled={!valid || busy || !s.lyricRevision || s.loadingLyrics}
          onClick={() => void apply()}
        >
          <Icon name="apply" size={15} />
          {cn('应用', 'Apply')}
        </button>
      </div>
      <small id="sync-feedback" role="status" data-invalid={failed || (!!value && !valid) || undefined}>
        {hint}
      </small>
    </div>
  )
}
