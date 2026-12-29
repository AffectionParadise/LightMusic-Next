import { active, timestamp } from '../../../../shared/model'
import { numericArgument, parameterName, type Parameter } from './commandQuery'
import type { PaletteContext } from './playerCommands'
import { speedControl } from '../settings/ToneControls'
import { searchModes, searchArgument } from './commandSyntax'
import { sourceName } from '../../../../shared/catalogue'
import { searchSources } from '../catalogue/searchOptions'
import { Icon } from '../../ui/Controls'
import { rangeStyle } from '../../ui/Inputs'
import { sourceIcon } from '../tracks/TrackBadges'
import { CommandRail } from './CommandRail'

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
      <CommandRail
        key={kind}
        label={tr('搜索音源', 'Search sources')}
        en={en}
        items={searchSources(kind).map((site) => ({
          key: site,
          label: site === 'ALL' ? tr('全部音源', 'All sources') : sourceName(site),
          icon:
            site === 'ALL' ? (
              <Icon name="allSources" size={16} />
            ) : (
              <span aria-hidden className="command-source" style={sourceIcon(site)} />
            ),
          pressed: (source || 'ALL') === site,
          run: () => edit(prefix + (site === 'ALL' || site === source ? '' : '@' + site + ' ') + query)
        }))}
      />
    )
  }
  if (id === 'queue') {
    const change = (flag: string) =>
      edit(prefix + '--' + flag + ' ' + text.replace(/(^|\s)--\S*/g, ' ').trim())
    const facet = (name: string) => edit(prefix + (text ? text + ' ' : '') + '@' + name + ':')
    const actions = [
      ['next', 'queueMoveNext', '下一首', 'Play next'],
      ['end', 'queueMoveEnd', '队尾', 'End'],
      ['remove', 'queueRemove', '移除', 'Remove']
    ] as const
    return (
      <CommandRail
        key="queue"
        en={en}
        label={tr('队列操作', 'Queue actions')}
        items={[
          {
            key: 'artist',
            label: '@artist',
            icon: <Icon name="artistSearch" size={16} />,
            run: () => facet('artist')
          },
          {
            key: 'album',
            label: '@album',
            icon: <Icon name="albumSearch" size={16} />,
            run: () => facet('album')
          },
          ...actions.map(([flag, icon, zh, english]) => ({
            key: flag,
            label: tr(zh, english),
            icon: <Icon name={icon} size={16} />,
            pressed: text.includes('--' + flag),
            run: () => change(flag)
          })),
          ...(text
            ? [
                {
                  key: 'clear',
                  label: tr('清除', 'Clear'),
                  icon: <Icon name="clearFilters" size={16} />,
                  run: () => edit(prefix)
                }
              ]
            : [])
        ]}
      />
    )
  }
  if (id === 'sleep')
    return (
      <CommandRail
        key="sleep"
        en={en}
        label={tr('定时选项', 'Timer options')}
        items={[
          ...[10, 20, 30, 45, 60, 90].map((n) => ({
            key: String(n),
            label: n + ' ' + tr('分', 'min'),
            run: () => edit(prefix + '--on ' + n)
          })),
          {
            key: 'off',
            label: tr('取消定时', 'Turn off'),
            icon: <Icon name="cancelTimer" size={16} />,
            run: () => edit(prefix + '--off')
          },
          {
            key: 'options',
            label: tr('更多设置', 'More options'),
            icon: <Icon name="sleepOptions" size={16} />,
            run: () => ctx.open('sleepTimer')
          }
        ]}
      />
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
    <div className="command-options parameter-control" data-playback-range={id === 'seek' || id === 'volume' || undefined}>
      <button aria-label={tr('减少', 'Decrease')} onClick={() => update(value - step)}>
        <Icon name={id === 'pitch' ? 'pitchDown' : 'decrease'} size={15} />
      </button>
      <input
        type="range"
        style={rangeStyle(max > min ? (value - min) / (max - min) : 0, min < 0 ? 0.5 : 0)}
        aria-label={parameterName(id, en)}
        aria-valuetext={caption(value)}
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => update(e.target.valueAsNumber)}
      />
      <button aria-label={tr('增加', 'Increase')} onClick={() => update(value + step)}>
        <Icon name={id === 'pitch' ? 'pitchUp' : 'increase'} size={15} />
      </button>
      <output>{caption(value)}</output>
    </div>
  )
}
