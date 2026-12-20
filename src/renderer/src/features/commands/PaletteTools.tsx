import { active, timestamp } from '../../../../shared/model'
import { numericArgument, parameterName, type Parameter } from './commandQuery'
import type { PaletteContext } from './playerCommands'
import { speedControl } from '../settings/ToneControls'
import { searchModes, searchArgument } from './commandSyntax'
import { sourceName } from '../../../../shared/catalogue'
import { searchSources } from '../catalogue/SearchPanel'
import { Icon } from '../../ui/Controls'

type Props = { ctx: PaletteContext; id: Parameter; text: string; edit: (text: string) => void }
export function PaletteTools({ ctx, id, text, edit }: Props) {
  const { s, en, total, time } = ctx,
    t = active(s)
  const tr = (zh: string, english: string) => (en ? english : zh)
  const prefix = parameterName(id, en) + ' '
  if (Object.hasOwn(searchModes, id)) {
    const [kind] = searchModes[id as keyof typeof searchModes]
    const { source, query } = searchArgument(text)
    return (
      <div
        className="command-options"
        onWheel={(event) => {
          if (event.deltaY) event.currentTarget.scrollLeft += event.deltaY
        }}
      >
        {searchSources(kind).map((site) => (
          <button
            key={site}
            aria-pressed={source === site}
            onClick={() => edit(prefix + (site === source ? '' : '@' + site + ' ') + query)}
          >
            {site === 'ALL' ? tr('全部音源', 'All sources') : sourceName(site)}
          </button>
        ))}
      </div>
    )
  }
  if (id === 'queue') {
    const change = (flag: string) =>
      edit(prefix + '--' + flag + ' ' + text.replace(/(^|\s)--\S*/g, ' ').trim())
    const facet = (name: string) => edit(prefix + (text ? text + ' ' : '') + '@' + name + ':')
    return (
      <div className="command-options">
        <button onClick={() => facet('artist')}><Icon name="artistSearch" size={15} />@artist</button>
        <button onClick={() => facet('album')}><Icon name="albumSearch" size={15} />@album</button>
        {(
          [
            ['next', 'queueMoveNext', '下一首', 'Play next'],
            ['end', 'queueMoveEnd', '队尾', 'End'],
            ['remove', 'queueRemove', '移除', 'Remove']
          ] as const
        ).map(([flag, icon, zh, english]) => (
          <button key={flag} aria-pressed={text.includes('--' + flag)} onClick={() => change(flag)}>
            <Icon name={icon} size={15} />
            {tr(zh, english)}
          </button>
        ))}
        {text && <button onClick={() => edit(prefix)}><Icon name="clearFilters" size={15} />{tr('清除', 'Clear')}</button>}
      </div>
    )
  }
  if (id === 'sleep')
    return (
      <div className="command-options">
        {[10, 20, 30, 45, 60, 90].map((n) => (
          <button key={n} onClick={() => edit(prefix + '--on ' + n)}>
            {n} {tr('分', 'min')}
          </button>
        ))}
        <button onClick={() => edit(prefix + '--off')}><Icon name="cancelTimer" size={15} />{tr('取消定时', 'Turn off')}</button>
        <button onClick={() => ctx.open('sleepTimer')}><Icon name="sleepOptions" size={15} />{tr('更多设置', 'More options')}</button>
      </div>
    )
  if (id !== 'seek' && id !== 'volume' && id !== 'speed' && id !== 'offset' && id !== 'pitch') return null
  const speed = speedControl(ctx)
  const maxSpeed = speed.override ? 3 : 2
  const volume = Math.round(
    100 * (t?.video && s.prefs.separateVideoVolume ? s.prefs.videoVolume : s.prefs.volume)
  )
  const [min, max, step, initial] = {
    volume: [0, 100, 1, volume],
    speed: [0.5, maxSpeed, 0.05, speed.value],
    seek: [0, total, 1, time],
    offset: [-60, 60, 0.1, s.prefs.offset],
    pitch: [-12, 12, 1, s.prefs.pitch]
  }[id]
  const current = numericArgument(id, text, maxSpeed, volume) ?? initial
  const value = Math.min(max, Math.max(min, current))
  const caption = (value: number) =>
    id === 'seek'
      ? timestamp(value)
      : value + (id === 'volume' ? '%' : id === 'speed' ? '×' : id === 'offset' ? ' s' : '')
  const update = (n: number) => edit(prefix + Number(Math.min(max, Math.max(min, n)).toFixed(2)))
  return (
    <div className="command-options parameter-control">
      <button aria-label={tr('减少', 'Decrease')} onClick={() => update(value - step)}>
        <Icon name="decrease" size={15} />
      </button>
      <input
        type="range"
        aria-label={parameterName(id, en)}
        aria-valuetext={caption(value)}
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => update(e.target.valueAsNumber)}
      />
      <button aria-label={tr('增加', 'Increase')} onClick={() => update(value + step)}>
        <Icon name="add" size={15} />
      </button>
      <output>{caption(value)}</output>
    </div>
  )
}
