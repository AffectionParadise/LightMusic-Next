import { useState, useEffect, type ReactNode } from 'react'
import { type State, active } from '../../../../shared/model'
import type { PlaybackTools, ToolCommand } from '../../../../shared/playbackTools'
import type { Send } from '../../lib/appContract'
import { sleepDraft, type SleepOptions, wallTime, secondsToEnd, sleepTime } from '../../../../core/sleepClock'
import { Segments } from '../../ui/Controls'
import { Hourglass, AlarmClock, ListMusic, Timer } from 'lucide-react'
import { Reveal, ActionSwitch } from '../../ui/Disclosure'
import { SettingExplanation } from '../settings/SettingExplanation'
import { TimeField, SpinnerField } from '../../ui/Inputs'

export function useTimerNow(running: boolean, delay: number) {
  const [now, tick] = useState(Date.now)
  useEffect(() => {
    if (!running) return
    tick(Date.now())
    const handle = setInterval(() => tick(Date.now()), delay)
    return () => clearInterval(handle)
  }, [running, delay])
  return now
}

export type TimerProps = {
  s: State
  plan: PlaybackTools
  en: boolean
  time: number
  send: Send
  dismiss?: ReactNode
}
export type Submit = (value?: number, label?: string, options?: ToolCommand['sleep']) => void

export function Editor({
  s,
  send,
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
  const [draft] = useState(() => sleepDraft(plan, now, s.prefs.sleepDefaultMinutes))
  const [minutes, enter] = useState(draft.minutes)
  const [tracks, count] = useState(String(plan.remainingTracks || 1))
  const [clock, at] = useState(draft.clock)
  const [finish, after] = useState(!!plan.finishTrack && !plan.live)
  const [quit, exit] = useState(!!plan.quitAfter)
  const [fade, soften] = useState<SleepOptions['fadeSeconds']>(plan.fadeSeconds || 0)
  const [limited, limitEnd] = useState(!!plan.latest)
  const [cutoff, until] = useState(draft.cutoff)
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
  const cutoffHelp = cn(
    '即使歌曲还没播完，到这个时刻也会执行定时操作。请核对下方预览中的日期。',
    'The timer acts at this cutoff even if the song is still playing. Check the date in the preview below.'
  )
  const fadeHelp = cn(
    '在预计停止前逐渐减小音量，不改变平时的音量设置。视频和受保护音轨不支持淡出。',
    'Gradually lower the volume before the timer ends without changing your usual volume. Unavailable for videos and protected audio.'
  )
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
        {mode === 0 && (
          <div className="sleep-option sleep-running">
            <span aria-live="polite">{cn('默认时长', 'Default')} · {s.prefs.sleepDefaultMinutes} {unit}</span>
            <button type="button" disabled={!validNumber || +minutes === s.prefs.sleepDefaultMinutes}
              data-tip={cn('仅预填下次新建的倒计时', 'Prefill the next timer only')}
              onClick={() => send({ type: 'settings', patch: { sleepDefaultMinutes: +minutes } })}>
              {cn('设为默认', 'Set as default')}
            </button>
          </div>
        )}
      </Reveal>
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
            <label className="sleep-finish" data-tip={cutoffHelp}>
              <input
                type="checkbox"
                checked={limited}
                aria-description={cutoffHelp}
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
      <div className="sleep-option" data-tip={fadeHelp}>
        <span>{cn('柔和淡出', 'Fade out')}</span>
        <Segments
          label={cn('淡出时长', 'Fade duration')}
          title={fadeHelp}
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
