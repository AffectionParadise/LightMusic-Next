import { Reveal } from '../../ui/Disclosure'
import { localSections, type useLocalSettings } from './LocalLibrarySettings'
import { sorts } from '../../../../core/lists'
import { SegmentSetting } from '../../ui/Controls'
import type { SettingSection } from './SettingsPanel'

import { numberChoice } from './numberChoice'
import { SearchPrivacySummary } from './SearchOptionRows'
import type { SettingControls } from './SettingControls'

export function librarySections(
  { s, en, set, cn, p, explain, range, check, selectOne }: SettingControls,
  localStore: ReturnType<typeof useLocalSettings>
): SettingSection[] {
  const retention = [0, 30, 90, 180, 365]
  // 旧资料可保存非预设天数。保留当前选中值，避免把限期误读成永久保存。
  if (!retention.includes(p.historyDays)) {
    retention.push(p.historyDays)
    retention.sort((a, b) => a - b)
  }
  return [
    ...localSections({ store: localStore, en, set, check, range }),
    {
      title: cn('列表排序', 'List sorting'),
      keywords: '排序 字段 升序 降序 sort order direction ascending descending',
      body: (
        <>
          {explain(
            'rememberSort',
            cn('记住列表排序', 'Remember sorting'),
            <label>
              <span>{cn('记住列表排序', 'Remember sorting')}</span>
              <input
                type="checkbox"
                checked={p.rememberSort}
                onChange={() =>
                  set(
                    p.rememberSort ? { rememberSort: false, sort: '', desc: false } : { rememberSort: true }
                  )
                }
              />
            </label>
          )}
          <Reveal>
            {p.rememberSort && (
              <>
                {selectOne('sort', cn('排序字段', 'Sort by'), [
                  ['', cn('导入顺序', 'Import order')],
                  ...sorts.map(([key, , zh, eng]) => [key, cn(zh, eng)])
                ])}
                <Reveal>
                  {p.sort &&
                    explain(
                      'desc',
                      cn('排序方向', 'Direction'),
                      <SegmentSetting
                        title={cn('排序方向', 'Direction')}
                        value={p.desc ? 'desc' : 'asc'}
                        options={[
                          ['asc', cn('升序', 'Ascending')],
                          ['desc', cn('降序', 'Descending')]
                        ]}
                        change={(dir) => set({ desc: dir === 'desc' })}
                      />
                    )}
                </Reveal>
              </>
            )}
          </Reveal>
        </>
      )
    },
    {
      title: cn('播放历史与隐私', 'Playback history and privacy'),
      keywords: '播放历史 隐私 听歌报告 跳过 保留 History privacy reports retention',
      body: (
        <>
          {check('historyEnabled', cn('记录播放历史', 'Record plays'))}
          {check('historyReports', cn('计入听歌报告', 'Include in listening reports'))}
          {numberChoice(en, 'historyRepeatMinutes', cn('连续重播折叠间隔', 'Group repeat plays within'), p.historyRepeatMinutes,
            [5, 15, 30], n => n + cn(' 分钟', ' min'), historyRepeatMinutes => set({ historyRepeatMinutes }))}
          {check('historyPrivate', cn('始终隐私播放', 'Always play privately'))}
          <p className="pref-note"><SearchPrivacySummary s={s} en={en} /></p>
          {check('historyShowSkips', cn('显示快速跳过的记录', 'Show quick skips'))}
          {range('historySkip', cn('快速跳过阈值（秒）', 'Quick skip threshold (seconds)'), 0, 60)}
          {range('historyLimit', cn('最近播放上限', 'Recent tracks limit'), 0, 10000)}
          {explain(
            'historyDays',
            cn('明细保留时间', 'Keep play details'),
            <SegmentSetting
              title={cn('明细保留时间', 'Keep play details')}
              value={String(p.historyDays)}
              options={retention.map((n) => [
                String(n),
                n ? n + cn(' 天', n === 1 ? ' day' : ' days') : cn('永久', 'Forever')
              ])}
              change={(n) => set({ historyDays: Number(n) })}
            />
          )}
        </>
      )
    }
  ]
}
