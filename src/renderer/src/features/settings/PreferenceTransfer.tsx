import { useState } from 'react'
import {
  portableIds,
  portableGroups,
  shareLimit,
  type PortableGroup,
  type TransferPreview,
  type TransferReply,
  type TransferCommand
} from '../../../../shared/portable'
import { ListCheckbox } from '../../ui/ListCheckbox'
import { Reveal } from '../../ui/Disclosure'
import { ClearField } from '../../ui/Inputs'
import { SettingExplanation } from './SettingExplanation'
import './preferenceTransfer.css'

type Task = TransferCommand extends infer T ? (T extends TransferCommand ? Omit<T, 'type'> : never) : never
export function PreferenceTransfer({ en }: { en: boolean }) {
  const tr = (zh: string, eng: string) => (en ? eng : zh)
  const [open, toggle] = useState(false)
  const [code, enter] = useState('')
  const [theme, include] = useState(true)
  const [preview, show] = useState<TransferPreview>()
  const [selected, choose] = useState<PortableGroup[]>(portableIds)
  const [expanded, expand] = useState<PortableGroup>()
  const [message, notify] = useState('')
  const [busy, mark] = useState(false)
  function clean() {
    show(undefined)
    expand(undefined)
    choose(portableIds)
    notify('')
  }
  async function run(task: Task) {
    if (busy) return
    mark(true)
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
        expand(undefined)
        choose(result.preview.groups.map((g) => g.id))
      }
      if (result.saved) {
        clean()
        if (task.action === 'apply') enter('')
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
  const toggleGroup = (id: PortableGroup) =>
    choose((items) => (items.includes(id) ? items.filter((k) => k !== id) : [...items, id]))
  const count = preview?.groups.reduce((n, g) => n + (selected.includes(g.id) ? g.changes.length : 0), 0)
  const groupName = (id: PortableGroup) => portableGroups[id][en ? 1 : 0]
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
          <div className="pref-transfer">
            {!preview && (
              <>
                <strong>{tr('外观分享码', 'Display code')}</strong>
                <p>
                  {tr(
                    '包含界面、歌词样式和频谱，可能包含自定义着色词。仅限轻音。',
                    'Includes appearance, lyrics and spectrum, including highlighted words. For LightMusic only.'
                  )}
                </p>
                <div className="storage-buttons">
                  <label>
                    {tr('附带内置主题', 'Include built-in theme')}
                    <input type="checkbox" checked={theme} onChange={() => include(!theme)} />
                  </label>
                  <button
                    type="button"
                    className="pill"
                    disabled={busy}
                    onClick={() => void run({ action: 'share', theme })}
                  >
                    {tr('复制分享码', 'Copy code')}
                  </button>
                </div>
                <div className="storage-buttons">
                  <ClearField
                    className="pattern"
                    aria-label={tr('轻音分享码', 'LightMusic display code')}
                    value={code}
                    maxLength={shareLimit}
                    change={(v) => {
                      enter(v)
                      notify('')
                    }}
                    clearLabel={tr('清空分享码', 'Clear code')}
                    placeholder={tr('粘贴 LM1 分享码', 'Paste an LM1 code')}
                  />
                  <button
                    type="button"
                    className="pill"
                    disabled={!code.trim() || busy}
                    onClick={() => void run({ action: 'paste', code })}
                  >
                    {tr('预览分享码', 'Preview code')}
                  </button>
                </div>
                <h5>{tr('选择导出分组', 'Export groups')}</h5>
                <p>
                  {tr(
                    '仅迁移个人偏好。保留本机的账号、目录、设备、网络和历史记录策略。',
                    'Transfers preferences only. Accounts, paths, devices, network and history retention remain local.'
                  )}
                </p>
                <div className="transfer-groups">
                  {portableIds.map((id) => (
                    <label key={id}>
                      <ListCheckbox
                        title={groupName(id)}
                        checked={selected.includes(id)}
                        toggle={() => toggleGroup(id)}
                      />
                      {groupName(id)}
                    </label>
                  ))}
                </div>
                <div className="storage-buttons">
                  <button
                    type="button"
                    className="pill"
                    disabled={busy}
                    onClick={() => void run({ action: 'open' })}
                  >
                    {tr('打开设置文件', 'Open settings file')}
                  </button>
                  <button
                    type="button"
                    className="pill primary"
                    disabled={busy || !selected.length}
                    onClick={() => void run({ action: 'export', groups: selected })}
                  >
                    {tr('导出所选', 'Export selected')} · {selected.length}
                  </button>
                </div>
              </>
            )}
            {preview && (
              <>
                <strong>
                  {tr('确认设置更改', 'Review changes')} · {count}
                </strong>
                {!preview.groups.length && <p>{tr('没有可应用的差异。', 'No changes to apply.')}</p>}
                {!!preview.skipped && (
                  <p>
                    {tr('已跳过未知或不可迁移字段', 'Skipped unknown or private fields')} ·{' '}
                    {preview.skipped}
                  </p>
                )}
                {preview.groups.map(({ id, changes }) => (
                  <div key={id}>
                    <div className="storage-buttons">
                      <label>
                        <ListCheckbox
                          title={groupName(id)}
                          checked={selected.includes(id)}
                          toggle={() => toggleGroup(id)}
                        />
                        {groupName(id)}
                      </label>
                      <button
                        type="button"
                        className="pill"
                        aria-expanded={id === expanded}
                        onClick={() => expand(id === expanded ? undefined : id)}
                      >
                        {id === expanded ? tr('收起', 'Collapse') : tr('查看差异', 'Show changes')} ·{' '}
                        {changes.length}
                      </button>
                    </div>
                    <Reveal>
                      {id === expanded && (
                        <div className="transfer-changes">
                          {changes.map((item) => (
                            <div key={item.key}>
                              <strong>{item.key}</strong>
                              <span>{item.from || '—'}</span>
                              <span>→ {item.to || '—'}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </Reveal>
                  </div>
                ))}
                <div className="storage-buttons">
                  <button type="button" className="pill" disabled={busy} onClick={clean}>
                    {tr('取消', 'Cancel')}
                  </button>
                  <button
                    type="button"
                    className="pill primary"
                    disabled={busy || !count}
                    onClick={() => void run({ action: 'apply', token: preview.token, groups: selected })}
                  >
                    {tr('应用所选', 'Apply selected')}
                  </button>
                </div>
              </>
            )}
            <Reveal>
              {message && (
                <p className="storage-feedback" role="status">
                  {message}
                </p>
              )}
            </Reveal>
          </div>
        )}
      </Reveal>
    </>
  )
}
