import { ListViewport } from '../../ui/ListViewport'
import { recall, useRecord } from '../../ui/browseMemory'
import { Check as ActionCheck } from 'lucide-react'
import { useLocalSettings } from './LocalLibrarySettings'
import type { Theme } from '../../../../core/theme'
import { useState, useEffect, useRef } from 'react'
import { searchOptionRows, commandOptionRows } from './SearchOptionRows'
import { connectionSections } from './Connections'
import { desktopSections } from './DesktopSettings'
import { graphicsSections } from './GraphicsSettings'
import { storageSections, useStorage } from './StorageSettings'
import { useMotion } from '../../lib/useMotion'
import { miniSections } from './MiniSettings'
import { SectionTips } from './SectionTips'
import { sourceSections } from './SourceSettings'
import { NavigationRow } from '../../ui/NavigationRow'
import type { Prefs } from '../../../../shared/model'
import { RecordingPanel } from './Recordings'
import { RuntimeReport, DeveloperTools } from './DeveloperPanel'
import { EngineReport, EngineChecks } from './EngineReport'
import { Shortcuts, Network } from './SettingsParts'
import { RevertSettings } from './RevertSettings'
import { PageDefaults } from './PageDefaults'
import { About } from './Appearance'
import { SettingsPanel, settingsPages, type SettingsTab, type SectionRequest } from './SettingsPanel'
import { SegmentSetting } from '../../ui/Controls'
import type { Shared } from '../../lib/appContract'
import type { RefObject } from 'react'

import { useConnections } from './useConnections'
import { settingControls } from './SettingControls'
import { themeSections } from './ThemeSettings'
import { lyricSections } from './LyricSettings'
import { appearanceSections } from './AppearanceSections'
import { generalSections } from './GeneralSettings'
import { downloadSections } from './DownloadSettings'
import { librarySections } from './LibrarySettings'
import { mediaSections } from './MediaSettings'
import { outputSections, useOutputDevices } from './OutputSettings'

