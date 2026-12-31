import { Icon } from '../../ui/Controls'
import { useState } from 'react'
import { Slider } from '../../ui/Inputs'
import { cell, chooseColumn, defaults, labelOf, layoutOptions, type MusicColumn, type MusicLayout } from './musicLayout'
import type { MusicProps } from './MusicTools'
export function LayoutForm({ music: m, en }: MusicProps) {
  const [layout, set] = useState(m.layout)
  const columns = [layout.a, layout.b].filter((k) => k !== 'hidden')
  const row = m.filtered[0]?.t ?? m.source.rows[0]?.t
  const titleWidth = columns.length ? layout.width : 100
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        m.changeLayout(layout)
        m.show('')
      }}
    >
      <div className="music-body music-fields">
        <div
          className="music-layout-preview"
          style={{
            gridTemplateColumns: [
              'minmax(0,' + titleWidth + 'fr)',
              ...columns.map(() => 'minmax(0,' + (100 - titleWidth) / columns.length + 'fr)')
            ].join(' ')
          }}
        >
          <div>
            <small>{en ? 'Song' : '歌曲'}</small>
            <span>{row?.title || '—'}</span>
          </div>
          {columns.map((key, i) => (
            <div key={i}>
              <small>{labelOf(key, en)}</small>
              <span>{row ? cell(row, key, en) : '—'}</span>
            </div>
          ))}
        </div>
        {(['a', 'b'] as const).map((key, i) => (
          <label key={key}>
            {en ? 'Column ' + (i + 1) : '信息列 ' + (i + 1)}
            <select
              value={layout[key]}
              onChange={(e) => set(chooseColumn(layout, key, e.target.value as MusicColumn))}
            >
              {layoutOptions.map((id) => (
                <option key={id} value={id}>
                  {labelOf(id, en)}
                </option>
              ))}
            </select>
          </label>
        ))}
        <label>
          {en ? 'Row height' : '列表密度'}
          <select
            value={layout.density}
            onChange={(e) => set({ ...layout, density: e.target.value as MusicLayout['density'] })}
          >
            <option value="auto">{en ? 'Follow app' : '跟随应用'}</option>
            <option value="roomy">{en ? 'Comfortable' : '舒适'}</option>
            <option value="standard">{en ? 'Standard' : '标准'}</option>
            <option value="tight">{en ? 'Compact' : '紧凑'}</option>
          </select>
        </label>
        {columns.length ? (
          <Slider
            label={en ? 'Title width' : '歌曲列宽度'}
            min={32}
            max={66}
            unit="%"
            value={layout.width}
            change={(width) => set({ ...layout, width })}
          />
        ) : (
          <div className="music-field">
            <span>{en ? 'Title width' : '歌曲列宽度'} · 100%</span>
            <small>{en ? 'Show an extra column to adjust the width.' : '显示信息列后可调整宽度。'}</small>
          </div>
        )}
        <small className="music-layout-note">
          {en
            ? 'Selecting a field already in use swaps the two columns. Follow app uses the app’s list density. Apply saves this layout for local songs on this device.'
            : '选中另一列已有的字段会交换两列。「跟随应用」沿用全局列表密度。点击「应用」保存，仅影响这台设备上的本地歌曲列表。'}
        </small>
      </div>
      <div className="music-end">
        <button className="pill" type="button" onClick={() => set(defaults)}>
          <Icon name="resetLayout" size={15} />
          {en ? 'Reset' : '恢复默认'}
        </button>
        <button className="pill primary"><Icon name="apply" size={15} />{en ? 'Apply' : '应用'}</button>
      </div>
    </form>
  )
}
