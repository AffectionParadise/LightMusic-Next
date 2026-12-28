import React from 'react'
import { FoldedGroup, Group, Row, Segmented, Slider, Toggle } from '@/components/modal/settings/kit'
import { regularSearch } from '../shared/regularLyrics'
import { regularFields, regularDefaults, regularPreset, regularPresetLabel, selectRegularPreset } from '../shared/regularAppearance'

const groups = [
  ['type', '文字细节', 'Typography', ['weight', 'tracking', 'leading', 'secondary', 'secondaryGap']],
  ['layout', '布局与留白', 'Layout and spacing', ['spacious', 'column', 'spacing', 'anchor', 'compact', 'centered']],
  ['depth', '层次与淡出', 'Depth and fades', ['fadeTop', 'fadeBottom', 'blur', 'opacity', 'scale', 'shift', 'focus']],
  ['motion', '换行动画', 'Scrolling', ['smooth', 'duration', 'stagger']],
  ['words', '逐字与长音', 'Words and holds', ['contrast', 'feather', 'lift', 'halo', 'magnify', 'soft', 'sustain']],
  ['duet', '对唱与交接', 'Duet handoff', ['duet', 'duetAnchor', 'duetSpacing', 'duetDuration', 'hold']]
]

// 折叠区内的控件仍然挂载，按稳定字段名找行，不从当前数值或隐藏提示中误匹配。
export function regularMatches(root, needle) {
  const matches = names => names.some(name => name.toLowerCase().includes(needle))
  const rows = []
  const preset = root.querySelector('[data-regular-preset]')?.closest('.st-row')
  if (preset && matches(['排版与动效', '预设', '经典', '舒展', '自定义', 'Style preset', 'Classic', 'Spacious', 'Custom'])) rows.push(preset)
  for (const label of root.querySelectorAll('[data-regular]')) {
    const key = label.dataset.regular
    const group = groups.find(([, , , keys]) => keys.includes(key))
    if (!matches(regularSearch[key]) && !(group && matches([group[1], group[2]]))) continue
    const row = label.closest('.st-row')
    if (row) rows.push(row)
  }
  return rows
}

function format(n, unit, en) {
  if (unit === 'ms') return n + (en ? ' ms' : ' 毫秒')
  if (unit === '‰ em') return n + '‰'
  if (unit === '% em') return n + '%'
  return n + unit
}

export function RegularControls({ en, tracks, value, set }) {
  const cn = (zh, english) => en ? english : zh
  const label = key => <span data-regular={key}>{regularSearch[key][Number(en)]}</span>
  const look = value.regularLook
  const preset = regularPreset(look)
  const notes = {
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
    const write = v => set(({ regularLook }) => {
      const next = { ...regularLook, [key]: v }
      // 用户开始编辑另一套排版后，新值即为自定义，不把旧快照叠加到它上面。
      if (regularPreset(next) === 'custom') delete next.custom
      return { regularLook: next }
    })
    return (
      <Row key={key} label={label(key)} note={notes[key]}>
        {range ? (
          <Slider stacked min={range[2]} max={range[3]} step={key === 'weight' ? 50 : 1}
            value={look[key]} format={n => format(n, range[5], en)} onChange={write} />
        ) : <Toggle checked={look[key]} onChange={write} />}
      </Row>
    )
  }
  return (
    <>
      <h3>{cn('常用设置', 'General')}</h3>
      <div className="lm-common">
        <Group bare def={{ id: 'lm-regular', titleKey: 'options.lyricRenderSection' }}>
          <Row label={<span data-regular-preset>{cn('排版与动效', 'Style preset')}</span>}
            note={cn('切换排版保留常用设置。调整进阶参数后可用「自定义」找回最近一套调整。恢复默认并保存会清除这套调整。',
              'Presets keep general settings. Custom recalls your latest advanced edits. Reset and save to clear them.')}>
            <Segmented value={preset}
              onChange={id => set(current => ({ regularLook: selectRegularPreset(current.regularLook, id) }))}
              options={[
                { value: 'classic', label: cn('经典', 'Classic') },
                { value: 'spacious', label: cn('舒展', 'Spacious') },
                { value: 'custom', label: cn('自定义', 'Custom'), disabled: preset !== 'custom' && !look.custom }
              ]} />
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
        <span>{regularPresetLabel(preset, en)}</span>
      </div>
      {groups.map(([id, zh, english, keys]) => {
        const changed = keys.filter(key => look[key] !== regularDefaults[key]).length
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
