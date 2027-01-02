import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { ChevronDown, ChevronUp, FolderOpen, Shuffle } from 'lucide-react'
import { Row, Button, Slider } from '@/components/modal/settings/kit'
import { EditorFocus } from '../renderer/src/ui/ExactValue'
import { Reveal } from '../renderer/src/ui/Disclosure'
import { ParameterGroup } from './InspectorGroups'
import { ColorField, ConfirmAction, CustomSelect, Toggle } from './InspectorControls'
import { decodePromptFont, loadProject, notifyAsset, projectKey, promptFont, sharedChoices, storeProject, withChoices } from './creativeAssets'
import { amounts, cameras, components, layouts, styles, swatches } from './kineticOptions'
import './creativeControls.css'

export const promptMode = 'mod:visualizer-prompt:prompt'
export const kineticMode = 'mod:visualizer-kinetic:kinetic'

export function PromptControls({ en }) {
  const input = useRef(null)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(true)
  const [error, fail] = useState('')
  const version = useRef(0)
  const t = (zh, english) => en ? english : zh
  useEffect(() => {
    const current = ++version.current
    promptFont().then(font => {
      if (current === version.current) setName(font?.name ?? '')
    }, () => {
      if (current === version.current) fail(t('无法读取本地字体。', 'Could not read the local font.'))
    }).finally(() => { if (current === version.current) setBusy(false) })
    return () => { version.current++ }
  }, [en])

  async function replace(file) {
    const current = ++version.current
    setBusy(true)
    fail('')
    try {
      const font = file ? await decodePromptFont(file) : null
      if (current !== version.current) return
      await promptFont(font)
      notifyAsset('prompt')
      setName(font?.name ?? '')
    } catch (cause) {
      fail(cause?.message === 'font-input' || cause?.name === 'SyntaxError'
        ? t('请选择可读取的字体文件，大小不超过 24 MB。', 'Choose a valid font up to 24 MB.')
        : t('无法保存字体，已保留原设置。', 'Could not save the font. Your previous choice was kept.'))
    } finally {
      if (current === version.current) setBusy(false)
    }
  }

  return <>
    <ParameterGroup title={t('字体与字形', 'Typography')} className="lm-creative">
      <Row label={t('歌词字体', 'Lyric font')}
        note={t('选择本机的 TTF、OTF、WOFF 或 WOFF2 字体，最大 24 MB。此效果会在本机保留一份副本，清除后重新跟随主题。',
          'Choose a TTF, OTF, WOFF or WOFF2 file up to 24 MB. This effect keeps a local copy. Clear it to use the theme font again.')}
        hint={<span role="status">{busy ? t('正在读取…', 'Reading…') : name || t('跟随主题', 'Use theme font')}</span>}>
        <input hidden type="file" accept=".ttf,.otf,.woff,.woff2" ref={input}
          onChange={event => {
            const file = event.target.files?.[0]
            event.target.value = ''
            if (file) void replace(file)
          }} />
        <div className="lm-creative-actions">
          <Button disabled={busy} icon={FolderOpen} onClick={() => input.current?.click()}>
            {t('选择字体文件', 'Choose font')}
          </Button>
          <Button disabled={busy || !name} onClick={() => replace(null)}>{t('清除', 'Clear')}</Button>
        </div>
      </Row>
    </ParameterGroup>
    {error && <p role="alert">{error}</p>}
    <p>{t('导入和清除会立即生效，仅用于此效果。', 'Importing or clearing applies immediately to this effect only.')}</p>
  </>
}

// 曲目身份来自当前检查器的专用端口。切歌卸载上一个编辑会话，不沿用上一曲的逐句选择和保存回调。
export function KineticControls({ en, port, store, changed, cleared, reveal }) {
  const [target, receive] = useState()
  useEffect(() => {
    const update = ({ data }) => {
      if (data && 'kineticTrack' in data) receive({
        key: projectKey(data.kineticTrack), lines: data.kineticLines, title: data.kineticTitle
      })
    }
    port.addEventListener('message', update)
    return () => port.removeEventListener('message', update)
  }, [port])
  return target && <Console key={target.key} cleared={cleared} en={en} store={store} target={target} changed={changed} reveal={reveal} port={port} />
}

