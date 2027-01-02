import { ListViewport } from '../../ui/ListViewport'
import { BusyIcon } from '../../ui/BusyIcon'
import { ClearField } from '../../ui/Inputs'
import { Check as ActionCheck } from 'lucide-react'
import { askUser } from '../../ui/DecisionDialog'
import type { Theme } from '../../../../core/theme'
import { useState, useEffect } from 'react'
import { helpTip } from './settingHelp'
import { QuickStart, type GuidePage } from '../library/LibraryDialogs'
import { StartCard } from '../library/QuickStart'
import { guidedStart, type Guide } from '../library/useQuickStart'
import { active, spectrumDefaults } from '../../../../shared/model'
import { TrackInfo } from '../tracks/TrackInfo'
import { SourcePicker } from '../tracks/SourcePicker'
import { SpectrumSettings } from '../spectrum/SpectrumSettings'
import { QueueSaveScope } from '../player/QueueSaveScope'
import { SoundStudio } from '../effects/SoundStudio'
import { Background } from './Appearance'
import { useDialogFocus } from '../../ui/Popups'
import { Icon } from '../../ui/Controls'
import type { Shared } from '../../lib/appContract'

import { ThemeBrowser } from './ThemeBrowser'
import { StyleDialog } from './StyleDialog'
import { SettingsDialog } from './SettingsDialog'
import { OptionDialog } from './OptionDialog'

// 读取文件的 IPC 和播放器的歌词解析有各自的完成时机。切歌或关闭后丢弃旧请求。
function LyricFileViewer({ title, s, en }: Pick<Shared, 's' | 'en'> & { title: string }) {
  const [text, setText] = useState<string | null>()
  useEffect(() => {
    let active = true
    void window.light.send({ type: 'lyricText', session: s.session }).then(
      value => { if (active) setText(value) },
      () => { if (active) setText(null) }
    )
    return () => { active = false }
  }, [s.session])

  if (text === undefined || (!text && s.loadingLyrics))
    return <p role="status"><BusyIcon />{en ? 'Loading lyrics…' : '正在加载歌词…'}</p>
  if (text === null)
    return <p role="alert">{en ? 'Unable to read lyrics. Close and reopen to retry.' : '读取歌词失败，请关闭后重新打开。'}</p>
  return <textarea aria-label={title} readOnly value={text || (en ? 'No lyrics available' : '暂无歌词')} />
}

