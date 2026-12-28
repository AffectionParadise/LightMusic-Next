import {
  ArrowUpToLine,
  ArrowUp,
  ArrowDown,
  CalendarClock,
  CalendarOff,
  CircleArrowUp,
  Image,
  Captions
} from 'lucide-react'
import { canManage, type CenterOp } from '../../../../shared/downloadCenter'
import type { Job } from '../../../../shared/model'
import type { Shared } from '../../lib/appContract'
import { Icon } from '../../ui/Controls'
import { Submenu } from '../../ui/Popups'

export type Props = Pick<Shared, 'en' | 'send' | 's'>
export const when = (ms?: number) => (ms ? new Date(ms).toLocaleString() : undefined)
export const time = (sec: number) => Math.floor(sec / 60) + ':' + String(Math.round(sec) % 60).padStart(2, '0')

export type ToolsProps = Props & { jobs: Job[]; schedule: (ids: string[]) => void }
export function JobTools({ jobs, s, send, en, schedule }: ToolsProps) {
  const tr = (zh: string, eng: string) => (en ? eng : zh)
  const many = jobs.length > 1
  const op = (k: CenterOp, title: string, icon: React.ReactNode) => {
    const jobIds = jobs.filter((j) => canManage(j, k)).map((j) => j.id)
    return jobIds.length ? (
      <button
        role="menuitem"
        onClick={() =>
          k === 'schedule' ? schedule(jobIds) : send({ type: 'downloadCenter', operation: k, jobIds })
        }
      >
        {icon}
        <span>{title}</span>
        {many && <small>{jobIds.length}</small>}
      </button>
    ) : null
  }
  const media = jobs.filter((j) => canManage(j, 'addTo')).map((j) => j.id)
  const lists = s.lists.filter((l) => l.id !== 'local')
  return (
    <>
      {op('pause', tr('暂停下载', 'Pause download'), <Icon name={many ? 'pauseSelection' : 'taskPause'} />)}
      {op(
        'resume',
        tr('继续下载', 'Resume download'),
        <Icon name={many ? 'resumeSelection' : 'taskResume'} />
      )}
      {op('first', tr('移到队首', 'Move to front'), <ArrowUpToLine />)}
      {!many && op('up', tr('上移', 'Move up'), <ArrowUp />)}
      {!many && op('down', tr('下移', 'Move down'), <ArrowDown />)}
      {op('schedule', tr('定时开始…', 'Schedule…'), <CalendarClock />)}
      {op('unschedule', tr('立即排队', 'Queue now'), <CalendarOff />)}
      {many && op('offline', tr('播放所选', 'Play selected'), <Icon name="playSelection" />)}
      {op('append', tr('加入播放队列', 'Add to queue'), <Icon name="append" />)}
      {!!media.length && !!lists.length && (
        <Submenu icon="addToPlaylist" label={tr('添加到歌单', 'Add to playlist')}>
          {lists.map((l) => (
            <button
              key={l.id}
              role="menuitem"
              onClick={() =>
                send({ type: 'downloadCenter', operation: 'addTo', target: l.id, jobIds: media })
              }
            >
              <Icon name="playlistAdd" />
              {l.title}
            </button>
          ))}
        </Submenu>
      )}
      {op('upgrade', tr('升级音质并保留原件', 'Upgrade and keep original'), <CircleArrowUp />)}
      {op('redownload', tr('重新下载副本', 'Download a copy'), <Icon name="downloadCopy" />)}
      {jobs.some((j) => canManage(j, 'repairTags')) && (
        <Submenu label={tr('修复与补全', 'Repair files')} icon="repairFile">
          {op('repairTags', tr('重写音频标签…', 'Rewrite tags…'), <Icon name="repairTags" />)}
          {op('repairCover', tr('更新内嵌封面…', 'Update embedded cover…'), <Image />)}
          {op('saveCover', tr('另存独立封面', 'Save cover file'), <Icon name="saveArt" />)}
          {op('repairLyrics', tr('补全缺失歌词', 'Fetch missing lyrics'), <Captions />)}
        </Submenu>
      )}
      {op('verify', tr('校验文件', 'Verify file'), <Icon name="jobVerify" />)}
      {!many && op('details', tr('查看文件路径', 'View file paths'), <Icon name="jobPaths" />)}
    </>
  )
}
