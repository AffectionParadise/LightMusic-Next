import { Reveal } from '../../ui/Disclosure'
import { SettingExplanation } from './SettingExplanation'
import { Link2 } from 'lucide-react'
import { Icon, SegmentSetting } from '../../ui/Controls'
import type { SettingSection } from './SettingsPanel'

import type { SettingControls } from './SettingControls'

export function downloadSections({
  s,
  en,
  set,
  send,
  cn,
  p,
  explain,
  range,
  check,
  quality,
  segmented
}: SettingControls): SettingSection[] {
  const presets = ['{title} - {artist}', '{artist} - {title}']
  const customName = !presets.includes(p.downloadPattern)

  return [
    {
      title: cn('下载位置', 'Folders'),
      keywords: '歌曲 下载目录 路径 MV 文件夹 下载位置 Folders',
      body: (
        <>
          <div className="download-folders">
            <SettingExplanation pref="destination" title={cn('音频和歌词', 'Audio and lyrics')} en={en}>
              <div className="row">
                <button className="pill" onClick={() => send({ type: 'chooseFolder' })}>
                  <Icon name="chooseSongsFolder" />
                  {cn('选择下载位置', 'Choose download folder')}
                </button>
                <button className="folder-path" onClick={() => send({ type: 'downloadFolder' })}>
                  <Icon name="downloadFolder" size={15} cls="action-symbol" />
                  {cn('音频和歌词', 'Audio and lyrics')} · {s.downloadDestination || '…'}
                </button>
              </div>
            </SettingExplanation>
            <SettingExplanation pref="videoDestination" title={cn('MV 下载位置', 'Music videos')} en={en}>
              <div className="row">
                <button className="pill" onClick={() => send({ type: 'chooseVideoFolder' })}>
                  <Icon name="chooseMvFolder" />
                  {cn('选择 MV 下载位置', 'Choose MV folder')}
                </button>
                <button className="folder-path" onClick={() => send({ type: 'videoFolder' })}>
                  <Icon name="videoFolder" size={15} cls="action-symbol" />
                  MV · {s.videoDestination || cn('跟随音频目录', 'Same as audio')}
                </button>
                {s.videoDestination && (
                  <button className="pill" onClick={() => send({ type: 'defaultVideoFolder' })}>
                    <Link2 size={16} aria-hidden />
                    {cn('跟随音频目录', 'Use audio folder')}
                  </button>
                )}
              </div>
            </SettingExplanation>
          </div>
        </>
      )
    },
    {
      title: cn('命名与任务', 'Files & jobs'),
      keywords: '重名 文件名 模板 并发 命名与任务 Files & jobs',
      body: (
        <>
          {range('concurrency', cn('最大并发数', 'Concurrent downloads'), 1, 6)}
          {range(
            'downloadLimit',
            cn('总限速（KiB/s，0 不限）', 'Total limit (KiB/s, 0 unlimited)'),
            0,
            16384,
            64
          )}
          {range('downloadReserve', cn('预留空间（MiB）', 'Free space reserve (MiB)'), 0, 5000, 50)}
          {check('downloadPreview', cn('下载前预览', 'Review before downloading'))}
          {check('downloadCompact', cn('紧凑下载列表', 'Compact downloads'))}
          {segmented('downloadAfter', cn('队列结束后', 'When finished'), [
            ['none', cn('无', 'None')],
            ['notify', cn('通知', 'Notify')],
            ['folder', cn('打开目录', 'Open folder')]
          ])}
          {segmented('duplicate', cn('同名文件', 'Conflicts'), [
            ['rename', cn('自动改名', 'Rename')],
            ['skip', cn('跳过', 'Skip')],
            ['ask', cn('询问', 'Ask')]
          ])}
          {explain(
            'customTemplate',
            cn('命名方式', 'Naming'),
            <SegmentSetting
              title={cn('命名方式', 'Naming')}
              value={customName ? 'custom' : p.downloadPattern}
              options={[
                [presets[0], cn('标题在前', 'Title first')],
                [presets[1], cn('歌手在前', 'Artist first')],
                ['custom', cn('自定义', 'Custom')]
              ]}
              change={(v) =>
                set({
                  downloadPattern:
                    v === 'custom'
                      ? presets.includes(p.customTemplate)
                        ? '{title} [{id}]'
                        : p.customTemplate
                      : v,
                  ...(customName && { customTemplate: p.downloadPattern })
                })
              }
            />
          )}
          {explain(
            'downloadPattern',
            cn('文件名模板', 'Filename'),
            <label>
              <span>{cn('文件名模板', 'Filename')}</span>
              <input
                className="pattern"
                maxLength={100}
                key={p.downloadPattern}
                defaultValue={p.downloadPattern}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.currentTarget.blur()
                }}
                onBlur={(e) => {
                  const value = e.target.value.trim()
                  if (value.includes('{title}') && !/[\\/]/.test(value)) {
                    set({
                      downloadPattern: value,
                      ...(!presets.includes(value) && { customTemplate: value })
                    })
                  } else e.target.value = p.downloadPattern
                }}
              />
            </label>
          )}
        </>
      )
    },
    {
      title: cn('音质与歌词', 'Quality & lyrics'),
      keywords:
        '音质 歌词 内嵌 嵌入 Embed lyrics 原格式 LRC YRC KRC 翻译 罗马音 逐字 音质与歌词 Quality & lyrics',
      body: (
        <>
          {quality('downloadQuality', cn('下载音质偏好', 'Download quality'))}

          {quality('mvDownloadQuality', cn('MV 下载画质上限', 'MV download limit'))}
          {check('downloadLyrics', cn('随歌曲下载歌词', 'Download lyrics'))}
          {check('embedLyrics', cn('将歌词嵌入音频文件', 'Embed lyrics in audio files'))}
          {check(
            'downloadLyricTracks',
            cn('保存独立译文和罗马音', 'Save translation and romanization files')
          )}
          {check('verbatimTimeline', cn('保留逐字时间轴', 'Keep word timing'))}
          <Reveal>
            {p.verbatimTimeline &&
              check('lyricLrcCopy', cn('额外保存逐行 LRC', 'Also save a line-timed LRC'))}
          </Reveal>
        </>
      )
    }
  ]
}