export function SettingsDialog({
  s,
  en,
  set,
  send,
  open,
  theme,
  bins,
  time,
  panel,
  dialog,
  spectrumTitle,
  close
}: Shared & {
  theme: Theme
  bins: number[]
  time: number
  panel: string
  dialog: RefObject<HTMLElement | null>
  spectrumTitle: string
  close: () => void
}) {
  const [, id, pref] = panel.split(':')
  const fromScratch = panel === 'settings:appearance:scratchHandle'
  const controls = settingControls({ s, en, set, send, open })
  const { cn, p, sharedParts, check, range, segmented, explain } = controls
  // settings:<page>[:<pref>] 指向明确目标，单独的 settings 恢复浏览位置。
  const destination = id?.replace(/^guide-/, '')
  const linkedTab =
    destination && Object.hasOwn(settingsPages, destination) ? (destination as SettingsTab) : undefined
  const linkedPref = id === 'guide-storage' ? 'legacyFolder' : id === 'guide-local' ? 'recursive' : pref
  const sectionRequest = useRef<SectionRequest | undefined>(
    panel === 'settings:lyrics:movie'
      ? { target: 'movie' }
      : linkedTab
        ? linkedPref
          ? { pref: linkedPref, align: fromScratch ? 'row' : 'section' }
          : { index: 0 }
        : undefined
  )
  const [tab, changeTab] = useState<SettingsTab>(() => {
    if (linkedTab) return linkedTab
    const prior = recall('settings', 'settings.tab')
    return !id && prior && Object.hasOwn(settingsPages, prior) ? (prior as SettingsTab) : 'appearance'
  })
  useEffect(() => {
    if (linkedTab !== 'connections' || pref !== 'foliaAi') return
    const frame = requestAnimationFrame(() => {
      const target = dialog.current?.querySelector<HTMLElement>('[data-pref="foliaAi"] .folia-ai-heading')
      if (target && !target.closest('[inert]')) target.focus({ preventScroll: true })
    })
    return () => cancelAnimationFrame(frame)
  }, [linkedTab, pref, dialog])
  function linkTo(page: SettingsTab, target: SectionRequest = { index: 0 }) {
    sectionRequest.current = target
    changeTab(page)
  }
  const settingLink = (page: SettingsTab, pref: keyof Prefs, label: string) => (
    <NavigationRow
      icon={settingsPages[page][0]}
      label={label}
      onClick={() => linkTo(page, { pref, focus: true })}
    />
  )
  useRecord('settings', 'settings.tab', tab)

  const navigation = { linkTo, settingLink }
  const settingsSession = useRef<string | undefined>(undefined)
  const connections = useConnections(tab === 'connections')
  const storage = useStorage(tab === 'storage', p)
  const localStore = useLocalSettings(tab === 'local', s, en)
  const motion = useMotion(p)

  const devices = useOutputDevices(tab === 'output', p.output)
  const resultHighlightLabel = cn('强调搜索结果中的关键词', 'Highlight keywords in search results')

  return (
    <>
      <ListViewport en={en} className="body">
        <SettingsPanel
          tab={tab}
          lesson={<SectionTips key={tab} en={en} page={tab} mode={p.tipsMode} touch={p.tipsTouch} />}
          pageAction={
            tab !== 'engine' && (
              <PageDefaults
                key={tab}
                page={tab}
                title={settingsPages[tab][en ? 2 : 1]}
                s={s}
                en={en}
                active={settingsSession}
                connections={connections}
              />
            )
          }
          changeTab={changeTab}
          sectionRequest={sectionRequest}
          initialQuery={
            panel.startsWith('settings:query:') ? panel.slice('settings:query:'.length) : undefined
          }
          en={en}
          reduce={motion.settings}
          reduceOverlays={motion.overlays}

          pages={{
            graphics: graphicsSections({ ...sharedParts, open }),
            desktop: desktopSections({
              ...sharedParts,
              check,
              range,
              segmented,
              lyrics: () => linkTo('lyrics', { pref: 'desktop', focus: true })
            }),
            appearance: appearanceSections(controls, spectrumTitle),
            lyrics: lyricSections(controls, navigation, theme, time),
            themes: themeSections(controls, theme, bins),
            mini: miniSections({ ...sharedParts, check, time, theme }),
            playback: mediaSections(controls, navigation),
            output: outputSections(controls, devices),
            sources: sourceSections({ s, en, set, check, range }),
            local: librarySections(controls, localStore),
            downloads: downloadSections(controls),
            general: generalSections(controls, navigation),
            search: [
              {
                title: cn('建议与历史', 'Suggestions & history'),
                keywords:
                  '搜索提示 热搜 热门搜索 热搜列数 两列 三列 历史 建议 建议与历史 Trending columns Suggestions history',
                body: (
                  <>
                    {check('hotSearch', cn('显示热搜', 'Trending searches'))}
                    {explain(
                      'hotSearchColumns',
                      cn('热搜列数', 'Trending columns'),
                      <SegmentSetting
                        title={cn('热搜列数', 'Trending columns')}
                        value={String(p.hotSearchColumns)}
                        options={[
                          ['2', cn('2 列', '2 columns')],
                          ['3', cn('3 列', '3 columns')]
                        ]}
                        change={(value) => set({ hotSearchColumns: value === '3' ? 3 : 2 })}
                      />
                    )}
                    {check('suggest', cn('显示搜索建议', 'Search suggestions'))}
                    {range('searchLimit', cn('搜索历史上限', 'Search history limit'), 0, 500)}
                    {searchOptionRows(controls)}
                  </>
                )
              },
              {
                title: cn('结果显示与加载', 'Results & loading'),
                keywords: '分页 每页 条数 每批加载数量 评论 推荐 搜索结果 batch sizes page size comments results',
                entries: [{
                  label: resultHighlightLabel,
                  pref: 'highlightSearchResults',
                  aliases: '高亮 关键词强调 关键词高亮 关键字高亮 搜索词高亮 高亮匹配 关键词突出显示 keyword highlighting highlight matches'
                }, {
                  label: cn('搜索与推荐每批条数', 'Results per batch'), pref: 'pageSize', aliases: '每页 分页 每页数量 page size'
                }, {
                  label: cn('评论每批条数', 'Comments per batch'), pref: 'commentPageSize', aliases: '评论分页 评论每页 comments per page'
                }],
                body: (
                  <>
                    {check('highlightSearchResults', resultHighlightLabel)}
                    <p className="pref-note">{cn('每批条数决定一次加载的数量，不改变搜索建议的请求频率。', 'Batch size sets how many results load together. It does not change suggestion timing.')}</p>
                    {range('pageSize', cn('搜索与推荐每批条数', 'Results per batch'), 10, 50, 5)}
                    {range('commentPageSize', cn('评论每批条数', 'Comments per batch'), 10, 50, 5)}
                  </>
                )
              }
            ],
            storage: storageSections(sharedParts, storage),
            network: [
              {
                title: cn('连接与缓冲', 'Connection & buffer'),
                keywords: '超时 连接 网络缓冲 预读 时长 内存 Buffer Connection',
                body: (
                  <>
                    {range(
                      'mediaTimeout',
                      cn('媒体连接超时（秒）', 'Media connection timeout (s)'),
                      3,
                      120
                    )}
                    {range('bufferMiB', cn('网络缓冲容量（MiB）', 'Network buffer (MiB)'), 1, 64)}
                    {range('bufferSeconds', cn('预读时长（秒）', 'Read-ahead (s)'), 0, 30)}
                  </>
                )
              },
              {
                title: cn('在线代理', 'Online proxy'),
                keywords: 'proxy http https 在线代理',
                body: <Network key={p.proxy} {...sharedParts} />
              }
            ],
            connections: connectionSections(en, s, open, connections),
            engine: [
              {
                title: cn('运行状态', 'Diagnostics'),
                keywords:
                  '预读 命中 回退 最近一次衔接 输出 播放 状态 音频链路 基础延迟 信号处理 设备 WASAPI DSP 音频 引擎 engine output 运行状态 Diagnostics',
                body: <EngineReport en={en} s={s} />
              },
              {
                title: cn('解码与日志', 'Codecs & events'),
                keywords: '解码 检测 能力 MSE 报告 诊断 日志 播放事件 codec check log events report',
                body: <EngineChecks s={s} en={en} />
              }
            ],
            about: [
              {
                title: cn('项目与支持', 'Project & support'),
                entries: [
                  {
                    label: cn('更新通道', 'Update channel'),
                    pref: 'updateChannel',
                    aliases: '稳定版 测试版 Stable Preview'
                  }
                ],
                keywords:
                  '版本 检查更新 Java 许可 反馈 致谢 源码 GitHub guide license credits updates version 项目与支持 Project & support',
                body: (
                  <>
                    <About {...sharedParts} />
                  </>
                )
              }
            ],
            shortcuts: [
              {
                title: cn('启用方式', 'Activation'),
                keywords: '快捷键 开关 启用方式 Activation',
                body: (
                  <>
                    {commandOptionRows(controls)}
                    {check('shortcutsOn', cn('启用快捷键', 'Enable shortcuts'))}
                    {check(
                      'queueKeepOpen',
                      cn('选歌后保留命令面板', 'Keep palette open after picking a track')
                    )}
                  </>
                )
              },
              {
                title: cn('按键绑定', 'Key bindings'),
                keywords:
                  '命令面板 全局 按键 快捷键 播放 暂停 上一首 下一首 恢复默认 全屏 音量 迷你 command palette global hotkey shortcuts reset keys 按键绑定 Key bindings',
                body: (
                  <>
                    <Shortcuts {...sharedParts} />
                  </>
                )
              }
            ],
            developer: [
              {
                title: cn('运行日志', 'Runtime log'),
                keywords:
                  '控制台 记录 采集 搜索 筛选 级别 模块 日志 写入本地文件 追加 覆盖 log console capture filter append overwrite Alt Shift D',
                entries: [
                  cn('采集运行日志', 'Capture runtime logs'),
                  cn('日志写入本地文件', 'Write logs to file'),
                  cn('日志写入模式', 'Log file mode')
                ],
                body: <RecordingPanel {...sharedParts} kind="runtime" />
              },
              {
                title: cn('内存监控', 'Memory'),
                keywords:
                  '进程 性能 曲线 工作集 JS 堆 CPU 内存监控 采样间隔 采样写入本地文件 追加 覆盖 memory monitor heap sample interval Alt Shift M',
                entries: [
                  cn('监控内存与 CPU', 'Monitor memory and CPU'),
                  cn('采样写入本地文件', 'Write samples to file'),
                  cn('采样间隔', 'Sample interval'),
                  cn('采样写入模式', 'Sample file mode')
                ],
                body: <RecordingPanel {...sharedParts} kind="memory" />
              },
              {
                title: cn('运行环境', 'Runtime'),
                keywords:
                  '开发者 资源检查 诊断摘要 架构 版本 Developer resources diagnostics Electron Chromium Node.js GStreamer',
                body: <RuntimeReport en={en} />
              },
              {
                title: cn('调试工具', 'Debugging'),
                keywords: '开发者工具 控制台 调试 播放引擎 DevTools console debugging engine',
                body: <DeveloperTools en={en} engine={() => linkTo('engine')} />
              }
            ]
          }}
        />
      </ListViewport>

      <div className="end" data-live={cn('更改即时生效', 'Changes apply immediately')}>
        <span className="list-return-slot" aria-hidden />
        <RevertSettings
          en={en}
          close={close}
          active={settingsSession}
          revertConnections={connections.revert}
        />
        <button className="pill primary" onClick={close}>
          <ActionCheck size={15} aria-hidden="true" className="action-symbol" />
          {cn('完成', 'Done')}
        </button>
      </div>
    </>
  )
}
