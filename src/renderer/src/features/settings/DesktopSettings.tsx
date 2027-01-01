import { BusyIcon } from '../../ui/BusyIcon'
import fallback from '../../../../../resources/icon/brand/cover.svg'
import type { CSSProperties, ReactNode } from 'react'
import {
  Check,
  Monitor,
  Wallpaper,
  Music2,
  ScanLine
} from 'lucide-react'
import { displayKey, requestedZoom, zoomSteps } from '../../../../shared/desktop'
import { active, type Prefs } from '../../../../shared/model'
import type { Shared } from '../../lib/appContract'
import { Icon } from '../../ui/Controls'
import { NavigationRow } from '../../ui/NavigationRow'
import { Reveal } from '../../ui/Disclosure'
import type { SettingSection } from './SettingsPanel'
import { SettingExplanation, SettingRow } from './SettingExplanation'
import './desktopSettings.css'

type SharedProps = Pick<Shared, 's' | 'set' | 'en' | 'send'>
type Controls = SharedProps & {
  check: (key: keyof Prefs, title: string) => ReactNode
  segmented: (key: keyof Prefs, title: string, options: string[][]) => ReactNode
  range: (key: keyof Prefs, title: string, min: number, max: number) => ReactNode
  lyrics: () => void
}
function Zoom({ s, set, send, en }: SharedProps) {
  const p = s.prefs,
    zoom = requestedZoom(p),
    actual = s.windowing?.zoom ?? zoom
  const modifier = s.windowing?.platform === 'darwin' ? '⌘' : 'Ctrl'
  const labels = en ? ['Zoom out', 'Zoom in', 'Actual size'] : ['缩小界面', '放大界面', '恢复原始大小']
  return (
    <>
      <div className="desk-scale">
        <div className="desk-window-sample" aria-hidden>
          <div
            style={{ transform: 'scale(' + (0.7 + actual * 0.003) + ')' }}
            data-leading={
              p.titlebarSide === 'left' || (s.windowing?.platform === 'darwin' && p.nativeMacTrafficLights)
            }
          >
            <i />
            <i />
            <i />
            <em />
            <span>
              <Music2 />
            </span>
            <b />
            <b />
          </div>
        </div>
        <div className="desk-zoom">
          <span>{en ? 'Effective scale' : '实际缩放'}</span>
          <strong aria-live="polite">{actual}%</strong>
          <div>
            {([-1, 1, 0] as const).map((v, i) => {
              const icon = (['zoomOut', 'zoomIn', 'zoomReset'] as const)[i]
              const hint = labels[i] + ' · ' + modifier + ' ' + ['−', '+', '0'][i]
              return (
                <button
                  key={v}
                  type="button"
                  aria-label={labels[i]}
                  data-tip={hint}
                  disabled={v === 0 ? zoom === 100 : v < 0 ? zoom === 50 : zoom === 150}
                  onClick={() => send({ type: 'uiZoom', direction: v })}
                >
                  <Icon name={icon} size={16} />
                </button>
              )
            })}
          </div>
        </div>
      </div>
      <div className="desk-steps" role="group" aria-label={en ? 'Zoom presets' : '缩放档位'}>
        {zoomSteps.map((v) => (
          <button
            type="button"
            key={v}
            aria-pressed={zoom === v}
            onClick={() =>
              set(v === 100 ? { uiZoomEnabled: false } : { uiZoomEnabled: true, uiZoomStep: v })
            }
          >
            {v}%
          </button>
        ))}
      </div>
      <p className="pref-note" role="status">
        {actual < zoom
          ? en
            ? 'Enlarge the window to use ' + zoom + '%.'
            : '拉大窗口后将恢复到 ' + zoom + '%。'
          : (en ? 'Zoom in, out or reset with ' : '放大、缩小或还原可用 ') + modifier + ' + / − / 0'}
      </p>
    </>
  )
}
function Displays({ s, en, set }: SharedProps) {
  const list = s.windowing?.displays ?? []
  if (!list.length) return <p><BusyIcon />{en ? 'Reading display layout…' : '正在读取屏幕布局…'}</p>
  const left = Math.min(...list.map((d) => d.bounds.x)),
    top = Math.min(...list.map((d) => d.bounds.y))
  const width = Math.max(...list.map(({ bounds: b }) => b.x + b.width)) - left
  const height = Math.max(...list.map(({ bounds: b }) => b.y + b.height)) - top
  const p = s.prefs,
    auto = p.wallpaperDisplay === 'auto'
  const select = (key: string) => set({ wallpaperDisplay: key })
  const name = (i: number) => list[i].label || (en ? 'Display ' : '显示器 ') + (i + 1)
  return (
    <>
      <div className="desk-map">
        <div
          style={{
            aspectRatio: width + '/' + height,
            maxWidth: Math.min(900, Math.round((144 * width) / height)) + 'px'
          }}
        >
          {list.map((d, i) => {
            const b = d.bounds,
              key = displayKey(d)
            return (
              <button
                key={key}
                data-tip={name(i)}
                aria-label={(en ? 'Use ' : '使用 ') + name(i)}
                aria-pressed={key === s.windowing?.selected}
                onClick={() => select(key)}
                style={{
                  left: ((b.x - left) / width) * 100 + '%',
                  top: ((b.y - top) / height) * 100 + '%',
                  width: (b.width / width) * 100 + '%',
                  height: (b.height / height) * 100 + '%'
                }}
              >
                <span>{i + 1}</span>
              </button>
            )
          })}
        </div>
      </div>
      <div className="desk-screens">
        <button aria-pressed={auto} onClick={() => select('auto')}>
          <ScanLine />
          <span>
            {en ? 'Automatic' : '自动选择'}
            <small>
              {s.windowing?.platform === 'win32'
                ? en
                  ? 'Follow main window'
                  : '跟随主窗口所在屏幕'
                : en
                  ? 'Use primary display'
                  : '使用主屏幕'}
            </small>
          </span>
          {auto && <Check />}
        </button>
        {list.map((d, i) => {
          const key = displayKey(d),
            selected = !auto && !s.windowing?.fallback && key === s.windowing?.selected
          return (
            <button key={key} aria-pressed={selected} onClick={() => select(key)}>
              <Monitor />
              <span>
                {i + 1} · {name(i)}
                <small>
                  {d.primary && (en ? 'Primary · ' : '主屏幕 · ')}
                  {Math.round(d.bounds.width * d.scale)} × {Math.round(d.bounds.height * d.scale)} ·{' '}
                  {Math.round(d.scale * 100)}%
                </small>
              </span>
              {selected && <Check />}
            </button>
          )
        })}
      </div>
      <Reveal>
        {s.windowing?.fallback && (
          <p role="status">
            {en
              ? 'Selected display is disconnected. Using Auto until it returns.'
              : '所选显示器已断开，暂时使用自动选择，接回后恢复。'}
          </p>
        )}
      </Reveal>
    </>
  )
}
function WallpaperPreview({ s, en }: SharedProps) {
  const song = active(s)
  const p = s.prefs
  const state = s.windowing?.wallpaper ?? 'off'
  const status = {
    active: en ? 'Running' : '运行中',
    off: en ? 'Off' : '未开启',
    starting: en ? 'Connecting to desktop…' : '正在连接桌面…',
    hidden: en ? 'Hidden while paused' : '暂停时已隐藏',
    unsupported: en ? 'Unavailable' : '当前环境不支持',
    error: en ? 'Could not attach' : '连接失败'
  }[state]
  return (
    <>
      <div className="desk-poster" style={{ '--shade': p.wallpaperShade / 100 } as CSSProperties}>
        <img
          src={song?.cover || fallback}
          alt=""
          onError={(e) => {
            if (!e.currentTarget.src.endsWith(fallback)) e.currentTarget.src = fallback
          }}
        />
        <div>
          <span>
            <Wallpaper size={15} />
            {p.wallpaperStyle === 'cover'
              ? en
                ? 'Cover'
                : '歌曲封面'
              : p.wallpaperStyle === 'follow' && p.style !== 'normal'
                ? 'Folia · ' + p.style
                : en
                  ? 'Lyrics'
                  : '同步歌词'}
          </span>
          <strong>{song?.title || 'LightMusic'}</strong>
          <small>{song?.artist || (en ? 'Music on your desktop' : '让音乐铺满桌面')}</small>
        </div>
      </div>
      <div className="desk-state" role="status" data-on={state === 'active'}>
        {state === 'starting' ? <BusyIcon inline={false} /> : <span />}
        {status}
      </div>
      <Reveal>
        {state === 'error' && (
          <p role="alert">
            {en
              ? 'Check the desktop shell and display, then try again. The original desktop is intact.'
              : '未找到可用桌面层，请确认系统桌面和显示器正常后重试。原桌面已保留。'}
          </p>
        )}
      </Reveal>
      <Reveal>
        {state === 'unsupported' && (
          <p>
            {en
              ? 'Live wallpaper requires Windows, macOS or an X11 desktop. Floating lyrics are independent.'
              : '动态壁纸需要 Windows、macOS 或 X11 桌面。悬浮桌面歌词可独立使用。'}
          </p>
        )}
      </Reveal>
    </>
  )
}
export function desktopSections(props: Controls): SettingSection[] {
  const { s, send, set, en, check, range, segmented, lyrics } = props
  const cn = (a: string, b: string) => (en ? b : a)
  const mac = s.windowing?.platform === 'darwin',
    noTray = s.windowing?.tray === false
  return [
    {
      title: cn('界面缩放', 'Interface scale'),
      keywords: '界面缩放 比例 大小 DPI zoom scale Ctrl 100%',
      body: (
        <>
          <Zoom {...props} />
          {check('uiZoomEnabled', cn('使用自定义缩放', 'Use custom scale'))}
          <SettingExplanation
            en={en}
            title={cn('记住的比例', 'Saved preset')}
            pref="uiZoomStep"
            action={<b>{s.prefs.uiZoomStep}%</b>}
          />
        </>
      )
    },
    {
      title: cn('窗口与托盘', 'Window & tray'),
      keywords: '系统托盘 最小化 关闭 退出 询问 迷你 隐藏图标 主窗口 圆角 直角 兼容 taskbar minimize close tray quit ask corners compatibility',
      body: (
        <>
          {segmented('close', cn('关闭主窗口', 'On close'), [
            ['ask', cn('询问', 'Ask')],
            ['hide', cn('托盘', 'Tray')],
            ['mini', cn('迷你模式', 'Mini player')],
            ['exit', cn('退出', 'Quit')]
          ])}
          <Reveal>
            {s.prefs.close === 'ask' && (
              <p className="desk-hint desk-close-hint">
                {cn(
                  '关闭时可以选择退出、收到托盘或切换到迷你模式，也可以记住选择。',
                  'Choose Quit, Tray or Mini player when closing. You can remember your choice.'
                )}
              </p>
            )}
          </Reveal>
          <SettingRow pref="mainTop" title={cn('主窗口置顶','Pin main window')} en={en}>
            <input type="checkbox" disabled={s.windowing?.wayland}
              checked={!s.windowing?.wayland && s.prefs.mainTop}
              onChange={e=>set({mainTop:e.target.checked})}/>
          </SettingRow>
          <Reveal>{s.windowing?.wayland && <p className="help">
            {cn('原生 Wayland 下请使用窗口管理器的置顶操作。','Use the window manager to keep a window on top on native Wayland.')}
          </p>}</Reveal>
          <SettingRow pref="minimizeToTray" title={cn('最小化到托盘', 'Minimize to tray')} en={en}>
            <input
              type="checkbox"
              disabled={noTray || (!mac && s.prefs.hideTaskbarIcon)}
              checked={!noTray && (s.prefs.minimizeToTray || (!mac && s.prefs.hideTaskbarIcon))}
              onChange={(e) => set({ minimizeToTray: e.target.checked })}
            />
          </SettingRow>
          {!mac && (
            <SettingRow pref="hideTaskbarIcon" title={cn('隐藏任务栏图标', 'Hide taskbar icon')} en={en}>
              <input
                type="checkbox"
                disabled={noTray}
                checked={!noTray && s.prefs.hideTaskbarIcon}
                onChange={(e) => set({ hideTaskbarIcon: e.target.checked })}
              />
            </SettingRow>
          )}
          <Reveal>
            {(noTray || (!mac && s.prefs.hideTaskbarIcon)) && (
              <p className="desk-hint">
                {noTray
                  ? cn('托盘不可用，保留窗口入口。', 'Tray unavailable. Window access is preserved.')
                  : cn(
                      '最小化将自动收进托盘。双击托盘图标或选择「打开 LightMusic」返回。',
                      'Minimizing now hides the window. Double-click the tray icon or choose Open LightMusic to return.'
                    )}
              </p>
            )}
          </Reveal>
          {s.windowing?.platform === 'win32' &&
            check('mainCornerCompatibility', cn('主窗口圆角兼容模式', 'Main window corner compatibility'))}
          <NavigationRow
            icon="desktop"
            label={cn('桌面歌词样式与位置', 'Desktop lyrics style & position')}
            onClick={lyrics}
          />
        </>
      )
    },
    {
      title: cn('系统媒体控制', 'System media controls'),
      keywords: 'SMTC Windows 原生 系统媒体控制 封面 隐私 媒体键 Chromium artwork media keys privacy',
      body: (
        <>
          {s.windowing?.platform === 'win32' && <>
            {check('nativeSmtc', cn('使用 Windows 原生媒体控制', 'Use native Windows controls'))}
            <p className="desk-hint" role="status">
              {s.mediaBackend === 'native' ? cn('当前使用 Windows 原生媒体控制', 'Windows media session active')
                : s.mediaBackend === 'starting' ? cn('正在登记媒体会话…', 'Starting media session…')
                : s.mediaBackend === 'failed' ? s.prefs.nativeSmtc
                  ? cn('本次登记失败，当前使用 Chromium。重启后重试原生媒体控制。', 'Registration failed. Using Chromium. Restart to retry native media controls.')
                  : cn('原生会话不可用，已回退到 Chromium。重启后恢复系统媒体键。', 'Native session unavailable. Using Chromium. Restart to restore media keys.')
                : cn('当前使用 Chromium 媒体控制', 'Chromium media session active')}
              {s.smtcSaveFailed ? cn(' · 无法保存启动设置', ' · Could not save startup setting')
                : s.startupSmtc !== s.prefs.nativeSmtc && s.mediaBackend !== 'failed' && cn(' · 重启后生效', ' · Restart required')}
            </p>
          </>}
          {check('privateControls', cn('隐藏系统媒体信息', 'Hide system metadata'))}
          {segmented('systemMediaCover', cn('媒体卡片封面', 'System artwork'), [
            ['off', cn('关闭', 'Off')], ['300', '300'], ['512', '512'], ['1024', '1024'], ['original', cn('原图', 'Original')]
          ])}
          <Reveal>{s.prefs.privateControls && <p className="desk-hint">
            {cn('已隐藏系统媒体卡片的曲目信息、封面与进度。关闭后恢复所选封面规格。', 'Metadata, artwork and position are hidden. Turn off to restore the chosen artwork size.')}
          </p>}</Reveal>
        </>
      )
    },
    {
      title: cn('标题栏', 'Title bar'),
      keywords: '左右侧 窗口按钮 全屏 红绿灯 macOS fullscreen titlebar traffic lights',
      body: (
        <>
          {mac && check('nativeMacTrafficLights', cn('使用 macOS 窗口按钮', 'Use macOS traffic lights'))}
          <Reveal>
            {(!mac || !s.prefs.nativeMacTrafficLights) &&
              segmented('titlebarSide', cn('窗口按钮位置', 'Window controls'), [
                ['left', cn('左侧', 'Left')],
                ['right', cn('右侧', 'Right')]
              ])}
          </Reveal>
          {check('hideFullscreenButton', cn('隐藏全屏按钮', 'Hide fullscreen button'))}
          {mac && check('nativeMacFullscreen', cn('使用系统原生全屏', 'Native macOS fullscreen'))}
        </>
      )
    },
    {
      title: cn('动态壁纸', 'Live wallpaper'),
      keywords: 'Folia 桌面模式 动态壁纸 暂停 变暗 遮罩 封面 wallpaper idle dim dock',
      body: (
        <>
          <WallpaperPreview {...props} />
          <SettingRow pref="wallpaperMode" title={cn('开启动态壁纸', 'Enable live wallpaper')} en={en}>
            <input
              type="checkbox"
              checked={s.wallpaperEnabled}
              disabled={s.windowing?.wallpaper === 'unsupported'}
              onChange={() => send({ type: 'wallpaperMode' })}
            />
          </SettingRow>
          {segmented('wallpaperStyle', cn('壁纸内容', 'Content'), [
            ['follow', cn('跟随播放页', 'Follow player')],
            ['lyrics', cn('同步歌词', 'Lyrics')],
            ['cover', cn('歌曲封面', 'Cover')]
          ])}
          {segmented('wallpaperIdle', cn('暂停时', 'When paused'), [
            ['keep', cn('保持', 'Keep')],
            ['dim', cn('淡化', 'Dim')],
            ['hide', cn('隐藏', 'Hide')]
          ])}
          {range('wallpaperShade', cn('壁纸遮罩强度', 'Wallpaper shading'), 0, 85)}
          {mac &&
            check(
              'wallpaperMacDock',
              cn('壁纸显示时隐藏轻音 Dock 图标', 'Hide app Dock icon while active')
            )}
        </>
      )
    },
    {
      title: cn('壁纸显示器', 'Wallpaper display'),
      keywords: '显示器 屏幕 多屏 主屏 目标 自动 窗口 显示区域 display monitor screen',
      body: (
        <>
          <SettingExplanation pref="wallpaperDisplay" en={en} title={cn('目标屏幕', 'Target display')} />
          <Displays {...props} />
        </>
      )
    }
  ]
}
