import { Reveal } from '../../ui/Disclosure'
import { FolderOpen as ActionFolderOpen, RotateCcw as ActionRotateCcw } from 'lucide-react'
import { askUser } from '../../ui/DecisionDialog'
import { parseReadings, type ReadingMode } from '../../../../core/japanese'
import { helpTip } from './settingHelp'
import { SegmentSetting } from '../../ui/Controls'
import { Spinner } from '../../ui/Inputs'
import { SettingExplanation, SettingRow } from './SettingExplanation'
import { RotateCcw, RefreshCw, Check, Trash2, FileInput, FileOutput } from 'lucide-react'
import { describeBytes } from '../../../../shared/download'
import { useState, useEffect, useRef } from 'react'
import { bindings, shortcuts, chord, allowedKey, validProxy } from '../../../../shared/keys'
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
              <FileInput size={15} />
              {cn('导入词典', 'Import dictionary')}
            </button>
            <button
              className="pill"
              type="button"
              disabled={!dictionary.trim() || !parseReadings(dictionary)}
              onClick={async () => message(await window.light.send({ type: 'exportReadings', dictionary }))}
            >
              <FileOutput size={15} />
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
          <Check size={16} />
          {cn('保存读音', 'Save readings')}
        </button>
      </div>
    </div>
  )
}

export function Shortcuts({ s, set, en }: Part) {
  const p = s.prefs
  const [error, notify] = useState('')
  const names = en
    ? [
        'Play or pause',
        'Previous',
        'Next',
        'Rewind',
        'Forward',
        'Video fullscreen',
        'Volume up',
        'Volume down',
        'Mute',
        'Desktop lyrics',
        'Mini player',
        'Main window'
      ]
    : [
        '播放或暂停',
        '上一首',
        '下一首',
        '快退',
        '快进',
        '视频全屏',
        '增大音量',
        '减小音量',
        '静音',
        '桌面歌词',
        '迷你播放器',
        '主窗口'
      ]
  return (
    <>
      <p>
        {en
          ? 'Focus a field and press a shortcut. Active only in LightMusic.'
          : '点选下方输入框并按下新组合键。仅在 LightMusic 窗口内生效。'}
      </p>
      {bindings.map((key, i) => (
        <SettingRow key={key} pref={key} title={names[i]} en={en}>
          <input
            className="hotkey"
            readOnly
            value={p[key]}
            onKeyDown={(e) => {
              if (e.key === 'Tab' || e.key === 'Escape') return
              e.preventDefault()
              e.stopPropagation()
              const value = chord(e)
              if (!value) return
              if (!allowedKey(value) || bindings.some((k) => k !== key && p[k] === value)) {
                notify(en ? 'Invalid or duplicate binding' : '该快捷键已被占用或不可用')
                return
              }
              notify('')
              set({ [key]: value })
            }}
          />
        </SettingRow>
      ))}
      <p>{error}</p>
      <button
        className="pill"
        {...helpTip('resetShortcuts', en)}
        onClick={async () => {
          const answer = await askUser({
            kind: 'settings',
            title: en ? 'Reset shortcuts?' : '恢复默认快捷键？',
            description: en
              ? 'All custom shortcuts will be replaced with the defaults.'
              : '所有自定义按键绑定将被默认快捷键替换。',
            confirm: en ? 'Reset shortcuts' : '恢复默认'
          })
          if (answer !== 'confirm') return
          set(shortcuts)
          notify('')
        }}
      >
        <RotateCcw size={16} aria-hidden />
        {en ? 'Reset shortcuts' : '恢复默认快捷键'}
      </button>
    </>
  )
}
function CacheFolder({ en }: { en: boolean }) {
  const [location, show] = useState<{
    active: string
    next: string
    custom: boolean
    unavailable: boolean
  }>()
  const [error, failed] = useState(false)
  async function request(type: 'cacheLocation' | 'chooseCacheFolder' | 'defaultCacheFolder') {
    try {
      const result = JSON.parse(await window.light.send({ type }))
      show(result)
      failed(false)
    } catch {
      failed(true)
    }
  }
  useEffect(() => {
    void request('cacheLocation')
  }, [])
  return (
    <>
      <SettingExplanation
        pref="cacheLocation"
        title={en ? 'Cache folder' : '缓存目录'}
        en={en}
        action={
          <div className="row">
            <button className="pill" onClick={() => void request('chooseCacheFolder')}><ActionFolderOpen size={15} aria-hidden="true" className="action-symbol" />
              {en ? 'Choose' : '选择目录'}
            </button>
            {(location?.custom || location?.unavailable) && (
              <button className="pill" onClick={() => void request('defaultCacheFolder')}><ActionRotateCcw size={15} aria-hidden="true" className="action-symbol" />
                {en ? 'Reset' : '恢复默认'}
              </button>
            )}
          </div>
        }
      />
      <div style={{ overflowWrap: 'anywhere' }} aria-live="polite">
        <Reveal>{location && <p>{location.active}</p>}</Reveal>
        <Reveal>
          {location && location.next !== location.active && (
            <p>
              {en ? 'After restart' : '重启后使用'} · {location.next}
            </p>
          )}
        </Reveal>
        <Reveal>
          {location?.unavailable && (
            <p>{en ? 'Selected folder unavailable. Using default.' : '所选目录不可用，已使用默认目录。'}</p>
          )}
        </Reveal>
        <Reveal>{error && <p>{en ? 'Cannot access the folder.' : '无法使用该目录，请检查读写权限。'}</p>}</Reveal>
      </div>
    </>
  )
}

