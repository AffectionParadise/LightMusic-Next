import { downloadCredits, type VisitCredit } from '../../../../shared/trackCredits'
import { TrackLinks } from '../tracks/TrackLinks'
import { CircleArrowUp, Link2, Ban, ListMusic } from 'lucide-react'
import { canManage, needsFile, type CenterOp } from '../../../../shared/downloadCenter'
import { useJob } from './downloadProgress'
import { acceptsJob, canMatchDownload, describeBytes } from '../../../../shared/download'
import type { Job } from '../../../../shared/model'
import { audioLevels, qualityName, type AudioLevel } from '../../../../shared/quality'
import { Icon } from '../../ui/Controls'
import { MenuButton } from '../../ui/Popups'
import { type ToolsProps, time, when, JobTools } from './JobTools'

export function requestedQuality(job: Pick<Job, 'requested' | 'kind'>, en: boolean) {
  const level = job.requested
  if (!level) return ''
  if (job.kind === 'video') return typeof level === 'number' ? level + 'p' : ''
  return audioLevels.includes(level as AudioLevel) ? qualityName(level as AudioLevel, en) : ''
}

export function DownloadDetails(props: ToolsProps & { navigate: VisitCredit }) {
  const { jobs, en, s, send } = props,
    j = useJob(jobs[0])
  const tr = (zh: string, eng: string) => (en ? eng : zh)
  const t = s.tracks[j.trackId || j.id]
  const recording = downloadCredits(j, t)
  const duplicate = j.duplicateOf && s.jobs.find(v => v.id === j.duplicateOf)
  const restart =
    j.restartReason &&
    {
      noTag: tr('缺少可靠的文件版本信息', 'No reliable file version'),
      weakTag: tr('无法验证文件版本', 'No strong ETag'),
      encoded: tr('响应已压缩', 'Encoded response'),
      size: tr('文件总大小未知', 'Unknown size'),
      invalid: tr('文件版本或断点已变化', 'File or checkpoint changed'),
      range: tr('服务器未返回请求的区间', 'Server did not return the requested range'),
      save: tr('断点未能写入', 'Checkpoint write failed'),
      segments: tr('暂无可复用的完整分片', 'No reusable complete segments'),
      alternate: tr('使用了替代版本', 'Alternate rendition')
    }[j.restartReason]
  const op = (operation: CenterOp) => send({ type: 'downloadCenter', operation, jobIds: [j.id] })
  const fields: [string, React.ReactNode][] = [
    [tr('文件名称', 'File name'), j.fileName || j.previousName],
    [
      tr('歌手 / 专辑', 'Artist / album'),
      (recording.artist || (recording.album && !(recording.video && recording.album === 'MV'))) &&
        <TrackLinks track={recording} en={en} navigate={props.navigate} />
    ],
    [
      tr('下载来源', 'Source'),
      [
        ...new Set([j.originalSource || t?.source, ...(j.switched || []), j.actualSource].filter(Boolean))
      ].join(' → ')
    ],
    [
      tr('请求 / 实际音质', 'Requested / saved'),
      [
        j.previousQuality,
        requestedQuality(j, en),
        j.actualQuality
      ]
        .filter(Boolean)
        .join(' → ')
    ],
    [
      tr('媒体信息', 'Media'),
      [
        j.format?.toUpperCase(),
        j.codec,
        j.sampleRate && j.sampleRate / 1000 + ' kHz',
        j.bitDepth && j.bitDepth + ' bit',
        j.channels && j.channels + ' ch',
        j.bitrate && Math.round(j.bitrate / 1000) + ' kbps',
        j.duration && time(Math.round(j.duration))
      ]
        .filter(Boolean)
        .join(' · ')
    ],
    [
      tr('附属文件', 'Companions'),
      [...(j.lyricFiles || []), ...(j.coverFile ? [j.coverFile] : [])]
        .map((f) => f.suffix + ' (' + describeBytes(f.bytes) + ')')
        .join(' · ') || j.lyricFormat
    ],
    [tr('已验证续传', 'Restored data'), j.resumedBytes ? describeBytes(j.resumedBytes) : undefined],
    [
      tr('断点', 'Checkpoint'),
      j.phase === 'transfer' && j.state === '已暂停' && !j.checkpointBytes && j.bytes
        ? describeBytes(j.bytes) +
          ' · ' +
          tr(
            '原连接最多保留 30 秒，断开后从头下载',
            'Same connection for up to 30 s, restarts if disconnected'
          )
        : j.checkpointBytes
          ? describeBytes(j.checkpointBytes)
          : j.bytes && (j.state === '已暂停' || j.state === '中断' || j.state === '失败')
            ? [restart, tr('继续时从头下载', 'Resume restarts the file')].filter(Boolean).join(' · ')
            : j.state === '已完成' && restart && j.resumedBytes === 0
              ? [restart, tr('已从头下载', 'Restarted from the beginning')].join(' · ')
              : undefined
    ],
    [tr('加入时间', 'Added'), when(j.addedAt)],
    [tr('计划开始', 'Scheduled'), when(j.startAt)],
    [tr('完成时间', 'Finished'), when(j.finishedAt)],
    [
      tr('耗时 / 尝试次数', 'Elapsed / attempts'),
      [j.elapsed && time(Math.round(j.elapsed / 1000)), j.attempts && j.attempts + tr(' 次', ' tries')]
        .filter(Boolean)
        .join(' · ')
    ],
    [
      tr('文件校验', 'Verification'),
      [
        j.integrity &&
          (en
            ? j.integrity
            : { ok: '通过', missing: '文件缺失', changed: '文件已变化', unchecked: '未校验' }[j.integrity]),
        when(j.verifiedAt)
      ]
        .filter(Boolean)
        .join(' · ')
    ],
    ['SHA-256', j.digest],
    [
      tr('可能重复', 'Possible duplicate'),
      duplicate && downloadCredits(duplicate, s.tracks[duplicate.trackId || duplicate.id]).title
    ],
    [
      tr('提示', 'Notes'),
      [
        j.reason,
        j.tagWarning && tr('标签未写入', 'Tags pending'),
        j.embeddedLyrics === false && tr('歌词未嵌入', 'Lyrics not embedded'),
        j.embeddedLyrics && tr('已嵌入歌词', 'Lyrics embedded'),
        j.lyricWarning && tr('歌词待补全', 'Lyrics pending')
      ]
        .filter(Boolean)
        .join(' · ')
    ]
  ]
  return (
    <div className="dl-detail" id={'dl-detail-' + j.id}>
      <dl>
        {fields.map(([label, value]) =>
          value ? (
            <div key={label}>
              <dt>{label}</dt>
              <dd className="credit-line">{value}</dd>
            </div>
          ) : null
        )}
      </dl>
      <div className="dl-detail-actions">
        {canManage(j, 'details') && (
          <button className="btn" onClick={() => op('details')}>
            <Icon name="jobPaths" />
            {tr('查看文件路径', 'View file paths')}
          </button>
        )}
        {canManage(j, 'verify') && (
          <button
            className="btn dl-detail-shortcut"
            aria-label={tr('校验文件', 'Verify file')}
            data-tip={tr('校验文件', 'Verify file')}
            onClick={() => op('verify')}
          >
            <Icon name="jobVerify" />
            <span className="dl-action-label">{tr('校验文件', 'Verify file')}</span>
          </button>
        )}
        {canManage(j, 'upgrade') && (
          <button
            className="btn dl-detail-shortcut"
            aria-label={tr('升级音质并保留原件', 'Upgrade and keep original')}
            data-tip={tr('升级音质并保留原件', 'Upgrade and keep original')}
            onClick={() => op('upgrade')}
          >
            <CircleArrowUp />
            <span className="dl-action-label">{tr('升级音质并保留原件', 'Upgrade and keep original')}</span>
          </button>
        )}
        {needsFile(j) && !j.busy && (
          <button className="btn" onClick={() => send({ type: 'relinkDownload', id: j.id })}>
            <Link2 />
            {tr('关联下载文件…', 'Relink file…')}
          </button>
        )}
        {(acceptsJob(j, 'retry') || j.state === '已取消') &&
          !j.busy &&
          !j.matchOnly &&
          j.kind === 'music' &&
          canMatchDownload(t) && (
            <button
              className="btn"
              onClick={() => send({ type: 'downloadAlternative', id: j.trackId || j.id })}
            >
              <Icon name="downloadSource" />
              {tr('查找同版音源', 'Find another source')}
            </button>
          )}
        {acceptsJob(j, 'retry') && (
          <button
            className="btn"
            onClick={() => send({ type: 'manageJobs', action: 'retry', jobIds: [j.id] })}
          >
            <Icon name={j.matchOnly ? 'matchRecording' : 'downloadAgain'} />
            {j.matchOnly ? tr('重新查找其他来源', 'Retry other sources') : tr('重试下载', 'Retry download')}
          </button>
        )}
        {acceptsJob(j, 'cancel') && (
          <button
            className="btn"
            onClick={() => send({ type: 'manageJobs', action: 'cancel', jobIds: [j.id] })}
          >
            <Ban />
            {tr('取消下载', 'Cancel download')}
          </button>
        )}
        <MenuButton title={tr('管理此任务', 'Manage job')} content={<JobTools {...props} />}>
          {' '}
          <ListMusic size={16} />
          {tr('管理此任务', 'Manage job')}
        </MenuButton>
        {acceptsJob(j, 'remove') && (
          <button
            className="btn recycle dl-detail-shortcut"
            aria-label={tr('移除记录…', 'Remove record…')}
            data-tip={tr('移除记录…', 'Remove record…')}
            onClick={() => send({ type: 'manageJobs', action: 'remove', jobIds: [j.id] })}
          >
            <Icon name="downloadRemove" />
            <span className="dl-action-label">{tr('移除记录…', 'Remove record…')}</span>
          </button>
        )}
      </div>
    </div>
  )
}
