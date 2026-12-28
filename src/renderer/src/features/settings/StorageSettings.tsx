import { type Storage, bytes, CacheDetails } from './CacheDetails'
import { Database, History, ArrowUpFromLine, ArrowDownToLine, FolderInput, RotateCcw } from 'lucide-react'
import { useState } from 'react'
import { Reveal } from '../../ui/Disclosure'
import { SettingExplanation } from './SettingExplanation'
import { PreferenceTransfer } from './PreferenceTransfer'
import catalog from '../../../../shared/catalog.json'
import { type Part, Policy } from './CachePolicy'
import type { SettingSection } from './SettingsPanel'
import { mediaKinds, storageLabels } from '../../../../shared/storage'
import './storage.css'
export { useStorage } from './CacheDetails'

function Copies({ en, store }: { en: boolean; store: Storage }) {
  const cn = (zh: string, eng: string) => (en ? eng : zh)
  const copies = store.report?.copies
  const labels = {
    library: cn('当前曲库', 'Current library'),
    previous: cn('上次保存', 'Previous save'),
    latest: cn('最近导入前', 'Before last import'),
    earlier: cn('较早导入前', 'Before prior import')
  }
  return (
    <>
      <div className="storage-copies">
        {(['library', 'previous', 'latest', 'earlier'] as const).map((key) => {
          const copy = copies?.[key]
          const Icon = key === 'library' || key === 'previous' ? Database : History
          return (
            <div key={key}>
              <Icon aria-hidden size={16} />
              <strong>{labels[key]}</strong>
              <span>
                {copy
                  ? new Date(copy.modified).toLocaleString(en ? 'en-US' : 'zh-CN', {
                      dateStyle: 'medium',
                      timeStyle: 'short'
                    })
                  : !copies
                    ? '—'
                    : cn('暂无', 'None')}
              </span>
              <b>{bytes(copy?.bytes)}</b>
            </div>
          )
        })}
      </div>
      <p>
        {cn(
          '上次保存的副本用于故障恢复。回滚仅支持最近两次导入前的快照，会替换曲库和设置并重启。',
          'The previous save is for recovery. Rollback restores the library and settings from either of the last two pre-import snapshots and restarts the app.'
        )}
      </p>
    </>
  )
}

function Backup({ en, store,theme }: { en: boolean; store: Storage;theme:string }) {
  const cn = (zh: string, eng: string) => (en ? eng : zh)
  const [pending, mark] = useState('')
  const [display, selecting] = useState(false)
  const [message, notify] = useState('')
  async function run(
    type: 'legacy' | 'legacyFolder' | 'backup' | 'restore' | 'exportDisplay' | 'importDisplay'
  ) {
    if (pending) return
    mark(type)
    selecting(type === 'exportDisplay' || type === 'importDisplay')
    notify('')
    try {
      const result = await window.light.send({ type })
      notify(result)
      if (result && (type === 'legacy' || type === 'legacyFolder')) store.refresh()
    } catch {
      notify(
        cn('操作失败，请检查文件与访问权限。', 'Operation failed. Check the file and its permissions.')
      )
    } finally {
      mark('')
    }
  }
  const feedback = (
    <Reveal>
      {message && (
        <div role="status" className="storage-feedback">
          {message}
        </div>
      )}
    </Reveal>
  )
  return (
    <>
      <SettingExplanation
        pref="displayTransfer"
        title={cn('显示偏好', 'Display preferences')}
        en={en}
        action={
          <div className="storage-buttons">
            <button
              type="button"
              className="pill"
              aria-disabled={!!pending}
              onClick={() => void run('exportDisplay')}
            >
              <ArrowUpFromLine size={15} aria-hidden />
              {cn('导出偏好', 'Export')}
            </button>
            <button
              type="button"
              className="pill"
              aria-disabled={!!pending}
              onClick={() => void run('importDisplay')}
            >
              <ArrowDownToLine size={15} aria-hidden />
              {cn('导入偏好', 'Import')}
            </button>
          </div>
        }
      />
      <p>
        {cn(
          '在设备间迁移外观、歌词效果与频谱样式。自定义主题和图片需另行复制。',
          'Transfer appearance, lyric effects and spectrum styles. Copy custom themes and images separately.'
        )}
      </p>
      {display && feedback}
      <PreferenceTransfer en={en} builtIn={catalog.themes.some(t=>t.id===theme)} />
      <h5 className="storage-subheading">{cn('歌单与曲库', 'Playlists & library')}</h5>
      <p>
        {cn(
          '备份不包含音乐文件。完整导入旧版数据会替换队列和历史，合并歌单与收藏会保留当前播放和设置。',
          'Backups exclude music files. A full legacy import replaces the queue and history. Merging lists and favorites preserves playback and settings.'
        )}
      </p>
      {(
        [
          [
            'legacyFolder',
            FolderInput,
            cn('导入旧版目录', 'Import legacy folder'),
            cn('选择含 config.lmd 的旧版目录', 'Migrate from a Java folder with config.lmd')
          ],
          [
            'legacy',
            ArrowDownToLine,
            cn('导入 LMD / JSON', 'Import LMD / JSON'),
            cn('JSON 仅合并歌单与收藏', 'JSON merges playlists and favorites only')
          ],
          [
            'backup',
            ArrowUpFromLine,
            cn('备份列表', 'Backup'),
            cn('导出 JSON，音乐文件需另行复制', 'Export JSON and copy music files separately')
          ],
          [
            'restore',
            RotateCcw,
            cn('回滚导入', 'Rollback'),
            cn('选择导入前快照并重启', 'Choose a pre-import snapshot and restart')
          ]
        ] as const
      ).map(([action, ActionIcon, label, summary]) => (
        <SettingExplanation
          key={action}
          pref={action}
          title={label}
          en={en}
          action={
            <button
              type="button"
              className="pill import-action"
              aria-disabled={!!pending}
              onClick={() => void run(action)}
            >
              <ActionIcon size={16} aria-hidden />
              {label}
            </button>
          }
        >
          <span className="import-summary">{summary}</span>
        </SettingExplanation>
      ))}
      {!display && feedback}
    </>
  )
}

