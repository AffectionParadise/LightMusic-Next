import {
  type SleepPlan,
  timerLabel,
  type SleepReason,
  canExtend,
  localClock,
  sleepTime
} from '../../../../core/sleepClock'
import { useTimerNow, type TimerProps, type Submit, Editor } from './SleepEditor'
import type { PlaybackTools } from '../../../../shared/playbackTools'
import { Icon } from '../../ui/Controls'
import { useState, useRef, useLayoutEffect } from 'react'
import { active } from '../../../../shared/model'
import { Reveal, ActionSwitch } from '../../ui/Disclosure'
import { ClockPlus, TimerReset } from 'lucide-react'
import { SettingExplanation } from '../settings/SettingExplanation'
import './sleep.css'

export function Countdown({
  plan,
  en,
  compact = false
}: {
  plan: SleepPlan
  en: boolean
  compact?: boolean
}) {
  const now = useTimerNow(!!plan.timer, compact ? 5000 : 500)
  return <span className="sleep-left">{timerLabel(plan, en, now, compact)}</span>
}

const reasons: Record<SleepReason, [string, string]> = {
  time: ['已按定时暂停', 'Paused on time'],
  track: ['已在曲末暂停', 'Paused at the end of the track'],
  limit: ['已到最晚暂停时间', 'Paused at the cutoff'],
  unavailable: ['无法确认曲尾，已到点暂停', 'Unknown track end. Paused on time.'],
  wake: ['唤醒时定时已结束', 'Timer ended during sleep'],
  chapter: ['已在章节末暂停，定时已结束', 'Chapter ended first. Timer cleared.'],
  skipped: ['定时已结束', 'Timer ended'],
  changed: ['已切换歌曲，定时已结束', 'Track changed. Timer cleared.'],
  failed: ['播放失败，定时已结束', 'Playback failed. Timer cleared.'],
  empty: ['队列已播完，定时已结束', 'Queue ended. Timer cleared.'],
  live: ['直播不计曲数，已暂停', 'Live streams do not count. Paused.'],
  now: ['已立即暂停', 'Paused now']
}

export function TimerBadge({ plan, en, open }: { plan: PlaybackTools; en: boolean; open: () => void }) {
  const now = useTimerNow(!!plan.timer, 5000)
  const label = plan.sleepResult
    ? reasons[plan.sleepResult.reason][en ? 1 : 0]
    : timerLabel(plan, en, now, true)
  const hint =
    (en ? 'Sleep timer · ' : '定时停止 · ') +
    label +
    (plan.quitAfter ? (en ? ' · Quit LightMusic' : ' · 退出轻音') : '')
  return (
    <button className="btn sleep-badge" aria-label={hint} data-tip={hint} onClick={open}>
      <Icon name="sleep" size={17} />
      <span>{label}</span>
    </button>
  )
}

