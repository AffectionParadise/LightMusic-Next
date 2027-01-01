import { Reveal } from '../../ui/Disclosure'
import { BarPreview, OrderEditor } from './PlayerChoices'
import { SongCard } from '../player/SongCard'
import { ColorSetting } from './SettingExplanation'
import { NavigationRow } from '../../ui/NavigationRow'
import { windowPresets } from '../../../../core/layout'
import { FontPicker } from './SettingsPanel'
import type { SettingSection } from './SettingsPanel'

import { numberChoice } from './numberChoice'
import type { SettingControls } from './SettingControls'

export function appearanceSections(
  { s, en, set, open, sharedParts, cn, p, range, check, segmented, selectOne }: SettingControls,
  spectrumTitle: string
): SettingSection[] {
  return [
    {
      title: cn('字体', 'Fonts'),
      entries: [cn('界面字体', 'Interface font'), cn('歌词字体', 'Lyrics font')],
      keywords:
        '系统字体 导入字体 系统字库 本地 字体文件 导入外部字体 System fonts import TTF OTF 鸿蒙 小米 像素 思源黑体 字体 字型 HarmonyOS MiSans Source Han Sans Pixel Typefaces 字体 Fonts',
      body: (
        <>
          <FontPicker {...sharedParts} />
          <p className="pref-note">
            {cn(
              '本应用使用 HarmonyOS Sans、MiSans、思源黑体和缝合像素字体。许可信息见「关于」。',
              'This app uses HarmonyOS Sans, MiSans, Source Han Sans and Fusion Pixel. See About for license information.'
            )}
          </p>
        </>
      )
    },
    {
      title: cn('窗口与列表', 'Window & list'),
      keywords: '滚轮 尺寸 记住 位置 自适应 阴影 圆角 紧凑 窗口与列表 Window & list size bounds',
      body: (
        <>
          {selectOne('windowSize', cn('主窗口尺寸', 'Window size'), [
            ['default', cn('默认', 'Default')],
            ...windowPresets.map((width) => [
              width,
              width === 'auto' ? cn('适应屏幕', 'Fit display') : width + ' × ' + (Number(width) * 5) / 8
            ])
          ])}
          {check('rememberWindow', cn('记住主窗口位置和大小', 'Remember window bounds'))}
          {check('showSongPlays', cn('显示歌曲播放量', 'Show song play counts'))}
          {check('compact', cn('紧凑列表', 'Compact rows'))}
          {check('shadow', cn('窗口阴影', 'Window shadow'))}
          {segmented('corners', cn('界面圆角', 'Corner radius'), [
            ['small', cn('小', 'Small')],
            ['normal', cn('标准', 'Normal')],
            ['large', cn('大', 'Large')]
          ])}
          {range('wheelStep', cn('滚轮步长（像素）', 'Wheel step (px)'), 40, 600, 10)}
        </>
      )
    },
    {
      title: cn('进度条标记', 'Timeline markers'),
      keywords:
        '控制按钮 高潮 副歌 开唱 进度条 自动识别 提前分析 本地 缓存 歌词 音频分析 频谱 cache offline chorus climax vocal timeline detection audio analysis',
      body: (
        <>
          {check('showSongSections', cn('显示歌曲片段标记', 'Show song markers'))}
          {check(
            'showSectionSeek',
            cn('显示“跳转到歌曲段落”按钮', 'Show “Jump to section” button'),
            !p.showSongSections
          )}
          {check('showChorus', cn('显示副歌', 'Show choruses'), !p.showSongSections)}
          {check(
            'autoDetectChorus',
            cn('缺少标记时自动识别副歌', 'Detect missing choruses'),
            !p.showSongSections || !p.showChorus
          )}
          {check(
            'chorusAudio',
            cn('结合播放音频分析', 'Use playback audio'),
            !p.showSongSections || !p.showChorus || !p.autoDetectChorus
          )}
          {check(
            'preAnalyzeChorus',
            cn('提前分析本地歌曲和完整缓存', 'Analyze local and cached songs in advance'),
            !p.showSongSections || !p.showChorus || !p.autoDetectChorus || !p.chorusAudio
          )}
        </>
      )
    },
    {
      title: cn('控制按钮', 'Controls'),
      keywords: '曲谱 快进 快退 控制按钮 Controls',
      entries: [
        {
          label: cn('底栏工具编排', 'Toolbar arrangement'),
          pref: 'barLayout',
          aliases: '悬停 按钮 顺序 拖动 hover reorder'
        }
      ],
      body: (
        <>
          <OrderEditor {...sharedParts} bar />
          <Reveal>{(p.foliaAutoHide || p.cursorMode === 'idle') &&
            numberChoice(en, 'audioIdleMs', cn('播放控件空闲等待', 'Audio controls idle delay'), p.audioIdleMs,
              [1500, 2600, 5000], n => n / 1000 + cn(' 秒', ' s'), audioIdleMs => set({ audioIdleMs }))}</Reveal>
          {range(
            'barLift',
            cn('底栏上移（像素）', 'Lift bottom bar (px)'),
            0,
            Math.min(2048, Math.max(p.barLift, Math.floor(window.innerHeight / 2)))
          )}
          {check('showSeekButtons', cn('显示快进和快退按钮', 'Show seek buttons'))}
          {check('showSheetButton', cn('在更多操作中显示曲谱', 'Show sheet music in More actions'))}
        </>
      )
    },
    {
      title: cn('播放页', 'Now playing'),
      keywords: '沉浸式封面 专辑 布局 动效 频谱 immersive cover artwork layout spectrum',
      entries: [{ label: spectrumTitle, aliases: '显示频谱 show spectrum' }],
      body: (
        <>
          <BarPreview s={s} en={en} />
          {segmented('cursorMode', cn('空闲时指针', 'Idle cursor'), [
            ['visible', cn('显示', 'Visible')],
            ['bar', cn('随播放栏', 'With bar')],
            ['idle', cn('隐藏', 'Hide')]
          ])}
          {check('persistentBack', cn('收起时保留返回键', 'Keep Back visible'))}
          {check('persistentTransport', cn('收起时保留播放和切歌键', 'Keep transport visible'))}
          {check('hideAudioProgress', cn('隐藏播放页进度条', 'Hide player timeline'))}
          {check('hideAudioTools', cn('隐藏播放页右侧工具', 'Hide player tools'))}
          {check('immersiveCover', cn('沉浸式封面', 'Immersive cover'))}
          {check('coverBounce', cn('暂停时缩放封面', 'Animate cover on pause'))}
          {check('coverTilt', cn('封面随指针倾斜', 'Tilt cover on hover'))}
          <NavigationRow icon="spectrum" label={spectrumTitle} onClick={() => open('spectrum')} />
        </>
      )
    },
    {
      title: cn('歌曲信息卡', 'Now playing card'),
      keywords: '歌曲 切歌 卡片 播放页 信息位置 OBS song card',
      body: (
        <>
          {segmented('cardMode', cn('切歌时显示', 'On track change'), [
            ['off', cn('关闭', 'Off')],
            ['timed', cn('限时', 'Timed')],
            ['always', cn('常驻', 'Always')]
          ])}
          <Reveal>
            {p.cardMode !== 'off' && (
              <>
                {p.cardMode === 'timed' && range('cardSeconds', cn('显示秒数', 'Seconds'), 1, 60)}
                {check('cardOnHome', cn('浏览时显示', 'In library'))}
                {check('cardInPlayer', cn('播放页显示', 'In player'))}
                {check('cardInObs', cn('在 OBS 中显示卡片', 'Show card in OBS'))}
                <SongCard s={s} en={en} set={set} preview covered={false} full={false} />
                {range('cardX', cn('水平位置 %', 'Horizontal %'), 0, 100)}
                {range('cardY', cn('垂直位置 %', 'Vertical %'), 0, 100)}
              </>
            )}
          </Reveal>
        </>
      )
    },
    {
      title: cn('封面选歌', 'Cover browser'),
      keywords: '封面墙 边缘 淡化 铺满 方形 手势 滑动 跟随 cover grid',
      body: (
        <>
          {segmented('wallDensity', cn('封面密度', 'Cover density'), [
            ['compact', cn('紧凑', 'Compact')], ['standard', cn('标准', 'Standard')], ['spacious', cn('宽松', 'Spacious')]
          ])}
          {check('wallFollow', cn('切歌时跟随封面', 'Follow the playing cover'))}
          {check('wallRemember', cn('记住浏览位置', 'Remember browsing position'))}
          {selectOne('wallSuite', cn('封面墙布局', 'Cover layout'), [
            ['grid', cn('网格', 'Grid')],
            ['bravais', cn('布拉维', 'Bravais')],
            ['poster', cn('海报', 'Poster')],
            ['radio', cn('电台', 'Radio')]
          ])}
          <Reveal>
            {p.wallSuite === 'grid' && check('wallCard', cn('显示歌名卡片', 'Show title cards'))}
          </Reveal>
          <Reveal>
            {p.wallSuite === 'radio' && check('wallRadioHide', cn('隐藏待播曲目', 'Hide upcoming tracks'))}
          </Reveal>
          <Reveal>
            {p.wallSuite === 'bravais' && (
              <>
                {selectOne('wallLook', cn('墙体构图', 'Wall composition'), [
                  ['solid', cn('实墙', 'Solid')],
                  ['partial', cn('留窗', 'Windows')],
                  ['clear', cn('通透', 'Clear')]
                ])}
                {check('wallFinite', cn('布拉维首页只排一轮', 'Finite Bravais home'))}
                <Reveal>
                  {p.wallLook === 'partial' && range('wallWindows', cn('每 12 格留窗数', 'Windows per 12 tiles'), 1, 6)}
                </Reveal>
                {check('wallStack', cn('堆叠边缘', 'Stack edges'))}
                {check('wallWide', cn('加宽信息缝', 'Wide strip'))}
                {check('wallTilt', cn('倾斜集合', 'Tilt collections'))}
                {selectOne('wallDirection', cn('信息缝方向', 'Strip direction'), [
                  ['auto', cn('自动', 'Auto')],
                  ['auto-reverse', cn('自动反向', 'Reverse auto')],
                  ['horizontal', cn('横向', 'Horizontal')],
                  ['vertical', cn('纵向', 'Vertical')]
                ])}
                {check('wallClear', cn('透明信息缝', 'Transparent strip'))}
                <Reveal>
                  {!p.wallClear && selectOne('wallStyle', cn('信息缝材质', 'Strip material'), [
                    ['paper', cn('纸张', 'Paper')],
                    ['white', cn('白纸', 'White')],
                    ['black', cn('黑纸', 'Black')],
                    ['frost', cn('磨砂', 'Frost')],
                    ['dots', cn('点阵', 'Dots')],
                    ['hatch', cn('斜线', 'Hatch')],
                    ['contour', cn('等高线', 'Contour')],
                    ['check', cn('方格', 'Check')]
                  ])}
                </Reveal>
                {check('wallLyrics', cn('歌词底景', 'Lyric backdrop'))}
                <Reveal>
                  {p.wallLyrics && check('wallBlur', cn('模糊歌词底景', 'Blur lyric backdrop'))}
                </Reveal>
              </>
            )}
          </Reveal>
          <Reveal>
            {(p.wallSuite === 'poster' || p.wallSuite === 'radio') && (
              <>
                {check('wallBadge', cn('仅当前曲显示徽标', 'Badge on current song only'))}
                {check('wallVignette', cn('墙体暗角', 'Wall vignette'))}
                {selectOne('wallTint', cn('海报着色', 'Poster tint'), [
                  ['accent', cn('主题色', 'Accent')],
                  ['base', cn('背景色', 'Surface')],
                  ['custom', cn('自选颜色', 'Custom')],
                  ['none', cn('原图', 'Original')]
                ])}
                <Reveal>
                  {p.wallTint === 'custom' && (
                    <ColorSetting
                      pref="wallColor"
                      title={cn('海报颜色', 'Poster color')}
                      en={en}
                      value={p.wallColor}
                      change={(wallColor) => set({ wallColor })}
                    />
                  )}
                </Reveal>
                <Reveal>
                  {p.wallTint !== 'none' && range('wallTintAmount', cn('着色强度 %', 'Tint strength %'), 0, 100)}
                </Reveal>
              </>
            )}
          </Reveal>
          {check('wallBleed', cn('紧密铺满', 'Full bleed'))}
          {check('wallSquare', cn('直角封面', 'Square corners'))}
          {range('wallMinSize', cn('边缘尺寸 %', 'Edge size %'), 65, 100)}
          {range('wallMinOpacity', cn('边缘不透明度 %', 'Edge opacity %'), 30, 100)}
          {check('wallShortcut', cn('封面选歌快捷键', 'Cover browser shortcut'))}
          <Reveal>
            {p.wallShortcut && (
              <>
                {selectOne(
                  'wallShortcutKey',
                  cn('快捷字母', 'Shortcut key'),
                  Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ', (key) => [key, key])
                )}
                {segmented('wallAction', cn('按键操作', 'Key action'), [
                  ['search', cn('筛选', 'Filter')],
                  ['commands', cn('命令面板', 'Commands')]
                ])}
              </>
            )}
          </Reveal>
          {segmented('wallGesture', cn('向左滑动', 'Swipe left'), [
            ['off', cn('关闭', 'Off')],
            ['search', cn('筛选', 'Filter')],
            ['commands', cn('命令', 'Commands')]
          ])}
        </>
      )
    },
    {
      title: cn('通知与提示', 'Notifications & hints'),
      keywords: '停留时间 通知 阅读 消息 气泡 提示 浮窗 tooltip notification toast',
      body: <>
        {segmented('noticeDuration', cn('通知停留时间', 'Notice duration'), [
          ['standard', cn('标准', 'Standard')], ['extended', cn('延长', 'Extended')]
        ])}
        {numberChoice(en, 'tooltipDelay', cn('鼠标首次悬停提示', 'Initial tooltip delay'), p.tooltipDelay,
          [200, 420, 800] as const, n => n + cn(' 毫秒', ' ms'), tooltipDelay => set({ tooltipDelay }))}
        <p className="pref-note">{cn('普通通知', 'Standard')} · {p.noticeDuration === 'extended' ? 7 : 3.5} s　
          {cn('长提醒', 'Long alerts')} · {p.noticeDuration === 'extended' ? 16 : 8} s</p>
      </>
    },
    {
      title: cn('侧栏与快捷入口', 'Sidebar & shortcuts'),
      keywords:
        '推荐 榜单 歌单 专辑 歌手 电台 MV 用户 导航 侧栏 稍后再听 速记簿 暂存 Sidebar shortcuts scratchpad listen later',
      body: (
        <>
          {check('showTabText', cn('显示侧栏文字', 'Show sidebar labels'))}
          {check('showMotto', cn('侧栏显示一言', 'Sidebar quotes'))}
          {segmented('scratchHandle', cn('稍后再听浮签', 'Listen later handle'), [
            ['off', cn('关闭', 'Off')],
            ['slim', cn('细线', 'Slim')],
            ['dot', cn('圆点', 'Dot')],
            ['shapes', cn('几何', 'Shapes')],
            ['badge', cn('计数', 'Count')]
          ])}
          <Reveal>
            {p.scratchHandle !== 'off' &&
              range('scratchPosition', cn('浮签位置 %', 'Handle position %'), 0, 100)}
          </Reveal>
          {check('annualTabEnabled', cn('听歌报告', 'Listening report'))}
          {check('recommendTabEnabled', cn('推荐', 'Discover'))}
          {check('rankTabEnabled', cn('榜单', 'Charts'))}
          {check('playlistTabEnabled', cn('歌单', 'Playlists'))}
          {check('albumTabEnabled', cn('专辑', 'Albums'))}
          {check('artistTabEnabled', cn('歌手', 'Artists'))}
          {check('radioTabEnabled', cn('电台', 'Radio'))}
          {check('mvTabEnabled', cn('MV', 'Music videos'))}
          {check('userTabEnabled', cn('用户', 'Users'))}
        </>
      )
    }
  ]
}
