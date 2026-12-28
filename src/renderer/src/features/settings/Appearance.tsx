import { UpdateStatus } from '../../ui/UpdateStatus'
import { UpdateOptions } from './UpdateOptions'
import { DonationDialog } from './DonationDialog'
import { Contributors } from './Contributors'
import { useMotion } from '../../lib/useMotion'
import { Reveal } from '../../ui/Disclosure'
import { helpTip } from './settingHelp'
import { ChoiceSetting, ColorSetting, SettingExplanation, SettingRow } from './SettingExplanation'
import { version, devDependencies } from '../../../../../package.json'
import appLogo from '../../../../../resources/logo.png'
import {
  Check,
  ArrowUpRight,
  BookOpen,
  Code2,
  MessageCircle,
  Scale,
  Heart,
  GitBranch,
  Layers
} from 'lucide-react'
import './about.css'
import { useEffect, useRef, useState } from 'react'
import {
  barStyles,
  type BarStyle,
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
} from '../../../../shared/appearance'
import { Ambient } from '../../ui/Ambient'
import { VideoBackdropSettings } from './VideoBackdropSettings'
import { materialChoices } from './materialChoices'
import { Icon as ActionIcon, SegmentSetting } from '../../ui/Controls'
import { Slider, ClearField } from '../../ui/Inputs'
import { sample } from '../../lib/artwork'
import { brightness } from '../../../../core/palette'
import type { Shared } from '../../lib/appContract'
import { defaults, type Track } from '../../../../shared/model'
import { materialTint, materialTransparency } from '../../../../shared/windowOptions'
import type { Theme } from '../../../../core/theme'
type Part = Pick<Shared, 's' | 'send' | 'set' | 'en'>
export function useCover(track: Track | undefined, on: boolean) {
  const [color, change] = useState<{src:string;value:string}>()
  useEffect(() => {
    if (!on || !track?.cover) return
    const src=track.cover
    let current = true
    void sample(track.cover)
      .then((art) => {
        if (current)
          change({src,value:'#' + art.colors[0].map((n) => Math.round(n).toString(16).padStart(2, '0')).join('')})
      })
      .catch(() => {})
    return () => {
      current = false
    }
  }, [track?.cover, on])
  return on && color && track?.cover===color.src ? color.value : ''
}
export function useAutoLight(src: string) {
  const [light, change] = useState<boolean>()
  useEffect(() => {
    if (!src) {
      change(undefined)
      return
    }
    let current = true
    void sample(src)
      .then(({ image }) => {
        if (!current || !image) return
        const canvas = document.createElement('canvas')
        canvas.width = canvas.height = 16
        const ctx = canvas.getContext('2d')
        if (!ctx) return
        ctx.drawImage(image, 0, 0, 16, 16)
        const pixels = ctx.getImageData(0, 0, 16, 16).data
        let total = 0
        for (let i = 0; i < pixels.length; i += 4) {
          total += brightness(
            '#' + ((pixels[i] << 16) | (pixels[i + 1] << 8) | pixels[i + 2]).toString(16).padStart(6, '0')
          )
        }
        const mean = total / 256
        if (mean < 0.27 || mean > 0.39) change(mean > 0.39)
      })
      .catch(() => {
        if (current) change(undefined)
      })
    return () => {
      current = false
    }
  }, [src])
  return src ? light : undefined
}

export function paletteFields(en: boolean) {
  const cn = (zh: string, english: string) => (en ? english : zh)
  return {
    appearanceMode: cn('明暗模式', 'Light & dark mode'),
    coverAccent: cn('配色来源', 'Color source'),
    material: cn('系统背景材质', 'Window material'),
    glassTint: cn('材质通透度', 'Material transparency'),
    barStyle: cn('播放底栏背景', 'Player bar background'),
    barGlass: cn('播放底栏遮罩', 'Player bar tint'),
    readable: cn('背景可读性保护', 'Background contrast protection'),
    spectrumColor: cn('频谱配色', 'Spectrum colors'),
    foliaColor: cn('Folia 歌词配色', 'Folia lyric colors')
  }
}

