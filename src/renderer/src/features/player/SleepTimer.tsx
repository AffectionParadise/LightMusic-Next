import { Reveal } from '../../ui/Disclosure'
import { useEffect, useState } from 'react'
import { AlarmClock, ClockPlus, Hourglass, ListMusic, MoonStar, Timer, TimerReset } from 'lucide-react'
import { timerLabel, wallTime, type SleepPlan } from '../../../../core/sleepClock'
import { SpinnerField } from '../../ui/Inputs'
import { SettingExplanation } from '../settings/SettingExplanation'
import './sleep.css'

export function Countdown({ plan, en }: { plan: SleepPlan; en: boolean }) {
  const [now, tick] = useState(Date.now)
  useEffect(() => {
    if (!plan.timer) return
    const handle = setInterval(() => tick(Date.now()), 500)
    return () => clearInterval(handle)
  }, [plan.timer])
  return <span className="sleep-left">{timerLabel(plan, en, now)}</span>
}

export function SleepTimer({
  plan,
  en,
  send,
  dismiss
}: {
  dismiss?: React.ReactNode
  plan: SleepPlan
  en: boolean
  send: (value: number, mode?: string) => void
}) {
  const cn = (zh: string, eng: string) => (en ? eng : zh)
  const [mode, pick] = useState(0)
  const [minutes, enter] = useState('30')
  const [tracks, count] = useState('1')
  const [clock, at] = useState('23:00')
  const [finish, after] = useState(false)
  const active = !!(plan.timer || plan.remainingTracks)
  const presets = mode === 2 ? [1, 2, 3, 5, 10] : [10, 15, 30, 45, 60]
  const value = mode === 2 ? tracks : minutes
  const change = mode === 2 ? count : enter
  const limit = mode === 2 ? 99 : 1440
  const valid = mode === 1 ? !!wallTime(clock) : Number.isInteger(+value) && +value >= 1 && +value <= limit
  const unit = mode === 2 ? cn('首', 'tracks') : cn('分钟', 'min')
  const title = cn('定时停止', 'Sleep timer')
  function start() {
    if (mode === 1) send(wallTime(clock)!, finish ? 'at-end' : 'at')
    else send(+value, mode === 2 ? 'tracks' : finish ? 'finish' : '')
  }
  const date = plan.timer ? new Date(plan.timer) : undefined
  return (
    <section className="sleep-card">
      <div className="sleep-heading">
        <MoonStar size={20} />
        <b>{title}</b>
        <Reveal mode="inline" className="timer-count">{active && <Countdown plan={plan} en={en} />}</Reveal>
        {dismiss}
      </div>
      <Reveal>
        {active && (
          <div className="sleep-running">
            <p>
              {date
                ? date.toLocaleString(en ? 'en' : 'zh-CN', {
                    hour: '2-digit',
                    minute: '2-digit',
                    hour12: false,
                    month: 'short',
                    day: 'numeric'
                  }) + (plan.finishTrack ? cn(' 后听完当前曲目', ' · Finish track') : cn(' 暂停', ' · Pause'))
                : cn('手动切歌不计入曲数', 'Skipped tracks do not count')}
            </p>
            {plan.timer && plan.timer + 300000 - Date.now() <= 86400000 && (
              <button onClick={() => send(plan.timer! + 300000, plan.finishTrack ? 'at-end' : 'at')}>
                <ClockPlus size={15} aria-hidden="true" />
                {cn('+5 分钟', '+5 min')}
              </button>
            )}
          </div>
        )}
      </Reveal>
      <Reveal>
        {!active && (
          <>
            <div className="sleep-modes">
              {[Hourglass, AlarmClock, ListMusic].map((Icon, i) => (
                <button key={i} aria-pressed={mode === i} onClick={() => pick(i)}>
                  <Icon size={15} />
                  {[cn('倒计时', 'Duration'), cn('指定时刻', 'At time'), cn('按曲数', 'Tracks')][i]}
                </button>
              ))}
            </div>
            <Reveal>
              {mode !== 1 && (
                <div className="sleep-quick">
                  {presets.map((n) => (
                    <button key={n} aria-pressed={+value === n} onClick={() => change(String(n))}>
                      {n}
                      {mode === 2 && n === 1 ? cn(' · 本曲', ' · Now') : ''}
                    </button>
                  ))}
                </div>
              )}
            </Reveal>
            <Reveal>
              {mode !== 2 && (
                <label className="sleep-finish">
                  <input type="checkbox" checked={finish} onChange={() => after(!finish)} />
                  {cn('到点后听完当前曲目', 'Finish the playing track when time is up')}
                </label>
              )}
            </Reveal>
          </>
        )}
      </Reveal>
      <SettingExplanation
        pref="sleepTimer"
        title={active ? title : mode === 1 ? cn('本地时间', 'Local time') : unit}
        en={en}
        action={
          <>
            {!active &&
              (mode === 1 ? (
                <input
                  aria-label={cn('停止时刻', 'Stop at')}
                  type="time"
                  value={clock}
                  onChange={(e) => at(e.target.value)}
                />
              ) : (
                <SpinnerField label={unit} min={1} max={limit} value={value} change={change} />
              ))}
            <button
              className="tool-primary"
              disabled={!active && !valid}
              onClick={() => (active ? send(0) : start())}
            >
              {active ? (
                <>
                  <TimerReset size={15} aria-hidden="true" />
                  {cn('取消定时', 'Cancel timer')}
                </>
              ) : (
                <>
                  <Timer size={15} aria-hidden="true" />
                  {cn('开始计时', 'Start timer')}
                </>
              )}
            </button>
          </>
        }
      />
      <Reveal>
        {!active &&
          (!valid ? (
            <p role="alert">
              {mode === 1
                ? cn('请输入有效时间', 'Enter a time')
                : cn('请输入整数', 'Whole numbers only') + ' · 1–' + limit}
            </p>
          ) : (
            mode === 1 && (
              <p>
                {new Date(wallTime(clock)!).getDate() === new Date().getDate()
                  ? cn('今天', 'Today')
                  : cn('明天', 'Tomorrow')}{' '}
                · {clock}
              </p>
            )
          ))}
      </Reveal>
    </section>
  )
}
