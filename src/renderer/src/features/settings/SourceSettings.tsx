import { DisclosureLabel, Reveal } from '../../ui/Disclosure'
import type { ReactNode } from 'react'
import type { Prefs, State } from '../../../../shared/model'
import { installedSources } from '../../../../shared/sources'
import { SourcePicker } from '../catalogue/SearchPanel'
import { numberChoice } from './numberChoice'
import { lxFields } from './LxSourceSettings'
import { SourceConfigEntry } from './SourceConfigDialog'
import { SettingExplanation } from './SettingExplanation'
import type { SettingSection } from './SettingsPanel'
import './sources.css'
import { SourceAccounts } from './SourceAccounts'

type SourceControls = {
  s: State
  en: boolean
  set: (patch: Partial<Prefs>) => void
  check: (key: keyof Prefs, label: string) => ReactNode
  range: (key: keyof Prefs, label: string, min: number, max: number) => ReactNode
}

export function sourceSections({ s, en, set, check, range }: SourceControls): SettingSection[] {
  const cn = (zh: string, english: string) => (en ? english : zh)
  const p = s.prefs
  const lx = lxFields(en)
  const searchTitle = cn('默认搜索来源', 'Default search source')
  return [
    {
      title: cn('音源账号', 'Music accounts'),
      keywords: '登录 账号 授权 音源 扫码 退出 网易云 酷狗 QQ 汽水 咪咕 酷我 登录状态 sign in account sign out',
      body: <SourceAccounts en={en} />
    },
    {
      title: cn('音源配置', 'Source configuration'),
      keywords:
        '脚本 订阅 导入与使用 导出 管理 批量管理 多选 反选 移除 bulk manage batch 启用 备份 自定义 链接 直链 切换 校验 内置解析 音源库 JS JSON ZIP URL HTTPS import and use export script backup resolver LX 洛雪 MusicFree 澜音 CeruMusic Baka MyGo',
      entries: [lx.files, lx.link, lx.activate, ...(s.lxSources?.length ? [lx.backup, lx.batch] : [])],
      body: <SourceConfigEntry s={s} en={en} />
    },
    {
      title: cn('搜索来源', 'Search source'),
      keywords: '默认搜索 音源 记住 分类 来源 default source remember',
      body: (
        <>
          <SettingExplanation
            pref="defaultSource"
            title={searchTitle}
            en={en}
            action={
              <div className="source-default">
                <SourcePicker
                  value={p.defaultSource}
                  options={['ALL', ...installedSources]}
                  en={en}
                  label={searchTitle}
                  onChange={(defaultSource) => set({ defaultSource })}
                />
              </div>
            }
          />
          {check('rememberSources', cn('记住各分类上次音源', 'Remember source per section'))}
          <p className="pref-note">
            <DisclosureLabel
              expanded={p.rememberSources}
              more={cn('此设置用于搜索，播放解析可在「音源配置」中调整。', 'This default is for search. Manage playback in Source configuration.')}
              less={cn('各分类优先使用上次选择的音源。', 'Each section uses its last selection when available.')}
            />
          </p>
        </>
      )
    },
    {
      title: cn('换源与重试', 'Recovery'),
      keywords:
        '换源 音源 音质不足 失败 跳过 重试 切换 source retry skip 换源与重试 Recovery Java musicdl 第三方 解析',
      body: (
        <>
          {check('javaResolvers', cn('使用第三方解析服务', 'Use third-party resolvers'))}
          {check('autoSwitch', cn('播放失败时自动换源', 'Match another source on failure'))}
          {check('autoUpgrade', cn('音质不足时自动换源', 'Switch sources for better quality'))}
          {check(
            'downloadSwitch',
            cn('下载失败或音质不足时自动换源', 'Match downloads on failure or lower quality')
          )}
          {check(
            'downloadSwitchAudioOnly',
            cn('下载换源时仅替换音频链接', 'Switch only the audio link for downloads')
          )}
          {check(
            'skipFailed',
            cn('连续播放时跳过失败曲目', 'Skip unplayable tracks during continuous playback')
          )}
          {numberChoice(en, 'failedSkipSeconds', cn('播放失败后等待', 'Wait after playback failure'), p.failedSkipSeconds,
            [1, 2, 3, 5], n => n + cn(' 秒', ' s'), failedSkipSeconds => set({ failedSkipSeconds }), !p.skipFailed)}
          <Reveal>{p.skipFailed && range('skipLimit', cn('连续跳过上限', 'Maximum skips'), 1, 20)}</Reveal>
          {range('connectionRetries', cn('网络重试', 'Network retries'), 0, 5)}
          <p className="pref-note">
            {cn(
              '优先匹配歌名、歌手、录音版本和时长。也可在「音频信息」中手动换源。',
              'Matches title, artists, recording version and duration. You can also switch sources in Audio information.'
            )}
          </p>
        </>
      )
    }
  ]
}
