// LightMusic offline adapter for Motion Lab by baixiao (MIT).
// Only the lyricStage renderer runs here. Folia owns transport, clock, controls and disposal.
import { beatPhase, cameraAt, CAMERA_DISTANCE, CAMERA_FOV, lyricStage } from './yura.js'
import { OPTIONS } from './options.mjs'
import { PRESETS } from './presets.mjs'

const label = (zh, en) => ({ 'zh-CN': zh, en })
const usePreset = { value: 'preset', label: label('跟随方案', 'Use preset') }
function select(key, zh, en, items) {
  return {
    key, type: 'select', label: label(zh, en), defaultValue: 'preset',
    options: [usePreset, ...items.map(({ k, zh }) => ({ value: k, label: label(zh, k) }))]
  }
}
const settings = [
  {
    key: 'preset', type: 'select', label: label('方案', 'Preset'), defaultValue: 'noir',
    options: PRESETS.map(({ id, zh }) => ({ value: id, label: label(zh, id) }))
  },
  select('theme', '主题', 'Theme', OPTIONS.themes),
  select('backdrop', '底纹', 'Backdrop', OPTIONS.backdrops),
  select('camera', '机位', 'Camera', OPTIONS.cameras),
  select('transition', '切句转场', 'Transition', OPTIONS.cuts),
  select('decor', '排版装饰', 'Decor', OPTIONS.decor),
  select('fx', '全局特效', 'Effects', OPTIONS.fx),
  select('treat', '文字处理', 'Type treatment', OPTIONS.treats),
  { key: 'uniform', type: 'boolean', label: label('保持统一节奏', 'Uniform rhythm'), defaultValue: true },
  { key: 'pace', type: 'number', label: label('拍速倍率', 'Tempo scale'), min: 0.5, max: 2, step: 0.05, defaultValue: 1 }
]

export default function activate(folium) {
  folium.registries.visualizers.register({
    id: 'console', label: label('动字实验台', 'Motion Lab'), settings,
    hostLayers: { background: true, subtitles: false },
    mount(container, ctx) {
      const stage = document.createElement('div')
      stage.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;overflow:hidden;background:transparent;pointer-events:none;'
      // A text shadow across a transparent dot pattern otherwise hides the
      // glyph on dark themes. Keep a light base behind the original dots.
      const ink = document.createElement('style')
      ink.textContent = `.yura-kinetic [style*="background-clip: text"][style*="radial-gradient"] {
        text-shadow: none !important;
        background-color: color-mix(in srgb, currentColor 55%, transparent) !important;
      }`
      container.append(ink, stage)
      let run, songLines, config, bpm, scale, index
      function build() {
        const values = ctx.getSettings()
        const font = folium.theme.resolveFontStack(ctx.getTheme())
        const next = JSON.stringify([values, font, ctx.getDisplay().lyricsFontScale, ctx.song?.title,
          ctx.song?.artist, ctx.staticMode ? ctx.staticLineIndex : null, stage.clientWidth, stage.clientHeight])
        if (songLines === ctx.lines && next === config) return
        songLines = ctx.lines
        config = next
        index = 0
        run?.stop()
        run = undefined
        stage.replaceChildren()
        const preset = PRESETS.find(p => p.id === values.preset) ?? PRESETS[0]
        const pick = key => values[key] && values[key] !== 'preset' ? values[key] : preset[key]
        const list = key => [pick(key)].flat().filter(Boolean)
        const lines = (ctx.staticMode ? [ctx.lines[ctx.staticLineIndex]] : ctx.lines).flatMap((line, index) => {
          const text = line?.fullText || line?.words?.map(w => w.text).join('')
          return text ? [{ text, at: ctx.staticMode ? 0 : Math.max(0, line.startTime), accent: !values.uniform && index % 5 === 2 }] : []
        })
        if (!lines.length) return
        scale = Math.max(0.8, Math.min(1.4, ctx.getDisplay().lyricsFontScale || 1))
        stage.style.fontFamily = font
        bpm = preset.bpm * (values.pace || 1)
        stage.dataset.motionPreset = preset.id
        run = lyricStage(stage, lines, {
          theme: pick('theme'), seed: preset.seed, bpm, loop: false,
          decor: list('decor'), fx: list('fx'), treats: list('treat'),
          camera: pick('camera') === 'auto' ? undefined : pick('camera'),
          transition: pick('transition') === 'auto' ? undefined : pick('transition'),
          backdrop: pick('backdrop') || undefined,
          title: ctx.song?.title, artist: ctx.song?.artist,
          texture: true, parallax: false, a11y: 'hidden',
          clock: () => ctx.staticMode ? 0.9 : ctx.lyricTime.get(),
          scheduler: { request: () => 0, cancel: () => {} }
        })
        render()
      }
      function render() {
        if (!run) return
        const time = ctx.staticMode ? 0.9 : ctx.lyricTime.get()
        run.render(time)
        const text = stage.querySelector('.yura-kinetic')
        if (!text) return
        // Yura applies camera moves only to its optional 3D world. Map the
        // same pose onto the CSS stage, with bounded travel for long lines.
        const { lines, cuts } = run.plan
        while (index > 0 && time < lines[index].start) index--
        while (index + 1 < lines.length && time >= lines[index + 1].start) index++
        const line = lines[index]
        if (!line) return
        const elapsed = Math.max(0, time - line.start)
        const phase = Math.min(1, elapsed / Math.max(0.01, line.end - line.start))
        const pose = cameraAt(cuts[index]?.camera ?? 'float', phase, elapsed, {
          beat: beatPhase(time, bpm), seed: line.seed, accent: cuts[index]?.accent, reducedMotion: ctx.staticMode
        })
        const bound = (v, limit) => Math.min(limit, Math.max(-limit, v))
        const zoom = CAMERA_DISTANCE / Math.max(1, pose.z - pose.tz) * CAMERA_FOV / pose.fov
        text.style.scale = String(scale * (1 + bound(zoom - 1, 0.06)))
        text.style.translate = bound(pose.tx - pose.x, 2) + '% ' + bound(pose.y - pose.ty, 2) + '%'
        text.style.rotate = bound(pose.roll, 0.06) + 'rad'
      }
      build()
      const offTime = ctx.onLyricTime(render)
      const offChange = ctx.onChange(build)
      const offResize = ctx.onResize(build)
      return () => {
        offTime()
        offChange()
        offResize()
        run?.stop()
        stage.remove()
        ink.remove()
      }
    }
  })
}
