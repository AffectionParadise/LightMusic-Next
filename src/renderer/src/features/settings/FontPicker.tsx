import { useLayoutEffect, useState, useEffect } from 'react'
import { bindFont, cssFont, unregisterFont } from '../../../../shared/registerFont'
import { fontFamily, type FontItem, fonts } from '../../../../shared/fonts'
import type { Shared } from '../../lib/appContract'
import { SettingExplanation, SettingRow } from './SettingExplanation'
import {
  Check,
  Import as ActionImport,
  Type as ActionType,
  FilePlus2,
  PanelsTopLeft as ActionPanelsTopLeft,
  Captions as ActionCaptions,
  SearchX
} from 'lucide-react'
import { Reveal, Disclosure } from '../../ui/Disclosure'
import { Segments, Icon as ControlIcon } from '../../ui/Controls'
import { ClearField } from '../../ui/Inputs'
import { BusyIcon } from '../../ui/BusyIcon'
import { ListViewport } from '../../ui/ListViewport'
import { askUser } from '../../ui/DecisionDialog'
import { EmptyState } from '../../ui/EmptyState'

function FontPreview({ font }: { font: string }) {
  useLayoutEffect(() => {
    // 预览切换时前后两面可能同时可见。
    const slot = 'preview:' + font
    bindFont(slot, font)
    return () => bindFont(slot, '')
  }, [font])
  return (
    <div className="type-preview" style={{ fontFamily: cssFont(fontFamily(font)!) }}>
      山海之间 · 夜の歌 · Music 0123
    </div>
  )
}

