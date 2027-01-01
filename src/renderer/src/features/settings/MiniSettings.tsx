import { Reveal } from '../../ui/Disclosure'
import { miniEdges, miniLimits, miniWidths } from '../../../../core/mini'
import { Icon, Segments, SegmentSetting } from '../../ui/Controls'
import { Slider } from '../../ui/Inputs'
import { SettingExplanation } from './SettingExplanation'
import type { SettingSection } from './SettingsPanel'
import './miniSettings.css'
import { numberChoice } from './numberChoice'
import { type Controls, IslandStripPreview, IslandSettings } from './IslandSettings'
import { MiniPreview, DockPreview } from './MiniPreview'

export function miniSections({ s, en, set, send, check, time, theme }: Controls): SettingSection[] {
  const cn = (zh: string, english: string) => (en ? english : zh)
  const p = s.prefs
  const docked = p.miniEdge !== 'free'
  const vertical = p.miniEdge === 'left' || p.miniEdge === 'right'
  const dockTitle = cn('停靠位置', 'Dock position')
  function source(key: 'miniCurrentRow' | 'miniCurrentExtra' | 'miniNextRow' | 'miniNextExtra', title: string) {
    const choices = [['text', cn('原文', 'Original')], ['sub', cn('翻译', 'Translation')], ['roman', cn('音译', 'Romaji')]]
    if (key.endsWith('Extra')) choices.unshift(['off', cn('关闭', 'Off')], ['auto', cn('自动', 'Auto')])
    return (
      <SettingExplanation pref={key} title={title} en={en}>
        <SegmentSetting title={title} value={p[key]} options={choices} change={value => set({ [key]: value })} />
      </SettingExplanation>
    )
  }
  const slider = (key: keyof typeof miniLimits, label: string, unit = '', step = 1) => {
    const [min, max] = miniLimits[key]
    const factor = key === 'miniPosition' ? 10 : 1
    return (
      <SettingExplanation pref={key} title={label} en={en}>
        <Slider
          label={label}
          min={min / factor}
          max={max / factor}
          value={p[key] / factor}
          step={step / factor}
          neutral={key === 'miniPosition' ? 50 : undefined}
          unit={unit}
          change={(value) => set({ [key]: Math.round(value * factor) })}
        />
      </SettingExplanation>
    )
  }
  return [
    {
      title: cn('窗口与显示', 'Window & display'),
      keywords:
        '迷你窗宽度 迷你窗口 歌词字号 置顶 预览 任务栏 透明 兼容显示 硬件加速 Mini player width size lyrics font pin always on top preview GPU compatibility',
      body: (
        <>
          <MiniPreview s={s} time={time} en={en} theme={theme} />
          <div className="mini-presets" role="group" aria-label={cn('预设宽度', 'Width presets')}>
            {miniWidths.map((width) => (
              <button
                key={width}
                aria-pressed={width === p.miniWidth}
                onClick={() => set({ miniWidth: width })}
              >
                {width} <span>px</span>
              </button>
            ))}
          </div>
          {slider('miniWidth', cn('窗口宽度', 'Window width'), ' px')}
          {check('miniTop', cn('窗口置顶', 'Always on top'))}
          {check('miniClickThrough', cn('锁定并穿透鼠标', 'Lock and click through'), !s.windowing?.tray && !p.miniClickThrough)}
          {s.windowing?.platform !== 'darwin' && check('miniSkipTaskbar', cn('隐藏迷你窗口任务栏图标', 'Hide mini taskbar icon'), !s.windowing?.tray && !p.miniSkipTaskbar)}
          <Reveal>
            {!s.windowing?.tray ? <p>{cn('托盘不可用，保留窗口入口和鼠标操作。', 'No tray available. The window stays accessible and clickable.')}</p>
              : p.miniClickThrough && <p>{cn('从托盘选择「解锁小窗」，或在命令面板中搜索「解锁迷你窗口」。', 'Choose Unlock mini in the tray or Unlock mini player in the command palette.')}</p>}
          </Reveal>
          {s.windowing?.platform === 'win32' && check('miniCompatibility', cn('迷你窗口兼容显示', 'Mini window compatibility mode'))}
          {check('miniLyric', cn('显示当前歌词', 'Show current lyrics'))}
          <Reveal>{p.miniLyric && <>
            {slider('miniLyricSize', cn('迷你歌词字号', 'Mini lyric size'), ' px')}
            {source('miniCurrentRow', cn('当前句', 'Current line'))}
            {source('miniCurrentExtra', cn('当前句副行', 'Current secondary'))}
            {check('miniNext', cn('闲置时显示下一句', 'Show upcoming line when idle'))}
            <Reveal>{p.miniNext && <>
              {source('miniNextRow', cn('下一句', 'Upcoming line'))}
              {source('miniNextExtra', cn('下一句副行', 'Upcoming secondary'))}
            </>}</Reveal>
            {check('miniTextShade', cn('闲置文字底衬', 'Idle text backing'))}
          </>}</Reveal>
          {check('miniExpandCover', cn('闲置时放大封面', 'Enlarge cover when idle'))}
        </>
      )
    },
    {
      title: cn('停靠与收起', 'Docking'),
      keywords:
        '迷你窗贴边收起 停靠位置 上下左右 居中 水平位置 垂直位置 延迟 边缘保留宽度 dock auto-hide edge position delay visible strip collapse',
      body: (
        <>
          <DockPreview p={p} en={en} />
          <SettingExplanation pref="miniEdge" title={dockTitle} en={en}>
            <div className="segment-setting mini-anchor">
              <span>{dockTitle}</span>
              <Segments
                label={dockTitle}
                items={
                  en ? ['Free', 'Top', 'Bottom', 'Left', 'Right'] : ['自由', '顶部', '底部', '左侧', '右侧']
                }
                value={miniEdges.findIndex((edge) => edge === p.miniEdge)}
                change={(index) =>
                  set({ miniEdge: miniEdges[index], miniPosition: docked ? p.miniPosition : 500 })
                }
              />
            </div>
          </SettingExplanation>
          <Reveal>
            {docked &&
              slider(
                'miniPosition',
                vertical ? cn('垂直位置', 'Vertical position') : cn('水平位置', 'Horizontal position'),
                '%'
              )}
          </Reveal>
          {check('miniHide', cn('贴边后自动收起', 'Auto-hide when docked'))}
          <Reveal>
            {p.miniHide && (
              <>
                {slider('miniHideDelay', cn('收起延迟', 'Hide delay'), ' ms', 50)}
                {slider('miniPeekSize', cn('边缘保留宽度', 'Visible strip'), ' px')}
              </>
            )}
          </Reveal>
        </>
      )
    },
    {
      title: cn('操作与队列', 'Interaction & queue'),
      keywords: '滚轮调音 音量 步长 播放队列 行数 恢复默认 mini volume wheel queue rows reset defaults',
      body: (
        <>
          {slider('miniVolumeStep', cn('滚轮音量步长', 'Volume per scroll'), '%')}
          {slider('miniQueueRows', cn('队列最多显示行数', 'Maximum queue rows'))}
          <p className="pref-note">
            {cn(
              '在播放条上滚动可调节音量，步长设为 0 即可关闭。单击封面或双击歌曲信息可返回主窗口。',
              'Scroll over the bar to adjust volume. Set the step to 0 to disable it. Click the cover or double-click track details to return to the main window.'
            )}
          </p>
        </>
      )
    },
    {
      title: cn('音乐岛', 'Music Island'),
      keywords: '找回 窗口不见了 重置位置 锁定位置 记住位置 remember lock reset position 任务栏 灵动岛 音乐卡片 专注模式 副屏 歌词 网易云音乐 QQ 音乐 联网匹配歌词 外部播放器 在线许可 系统媒体会话 Windows SMTC music island taskbar card focus lyrics display',
      body: (
        <>
          <p className="pref-note">
            {cn(
              '拖动封面或歌词移动，点歌词展开，拖动卡片顶部可独立放置。右键或按 Shift+F10 定位。Windows 上点卡片顶部的 LightMusic，可切换到其他播放器并设置歌词匹配。退出轻音后自动关闭。',
              'Drag the cover or lyrics to move. Click lyrics to expand. Drag the card header to place it separately. Right-click or press Shift+F10 for positions. On Windows, click LightMusic at the top of the card to choose a player and configure lyric matching. The island closes on quit.'
            )}
          </p>
          {s.windowing?.platform === 'win32' && <>
            <p className="pref-note" role="status">{cn('外部播放器联网匹配歌词', 'External lyric lookup')} · {
              s.islandOnline == null ? cn('尚未连接外部播放器', 'No external connection') :
                s.islandOnline ? cn('本次连接已允许', 'Allowed for this connection') : cn('未允许', 'Off')
            }<br />{cn('同一连接内切换播放器可能沿用许可，与本地歌词设置相互独立。', 'Switching players on this connection can keep permission. Local lyric preferences are separate.')}</p>
            {s.islandOnline && <button type="button" className="pill" onClick={() => send({ type: 'islandPosition', action: 'revokeOnline' })}>
              {cn('停止本次联网匹配', 'Stop online lookup')}
            </button>}
          </>}
          <IslandStripPreview s={s} en={en} time={time} />
          {check('islandWheelVolume', cn('音乐岛滚轮调音', 'Island wheel volume'), !p.miniVolumeStep)}
          {!p.miniVolumeStep && <p className="pref-note">{cn('滚轮音量步长为 0，两处滚轮调音均已停用。', 'Wheel step is zero. Both wheel controls are inactive.')}</p>}
          {numberChoice(en, 'islandFocusHideMs', cn('专注控件停留', 'Focus controls idle delay'), p.islandFocusHideMs,
            [0, 2400, 5000] as const, n => n ? n / 1000 + cn(' 秒', ' s') : cn('常显', 'Always visible'),
            islandFocusHideMs => set({ islandFocusHideMs }))}
          <IslandSettings s={s} send={send} set={set} en={en} />
          <button className="pill" aria-pressed={!!s.island} onClick={() => send({ type: 'island' })}>
            <Icon name="musicIsland" />
            {s.island ? cn('关闭音乐岛', 'Close Music Island') : cn('打开音乐岛', 'Open Music Island')}
          </button>
        </>
      )
    }
  ]
}