export function Network({ s, set, en }: Part) {
  const p = s.prefs
  const cacheLimitTitle = en ? 'Limit per type (MiB)' : '每类缓存上限（MiB）'
  const [url, write] = useState(p.proxy)
  const [usage, scan] = useState<{ pcm: number; images: number; other: number; streams: number } | null>()
  const [refresh, reload] = useState(0)
  const [clearing, clear] = useState(false)
  const [message, notice] = useState('')
  const serial = useRef(0)
  useEffect(() => {
    const ticket = ++serial.current
    scan(undefined)
    void window.light
      .send({ type: 'cacheUsage' })
      .then((text) => {
        if (ticket === serial.current) scan(JSON.parse(text))
      })
      .catch(() => {
        if (ticket === serial.current) scan(null)
      })
    return () => {
      serial.current++
    }
  }, [refresh])
  return (
    <>
      <SettingExplanation pref="proxy" title={en ? 'Online proxy' : '在线代理'} en={en} />
      <div className="row">
        <input
          className="hotkey grow"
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
          <Check size={16} aria-hidden />
          {en ? 'Apply' : '应用代理'}
        </button>
      </div>
      <CacheFolder en={en} />
      <div className="cache-summary" aria-live="polite">
        <SettingExplanation
          pref="cacheUsage"
          title={en ? 'Media cache' : '媒体缓存'}
          en={en}
          action={
            <button
              className="pill"
              disabled={clearing || usage === undefined}
              onClick={() => reload((n) => n + 1)}
            >
              <RefreshCw size={15} aria-hidden />
              {en ? 'Refresh' : '刷新统计'}
            </button>
          }
        >
          <strong>
            {en ? 'Media cache' : '媒体缓存'} ·{' '}
            {usage
              ? describeBytes(usage.pcm + usage.images + usage.other + usage.streams)
              : usage === undefined
                ? '…'
                : '—'}
          </strong>
        </SettingExplanation>
        {usage && (
          <p>
            {en ? 'PCM' : '转码'} {describeBytes(usage.pcm)} · {en ? 'Images' : '图片'}{' '}
            {describeBytes(usage.images)} · {en ? 'Online audio' : '在线音频'}{' '}
            {describeBytes(usage.streams)} · {en ? 'Other' : '其他'} {describeBytes(usage.other)}
          </p>
        )}
        <Reveal>{message && <p>{message}</p>}</Reveal>
      </div>
      <SettingExplanation pref="cachePolicy" title={en ? 'PCM cleanup' : '转码缓存清理'} en={en}>
        <SegmentSetting
          title={en ? 'PCM cleanup' : '转码缓存清理'}
          value={p.cachePolicy}
          options={[
            ['trim', en ? 'Limit' : '按上限'],
            ['overflow', en ? 'If over' : '超限清空'],
            ['exit', en ? 'On exit' : '退出清空'],
            ['manual', en ? 'Manual' : '仅手动']
          ]}
          change={(cachePolicy) => set({ cachePolicy })}
        />
      </SettingExplanation>
      {(p.cachePolicy !== 'manual' || p.diskCache) && (
        <SettingExplanation
          pref="cacheLimit"
          title={cacheLimitTitle}
          en={en}
          action={
            <Spinner
              label={cacheLimitTitle}
              rejectInvalid
              min={0}
              max={4096}
              value={p.cacheLimit}
              change={(cacheLimit) => set({ cacheLimit })}
            />
          }
        />
      )}
      <p>
        {en
          ? 'Clear converted audio, temporary streams and cached queries. Music, downloads and cover art are kept.'
          : '清理转码文件、临时在线音频和查询缓存，保留原始音乐、下载和封面。'}
      </p>
      <button
        className="pill"
        disabled={clearing}
        onClick={async () => {
          clear(true)
          try {
            notice(await window.light.send({ type: 'clearCache' }))
          } catch {
            notice(en ? 'Unable to clear cache' : '无法清理缓存')
          } finally {
            clear(false)
            reload((n) => n + 1)
          }
        }}
      >
        <Trash2 size={16} aria-hidden />
        {en ? 'Clear cache' : '清理转码、在线音频和查询缓存'}
      </button>
    </>
  )
}
