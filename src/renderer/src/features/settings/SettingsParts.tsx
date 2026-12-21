import { Reveal } from '../../ui/Disclosure'
import { Icon } from '../../ui/Controls'
import { parseReadings, type ReadingMode } from '../../../../core/japanese'
import { SegmentSetting } from '../../ui/Controls'
import { SettingExplanation } from './SettingExplanation'
import { useState } from 'react'
import { validProxy } from '../../../../shared/keys'
import type { Shared } from '../../App'
type Part = Pick<Shared, 's' | 'set' | 'send' | 'en'>
export function ReadingEditor({ s, en, track }: { s: Shared['s']; en: boolean; track: string }) {
  const cn = (zh: string, english: string) => (en ? english : zh)
  const [mode, choose] = useState<ReadingMode>(s.songReadings?.mode ?? 'auto')
  const [dictionary, write] = useState(s.readingDictionary ?? '')
  const [corrections, correct] = useState(s.songReadings?.corrections ?? '')
  const [status, message] = useState('')
  const valid = !!parseReadings(dictionary) && !!parseReadings(corrections)
  const dirty =
    mode !== (s.songReadings?.mode ?? 'auto') ||
    dictionary !== (s.readingDictionary ?? '') ||
    corrections !== (s.songReadings?.corrections ?? '')
  const title = cn('本曲读音', 'Track readings')
  const dict = cn('本地读音词典', 'Personal dictionary')
  const single = cn('本曲整行修正', 'Exact lines for this track')
  async function importDictionary() {
    const data = await window.light.send({ type: 'importReadings' })
    if (!data) return
    if (!data.startsWith('{')) return message(data)
    const imported = JSON.parse(data).dictionary
    write(imported)
    message(cn('已载入草稿，保存后替换本地词典。', 'Draft loaded. Save to replace your dictionary.'))
  }
  async function save() {
    const err = await window.light.send({ type: 'saveReadings', track, mode, dictionary, corrections })
    message(err || cn('已保存', 'Saved'))
  }
  return (
    <div className="reading-editor">
      {track && (
        <SettingExplanation pref="readingMode" title={title} en={en}>
          <SegmentSetting
            title={title}
            value={mode}
            options={[
              ['auto', cn('自动', 'Auto')],
              ['japanese', cn('日语', 'Japanese')],
              ['provided', cn('仅原有', 'Provided only')]
            ]}
            change={(v) => {
              choose(v as ReadingMode)
              message('')
            }}
          />
        </SettingExplanation>
      )}
      <Reveal>
        {s.prefs.romaji && (
          <details className="reading-fields">
            <summary>{cn('编辑读音词典与本曲修正', 'Edit readings and dictionary')}</summary>
            <p>
              {cn(
                '使用 UTF-8 文本，最多 4096 字符。每行一条，格式为「原文 = 罗马音」。保留音源已有读音，修改仅在本机生效。',
                'Use UTF-8 text up to 4096 characters. Enter one original = reading per line. Existing readings take priority. Changes stay on this device.'
              )}
            </p>
            {track && (
              <label>
                {single}
                <textarea
                  aria-label={single}
                  spellCheck={false}
                  rows={2}
                  maxLength={4096}
                  placeholder="明日 = asu"
                  value={corrections}
                  onChange={(e) => {
                    correct(e.target.value)
                    message('')
                  }}
                />
              </label>
            )}
            <div className="reading-save">
              <button className="pill" type="button" onClick={() => void importDictionary()}>
                <Icon name="dictionaryRead" size={15} />
                {cn('导入词典', 'Import dictionary')}
              </button>
              <button
                className="pill"
                type="button"
                disabled={!dictionary.trim() || !parseReadings(dictionary)}
                onClick={async () => message(await window.light.send({ type: 'exportReadings', dictionary }))}
              >
                <Icon name="dictionaryWrite" size={15} />
                {cn('导出词典', 'Export dictionary')}
              </button>
            </div>
            <label>
              {dict}
              <textarea
                aria-label={dict}
                spellCheck={false}
                rows={3}
                maxLength={4096}
                placeholder="東京 = toukyou"
                value={dictionary}
                onChange={(e) => {
                  write(e.target.value)
                  message('')
                }}
              />
            </label>
            <p>
              {cn(
                '词典适用于所有歌曲中识别出的日语词或整行。本曲修正只匹配这首歌的完整原文。清空后保存即可重置。',
                'The dictionary matches Japanese tokens and full lines. Track corrections match entire original lines. Clear and save to reset.'
              )}
            </p>
          </details>
        )}
      </Reveal>
      <div className="reading-save">
        <span role="status">
          {!valid
            ? cn('请检查格式，例如「東京 = toukyou」', 'Use the form 東京 = toukyou')
            : status ||
              (mode === 'provided'
                ? cn(
                    '仅采用已有罗马音，不影响假名注音。',
                    'Only supplied romanization is used. Furigana is independent.'
                  )
                : '')}
        </span>
        <button type="button" className="pill" disabled={!dirty || !valid} onClick={() => void save()}>
          <Icon name="dictionarySave" size={16} />
          {cn('保存读音', 'Save readings')}
        </button>
      </div>
    </div>
  )
}

export { Shortcuts } from '../commands/ShortcutEditor'
export function Network({ s, set, en }: Part) {
  const p = s.prefs
  const [url, write] = useState(p.proxy)
  return (
    <>
      <SettingExplanation pref="proxy" title={en ? 'Online proxy' : '在线代理'} en={en} />
      <div className="row">
        <input
          className="proxy-address grow"
          aria-label={en ? 'Online proxy' : '在线代理'}
          value={url}
          maxLength={200}
          placeholder="http://127.0.0.1:7890"
          onChange={(e) => write(e.target.value)}
        />
        <button
          className="pill"
          disabled={!validProxy(url) || p.proxy === url}
          onClick={() => set({ proxy: url })}
        >
          <Icon name="proxyApply" size={16} />
          {en ? 'Apply' : '应用代理'}
        </button>
      </div>
    </>
  )
}