export function Options({
  s,
  en,
  send,
  set,
  open,
  visit,
  guide,
  panel,
  theme,
  bins,
  themePreview,
  preview,
  time
}: Shared & {
  theme: Theme
  bins: number[]
  panel: string
  visit: (page: GuidePage) => void
  guide: Guide
  themePreview: string | Theme
  preview: (v: string | Theme) => void
  time: number
}) {
  const t = active(s),
    cn = (a: string, b: string) => (en ? b : a)
  const [kind, id] = panel.split(':'),
    list = s.lists.find((l) => l.id === id)
  const [pending, savePending] = useState(false)
  const fromQueue = kind === 'saveQueue'
  const upcoming = s.queueView?.upcoming.length ?? 0
  const emptyScope = fromQueue && !(pending ? upcoming : s.queue.length)
  const [name, text] = useState(list?.title || '')
  const draft = kind === 'theme' && typeof themePreview === 'object'
  const title: Record<string, string> = {
    settings: cn('设置', 'Settings'),
    guide: cn('首次使用指南', 'Quick start'),
    theme: draft ? cn('编辑主题副本', 'Edit theme copy') : cn('主题与配色', 'Themes'),
    style: cn('歌词样式', 'Lyric style'),
    background: cn('背景', 'Background'),
    lyricFile:
      cn('查看歌词文件', 'View lyrics file') + (s.lyricFormat ? ' · ' + s.lyricFormat.toUpperCase() : ''),
    spectrum: cn('频谱设置', 'Spectrum settings'),
    effects: cn('音效', 'Effects'),
    saveQueue: cn('将队列另存为歌单', 'Save queue as playlist'),
    create: cn('新建歌单', 'New playlist'),
    rename: cn('管理歌单', 'Edit playlist'),
    sourceChoice: cn('手动换源', 'Switch source'),
    info: t?.video ? cn('视频信息', 'Video details') : cn('音频信息', 'Track information')
  }
  // 面板打开时卸载浮动手柄。
  const fromScratch = panel === 'settings:appearance:scratchHandle'
  const dialog = useDialogFocus<HTMLElement>(
    kind,
    fromQueue
      ? '.queue-panel .qb-manage, .qb-content:not([hidden]) .qb-manage, .queue-trigger'
      : fromScratch
        ? '.scratch-handle, .library-wrap:not(:has(.scratch-handle)) .nav[aria-current]'
        : kind === 'guide'
          ? '.library .nav[aria-current]'
          : undefined
  )

  const sharedParts = { s, en, send, set }
  const close = () => open('')
  if (kind === 'effects') return <SoundStudio {...sharedParts} dialog={dialog} bins={bins} close={close} />

  if (kind === 'style')
    return (
      <StyleDialog
        {...sharedParts}
        {...{ open, panel, dialog, theme, time, close }}
        title={title.style}
      />
    )
  return (
    <OptionDialog
      {...{ s, en, theme, kind, dialog, close }}
      title={title[kind]}
      editing={draft ? 'theme' : undefined}
    >
      {kind === 'settings' ? (
        <SettingsDialog
          {...sharedParts}
          {...{ open, theme, bins, time, panel, dialog, close }}
          spectrumTitle={title.spectrum}
        />
      ) : kind === 'theme' ? (
        <ThemeBrowser {...sharedParts} {...{ dialog, theme, themePreview, preview, close }} />
      ) : (
        <>
          <ListViewport en={en} className="body" returnDock={kind === 'background' || kind === 'spectrum' ? 'toolbar' : undefined}>
            {kind === 'lyricFile' && (
              <LyricFileViewer
                key={JSON.stringify([s.session, s.lines.length, s.lyricFormat, s.loadingLyrics])}
                title={title.lyricFile} s={s} en={en}
              />
            )}
            {kind === 'guide' && guidedStart && <StartCard s={s} en={en} send={send} guide={guide} />}
            {kind === 'guide' && !guidedStart && (
              <QuickStart
                s={s}
                en={en}
                time={time}
                send={send}
                visit={visit}
                settings={(tab) => open('settings:guide-' + tab)}
              />
            )}
            {(kind === 'create' || kind === 'saveQueue' || kind === 'rename') && (
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  if (name.trim() && !emptyScope) {
                    send(
                      list
                        ? { type: 'rename', id, name }
                        : { type: 'create', name, fromQueue, pending: fromQueue && pending }
                    )
                    close()
                  }
                }}
              >
                <ClearField
                  className="name"
                  aria-label={cn('歌单名称', 'Playlist name')}
                  clearLabel={cn('清空歌单名', 'Clear playlist name')}
                  placeholder={
                    fromQueue ? cn('输入歌单名称', 'Enter a playlist name') : cn('歌单名称', 'Name')
                  }
                  value={name}
                  change={text}
                  maxLength={100}
                  autoFocus
                />
                {fromQueue && (
                  <QueueSaveScope
                    en={en}
                    total={s.queue.length}
                    upcoming={upcoming}
                    pending={pending}
                    change={savePending}
                  />
                )}
                <div className="row">
                  {list && (
                    <button
                      type="button"
                      className="pill delete-list"
                      onClick={async () => {
                        const answer = await askUser({
                          kind: 'playlist',
                          danger: true,
                          title: cn('移除该歌单？', 'Remove playlist?'),
                          description: cn(
                            '移除后无法撤销。磁盘上的文件和其他歌单都会保留。',
                            'This cannot be undone. Your files and other playlists will stay intact.'
                          ),
                          items: [{ title: list.title, badge: list.ids.length + cn(' 首', ' tracks') }],
                          confirm: cn('移除歌单', 'Remove playlist')
                        })
                        if (answer === 'confirm') {
                          send({ type: 'delete', id })
                          close()
                        }
                      }}
                    >
                      <Icon name="deletePlaylist" size={16} />
                      {cn('删除', 'Delete')}
                    </button>
                  )}
                  <div className="grow" />
                  {fromQueue && (
                    <button type="button" className="pill" onClick={close}>
                      <Icon name="cancelEdit" size={16} />
                      {cn('取消', 'Cancel')}
                    </button>
                  )}
                  <button className="pill primary" type="submit" disabled={!name.trim() || emptyScope}>
                    <Icon
                      name={
                        list ? 'edit' : fromQueue ? (pending ? 'saveUpcoming' : 'saveQueue') : 'newPlaylist'
                      }
                      size={16}
                    />
                    {cn('保存', 'Save')}
                  </button>
                </div>
              </form>
            )}
            {kind === 'info' && <TrackInfo s={s} en={en} send={send} set={set} time={time} open={open} />}
            {kind === 'sourceChoice' && <SourcePicker s={s} en={en} open={open} />}
            {kind === 'background' && (
              <div className="pref-card">
                <Background
                  {...sharedParts}
                  theme={theme}
                  bins={bins}
                  initialScene={id === 'visual' || id === 'player' ? id : 'home'}
                />
              </div>
            )}
            {kind === 'spectrum' && <SpectrumSettings s={s} en={en} set={set} />}
          </ListViewport>
          {kind === 'spectrum' && (
            <div className="end">
              <button
                className="pill"
                {...helpTip('resetSpectrum', en)}
                onClick={() => set(spectrumDefaults)}
              >
                <Icon name="resetBars" size={16} />
                {cn('恢复默认', 'Reset')}
              </button>
              <button className="pill primary" onClick={close}>
                <ActionCheck size={15} aria-hidden="true" className="action-symbol" />
                {cn('完成', 'Done')}
              </button>
            </div>
          )}
        </>
      )}
    </OptionDialog>
  )
}
