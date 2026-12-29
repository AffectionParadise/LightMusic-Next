import { useState } from 'react'
import { ruleLimit, type IgnoreEdit, type IgnoreReply } from '../../../../shared/localLibrary'
import { Reveal } from '../../ui/Disclosure'
import { ClearTextArea } from '../../ui/Inputs'
import { askUser } from '../../ui/DecisionDialog'

export function IgnoreFiles({
  id,
  files,
  en,
  refresh
}: {
  id: string
  files: string[]
  en: boolean
  refresh: () => void
}) {
  const tr = (zh: string, eng: string) => (en ? eng : zh)
  const [draft, setDraft] = useState<{ file: string; version: string; original: string; text: string }>()
  const [impact, preview] = useState<IgnoreReply['impact']>()
  const [pending, wait] = useState(false)
  const [message, tell] = useState('')
  const dirty = draft && draft.text !== draft.original
  async function discard() {
    if (
      dirty &&
      (await askUser({
        kind: 'settings',
        title: tr('放弃未保存的规则？', 'Discard unsaved rules?'),
        description: tr('磁盘文件将保持原样。', 'The file on disk will stay unchanged.'),
        confirm: tr('放弃更改', 'Discard changes')
      })) !== 'confirm'
    )
      return
    setDraft(undefined)
    preview(undefined)
    tell('')
  }
  async function run(action: IgnoreEdit['action'] | 'choose', file = draft?.file) {
    if (pending || (action !== 'choose' && !file)) return
    wait(true)
    tell('')
    try {
      const base = { type: 'catalogFile' as const, id, file: file! }
      const command =
        action === 'choose'
          ? { type: 'catalogFile' as const, id, action: 'choose' as const }
          : action === 'read'
            ? { ...base, action }
            : { ...base, action, version: draft!.version, text: draft!.text }
      const result: IgnoreReply = JSON.parse(await window.light.send(command))
      if (result.error) {
        tell(result.error)
        preview(undefined)
        return
      }
      if (result.version && typeof result.text === 'string') {
        setDraft({
          file: result.file ?? file!,
          version: result.version,
          text: result.text,
          original: result.text
        })
        preview(undefined)
      }
      if (result.impact) preview(result.impact)
      if (result.saved) {
        setDraft(undefined)
        preview(undefined)
        refresh()
        tell(tr('已写入，下次扫描生效。', 'Saved. Applies on the next scan.'))
      }
    } catch {
      tell(tr('目录不可用或正在扫描，请稍后重试。', 'Folder busy or unavailable. Try again shortly.'))
    } finally {
      wait(false)
    }
  }
  return (
    <section className="disk-rules">
      <strong>{tr('磁盘规则文件', 'Rules on disk')}</strong>
      <p>
        {tr(
          '每个文件只影响所在目录及其下级。轻音内部规则最后生效。',
          'Each file applies to its own folder and descendants. LightMusic rules apply last.'
        )}
      </p>
      <div className="library-buttons">
        {[...new Set(['.foliaignore', ...files, draft?.file].filter((v): v is string => !!v))].map(
          (file) => (
            <button
              className="pill"
              type="button"
              key={file}
              disabled={pending || !!dirty}
              aria-pressed={draft?.file === file}
              onClick={() => void run('read', file)}
            >
              {file}
            </button>
          )
        )}
        <button
          type="button"
          className="pill"
          disabled={pending || !!dirty}
          onClick={() => void run('choose')}
        >
          {tr('选择子目录…', 'Choose subfolder…')}
        </button>
      </div>
      <Reveal>
        {draft && (
          <div>
            <p>
              {draft.version === 'new' ? tr('将新建', 'New file') : tr('正在编辑', 'Editing')} ·{' '}
              {draft.file}
            </p>
            <ClearTextArea
              aria-label={tr('磁盘忽略规则', 'Rules on disk')}
              clearLabel={tr('清空忽略规则草稿', 'Clear ignore rules draft')}
              spellCheck={false}
              disabled={pending}
              maxLength={ruleLimit}
              value={draft.text}
              placeholder={'Recordings/\\n*.wav'}
              change={(text) => {
                setDraft({ ...draft, text })
                preview(undefined)
                tell('')
              }}
            />
            <Reveal>
              {impact && (
                <div role="status" className="library-feedback">
                  <strong>
                    {tr('新增忽略', 'Newly excluded')} {impact.count} · {tr('解除忽略', 'Restored')}{' '}
                    {impact.restored} · {tr('关联歌单', 'Related playlists')} {impact.lists.length}
                  </strong>
                  {!!impact.count && (
                    <p>
                      {impact.songs.join(' · ')}
                      {impact.count > impact.songs.length ? ' …' : ''}
                    </p>
                  )}
                  {!!impact.lists.length && (
                    <p>
                      {impact.lists.slice(0, 6).join(' · ')}
                      {impact.lists.length > 6 ? ' …' : ''}
                    </p>
                  )}
                  <p>
                    {tr(
                      '按已入库歌曲预览。移出仅影响本地音乐，保留歌单和原文件。',
                      'Preview covers imported music. Removal keeps playlists and original files.'
                    )}
                  </p>
                </div>
              )}
            </Reveal>
            <div className="library-buttons">
              <button type="button" className="pill" disabled={pending} onClick={() => void discard()}>
                {tr('取消', 'Cancel')}
              </button>
              {impact ? (
                <>
                  {impact.count > 0 && (
                    <button
                      type="button"
                      className="pill"
                      disabled={pending}
                      onClick={() => void run('remove')}
                    >
                      {tr('保存并移出', 'Save and remove')}
                    </button>
                  )}
                  <button
                    type="button"
                    className="pill primary"
                    disabled={pending}
                    onClick={() => void run('save')}
                  >
                    {tr('仅保存规则', 'Save rules only')}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="pill primary"
                  disabled={pending || !dirty}
                  onClick={() => void run('preview')}
                >
                  {tr('预览影响', 'Preview changes')}
                </button>
              )}
            </div>
          </div>
        )}
      </Reveal>
      <Reveal>{message && <p role="status">{message}</p>}</Reveal>
    </section>
  )
}
