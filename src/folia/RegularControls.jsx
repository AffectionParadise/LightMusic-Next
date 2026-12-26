import React from 'react'
import { Group, Row, Segmented, Slider, Toggle } from '@/components/modal/settings/kit'
import { regularLabels } from '../shared/regularLyrics'

export function RegularControls({ en, tracks, value, change }) {
  const cn = (zh, english) => en ? english : zh
  const label = key => <span data-regular={key}>{regularLabels[key][Number(en)]}</span>
  const set = patch => change({ tuning: { ...value, ...patch } })
  return (
    <>
      <h3>{cn('文字排版', 'Layout')}</h3>
      <div className="lm-common">
        <Group bare def={{ id: 'lm-regular', titleKey: 'options.lyricRenderSection' }}>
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
    </>
  )
}