export function PaletteSettings({ s, set, en }: Part) {
  const cn = (zh: string, english: string) => (en ? english : zh)
  const fields = paletteFields(en)
  const transparency = useRef<HTMLInputElement>(null)
  const materialHint = s.prefs.material !== 'none'
    ? cn('向右透出更多材质，向左加深主题底色。', 'Slide right for more material or left for more theme color.')
    : s.prefs.playerMaterial === 'acrylic'
      ? cn('当前仅用于播放页的原生模糊。', 'Applies to native player blur only.')
      : cn('可预先调节，开启系统材质或播放页原生模糊后生效。', 'Saved for when you enable a window material or native player blur.')
  const finishes: Record<BarStyle, string> = {
    frosted: cn('磨砂玻璃', 'Frosted'),
    liquid: cn('液态玻璃', 'Liquid glass'),
    aurora: cn('极光渐变', 'Aurora'),
    solid: cn('纯色', 'Solid')
  }
  return (
    <>
      <ChoiceSetting
        pref="appearanceMode"
        title={fields.appearanceMode}
        en={en}
        value={s.prefs.followOS ? 'system' : s.prefs.appearanceMode}
        options={
          [
            ['theme', cn('跟随主题', 'Theme')],
            ['auto', cn('自动', 'Auto')],
            ['light', cn('浅色', 'Light')],
            ['dark', cn('深色', 'Dark')],
            ['system', cn('跟随系统', 'System')]
          ] as const
        }
        change={(value) =>
          set(value === 'system' ? { followOS: true } : { followOS: false, appearanceMode: value })
        }
      />
      <SettingExplanation pref="coverAccent" title={fields.coverAccent} en={en}>
        <SegmentSetting
          title={fields.coverAccent}
          value={!s.prefs.coverAccent ? 'theme' : s.prefs.blendCover ? 'blend' : 'cover'}
          options={[
            ['theme', cn('主题', 'Theme')],
            ['cover', cn('封面', 'Cover')],
            ['blend', cn('融合', 'Blend')]
          ]}
          change={(v) => set({ coverAccent: v !== 'theme', blendCover: v === 'blend' })}
        />
      </SettingExplanation>
      <SettingExplanation pref="material" title={fields.material} en={en}>
        <SegmentSetting
          title={fields.material}
          value={s.prefs.material}
          change={(material) => set({ material })}
          options={materialChoices(en, s.prefs.material)}
        />
      </SettingExplanation>
      <SettingExplanation
        pref="glassTint"
        title={fields.glassTint}
        en={en}
        detail={
          <div className="material-note">
            <span className="material-sample" aria-hidden="true" data-tip={cn('底色叠加示意', 'Theme tint preview')} />
            <small>
              <span>{materialHint}</span>
              <span>{cn('系统已限制透明效果，仍会保留你的设置。', 'System settings limit transparency. Your preference is saved.')}</span>
            </small>
            <button
              type="button"
              className="pill"
              disabled={s.prefs.glassTint === defaults.glassTint}
              onClick={() => {
                transparency.current?.focus()
                set({ glassTint: defaults.glassTint })
              }}
            >
              <ActionIcon name="resetTint" size={16} />
              {cn('恢复默认', 'Reset')}
            </button>
          </div>
        }
      >
        <Slider
          label={fields.glassTint}
          min={0}
          max={100}
          step={0.1}
          unit="%"
          inputRef={transparency}
          resetValue={materialTransparency(defaults.glassTint)}
          value={materialTransparency(s.prefs.glassTint)}
          change={(value) => set({ glassTint: materialTint(value) })}
        />
      </SettingExplanation>
      <Reveal>
        {s.prefs.material !== 'none' && !s.materialActive && s.playerSurface !== 'restart' &&
          !(s.prefs.playerMaterial === 'transparent' && s.windowing?.platform === 'win32') && (
          <p>{cn('当前环境不支持，使用应用背景', 'Unavailable on this system. Using app background.')}</p>
        )}
      </Reveal>
      <SettingExplanation pref="playerMaterial" title={cn('音频播放页背景', 'Audio player background')} en={en}>
        <SegmentSetting
          title={cn('音频播放页背景', 'Audio player background')}
          value={s.prefs.playerMaterial}
          options={[
            ['follow', cn('跟随主窗', 'Main window')],
            ['transparent', cn('透明', 'Transparent')],
            ['acrylic', cn('原生模糊', 'Blur')]
          ]}
          change={playerMaterial => set({ playerMaterial })}
        />
      </SettingExplanation>
      <Reveal>
        {s.playerSurface === 'restart' && <p role="status">{s.prefs.playerMaterial === 'follow'
          ? cn('重启后恢复主窗口的系统材质。', 'Restart to restore the main window material.')
          : cn('重启后更换窗口合成方式。当前继续使用主窗背景。', 'Restart to change the window surface. The main background remains in use.')}</p>}
        {s.playerSurface === 'unavailable' && <p>{cn('当前系统不支持所选效果，已回退。', 'This effect is unavailable. The fallback background is in use.')}</p>}
        {s.windowing?.platform === 'win32' && s.prefs.playerMaterial === 'transparent' && s.prefs.material !== 'none' &&
          <p>{cn('Windows 透明窗口与系统材质互斥。启用后，曲库使用应用背景。', 'Transparent windows on Windows use the app background in the library.')}</p>}
      </Reveal>
      <SettingExplanation
        pref="barStyle"
        title={fields.barStyle}
        en={en}
        action={
          <div className="bar-choices" role="radiogroup" aria-label={fields.barStyle}>
            {barStyles.map((finish) => (
              <label key={finish}>
                <input
                  type="radio"
                  name="bar-style"
                  value={finish}
                  checked={s.prefs.barStyle === finish}
                  onChange={() => set({ barStyle: finish })}
                />
                <span className="bar-thumbnail" aria-hidden>
                  <span className="bar-surface" data-finish={finish}>
                    <ActionIcon name="playSolid" size={12} />
                  </span>
                  <Check className="bar-selected" size={15} />
                </span>
                {finishes[finish]}
              </label>
            ))}
          </div>
        }
      />
      <Reveal>
        {s.prefs.barStyle !== 'solid' && (
          <SettingExplanation pref="barGlass" title={fields.barGlass} en={en}>
            <SegmentSetting
              title={fields.barGlass}
              value={String(s.prefs.barGlass)}
              change={(v) => set({ barGlass: Number(v) })}
              options={[
                ['0', cn('轻透', 'Light')],
                ['1', cn('均衡', 'Balanced')],
                ['2', cn('浓郁', 'Dense')]
              ]}
            />
          </SettingExplanation>
        )}
      </Reveal>
      <SettingRow pref="readable" title={fields.readable} en={en}>
        <input
          type="checkbox"
          checked={s.prefs.readable}
          onChange={(e) => set({ readable: e.target.checked })}
        />
      </SettingRow>
      <ChoiceSetting
        pref="spectrumColor"
        title={fields.spectrumColor}
        en={en}
        value={s.prefs.spectrumColor}
        options={
          [
            ['follow', cn('跟随强调色', 'Accent')],
            ['theme', cn('主题', 'Theme')],
            ['cover', cn('封面取色', 'Cover')],
            ['gradient', cn('渐变', 'Gradient')],
            ['mono', cn('单色', 'Mono')]
          ] as const
        }
        change={(spectrumColor) => set({ spectrumColor })}
      />
      <SettingExplanation pref="foliaColor" title={fields.foliaColor} en={en}>
        <SegmentSetting
          title={fields.foliaColor}
          value={s.prefs.foliaColor}
          change={(foliaColor) => set({ foliaColor })}
          options={[
            ['original', cn('原版', 'Original')],
            ['theme', cn('主题', 'Theme')],
            ['cover', cn('封面取色', 'From cover')]
          ]}
        />
      </SettingExplanation>
    </>
  )
}