export function SleepTimer(props: TimerProps) {
  const { s, plan, en, send, dismiss } = props
  const cn = (zh: string, eng: string) => (en ? eng : zh)
  const title = cn('定时停止', 'Sleep timer')
  const [editing, edit] = useState<number>()
  const root = useRef<HTMLElement>(null)
  const running = !!plan.sleepId && !editing
  const now = useTimerNow(running && !!(plan.timer || plan.latest), 1000)
  const t = active(s)
  const result = plan.sleepResult
  const waiting = plan.waitingKey
  const extend = !!waiting || !!plan.timer
  const tooLate = extend && !canExtend(plan, now)
  const action = plan.quitAfter ? cn('退出轻音', 'Quit LightMusic') : cn('暂停', 'Pause')
  const submit: Submit = (value, label, options) => {
    send({
      type: 'playbackTools',
      session: s.session,
      action: 'sleep',
      value,
      label,
      sleep: { ...options, sleepSource: 'panel', id: plan.sleepId ?? 0 }
    })
    edit(undefined)
  }
  const previous = useRef(running)
  useLayoutEffect(() => {
    if (previous.current !== running) root.current?.closest('.sleep-dialog')?.scrollTo(0, 0)
    if (
      previous.current !== running &&
      (document.activeElement === document.body || root.current?.contains(document.activeElement))
    )
      root.current
        ?.querySelector<HTMLButtonElement>(
          running
            ? '.sleep-content:not([inert]) .sleep-running button:enabled'
            : '.sleep-content:not([inert]) .sleep-modes button[aria-pressed=true]'
        )
        ?.focus()
    previous.current = running
  }, [running])
  const track = t?.title || ''
  return (
    <section
      ref={root}
      className="sleep-card"
      data-running={running}
      onKeyDown={(e) => {
        if (
          editing &&
          e.key === 'Escape' &&
          !e.nativeEvent.isComposing &&
          !(e.target as Element).closest('select:open,option')
        ) {
          e.stopPropagation()
          e.preventDefault()
          edit(undefined)
        }
      }}
    >
      <div className="sleep-heading">
        <Icon name="sleep" size={20} />
        <b>{title}</b>
        {plan.sleepId && <Countdown plan={plan} en={en} />}
        {dismiss}
      </div>
      <div role="status" aria-atomic="true" className="sleep-state">
        <Reveal>
          {result && (
            <div className="sleep-running">
              <p>
                {reasons[result.reason][en ? 1 : 0]} · {localClock(new Date(result.at))}
              </p>
              {!s.playing && (
                <button onClick={() => send({ type: 'toggle' })}>
                  {result.reason === 'skipped'
                    ? cn('播放 ', 'Play ') + track
                    : cn('继续播放', 'Resume playback')}
                </button>
              )}
              <button onClick={() => submit(undefined, 'dismiss')}>{cn('知道了', 'Dismiss')}</button>
            </div>
          )}
        </Reveal>
        <Reveal>
          {plan.sleepId && (
            <p>
              {waiting
                ? (plan.sleepMode === 'current' ? '' : cn('已到点 · ', 'Time is up · ')) +
                  cn('听完《' + track + '》后', 'Finish “' + track + '”, then ') +
                  action
                : plan.timer
                  ? sleepTime(plan.timer, en) +
                    (plan.finishTrack ? cn(' 到点，听完后', ' · Finish track, then ') : ' · ') +
                    action
                  : timerLabel(plan, en) +
                    ' · ' +
                    action +
                    ' · ' +
                    cn('手动切歌不计入曲数', 'Skips do not count')}
              {plan.latest && ' · ' + cn('最晚 ', 'By ') + sleepTime(plan.latest, en)}
            </p>
          )}
        </Reveal>
      </div>
      <Reveal>
        {plan.restoreLoop && (
          <div className="sleep-running">
            <button onClick={() => submit(undefined, 'restore')}>{cn('恢复循环', 'Restore loop')}</button>
          </div>
        )}
      </Reveal>
      <ActionSwitch selected={running} className="sleep-content">
        {running ? (
          <>
            <div className="sleep-running">
              {extend && (
                <button disabled={tooLate} onClick={() => submit(undefined, 'extend')}>
                  <ClockPlus size={15} aria-hidden />
                  {waiting ? cn('再听 5 分钟', '5 more minutes') : cn('+5 分钟', '+5 min')}
                </button>
              )}
              {waiting && (
                <button onClick={() => submit(undefined, 'pause')}>{cn('立即暂停', 'Pause now')}</button>
              )}
              <button onClick={() => edit(plan.sleepId)}>{cn('修改', 'Edit')}</button>
            </div>
            <Reveal>
              {tooLate && (
                <p>
                  {cn(
                    '再加 5 分钟将超出 24 小时或最晚暂停时间',
                    'Another 5 minutes exceeds 24 hours or the cutoff.'
                  )}
                </p>
              )}
            </Reveal>
            <Reveal>
              {waiting && !tooLate && (
                <p>
                  {cn('选择再听 5 分钟，将从现在起 5 分钟后', '5 more minutes will run from now, then ') +
                    action}
                </p>
              )}
            </Reveal>
            {plan.fadeSeconds ? (
              <p>{cn('最后 ', 'Fade over the last ') + plan.fadeSeconds + cn(' 秒淡出', ' seconds')}</p>
            ) : null}
            <SettingExplanation
              pref="sleepTimer"
              title={title}
              en={en}
              action={
                <button className="tool-primary" onClick={() => submit(0)}>
                  <TimerReset size={15} aria-hidden />
                  {cn('取消定时', 'Cancel timer')}
                </button>
              }
            />
          </>
        ) : (
          <Editor {...props} editing={editing} back={() => edit(undefined)} submit={submit} />
        )}
      </ActionSwitch>
      <Reveal>
        {(t?.video || s.mePlayback) && (
          <p>
            {cn(
              '当前输出不支持淡出，到点直接执行',
              'Fade unavailable on this output. The timer still applies.'
            )}
          </p>
        )}
      </Reveal>
    </section>
  )
}
