import { type Parts, type Controls, Folders } from './LibraryFolders'
import { OrderEditor } from './PlayerChoices'
import { matchFields } from '../../../../shared/localLibrary'
import { SettingRow, SettingExplanation } from './SettingExplanation'
import { Square } from 'lucide-react'
import { Icon, SegmentSetting } from '../../ui/Controls'
import { Reveal } from '../../ui/Disclosure'
import { BusyIcon } from '../../ui/BusyIcon'
import type { SettingSection } from './SettingsPanel'
import './localLibrary.css'
import { numberChoice } from './numberChoice'
export { useLocalSettings } from './LibraryFolders'

function Matching({ store, en, set }: Parts & Pick<Controls, 'set'>) {
  const tr = (zh: string, eng: string) => (en ? eng : zh)
  const { report, prefs, run, busy, feedback } = store
  const job = report?.matching
  const running = job?.state === 'running'
  const labels = {
    fillTitle: tr('歌名', 'Title'),
    fillArtist: tr('歌手', 'Artist'),
    fillAlbum: tr('专辑', 'Album'),
    fillCover: tr('封面', 'Cover')
  }
  const fill = tr('补全缺失项', 'Fill missing fields')
  const restore = tr('还原本地信息', 'Restore local info')
  return (
    <>
      <p>
        {tr(
          '选择允许补全的字段后手动开始。只查询歌名和歌手，按版本与时长核对，保留本地标签。',
          'Choose fields and start manually. Only titles and artists are sent. Matches are checked by version and duration. Original tags are kept.'
        )}
      </p>
      <OrderEditor s={{prefs}} en={en} set={set} metadata />
      <div className="library-fields">
        {matchFields.map((field) => (
          <SettingRow key={field} pref={field} title={labels[field]} en={en}>
            <input
              type="checkbox"
              checked={prefs[field]}
              disabled={running}
              onChange={(e) => set({ [field]: e.target.checked })}
            />
          </SettingRow>
        ))}
      </div>
      {numberChoice(en, 'metadataIntervalMs', tr('批量补全请求节奏', 'Batch request pace'), prefs.metadataIntervalMs,
        [500, 1500] as const, n => n === 500 ? tr('标准 · 0.5 秒', 'Standard · 0.5 s') : tr('低频 · 1.5 秒', 'Slow · 1.5 s'),
        metadataIntervalMs => set({ metadataIntervalMs }))}
      <p className="pref-note">{tr(
        '仅补齐所选字段的空缺。请核对专辑和封面版本。分隔线下的音源只在本次确认后使用，写回文件前可复核。',
        'Fill missing fields only. Check album and cover editions before writing. Sources below the divider require approval for this run.'
      )}</p>
      <div className="library-match">
        <SettingExplanation
          pref="fillLocal"
          title={fill}
          en={en}
          action={
            <button
              type="button"
              className="pill primary"
              disabled={!!busy || (!running && !report?.eligible)}
              onClick={() =>
                void run('fill', { type: 'librarySettings', action: running ? 'stop' : 'fill' })
              }
            >
              {running ? <Square size={13} aria-hidden /> : <Icon name="fieldLookup" size={15} />}
              {running ? tr('停止', 'Stop') : tr('开始补全', 'Start')}
            </button>
          }
        />
        <Reveal>{report && !running && (
          <p>
            {!matchFields.some((k) => prefs[k])
              ? tr('请选择至少一个字段。', 'Select at least one field.')
              : tr(
                  '有 ' + report.eligible + ' 首歌曲缺少所选信息且具备匹配线索。',
                  report.eligible + ' tracks have missing fields and enough information to match.'
                )}
          </p>
        )}</Reveal>
        <Reveal>
          {job && job.state !== 'idle' && (
            <div className="library-progress" role="status">
              <progress max={job.total} value={job.done} aria-label={fill} />
              <span>
                {running && !job.resumeAt && <BusyIcon size={13} />}
                {job.resumeAt
                  ? tr('已暂停', 'Paused')
                  : running
                    ? tr('补全中', 'Matching')
                    : job.state === 'done'
                      ? tr('已完成', 'Finished')
                      : tr('已停止', 'Stopped')}{' '}
                · {job.done} / {job.total}
                {job.rate != null &&
                  !job.resumeAt &&
                  tr(' · ' + job.rate + ' 首/分钟', ' · ' + job.rate + ' tracks/min')}
              </span>
              {job.resumeAt && (
                <span>
                  {tr('连续请求失败，下次尝试', 'Requests failed. Retry at')}{' '}
                  {new Date(job.resumeAt).toLocaleTimeString(en ? 'en-US' : 'zh-CN')}
                </span>
              )}
              <span>
                {tr(
                  '更新 ' + job.updated + ' 首 · 请求失败 ' + job.failed + ' 首',
                  job.updated + ' updated · ' + job.failed + ' failed'
                )}
              </span>
            </div>
          )}
        </Reveal>
        <Reveal>
          {!running && !!job?.pendingReview && (
            <div className="library-match">
              <p>{tr(
                '歌名和时长相符，但歌手署名有差异。请核对歌手和专辑后再采用。下次补全或退出时清除未确认的候选。',
                'The title and duration match, but the artist credit differs. Check the artist and album before applying. Pending matches expire on the next lookup or exit.'
              )}</p>
              <button type="button" className="pill" disabled={!!busy}
                onClick={() => void run('fill', { type: 'librarySettings', action: 'review' })}>
                {tr('复核候选', 'Review matches')} · {job.pendingReview}
              </button>
            </div>
          )}
        </Reveal>
        <SettingExplanation
          pref="restoreLocal"
          title={restore}
          en={en}
          action={
            <button
              type="button"
              className="pill"
              disabled={!!busy || running || !report?.filled}
              onClick={() => void run('fill', { type: 'librarySettings', action: 'restore' })}
            >
              <Icon name="fieldRestore" size={14} />
              {tr('还原', 'Restore')} · {report?.filled ?? 0}
            </button>
          }
        />
        {feedback('fill')}
      </div>
    </>
  )
}
export function localSections({ store, en, set, check, range }: Parts & Controls): SettingSection[] {
  const tr = (zh: string, eng: string) => (en ? eng : zh)
  const { prefs } = store
  const priority = tr('歌词优先级', 'Lyrics priority')
  return [
    {
      title: tr('目录与扫描', 'Folders'),
      keywords:
        '本地音乐 本地曲库 递归 时长 扫描 监听 路径 排除 过滤 复扫 自动 子目录 .foliaignore local music library scan folders watch ignore exclude',
      entries: [
        tr('登记目录', 'Add folder'),
        tr('复扫全部', 'Rescan all'),
        tr('扫描子文件夹', 'Scan subfolders'),
        tr('最短时长（秒）', 'Minimum seconds'),
        tr('监听全部目录', 'Watch all folders'),
        tr('忽略规则', 'Ignore rules'),
        tr('忽略子目录', 'Exclude folder'),
        ...store.roots.map((r) => r.name)
      ],
      body: <>
        <Folders {...{ store, en, check, range }} />
        {check('newFolderAudioOnly', tr('新文件夹默认只导入音频', 'Audio only for new folders'))}
      </>
    },
    {
      title: tr('在线补全', 'Online fill'),
      keywords:
        '在线补全 歌名 歌手 艺术家 专辑 封面 匹配 标签 还原 元数据 online match artist title album artwork cover tags restore metadata',
      entries: [tr('补全缺失项', 'Fill missing fields'), tr('还原本地信息', 'Restore local info')],
      body: <Matching {...{ store, en, set }} />
    },
    {
      title: tr('歌词来源', 'Lyrics priority'),
      keywords:
        '本地歌词 联网匹配 优先级 同名 内嵌 缺失 在线 local lyrics priority online embedded sidecar',
      body: (
        <>
          {check('onlineLyrics', tr('允许联网匹配本地歌词', 'Find local lyrics online'))}
          <Reveal>
            {prefs.onlineLyrics && (
              <SettingExplanation pref="localLyricsPriority" title={priority} en={en}>
                <SegmentSetting
                  title={priority}
                  value={prefs.localLyricsPriority}
                  options={[
                    ['local', tr('本地优先', 'Local first')],
                    ['online', tr('在线优先', 'Online first')]
                  ]}
                  change={(localLyricsPriority) => set({ localLyricsPriority })}
                />
              </SettingExplanation>
            )}
          </Reveal>
          <p>
            {!prefs.onlineLyrics
              ? tr('仅使用同名歌词文件与内嵌歌词。', 'Use only sidecar files and embedded lyrics.')
              : prefs.localLyricsPriority === 'local'
                ? tr(
                    '找不到可用的同名文件或内嵌歌词时，再联网匹配。',
                    'Look online only when local and embedded lyrics are unavailable.'
                  )
                : tr(
                    '先查找在线歌词，匹配失败时使用本地歌词。',
                    'Look online first and fall back to local lyrics if no match is found.'
                  )}
          </p>
        </>
      )
    }
  ]
}
