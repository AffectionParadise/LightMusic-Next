import { version, devDependencies } from '../../../package.json'
import mark from '../../../resources/icon/brand/mark.svg?inline'
import {
  ArrowUpRight,
  BookOpen,
  Code2,
  MessageCircle,
  Scale,
  Heart,
  GitBranch,
  RefreshCw
} from 'lucide-react'
import './about.css'
import { useEffect, useState } from 'react'
import {
  scenes,
  advanced,
  motions,
  textures,
  textureNames,
  motionNames,
  scenePicture,
  recipes,
  recipe,
  pictureNames,
  designs,
  type Picture,
  type Scene
} from '../../shared/appearance'
import { Ambient } from './Ambient'
import { Slider, ClearField } from './Inputs'
import { sample } from './artwork'
import type { Shared } from './App'
import type { Track } from '../../shared/model'
import type { Theme } from '../../core/theme'
type Part = Pick<Shared, 's' | 'send' | 'set' | 'en'>
export function useCover(track: Track | undefined, on: boolean) {
  const [color, change] = useState('')
  useEffect(() => {
    change('')
    if (!on || !track?.cover) return
    let current = true
    void sample(track.cover)
      .then((art) => {
        if (current)
          change('#' + art.colors[0].map((n) => Math.round(n).toString(16).padStart(2, '0')).join(''))
      })
      .catch(() => {})
    return () => {
      current = false
    }
  }, [track?.cover, on])
  return color
}
export function Background({ s, set, en, send, theme, bins }: Part & { theme: Theme; bins: number[] }) {
  const [key, choose] = useState<Scene>('home'),
    [name, label] = useState('')
  const style = scenePicture(s, key)
  const isStatic = key === 'mini' || key === 'dialog'
  const textureLabel = (i: number) =>
    en
      ? [
          'Original',
          'Dominant',
          'Linear',
          'Radial',
          'Soft light',
          'Fluid',
          'Cloud',
          'Fractal',
          'Aurora',
          'Mesh',
          'Vinyl'
        ][i]
      : textureNames[i]
  const motionLabel = (i: number) =>
    en ? ['Still', 'Rotate', 'Breathe', 'Drift', 'Flow', 'Audio', 'Parallax'][i] : motionNames[i]
  const cn = (a: string, b: string) => (en ? b : a)
  function apply(value: Partial<Picture>) {
    send({ type: 'picture', key, value: { ...style, ...value } })
  }
  const range = (
    k:
      | 'hue'
      | 'shade'
      | 'blur'
      | 'saturation'
      | 'brightness'
      | 'contrast'
      | 'temperature'
      | 'vignette'
      | 'grain'
      | 'zoom'
      | 'speed'
      | 'strength'
      | 'fade'
      | 'fps',
    label: string,
    min: number,
    max: number
  ) => (
    <Slider
      label={label}
      value={style[k]}
      min={min}
      max={max}
      neutral={min < 0 ? 0 : ['brightness', 'saturation', 'speed'].includes(k) ? 100 : undefined}
      change={(n) => apply({ [k]: n })}
    />
  )
  return (
    <>
      <label>
        {cn('跟随系统明暗', 'Follow system theme')}
        <input
          type="checkbox"
          checked={s.prefs.followOS}
          onChange={() => set({ followOS: !s.prefs.followOS })}
        />
      </label>
      <label>
        {cn('从封面选取强调色', 'Accent from cover')}
        <input
          type="checkbox"
          checked={s.prefs.coverAccent}
          onChange={() => set({ coverAccent: !s.prefs.coverAccent })}
        />
      </label>
      <label>
        {cn('系统背景材质', 'Window material')}
        <select value={s.prefs.material} onChange={(e) => set({ material: e.target.value })}>
          <option value="none">{cn('关闭', 'Off')}</option>
          <option value="mica">Mica</option>
          <option value="acrylic">Acrylic</option>
        </select>
      </label>
      {s.prefs.material !== 'none' && !s.materialActive && (
        <p>{cn('当前环境不支持，使用应用背景', 'Unavailable on this system. Using app background.')}</p>
      )}
      {s.prefs.material !== 'none' && (
        <>
          <Slider
            label={cn('材质底色浓度', 'Material tint')}
            min={0}
            max={80}
            step={0.1}
            unit="%"
            neutral={12.5}
            value={s.prefs.glassTint / 10}
            change={(value) => set({ glassTint: Math.round(value * 10) })}
          />
          <div className="material-sample" title={cn('主题底色叠加示意', 'Theme tint preview')} />
          <div className="material-note">
            <small>
              {cn(
                '上方为底色叠加示意。数值越高，主题底色越浓。模糊由系统控制。',
                'Preview of the theme tint. Higher values deepen the tint. Windows controls blur.'
              )}
            </small>
            <button disabled={s.prefs.glassTint === 125} onClick={() => set({ glassTint: 125 })}>
              {cn('恢复默认', 'Reset')}
            </button>
          </div>
        </>
      )}
      <label>
        {cn('播放底栏遮罩', 'Player bar tint')}
        <select value={s.prefs.barGlass} onChange={(e) => set({ barGlass: +e.target.value })}>
          <option value={0}>{cn('轻透', 'Light')}</option>
          <option value={1}>{cn('均衡', 'Balanced')}</option>
          <option value={2}>{cn('浓郁', 'Dense')}</option>
        </select>
      </label>
      <label>
        {cn('背景可读性保护', 'Background contrast protection')}
        <input
          type="checkbox"
          checked={s.prefs.readable}
          onChange={(e) => set({ readable: e.target.checked })}
        />
      </label>
      <label>
        {cn('频谱配色', 'Spectrum colors')}
        <select value={s.prefs.spectrumColor} onChange={(e) => set({ spectrumColor: e.target.value })}>
          <option value="follow">{cn('跟随强调色设置', 'Follow accent settings')}</option>
          <option value="theme">{cn('主题', 'Theme')}</option>
          <option value="cover">{cn('封面取色', 'From cover')}</option>
          <option value="gradient">{cn('渐变', 'Gradient')}</option>
          <option value="mono">{cn('单色', 'Monochrome')}</option>
        </select>
      </label>
      <label>
        {cn('Folia 歌词配色', 'Folia lyric colors')}
        <select value={s.prefs.foliaColor} onChange={(e) => set({ foliaColor: e.target.value })}>
          <option value="original">{cn('原版', 'Original')}</option>
          <option value="theme">{cn('主题', 'Theme')}</option>
          <option value="cover">{cn('封面取色', 'From cover')}</option>
        </select>
      </label>
      <h3>{cn('背景编辑器', 'Background editor')}</h3>
      <label>
        {cn('应用到', 'Scene')}
        <select value={key} onChange={(e) => choose(e.target.value as Scene)}>
          {scenes.map((id, i) => (
            <option key={id} value={id}>
              {
                (en
                  ? ['Home', 'Playback', 'Folia', 'Dialogs', 'Mini player']
                  : ['主界面', '普通播放页', 'Folia', '对话框', '迷你模式'])[i]
              }
            </option>
          ))}
        </select>
      </label>
      <div className="picture-preview">
        <Ambient s={s} theme={theme} scene={key} preview bins={bins} />
        <span>{cn('实时预览', 'Live preview')}</span>
        <strong>{textureLabel(textures.indexOf(style.texture))}</strong>
        <small>{motionLabel(isStatic || s.prefs.reduce ? 0 : motions.indexOf(style.motion))}</small>
      </div>
      <div className="picture-recipes" aria-label={cn('背景预设', 'Presets')}>
        {recipes.map(([zh, english], i) => {
          const preset = recipe(style, i)
          return (
            <button
              key={zh}
              className={'preset-' + i}
              aria-pressed={Object.entries(preset).every(([k, v]) => style[k as keyof Picture] === v)}
              onClick={() => apply(preset)}
            >
              {cn(zh, english)}
            </button>
          )
        })}
      </div>
      <label>
        {cn('背景来源', 'Source')}
        <select value={style.source} onChange={(e) => apply({ source: e.target.value })}>
          {['theme', 'solid', 'cover', 'gradient', 'custom'].map((x, i) => (
            <option key={x} value={x} disabled={x === 'custom' && !s.wallpaper && !style.image}>
              {en
                ? ['Theme', 'Color', 'Album cover', 'Theme gradient', 'Local image'][i]
                : ['主题图片', '颜色', '当前封面', '主题渐变', '本地图片'][i]}
            </option>
          ))}
        </select>
      </label>
      {style.source === 'solid' && (
        <label>
          {cn('选择颜色', 'Pick color')}
          <input type="color" value={style.color} onChange={(e) => apply({ color: e.target.value })} />
        </label>
      )}
      <button className="pill" onClick={() => send({ type: 'wallpaper', id: key })}>
        {cn('从电脑选择图片', 'Choose a local picture')}
      </button>
      <label>
        {cn('渲染样式', 'Texture')}
        <select
          value={style.texture}
          onChange={(e) => apply({ texture: e.target.value as typeof style.texture })}
        >
          {textures.map((k, i) => (
            <option value={k} key={k}>
              {textureLabel(i)}
            </option>
          ))}
        </select>
      </label>
      {!isStatic && (
        <label>
          {cn('运动方式', 'Motion')}
          <select
            value={style.motion}
            onChange={(e) => apply({ motion: e.target.value as Picture['motion'] })}
          >
            {motions.map((k, i) => (
              <option key={k} value={k}>
                {motionLabel(i)}
              </option>
            ))}
          </select>
        </label>
      )}
      {s.materialActive ? (
        <p>{cn('系统材质已启用，关闭后显示背景。', 'Turn off window material to show this background.')}</p>
      ) : isStatic ? (
        <p>{cn('此场景只使用静态画面。', 'This scene uses a still frame.')}</p>
      ) : s.prefs.reduce ? (
        <p>{cn('减少动画已开启。', 'Reduced motion is enabled.')}</p>
      ) : null}
      <label>
        {cn('自动调整对比度', 'Adaptive contrast')}
        <input
          type="checkbox"
          disabled={!s.prefs.readable}
          checked={s.prefs.readable && style.adaptive}
          onChange={(e) => apply({ adaptive: e.target.checked })}
        />
      </label>
      {range('blur', cn('模糊', 'Blur'), 0, 100)}
      {range('shade', cn('遮罩', 'Shade'), 0, 95)}
      <details className="picture-settings">
        <summary>{cn('色彩与质感', 'Color and finish')}</summary>
        {range('saturation', cn('饱和度', 'Saturation'), 0, 200)}
        {range('hue', cn('色相', 'Hue'), 0, 360)}
        {range('brightness', cn('亮度', 'Brightness'), 0, 200)}
        {range('contrast', cn('对比度', 'Contrast'), -100, 100)}
        {range('temperature', cn('色温', 'Temperature'), -100, 100)}
        {range('vignette', cn('暗角', 'Vignette'), 0, 100)}
        {range('grain', cn('颗粒', 'Grain'), 0, 20)}
        {range('zoom', cn('缩放', 'Zoom'), 100, 150)}
      </details>
      {!isStatic && (
        <details className="picture-settings">
          <summary>{cn('动画与节能', 'Motion and performance')}</summary>
          {range('speed', cn('动画速度', 'Speed'), 10, 200)}
          {range('strength', cn('动态强度', 'Strength'), 0, 100)}
          {range('fade', cn('过渡时长（毫秒）', 'Fade (ms)'), 0, 2000)}
          {range('fps', cn('帧率上限', 'Frame rate limit'), 10, 60)}
        </details>
      )}
      <details className="picture-settings">
        <summary>{cn('经典预设', 'Classic presets')}</summary>
        <div className="theme-tools">
          {designs.map((d, i) => (
            <button key={i} onClick={() => apply({ ...advanced, ...d })}>
              {pictureNames[en ? 1 : 0][i]}
            </button>
          ))}
        </div>
      </details>
      <div className="row">
        <ClearField
          className="pattern"
          clearLabel={cn('清除预设名称', 'Clear preset name')}
          maxLength={40}
          placeholder={cn('预设名称', 'Name')}
          value={name}
          change={label}
        />
        <button
          className="pill"
          disabled={!name.trim()}
          onClick={() => {
            send({ type: 'picture', key, value: style, name: name.trim() })
            label('')
          }}
        >
          {cn('保存预设', 'Save')}
        </button>
      </div>
      {s.designs.map((d) => (
        <div className="row" key={d.name}>
          <button className="link" onClick={() => send({ type: 'picture', key, value: d.value })}>
            {d.name}
          </button>
          <button className="pill" onClick={() => send({ type: 'picture', key, name: d.name })}>
            ×
          </button>
        </div>
      ))}
      <button className="pill" onClick={() => send({ type: 'picture', key })}>
        {key === 'home' ? cn('恢复默认', 'Reset') : cn('继承主界面', 'Use home settings')}
      </button>
    </>
  )
}
export function About({ s, send, en }: Part) {
  const tr = (zh: string, english: string) => (en ? english : zh)
  const links = [
    ['guide', BookOpen, tr('使用指南', 'User guide')],
    ['project', Code2, tr('项目源码', 'Source code')],
    ['issues', MessageCircle, tr('反馈问题', 'Report an issue')],
    ['java', GitBranch, tr('Java 原版', 'Java edition')],
    ['license', Scale, tr('开源协议', 'License')],
    ['notices', Heart, tr('第三方致谢', 'Credits')]
  ] as const
  return (
    <section className="about-music">
      <div className="about-heading">
        <img src={mark} alt="" />
        <div>
          <strong>
            LightMusic <span>Next</span>
          </strong>
          <p>
            v{version} · Electron {devDependencies.electron}
          </p>
        </div>
        <button className="pill" onClick={() => send({ type: 'updates' })}>
          <RefreshCw size={15} />
          {tr('检查更新', 'Check for updates')}
        </button>
      </div>
      {s.updateMessage && <p role="status">{s.updateMessage}</p>}
      <p>
        {tr(
          '轻音是一款桌面音乐播放器，延续 Java 版的本地曲库、多音源搜索和逐字歌词体验。',
          'A desktop music player that brings the local library, multi-source search and synchronized lyrics of LightMusic for Java to Electron.'
        )}
      </p>
      <div className="about-links">
        {links.map(([target, Icon, label]) => (
          <button key={target} onClick={() => send({ type: 'aboutLink', target })}>
            <Icon size={18} />
            {label}
            <ArrowUpRight size={14} />
          </button>
        ))}
      </div>
      <div className="about-credits">
        <strong>LightMusic contributors · AGPL-3.0-only</strong>
        <p>
          {tr(
            '感谢 Java 版及社区贡献者提供图标、主题和歌词设计。Folia 提供歌词动效，GStreamer 参与本地媒体解码。',
            'Thanks to the Java edition and community for the icons, themes and lyric design. Folia powers lyric scenes and GStreamer helps decode local media.'
          )}
        </p>
        <p>
          {tr(
            '音乐、歌词与封面的权利归各自权利人所有。请仅使用获授权的内容。',
            'Music, lyrics and artwork belong to their respective owners. Only use content you are authorized to access.'
          )}
        </p>
      </div>
    </section>
  )
}
