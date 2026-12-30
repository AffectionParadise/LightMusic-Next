import type { Shared } from '../../lib/appContract'
import type { Theme } from '../../../../core/theme'
import {
  type Scene,
  scenePicture,
  linkedPicture,
  togglePictureLink,
  textureNames,
  motionNames,
  type Picture,
  scenes,
  textures,
  motions,
  recipes,
  recipe,
  designs,
  advanced,
  pictureNames
} from '../../../../shared/appearance'
import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { useLinkLimit, useMotion } from '../../lib/useMotion'
import type { Meter } from '../../lib/ambientLink'
import { SettingExplanation, ChoiceSetting, ColorSetting, SettingRow } from './SettingExplanation'
import { Slider, ClearField } from '../../ui/Inputs'
import { Ambient } from '../../ui/Ambient'
import { Reveal } from '../../ui/Disclosure'
import { helpTip } from './settingHelp'
import { Icon as ActionIcon, SegmentSetting } from '../../ui/Controls'
import { stageBackgroundOptions } from './FoliaDisplayControls'
import { Layers } from 'lucide-react'
import { VideoBackdropSettings } from './VideoBackdropSettings'

export type Part = Pick<Shared, 's' | 'send' | 'set' | 'en'>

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
    spectrumLink: cn('频谱联动', 'Spectrum link'),
    linkStyle: cn('联动效果', 'Audio effect'),
    linkAmount: cn('联动强度', 'Audio intensity'),
    linkResponse: cn('跟随速度', 'Audio response'),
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
  // 维持音频时钟时 Electron 可能不触发页面隐藏事件，预览跟随主窗口的实际可见性。
  const [visible, setVisible] = useState(true)
  useEffect(() => window.light.onMainVisible(setVisible), [])
  const style = scenePicture(s, key)
  const backdropPaused = useMotion(s.prefs).backdrop
  const still = backdropPaused || (key === 'home' && s.prefs.stillHome)
  const isStatic = key === 'mini' || key === 'dialog'
  const limited = useLinkLimit()
  const linked = linkedPicture(style)
  const showLink = linked && !isStatic
  const controlsId = useId()
  const meters = useRef<HTMLDivElement>(null)
  const meter = useCallback<Meter>((bands) => {
    const bars = meters.current
    if (!bars) return
    for (let i = 0; i < 3; i++) {
      const value = bands ? i === 0 ? bands.bass : i === 1 ? bands.body : bands.air : 0
      const fill = bars.children[i]?.lastElementChild as HTMLElement | null
      const width = Math.round(value * 100) + '%'
      if (fill && fill.style.width !== width) fill.style.width = width
    }
  }, [])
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
  const status = still || limited ? cn('动效已暂停', 'Motion limited')
    : !style.strength || !style.linkAmount ? cn('强度为零', 'Zero intensity')
    : !s.playing ? cn('等待播放', 'Waiting for audio')
    : s.prefs.powerSave ? cn('节能联动', 'Power saving')
    : cn('跟随音乐', 'Following audio')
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
  const display = s.prefs.foliaDisplay
  const sceneSelector = (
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
      <Reveal className="picture-stage">
        {key === 'visual' && <>
          <SegmentSetting
            title={cn('舞台背景', 'Stage background')}
            value={display.background}
            options={stageBackgroundOptions(en)}
            change={background => set({ foliaDisplay: { ...display, background } })}
          />
          <p>{cn(
            '町景等独立场景保留自己的画面。米偌开启「背景透明」、雾笺将窗外设为「共用背景」后才使用这里的设置。',
            'Machi and other self-contained scenes keep their artwork. For this background, enable transparency in Miro or choose the shared backdrop in Nebbia.'
          )}</p>
        </>}
      </Reveal>
    </>
  )
  const builtIn = key === 'visual' && display.background !== 'host'
  const editor = !builtIn && (
    <>
      <div className="picture-preview">
        <Ambient
          s={s}
          theme={theme}
          scene={key}
          preview
          suspended={!visible || s.mini}
          bins={bins}
          meter={meter}
        />
        <div className="picture-caption">
          <span>{cn('实时预览', 'Live preview')}</span>
          <strong>{textureLabel(textures.indexOf(style.texture))}</strong>
          <small role="status">{showLink ? status : motionLabel(isStatic || still ? 0 : motions.indexOf(style.motion))}</small>
        </div>
        <Reveal>
          {showLink && (
            <div ref={meters} className="picture-bands" aria-hidden="true">
              {(en ? ['Bass', 'Mid', 'High'] : ['低频', '中频', '高频']).map((label) => (
                <div key={label}><b>{label}</b><i /></div>
              ))}
            </div>
          )}
        </Reveal>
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
              onChange={(e) => {
                const motion = e.target.value as Picture['motion']
                apply({ motion, spectrumLink: motion !== 'still' && motion !== 'audio' && linked })
              }}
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
        ) : still && !backdropPaused ? (
          <p>{cn('主界面已设为静态背景。', 'Home uses a still background.')}</p>
        ) : still ? (
          <p>{cn('减少动画已开启。', 'Reduced motion is enabled.')}</p>
        ) : null}
      </Reveal>
      <Reveal>
        {!isStatic && (
          <div className="picture-link">
            <SettingRow pref="spectrumLink" title={fields.spectrumLink} en={en}>
              <input
                type="checkbox"
                checked={linked}
                aria-controls={linked ? controlsId : undefined}
                aria-expanded={linked}
                onChange={(e) => apply(togglePictureLink(style, e.target.checked))}
              />
            </SettingRow>
            <Reveal>
              {linked && (
                <div id={controlsId} className="picture-link-controls">
                  <ChoiceSetting
                    pref="linkStyle"
                    en={en}
                    title={fields.linkStyle}
                    value={style.linkStyle}
                    options={[
                      ['glow', cn('柔光', 'Glow')],
                      ['pulse', cn('律动', 'Pulse')],
                      ['blend', cn('融合', 'Blend')]
                    ]}
                    change={(linkStyle) => apply({ linkStyle })}
                  />
                  <p>
                    {limited || still
                      ? cn('当前显示设置已暂停联动，所选参数会保留。', 'Display preferences pause the effect. Your choices are kept.')
                      : !style.strength
                        ? cn('请在「动画与节能」中调高动态强度。', 'Raise Strength in Motion and performance.')
                        : style.linkStyle === 'glow'
                          ? cn('声音只改变边缘光晕，不额外移动画面。', 'Sound changes the edge light without adding movement.')
                          : style.linkStyle === 'pulse'
                            ? style.texture === 'solid' || (style.source === 'solid' && ['original', 'soft'].includes(style.texture))
                              ? cn('纯色画面看不出缩放，选择「融合」或「柔光」可看到边缘随音乐变化。', 'Zoom is invisible on solid colors. Choose Blend or Glow for reactive edges.')
                              : cn('低频带动轻微缩放，不改变画面亮度。', 'Bass adds a subtle zoom without changing the light.')
                            : cn('低频带动轻微缩放，中高频点亮边缘。', 'Bass adds gentle movement. Mids and highs light the edges.')}
                  </p>
                  <SettingExplanation pref="linkAmount" title={fields.linkAmount} en={en}>
                    <Slider label={fields.linkAmount} value={style.linkAmount} min={0} max={100} unit="%"
                      resetValue={advanced.linkAmount} change={(linkAmount) => apply({ linkAmount })} />
                  </SettingExplanation>
                  <ChoiceSetting
                    pref="linkResponse"
                    en={en}
                    title={fields.linkResponse}
                    value={style.linkResponse}
                    options={[
                      ['smooth', cn('舒缓', 'Gentle')],
                      ['balanced', cn('均衡', 'Balanced')],
                      ['fast', cn('灵敏', 'Quick')]
                    ]}
                    change={(linkResponse) => apply({ linkResponse })}
                  />
                </div>
              )}
            </Reveal>
          </div>
        )}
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
    </>
  )
  return (
    <>
      {sceneSelector}
      <Reveal>
        {builtIn && <p role="status">{cn(
          '当前使用 Folia 内置背景。选择「轻音」即可使用和编辑已保存的背景。',
          'A built-in Folia background is active. Choose LightMusic to use and edit your saved background.'
        )}</p>}
      </Reveal>
      <Reveal className="picture-editor">{editor}</Reveal>
      <VideoBackdropSettings s={s} en={en} set={set} still={backdropPaused} />
    </>
  )
}