export function backgroundFields(en: boolean) {
  const cn = (zh: string, english: string) => (en ? english : zh)
  return {
    scene: cn('应用到', 'Scene'),
    recipes: cn('背景预设', 'Presets'),
    designs: cn('个人背景预设', 'Saved backgrounds'),
    source: cn('背景来源', 'Source'),
    choosePicture: cn('从电脑选择图片', 'Choose a local picture'),
    texture: cn('渲染样式', 'Texture'),
    motion: cn('运动方式', 'Motion'),
    adaptive: cn('自动调整对比度', 'Adaptive contrast'),
    blur: cn('背景模糊', 'Backdrop blur'),
    shade: cn('背景遮罩', 'Backdrop shade'),
    color: cn('色彩与质感', 'Color and finish'),
    saturation: cn('饱和度', 'Saturation'),
    hue: cn('色相', 'Hue'),
    brightness: cn('亮度', 'Brightness'),
    contrast: cn('对比度', 'Contrast'),
    temperature: cn('色温', 'Temperature'),
    vignette: cn('暗角', 'Vignette'),
    grain: cn('颗粒', 'Grain'),
    zoom: cn('缩放', 'Zoom'),
    performance: cn('动画与节能', 'Motion and performance'),
    speed: cn('动画速度', 'Speed'),
    strength: cn('动态强度', 'Strength'),
    fade: cn('过渡时长（毫秒）', 'Fade (ms)'),
    fps: cn('帧率上限', 'Frame rate limit'),
    classic: cn('经典预设', 'Classic presets')
  }
}

