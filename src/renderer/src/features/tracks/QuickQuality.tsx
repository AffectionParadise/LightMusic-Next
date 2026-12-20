import { BusyIcon } from '../../ui/BusyIcon'
import { useEffect, useRef, useState, type Ref } from 'react'
import { Icon } from '../../ui/Controls'
import { AudioLines, Check, LoaderCircle, ShieldCheck } from 'lucide-react'
import { active, type State } from '../../../../shared/model'
import { deliveredLevel, qualityName, type VerifiedQuality } from '../../../../shared/quality'
import { sourceName } from '../../../../shared/catalogue'
import { PopupMenu } from '../../ui/Popups'
import { QualityBadge } from './TrackBadges'

export function QuickQuality({ s, en, trigger }: { s: State; en: boolean; trigger?: Ref<HTMLButtonElement> }) {
  const recording = s.actualRecording || active(s)
  if (!recording?.source || recording.video) return null
  if (s.mePlayback) {
    const loading = s.mePlayback === 'loading'
    const provider = recording.source === 'XM' ? (en ? 'Ximalaya' : '喜马拉雅') : (en ? 'Missevan' : '猫耳')
    const label = loading
      ? en
        ? 'Connecting to ' + provider + '…'
        : '正在连接' + provider + '官方播放器…'
      : en
        ? provider + ' controls quality and uses system audio. Local effects, spectrum and exclusive output are unavailable.'
        : provider + '官方播放 · 原站控制音质，使用系统输出。本地音效、频谱和独占输出不可用。'
    return (
      <span className="quality-trigger me-playback" role="status" aria-label={label} data-tip={label}>
        {loading ? <BusyIcon size={17} inline={false} /> : <ShieldCheck size={17} />}
      </span>
    )
  }
  return (
    <QualityControl
      trigger={trigger}
      key={s.session + '-' + recording.id}
      id={recording.id}
      session={s.session}
      source={recording.source}
      playing={s.actualQuality}
      en={en}
    />
  )
}

function QualityControl({
  trigger,
  id,
  session,
  source,
  playing,
  en
}: {
  trigger?: Ref<HTMLButtonElement>
  id: string
  session: number
  source: string
  playing?: string
  en: boolean
}) {
  const cn = (zh: string, english: string) => (en ? english : zh)
  const title = cn('切换音质', 'Switch quality')
  const [anchor, open] = useState<HTMLButtonElement | null>(null)
  const [attempt, retry] = useState(0)
  const [options, show] = useState<VerifiedQuality[]>()
  const [error, fail] = useState('')
  const [pending, wait] = useState<VerifiedQuality>()
  const token = useRef('')
  const current = deliveredLevel(playing)

  useEffect(() => {
    if (!anchor) return
    const key = crypto.randomUUID()
    token.current = key
    show(undefined)
    fail('')
    wait(undefined)
    // Reserve a cancellable menu for this recording without starting a catalogue search.
    void window.light
      .findSources(session, key, true)
      .then(() => {
        if (token.current === key) return window.light.inspectSource(session, key, id)
      })
      .then((result) => {
        if (token.current === key) show(result?.verified || [])
      })
      .catch(() => {
        if (token.current === key) show([])
      })
    return () => {
      token.current = ''
      window.light.cancelSources(key)
    }
  }, [anchor, attempt, session, id])

  async function choose(option: VerifiedQuality) {
    const key = token.current
    if (!key || pending) return
    if (option.tier === current) {
      open(null)
      return
    }
    wait(option)
    fail('')
    const message = await window.light
      .send({ type: 'switchSource', token: key, id, session, quality: option.level })
      .catch(() => cn('切换失败，当前播放未变', 'Switch failed. Playback unchanged.'))
    if (token.current !== key) return
    wait(undefined)
    if (message) fail(message)
    else open(null)
  }

  return (
    <>
      <button
        ref={trigger}
        className="btn quality-trigger"
        aria-label={title}
        data-tip={[title, playing].filter(Boolean).join(' · ')}
        aria-expanded={!!anchor}
        aria-haspopup="menu"
        onClick={(e) => open(anchor ? null : e.currentTarget)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault()
            e.stopPropagation()
            open(e.currentTarget)
          }
        }}
      >
        {current ? (
          <QualityBadge track={{ source }} quality={playing} en={en} />
        ) : (
          <AudioLines size={18} aria-hidden />
        )}
      </button>
      {anchor && (
        <PopupMenu cls="quick-quality" label={title} anchor={anchor} close={() => open(null)}>
          <div className="quality-heading">
            <strong>{cn('本次播放音质', 'Track quality')}</strong>
            <small>{sourceName(source)}</small>
          </div>
          {!options ? (
            <div className="quality-status" role="status">
              <LoaderCircle className="source-spinner" size={16} />
              {cn('正在检测可用音质…', 'Checking available tiers…')}
            </div>
          ) : options.length === 0 ? (
            <div className="quality-status" role="status">
              {cn('暂未检测到可识别的音质', 'No verified quality available')}
            </div>
          ) : (
            options.map((o) => (
              <button
                key={o.tier}
                data-keep
                role="menuitemradio"
                disabled={!!pending}
                aria-checked={o.tier === current}
                aria-label={qualityName(o.tier, en)}
                data-tip={o.label}
                onClick={() => void choose(o)}
              >
                <QualityBadge track={{ source }} quality={o.label} en={en} probe />
                <span>{qualityName(o.tier, en)}</span>
                {pending === o ? (
                  <LoaderCircle size={16} className="source-spinner" />
                ) : current === o.tier ? (
                  <Check size={16} />
                ) : null}
              </button>
            ))
          )}
          {error && (
            <div role="alert" className="quality-status">
              {error}
            </div>
          )}
          {options && (
            <>
              <hr />
              <button data-keep role="menuitem" disabled={!!pending} onClick={() => retry((n) => n + 1)}>
                <Icon name="qualityCheck" size={16} />
                {cn('重新检测', 'Recheck quality')}
              </button>
            </>
          )}
        </PopupMenu>
      )}
    </>
  )
}
