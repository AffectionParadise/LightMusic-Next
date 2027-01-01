import { ManageMemory, StartupPage } from './Browsing'
import { Reveal } from '../../ui/Disclosure'
import { ResetTips } from './SectionTips'
import { SettingExplanation } from './SettingExplanation'
import { SegmentSetting } from '../../ui/Controls'
import { NavigationRow } from '../../ui/NavigationRow'
import type { SettingSection } from './SettingsPanel'

import { homeRefreshRow } from '../catalogue/HomeRefresh'
import { memoryOptionRows } from './SearchOptionRows'
import type { SettingControls, SettingsNavigation } from './SettingControls'

export function generalSections(
  controls: SettingControls,
  { settingLink, linkTo }: SettingsNavigation
): SettingSection[] {
  const { en, set, sharedParts, cn, p, range, check, segmented } = controls
  return [
    {
      title: cn('启动与记忆', 'Startup & memory'),
      keywords:
        '启动界面 托盘 迷你 主窗口 记住曲库页面 启动 固定页面 上次浏览 默认首页 Startup memory fixed page',
      body: (
        <>
          {check('startupPlayer', cn('启动时展开播放页', 'Open player on launch'))}
          {segmented('startup', cn('启动界面', 'Start in'), [
            ['restore', cn('上次界面', 'Previous')],
            ['main', cn('主窗口', 'Main')],
            ['mini', cn('迷你模式', 'Mini player')],
            ['tray', cn('托盘', 'Tray')]
          ])}
          <StartupPage {...sharedParts} />
        </>
      )
    },
    {
      title: cn('浏览记忆', 'Browsing'),
      keywords:
        '恢复 分类 选项卡 栏目 位置 音源 排序 详情 命令面板 浏览记忆 restore tabs scroll source sorting details commands',
      body: (
        <>
          {check('rememberTabs', cn('记住各页面的选项卡', 'Remember tabs per page'))}
          {check('rememberFilters', cn('记住分类和筛选条件', 'Remember categories and filters'))}
          {check('rememberScroll', cn('记住浏览位置', 'Remember scroll position'))}
          {check('rememberDetails', cn('恢复上次打开的详情', 'Restore the last detail view'))}
          {check('rememberSettings', cn('记住设置分类和位置', 'Remember settings page and position'))}
          {memoryOptionRows(controls)}
          {check('rememberCommandGroup', cn('记住命令面板分类', 'Remember command category'))}
          {settingLink(
            'sources',
            'rememberSources',
            cn('音源 · 记住各分类上次音源', 'Sources · Remember source per section')
          )}
          {settingLink(
            'local',
            'rememberSort',
            cn('本地曲库 · 记住列表排序', 'Local library · Remember sorting')
          )}
        </>
      )
    },
    {
      title: cn('记忆与隐私', 'Memory & privacy'),
      keywords: '搜索关键词 文字筛选 私密播放 清除浏览记忆 search drafts private clear memory',
      body: (
        <>
          {check('rememberSearchText', cn('恢复搜索关键词', 'Restore search drafts'), !p.searchLimit)}
          {check('rememberFilterText', cn('恢复页内筛选文字', 'Restore text filters'))}
          {check('privateBrowsing', cn('私密播放时暂停浏览记忆', 'Pause memory during private playback'))}
          <ManageMemory en={en} />
        </>
      )
    },
    {
      title: cn('音量', 'Volume'),
      keywords: '固定音量 静音 音量 Volume',
      body: (
        <>
          {segmented('volumeMode', cn('启动音量', 'Startup volume'), [
            ['last', cn('沿用上次', 'Last volume')],
            ['fixed', cn('固定', 'Fixed')],
            ['muted', cn('静音', 'Muted')]
          ])}
          <Reveal>
            {p.volumeMode === 'fixed' && range('fixedVolume', cn('固定音量', 'Fixed volume'), 0, 1, 0.01)}
          </Reveal>
        </>
      )
    },
    {
      title: cn('语言与更新', 'Language and updates'),
      keywords: 'language 语言 中文 英文 更新 自动检查 下载 关于 语言与更新 Language update download',
      body: (
        <>
          <SettingExplanation pref="language" title="界面语言 / Language" en={en}>
            <SegmentSetting
              title="界面语言 / Language"
              value={p.languageSystem ? 'system' : p.language}
              options={[
                ['system', cn('跟随系统', 'System')],
                ['zh', '简体中文'],
                ['en', 'English']
              ]}
              change={(language) =>
                set(language === 'system' ? { languageSystem: true } : { languageSystem: false, language })
              }
            />
          </SettingExplanation>
          <Reveal>
            {p.languageSystem && (
              <p className="pref-note" role="status">
                {cn('当前界面语言', 'Current display language')} · {en ? 'English' : '简体中文'}
              </p>
            )}
          </Reveal>

          {settingLink(
            'about',
            'updateChannel',
            cn('更新通道', 'Update channel') +
              ' · ' +
              (p.updateChannel === 'preview' ? cn('测试版', 'Preview') : cn('稳定版', 'Stable'))
          )}
          {check('autoCheckUpdates', cn('启动后自动检查更新', 'Check for updates on startup'))}
          {check(
            'autoDownloadUpdates',
            cn('自动下载更新，安装前询问', 'Download updates automatically and ask before installation')
          )}
          <NavigationRow
            icon="aboutApp"
            label={cn('关于与更新', 'About and updates')}
            onClick={() => linkTo('about')}
          />
        </>
      )
    },
    {
      title: cn('家庭媒体库', 'Home media'),
      keywords: '家庭 设备 遥控 自动刷新 Jellyfin Emby devices remote control',
      body: <>
        {homeRefreshRow(controls)}
        <p className="pref-note">{cn('只在设备页位于前台且空闲时刷新，不会重发遥控操作。',
          'Refresh on the active devices page when idle. Control commands are never repeated.')}</p>
      </>
    },
    {
      title: cn('分区教程', 'Page guides'),
      keywords: '帮助 触摸 教程 提示 touch help guide',
      body: (
        <>
          {segmented('tipsMode', cn('本页使用提示', 'Page tips'), [
            ['off', cn('关闭', 'Off')],
            ['new', cn('仅未读', 'Unread')],
            ['always', cn('始终', 'Always')]
          ])}
          {check('tipsTouch', cn('始终显示触屏帮助入口', 'Keep touch help available'))}
          <ResetTips en={en} />
        </>
      )
    }
  ]
}