export function Background({ s, en, send, set, theme, bins, initialScene = 'home' }: Part & {
  theme: Theme; bins: number[]; initialScene?: Scene
}) {
  const fields = backgroundFields(en)
  const [key, choose] = useState<Scene>(initialScene),
    [name, label] = useState('')
  const style = scenePicture(s, key)
  const backdropPaused = useMotion(s.prefs).backdrop
  const still = backdropPaused || (key === 'home' && s.prefs.stillHome)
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
    <SettingExplanation
      pref={k === 'speed' ? 'motionSpeed' : k === 'fade' ? 'motionFade' : k}
      title={label}
      en={en}
    >
      <Slider
        label={label}
        value={style[k]}
        min={min}
        max={max}
        neutral={min < 0 ? 0 : ['brightness', 'saturation', 'speed'].includes(k) ? 100 : undefined}
        change={(n) => apply({ [k]: n })}
      />
    </SettingExplanation>
  )
  return (
    <>
      <ChoiceSetting
        pref="scene"
        title={fields.scene}
        en={en}
        value={key}
        options={scenes.map(
          (id, i) =>
            [
              id,
              (en
                ? ['Home', 'Playback', 'Folia', 'Dialogs', 'Mini player']
                : ['主界面', '普通播放页', 'Folia', '对话框', '迷你模式'])[i]
            ] as const
        )}
        change={choose}
      />
      <div className="picture-preview">
        <Ambient s={s} theme={theme} scene={key} preview bins={bins} />
        <span>{cn('实时预览', 'Live preview')}</span>
        <strong>{textureLabel(textures.indexOf(style.texture))}</strong>
        <small>{motionLabel(isStatic || still ? 0 : motions.indexOf(style.motion))}</small>
      </div>
      <SettingExplanation pref="recipes" title={fields.recipes} en={en} />
      <div className="picture-recipes" aria-label={fields.recipes}>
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
      <ChoiceSetting
        pref="source"
        title={fields.source}
        en={en}
        value={style.source}
        options={
          [
            ['theme', cn('主题图片', 'Theme')],
            ['solid', cn('颜色', 'Color')],
            ['cover', cn('当前封面', 'Cover')],
            ['gradient', cn('主题渐变', 'Gradient')],
            ['custom', cn('本地图片', 'Local image')]
          ] as const
        }
        disabled={(source) => source === 'custom' && !s.wallpaper && !style.image}
        change={(source) => apply({ source })}
      />
      <Reveal>
        {style.source === 'solid' && (
          <ColorSetting
            pref="color"
            title={cn('背景颜色', 'Background color')}
            en={en}
            value={style.color}
            change={(color) => apply({ color })}
          />
        )}
      </Reveal>
      <button
        className="pill"
        {...helpTip('wallpaper', en)}
        onClick={() => send({ type: 'wallpaper', id: key })}
      >
        <ActionIcon name="wallpaperAdd" size={15} cls="action-symbol" />
        {fields.choosePicture}
      </button>
      <SettingRow pref="texture" title={fields.texture} en={en}>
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
      </SettingRow>
      <Reveal>
        {!isStatic && (
          <SettingRow pref="motion" title={fields.motion} en={en}>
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
          </SettingRow>
        )}
      </Reveal>
      <Reveal>
        {s.materialActive ? (
          <p>{cn('系统材质已启用，关闭后显示背景。', 'Turn off window material to show this background.')}</p>
        ) : isStatic ? (
          <p>{cn('此场景只使用静态画面。', 'This scene uses a still frame.')}</p>
        ) : still ? (
          <p>{cn('减少动画已开启。', 'Reduced motion is enabled.')}</p>
        ) : null}
      </Reveal>
      <SettingRow pref="adaptive" title={fields.adaptive} en={en}>
        <input
          type="checkbox"
          disabled={!s.prefs.readable}
          checked={s.prefs.readable && style.adaptive}
          onChange={(e) => apply({ adaptive: e.target.checked })}
        />
      </SettingRow>
      {range('blur', fields.blur, 0, 100)}
      {range('shade', fields.shade, 0, 95)}
      <details className="picture-settings">
        <summary>{fields.color}</summary>
        {range('saturation', fields.saturation, 0, 200)}
        {range('hue', fields.hue, 0, 360)}
        {range('brightness', fields.brightness, 0, 200)}
        {range('contrast', fields.contrast, -100, 100)}
        {range('temperature', fields.temperature, -100, 100)}
        {range('vignette', fields.vignette, 0, 100)}
        {range('grain', fields.grain, 0, 20)}
        {range('zoom', fields.zoom, 100, 150)}
      </details>
      <Reveal>
        {!isStatic && (
          <details className="picture-settings">
            <summary>{fields.performance}</summary>
            {range('speed', fields.speed, 10, 200)}
            {range('strength', fields.strength, 0, 100)}
            {range('fade', fields.fade, 0, 2000)}
            {range('fps', fields.fps, 10, 60)}
          </details>
        )}
      </Reveal>
      <details className="picture-settings">
        <summary>{fields.classic}</summary>
        <div className="theme-tools">
          {designs.map((d, i) => (
            <button key={i} onClick={() => apply({ ...advanced, ...d })}>
              {pictureNames[en ? 1 : 0][i]}
            </button>
          ))}
        </div>
      </details>
      <SettingExplanation pref="designs" title={fields.designs} en={en} />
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
          <ActionIcon name="wallpaperSave" size={16} />
          {cn('保存预设', 'Save')}
        </button>
      </div>
      {s.designs.map((d) => (
        <div className="row" key={d.name}>
          <button className="link" onClick={() => send({ type: 'picture', key, value: d.value })}>
            {d.name}
          </button>
          <button
            className="pill"
            aria-label={cn('删除背景预设', 'Delete background preset') + ' · ' + d.name}
            onClick={() => send({ type: 'picture', key, name: d.name })}
          >
            <ActionIcon name="wallpaperDelete" size={16} />
          </button>
        </div>
      ))}
      <button
        className="pill"
        {...helpTip(key === 'home' ? 'resetScene' : 'inheritScene', en)}
        onClick={() => send({ type: 'picture', key })}
      >
        {key === 'home' ? <ActionIcon name="wallpaperReset" size={16} /> : <Layers size={16} />}
        {key === 'home' ? cn('恢复默认', 'Reset') : cn('继承主界面', 'Use home settings')}
      </button>
      <VideoBackdropSettings s={s} en={en} set={set} still={backdropPaused} />
    </>
  )
}
export function About({ s, send, set, en }: Part) {
  const [donating, setDonating] = useState(false)
  const motion=useMotion(s.prefs)
  const tr = (zh: string, english: string) => (en ? english : zh)
  const busy = s.updateFeedback?.kind === 'loading' || s.updateFeedback?.kind === 'prompt'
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
        <img src={appLogo} alt="" />
        <div>
          <strong>
            LightMusic <span>Next</span>
          </strong>
          <p>
            v{s.appVersion || version} · Electron {devDependencies.electron}
          </p>
        </div>
        <div className="about-actions">
          <button type="button" className="pill about-donate" aria-haspopup="dialog" onClick={() => setDonating(true)}>
            <ActionIcon name="donate" size={16} />
            {tr('捐赠', 'Donate')}
          </button>
          <button
            className="pill"
            aria-disabled={busy}
            aria-busy={s.updateFeedback?.kind === 'loading'}
            aria-describedby={s.updateMessage ? 'update-status' : undefined}
            onClick={() => !busy && send({ type: 'updates' })}
          >
            <ActionIcon name="updateApp" size={15} />
            {tr('检查更新', 'Check for updates')}
          </button>
        </div>
      </div>
      {donating && <DonationDialog en={en} close={() => setDonating(false)} />}
      <Reveal>{s.updateMessage && <UpdateStatus s={s} en={en} send={send} />}</Reveal>
      <UpdateOptions s={s} send={send} set={set} en={en} busy={busy} />
      <p>
        {tr(
          'LightMusic 是一款桌面音乐播放器，延续 Java 版的本地曲库、多音源搜索和逐字歌词体验。',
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
      <Contributors en={en} reduce={motion.reduce || motion.feedback} />
      <div className="about-credits">
        <strong>LightMusic contributors · AGPL-3.0-only</strong>
        <p>
          {tr(
            '本应用使用 HarmonyOS Sans 和 MiSans，均按原厂许可随应用提供。思源黑体和缝合像素采用 SIL OFL 1.1。完整许可位于安装目录 resources/assets/fonts。',
            'This application uses HarmonyOS Sans and MiSans under their respective licenses. Source Han Sans and Fusion Pixel use SIL OFL 1.1. See resources/assets/fonts in the installation directory for the full terms.'
          )}
        </p>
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
