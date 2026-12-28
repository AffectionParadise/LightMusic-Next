import { ActionSwitch, Reveal } from '../../ui/Disclosure'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { AlarmClock, ClockPlus, Hourglass, ListMusic, Timer, TimerReset } from 'lucide-react'
import { active, type State } from '../../../../shared/model'
import type { PlaybackTools, ToolCommand } from '../../../../shared/playbackTools'
import {
  canExtend,
  localClock,
  secondsToEnd,
  sleepTime,
  timerLabel,
  wallTime,
  type SleepOptions,
  type SleepPlan,
  type SleepReason
} from '../../../../core/sleepClock'
import type { Send } from '../../lib/appContract'
import { Icon, Segments } from '../../ui/Controls'
import { SpinnerField, TimeField } from '../../ui/Inputs'
import { SettingExplanation } from '../settings/SettingExplanation'
import './sleep.css'

function useTimerNow(running: boolean, delay: number) {
  const [now, tick] = useState(Date.now)
  useEffect(() => {
    if (!running) return
    tick(Date.now())
    const handle = setInterval(() => tick(Date.now()), delay)
    return () => clearInterval(handle)
  }, [running, delay])
  return now
}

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

type TimerProps = {
  s: State
  plan: PlaybackTools
  en: boolean
  time: number
  send: Send
  dismiss?: ReactNode
}
type Submit = (value?: number, label?: string, options?: ToolCommand['sleep']) => void

