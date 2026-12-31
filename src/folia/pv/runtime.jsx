import { createRoot } from 'react-dom/client'
import { Hints } from '../../renderer/src/ui/Tooltip'
import { hintTitles } from '../../renderer/src/ui/hintTitles'
import { trackFile, readProject, requests, saveFile, saveTarget } from './files'
import { labelLine, lineCounts, localize, uiLabel, englishBadges, effectSummary, setFeedback } from './labels'
import { prepareWorkspace } from './workspace'
import './workspace.css'
import './interaction.css'
import './compact.css'
import './lineCards.css'
import './libraryCards.css'

const byId = id => document.getElementById(id)
const engine = window.J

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
  html.dataset.cardMaterial = config.cardMaterial ?? 'classic'
  html.dataset.cardTint = config.cardTint ?? 1
  html.toggleAttribute('data-card-light', day)
  if (['small', 'large'].includes(config.corners)) html.classList.add('corners-' + config.corners)
  html.classList.toggle('pv-still', config.reduce || matchMedia('(prefers-reduced-motion: reduce)').matches)
  const request = requests(port)
  const store = requests(storage)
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
    button.setAttribute('aria-expanded', 'false')
    const set = color => {
      input.value = color
      button.style.setProperty('--sample', color)
      button.setAttribute('aria-label', title + ' ' + color)
      button.dataset.tip = color.toUpperCase()
    }
    set(value)
    button.onclick = async () => {
      if (button.ariaExpanded === 'true') return
      button.ariaExpanded = 'true'
      const color = await request({ type: 'color', title, value: input.value })
      button.ariaExpanded = 'false'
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
  let closing
  let quick = false
  let extraction
  const status = (message, busy = false, cancellable = false) => port.postMessage({ status: message, busy, cancellable })
  const problem = message => { api.toast(message); status(message) }
  const busy = () => saving || !!state.exporting
  const { wave, check, mirror } = addControls(prefs?.lock !== false)
  if (en) localize()
  const save = byId('btnSave')
  save.textContent = t('另存为', 'Save as')
  save.dataset.tip = t('另存工程文件 · Ctrl+S。编辑会自动写入本机草稿。', 'Save a project file · Ctrl+S. Drafts are saved locally.')
  save.removeAttribute('title')
  engine.uiLabel = uiLabel
  engine.setFeedback = setFeedback
  engine.labelLine = labelLine
  engine.lineCounts = lineCounts
  engine.englishBadges = englishBadges
  engine.effectSummary = effectSummary
  const workspace = prepareWorkspace(engine, t)
  // 旧版单曲编排只有视觉参数。第一次进入时采用未截断的歌词和时间戳。
  engine.opening = {
    title: song.title, artist: song.artist, lyrics: song.lyrics, seed: 20260922, timingOrder: 2,
    aspect: '16:9', res: 1080, fps: 24, playRes: 1440, playFps: 60, ...project
  }
  let prompting = false
  engine.prompting = () => prompting
  engine.confirmAction = async action => {
    if (prompting || (action === 'reset' && busy())) return false
    const trigger = document.activeElement
    prompting = true
    try {
      const confirmed = await request({ type: 'confirm', action })
      if (action === 'reset' && confirmed) {
        engine.selectAudio()
        cancelRead()
      }
      return confirmed === true
    } finally {
      prompting = false
      if (trigger?.isConnected && trigger !== document.body) trigger.focus({ preventScroll: true })
    }
  }
  engine.ask = message => engine.confirmAction(message.startsWith('未载入') ? 'silent' : 'lyrics')
  engine.previewStarted = () => port.postMessage('preview')
  engine.readProject = readProject
  let readRevision = 0
  const cancelRead = () => { readRevision++ }
  engine.readRevision = () => readRevision
  engine.beginRead = () => {
    const revision = ++readRevision
    return () => revision === readRevision && !closing && !state.exporting
  }
  byId('lyrics').addEventListener('input', cancelRead)
  window.addEventListener('pagehide', cancelRead, { once: true })
  engine.busy = () => saving || !!closing || prompting
  // 换轨和重置立即释放等候宿主的导出。迟到的回复不再拥有音轨和顶部状态。
  engine.selectAudio = reading => {
    // 混合拖入时先等歌词确认，随后由 loadAudioFile 接管同一导出等待链。
    if (reading) engine.audioJob = reading
    if (!extraction) return
    extraction.resolve()
    extraction = undefined
    if (!busy() && !closing) status(t('已切换素材', 'Source changed'))
  }
  engine.audioReady = async () => {
    if (extraction) await extraction.promise
    let job
    do {
      job = engine.audioJob
      await job
    } while (job !== engine.audioJob)
    return !closing && !busy()
  }
  engine.progress = percent => status(t('正在导出 ', 'Exporting ') + Math.min(99, Math.max(1, Math.round(percent * 100))) + '%', true, true)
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
  // 另存的工程只代表点击时的内容。草稿仍按曲目独立写入，不能把后来编辑的内容当作已导出。
  let projectRevision = 0
  let fileVersion
  let draftVersion
  const projectContent = () => JSON.stringify(state.project)
  engine.projectChanged = () => {
    projectRevision++
    fileVersion = undefined
    if (!busy()) status(t('编辑将自动保存', 'Autosave on'))
  }
  function draftStatus() {
    if (!fileVersion || busy() || closing) return
    const current = projectContent()
    if (current === fileVersion.content) status(t('已保存 ', 'Saved ') + fileVersion.name)
    else if (draftVersion === current)
      status(t('草稿已保存 · 工程文件有新改动', 'Draft saved · Project file has changes'))
    else status(t('正在保存草稿…', 'Saving draft…'))
  }
  engine.storeFile = async (name, data) => {
    if (saving) return 'declined'
    saving = true
    const project = name.endsWith('.jizura.json') ? { revision: projectRevision, content: projectContent() } : null
    // 另存后立即撤回也要形成两次草稿写入，否则防抖合并会让旧文件提示一直留在界面上。
    if (project) void persist()
    status(t('正在保存文件…', 'Saving…'), true)
    try {
      const saved = await saveFile(request, name, data, state.exporting?.signal)
      if (project && project.revision !== projectRevision) status(t('已切换工程', 'Project changed'))
      else if (saved && project) {
        fileVersion = { ...project, name: saved }
        saving = false
        draftStatus()
      } else status(saved ? t('已保存 ', 'Saved ') + saved : t('已取消保存', 'Save cancelled'))
      return saved ? 'saved' : 'declined'
    } catch (e) {
      problem(e.message)
      return 'failed'
    } finally { saving = false }
  }
  wave.onclick = async () => {
    if (!await engine.audioReady()) return
    if (!state.audio) return problem(t('请先载入音乐', 'Load audio first'))
    engine.flushPlan()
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
  const draftSnapshot = () => JSON.stringify({ project: { ...state.project, jizura: 1 }, lock: check.checked })
  function persist() {
    if (!initialized) return queue
    const next = draftSnapshot()
    if (snapshot === next) return queue
    const revision = projectRevision
    const content = projectContent()
    snapshot = next
    queue = queue.then(async () => {
      const ok = await store(JSON.parse(next))
      if (revision !== projectRevision || snapshot !== next) return ok
      if (ok) {
        draftVersion = content
        draftStatus()
      } else {
        if (snapshot === next) snapshot = null
        problem(t('本机存储不足，请用「另存为」保存工程。', 'Storage full. Use Save as to save a project file.'))
      }
      return ok
    })
    return queue
  }
  // 关闭流程独占最后一次写入，避免防抖定时器在等待放弃确认时擅自重试。
  engine.changed = () => { if (!closing) return persist() }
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
  snapshot = draftSnapshot()
  initialized = true

  // 编辑区不可交互时，文档仍能收到快捷键和拖入文件，不能再启动命令。
  const preventLateInput = event => {
    if (!closing) return
    event.preventDefault()
    event.stopImmediatePropagation()
  }
  window.addEventListener('keydown', preventLateInput, true)
  window.addEventListener('drop', preventLateInput, true)
  async function leave() {
    if (closing || prompting) return
    if (busy()) {
      const current = state.exporting
      if (current && await engine.confirmAction('stop') && current === state.exporting) current.abort()
      return
    }
    closing = Promise.withResolvers()
    cancelRead()
    engine.commitLine()
    engine.flushPlan()
    api.pause()
    const trigger = document.activeElement
    document.body.inert = true
    status(t('正在保存草稿…', 'Saving draft…'), true)
    for (;;) {
      const pending = persist()
      const expected = snapshot
      const saved = await pending
      // 关闭时可能仍有在途的音轨解析。旧写入完成不能放弃队尾或尚在等待防抖的新内容。
      if (queue !== pending || expected !== draftSnapshot()) continue
      const leaveNow = saved || await engine.confirmAction('discard')
      closing.resolve()
      if (leaveNow) port.postMessage('close')
      else {
        closing = undefined
        document.body.inert = false
        if (trigger?.isConnected) trigger.focus({ preventScroll: true })
      }
      return
    }
  }
  async function quickExport() {
    try {
      if (busy() || closing || extraction || prompting) return
      engine.commitLine()
      quick = true
      await api.runExport('mp4')
    } finally {
      quick = false
      port.postMessage('quick-finished')
    }
  }
  port.addEventListener('message', ({ data }) => {
    if (data === 'leave') void leave()
    if (data === 'quick') void quickExport()
  })
  document.addEventListener('keydown', e => {
    if (e.isComposing || e.defaultPrevented || prompting) return
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault()
      engine.commitLine()
      byId('btnSave').click()
    }
    if (e.key === 'Escape' && !state.tap && byId('tour').hidden) {
      e.preventDefault()
      if (!workspace.dismiss()) void leave()
    }
  })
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
  createRoot(tips).render(<><Hints />{workspace.icons}</>)
  port.postMessage('ready')
  async function extract() {
    const current = Promise.withResolvers()
    extraction = current
    status(t('正在提取当前音轨…', 'Reading local audio…'), true)
    try {
      const response = await request('audio')
      // 写盘失败时用户可能选择继续编辑。保留这次回复，不重复向宿主提取。
      if (closing) await closing.promise
      if (closing || extraction !== current) return
      const loaded = response.status === 'ok' && await api.loadAudioFile(trackFile(response.pcm, song.title), true)
      if (closing || extraction !== current || busy()) return
      if (loaded) status(t('已载入本地音轨', 'Local audio loaded'))
      else if (response.status === 'limit') status(t('解码超过 128 MiB，请手动载入音乐', 'Over 128 MiB decoded. Load audio manually.'))
      else status(t('无法提取当前音轨，可手动载入音乐', 'Track unavailable. Load audio manually.'))
    } finally {
      if (extraction === current) extraction = undefined
      current.resolve()
    }
  }
  if (song.track) void extract()
  else status(t('示例工程 · 可手动载入音乐', 'Demo project · Load local audio'))
}

window.addEventListener('message', function connect(e) {
  if (e.source !== window.parent || !e.data?.pv || e.ports.length !== 2) return
  window.removeEventListener('message', connect)
  start(e.data, e.ports[0], e.ports[1])
})
