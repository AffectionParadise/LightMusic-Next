import { ListViewport } from '../../ui/ListViewport'
import { Suspense, useEffect, useRef, useState } from 'react'
import type { Shared } from '../../lib/appContract'
import { projectUrl, readReminder, type ReleaseEntry } from '../../../../shared/update'
import { BusyIcon } from '../../ui/BusyIcon'
import { ReleaseNotes } from '../../ui/DecisionDialog'
import { DisclosureLabel, Reveal } from '../../ui/Disclosure'
import { ChoiceSetting } from './SettingExplanation'

type Props = Pick<Shared, 's' | 'set' | 'send' | 'en'> & { busy: boolean }

export function UpdateChannelSetting({ s, en, set }: Pick<Shared, 's' | 'en' | 'set'>) {
  const busy = s.updateFeedback?.kind === 'loading' || s.updateFeedback?.kind === 'prompt'
  return (
    <ChoiceSetting
      pref="updateChannel"
      title={en ? 'Update channel' : '更新通道'}
      en={en}
      value={s.prefs.updateChannel}
      options={[
        ['stable', en ? 'Stable' : '稳定版'],
        ['preview', en ? 'Preview' : '测试版']
      ]}
      disabled={() => busy}
      change={(updateChannel) => set({ updateChannel })}
    />
  )
}

export function UpdateOptions({ s, set, send, en, busy }: Props) {
  const tr = (zh: string, english: string) => (en ? english : zh)
  const [open, show] = useState(false)
  const historyButton = useRef<HTMLButtonElement>(null)
  const [attempt, retry] = useState(0)
  const [entries, store] = useState<ReleaseEntry[] | null>()
  const [index, select] = useState(0)
  const item = entries?.[index]
  const reminder = readReminder(s.prefs.updateReminder)
  useEffect(() => {
    if (!open) return
    let active = true
    select(0)
    store(undefined)
    void window.light
      .send({ type: 'updateAction', action: 'history' })
      .then((result) => {
        if (!active) return
        const data = JSON.parse(result)
        store(Array.isArray(data) ? data : null)
      })
      .catch(() => {
        if (active) store(null)
      })
    return () => {
      active = false
      void window.light.send({ type: 'updateAction', action: 'closeHistory' })
    }
  }, [open, attempt])

  const stable = tr('稳定版', 'Stable')
  const preview = tr('测试版', 'Preview')
  return (
    <div className="about-updates">
      <UpdateChannelSetting s={s} en={en} set={set} />
      <Reveal>
        {reminder && (
          <div className="update-tools">
            <span>
              {reminder.channel === 'preview' ? preview : stable} · {reminder.version} ·{' '}
              {reminder.until
                ? tr('提醒时间 ', 'Reminder ') +
                  new Date(reminder.until).toLocaleString(en ? 'en-US' : 'zh-CN')
                : tr('已跳过', 'Skipped')}
            </span>
            <button className="pill" onClick={() => {
              historyButton.current?.focus({ preventScroll: true })
              set({ updateReminder: '' })
            }}>
              {tr('恢复提醒', 'Restore reminders')}
            </button>
          </div>
        )}
      </Reveal>
      <div className="update-tools">
        <button ref={historyButton} className="pill" aria-expanded={open} onClick={() => show(!open)}>
          <DisclosureLabel
            expanded={open}
            more={tr('历史版本与更新日志', 'Release history')}
            less={tr('收起更新日志', 'Hide release history')}
          />
        </button>
        <button
          className="pill"
          disabled={busy}
          data-tip={tr(
            '删除未完成的更新和用于增量下载的缓存，不影响待安装的更新。',
            'Remove partial downloads and the incremental cache. Verified staged updates are kept.'
          )}
          onClick={() => send({ type: 'updateAction', action: 'clearCache' })}
        >
          {tr('清理更新缓存', 'Clear update cache')}
        </button>
      </div>
      <Reveal>
        {open && (
          <div className="update-history">
            {entries === undefined ? (
              <p role="status">
                <BusyIcon />
                {tr('正在读取历史版本…', 'Loading release history…')}
              </p>
            ) : item && entries ? (
              <>
                <label>
                  <span>{tr('历史版本', 'Version')}</span>
                  <select value={index} onChange={(e) => select(Number(e.target.value))}>
                    {entries.map((entry, i) => (
                      <option key={entry.version} value={i}>
                        v{entry.version} {entry.preview ? preview : stable} {entry.date}
                      </option>
                    ))}
                  </select>
                </label>
                <ListViewport
                  as="article" en={en}
                  className="release-notes"
                  tabIndex={0}
                  key={item.version}
                  aria-label={tr('更新日志', 'Release notes')}
                >
                  <Suspense fallback={<BusyIcon />}>
                    <ReleaseNotes
                      version={item.version}
                      size={0}
                      notes={item.notes || tr('此版本暂无说明。', 'No release notes.')}
                    />
                  </Suspense>
                </ListViewport>
              </>
            ) : (
              <div className="update-tools">
                <p role="status">
                  {entries
                    ? tr('暂无历史版本', 'No releases yet')
                    : tr(
                        '无法读取历史版本，请检查网络。',
                        'Could not load history. Check your connection.'
                      )}
                </p>
                <button className="pill" onClick={() => retry((n) => n + 1)}>
                  {tr('重试', 'Retry')}
                </button>
              </div>
            )}
            <button
              className="pill"
              onClick={() =>
                send({
                  type: 'updateLink',
                  url: projectUrl + '/releases' + (item ? '/tag/v' + item.version : '')
                })
              }
            >
              {item
                ? tr('在 GitHub 查看完整说明', 'Full notes on GitHub')
                : tr('在 GitHub 查看历史版本', 'All releases on GitHub')}
            </button>
          </div>
        )}
      </Reveal>
    </div>
  )
}
