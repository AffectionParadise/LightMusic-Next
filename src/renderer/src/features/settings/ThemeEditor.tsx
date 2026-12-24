import type { Theme } from '../../../../core/theme'
import { brightness } from '../../../../core/palette'
import { Icon, SegmentSetting } from '../../ui/Controls'
import { ColorSetting, SettingExplanation, SettingRow } from './SettingExplanation'
import './themeEditor.css'

function ThemeSample({ draft, en }: { draft: Theme; en: boolean }) {
  const { textPrimary, accent, lyricHighlight, spectrum } = draft.colors
  return (
    <div
      className="theme-sample"
      style={{ backgroundColor: draft.background, color: textPrimary }}
      aria-label={en ? 'Theme preview' : '主题预览'}
      role="img"
    >
      {draft.image && (
        <img
          src={'light://theme/' + draft.image}
          alt=""
          style={{ objectPosition: draft.imagePosition || '50% 50%' }}
        />
      )}
      <strong>{draft.zh.trim() || 'LightMusic'}</strong>
      <span style={{ color: lyricHighlight || accent }}>
        {en ? 'Let the music play' : '让旋律在耳边响起'}
      </span>
      <div className="sample-wave" style={{ color: spectrum || accent }}>
        {[
          4, 8, 14, 7, 12, 20, 29, 16, 10, 7, 12, 22, 17, 11, 13, 18, 11, 5, 8, 15, 27, 19, 10, 14, 22, 29,
          25, 15, 7, 12, 21, 17, 8, 13, 17, 10, 7, 4
        ].map((height, i) => (
          <i key={i} style={{ height }} />
        ))}
      </div>
      <div className="center">
        <Icon name="previousSolid" size={16} />
        <span style={{ background: accent, color: draft.background }}>
          <Icon name="playSolid" size={16} />
        </span>
        <Icon name="nextSolid" size={16} />
      </div>
    </div>
  )
}

export function ThemeEditor({
  draft,
  image,
  edit,
  en
}: {
  draft: Theme
  image: string
  edit: (next: Theme) => void
  en: boolean
}) {
  const cn = (zh: string, english: string) => (en ? english : zh)
  const text = brightness(draft.colors.textPrimary)
  const bg = brightness(draft.background)
  const accent = brightness(draft.colors.accent)
  const contrast = (Math.max(text, bg) + 0.05) / (Math.min(text, bg) + 0.05)
  const accentContrast = (Math.max(accent, bg) + 0.05) / (Math.min(accent, bg) + 0.05)
  const lowText = contrast < 4.5
  const lowAccent = accentContrast < 3
  const grade = lowText || lowAccent
    ? cn('需调整', 'Needs review')
    : contrast >= 7 && accentContrast >= 4.5
      ? 'AAA'
      : 'AA'
  return (
    <div className="theme-editor">
      <div>
        <ThemeSample draft={draft} en={en} />
        <label className="theme-name">
          {cn('主题名称', 'Theme name')}
          <input
            className="name"
            aria-label={cn('主题名称', 'Theme name')}
            maxLength={80}
            value={draft.zh}
            onChange={(e) => edit({ ...draft, zh: e.target.value })}
          />
        </label>
        <SettingExplanation pref="themeMode" title={cn('外观', 'Mode')} en={en}>
          <SegmentSetting
            title={cn('外观', 'Mode')}
            value={draft.mode}
            change={(mode) => edit({ ...draft, mode })}
            options={[
              ['DARK', cn('深色', 'Dark')],
              ['LIGHT', cn('浅色', 'Light')]
            ]}
          />
        </SettingExplanation>
        {image && (
          <SettingRow pref="themeImage" title={cn('保留背景图片', 'Keep background image')} en={en}>
            <input
              type="checkbox"
              checked={!!draft.image}
              onChange={(e) => edit({ ...draft, image: e.target.checked ? image : '' })}
            />
          </SettingRow>
        )}
      </div>
      <div className="theme-colors">
        <strong>{cn('界面配色', 'Interface colors')}</strong>
        <ColorSetting
          pref="background"
          title={cn('背景', 'Background')}
          en={en}
          value={draft.background}
          change={(background) => edit({ ...draft, background })}
        />
        {(['textPrimary', 'accent', 'lyricHighlight', 'spectrum'] as const).map((key, i) => (
          <ColorSetting
            key={key}
            pref={key === 'spectrum' ? 'themeSpectrum' : key}
            title={
              (en
                ? ['Text', 'Accent', 'Active lyric', 'Spectrum']
                : ['正文', '强调色', '歌词高亮', '频谱'])[i]
            }
            en={en}
            value={draft.colors[key] || draft.colors.accent}
            change={(color) => edit({ ...draft, colors: { ...draft.colors, [key]: color } })}
          />
        ))}
        <SettingExplanation
          pref="themeContrast"
          title={cn('文字对比度', 'Text contrast')}
          en={en}
          action={
            <span role="status" className={lowText || lowAccent ? 'theme-grade low' : 'theme-grade'}>
              {grade}
            </span>
          }
          detail={
            <div className="theme-contrast">
              <span>
                {cn('正文', 'Text')} <b className={lowText ? 'low' : ''}>{contrast.toFixed(2)}:1</b>
              </span>
              <span>
                {cn('强调色', 'Accent')}{' '}
                <b className={lowAccent ? 'low' : ''}>{accentContrast.toFixed(2)}:1</b>
              </span>
            </div>
          }
        />
      </div>
    </div>
  )
}
