import { useState } from 'react'
import type { Shared } from '../../App'
import type { Theme } from '../../../../core/theme'
import { aiFeedback, decode } from './foliaAiFeedback'
import { active } from '../../../../shared/model'
import { Icon } from '../../ui/Controls'
import { useDialogFocus } from '../../ui/Popups'
import { ThemeEditor } from '../settings/ThemeEditor'
import { FoliaAiConnection } from './FoliaAiConnection'
import type { FoliaAiReply } from '../../../../shared/foliaAi'
import './foliaThemePanel.css'

type Props = Pick<Shared, 's' | 'en' | 'send'> & { theme: Theme; close: () => void }

export function FoliaThemePanel({ s, en, theme, close }: Props) {
  const track = active(s)
  const [draft, edit] = useState(theme)
  const [saved, setSaved] = useState('')
  const dialog = useDialogFocus<HTMLElement>('foliaTheme', '.folia-theme-launch')
  const cn = (zh: string, english: string) => (en ? english : zh)
  const [saving, setSaving] = useState(false)
  async function save(apply: boolean) {
    if (!track || saving) return
    setSaving(true)
    try {
      const result = decode<{ ok: boolean; code?: string }>(await window.light.send({
      session: s.session,
      type: 'saveSongTheme',
      track: track.id,
      apply,
      theme: {
        name: draft.zh.trim().slice(0, 80) || cn('歌曲主题', 'Song theme'),
        background: draft.background,
        textPrimary: draft.colors.textPrimary,
        accent: draft.colors.accent,
        lyricHighlight: draft.colors.lyricHighlight || draft.colors.accent,
        spectrum: draft.colors.spectrum || draft.colors.accent,
        mode: draft.mode === 'LIGHT' || draft.mode === 'DARK' ? draft.mode : 'DARK'
      }
      }))
      setSaved(result?.ok
        ? apply ? cn('已绑定并设为全局主题。', 'Bound and applied globally.') : cn('已保存到当前歌曲。', 'Saved to the current track.')
        : aiFeedback(en, result?.code))
    } catch {
      setSaved(cn('保存失败，请检查主题名称和颜色。', 'Could not save. Check the name and colors.'))
    } finally {
      setSaving(false)
    }
  }
  function acceptRemote(reply: FoliaAiReply) {
    if (!reply.ok || !reply.theme) return
    setSaved('')
    const generated = reply.theme
    edit((old) => ({
      ...old,
      zh: generated.name,
      en: generated.name,
      mode: generated.mode,
      background: generated.background,
      colors: {
        ...old.colors,
        textPrimary: generated.textPrimary,
        accent: generated.accent,
        lyricHighlight: generated.lyricHighlight,
        spectrum: generated.spectrum
      }
    }))
  }
  return (
    <div className="backdrop folia-theme-panel" onMouseDown={(event) => event.target === event.currentTarget && close()}>
      <section className="dialog" ref={dialog} role="dialog" aria-modal="true" tabIndex={-1}
        aria-label={cn('Folia 歌曲主题', 'Folia song theme')}>
        <div className="row">
          <div>
            <h2>{cn('Folia 歌曲主题', 'Folia song theme')}</h2>
            <p className="folia-theme-intro">
              {cn('本地生成歌曲配色草稿。保存后只绑定当前歌曲，不会自动改变全局主题。', 'Generate a local color draft. Saving binds it to this track without changing the global theme.')}
            </p>
          </div>
          <div className="grow" />
          <button className="pill" type="button" onClick={close}><Icon name="close" size={16} />{cn('关闭', 'Close')}</button>
        </div>
        <FoliaAiConnection en={en} session={s.session} task="theme" track={track?.id} onGenerated={acceptRemote} />
        <ThemeEditor draft={draft} image="" edit={(next) => { setSaved(''); edit(next) }} en={en} />
        {saved && <p className="folia-theme-saved" role="status">{saved}</p>}
        <div className="row folia-theme-actions">
          <span className="folia-theme-note">{cn('AI 草稿会先经过颜色和对比度校验。', 'AI drafts are checked for colors and contrast before saving.')}</span>
          <div className="grow" />
          <button className="pill" type="button" onClick={() => save(false)} disabled={!track || saving}>
            <Icon name="applyThemeEdit" size={16} />{cn('保存并绑定', 'Save and bind')}
          </button>
          <button className="pill primary" type="button" onClick={() => save(true)} disabled={!track || saving}>
            <Icon name="applyTheme" size={16} />{cn('绑定并设为全局', 'Bind and apply globally')}
          </button>
        </div>
      </section>
    </div>
  )
}
