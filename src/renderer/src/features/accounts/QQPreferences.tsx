import { ListViewport } from '../../ui/ListViewport'
import { useEffect, useRef, useState } from 'react'
import type { MusicPreferences, MusicPreferenceChange } from '../../../../shared/sourceAccounts'
import { Btn } from '../../ui/Btn'
import { Icon } from '../../ui/Controls'
import { askUser } from '../../ui/DecisionDialog'
import { Slider } from '../../ui/Inputs'
import { Layer, useDialogFocus, useLayerClosing } from '../../ui/Popups'
import { Segments } from '../../ui/Segments'
import { accountError, currentSession, requestAccount } from './session'
import './qqPreferences.css'

const names: Record<string, [string, string]> = {
  10008: ['歌曲熟悉度', 'Familiarity'],
  10009: ['音乐情绪', 'Mood'],
  10010: ['翻唱与现场', 'Covers and live tracks'],
  10007: ['纯音乐', 'Instrumental'],
  10003: ['普通话', 'Mandarin'],
  10004: ['英语', 'English'],
  10006: ['日语', 'Japanese'],
  10005: ['韩语', 'Korean'],
  10011: ['粤语', 'Cantonese'],
  10012: ['AI 音乐', 'AI music']
}
const choices = [25, 50, 75]
const snap = (n: number) => Math.abs(n - 50) <= 4 ? 50 : n
type Props = { en: boolean; revision: number }

export function QQPreferences({ disabled, ...props }: Props & { disabled: boolean }) {
  const [open, show] = useState(false)
  return (
    <>
      <button type="button" className="pill qq-preferences-launch" disabled={disabled}
        aria-haspopup="dialog" onClick={() => show(true)}>
        {props.en ? 'Music preferences' : '音乐偏好'}
      </button>
      <Layer portal>
        {open && <Preferences key={props.revision} {...props} close={() => show(false)} />}
      </Layer>
    </>
  )
}

