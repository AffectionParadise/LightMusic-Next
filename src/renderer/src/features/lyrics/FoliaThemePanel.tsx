import { useState } from 'react'
import type { Shared } from '../../lib/appContract'
import type { Theme } from '../../../../core/theme'
import { FoliaExchange } from './FoliaExchange'
import { songColors, songPair, readableSongTheme } from '../../../../shared/foliaColors'
import { fromTheme, withSongColors } from '../../../../core/foliaPair'
import { foliaPrompt, themeExcerpt } from '../../../../core/foliaAiInput'
import { lyricSegmentEntries } from '../../../../core/lyricSegmentation'
import { generateFoliaTheme } from '../../../../core/foliaTheme'
import { Reveal } from '../../ui/Disclosure'
import { aiFeedback, decode } from './foliaAiFeedback'
import { active } from '../../../../shared/model'
import { Icon } from '../../ui/Controls'
import { ClearTextArea } from '../../ui/Inputs'
import { useDialogFocus } from '../../ui/Popups'
import { ThemeEditor } from '../settings/ThemeEditor'
import { FoliaAiConnection } from './FoliaAiConnection'
import type { FoliaAiReply } from '../../../../shared/foliaAi'
import './foliaThemePanel.css'

type Props = Pick<Shared, 's' | 'en' | 'send'> & {
  theme: Theme; time: number; total: number; playing: boolean; close: () => void
}

export function FoliaThemePanel({ s, en, theme, time, total, playing, close }: Props) {
  const track = active(s)
  const bound = s.themes.find(item => item.id === (track && s.prefs.songThemes[track.id]))?.folia
  const [side, select] = useState<'light' | 'dark'>(bound ? s.dark ? 'dark' : 'light' : theme.mode === 'LIGHT' ? 'light' : 'dark')
  const [pair, setPair] = useState(() => bound ?? {
    light: fromTheme(generateFoliaTheme(theme, track?.title || '', theme.colors.accent, 'LIGHT')),
    dark: fromTheme(generateFoliaTheme(theme, track?.title || '', theme.colors.accent, 'DARK'))
  })
  const [json, setJson] = useState('')
  const draft = withSongColors(theme, pair[side])
  const lyrics = s.lines.map(line => line.text)
  const prompt = foliaPrompt('theme', { title: track?.title.slice(0, 256), lyric: themeExcerpt(lyricSegmentEntries(s.lines)) })
  const [saved, setSaved] = useState('')
  const dialog = useDialogFocus<HTMLElement>('foliaTheme', '.folia-theme-launch')
  const cn = (zh: string, english: string) => (en ? english : zh)
  const [saving, setSaving] = useState(false)
  async function save(apply: boolean) {
    if (!track || saving) return
    const invalid = (['dark', 'light'] as const).find(key => !pair[key].name.trim() || !readableSongTheme(pair[key]))
    if (invalid) {
      select(invalid)
      setSaved(pair[invalid].name.trim() ? aiFeedback(en, 'contrast') : cn('请填写主题名称。', 'Enter a theme name.'))
      return
    }
    setSaving(true)
    try {
      const result = decode<{ ok: boolean; code?: string }>(await window.light.send({
      session: s.session,
      type: 'saveSongTheme',
      track: track.id,
      apply,
      pair,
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
    const key = reply.theme.mode === 'LIGHT' ? 'light' : 'dark'
    setPair(reply.pair ?? { ...pair, [key]: reply.theme })
    select(key)
  }
  function importTheme() {
    try {
      const value = JSON.parse(json)
      const next = songPair(value, lyrics)
      const colors = next?.[side] ?? songColors(value, lyrics)
      if (!colors) throw Error()
      acceptRemote({ ok: true, task: 'theme', elapsedMs: 0, theme: colors, pair: next })
      setJson('')
      setSaved(cn('已载入配色草稿。', 'Color draft loaded.'))
    } catch {
      setSaved(cn('请检查明暗主题和颜色格式。', 'Check both palettes and their color values.'))
    }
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
          <div className="folia-theme-editor-shell">
            <small>{cn('深浅配色分别编辑，一起保存。外观跟随系统时自动切换。', 'Edit each appearance separately. Both are saved together and follow system mode when enabled.')}</small>
            <ThemeEditor draft={draft} image="" preview={{ title: track?.title || '', time, total, playing }} edit={next => {
              setSaved('')
              if (next.mode !== draft.mode) select(next.mode === 'LIGHT' ? 'light' : 'dark')
              else setPair({ ...pair, [side]: { ...fromTheme(next, pair[side]), name: next.zh } })
            }} en={en} />
          </div>
          <div className="folia-exchange">
            <Reveal>{!!(pair[side].wordColors?.length || pair[side].lyricsIcons?.length) && (
              <div className="folia-exchange-actions">
                <small>{cn('歌词关键词与图标', 'Lyric words and icons')} · {[
                  ...pair[side].wordColors?.map(entry => entry.word) ?? [], ...pair[side].lyricsIcons ?? []
                ].join(' · ')}</small>
                <button type="button" className="pill" onClick={() => {
                  setPair({ ...pair, [side]: fromTheme(draft) })
                  setSaved('')
                }}>{cn('移除装饰', 'Remove decorations')}</button>
              </div>
            )}</Reveal>
            <FoliaExchange en={en} prompt={prompt} draft={JSON.stringify(pair, null, 2)} notify={setSaved} />
            <ClearTextArea aria-label={cn('导入主题 JSON', 'Import theme JSON')} rows={2} maxLength={32768}
              clearLabel={cn('清空主题 JSON', 'Clear theme JSON')}
              placeholder={cn('粘贴单套或明暗双主题 JSON', 'Paste a single palette or a light/dark pair')}
              value={json} change={setJson} />
            <div className="folia-exchange-actions">
              <button className="pill" type="button" disabled={!json.trim()} onClick={importTheme}>{cn('载入配色', 'Load colors')}</button>
            </div>
          </div>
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
