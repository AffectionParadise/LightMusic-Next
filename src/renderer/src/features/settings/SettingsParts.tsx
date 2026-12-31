import { Reveal } from '../../ui/Disclosure'
import { ClearField, ClearTextArea } from '../../ui/Inputs'
import { Icon, SegmentSetting } from '../../ui/Controls'
import { parseReadings, type ReadingMode } from '../../../../core/japanese'
import { SettingExplanation } from './SettingExplanation'
import { useId, useState, type ReactNode } from 'react'
import { validProxy } from '../../../../shared/keys'
import type { Shared } from '../../lib/appContract'
type Part = Pick<Shared, 's' | 'set' | 'send' | 'en'>

const readingLimit = 4096

function ReadingField({
  title,
  clearLabel,
  hint,
  example,
  value,
  valid,
  en,
  onChange,
  rows = 2,
  children
}: {
  title: string
  clearLabel: string
  hint: string
  example: string
  value: string
  valid: boolean
  en: boolean
  onChange: (text: string) => void
  rows?: number
  children?: ReactNode
}) {
  const id = useId()
  return (
    <div className="reading-field">
      <div className="reading-heading">
        <label htmlFor={id}>{title}</label>
        {children}
      </div>
      <ClearTextArea
        id={id}
        aria-describedby={id + '-hint'}
        aria-invalid={!valid}
        clearLabel={clearLabel}
        spellCheck={false}
        rows={rows}
        maxLength={readingLimit}
        placeholder={example}
        value={value}
        change={onChange}
      />
      <div className="reading-meta">
        <span id={id + '-hint'}>
          {valid ? hint : en ? `Check each line, e.g. ${example}` : `请检查每行的格式，例如「${example}」`}
        </span>
        <span>
          {value.length} / {readingLimit}
        </span>
      </div>
    </div>
  )
}

export function ReadingEditor({ s, en, track }: { s: Shared['s']; en: boolean; track: string }) {
  const cn = (zh: string, english: string) => (en ? english : zh)
  const [mode, choose] = useState<ReadingMode>(s.songReadings?.mode ?? 'auto')
  const [dictionary, write] = useState(s.readingDictionary ?? '')
  const [corrections, correct] = useState(s.songReadings?.corrections ?? '')
  const [status, message] = useState('')
  const dictionaryValid = !!parseReadings(dictionary)
  const correctionsValid = !!parseReadings(corrections)
  const valid = dictionaryValid && correctionsValid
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
            <summary>
              {track
                ? cn('编辑读音词典与本曲修正', 'Edit readings and dictionary')
                : cn('编辑读音词典', 'Edit dictionary')}
            </summary>
            <div className="reading-guide">
              {cn(
                '每行填写一条「原文 = 罗马音」，优先保留音源已有读音。',
                'Enter one original = reading per line. Supplied readings take priority.'
              )}
            </div>
            {track && (
              <ReadingField
                title={single}
                clearLabel={cn('清空本曲读音草稿', 'Clear track readings draft')}
                hint={cn('仅匹配本曲的完整原文。', 'Matches full lines in this track only.')}
                example="明日 = asu"
                value={corrections}
                valid={correctionsValid}
                en={en}
                onChange={(text) => {
                  correct(text)
                  message('')
                }}
              />
            )}
            <ReadingField
              title={dict}
              clearLabel={cn('清空词典草稿', 'Clear dictionary draft')}
              rows={3}
              hint={cn(
                '匹配所有歌曲的日语词或整行，支持 UTF-8 文本。',
                'Matches Japanese words and lines in all tracks. Use UTF-8 text.'
              )}
              example="東京 = toukyou"
              value={dictionary}
              valid={dictionaryValid}
              en={en}
              onChange={(text) => {
                write(text)
                message('')
              }}
            >
              <div className="reading-actions">
                <button className="pill" type="button" onClick={() => void importDictionary()}>
                  <Icon name="dictionaryRead" size={15} />
                  {cn('导入词典', 'Import dictionary')}
                </button>
                <button
                  className="pill"
                  type="button"
                  disabled={!dictionary.trim() || !dictionaryValid}
                  onClick={async () =>
                    message(await window.light.send({ type: 'exportReadings', dictionary }))
                  }
                >
                  <Icon name="dictionaryWrite" size={15} />
                  {cn('导出词典', 'Export dictionary')}
                </button>
              </div>
            </ReadingField>
          </details>
        )}
      </Reveal>
      <div className="reading-save">
        <span role="status">
          {!valid
            ? cn('请修正格式后再保存。', 'Correct the format before saving.')
            : status ||
              (mode === 'provided'
                ? cn(
                    '仅采用已有罗马音，不影响假名注音。',
                    'Only supplied romanization is used. Furigana is independent.'
                  )
                : cn('仅在本机生效。清空后保存可重置。', 'Local to this device. Clear and save to reset.'))}
        </span>
        <button
          type="button"
          className="pill primary"
          disabled={!dirty || !valid}
          onClick={() => void save()}
        >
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
  const valid = validProxy(url)
  const problem = useId()
  return (
    <>
      <SettingExplanation pref="proxy" title={en ? 'Online proxy' : '在线代理'} en={en} />
      <div className="row">
        <ClearField
          className="proxy-address"
          aria-label={en ? 'Online proxy' : '在线代理'}
          aria-invalid={!valid}
          aria-describedby={valid ? undefined : problem}
          clearLabel={en ? 'Clear proxy address' : '清空代理地址'}
          value={url}
          maxLength={200}
          placeholder="http://127.0.0.1:7890"
          change={write}
        />
        <button
          className="pill"
          disabled={!valid || p.proxy === url}
          onClick={() => set({ proxy: url })}
        >
          <Icon name="proxyApply" size={16} />
          {en ? 'Apply' : '应用代理'}
        </button>
      </div>
      <Reveal>{!valid && (
        <p id={problem} role="alert">
          {en
            ? 'Enter an HTTP or HTTPS host with an optional port. Remove credentials, paths, query parameters and fragments.'
            : '请填写 HTTP 或 HTTPS 地址，可附端口。请移除账号密码、路径、查询参数和片段。'}
        </p>
      )}</Reveal>
    </>
  )
}