function Preferences({ en, revision, close }: Props & { close: () => void }) {
  const t = (cn: string, english: string) => en ? english : cn
  const dialog = useDialogFocus<HTMLElement>('qq-preferences', '.qq-preferences-launch')
  const closing = useLayerClosing()
  const [profile, load] = useState<MusicPreferences>()
  const [draft, setDraft] = useState<Record<string, number>>({})
  const [attempt, retry] = useState(0)
  const [phase, setPhase] = useState<'reading' | 'ready' | 'saving' | 'failed'>('reading')
  const [message, report] = useState('')
  const alive = useRef(false)
  const session = { source: 'QQ', revision } as const
  useEffect(() => {
    if (closing) return
    alive.current = true
    const q = { source: 'QQ', revision, op: 'musicPreferences' } as const
    let current = true
    const wanted = () => current && currentSession(q)
    void requestAccount(q, wanted).then(result => {
      if (!wanted()) return
      if (!result.preferences || result.error) {
        report(accountError(result.error ?? 'unavailable', en))
        setPhase('failed')
        return
      }
      load(result.preferences)
      setDraft({})
      report('')
      setPhase('ready')
    }).catch(() => {
      if (wanted()) {
        report(accountError('network', en))
        setPhase('failed')
      }
    })
    return () => {
      current = false
      alive.current = false
    }
  }, [revision, attempt, closing, en])

  const changes: MusicPreferenceChange[] = []
  for (const { key, score: from } of profile?.profiles ?? []) {
    if (draft[key] === undefined) continue
    const score = snap(draft[key])
    if (score !== from) changes.push({ key, from, score })
  }
  const editable = phase === 'ready' && !!profile?.writable
  const title = t('音乐偏好', 'Music preferences')
  const scope = t('私人 FM、猜你喜欢和每日推荐共用这份偏好。', 'Personal radio, For you radio and Daily mix share these preferences.')
  function update(key: string, value: number) {
    report('')
    setDraft(prev => ({ ...prev, [key]: value }))
  }
  async function save() {
    if (!editable || !changes.length) return
    const wanted = () => alive.current && currentSession(session)
    const answer = await askUser({
      kind: 'settings', title: t('保存到 QQ 音乐？', 'Save to QQ Music?'),
      description: scope + t('将修改 ' + changes.length + ' 项云端偏好。', ' This updates ' + changes.length + ' settings on your account.'),
      confirm: t('确认保存', 'Confirm save')
    })
    if (answer !== 'confirm' || !wanted()) return
    dialog.current?.focus({ preventScroll: true })
    setPhase('saving')
    const result = await requestAccount({ ...session, op: 'musicPreferences', changes }, wanted).catch(() => undefined)
    if (!wanted()) return
    if (!result?.preferences || result.error) {
      report(result?.error === 'changed'
        ? t('云端偏好已变化，请重新读取后核对。', 'Preferences changed elsewhere. Reload and review them.')
        : t('无法确认保存结果，请重新读取核对。未自动重试。', 'Save not confirmed. Reload to check. No automatic retry.'))
      setPhase('failed')
      return
    }
    load(result.preferences)
    setDraft({})
    report(t('已保存并核对云端偏好。', 'Saved and verified on QQ Music.'))
    setPhase('ready')
  }
  const status = phase === 'reading' ? t('正在读取…', 'Loading…') :
    phase === 'saving' ? t('正在保存并核对…', 'Saving and checking…') :
      message || (profile && !profile.writable ? t('平台数据不完整，只能查看。', 'Incomplete data. View only.') : '')
  const leave = () => { if (phase !== 'saving') close() }
  return (
    <div className="backdrop" onMouseDown={e => { if (e.target === e.currentTarget) leave() }}>
      <section className="dialog qq-preferences" ref={dialog} role="dialog" aria-modal="true" aria-label={title}
        tabIndex={-1} onKeyDown={e => {
          if (e.key === 'Escape' && !e.nativeEvent.isComposing) {
            e.stopPropagation()
            leave()
          }
        }}>
        <div className="row">
          <h2>{title}</h2>
          <div className="grow" />
          <Btn title={t('关闭', 'Close')} disabled={phase === 'saving'} click={leave}><Icon name="close" /></Btn>
        </div>
        <ListViewport en={en} className="body scroll">
          <p>{scope} {t(
            '滑块越靠右，偏好越强。松开或移出焦点时，46–54 会回到中间值 50。「恢复默认」将所有项目调回中间值，确认保存后才写入 QQ 音乐。',
            'Move right for a stronger preference. Values from 46 to 54 return to 50 on release or blur. Reset centers all preferences. Only a confirmed save updates QQ Music.'
          )}</p>
          {profile?.profiles.map(({ key, name, score }) => {
            const label = names[key]?.[Number(en)] ?? name
            const value = draft[key] ?? score
            if (key === '10008' || key === '10009') return (
              <div className="qq-preference-choice" key={key}>
                <span>{label}</span>
                <Segments label={label} value={Math.sign(value - 50) + 1} disabled={choices.map(() => !editable)}
                  items={key === '10008' ? (en ? ['Explore', 'Keep', 'Familiar'] : ['更探索', '保持现状', '更熟悉']) :
                    (en ? ['Sadder', 'Keep', 'Happier'] : ['更伤感', '保持现状', '更欢快'])}
                  change={i => update(key, choices[i])} />
              </div>
            )
            // 允许键盘逐步越过中心，提交时再吸附。
            const settle = () => setDraft(prev => prev[key] === undefined ? prev : { ...prev, [key]: snap(prev[key]) })
            return (
              <div key={key} onBlur={settle} onPointerUp={settle}>
                <Slider label={label} value={Math.min(99, Math.max(1, value))} disabled={!editable}
                  min={1} max={99} neutral={50} change={n => update(key, n)} />
              </div>
            )
          })}
        </ListViewport>
        <div className="qq-preference-footer">
          <span role="status">{status}</span>
          {phase === 'failed' ? (
            <button type="button" className="pill primary" onClick={() => {
              dialog.current?.focus({ preventScroll: true })
              setPhase('reading')
              retry(n => n + 1)
            }}>{t('重新读取', 'Reload')}</button>
          ) : (
            <>
              <button type="button" className="pill" disabled={!editable} onClick={() => {
                report('')
                setDraft(Object.fromEntries((profile?.profiles ?? []).map(row => [row.key, 50])))
              }}>{t('恢复默认', 'Reset')}</button>
              <button type="button" className="pill primary" disabled={!editable || !changes.length}
                onClick={() => void save()}>{t('保存', 'Save')}</button>
            </>
          )}
        </div>
      </section>
    </div>
  )
}
