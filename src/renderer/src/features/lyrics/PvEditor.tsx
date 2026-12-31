import { useLayoutEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { active, type State } from '../../../../shared/model'
import { isPvRequest, type PvResponse } from '../../../../shared/pvEditor'
import { Icon } from '../../ui/Controls'
import { ColorPicker } from '../../ui/ColorPicker'
import './pvEditor.css'

export type PvLaunch = { storage: MessagePort; project: unknown; prefs: unknown }
type Props = { launch: PvLaunch; s: State; example: State['lines']; day: boolean; reduce: boolean; en: boolean; close: () => void }

function song(s: State, example: State['lines']) {
  const t = active(s)
  const rows = !t ? example : s.lines
  const lyrics = rows.map(line => {
    if (!(line.time >= 0)) return line.text
    const cs = Math.round(line.time * 100)
    const mm = String(Math.floor(cs / 6000)).padStart(2, '0')
    const ss = ((cs % 6000) / 100).toFixed(2).padStart(5, '0')
    return '[' + mm + ':' + ss + ']' + line.text
  }).join('\n')
  return { title: t?.title || 'LightMusic', artist: t?.artist ?? '', lyrics, track: t?.id, session: s.session }
}

export function PvEditor({ launch, s, example, en, day, reduce, close }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const wire = useRef<MessagePort | undefined>(undefined)
  const [source] = useState(() => song(s, example))
  const [progress, status] = useState('')
  const [ready, loaded] = useState(false)
  const [busy, exporting] = useState(false)
  const [failed, failure] = useState(false)
  const [picker, pick] = useState<{ id: number; title: string; value: string }>()
  const chosen = useRef<string | undefined>(undefined)
  const tokens = useRef(new Set<string>())
  const relay = useRef<MessagePort | undefined>(undefined)
  const quick = useRef(false)
  const t = (zh: string, english: string) => en ? english : zh
  function leave() {
    if (!ready) close()
    else wire.current?.postMessage('leave')
  }
  useLayoutEffect(() => {
    const modal = dialog.current!
    modal.showModal()
    const timeout = window.setTimeout(() => failure(true), 15000)
    modal.addEventListener('pv-ready', () => clearTimeout(timeout), { once: true })
    return () => {
      clearTimeout(timeout)
      modal.close()
      wire.current?.close()
      wire.current = undefined
      relay.current?.close()
      launch.storage.postMessage('closed')
      launch.storage.close()
      for (const token of tokens.current) void window.light.pvEditor({ type: 'cancel', token })
      tokens.current.clear()
    }
  }, [launch])

  function connect(frame: HTMLIFrameElement) {
    if (!frame.contentWindow || wire.current) return
    const { port1, port2 } = new MessageChannel()
    wire.current = port1
    const style = getComputedStyle(frame)
    const color = (key: string) => style.getPropertyValue('--' + key).trim()
    let output = ''
    const audio = crypto.randomUUID()
    // 沙箱只能请求本次打开的本地录音。文件选择、保存目录和会话标识均留在受信任的宿主。
    async function handle(input: unknown): Promise<PvResponse> {
      if (input === 'audio') {
        if (!source.track || tokens.current.has(audio)) return { status: 'unavailable' }
        tokens.current.add(audio)
        try {
          return await window.light.pvEditor({ type: 'audio', token: audio, session: source.session, track: source.track })
        } finally { tokens.current.delete(audio) }
      }
      if (!isPvRequest(input) || input.type === 'audio') return { status: 'error' }
      const { token, type } = input
      if (type === 'begin') {
        if (output || (input.quick && !quick.current)) return { status: 'error' }
        quick.current = false
        tokens.current.add(token)
        output = token
      }
      if (token !== output) return { status: 'error' }
      const response = await window.light.pvEditor(input)
      if (response.status !== 'ok' || type === 'finish' || type === 'cancel') {
        tokens.current.delete(token)
        output = ''
      }
      return response
    }
    port1.onmessage = async ({ data }) => {
      if (wire.current !== port1) return
      if (data === 'ready') {
        dialog.current?.dispatchEvent(new Event('pv-ready'))
        loaded(true)
        failure(false)
        frame.focus()
      } else if (data === 'preview') {
        const current = await window.light.initial()
        if (wire.current === port1 && current.playing && current.session === source.session)
          await window.light.send({ type: 'toggle' })
      } else if (data === 'close') close()
      else if (typeof data?.status === 'string') {
        status(data.status.slice(0, 128))
        exporting(!!data.busy)
        if (!data.busy) quick.current = false
      } else if (Number.isSafeInteger(data?.id)) {
        if (data.request?.type === 'color') {
          const { title, value } = data.request
          if (document.activeElement === frame && typeof title === 'string' && title.length <= 64 &&
            typeof value === 'string' && /^#[\da-f]{6}$/i.test(value)) {
            chosen.current = undefined
            pick({ id: data.id, title, value })
          } else port1.postMessage({ id: data.id })
          return
        }
        try {
          const result = await handle(data.request)
          if (wire.current === port1) port1.postMessage({ id: data.id, result })
        } catch {
          port1.postMessage({ id: data.id, result: { status: 'error' } })
        }
      }
    }
    const draft = new MessageChannel()
    relay.current = draft.port1
    draft.port1.onmessage = event => {
      if (wire.current === port1 && event.data?.request) launch.storage.postMessage(event.data)
    }
    launch.storage.onmessage = event => draft.port1.postMessage(event.data)
    frame.contentWindow.postMessage({
      pv: true, day, en, reduce, song: source, project: launch.project, prefs: launch.prefs,
      colors: { accent: color('accent'), text: color('fg'), background: color('base'), onAccent: color('on-accent') }
    }, '*', [port2, draft.port2])
  }

  return <><dialog className="pv-editor" ref={dialog} aria-label={t('文字 PV 编辑器', 'Text PV editor')}
    onCancel={e => { e.preventDefault(); leave() }} onKeyDown={e => e.stopPropagation()}>
    <div className="pv-top">
      <button className="pill" onClick={leave} aria-label={t('返回文字 PV 参数', 'Back to Text PV')}>
        <Icon name="back" size={17} />{t('返回', 'Back')}
      </button>
      <h2>{t('文字 PV', 'Text PV')}</h2>
      <span className="pv-result" role="status">{!ready ? failed ? t('编辑器未能载入', 'Editor unavailable')
        : t('正在打开工程…', 'Opening…') : progress || t('编辑将自动保存', 'Autosave on')}</span>
      <button className="pill primary" disabled={!ready || busy}
        data-tip={t('使用当前设置导出 MP4。首次选择位置，之后复用本次打开应用时选过的目录，同名自动编号。',
          'Export MP4 using the current settings. Reuse the folder selected this session and number duplicate names.')}
        onClick={() => { quick.current = true; wire.current?.postMessage('quick') }}>
        {t('一键导出', 'Quick export')}
      </button>
    </div>
    <iframe aria-label={t('文字 PV 工作区', 'Text PV workspace')} sandbox="allow-scripts"
      src="light://folia/pv.html" onLoad={e => connect(e.currentTarget)} />
  </dialog>
  {picker && <ColorPicker title={picker.title} value={picker.value} en={en}
    change={value => { chosen.current = value }}
    close={() => {
      // 先关闭原生模态框再通知内嵌页，避免色块回焦时页面仍不可交互。
      flushSync(() => pick(undefined))
      dialog.current?.querySelector('iframe')?.focus({ preventScroll: true })
      wire.current?.postMessage({ id: picker.id, result: chosen.current })
    }} />}
  </>
}
