import React, { useContext } from 'react'
import { SettingsKitThemeContext } from '@/components/modal/settings/kit/kitTheme'
import { FoldedGroup, Group, Row, Segmented, Slider, Toggle } from '@/components/modal/settings/kit'
import { regularSearch } from '../shared/regularLyrics'
import { regularFields, regularDefaults, sameAppearance, spaciousDefaults, automaticContrast, unsungOpacity } from '../shared/regularAppearance'

const groups = [
  ['type', '文字细节', 'Typography', ['weight', 'tracking', 'leading', 'secondary', 'secondaryGap']],
  ['layout', '布局与留白', 'Layout and spacing', ['spacious', 'column', 'spacing', 'anchor', 'compact', 'centered']],
  ['depth', '层次与淡出', 'Depth and fades', ['fadeTop', 'fadeBottom', 'blur', 'opacity', 'scale', 'shift', 'focus']],
  ['motion', '换行动画', 'Scrolling', ['smooth', 'duration', 'stagger']],
  ['words', '逐字与长音', 'Words and holds', ['contrast', 'feather', 'lift', 'halo', 'magnify', 'soft', 'sustain']],
  ['duet', '对唱与交接', 'Duet handoff', ['duet', 'duetAnchor', 'duetSpacing', 'duetDuration', 'hold']]
]

function format(n, unit, en) {
  if (unit === 'ms') return n + (en ? ' ms' : ' 毫秒')
  if (unit === '‰ em') return n + '‰'
  if (unit === '% em') return n + '%'
  return n + unit
}