// 预览启动时，焦点通知可能早于文档状态，也可能在点击之后短暂退回宿主。
// 只在原操作仍有效时等候交接。转向其他控件、下一次输入及卸载都会撤销意图。
function waitForEntryFocus(button, current, pendingFocus, inspector, pressedAt) {
  return new Promise(resolve => {
    const events = new AbortController()
    const options = { signal: events.signal }
    let frame, left = false
    function finish(ready) {
      if (events.signal.aborted) return
      pendingFocus.current = null
      events.abort()
      cancelAnimationFrame(frame)
      resolve(ready)
    }
    const cancel = () => finish(false)
    const valid = () => !events.signal.aborted && current() && button.isConnected && navigator.userActivation.isActive
    // 确认排队期间预览可能把焦点退回宿主主体。先保持原点击的有效期，
    // 确实失焦时才让宿主检查这次交接是否被用户打断，不重放点击或打开请求。
    function watchConfirmation() {
      if (!valid()) return cancel()
      frame = requestAnimationFrame(watchConfirmation)
    }
    async function check() {
      if (!valid()) return cancel()
      if (left || document.activeElement === document.body) {
        if (!inspector) return cancel()
        left = false
        frame = requestAnimationFrame(watchConfirmation)
        const intent = { signal: events.signal, pressedAt }
        let resume = await inspector.recover(intent)
        if (resume && valid() && left) {
          left = false
          resume = await inspector.recover({ ...intent, confirm: true })
        }
        cancelAnimationFrame(frame)
        if (!resume || !valid() || left) return cancel()
        // 宿主可能仍选中参数帧，但子页已退到空白处。先恢复按钮，再等文档报告获焦。
        if (document.activeElement === document.body) button.focus({ preventScroll: true })
      }
      if (document.activeElement !== button) return cancel()
      if (!document.hasFocus()) {
        frame = requestAnimationFrame(check)
        return
      }
      finish(true)
    }
    pendingFocus.current = cancel
    // 切到宿主查找框时，子页的 activeElement 仍可能是原按钮，不能只看按钮是否变化。
    window.addEventListener('blur', () => { left = true }, options)
    window.addEventListener('pagehide', cancel, options)
    document.addEventListener('visibilitychange', cancel, options)
    document.addEventListener('pointerdown', cancel, { ...options, capture: true })
    document.addEventListener('keydown', cancel, { ...options, capture: true })
    frame = requestAnimationFrame(check)
  })
}