export function storageSections(parts: Part, store: Storage): SettingSection[] {
  const { en } = parts
  const cn = (zh: string, eng: string) => (en ? eng : zh)
  return [
    {
      title: cn('空间占用', 'Usage'),
      keywords:
        '缓存 缓存占用 清理 图片 封面 转码 在线音频 响度 专辑 分析 磁盘 内存 cache usage clear disk memory artwork audio',
      entries: [
        cn('媒体缓存', 'Media cache'),
        cn('按音源查看','By source'),cn('混音特征','Mix features'),cn('在线歌单','Online playlists'),cn('在线歌词','Online lyrics'),
        ...([...mediaKinds, 'web', 'queries', 'analysis'] as const).map(
          (k) => storageLabels[k][en ? 1 : 0]
        ),
        cn('清理缓存', 'Clear caches')
      ],
      body: <CacheDetails en={en} store={store} />
    },
    {
      title: cn('缓存策略与目录', 'Cache policy'),
      keywords: '缓存在线音频 内存 重播 磁盘 缓存 空间 上限 在线容量上限 默认容量上限 退出 清空 位置 路径 手动 cache location online limit default limit exit manual',
      entries: [
        cn('转码音频清理策略', 'Converted audio cleanup'),
        cn('同音质重播使用内存缓存', 'Replay from memory at the same quality'),
        cn('将在线音频缓存到磁盘', 'Cache online audio on disk'),
        cn('转码容量上限（MiB）', 'Converted limit (MiB)'),
        cn('单独限制在线音频容量', 'Separate online limit'),
        cn('缓存目录', 'Cache folder')
      ],
      body: <Policy {...parts} />
    },
    {
      title: cn('曲库与快照', 'Snapshots'),
      keywords: '曲库文件 上次保存 历史 快照 library save snapshots',
      body: <Copies en={en} store={store} />
    },
    {
      title: cn('导入与备份', 'Import & backup'),
      keywords:
        'LM1 Folia 外观分享码 分组迁移 Java 迁移 旧版 config.lmd.bak JSON 恢复 快照 合并 歌单 收藏 回滚 历史 导入与备份 Import backup restore migration snapshot merge rollback',
      entries: [
        cn('显示偏好', 'Display preferences'),
        cn('分享与分组迁移','Sharing and migration'),
        cn('外观分享码','Display code'),
        cn('选择导出分组','Export groups'),
        cn('导出偏好', 'Export'),
        cn('导入偏好', 'Import'),
        cn('导入旧版目录', 'Import legacy folder'),
        cn('导入 LMD / JSON', 'Import LMD / JSON'),
        cn('备份列表', 'Backup'),
        cn('回滚导入', 'Rollback')
      ],
      body: <Backup en={en} store={store} theme={parts.s.prefs.theme} />
    }
  ]
}
