import { useLayoutEffect, useRef } from 'react'
import { ArrowUpRight, ChevronRight, FileMusic, FolderPlus, History, ListMusic, Trash2 } from 'lucide-react'
import type { List, Prefs } from '../../shared/model'
import { useDialogFocus } from './Popups'
import './libraryDialogs.css'

type GuideProps = {
  en: boolean
  prefs: Prefs
  add: (type: 'files' | 'folder') => void
  legacy: () => void
  settings: () => void
}

export function QuickStart({ en, prefs, add, legacy, settings }: GuideProps) {
  const cn = (a: string, b: string) => (en ? b : a)
  const keys = [
    [prefs.keyToggle, cn('播放或暂停', 'Play or pause')],
    [prefs.keyDesktop, cn('桌面歌词', 'Desktop lyrics')],
    [prefs.keyMini, cn('迷你模式', 'Mini player')]
  ].filter(([key]) => key)
  return (
    <>
      <div className="guide-intro">
        <div className="guide-art" aria-hidden="true">
          <i />
          <b />
        </div>
        <h3>{cn('添加和播放', 'Add and play')}</h3>
        <p>
          {cn(
            '双击曲目开始播放，点击底栏封面查看歌词。',
            'Double-click a track to play it. Click the cover in the bottom bar for lyrics.'
          )}
        </p>
        <div className="row">
          <button className="pill primary" onClick={() => add('files')}>
            <FileMusic />
            {cn('选择文件', 'Choose files')}
          </button>
          <button className="pill" onClick={() => add('folder')}>
            <FolderPlus />
            {cn('添加文件夹', 'Add folder')}
          </button>
        </div>
      </div>
      <button className="legacy-link" onClick={legacy}>
        <History />
        <span className="grow">
          <strong>{cn('导入旧版数据', 'Import a previous library')}</strong>
          <small>
            {cn(
              '从 Java 版目录或备份文件恢复歌单和收藏，导入前可预览。',
              'Preview and restore playlists and favorites from a Java folder or backup.'
            )}
          </small>
        </span>
        <ChevronRight />
      </button>
      <div className="guide-keys">
        <div className="row">
          <strong className="grow">{cn('常用快捷键', 'Shortcuts')}</strong>
          <button onClick={settings}>
            {cn('快捷键设置', 'Shortcut settings')}
            <ArrowUpRight size={14} />
          </button>
        </div>
        {prefs.shortcutsOn && keys.length ? (
          <dl>
            {keys.map(([key, label]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>
                  <kbd>{key}</kbd>
                </dd>
              </div>
            ))}
          </dl>
        ) : (
          <p>{cn('快捷键尚未启用，可在设置中开启。', 'Enable shortcuts in Settings to use them here.')}</p>
        )}
      </div>
    </>
  )
}

type RemovalProps = { en: boolean; list: List; cancel: () => void; remove: () => void }
export function RemovePlaylist({ en, list, cancel, remove }: RemovalProps) {
  const dialog = useDialogFocus<HTMLElement>('remove-playlist')
  const safe = useRef<HTMLButtonElement>(null)
  useLayoutEffect(() => safe.current?.focus({ preventScroll: true }), [])
  const count = list.ids.length
  return (
    <div
      className="backdrop confirm-delete"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) cancel()
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !e.nativeEvent.isComposing) {
          e.preventDefault()
          e.stopPropagation()
          cancel()
        }
      }}
    >
      <section
        ref={dialog}
        tabIndex={-1}
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="remove-title"
        aria-describedby="remove-list remove-effect"
      >
        <div className="row">
          <span className="remove-symbol">
            <Trash2 size={21} />
          </span>
          <h2 id="remove-title">{en ? 'Remove playlist?' : '移除该歌单？'}</h2>
        </div>
        <div id="remove-list" className="row">
          <ListMusic size={22} />
          <strong className="grow" title={list.title}>
            {list.title}
          </strong>
          <small>{en ? count + (count === 1 ? ' track' : ' tracks') : count + ' 首'}</small>
        </div>
        <p id="remove-effect">
          {en
            ? 'This cannot be undone. Your files and other playlists will stay intact.'
            : '移除后无法撤销。磁盘上的文件和其他歌单都会保留。'}
        </p>
        <div className="end">
          <button ref={safe} type="button" className="pill" onClick={cancel}>
            {en ? 'Cancel' : '取消'}
          </button>
          <button type="button" className="pill remove-confirm" onClick={remove}>
            {en ? 'Remove playlist' : '移除歌单'}
          </button>
        </div>
      </section>
    </div>
  )
}
