import { createRoot } from 'react-dom/client'
import { Hints } from '../../renderer/src/ui/Tooltip'
import { hintTitles } from '../../renderer/src/ui/hintTitles'
import { trackFile, readProject, requests, saveFile, saveTarget } from './files'
import { localize } from './labels'
import './workspace.css'

const byId = id => document.getElementById(id)
const engine = window.J

function ask(text) {
  const dialog = document.createElement('dialog')
  const label = document.createElement('p')
  label.textContent = text
  dialog.className = 'pv-question'
  dialog.append(label)
  for (const [value, title] of [['no', '取消'], ['yes', '继续']]) {
    const button = document.createElement('button')
    button.onclick = () => dialog.close(value)
    button.textContent = document.documentElement.lang === 'en' ? value === 'yes' ? 'Continue' : 'Cancel' : title
    if (value === 'yes') button.className = 'primary'
    dialog.append(button)
  }
  document.body.append(dialog)
  dialog.showModal()
  return new Promise(resolve => {
    dialog.onclose = () => { dialog.remove(); resolve(dialog.returnValue === 'yes') }
  })
}

function addControls(locked) {
  const label = document.createElement('label')
  label.className = 'pv-tools'
  const check = document.createElement('input')
  check.type = 'checkbox'
  check.id = 'pvLock'
  check.checked = locked
  label.append(check, '全局导出设置')
  label.dataset.tip = '跨歌曲沿用比例、分辨率、帧率、背景和留中设置。逐句范围仍保留在本曲。'
  const wave = document.createElement('button')
  wave.id = 'pvWav'
  wave.textContent = '提取 WAV'
  wave.dataset.tip = '按当前导出范围保存无损音轨。未选择范围时保存整段原音频。'
  byId('audioFile').closest('.row').append(wave)
  byId('outRes').closest('.fields').before(label)
  const simple = label.cloneNode(true)
  const mirror = simple.querySelector('input')
  mirror.id = 'pvLockEasy'
  byId('eRes').closest('.fields').before(simple)
  return { wave, check, mirror }
}

