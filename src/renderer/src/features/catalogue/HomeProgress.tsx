import { ArrowRight, CheckCheck, FileInput, GitMerge, ShieldCheck } from 'lucide-react'
import { previewPageSize, type HomeView } from '../../../../shared/home'
import { timestamp } from '../../../../shared/model'
import { Icon } from '../../ui/Controls'
import { ListViewport } from '../../ui/ListViewport'
import { useItemMenu } from '../../ui/useItemMenu'
import { MediaEmpty } from './MediaDialog'

const stamp = (seconds?: number) => (seconds == null ? '—' : timestamp(seconds))

type Props = {
  en: boolean
  h: HomeView
  busy: boolean
  act: (
    action: 'export' | 'preview' | 'exportFolia' | 'mergeNotes' | 'dismiss' | 'previewPage' | 'merge',
    options?: { page?: number; value?: string }
  ) => Promise<void>
}

export function HomeProgress({ en, h, busy, act }: Props) {
  const cn = (zh: string, english: string) => (en ? english : zh)
  const menu = useItemMenu()
  const merge = (value: string) => void act('merge', { value })
  const page = h.previewPage ?? 0
  const total = h.previewTotal ?? h.preview?.length ?? 0
  const mergeLabel = h.importReport?.folia
    ? cn('合并笔记', 'Merge notes')
    : cn('采用进度并合并书签', 'Apply and merge')
  return (
    // 矮窗需要把回顶按钮移至侧面，给操作与说明预留独立空间。
    <ListViewport en={en} className="hub-page hub-progress scroll" data-return-min-height={160 + 60}>
      <h3>{cn('跨设备传递进度', 'Transfer listening progress')}</h3>
      <p>
        {cn(
          '在原设备导出文件，带到另一台设备预览，再逐首合并。无需连接服务器。',
          'Export a file on one device, then preview and merge each track on another. No server connection needed.'
        )}
      </p>
      <div className="hub-transfer">
        <div>
          <button aria-describedby="home-export-hint" disabled={busy} onClick={() => void act('export')}>
            <Icon name="syncExport" />
            <b>{cn('导出进度', 'Export progress')}</b>
          </button>
          <span id="home-export-hint">
            {cn(
              '将播放进度和书签文字保存为文件，请妥善保管。',
              'Save progress and bookmark text to a file. Keep it private.'
            )}
          </span>
        </div>
        <div>
          <button aria-describedby="home-preview-hint" disabled={busy} onClick={() => void act('preview')}>
            <FileInput />
            <b>{cn('预览导入', 'Preview import')}</b>
          </button>
          <span id="home-preview-hint">
            {cn(
              '轻音进度、Folia 时刻或音乐笔记 v1/v2。JSON 最多 4 MiB、20,000 首。仅合并能在曲库中唯一匹配的歌曲。',
              'LightMusic progress, Folia moments or music-notes v1/v2. JSON up to 4 MiB and 20,000 songs. Only unique library matches can be merged.'
            )}
          </span>
        </div>
      </div>
      <div className="hub-bar">
        <p className="hub-copy">
          {cn(
            'Folia 文件含曲名、来源编号或文件夹名、文件名及书签，不含播放进度。无法匹配的歌曲会跳过。',
            'Folia files include titles, provider IDs or folder and file names, and bookmarks. Progress and unsupported songs are omitted.'
          )}
        </p>
        <button className="hub-action" disabled={busy} onClick={() => void act('exportFolia')}>
          {cn('导出 Folia 时刻', 'Export Folia moments')}
        </button>
      </div>
      {h.exportedNotes && (
        <p className="hub-help" role="status">
          {cn('已导出歌曲', 'Songs exported')} · {h.exportedNotes.count}
          {' · '}
          {cn('跳过', 'Skipped')} · {h.exportedNotes.skipped}
        </p>
      )}
      {h.preview && (
        <>
          <div className="hub-bar">
            <b className="hub-copy">
              {cn('待合并', 'Pending')} · {total}
            </b>
            {h.importReport?.folia && total > 1 && (
              <button className="hub-action" disabled={busy} onClick={() => void act('mergeNotes')}>
                {cn('合并全部笔记', 'Merge all notes')} · {total}
              </button>
            )}
            <button className="hub-action quiet" disabled={busy} onClick={() => void act('dismiss')}>
              <Icon name="close" />
              {cn('关闭预览', 'Dismiss')}
            </button>
          </div>
          {h.importReport?.folia && (
            <p className="hub-help">
              {cn(
                '保留标签、普通评论和精确秒数，不改变进度。每首最多 32 个标签和 1,000 条评论。',
                'Tags, untimed comments and exact seconds are kept. Progress stays unchanged. Up to 32 tags and 1,000 comments per song.'
              )}
            </p>
          )}
          {!!h.importReport?.unmatched && (
            <div className="hub-copy">
              <b>
                {cn('未匹配或有歧义', 'Unmatched or ambiguous')} · {h.importReport.unmatched}
              </b>
              <p>
                {h.importReport.names.join(' · ')}
                {h.importReport.unmatched > h.importReport.names.length && ' …'}
              </p>
            </div>
          )}
          {!!h.importReport?.skipped && (
            <p className="hub-help">
              {cn(
                '无效、超出时长或超过书签上限，已跳过',
                'Skipped invalid, out-of-range or excess bookmarks'
              )}{' '}
              · {h.importReport.skipped}
            </p>
          )}
          {!h.preview.length && (
            <MediaEmpty icon={CheckCheck} title={cn('没有待合并的差异', 'No pending changes')} />
          )}
          {total > previewPageSize && (
            <div className="hub-bar">
              <button
                className="hub-action quiet"
                disabled={busy || !page}
                onClick={() => void act('previewPage', { page: page - 1 })}
              >
                {cn('上一页', 'Previous page')}
              </button>
              <span role="status">
                {page + 1} / {Math.ceil(total / previewPageSize)}
              </span>
              <button
                className="hub-action quiet"
                disabled={busy || (page + 1) * previewPageSize >= total}
                onClick={() => void act('previewPage', { page: page + 1 })}
              >
                {cn('下一页', 'Next page')}
              </button>
            </div>
          )}
          {h.preview.map((item) => (
            <div className="hub-entry" key={item.key} {...menu.bind('progress:' + item.key)}>
              {menu.render('progress:' + item.key, item.title, () => (
                <button role="menuitem" disabled={busy} onClick={() => merge(item.key)}>
                  <GitMerge />
                  {mergeLabel}
                </button>
              ))}
              <div className="hub-copy">
                <b>{item.title}</b>
                <p>
                  {h.importReport?.folia ? (
                    <>
                      {cn('标签', 'Tags')} +{item.tags} · {cn('评论', 'Comments')} +{item.comments}
                    </>
                  ) : (
                    <>
                      {cn('进度', 'Progress')} {stamp(item.current)} <ArrowRight size={14} />{' '}
                      {stamp(item.position)}
                      {' · '}
                      {cn('书签', 'Bookmarks')} {item.localMarks} <ArrowRight size={14} /> {item.marks}
                    </>
                  )}
                </p>
              </div>
              <button className="hub-action" disabled={busy} onClick={() => merge(item.key)}>
                <GitMerge />
                {mergeLabel}
              </button>
            </div>
          ))}
        </>
      )}
      {!h.preview && (
        <p className="hub-help">
          <ShieldCheck size={16} />
          {cn('确认合并前，本地进度和书签不会改变。', 'Nothing changes until you confirm a merge.')}
        </p>
      )}
    </ListViewport>
  )
}