function Console({ en, store, target, changed, reveal, cleared, port }) {
  const t = (zh, english) => en ? english : zh
  const [project, show] = useState()
  const draft = useRef()
  const preferences = useRef()
  const [saved, markSaved] = useState(false)
  const [error, fail] = useState('')
  const [open, toggle] = useState(false)
  const [confirm, ask] = useState(false)
  const [index, choose] = useState(0)
  const line = Math.min(index, target.lines.length - 1)
  const [revision, refresh] = useState(0)
  const sequence = useRef(0)
  const id = useId()
  const pending = useRef(null)
  const previousClear = useRef(cleared)
  const inspector = React.useContext(EditorFocus)
  const entry = useRef(0)
  const pendingFocus = useRef(null)
  useLayoutEffect(() => () => pendingFocus.current?.(), [])
  useLayoutEffect(() => {
    if (previousClear.current === cleared) return
    previousClear.current = cleared
    // 清除完成后已知新值为空，保留上方卡片高度，避免先显示加载行再把存储区挤出视口。
    sequence.current++
    pending.current = null
    draft.current = {}
    preferences.current = undefined
    markSaved(false)
    show(draft.current)
    toggle(false)
    ask(false)
    choose(0)
    fail('')
  }, [cleared])
  // 查找栏需要在操作台挂载后再读行高。切歌或收起后不复用上一次的定位请求。
  useLayoutEffect(() => {
    if (open && project && pending.current) {
      const locate = pending.current
      pending.current = null
      locate()
    }
    if (!open) reveal.current = locate => {
      pending.current = locate
      toggle(true)
    }
    return () => { reveal.current = null }
  }, [open, project, reveal])
  useEffect(() => {
    const request = ++sequence.current
    Promise.all([store.api.get(target.key).then(loadProject), store.api.get('pv:export')]).then(([data, prefs]) => {
      if (request !== sequence.current) return
      preferences.current = prefs
      markSaved(!!data)
      draft.current = withChoices(data, prefs) ?? {}
      show(draft.current)
      fail('')
    }, () => {
      if (request === sequence.current) fail(t('未能读取编排。', 'Could not read this arrangement.'))
    })
    return () => { sequence.current++ }
  }, [store, target.key, revision, en])

  async function change(patch, replace = false, lock = preferences.current?.lock) {
    const request = ++sequence.current
    const next = patch ? (replace ? patch : { ...draft.current, ...patch }) : withChoices({}, preferences.current)
    // 快速编排需要立即合并连续点击。整页编辑器另有未保存的草稿，
    // 写入成功后才可作为下次打开的起点，否则放弃修改仍会读到失败的版本。
    if (!replace) {
      draft.current = next
      show(next)
    }
    ask(false)
    fail('')
    try {
      if (patch && typeof lock === 'boolean') {
        const prefs = sharedChoices(next, lock)
        await store.setBatch([[target.key, storeProject(next)], ['pv:export', prefs]])
        if (request === sequence.current) preferences.current = prefs
      } else if (patch) await store.api.set(target.key, storeProject(next))
      else await store.api.delete(target.key)
      notifyAsset('kinetic')
      if (request === sequence.current) {
        if (replace) {
          draft.current = next
          show(next)
        }
        markSaved(!!patch)
        changed()
      }
      return true
    } catch {
      if (!replace && request === sequence.current) fail(t('编排未保存，请检查本地存储空间后重试。', 'Not saved. Check local storage and try again.'))
      return false
    }
  }

  async function edit(event) {
    const button = event.currentTarget
    if (!event.isTrusted || !button.isConnected) return
    pendingFocus.current?.()
    const attempt = ++entry.current
    const pressedAt = performance.timeOrigin + event.timeStamp
    // 失焦也可能发生在原生点击到 React 处理之间，此时活动元素已经是文档主体。
    if (document.activeElement !== button || !document.hasFocus()) {
      const revision = sequence.current
      const current = () => attempt === entry.current && revision === sequence.current
      const ready = await waitForEntryFocus(button, current, pendingFocus, inspector, pressedAt)
      if (!ready || !current() || !button.isConnected || document.activeElement !== button || !document.hasFocus()) return
    }
    const prefs = preferences.current
    // 编辑器存续期间只允许写回打开它的曲目，切歌不会把未完成的工程存到新曲目。
    const { port1, port2 } = new MessageChannel()
    port1.onmessage = async ({ data }) => {
      if (data === 'closed' || data === 'rejected') {
        port1.close()
        // 只有实际打开的编辑器归还焦点。拒绝请求时保留用户已经转到的查找框或其他控件。
        if (data === 'closed' && attempt === entry.current && button.isConnected &&
          document.activeElement === document.body) button.focus({ preventScroll: true })
        return
      }
      const { id, request } = data
      let ok = false
      try {
        if (request?.project?.jizura === 1 && typeof request.project.lyrics === 'string') {
          ok = await change(request.project, true, request.lock === true)
        }
      } catch { ok = false }
      port1.postMessage({ id, result: ok })
    }
    port.postMessage({ pvEditor: target.key, pressedAt, project: draft.current, prefs }, [port2])
  }
  if (!project) return <p role="status">{error || t('正在读取编排…', 'Loading arrangement…')}
    {error && <Button onClick={() => refresh(n => n + 1)}>{t('重试', 'Retry')}</Button>}
  </p>

  function select(label, note, items, value, edit) {
    return <Row label={label} note={note} below={
      <CustomSelect value={value} ariaLabel={label} onChange={edit}
        options={items.map(([key, zh, english]) => ({ value: key, label: t(zh, english) }))} />
    } />
  }
  function shot(field, value) {
    const overrides = { ...draft.current.overrides }
    const spec = { ...overrides[line] }
    if (value) spec[field] = value
    else delete spec[field]
    if (Object.keys(spec).length) overrides[line] = spec
    else delete overrides[line]
    void change({ overrides })
  }
  const fx = patch => change({ fx: { ...draft.current.fx, ...patch } })
  const color = patch => change({ colors: {
    ...draft.current.colors, ...patch, ...(Object.hasOwn(patch, 'accent') ? { accentOn: true } : {})
  } })
  const Icon = open ? ChevronUp : ChevronDown
  return <>
    <ParameterGroup title={t('歌曲编排', 'Arrangement')} className="lm-creative">
      <Row label={t('完整编辑器', 'Full editor')}
        hint={<span role="status" className="lm-project-song">{target.title || t('示例工程', 'Demo project')}</span>}
        note={t('编辑歌词和时间轴，导入音乐或工程，导出视频、图像序列与字幕。会尝试读取当前本地歌曲，编排自动保存到本机。',
          'Edit lyrics and timing, open audio or a project, and export videos, image sequences or lyrics. The editor tries to load the local track and saves changes here.')}>
        <Button onClick={edit}>{t('打开编辑器', 'Open editor')}</Button>
      </Row>
      <Row label={t('编排工具', 'Editing tools')}
        note={t('展开后可调整配色、文字动效、每一行的构图与镜头。收起操作台会保留本曲的选择。',
          'Edit colors, lettering, layouts and camera moves for each line. Closing the console keeps this song’s choices.')}>
        <button type="button" className="lm-creative-toggle" aria-controls={id} aria-expanded={open} onClick={() => toggle(!open)}>
          {t('文字PV 操作台', 'Text PV console')}<Icon aria-hidden />
        </button>
      </Row>
      <Row label={t('重新编排', 'New variation')}
        note={t('按当前风格和勾选的特效生成另一版。手动指定的逐句排版与镜头会保留。',
          'Generate a new variation using the chosen style and enabled effects. Manual layout and camera choices are kept.')}
        hint={project.seed != null && <span role="status">{project.jizura === 1
          ? t('种子 ', 'Seed ') + project.seed
          : t('已生成 · 第 ' + (project.seed - 20260922) + ' 版', 'Variation ' + (project.seed - 20260922))}</span>}>
        <Button icon={Shuffle} onClick={() => change({ seed: (project.seed ?? 20260922) + 1 })}>
          {t('一键生成', 'Generate')}
        </Button>
      </Row>
    </ParameterGroup>
    <p>{target.key === 'pv:demo' ? t('示例编排仅用于预览。', 'The sample arrangement is for preview only.')
      : t('编排自动保存到本机。完整编辑器中的全局设置会跨歌曲沿用。', 'Saved locally. Global editor settings carry over to other songs.')}</p>
    {error && <p role="alert">{error} <Button onClick={() => change(project)}>{t('重试', 'Retry')}</Button></p>}
    <div key={cleared} id={id} className="lm-creative">
    <Reveal keepTriggerVisible>
      {open && <div>
        <ParameterGroup title={t('风格与配色', 'Style and color')}>
          {select(t('视觉风格', 'Visual style'), t('选择整曲的设计基调，影响默认配色、图形和文字编排。',
            'Choose the starting palette, graphics and typography for this song.'), styles, project.style ?? 'noir', style => change({ style }))}
          <Row label={t('自定义配色', 'Custom palette')}
            note={t('用下方颜色替换风格的基础配色。关闭后仍保留已选色值。', 'Replace the base palette. Turning this off keeps your color choices.')}>
            <Toggle checked={!!project.colors?.enabled} onChange={enabled => color(enabled
              ? { ...Object.fromEntries(swatches.map(([key, fallback]) => [key, fallback])), ...project.colors, enabled, accentOn: true }
              : { enabled, accentOn: false })} />
          </Row>
          {project.colors?.enabled && swatches.map(([key, fallback, zh, english, note, help]) =>
            <Row key={key} label={t(zh, english)} note={t(note, help)}>
              <ColorField value={project.colors[key] ?? fallback} label={t(zh, english)} onChange={value => color({ [key]: value })} />
            </Row>)}
        </ParameterGroup>
        <ParameterGroup title={t('逐句镜头', 'Line direction')}>
          {select(t('编辑行', 'Lyric line'), t('按歌词出现顺序选择一行。只改变下方两个选项的编辑对象。', 'Select which lyric the layout and camera controls edit.'),
            target.lines.map((text, i) => [i, (i + 1) + ' · ' + text, (i + 1) + ' · ' + text]), line, value => choose(Number(value)))}
          {select(t('本行排版', 'Line layout'), t('固定这一行的文字构图，选自动可重新参与编排。', 'Pin the text layout for this line. Auto lets the generator choose again.'),
            layouts, project.overrides?.[line]?.layout ?? '', value => shot('layout', value))}
          {select(t('本行运镜', 'Camera move'), t('指定镜头怎样经过这句歌词，选自动可取消指定。', 'Choose how the camera moves through this line. Auto removes the override.'),
            cameras, project.overrides?.[line]?.cam ?? '', value => shot('cam', value))}
        </ParameterGroup>
        <ParameterGroup title={t('文字与特效', 'Text and effects')}>
          {components.map(([key, fallback, zh, english, note, help]) =>
            <Row key={key} label={t(zh, english)} note={t(note, help)}>
              <Toggle checked={project[key] ?? fallback} onChange={value => change({ [key]: value })} />
            </Row>)}
        </ParameterGroup>
        <ParameterGroup title={t('动态与质感', 'Motion and texture')}>
          {amounts.map(([key, fallback, zh, english, note, help]) =>
            <Row key={key} label={t(zh, english)} note={t(note, help)}>
              <Slider stacked min={0} max={100} step={1} format={v => v + '%'}
                value={Math.round((project.fx?.[key] ?? fallback / 100) * 100)} onChange={v => fx({ [key]: v / 100 })} />
            </Row>)}
          <Row label={t('闪光特效', 'Flash effects')} note={t('允许使用闪光转场。对闪光敏感时建议关闭。', 'Allow flash transitions. Turn this off if you are sensitive to flashes.')}>
            <Toggle checked={project.fx?.flash ?? true} onChange={flash => fx({ flash })} />
          </Row>
        </ParameterGroup>
        <ParameterGroup title={t('播放画质', 'Playback quality')}>
          {select(t('渲染分辨率', 'Render resolution'), t('指定播放画面的短边像素数。较低分辨率可减轻显卡负担。', 'Set the short edge of the rendered frame. Lower resolutions reduce GPU load.'),
            [1080, 1440, 2160].map(n => [n, n + 'p', n + 'p']), project.playRes ?? 1440, n => change({ playRes: Number(n) }))}
          {select(t('最高帧率', 'Frame rate limit'), t('限制每秒绘制的画面数。调低更省电，实际帧率也受设备性能限制。', 'Cap frames per second to save power. Device performance also limits the actual rate.'),
            [24, 30, 60].map(n => [n, n + ' 帧/秒', n + ' fps']), project.playFps ?? 60, n => change({ playFps: Number(n) }))}
        </ParameterGroup>
        <ParameterGroup title={t('本曲管理', 'This arrangement')}>
          <Row label={t('重置本曲编排', 'Reset arrangement')}
            note={t('再次确认后移除本曲工程，保留全局设置、其他歌曲和另存的文件。', 'Remove this project only. Global settings, other songs and exported files are kept.')}>
            <ConfirmAction active={confirm} cancel={() => ask(false)}>
              <Button disabled={!saved} onClick={() => confirm ? change(null) : ask(true)}>
                {confirm ? t('确认重置', 'Confirm reset') : t('重置', 'Reset')}
              </Button>
            </ConfirmAction>
          </Row>
        </ParameterGroup>
      </div>}
    </Reveal>
    </div>
  </>
}
