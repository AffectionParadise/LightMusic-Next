import { BusyIcon } from '../../ui/BusyIcon'
import { Icon } from '../../ui/Controls'
import { useEffect, useState } from 'react'
import { CircleAlert, CircleCheck, MonitorCog, SquareTerminal } from 'lucide-react'
import type { DeveloperInfo } from '../../../../shared/model'
import { api } from '../../audio/audio'
import './developer.css'

const labels = {
  icons: ['应用图标', 'App icons'],
  themes: ['主题背景', 'Theme images'],
  updater: ['更新组件', 'Updater'],
  captions: ['字幕引擎', 'Caption engine'],
  dictionary: ['日语词典', 'Japanese dictionary'],
  gstreamer: ['内置 GStreamer', 'Bundled GStreamer']
}

export function RuntimeReport({ en }: { en: boolean }) {
  const cn = (zh: string, english: string) => (en ? english : zh)
  const [info, show] = useState<DeveloperInfo>()
  const [attempt, retry] = useState(0)
  const [busy, wait] = useState(true)
  const [status, report] = useState<'error' | 'copied' | 'denied'>()
  useEffect(() => {
    let active = true
    wait(true)
    report(undefined)
    void api
      .developerInfo()
      .then((value) => {
        if (active) show(value)
      })
      .catch(() => {
        if (active) {
          show(undefined)
          report('error')
        }
      })
      .finally(() => {
        if (active) wait(false)
      })
    return () => {
      active = false
    }
  }, [attempt])
  const checks = info ? Object.entries(info.resources) : []
  const passed = checks.filter(([, ok]) => ok).length
  const copy = async () => {
    if (!info) return
    try {
      await navigator.clipboard.writeText(JSON.stringify(info, null, 2))
      report('copied')
    } catch {
      report('denied')
    }
  }
  return (
    <div className="dev-report" aria-busy={busy}>
      {info && (
        <>
          <div className="dev-build">
            <MonitorCog size={22} aria-hidden />
            <strong>LightMusic {info.version}</strong>
            <span>{info.packaged ? cn('发行版', 'Packaged') : cn('开发版', 'Development')}</span>
          </div>
          <dl className="dev-versions">
            {[
              [
                cn('平台', 'Platform'),
                ({ win32: 'Windows', darwin: 'macOS', linux: 'Linux' } as Record<string, string>)[
                  info.platform
                ] || info.platform,
                info.arch
              ],
              ['Electron', info.electron],
              ['Chromium', info.chrome],
              ['Node.js', info.node]
            ].map(([key, ...values]) => (
              <div key={key}>
                <dt>{key}</dt>
                <dd>{values.join(' · ')}</dd>
              </div>
            ))}
          </dl>
          <div className="dev-check-title">
            <strong>{cn('关键资源文件', 'Key resource files')}</strong>
            <span>
              {passed} / {checks.length} {cn('已找到', 'found')}
            </span>
          </div>
          <ul className="dev-checks">
            {checks.map(([key, ok]) => (
              <li key={key} data-found={ok}>
                {ok ? <CircleCheck size={15} aria-hidden /> : <CircleAlert size={15} aria-hidden />}
                {labels[key as keyof typeof labels][en ? 1 : 0]}
                <span>{ok ? cn('已找到', 'Found') : cn('缺失', 'Missing')}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      <div className="row wrap">
        <button className="pill primary" disabled={!info || busy} onClick={() => void copy()}>
          <Icon name="diagnosticsCopy" size={15} />
          {cn('复制诊断摘要', 'Copy diagnostics')}
        </button>
        <button className="pill" disabled={busy} onClick={() => retry((n) => n + 1)}>
          {busy ? <BusyIcon inline={false} /> : <Icon name="runChecks" size={15} />}
          {busy ? cn('检查中…', 'Checking…') : cn('重新检查', 'Check again')}
        </button>
      </div>
      <p role="status">
        {status === 'error'
          ? cn('读取运行环境失败，请重试。', 'Could not read the runtime. Try again.')
          : status === 'copied'
            ? cn('诊断摘要已复制。', 'Diagnostics copied.')
            : status === 'denied'
              ? cn('无法写入剪贴板，请检查权限。', 'Could not access the clipboard. Check permissions.')
              : cn(
                  '仅复制版本、平台和文件检查结果，不含路径、账号或播放记录。',
                  'Copies versions, platform and file checks only. Excludes paths, accounts and playback history.'
                )}
      </p>
    </div>
  )
}

export function DeveloperTools({ en, engine }: { en: boolean; engine: () => void }) {
  const [failed, fail] = useState(false)
  return (
    <>
      <p>
        {en
          ? 'Inspect the main window in Chromium DevTools. Only run code you understand.'
          : '在独立窗口调试主界面。请勿在控制台粘贴来源不明的代码。'}
      </p>
      <div className="row wrap">
        <button
          className="pill"
          onClick={() => {
            fail(false)
            void api.openDeveloperTools().catch(() => fail(true))
          }}
        >
          <SquareTerminal size={16} aria-hidden />
          {en ? 'Open DevTools' : '打开开发者工具'}
        </button>
        <button className="pill" onClick={engine}>
          <Icon name="engineSettings" size={16} />
          {en ? 'Engine diagnostics' : '播放引擎诊断'}
        </button>
      </div>
      {failed && <p role="alert">{en ? 'Unable to open DevTools.' : '无法打开开发者工具。'}</p>}
    </>
  )
}