export function RegularControls({ en, tracks, value, change }) {
  const cn = (zh, english) => en ? english : zh
  const label = key => <span data-regular={key}>{regularSearch[key][Number(en)]}</span>
  const set = patch => change({ tuning: { ...value, ...patch } })
  const look = value.regularLook
  const { isDaylight } = useContext(SettingsKitThemeContext)
  const preset = sameAppearance(look, regularDefaults) ? 'classic'
    : sameAppearance(look, spaciousDefaults) ? 'spacious' : ''
  const notes = {
    contrast: automaticContrast(look)
      ? cn('当前随主题调整。拖动后将固定在选择的亮度。', 'Follows the theme. Move the slider to keep a fixed opacity.')
      : cn('已固定亮度。重新选择排版预设可恢复随主题调整。', 'Fixed opacity. Reapply a style preset to follow the theme.'),
    spacious: cn('在左右分栏播放页增大封面与歌词的间距。窄窗仍使用单栏。', 'Adds space between cover and lyrics in the two-column player.'),
    anchor: cn('从顶部计算。长句或重叠声部会自动让出空间。', 'Measured from the top. Long lines and overlapping voices adjust to fit.'),
    centered: cn('在播放页手动滚动后，回到当前行的按钮显示在底部中央。', 'Centers the return button after scrolling in the player.'),
    smooth: cn('开启后整行平缓滑动，关闭后使用弹簧回弹。', 'Glide without bouncing. Turn off to use the spring.'),
    duration: cn('设为 0 可直接切换到下一行。', 'Set to 0 for an instant transition.'),
    soft: cn('长音平缓抬升，减弱逐字波动。需要逐字时间轴。', 'Use a gentle rise on sustained notes with word timing.'),
    duet: cn('完整的男、女声标签按左右分栏，合唱居中。已有声部标记的歌词保持原样。', 'Split paired Chinese male and female cues and center the chorus. Existing vocal parts are preserved.'),
    hold: cn('按前后句长度自动调整停留时间，不改变音频和高亮时间。', 'Adjusted to phrase length. Audio and word timing stay in sync.')
  }
  function field(key) {
    const range = regularFields[key]
    const write = v => {
      const next = { ...look, [key]: v }
      if (key === 'contrast') next.manualContrast = true
      if (key === 'spacious') {
        if (automaticContrast(look)) next.contrast = (v ? spaciousDefaults : regularDefaults).contrast
        else next.manualContrast = true
      }
      set({ regularLook: next })
    }
    return (
      <Row key={key} label={label(key)} note={notes[key]}>
        {range ? (
          <Slider stacked min={range[2]} max={range[3]} step={key === 'weight' ? 50 : 1}
            value={key === 'contrast' ? unsungOpacity(look, isDaylight) : look[key]} format={n => format(n, range[5], en)} onChange={write} />
        ) : <Toggle checked={look[key]} onChange={write} />}
      </Row>
    )
  }
  return (
    <>
      <h3>{cn('普通歌词', 'Normal lyrics')}</h3>
      <div className="lm-common">
        <Group bare def={{ id: 'lm-regular', titleKey: 'options.lyricRenderSection' }}>
          <Row label={cn('排版与动效', 'Style preset')}
            note={cn('经典沿用原有布局。舒展采用靠上的阅读位置、平滑换行和轻柔长音。切换预设会替换下方进阶参数，保留字号、对齐、副歌词和跟随设置。',
              'Classic keeps the original layout. Spacious moves lyrics up and softens scrolling and sustained notes. Presets replace advanced controls only.')}>
            <Segmented value={preset} onChange={v => set({ regularLook: v === 'classic' ? regularDefaults : spaciousDefaults })}
              options={[{ value: 'classic', label: cn('经典', 'Classic') }, { value: 'spacious', label: cn('舒展', 'Spacious') }]} />
          </Row>
          <Row label={label('lyricAlign')}>
            <Segmented value={value.lyricAlign} onChange={lyricAlign => set({ lyricAlign })}
              options={[
                { value: 'left', label: cn('靠左', 'Left') },
                { value: 'center', label: cn('居中', 'Center') },
                { value: 'right', label: cn('靠右', 'Right') }
              ]} />
          </Row>
          <Row label={label('fontSize')}>
            <Slider stacked min={16} max={52} step={1} value={value.fontSize}
              format={String} onChange={fontSize => set({ fontSize })} />
          </Row>
          <Row label={label('lyricReadingFirst')}
            hint={!tracks.romaji && cn('请先在歌词设置中打开「显示罗马音」。', 'Turn on Show romanization in Lyrics settings first.')}>
            <Toggle checked={value.lyricReadingFirst} disabled={!tracks.romaji}
              onChange={lyricReadingFirst => set({ lyricReadingFirst })} />
          </Row>
          <Row label={label('lyricHideOriginal')}
            hint={tracks.romaji || tracks.translation
              ? cn('缺少副歌词的行仍显示原文。', 'Lines without a secondary track keep the original.')
              : cn('请先在歌词设置中打开翻译或罗马音。', 'Enable translation or romanization in Lyrics settings first.')}>
            <Toggle checked={value.lyricHideOriginal} disabled={!tracks.romaji && !tracks.translation}
              onChange={lyricHideOriginal => set({ lyricHideOriginal })} />
          </Row>
          <Row label={label('follow')}
            note={cn('手动滚动后，等待这段时间再回到当前行。设为 0 时需要手动恢复。',
              'Wait this long after scrolling before returning to the current line. Set to 0 to resume manually.')}>
            <Slider stacked min={0} max={30} step={1} value={value.follow}
              format={seconds => seconds ? seconds + cn(' 秒', ' s') : cn('手动', 'Manual')}
              onChange={follow => set({ follow })} />
          </Row>
        </Group>
      </div>
      <div className="lm-advanced">
        <h3>{cn('进阶调整', 'Advanced')}</h3>
        <span>{preset ? preset === 'classic' ? cn('经典', 'Classic') : cn('舒展', 'Spacious') : cn('自定义', 'Custom')}</span>
      </div>
      {groups.map(([id, zh, english, keys]) => {
        const changed = keys.filter(key => key === 'contrast' ? !automaticContrast(look) : look[key] !== regularDefaults[key]).length
        return (
          <FoldedGroup key={id} def={{ id: 'regular-' + id, titleKey: cn(zh, english) }}
            summary={changed ? cn(changed + ' 项调整', changed + ' changed') : cn('默认', 'Default')}>
            {keys.map(field)}
          </FoldedGroup>
        )
      })}
    </>
  )
}
