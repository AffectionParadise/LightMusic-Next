import { usePreviewExit } from '../../lib/Interactions'
import { Icon } from '../../ui/Controls'
import { useId, useState } from 'react'
import type { Point, ProcessReading, SampleSummary } from '../../../../shared/developer'

const series = {
  working: ['工作集', 'Working set'],
  privateMB: ['全部专用内存', 'App private'],
  renderer: ['主界面专用内存', 'UI private'],
  heap: ['JS 堆', 'JS heap'],
  cpu: ['CPU', 'CPU'],
  rendererFds: ['界面文件描述符', 'UI descriptors'],
  gpuFds: ['GPU 文件描述符', 'GPU descriptors']
}
type Key = keyof typeof series
const roles: Record<string, string> = {
  Renderer: '主界面',
  Browser: '主进程',
  GPU: 'GPU',
  Utility: '辅助进程',
  Tab: '其他页面'
}
const clock = (at: number) => new Date(at).toTimeString().slice(0, 8)
const number = (v: number | null) =>
  v == null ? '—' : v.toLocaleString('en-US', { maximumFractionDigits: 1 })
type Props = { points: Point[]; summary?: SampleSummary; processes: ProcessReading[]; en: boolean; clear: () => void }
export function MemoryChart({ points, summary, processes, en, clear }: Props) {
  const cn = (zh: string, eng: string) => (en ? eng : zh)
  const [metric, pick] = useState<Key>('working')
  const [cursor, highlight] = useState<number>()
  usePreviewExit(cursor !== undefined, () => highlight(undefined))
  const gradient = useId()
  const latest = points.at(-1)
  if (!latest)
    return (
      <p className="dev-note" role="status">
        {cn('等待首个采样…', 'Waiting for the first sample…')}
      </p>
    )
  const count = points.length
  const values = points.flatMap((p) => (p[metric] == null ? [] : [p[metric]]))
  const high = Math.max(...values)
  const low = Math.min(...values)
  // Frame the observed range, leaving some headroom for changes between samples.
  const pad = Math.max(1, high * 0.01, (high - low) * 0.14)
  const floor = Math.max(0, Math.floor(low - pad))
  const ceiling = Math.ceil(high + pad)
  const span = Math.max(1, latest.at - points[0].at)
  const unit = metric === 'cpu' ? '%' : metric.endsWith('Fds') ? '' : ' MiB'
  const x = (p: Point) => (count === 1 ? 0 : ((p.at - points[0].at) / span) * 600)
  const y = (p: Point) => 108 - (((p[metric] ?? 0) - floor) / (ceiling - floor)) * 104
  const point =
    cursor === undefined
      ? latest
      : points.reduce((best, p) => (Math.abs(x(p) - cursor) < Math.abs(x(best) - cursor) ? p : best))
  const runs: string[][] = []
  let open = false
  for (const p of points) {
    if (p[metric] == null) {
      open = false
      continue
    }
    if (!open) runs.push([])
    runs.at(-1)!.push(x(p).toFixed(1) + ',' + y(p).toFixed(1))
    open = true
  }
  const session = summary?.[metric]
  const stats = [
    [cursor == null ? cn('当前', 'Current') : clock(point.at), point[metric]],
    [cn('峰值', 'Peak'), session?.high ?? high],
    [cn('最低', 'Low'), session?.low ?? low],
    [cn('平均', 'Average'), session?.mean ?? values.reduce((a, b) => a + b, 0) / values.length]
  ] as const
  return (
    <div className="dev-monitor">
      <div className="dev-bar">
        <select
          value={metric}
          onChange={(e) => pick(e.target.value as Key)}
          aria-label={cn('监控指标', 'Metric')}
        >
          {(Object.keys(series) as Key[])
            .filter((k) => !k.endsWith('Fds') || points.some((p) => p[k] != null))
            .map((k) => (
              <option key={k} value={k} disabled={!points.some((p) => p[k] != null)}>
                {series[k][en ? 1 : 0]}
                {!points.some((p) => p[k] != null) ? cn(' · 不可用', ' · N/A') : ''}
              </option>
            ))}
        </select>
        <small>
          {count} {cn('次采样', 'samples')}
          {session && <> · {cn('全程统计','Session stats')} {session.count}</>}
        </small>
        <button onClick={clear}>
          <Icon name="memoryClear" size={14} />
          {cn('清空曲线', 'Clear chart')}
        </button>
      </div>
      {values.length > 0 ? (
        <div className="dev-plot">
          <div className="dev-stats">
            {stats.map(([name, value], i) => (
              <div key={i}>
                <small>{name}</small>
                <strong>
                  {number(value)}
                  <span>{value != null && unit}</span>
                </strong>
              </div>
            ))}
          </div>
          <div className="dev-trend">
            <div aria-hidden>
              <small>{number(ceiling)}</small>
              <small>{number(floor)}</small>
            </div>
            <svg
              viewBox="0 0 600 112"
              preserveAspectRatio="none"
              role="img"
              aria-label={series[metric][en ? 1 : 0]}
              onPointerMove={(event) => {
                const b = event.currentTarget.getBoundingClientRect()
                highlight(((event.clientX - b.left) * 600) / b.width)
              }}
              onPointerLeave={() => highlight(undefined)}
            >
              <defs>
                <linearGradient id={gradient} x1="0" x2="0" y1="0" y2="1">
                  <stop stopColor="currentColor" stopOpacity=".3" />
                  <stop offset="100%" stopColor="currentColor" stopOpacity=".01" />
                </linearGradient>
              </defs>
              {[18, 48, 78, 108].map((v) => (
                <path
                  key={v}
                  d={'M0 ' + v + 'H600'}
                  stroke="currentColor"
                  opacity=".18"
                  strokeDasharray="3 5"
                />
              ))}
              {runs.map((run, i) => (
                <g key={i}>
                  <polygon
                    points={
                      run[0].split(',')[0] +
                      ',108 ' +
                      run.join(' ') +
                      ' ' +
                      run.at(-1)!.split(',')[0] +
                      ',108'
                    }
                    fill={'url(#' + gradient + ')'}
                  />
                  <polyline
                    points={run.join(' ')}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    vectorEffect="non-scaling-stroke"
                  />
                </g>
              ))}
              {point[metric] != null && (
                <>
                  <path d={'M' + x(point) + ' 0V108'} opacity=".4" stroke="currentColor" />
                  <circle r="4" fill="currentColor" cx={x(point)} cy={y(point)} />
                </>
              )}
            </svg>
          </div>
          <div>
            <small>{clock(points[0].at)}</small>
            <small>{clock(latest.at)}</small>
          </div>
        </div>
      ) : (
        <p>{cn('当前系统不提供此数据', 'This measurement is unavailable.')}</p>
      )}
      <details className="dev-processes">
        <summary>
          {cn('分进程', 'Processes')} · {processes.length} · CPU {number(latest.cpu)}%
        </summary>
        <div>
          <table>
            <thead>
              <tr>
                <th>{cn('进程', 'Process')}</th>
                <th>PID</th>
                <th>CPU</th>
                <th>{cn('工作集', 'Working set')}</th>
                <th>{cn('专用', 'Private')}</th>
              </tr>
            </thead>
            <tbody>
              {[...processes]
                .sort((a, b) => b.working - a.working)
                .map((row) => (
                  <tr key={row.pid}>
                    <td>{en ? row.role : (roles[row.role] ?? row.role)}</td>
                    <td>{row.pid}</td>
                    <td>{number(row.cpu)}%</td>
                    <td>{number(row.working)}</td>
                    <td>{number(row.privateMB)}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
        <p className="dev-note">
          {cn(
            '内存单位为 MiB，横线表示系统未提供数据。工作集可能含进程间共享的内存。',
            'Memory in MiB. A dash means unavailable. Working sets may include shared pages.'
          )}
        </p>
      </details>
    </div>
  )
}