function Editor({
  s,
  en,
  plan,
  time,
  editing,
  back,
  submit
}: TimerProps & {
  editing?: number
  back: () => void
  submit: Submit
}) {
  const cn = (zh: string, eng: string) => (en ? eng : zh)
  const now = useTimerNow(true, 1000)
  const [mode, pick] = useState(
    plan.live ? 0 : plan.sleepMode === 'tracks' ? 2 : plan.sleepMode?.startsWith('at') ? 1 : 0
  )
  const [minutes, enter] = useState(() =>
    plan.timer ? String(Math.max(1, Math.ceil((plan.timer - now) / 60000))) : '30'
  )
  const [tracks, count] = useState(String(plan.remainingTracks || 1))
  const [clock, at] = useState(plan.timer ? localClock(new Date(plan.timer)) : '23:00')
  const [finish, after] = useState(!!plan.finishTrack && !plan.live)
  const [quit, exit] = useState(!!plan.quitAfter)
  const [fade, soften] = useState<SleepOptions['fadeSeconds']>(plan.fadeSeconds || 0)
  const [limited, limitEnd] = useState(!!plan.latest)
  const [cutoff, until] = useState(
    localClock(new Date(plan.latest ?? (plan.timer ?? now + 1800000) + 3600000))
  )
  const [confirm, review] = useState(false)
  const [anchor, anchorAt] = useState(Date.now)
  const presets = mode === 2 ? [1, 2, 3, 5, 10] : [10, 15, 30, 45, 60]
  const value = mode === 2 ? tracks : minutes
  const change = mode === 2 ? count : enter
  const limit = mode === 2 ? 99 : 1440
  const validNumber = Number.isInteger(+value) && +value >= 1 && +value <= limit
  const deadline = mode === 1 ? wallTime(clock, new Date(now)) : now + +minutes * 60000
  const byEnd = mode !== 2 && finish && !plan.live
  const latest = byEnd && limited && deadline ? wallTime(cutoff, new Date(deadline)) : undefined
  const invalidTime = !deadline || (byEnd && limited && (!latest || latest - now > 49 * 3600000))
  const conflict = mode === 2 && plan.b != null
  const changed = !!editing && !!plan.sleepId && editing !== plan.sleepId
  const valid = !changed && (mode === 1 || validNumber) && (mode === 2 ? !plan.live : !invalidTime)
  const unit = mode === 2 ? cn('首', 'Tracks') : cn('分钟', 'Minutes')
  const track = active(s)
  const left = secondsToEnd(
    s.duration,
    time,
    plan.notes.speed || (track?.video ? s.prefs.videoSpeed : s.prefs.speed)
  )
  const expected =
    byEnd && s.playing && left && !plan.b && deadline && now + left * 1000 > deadline
      ? now + left * 1000
      : undefined
  const shortage =
    mode === 2 &&
    +tracks > 1 &&
    (s.prefs.mode === 100 ||
      (s.prefs.mode === 102 && +tracks > s.queue.length - s.queue.findIndex((e) => e.key === s.current)))
  const action = quit ? cn('退出轻音', 'Quit LightMusic') : cn('暂停', 'Pause')
  const button = conflict
    ? cn('退出循环并开始', 'Exit loop and start')
    : !editing
      ? cn('开始计时', 'Start timer')
      : plan.sleepId
        ? cn('保存修改', 'Save changes')
        : cn('开始新计时', 'Start new timer')
  function start() {
    const current = Date.now()
    const date = mode === 1 ? wallTime(clock, new Date(current)) : current + +minutes * 60000
    const initial = mode === 1 ? wallTime(clock, new Date(anchor)) : anchor + +minutes * 60000
    if (
      mode !== 2 &&
      (!date ||
        (mode === 1 && initial !== date) ||
        (limited &&
          byEnd &&
          (wallTime(cutoff, new Date(initial!)) !== latest || wallTime(cutoff, new Date(date)) !== latest)))
    ) {
      anchorAt(current)
      review(true)
      return
    }
    submit(
      mode === 1 ? date : +value,
      mode === 2 ? 'tracks' : mode === 1 ? (byEnd ? 'at-end' : 'at') : byEnd ? 'finish' : 'duration',
      { latest, quitAfter: quit, fadeSeconds: fade, exitLoop: conflict }
    )
  }
  const changeDate = () => {
    anchorAt(Date.now())
    review(false)
  }
  return (
    <>
      <Segments
        className="sleep-modes"
        label={cn('定时停止', 'Sleep timer')}
        items={[cn('倒计时', 'Duration'), cn('指定时刻', 'At time'), cn('按曲数', 'Tracks')]}
        icons={[Hourglass, AlarmClock, ListMusic].map((I) => (
          <I size={15} aria-hidden />
        ))}
        disabled={[false, false, !!plan.live]}
        value={mode}
        change={(i) => {
          pick(i)
          changeDate()
        }}
      />
      <Reveal>
        {mode !== 1 && (
          <div className="sleep-quick">
            {presets.map((n) => (
              <button
                key={n}
                aria-pressed={+value === n}
                onClick={() => {
                  change(String(n))
                  changeDate()
                }}
              >
                {n}
                {mode === 2 && n === 1 ? cn(' 首', ' track') : ''}
              </button>
            ))}
          </div>
        )}
      </Reveal>
      <SettingExplanation
        pref="sleepTimer"
        title={mode === 1 ? cn('本地时间', 'Local time') : unit}
        en={en}
        action={
          mode === 1 ? (
            <TimeField
              en={en}
              label={cn('停止时刻', 'Stop at')}
              value={clock}
              change={(v) => {
                at(v)
                changeDate()
              }}
            />
          ) : (
            <SpinnerField
              label={unit}
              min={1}
              max={limit}
              value={value}
              change={(v) => {
                change(v)
                changeDate()
              }}
            />
          )
        }
      />
      <Reveal>
        {mode !== 2 && (
          <label className="sleep-finish">
            <input type="checkbox" checked={byEnd} disabled={plan.live} onChange={() => after(!finish)} />
            {cn('到点后听完当前曲目', 'Finish the playing track when time is up')}
          </label>
        )}
      </Reveal>
      <Reveal>
        {plan.live && (
          <p>{cn('直播没有固定结尾，请按时间暂停', 'Live streams have no fixed end. Use a time limit.')}</p>
        )}
      </Reveal>
      <Reveal>
        {byEnd && (
          <div className="sleep-option">
            <label className="sleep-finish">
              <input
                type="checkbox"
                checked={limited}
                onChange={() => {
                  limitEnd(!limited)
                  changeDate()
                }}
              />
              {cn('最晚暂停', 'Cutoff')}
            </label>
            <Reveal mode="inline">
              {limited && (
                <TimeField
                  en={en}
                  label={cn('最晚暂停时刻', 'Cutoff time')}
                  value={cutoff}
                  change={(v) => {
                    until(v)
                    changeDate()
                  }}
                />
              )}
            </Reveal>
          </div>
        )}
      </Reveal>
      <div className="sleep-option">
        <span>{cn('柔和淡出', 'Fade out')}</span>
        <Segments
          label={cn('淡出时长', 'Fade duration')}
          items={[cn('不淡出', 'Off'), cn('15 秒', '15 s'), cn('30 秒', '30 s')]}
          disabled={[false, !!track?.video || !!s.mePlayback, !!track?.video || !!s.mePlayback]}
          value={(fade || 0) / 15}
          change={(i) => soften(i === 0 ? 0 : i === 1 ? 15 : 30)}
        />
      </div>
      <div className="sleep-option">
        <span>{cn('定时结束后', 'When done')}</span>
        <Segments
          label={cn('定时结束后', 'When done')}
          items={[cn('暂停播放', 'Pause'), cn('退出轻音', 'Quit LightMusic')]}
          value={Number(quit)}
          change={(i) => exit(i === 1)}
        />
      </div>
      <Reveal>
        {quit && (
          <p className="sleep-warning">
            {cn(
              '仅本次生效。将关闭全部窗口并退出托盘，进行中的任务可能中断。',
              'This timer only. All windows and the tray will close. Running tasks may be interrupted.'
            )}
          </p>
        )}
      </Reveal>
      <ActionSwitch selected={!!changed || !valid} className="sleep-summary">
        {changed ? (
          <p role="alert">
            {cn('其他入口已修改定时，请返回查看。', 'Timer changed elsewhere. Go back to review it.')}
          </p>
        ) : !valid ? (
          <p role="alert">
            {mode !== 1 && !validNumber
              ? cn('请输入整数', 'Whole numbers only') + ' · 1–' + limit
              : cn('该本地时刻不可用，请重新选择', 'This local time is unavailable. Pick another time.')}
          </p>
        ) : (
          <div className="sleep-preview">
            {mode === 2 ? (
              <p>
                {cn('含正在播放的这一首，手动切歌不计入曲数', 'Includes this track. Skips do not count.')}
              </p>
            ) : (
              <p>
                {sleepTime(deadline!, en, now)} · {byEnd ? cn('听完后', 'Finish track, then ') : ''}
                {action}
                {latest && ' · ' + cn('最晚 ', 'By ') + sleepTime(latest, en, now)}
              </p>
            )}
            <Reveal>
              {expected && (
                <div className="sleep-running">
                  <p>
                    {cn('预计听到 ', 'Estimated end · ') +
                      sleepTime(Math.min(expected, latest ?? Infinity), en, now)}
                  </p>
                  <button onClick={() => after(false)}>{cn('改为到点', 'At deadline · ') + action}</button>
                </div>
              )}
            </Reveal>
            <Reveal>
              {byEnd && (!left || s.deferred) && (
                <p>
                  {cn(
                    '到点仍无法判断曲尾时将直接执行',
                    'If the end is unknown, the timer runs at the deadline.'
                  )}
                </p>
              )}
            </Reveal>
            <Reveal>
              {shortage && <p>{cn('当前队列可能提前结束', 'The queue may end early.')}</p>}
            </Reveal>
            <Reveal>
              {byEnd && plan.b != null && (
                <p>
                  {cn(
                    '到点退出循环，再听到本曲结束',
                    'The loop will end at the deadline to finish this track.'
                  )}
                </p>
              )}
            </Reveal>
            <Reveal>
              {conflict && (
                <div className="sleep-running">
                  <p>{cn('需要退出区间循环才能按曲数停止', 'Leave the loop to count tracks.')}</p>
                  <button
                    onClick={() => {
                      pick(0)
                      after(false)
                    }}
                  >
                    {cn('保留循环，改用倒计时', 'Keep loop and use duration')}
                  </button>
                </div>
              )}
            </Reveal>
            <Reveal>
              {plan.stopAt != null && (
                <p>
                  {cn(
                    '已设章节末暂停，先到者生效。章节先结束时仅暂停。',
                    'The first stop wins. An earlier chapter stop only pauses.'
                  )}
                </p>
              )}
            </Reveal>
          </div>
        )}
      </ActionSwitch>
      <Reveal>
        {confirm && (
          <p role="alert">
            {cn('目标日期已变化，请核对后再次确认', 'The date changed. Review it and confirm again.')}
          </p>
        )}
      </Reveal>
      <div className="media-actions sleep-actions">
        {editing && <button onClick={back}>{cn('返回', 'Back')}</button>}
        <button className="tool-primary" aria-label={button} disabled={!valid} onClick={start}>
          <Timer size={15} aria-hidden />
          {button}
          {mode === 1 && valid && <span> · {sleepTime(deadline!, en, now)}</span>}
        </button>
      </div>
    </>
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