export function FontPicker({ s, set, en }: Pick<Shared, 's' | 'set' | 'en'>) {
  const p = s.prefs
  const [system, showSystem] = useState(false)
  const [families, updateFamilies] = useState<FontItem[]>([])
  const [files, updateFiles] = useState<FontItem[]>([])
  const [query, filter] = useState('')
  const [busy, working] = useState(false)
  const [message, notify] = useState('')
  const [preview, choose] = useState('')
  const cn = (zh: string, eng: string) => (en ? eng : zh)
  const failure = cn(
    '无法读取字体，请检查系统权限后重试。',
    'Cannot read fonts. Check permissions and try again.'
  )
  const refresh = async () => updateFiles(JSON.parse(await window.light.send({ type: 'fontList' })))
  useEffect(() => {
    void refresh().catch(() => notify(failure))
  }, [failure])
  async function scan() {
    if (busy) return
    working(true)
    notify('')
    try {
      const local = window as Window & { queryLocalFonts?: () => Promise<{ family: string }[]> }
      let names: string[] = []
      if (local.queryLocalFonts)
        names = await local
          .queryLocalFonts()
          .then((list) => list.map((x) => x.family))
          .catch(() => [])
      if (!names.length) names = JSON.parse(await window.light.send({ type: 'fontSystem' }))
      const unique = new Set(
        names.map((x) => x.trim()).filter((x) => x && !x.startsWith('@') && fontFamily('local:' + x))
      )
      updateFamilies(
        [...unique].sort((a, b) => a.localeCompare(b)).map((name) => ({ name, key: 'local:' + name }))
      )
      if (!unique.size) notify(failure)
    } catch {
      notify(failure)
    } finally {
      working(false)
    }
  }
  async function changeFile(key?: string) {
    if (busy) return
    working(true)
    notify('')
    try {
      if (key) {
        await window.light.send({ type: 'fontDelete', id: key.slice(5) })
        unregisterFont(key)
        choose('')
      } else {
        const { errors, count } = JSON.parse(await window.light.send({ type: 'fontImport' }))
        notify(
          [
            count
              ? cn(
                  '已校验 ' + count + ' 个字面，重复字体自动合并。',
                  count + ' faces checked. Duplicates merged.'
                )
              : '',
            ...errors
          ]
            .filter(Boolean)
            .join('\n')
        )
        filter('')
        choose('')
        showSystem(false)
      }
      await refresh()
    } catch {
      notify(failure)
    } finally {
      working(false)
    }
  }
  function tab(local: boolean) {
    showSystem(local)
    notify('')
    filter('')
    choose('')
    if (local && !families.length) void scan()
  }
  const options = system ? families : files
  const rows = options.filter((f) => f.name.toLowerCase().includes(query.trim().toLowerCase()))
  const label = (key: string) =>
    files.find((f) => f.key === key)?.name ||
    (key.startsWith('local:') ? key.slice(6) : cn('未找到字体，已回退', 'Unavailable · using fallback'))
  const custom = (key: string) => key.startsWith('file:') || key.startsWith('local:')
  const choices = [{ key: 'system', family: 'Segoe UI', name: '系统', en: 'System' }, ...fonts]
  return (
    <>
      <SettingExplanation pref="uiFont" title={en ? 'Interface font' : '界面字体'} en={en} />
      <div className="font-choices" role="group" aria-label={en ? 'Interface font' : '界面字体'}>
        {choices.map((font) => (
          <button
            key={font.key}
            aria-pressed={p.uiFont === font.key}
            onClick={() => set({ uiFont: font.key })}
          >
            <strong style={{ fontFamily: font.family }} aria-hidden="true">
              {en ? 'Aa' : '字体'}
            </strong>
            <span>{en ? font.en : font.name}</span>
            {p.uiFont === font.key && <Check size={13} />}
          </button>
        ))}
      </div>
      <Reveal>
        {custom(p.uiFont) && (
          <p className="font-selected">
            {cn('界面 · ', 'Interface · ')}
            {label(p.uiFont)}
          </p>
        )}
      </Reveal>
      <SettingRow pref="lyricFont" title={en ? 'Lyrics font' : '歌词字体'} en={en}>
        <select value={p.lyricFont} onChange={(e) => set({ lyricFont: e.target.value })}>
          {custom(p.lyricFont) && <option value={p.lyricFont}>{label(p.lyricFont)}</option>}
          <option value="inherit">{en ? 'Follow interface' : '跟随界面'}</option>
          {choices.map((f) => (
            <option key={f.key} value={f.key}>
              {en ? f.en : f.name}
            </option>
          ))}
        </select>
      </SettingRow>
      <p className="font-sample" style={{ fontFamily: 'var(--lyric-type)' }}>
        {en ? 'Moonlight on the water · 012345' : '月光落在海面上 · LightMusic 012345'}
      </p>
      <section className="type-library">
        <div className="type-toolbar">
          <Segments
            label={cn('字体来源', 'Font source')}
            keys={['imported', 'system']}
            items={[
              cn('已导入', 'Imported') + ' · ' + files.length,
              cn('系统字体', 'System fonts') + (families.length ? ' · ' + families.length : '')
            ]}
            icons={[<ActionImport size={15} aria-hidden />, <ActionType size={15} aria-hidden />]}
            disabled={[busy, busy]}
            value={Number(system)}
            change={(i) => tab(i === 1)}
          />
          <button className="pill" disabled={busy} onClick={() => void changeFile()}>
            <FilePlus2 size={15} />
            {cn('导入字体', 'Import fonts')}
          </button>
        </div>
        <Reveal>
          {system || files.length > 0 ? (
            <div className="type-toolbar">
              <ClearField
                className="pattern"
                value={query}
                change={filter}
                clearLabel={cn('清空', 'Clear')}
                placeholder={cn('搜索字体名称', 'Search by family')}
                aria-label={cn('搜索字体', 'Search fonts')}
              />
              {system && (
                <button
                  className="pill"
                  aria-label={cn('刷新字体', 'Rescan fonts')}
                  disabled={busy}
                  onClick={() => void scan()}
                >
                  <ControlIcon name="fontRefresh" size={15} />
                </button>
              )}
            </div>
          ) : null}
        </Reveal>
        <Reveal>
          {busy && (
            <p role="status">
              <BusyIcon />
              {cn('正在读取和校验字体…', 'Reading and validating fonts…')}
            </p>
          )}
        </Reveal>
        <Reveal>{message && <p role="status">{message}</p>}</Reveal>
        <Reveal>
          {!!rows.length && (
            <ListViewport en={en} className="type-list">
              {rows.map((f) => (
                <div key={f.key} className="type-item">
                  <button
                    className="type-name"
                    aria-expanded={preview === f.key}
                    onClick={() => {
                      choose(preview === f.key ? '' : f.key)
                    }}
                  >
                    {f.name}
                  </button>
                  <button
                    disabled={busy}
                    aria-pressed={p.uiFont === f.key}
                    onClick={() => set({ uiFont: f.key })}
                  >
                    <ActionPanelsTopLeft size={15} aria-hidden="true" className="action-symbol" />
                    {cn('界面', 'UI')}
                  </button>
                  <button
                    disabled={busy}
                    aria-pressed={p.lyricFont === f.key}
                    onClick={() => set({ lyricFont: f.key })}
                  >
                    <ActionCaptions size={15} aria-hidden="true" className="action-symbol" />
                    {cn('歌词', 'Lyrics')}
                  </button>
                  {!system && (
                    <button
                      disabled={busy}
                      aria-label={cn('移除 ', 'Remove ') + f.name}
                      onClick={async () => {
                        const answer = await askUser({
                          kind: 'remove',
                          title: cn('移除字体？', 'Remove font?'),
                          description: cn(
                            '仅移除应用内的副本，系统字体和原文件会保留。',
                            'Only the app copy will be removed. System fonts and the original file are kept.'
                          ),
                          items: [{ title: f.name }],
                          danger: true,
                          confirm: cn('确认移除', 'Remove font')
                        })
                        if (answer === 'confirm') void changeFile(f.key)
                      }}
                    >
                      <ControlIcon name="fontRemove" size={14} />
                    </button>
                  )}
                  <Disclosure>{preview === f.key && <FontPreview font={f.key} />}</Disclosure>
                </div>
              ))}
            </ListViewport>
          )}
        </Reveal>
        <Reveal>
          {!busy && !rows.length && !!options.length && (
            <EmptyState
              compact
              icon={SearchX}
              title={cn('没有匹配的字体', 'No matching fonts')}
              description={cn('换一个关键词，或清除筛选。', 'Try another keyword or clear the filter.')}
            />
          )}
        </Reveal>
        <p>
          {cn(
            '点击名称预览，分别应用到界面或歌词。支持多选 TTF、OTF、TTC、OTC、WOFF、WOFF2、EOT 和 SVG 字体，部分旧格式需 FontForge。字体副本仅存于本应用。',
            'Select a name to preview, then apply to UI or lyrics. Import TTF, OTF, TTC, OTC, WOFF, WOFF2, EOT or SVG fonts. Some older formats need FontForge. Copies stay in this app.'
          )}
        </p>
      </section>
    </>
  )
}
