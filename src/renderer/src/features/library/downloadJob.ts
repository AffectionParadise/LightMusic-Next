import { FileMusic, FileText, Video } from 'lucide-react'
import { acceptsJob, canMatchDownload, type JobAction } from '../../../../shared/download'
import { canManage, jobGroup, needsFile } from '../../../../shared/downloadCenter'
import type { Job, Track } from '../../../../shared/model'
import { downloadCredits } from '../../../../shared/trackCredits'
import type { Send } from '../../lib/appContract'

const states: Record<string, string> = {
  等待中: 'Queued',
  下载中: 'Downloading',
  已完成: 'Complete',
  已取消: 'Cancelled',
  已暂停: 'Paused',
  中断: 'Interrupted',
  失败: 'Failed',
  已跳过: 'Skipped'
}

const phases = {
  resolve: ['解析音源', 'Resolving'],
  transfer: ['下载中', 'Downloading'],
  verify: ['校验文件', 'Verifying'],
  tags: ['写入标签', 'Tagging'],
  lyrics: ['保存歌词', 'Saving lyrics'],
  publish: ['保存文件', 'Saving']
}

function statusText(job: Job, en: boolean) {
  if (job.busy) return en ? 'Working' : '处理中'
  if (job.startAt) return en ? 'Scheduled' : '定时开始'
  if (job.state === '下载中' && job.phase && phases[job.phase]) return phases[job.phase][en ? 1 : 0]
  if (needsFile(job)) {
    if (job.integrity === 'changed') return en ? 'Changed' : '文件已变化'
    if (job.integrity === 'missing') return en ? 'Missing' : '文件缺失'
    return en ? 'Unlinked' : '未关联'
  }
  if (job.duplicateOf) return en ? 'Duplicate' : '可能重复'
  return (en && states[job.state]) || job.state
}

function qualityNotice(job: Job, en: boolean) {
  if (job.state !== '已完成' || !job.higherPlaybackQuality) return
  return en
    ? 'Below playback quality · Played at ' + job.higherPlaybackQuality + ' · Saved at ' + job.actualQuality
    : '低于播放音质 · 播放 ' + job.higherPlaybackQuality + ' · 保存 ' + job.actualQuality
}

// 任务行和右键菜单共用同一份文件状态与操作资格，防止后台任务变化后两处给出不同提示。
export function downloadJob(job: Job, track: Track | undefined, en: boolean) {
  const recording = downloadCredits(job, track)
  const linked = jobGroup(job) === 'done'
  const retry = acceptsJob(job, 'retry')
  const restart = job.state === '已取消' && canManage(job, 'redownload')
  return {
    recording,
    linked,
    retry,
    restart,
    match: (retry || restart) && !job.matchOnly && job.kind === 'music' && canMatchDownload(track),
    playable: linked && job.kind !== 'lyrics',
    name: job.fileName || job.previousName || recording.title,
    Media: job.kind === 'video' ? Video : job.kind === 'lyrics' ? FileText : FileMusic,
    status: statusText(job, en),
    notice: qualityNotice(job, en)
  }
}

export function jobAction(jobs: Job[], action: JobAction | 'pause' | 'resume', send: Send) {
  const valid = jobs.filter((job) =>
    action === 'pause' || action === 'resume' ? canManage(job, action) : acceptsJob(job, action)
  )
  return {
    count: valid.length,
    run() {
      if (!valid.length) return
      const jobIds = valid.map((job) => job.id)
      return action === 'pause' || action === 'resume'
        ? send({ type: 'downloadCenter', operation: action, jobIds })
        : send({ type: 'manageJobs', action, jobIds })
    }
  }
}