function start(config, port, storage) {
  const { colors, project, prefs, song, en, day } = config
  const t = (zh, english) => en ? english : zh
  const html = document.documentElement
  html.spellcheck = false
  for (const [key, value] of Object.entries(colors)) {
    if (value && CSS.supports('color', value)) html.style.setProperty('--pv-' + key, value)
  }
  html.classList.toggle('pv-day', day)
  html.classList.toggle('pv-still', config.reduce || matchMedia('(prefers-reduced-motion: reduce)').matches)
  const request = requests(port)
  const store = requests(storage)
  // 沙箱禁止提交表单。保留上游对话框的关闭事件与返回值，不授予表单、下载或跳转权限。
  for (const button of document.querySelectorAll('dialog.terms form[method=dialog] button')) {
    button.type = 'button'
    button.addEventListener('click', () => button.closest('dialog').close(button.value))
  }
  for (const label of document.querySelectorAll('label.file')) {
    label.tabIndex = 0
    label.setAttribute('role', 'button')
    label.onkeydown = e => {
      if (e.isComposing || !['Enter', ' '].includes(e.key)) return
      e.preventDefault()
      e.stopPropagation()
      label.querySelector('input').click()
    }
  }
  engine.colorButton = (container, label, value) => {
    const title = en ? ({ 背景: 'Background', 文字: 'Text', 辅助: 'Secondary', 强调色: 'Accent', 错位色A: 'Offset A', 错位色B: 'Offset B' })[label] || label : label
    const input = document.createElement('input')
    input.type = 'hidden'
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'pv-swatch'
    button.setAttribute('aria-haspopup', 'dialog')
    const set = color => {
      input.value = color
      button.style.setProperty('--sample', color)
      button.setAttribute('aria-label', title + ' ' + color)
      button.dataset.tip = color.toUpperCase()
    }
    set(value)
    button.onclick = async () => {
      const color = await request({ type: 'color', title, value: input.value })
      if (!button.isConnected) return
      button.focus({ preventScroll: true })
      if (typeof color !== 'string' || !/^#[\da-f]{6}$/i.test(color)) return
      set(color)
      input.dispatchEvent(new Event('input'))
    }
    container.append(title, input, button)
  }
  const state = engine.ui
  const api = engine.uiApi
  let saving = false
  let closing = false
  let quick = false
  let extracting = false
  let sourceRevision = 0
  const status = (message, busy = false) => port.postMessage({ status: message, busy })
  const problem = message => { api.toast(message); status(message) }
  const busy = () => saving || !!state.exporting
  const { wave, check, mirror } = addControls(prefs?.lock !== false)
  if (en) localize()
  // 旧版单曲编排只有视觉参数。第一次进入时采用未截断的歌词和时间戳。
  engine.opening = {
    title: song.title, artist: song.artist, lyrics: song.lyrics, seed: 20260922, timingOrder: 2,
    aspect: '16:9', res: 1080, fps: 24, playRes: 1440, playFps: 60, ...project
  }
  engine.ask = message => ask(t(message, message.startsWith('未载入')
    ? 'No audio is loaded. Export a silent MP4?' : 'Replace lyrics, timing, shots and export range? You can undo this.'))
  engine.previewStarted = () => port.postMessage('preview')
  engine.readProject = readProject
  engine.busy = () => saving || closing
  // 如果解码中途改选了本机音乐，只能使用最后一次选择的音轨，不能拿上一首的缓存开始编码。
  let extraction
  engine.audioReady = async () => {
    if (extracting) await extraction
    let job
    do {
      job = engine.audioJob
      await job
    } while (job !== engine.audioJob)
    return !closing && !busy()
  }
  engine.progress = percent => status(t('正在导出 ', 'Exporting ') + Math.min(99, Math.max(1, Math.round(percent * 100))) + '%', true)
  engine.done = message => { quick = false; status(message) }
  engine.openMovie = async name => {
    saving = true
    status(t('准备导出…', 'Preparing…'), true)
    try {
      const file = await saveTarget(request, name, quick)
      if (!file) status(t('已取消保存', 'Save cancelled'))
      return file
    } catch (e) {
      problem(e.message)
    } finally {
      quick = false
      saving = false
    }
  }
  engine.storeFile = async (name, data) => {
    if (saving) return 'declined'
    saving = true
    status(t('正在保存文件…', 'Saving…'), true)
    try {
      const saved = await saveFile(request, name, data, state.exporting?.signal)
      status(saved ? t('已保存 ', 'Saved ') + saved : t('已取消保存', 'Save cancelled'))
      return saved ? 'saved' : 'declined'
    } catch (e) {
      problem(e.message)
      return 'failed'
    } finally { saving = false }
  }
  wave.onclick = async () => {
    if (!await engine.audioReady()) return
    if (!state.audio) return problem(t('请先载入音乐', 'Load audio first'))
    const buffer = state.audio.buffer
    const range = api.exportRange()
    const span = range && engine.exportSpan(state.plan, range)
    void engine.storeFile(api.baseName() + api.rangeSuffix() + '.wav',
      engine.audioWav(buffer, span?.dur ?? buffer.duration, span?.t0 ?? 0))
  }

  // 与上游自动保存共用变更事件，关闭前再次核对草稿。写盘按顺序提交，不把音频、计划或路径存进工程。
  let snapshot
  let queue = Promise.resolve(true)
  let initialized = false
  function persist() {
    if (!initialized) return queue
    const next = JSON.stringify({ project: { ...state.project, jizura: 1 }, lock: check.checked })
    if (snapshot === next) return queue
    snapshot = next
    queue = queue.then(async () => {
      const ok = await store(JSON.parse(next))
      if (!ok) {
        if (snapshot === next) snapshot = null
        problem(t('本机存储不足，请用「保存」另存工程。', 'Storage full. Save a project file.'))
      }
      return ok
    })
    return queue
  }
  engine.changed = persist
  check.onchange = mirror.onchange = event => {
    check.checked = mirror.checked = event.target.checked
    persist()
  }
  for (const [id, key] of [['pRes', 'playRes'], ['pFps', 'playFps'], ['eGlobalFx', 'globalFx']]) {
    const input = byId(id)
    input.onchange = () => {
      state.project[key] = input.type === 'checkbox' ? input.checked : Number(input.value)
      persist()
    }
  }
  engine.startEditor()
  snapshot = JSON.stringify({ project: { ...state.project, jizura: 1 }, lock: check.checked })
  initialized = true

  async function leave() {
    if (closing || document.querySelector('dialog[open]')) return
    if (busy()) {
      if (state.exporting && await ask(t('正在导出。停止本次导出？已保存的文件不受影响。', 'Stop this export? Existing files will be kept.'))) state.exporting?.abort()
      return
    }
    closing = true
    api.pause()
    if (!await persist() && !await ask(t('自动保存失败。要放弃尚未保存的修改并返回吗？', 'Autosave failed. Discard unsaved edits?'))) {
      closing = false
      return
    }
    port.postMessage('close')
  }
  function quickExport() {
    if (busy() || closing || extracting) return
    quick = true
    void api.runExport('mp4').finally(() => { quick = false })
  }
  port.addEventListener('message', ({ data }) => {
    if (data === 'leave') void leave()
    if (data === 'quick') quickExport()
  })
  document.addEventListener('keydown', e => {
    if (e.isComposing || e.defaultPrevented || document.querySelector('dialog[open]')) return
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault()
      byId('btnSave').click()
    }
    if (e.key === 'Escape' && !state.tap && byId('tour').hidden && byId('btnMenu').getAttribute('aria-expanded') !== 'true') {
      e.preventDefault()
      void leave()
    }
  })
  byId('audioFile').addEventListener('change', () => { sourceRevision++ }, true)
  window.addEventListener('drop', () => { sourceRevision++ }, true)
  byId('resetDlg').addEventListener('close', () => { if (byId('resetDlg').returnValue === 'reset') sourceRevision++ })
  const tips = document.createElement('div')
  document.body.append(tips)
  // 上游先在离线节点设置标题，再把整行插入时间轴。共享提示只监听已挂载节点的属性变动。
  const { migrateTitle } = hintTitles(document, () => {})
  const rows = new MutationObserver(records => {
    for (const { addedNodes } of records) for (const node of addedNodes) {
      if (!(node instanceof Element) || !node.isConnected) continue
      if (node.hasAttribute('title')) migrateTitle(node)
      node.querySelectorAll('[title]').forEach(migrateTitle)
    }
  })
  rows.observe(byId('app'), { childList: true, subtree: true })
  window.addEventListener('pagehide', () => rows.disconnect(), { once: true })
  createRoot(tips).render(<Hints />)
  port.postMessage('ready')
  async function extract() {
    const revision = sourceRevision
    extracting = true
    status(t('正在提取当前音轨…', 'Reading local audio…'), true)
    try {
      const response = await request('audio')
      if (revision !== sourceRevision || closing) return
      if (response.status === 'ok' && await api.loadAudioFile(trackFile(response.pcm, song.title), true)) {
        if (!closing && revision === sourceRevision) status(t('已载入本地音轨', 'Local audio loaded'))
      } else if (response.status === 'limit') {
        status(t('解码超过 128 MiB，请手动载入音乐', 'Over 128 MiB decoded. Load audio manually.'))
      } else if (revision === sourceRevision) status(t('无法提取当前音轨，可手动载入音乐', 'Track unavailable. Load audio manually.'))
    } finally {
      extracting = false
      if (revision !== sourceRevision) status(t('已切换素材', 'Source changed'))
    }
  }
  if (song.track) extraction = extract()
  else status(t('示例工程 · 可手动载入音乐', 'Demo project · Load local audio'))
}

window.addEventListener('message', function connect(e) {
  if (e.source !== window.parent || !e.data?.pv || e.ports.length !== 2) return
  window.removeEventListener('message', connect)
  start(e.data, e.ports[0], e.ports[1])
})
