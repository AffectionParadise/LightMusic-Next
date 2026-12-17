import { ArrowUpRight, ChevronRight, FileMusic, FolderPlus, FolderInput } from 'lucide-react'
import type { Prefs } from '../../../../shared/model'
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
        <FolderInput />
        <span className="grow">
          <strong>{cn('导入旧版数据', 'Import a previous library')}</strong>
          <small>
            {cn(
              '从 Java 版目录或备份文件合并歌单和收藏。迁移时请另行复制本地音乐文件。',
              'Merge playlists and favorites from a Java folder or backup. Copy local music files separately.'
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
