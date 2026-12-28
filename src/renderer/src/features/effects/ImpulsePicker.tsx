import { ListViewport } from '../../ui/ListViewport'
import { BusyIcon } from '../../ui/BusyIcon'
import { Choice } from '../../ui/Popups'
import { useItemMenu } from '../../ui/useItemMenu'
import { Icon } from '../../ui/Controls'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Check, FileAudio } from 'lucide-react'
import type { Shared } from '../../lib/appContract'
import { importImpulse, impulseList, removeImpulse, type ImpulseInfo } from '../../audio/impulseLibrary'
import { impulseStatus, subscribeImpulse } from '../../audio/impulseNode'
import { SettingExplanation } from '../settings/SettingExplanation'

export function ImpulsePicker({ en, s, set }: Pick<Shared, 'en' | 's' | 'set'>) {
  const tr = (zh: string, english: string) => (en ? english : zh)
  const menu = useItemMenu()
  const selected = s.prefs.viperImpulse
  function toggle(id: string) {
    ask('')
    fail('')
    set({ viperImpulse: id === selected ? '' : id })
  }
  const status = useSyncExternalStore(subscribeImpulse, impulseStatus)
  const importer = useRef<HTMLButtonElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const [list, update] = useState<ImpulseInfo[]>([])
  const [confirm, ask] = useState('')
  const [error, fail] = useState('')
  const [busy, wait] = useState(true)
  const current = useRef(0)
  useEffect(() => {
    const token = ++current.current
    impulseList()
      .then((items) => {
        if (token === current.current) update(items)
      })
      .catch(() => {
        if (token === current.current) fail('storage')
      })
      .finally(() => {
        if (token === current.current) wait(false)
      })
    return () => {
      current.current++
    }
  }, [])
  async function add(file?: File) {
    if (!file || busy) return
    const token = current.current
    wait(true)
    fail('')
    ask('')
    try {
      const info = await importImpulse(file)
      if (token !== current.current) return
      update((items) => [info, ...items.filter((i) => i.id !== info.id)])
      set({ viperImpulse: info.id, viperWet: s.prefs.viperWet || 100 })
    } catch (e) {
      if (token === current.current)
        fail(e instanceof DOMException && e.name !== 'EncodingError' ? 'storage' : 'format')
    } finally {
      if (token === current.current) wait(false)
    }
  }
  async function remove(id: string) {
    if (id !== confirm) return ask(id)
    const token = current.current
    wait(true)
    fail('')
    try {
      await removeImpulse(id)
      if (token !== current.current) return
      update((items) => items.filter((i) => i.id !== id))
      if (id === selected) set({ viperImpulse: '' })
    } catch {
      if (token === current.current) fail('storage')
    } finally {
      if (token === current.current) {
        wait(false)
        ask('')
        requestAnimationFrame(() => importer.current?.focus())
      }
    }
  }
  const missing = selected && !busy && !list.some((i) => i.id === selected)
  const note =
    error === 'format'
      ? tr('无法读取。请选择有效、非静音的 WAV 或 IRS。', 'Choose a valid, non-silent WAV or IRS.')
      : error
        ? tr('无法访问本机脉冲库。', 'Local impulse library unavailable.')
        : busy
          ? tr('正在读取样本…', 'Reading samples…')
          : missing || status === 'failed'
            ? tr(
                '样本缺失或解码失败，卷积已旁路。请重新导入。',
                'Impulse missing or unreadable. Convolution bypassed. Import it again.'
              )
            : status === 'loading'
              ? tr('正在载入卷积…', 'Loading impulse…')
              : status === 'ready'
                ? tr('卷积已生效', 'Convolution active')
                : tr('卷积已旁路', 'Convolution bypassed')
  return (
    <div className="viper-ir" data-status={status}>
      <SettingExplanation
        pref="viperImpulse"
        title={tr('脉冲响应', 'Impulse response')}
        en={en}
        action={
          <div className="ir-action">
            <input
              type="file"
              hidden
              accept=".irs,.wav"
              ref={input}
              onChange={(e) => {
                void add(e.target.files?.[0])
                e.target.value = ''
              }}
            />
            <button ref={importer} className="pill" disabled={busy} onClick={() => input.current?.click()}>
              <Icon name="sampleImport" size={14} />
              {tr('导入样本', 'Import')}
            </button>
          </div>
        }
      />
      <ListViewport en={en} className="ir-list">
        {list.map(({ id, name, rate, channels, frames }) => (
          <div className="ir-item" key={id} {...menu.bind(id)}>
            {menu.render(id, name, (row) => (
              <>
                <Choice icon={selected === id ? 'clearSample' : 'open'} disabled={busy} click={() => toggle(id)}>
                  {selected === id ? tr('停用', 'Disable') : tr('使用', 'Use')}
                </Choice>
                <Choice icon="sampleDelete" danger disabled={busy} click={() => {
                  // 与行内按钮共用二次确认。
                  ask(id)
                  row.querySelector<HTMLButtonElement>(':scope > button:last-child')?.focus({ preventScroll: true })
                }}>
                  {tr('删除副本', 'Remove copy')}
                </Choice>
              </>
            ))}
            <button
              disabled={busy}
              aria-pressed={id === selected}
              onClick={() => toggle(id)}
            >
              {id === selected ? <Check size={16} aria-hidden /> : <FileAudio size={16} aria-hidden />}
              <span>
                <b>{name}</b>
                <small>
                  {rate / 1000} kHz · {channels === 2 ? tr('立体声', 'Stereo') : tr('单声道', 'Mono')} ·{' '}
                  {Math.round((frames * 1000) / rate)} ms
                </small>
              </span>
            </button>
            <button
              disabled={busy}
              aria-label={
                (id === confirm ? tr('确认删除', 'Confirm removal') : tr('删除副本', 'Remove copy')) +
                ' ' +
                name
              }
              onClick={() => void remove(id)}
              onBlur={() => ask('')}
            >
              {id === confirm ? tr('确认删除', 'Remove?') : <Icon name="sampleDelete" size={15} />}
            </button>
          </div>
        ))}
      </ListViewport>
      <small role="status" data-error={!!error || !!missing || status === 'failed'}>
        {!error && (busy || (!missing && status === 'loading')) && <BusyIcon />}
        {note}
      </small>
      {missing && (
        <button className="pill" onClick={() => set({ viperImpulse: '' })}>
          <Icon name="clearSample" size={15} />
            {tr('清除引用', 'Clear reference')}
        </button>
      )}
      <small>
        {tr(
          'WAV / IRS · 单声道或立体声 · 最长 4 秒 · 最大 8 MiB',
          'WAV / IRS · Mono or stereo · Up to 4 s and 8 MiB'
        )}
      </small>
    </div>
  )
}
