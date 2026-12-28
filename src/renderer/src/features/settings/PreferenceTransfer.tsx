import {
  type TransferCommand,
  type TransferPreview,
  type PortableGroup,
  portableIds,
  type TransferReply,
  shareLimit
} from '../../../../shared/portable'
import { useState, useRef, useEffect } from 'react'
import { SettingExplanation } from './SettingExplanation'
import { Reveal } from '../../ui/Disclosure'
import { ClearTextArea } from '../../ui/Inputs'
import { GroupPicker } from './TransferGroups'
import './preferenceTransfer.css'

type Task = TransferCommand extends infer T ? (T extends TransferCommand ? Omit<T, 'type'> : never) : never

export function PreferenceTransfer({ en, builtIn }: { en: boolean; builtIn: boolean }) {
  const tr = (zh: string, eng: string) => (en ? eng : zh)
  const [open, toggle] = useState(false)
  const [code, enter] = useState('')
  const [theme, include] = useState(true)
  const [preview, show] = useState<TransferPreview>()
  const [exportGroups, chooseExport] = useState<PortableGroup[]>(portableIds)
  const [previewGroups, choosePreview] = useState<PortableGroup[]>([])
  const [keepMode, setKeepMode] = useState(false)
  const selected = preview ? previewGroups : exportGroups
  const [shareNotice, markShare] = useState(false)
  const pasteButton = useRef<HTMLButtonElement>(null)
  const openButton = useRef<HTMLButtonElement>(null)
  const cancelButton = useRef<HTMLButtonElement>(null)
  const origin = useRef<'open' | 'paste' | undefined>(undefined)
  const wasPreview = useRef(false)
  useEffect(() => {
    if (preview) {
      wasPreview.current = true
      cancelButton.current?.focus()
    } else if (wasPreview.current) {
      wasPreview.current = false
      if (origin.current === 'paste') {
        const button = pasteButton.current
        if (button?.disabled) button.parentElement?.querySelector('input')?.focus()
        else button?.focus()
      } else openButton.current?.focus()
    }
  }, [preview])
  const [message, notify] = useState('')
  const [busy, mark] = useState(false)
  function clean() {
    show(undefined)
    setKeepMode(false)
    choosePreview([])
    notify('')
  }
  async function run(task: Task) {
    if (busy) return
    mark(true)
    markShare(task.action === 'share' || task.action === 'paste')
    notify('')
    try {
      const result: TransferReply = JSON.parse(await window.light.send({ type: 'transferPrefs', ...task }))
      if (result.error) throw Error('Invalid transfer')
      if (result.code) {
        try {
          await navigator.clipboard.writeText(result.code)
          notify(tr('轻音外观分享码已复制。', 'Display code copied.'))
        } catch {
          enter(result.code)
          notify(tr('无法访问剪贴板，请手动复制。', 'Clipboard unavailable. Copy the code manually.'))
        }
      }
      if (result.preview) {
        show(result.preview)
        setKeepMode(false)
        choosePreview(result.preview.groups.map((g) => g.id))
      }
      if (result.saved) {
        if (task.action === 'apply') {
          clean()
          if (origin.current === 'paste') enter('')
        }
        notify(
          task.action === 'apply'
            ? tr('已应用所选设置。关闭设置前可还原。', 'Applied. Revert before closing Settings to undo.')
            : tr('已保存设置文件。', 'Preferences saved.')
        )
      }
    } catch {
      notify(
        task.action === 'apply'
          ? tr(
              '预览已过期或当前设置已变化，请重新预览。',
              'Preview expired or settings changed. Preview again.'
            )
          : tr(
              '请检查轻音文件格式、分享码或文件权限。',
              'Check the LightMusic file, display code or file permissions.'
            )
      )
    } finally {
      mark(false)
    }
  }
  const openPreview = (action: 'open' | 'paste') => {
    if (action === 'paste' && !code.trim()) return
    origin.current = action
    // 单行输入曾丢失分享码换行。用户粘贴 JSON 文档时也保留原格式。
    const input = code.trimStart().startsWith('{') ? code : code.replace(/[\r\n]/g, '')
    void run(action === 'paste' ? { action, code: input } : { action })
  }
  const codeUpdated = (v: string) => {
    enter(v)
    notify('')
  }
  const picker = (value: PortableGroup[]) => {
    if (preview) choosePreview(value)
    else chooseExport(value)
    notify('')
  }
  return (
    <>
      <SettingExplanation
        pref="transferPrefs"
        title={tr('分享与分组迁移', 'Sharing and migration')}
        en={en}
        action={
          <button type="button" aria-expanded={open} className="pill" onClick={() => toggle((v) => !v)}>
            {open ? tr('收起', 'Close') : tr('管理', 'Manage')}
          </button>
        }
      />
      <Reveal>
        {open && (
          <div className="pref-transfer" aria-busy={busy}>
            {!preview && (
              <section className="transfer-share" aria-label={tr('外观分享码', 'Display code')}>
                <div className="transfer-head">
                  <div className="transfer-heading">
                    <strong>{tr('外观分享码', 'Display code')}</strong>
                    <span className="transfer-format">LM1</span>
                  </div>
                  <label>
                    {builtIn
                      ? tr('附带内置主题', 'Include built-in theme')
                      : tr('不含自定义主题', 'Custom theme excluded')}
                    <input
                      type="checkbox"
                      disabled={!builtIn || busy}
                      checked={builtIn && theme}
                      onChange={(e) => {
                        include(e.target.checked)
                        notify('')
                      }}
                    />
                  </label>
                </div>
                <p>
                  {tr(
                    '复制轻音的界面、歌词和频谱样式，可能包含自定义着色词。也可预览 Folia 分享码。',
                    'Copy LightMusic appearance, lyrics and spectrum styles, including highlighted words. Folia codes can also be previewed.'
                  )}
                </p>
                <ClearTextArea
                  rows={3}
                  aria-label={tr('轻音分享码', 'LightMusic display code')}
                  value={code}
                  maxLength={shareLimit}
                  change={codeUpdated}
                  readOnly={busy}
                  autoComplete="off"
                  spellCheck={false}
                  onKeyDown={(e) => {
                    if (e.nativeEvent.isComposing || busy) return
                    if (e.key === 'Escape' && code) {
                      e.preventDefault()
                      e.stopPropagation()
                      codeUpdated('')
                    } else if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault()
                      e.stopPropagation()
                      openPreview('paste')
                    }
                  }}
                  clearLabel={tr('清空分享码', 'Clear code')}
                  placeholder={tr('粘贴 LM1 或 Folia 分享码', 'Paste an LM1 or Folia code')}
                />
                <div className="transfer-code">
                  <button
                    type="button"
                    className="pill primary"
                    disabled={busy}
                    onClick={() => void run({ action: 'share', theme: builtIn && theme })}
                  >
                    {tr('复制分享码', 'Copy code')}
                  </button>
                  <button
                    ref={pasteButton}
                    type="button"
                    className="pill"
                    disabled={!code.trim() || busy}
                    onClick={() => openPreview('paste')}
                  >
                    {tr('预览分享码', 'Preview code')}
                  </button>
                </div>
                {message && shareNotice && (
                  <p className="storage-feedback" role="status">
                    {message}
                  </p>
                )}
              </section>
            )}
            <section className="transfer-library">
              <GroupPicker
                key={preview?.token ?? 'export'}
                tr={tr}
                en={en}
                preview={preview}
                selected={selected}
                keepMode={keepMode}
                setKeepMode={setKeepMode}
                choose={picker}
                busy={busy}
              />
              <div className="transfer-footer">
                {preview ? (
                  <button type="button" ref={cancelButton} className="pill" disabled={busy} onClick={clean}>
                    {tr('取消', 'Cancel')}
                  </button>
                ) : (
                  <button
                    type="button"
                    ref={openButton}
                    className="pill"
                    disabled={busy}
                    onClick={() => openPreview('open')}
                  >
                    {tr('打开设置文件', 'Open settings file')}
                  </button>
                )}
                <button
                  type="button"
                  className="pill primary"
                  disabled={busy || !selected.length}
                  onClick={() =>
                    void run(
                      preview
                        ? { action: 'apply', token: preview.token, groups: selected, keepSongMode: keepMode }
                        : { action: 'export', groups: selected }
                    )
                  }
                >
                  {preview ? tr('应用所选', 'Apply selected') : tr('导出所选', 'Export selected')}
                </button>
              </div>
              {message && !shareNotice && (
                <p className="storage-feedback" role="status">
                  {message}
                </p>
              )}
            </section>
          </div>
        )}
      </Reveal>
    </>
  )
}
