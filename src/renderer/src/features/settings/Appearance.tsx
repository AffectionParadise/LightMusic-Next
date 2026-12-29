import { type Track, defaults } from '../../../../shared/model'
import { useState, useEffect, useRef } from 'react'
import { sample } from '../../lib/artwork'
import { brightness } from '../../../../core/palette'
import { type CardMaterial, cardMaterials, barStyles } from '../../../../shared/appearance'
import type { Part } from './Background'
import { SettingExplanation, ChoiceSetting, SettingRow } from './SettingExplanation'
import { Icon as ActionIcon, SegmentSetting } from '../../ui/Controls'
import { Check, BookOpen, Code2, MessageCircle, GitBranch, Scale, Heart, ArrowUpRight } from 'lucide-react'
import { Reveal } from '../../ui/Disclosure'
import { materialChoices } from './materialChoices'
import { Slider } from '../../ui/Inputs'
import { materialTransparency, materialTint } from '../../../../shared/windowOptions'
import { useMotion } from '../../lib/useMotion'
import appLogo from '../../../../../resources/logo.png'
import { version, devDependencies } from '../../../../../package.json'
import { DonationDialog } from './DonationDialog'
import { UpdateStatus } from '../../ui/UpdateStatus'
import { UpdateOptions } from './UpdateOptions'
import { Contributors } from './Contributors'
import './about.css'
export { backgroundFields, Background } from './Background'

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
    cardMaterial: cn('卡片背景材质', 'Card material'),
    cardTint: cn('卡片遮罩', 'Card tint'),
    barStyle: cn('播放底栏背景', 'Player bar background'),
    barGlass: cn('播放底栏遮罩', 'Player bar tint'),
    readable: cn('背景可读性保护', 'Background contrast protection'),
    spectrumColor: cn('频谱配色', 'Spectrum colors'),
    foliaColor: cn('Folia 歌词配色', 'Folia lyric colors')
  }
}

const materialNames: Record<CardMaterial, [string, string]> = {
  classic: ['经典', 'Classic'],
  frosted: ['磨砂玻璃', 'Frosted'],
  liquid: ['液态玻璃', 'Liquid glass'],
  aurora: ['极光渐变', 'Aurora'],
  solid: ['纯色', 'Solid']
}

const finishes = { cardMaterial: cardMaterials, barStyle: barStyles }

export function materialAliases(pref: keyof typeof finishes) {
  return finishes[pref].flatMap(finish => materialNames[finish]).join(' ')
}

function FinishSettings({ kind, s, set, en }: Pick<Part, 's' | 'set' | 'en'> & { kind: 'bar' | 'card' }) {
  const fields = paletteFields(en)
  const pref = kind === 'card' ? 'cardMaterial' : 'barStyle'
  const tint = kind === 'card' ? 'cardTint' : 'barGlass'
  return (
    <>
      <SettingExplanation
        pref={pref}
        title={fields[pref]}
        en={en}
        action={
          <div className={'finish-choices ' + kind + '-choices'} role="radiogroup" aria-label={fields[pref]}>
            {finishes[pref].map((finish) => (
              <label key={finish}>
                <input
                  type="radio"
                  name={kind + '-style'}
                  value={finish}
                  checked={s.prefs[pref] === finish}
                  onChange={() => set({ [pref]: finish })}
                />
                <span className={kind + '-thumbnail'} aria-hidden>
                  {kind === 'card' ? (
                    <span className="card-swatch" data-card-material={finish} data-card-tint={s.prefs.cardTint}>
                      <i />
                    </span>
                  ) : (
                    <span className="bar-surface" data-finish={finish}>
                      <ActionIcon name="playSolid" size={12} />
                    </span>
                  )}
                  <Check className="bar-selected" size={15} />
                </span>
                {materialNames[finish][en ? 1 : 0]}
              </label>
            ))}
          </div>
        }
      />
      <Reveal>
        {s.prefs[pref] !== 'solid' && (
          <ChoiceSetting
            pref={tint}
            title={fields[tint]}
            en={en}
            value={s.prefs[tint]}
            change={(level) => set({ [tint]: level })}
            options={[
              [0, en ? 'Light' : '轻透'],
              [1, en ? 'Balanced' : '均衡'],
              [2, en ? 'Dense' : '浓郁']
            ]}
          />
        )}
      </Reveal>
    </>
  )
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
      <FinishSettings kind="card" s={s} set={set} en={en} />
      <FinishSettings kind="bar" s={s} set={set} en={en} />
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
        <strong>AffectionParadise · AGPL-3.0-only</strong>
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
