import { SegmentSetting } from './Controls'
import { SettingExplanation, SettingRow } from './SettingExplanation'
import { RotateCcw, Check, Trash2 } from 'lucide-react'
import { describeBytes } from '../../shared/download'
import { useState, useEffect, useRef } from 'react'
import { bindings, shortcuts, chord, allowedKey, validProxy } from '../../shared/keys'
import type { Shared } from './App'
type Part = Pick<Shared, 's' | 'set' | 'send' | 'en'>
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
          : '点选下方输入框并按下新组合键。仅在轻音窗口内生效。'}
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
        onClick={() => {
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
export function Network({ s, set, en }: Part) {
  const p = s.prefs
  const [url, write] = useState(p.proxy)
  const [usage, scan] = useState<{ pcm: number; images: number; other: number } | null>()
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
      <div className="cache-summary" aria-live="polite">
        <div className="row">
          <strong>
            {en ? 'Media cache' : '媒体缓存'} ·{' '}
            {usage
              ? describeBytes(usage.pcm + usage.images + usage.other)
              : usage === undefined
                ? '…'
                : '—'}
          </strong>
          <div className="grow" />
          <button
            className="pill"
            disabled={clearing || usage === undefined}
            onClick={() => reload((n) => n + 1)}
          >
            <RotateCcw size={15} aria-hidden />
            {en ? 'Refresh' : '刷新统计'}
          </button>
        </div>
        {usage && (
          <p>
            {en ? 'PCM' : '转码'} {describeBytes(usage.pcm)} · {en ? 'Images' : '图片'}{' '}
            {describeBytes(usage.images)} · {en ? 'Other' : '其他'} {describeBytes(usage.other)}
          </p>
        )}
        {message && <p>{message}</p>}
      </div>
      <SettingExplanation pref="cachePolicy" title={en ? 'PCM cleanup' : '转码缓存清理'} en={en}>
        <SegmentSetting
          title={en ? 'PCM cleanup' : '转码缓存清理'}
          value={p.cachePolicy}
          options={[
            ['trim', en ? 'Limit' : '按上限'],
            ['exit', en ? 'Clear on exit' : '退出清空'],
            ['manual', en ? 'Manual' : '仅手动']
          ]}
          change={(cachePolicy) => set({ cachePolicy })}
        />
      </SettingExplanation>
      {p.cachePolicy !== 'manual' && (
        <SettingRow pref="cacheLimit" title={en ? 'PCM cache limit' : '转码缓存上限'} en={en}>
          <select value={p.cacheLimit} onChange={(e) => set({ cacheLimit: Number(e.target.value) })}>
            {[...new Set([128, 256, 512, 1024, 2048, 4096, p.cacheLimit])]
              .sort((a, b) => a - b)
              .map((n) => (
                <option key={n} value={n}>
                  {n} MiB
                </option>
              ))}
          </select>
        </SettingRow>
      )}
      <p>
        {en
          ? 'Only generated PCM files are removed. Music and downloads are preserved.'
          : '仅清理程序生成的转码文件，保留原始音乐、下载和封面。'}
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
        {en ? 'Clear cache' : '清理转码与在线查询缓存'}
      </button>
    </>
  )
}
