import { useState } from 'react'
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
        <label key={key}>
          {names[i]}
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
        </label>
      ))}
      <p>{error}</p>
      <button
        className="pill"
        onClick={() => {
          set(shortcuts)
          notify('')
        }}
      >
        {en ? 'Reset shortcuts' : '恢复默认快捷键'}
      </button>
    </>
  )
}
export function Network({ s, set, send, en }: Part) {
  const p = s.prefs
  const [url, write] = useState(p.proxy)
  return (
    <>
      <p>
        {en
          ? 'HTTP or HTTPS proxy for online music. Clear to connect directly.'
          : '在线音乐服务使用 HTTP 或 HTTPS 代理。留空直连，不保存用户名或密码。'}
      </p>
      <div className="row">
        <input
          className="hotkey grow"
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
          {en ? 'Apply' : '应用代理'}
        </button>
      </div>
      <label>
        {en ? 'PCM cache limit' : '转码缓存上限'}
        <select value={p.cacheLimit} onChange={(e) => set({ cacheLimit: Number(e.target.value) })}>
          {[128, 256, 512, 1024, 2048, 4096].map((n) => (
            <option key={n} value={n}>
              {n} MiB
            </option>
          ))}
        </select>
      </label>
      <label>
        {en ? 'Clear PCM on exit' : '退出后清除转码缓存'}
        <input
          type="checkbox"
          checked={p.clearOnExit}
          onChange={() => set({ clearOnExit: !p.clearOnExit })}
        />
      </label>
      <p>
        {en
          ? 'Only generated PCM files are removed. Music and downloads are preserved.'
          : '仅清理程序生成的转码文件，保留原始音乐、下载和封面。'}
      </p>
      <button className="pill" onClick={() => send({ type: 'clearCache' })}>
        {en ? 'Clear cache' : '清理转码与在线查询缓存'}
      </button>
    </>
  )
}
