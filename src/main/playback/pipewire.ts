import { execFile } from 'node:child_process'
import type { PipeWireFormat, PipeWireReading } from '../../shared/pipewire'

type Fields = Record<string, unknown>
function fields(value: unknown): Fields {
  return typeof value === 'object' && value && !Array.isArray(value) ? value as Fields : {}
}
function integer(value: unknown, max = 0xffffffff) {
  if (typeof value === 'string' && /^\d{1,10}$/.test(value)) value = Number(value)
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 && value <= max
    ? value : undefined
}
function format(info: Fields): PipeWireFormat {
  const { Format, Props } = fields(info.params)
  const audio = fields(Array.isArray(Format) && Format[0])
  const { volume, mute, softMute } = fields(Array.isArray(Props) && Props[0])
  return {
    rate: integer(audio.rate, 1536000),
    channels: integer(audio.channels, 256),
    format: typeof audio.format === 'string' &&
      /^(?:(?:[SU](?:8|16|24|24_32|32)|F(?:32|64))(?:LE|BE|P)?|DSD(?:U(?:8|16|32)(?:LE|BE)?)?)$/.test(audio.format)
      ? audio.format : undefined,
    muted: mute === true || softMute === true ? true : mute === false ? false : undefined,
    volume: typeof volume === 'number' && volume >= 0 && volume <= 64 ? volume : undefined
  }
}

// Based on Folia 0.8.6's electron/hifi/pipewireProbe.cjs. Electron does not
// set mpv's audio-client-name. Never associate streams by label or default sink.
export function pipewireReading(rows: unknown, own: Set<number>): PipeWireReading {
  if (!Array.isArray(rows) || rows.length > 100000) return { status: 'unavailable' }
  const nodes = new Map<number, Fields>()
  const clients = new Map<number, number>()
  const edges = new Map<number, Set<number>>()
  const groups = new Map<string, Set<number>>()
  let clock: number | undefined
  for (const raw of rows) {
    const row = fields(raw)
    const id = integer(row.id)
    if (!id) continue
    const info = fields(row.info)
    const p = fields(info.props)
    if (row.type === 'PipeWire:Interface:Node') {
      if (nodes.has(id)) return { status: 'ambiguous' }
      nodes.set(id, info)
      const group = p['node.link-group']
      if (typeof group === 'string' && group && group.length <= 256) {
        if (!groups.has(group)) groups.set(group, new Set())
        groups.get(group)!.add(id)
      }
    } else if (row.type === 'PipeWire:Interface:Client') {
      const pid = integer(p['application.process.id'])
      if (pid) clients.set(id, pid)
    } else if (row.type === 'PipeWire:Interface:Link' && info.state === 'active') {
      const from = integer(info['output-node-id'] ?? p['link.output.node'])
      const to = integer(info['input-node-id'] ?? p['link.input.node'])
      if (!from || !to) continue
      if (!edges.has(from)) edges.set(from, new Set())
      edges.get(from)!.add(to)
    } else if (row.type === 'PipeWire:Interface:Metadata' &&
      p['metadata.name'] === 'settings' && Array.isArray(row.metadata)) {
      const item = row.metadata.map(fields).find(i => i.key === 'clock.rate' && (i.subject ?? 0) === 0)
      clock = integer(item?.value, 1536000)
    }
  }
  const streams = [...nodes].filter(([id, node]) => {
    const p = fields(node.props)
    const pid = integer(p['application.process.id']) ?? clients.get(integer(p['client.id']) ?? 0)
    return p['media.class'] === 'Stream/Output/Audio' && !!pid && own.has(pid) && edges.has(id)
  })
  if (streams.length !== 1) return { status: streams.length ? 'ambiguous' : 'missing' }
  const [start, stream] = streams[0]
  const seen = new Set([start])
  let current = start
  let filters = 0
  while (seen.size <= 10) {
    const targets = edges.get(current)
    if (!targets?.size) break
    if (targets.size !== 1) return { status: 'ambiguous' }
    const [to] = targets
    const node = nodes.get(to)
    if (!node || seen.has(to)) break
    seen.add(to)
    const p = fields(node.props)
    const sink = p['media.class'] === 'Audio/Sink' || p['media.class'] === 'Audio/Duplex'
    const group = p['node.link-group']
    if (sink && (integer(p['device.id']) || (!group && (p['device.api'] ||
        /^api\.\w+\./.test(typeof p['factory.name'] === 'string' ? p['factory.name'] : ''))))) {
      const otherInputs = [...edges].filter(([id, ends]) => id !== current && ends.has(to)).length
      return { status: 'ok', stream: format(stream), device: format(node), filters, otherInputs, clock }
    }
    if (edges.has(to)) current = to
    else {
      const members = typeof group === 'string' ? groups.get(group) : undefined
      const outputs = [...(members ?? [])].filter(id => !seen.has(id) && edges.has(id))
      if (outputs.length > 1) return { status: 'ambiguous' }
      if (outputs.length !== 1) break
      current = outputs[0]
      seen.add(current)
    }
    filters++
  }
  // A virtual sink, cycle or incomplete graph is not proof of a hardware path.
  return { status: 'ok', stream: format(stream), filters, clock }
}

export function createPipewireProbe(
  platform: string,
  pids: () => number[],
  dump = () => new Promise<string>((resolve, reject) => {
    execFile('/usr/bin/pw-dump', [], { timeout: 3000, maxBuffer: 16 * 1024 * 1024, encoding: 'utf8' },
      (error, stdout) => error ? reject(error) : resolve(stdout))
  })
) {
  let active: Promise<PipeWireReading> | undefined
  let next = 0
  async function read(): Promise<PipeWireReading> {
    try {
      const own = new Set(pids())
      return pipewireReading(JSON.parse(await dump()), own)
    } catch (error) {
      return { status: fields(error).killed === true ? 'timeout' : 'unavailable' }
    }
  }
  return async (): Promise<PipeWireReading> => {
    if (platform !== 'linux') return { status: 'unsupported' }
    if (active) return active
    if (performance.now() < next) return { status: 'unavailable' }
    next = performance.now() + 750
    active = read().finally(() => { active = undefined })
    return active
  }
}
