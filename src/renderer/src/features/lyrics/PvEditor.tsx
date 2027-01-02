import { useLayoutEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { ArrowUpFromLine, LoaderCircle, Square } from 'lucide-react'
import type { Decision } from '../../../../shared/decision'
import { active, type State } from '../../../../shared/model'
import { isPvRequest, type PvResponse } from '../../../../shared/pvEditor'
import { Icon } from '../../ui/Controls'
import { ColorPicker } from '../../ui/ColorPicker'
import { DecisionDialog } from '../../ui/DecisionDialog'
import { openModal } from '../../ui/modalMotion'
import './pvEditor.css'

export type PvLaunch = { storage: MessagePort; project: unknown; prefs: unknown; release: () => void }
type Props = { launch: PvLaunch; s: State; example: State['lines']; day: boolean; reduce: boolean; en: boolean; close: () => void }

// 确认文案、操作范围和风险样式由主界面决定。内嵌页只能选择已经登记的操作。
function editorDecision(action: unknown, en: boolean): Decision | undefined {
  const t = (zh: string, english: string) => en ? english : zh
  switch (action) {
    case 'reset': return {
      kind: 'warning', danger: true, title: t('重置文字 PV 工程？', 'Reset this Text PV project?'),
      description: t('将清空歌词、歌曲信息、已载入的音轨、镜头、导出范围、样式和撤销记录。此操作无法撤销。曲库和另存的工程文件会保留。',
        'This clears the lyrics, metadata, loaded audio, shots, range, styling and undo history. You can’t undo this. Your library and saved project files are kept.'),
      confirm: t('重置工程', 'Reset project')
    }
    case 'lyrics': return {
      kind: 'edit', title: t('替换当前歌词？', 'Replace these lyrics?'),
      description: t('将用导入的歌词重新编排时间、镜头和导出范围。可通过时间轴上的「撤销」恢复。',
        'Importing replaces the lyrics, timing, shots and export range. Use Undo on the timeline to restore them.'),
      confirm: t('替换歌词', 'Replace lyrics')
    }
    case 'empty': return {
      kind: 'warning', title: t('导出没有歌词的画面？', 'Export without lyrics?'),
      description: t('当前没有可显示的歌词。继续导出的画面将不包含歌词文字。', 'There are no lyric lines to show. The exported frames will contain no lyrics.'),
      confirm: t('继续导出', 'Continue export'), cancel: t('返回编辑', 'Back to editing')
    }
    case 'silent': return {
      kind: 'audio', title: t('导出无声视频？', 'Export without audio?'),
      description: t('当前工程没有音轨。要在视频中包含音乐，请先载入本地音乐。', 'No audio is loaded. Load a local track first to include music.'),
      confirm: t('无声导出', 'Export without audio')
    }
    case 'stop': return {
      kind: 'warning', title: t('停止本次导出？', 'Stop exporting?'),
      description: t('将放弃未完成的输出。已保存的文件不受影响。', 'The unfinished output will be discarded. Saved files will be kept.'),
      confirm: t('停止导出', 'Stop export'), cancel: t('继续导出', 'Keep exporting')
    }
    case 'discard': return {
      kind: 'warning', danger: true, title: t('自动保存失败', 'Autosave failed'),
      description: t('返回会丢失尚未保存的修改。你可以留在编辑器，使用「另存为」保存工程文件。',
        'Leaving will discard unsaved changes. Stay in the editor and use Save as to keep a project file.'),
      confirm: t('放弃并返回', 'Discard and leave'), cancel: t('继续编辑', 'Keep editing')
    }
    case 'about': return {
      kind: 'settings', title: t('文字 PV 使用说明', 'About Text PV'),
      description: t('歌词与音频在本机处理。输出的视频和图片归制作者所有，所用歌词和音乐的权利归各自的权利人所有。',
        'Processing stays on this device. You own your output. Rights to lyrics and music remain with their respective owners.'),
      items: [
        { title: 'JIZURA 0.13.0 · © 2026 hakoniwa · MIT', detail: 'https://github.com/852wa/JIZURA' },
        { title: 'MP4 · mp4-muxer · MIT', detail: 'Google Fonts · SIL Open Font License 1.1' }
      ]
    }
  }
}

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

function editorColors(frame: HTMLIFrameElement) {
  const style = getComputedStyle(frame)
  const color = (key: string) => style.getPropertyValue('--' + key).trim()
  return {
    accent: color('accent'), text: color('fg'), background: color('base'), onAccent: color('on-accent'),
    tone: color('dialog-tone')
  }
}

export function PvEditor({ launch, s, example, en, day, reduce, close }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const wire = useRef<MessagePort | undefined>(undefined)
  const [source] = useState(() => song(s, example))
  const [progress, status] = useState('')
  const [ready, loaded] = useState(false)
  const [busy, exporting] = useState(false)
  const [cancellable, allowStop] = useState(false)
  const [question, ask] = useState<{ id: number; spec: Decision }>()
  const prompt = useRef(false)
  const [failed, failure] = useState(false)
  const [picker, pick] = useState<{ id: number; title: string; value: string }>()
  const chosen = useRef<string | undefined>(undefined)
  const tokens = useRef(new Set<string>())
  const relay = useRef<MessagePort | undefined>(undefined)
  const quick = useRef<'idle' | 'requested' | 'started'>('idle')
  const t = (zh: string, english: string) => en ? english : zh
  function leave() {
    if (!ready) close()
    else wire.current?.postMessage('leave')
  }
  useLayoutEffect(() => {
    const modal = dialog.current!
    openModal(modal)
    const timeout = window.setTimeout(() => failure(true), 15000)
    modal.addEventListener('pv-ready', () => clearTimeout(timeout), { once: true })
    return () => {
      clearTimeout(timeout)
      // 从子帧按 Esc 时，原生对话框关闭后焦点仍可能留在即将销毁的子帧。
      // 先在当前对话框内交还给宿主，避免卸载子帧时连宿主文档也失焦。
      const editor = modal.querySelector('iframe')
      if (modal.open && editor && document.activeElement === editor && document.hasFocus())
        modal.querySelector<HTMLButtonElement>('.pv-top .fx-back')?.focus({ preventScroll: true })
      modal.close()
      wire.current?.close()
      wire.current = undefined
      relay.current?.close()
      // 草稿转发随编辑器立即停止。关闭通知及端口释放由拥有参数帧和预览的宿主完成。
      launch.storage.onmessage = null
      launch.release()
      for (const token of tokens.current) void window.light.pvEditor({ type: 'cancel', token })
      tokens.current.clear()
    }
  }, [launch])

  const { corners, cardMaterial, cardTint } = s.prefs
  const sentAppearance = useRef('')
  const appearanceOf = (frame: HTMLIFrameElement) =>
    ({ day, reduce, corners, cardMaterial, cardTint, colors: editorColors(frame) })
  useLayoutEffect(() => {
    const frame = dialog.current?.querySelector('iframe')
    const port = wire.current
    if (!ready || !frame || !port) return
    // 封面取色和弹窗场景可能晚于主题切换。只同步最终色值，保留原端口上的草稿、预览和导出。
    const update = () => {
      if (wire.current !== port) return
      const appearance = appearanceOf(frame)
      const key = JSON.stringify(appearance)
      if (sentAppearance.current === key) return
      sentAppearance.current = key
      port.postMessage({ appearance })
    }
    const observer = new MutationObserver(update)
    const main = frame.closest('main')
    if (main) observer.observe(main, { attributeFilter: ['style'] })
    observer.observe(document.documentElement, { attributeFilter: ['style'] })
    update()
    return () => observer.disconnect()
  }, [ready, day, reduce, corners, cardMaterial, cardTint])

  function connect(frame: HTMLIFrameElement) {
    if (!frame.contentWindow || wire.current) return
    const { port1, port2 } = new MessageChannel()
    wire.current = port1
    quick.current = 'idle'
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
        if (output || (input.quick && quick.current !== 'requested')) return { status: 'error' }
        if (input.quick) quick.current = 'started'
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
      // 草稿写入可能在确认框打开期间回报。只有本次导出结束才能撤销尚未使用的快速导出请求。
      else if (data === 'quick-finished') quick.current = 'idle'
      else if (typeof data?.status === 'string') {
        status(data.status.slice(0, 128))
        exporting(!!data.busy)
        allowStop(!!data.busy && !!data.cancellable)
      } else if (Number.isSafeInteger(data?.id)) {
        if (data.request?.type === 'confirm') {
          const spec = editorDecision(data.request.action, en)
          if (spec && !prompt.current) {
            prompt.current = true
            ask({ id: data.id, spec })
          } else port1.postMessage({ id: data.id, result: false })
          return
        }
        if (data.request?.type === 'color') {
          const { title, value } = data.request
          if (!prompt.current && document.activeElement === frame && typeof title === 'string' && title.length <= 64 &&
            typeof value === 'string' && /^#[\da-f]{6}$/i.test(value)) {
            chosen.current = undefined
            prompt.current = true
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
    const appearance = appearanceOf(frame)
    sentAppearance.current = JSON.stringify(appearance)
    frame.contentWindow.postMessage({
      pv: true, en, song: source, project: launch.project, prefs: launch.prefs, ...appearance
    }, '*', [port2, draft.port2])
  }

  return <><dialog className="pv-editor" ref={dialog} aria-label={t('文字 PV 编辑器', 'Text PV editor')}
    onCancel={e => { e.preventDefault(); leave() }} onKeyDown={e => e.stopPropagation()}>
    <div className="pv-top fx-toolbar">
      <button className="fx-back" onClick={leave} aria-label={t('返回文字 PV 参数', 'Back to Text PV')}
        data-tip={t('返回文字 PV 参数 · Esc', 'Back to Text PV · Esc')}>
        <Icon name="back" size={18} /><span>{t('返回', 'Back')}</span>
      </button>
      <h2>{t('文字 PV 编辑器', 'Text PV editor')}</h2>
      <span className="fx-family">Folium</span>
      <span className="pv-result" role="status" data-tip={progress || undefined}>
        {busy && <LoaderCircle size={15} aria-hidden />}
        <span>{!ready ? failed ? t('编辑器未能载入', 'Editor unavailable')
          : t('正在打开工程…', 'Opening…') : progress || t('编辑将自动保存', 'Autosave on')}</span>
      </span>
      {cancellable ? <button className="pill" onClick={leave}>
        <Square size={15} aria-hidden />{t('停止导出', 'Stop export')}
      </button> :
      <button className="pill primary" disabled={!ready || busy}
        data-tip={t('使用当前设置导出 MP4。首次选择位置，之后复用本次打开应用时选过的目录，同名自动编号。',
          'Export MP4 using the current settings. Reuse the folder selected this session and number duplicate names.')}
        onClick={() => {
          if (!wire.current || quick.current !== 'idle') return
          quick.current = 'requested'
          wire.current.postMessage('quick')
        }}>
        <ArrowUpFromLine size={16} aria-hidden />{t('快速导出 MP4', 'Quick MP4')}
      </button>}
    </div>
    {/* 内外配色方案保持一致，Chromium 才能透出宿主的弹窗背景。 */}
    <iframe aria-label={t('文字 PV 工作区', 'Text PV workspace')} sandbox="allow-scripts"
      style={{ colorScheme: day ? 'light' : 'dark' }}
      src="light://folia/pv.html" onLoad={e => connect(e.currentTarget)} />
  </dialog>
  {question && <DecisionDialog spec={question.spec} en={en} finish={answer => {
    prompt.current = false
    flushSync(() => ask(undefined))
    dialog.current?.querySelector('iframe')?.focus({ preventScroll: true })
    wire.current?.postMessage({ id: question.id, result: answer === 'confirm' })
  }} />}
  {picker && <ColorPicker title={picker.title} value={picker.value} en={en}
    change={value => { chosen.current = value }}
    close={() => {
      prompt.current = false
      // 先关闭原生模态框再通知内嵌页，避免色块回焦时页面仍不可交互。
      flushSync(() => pick(undefined))
      dialog.current?.querySelector('iframe')?.focus({ preventScroll: true })
      wire.current?.postMessage({ id: picker.id, result: chosen.current })
    }} />}
  </>
}
