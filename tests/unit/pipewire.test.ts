import { expect, it, vi } from 'vitest'
import { commandSchema } from '../../src/main/commands'
import { createPipewireProbe, pipewireReading } from '../../src/main/playback/pipewire'
import { pipewireSummary } from '../../src/renderer/src/features/settings/PipeWire'

function node(id: number, props: object, format = 'F32LE') {
  return { id, type: 'PipeWire:Interface:Node', info: { props, params: {
    Format: [{ format, rate: 48000, channels: 2 }],
    Props: [{ mute: false, softMute: true, volume: 0.75 }]
  } } }
}
const link = (a: number, b: number, state = 'active') => ({
  id: 900 + a + b, type: 'PipeWire:Interface:Link', info: { state,
    props: { 'link.output.node': String(a), 'link.input.node': String(b) } }
})
const client = { id: 9, type: 'PipeWire:Interface:Client', info: { props: { 'application.process.id': '38501' } } }
const stream = node(1, { 'client.id': 9, 'media.class': 'Stream/Output/Audio', 'media.name': 'SECRET' })
const device = node(4, { 'media.class': 'Audio/Sink', 'device.id': '19', 'device.name': 'SECRET' }, 'S24LE')
const direct = [client, stream, device, link(1,4)]
const inspect = (rows: unknown) => pipewireReading(rows, new Set([38501]))

it('requires main session input and accepts no command or executable overrides', () => {
  const req = { type: 'pipewireProbe', session: 2 }
  expect(commandSchema.safeParse(req).success).toBe(true)
  expect(commandSchema.safeParse({ ...req, file: 'other' }).success).toBe(false)
  expect(commandSchema.safeParse({ ...req, session: -1 }).success).toBe(false)
})
it('deduplicates stereo links, reports other inputs, excludes labels, pids and dead paths', () => {
  const reading = inspect([...direct, link(1,4), link(1,5,'paused'), link(12,4), link(11,4,'error'),
    { id: 88, type: 'PipeWire:Interface:Metadata', info: { props: { 'metadata.name': 'settings' } },
      metadata: [{ key: 'clock.rate', value: '96000' }] }])
  expect(reading).toMatchObject({ status: 'ok', device: { format: 'S24LE', rate: 48000, muted: true,
    channels: 2, volume: 0.75 }, filters: 0, otherInputs: 1, clock: 96000 })
  expect(JSON.stringify(reading)).not.toMatch(/38501|SECRET/)
  expect(pipewireSummary(reading, true)).toContain('Other device inputs 1')
  expect(pipewireSummary(reading, false)).toContain('图时钟设置 96000 Hz')
})
it('walks a filter group and does not call a virtual sink a hardware device', () => {
  const entry = node(2, { 'media.class': 'Audio/Sink', 'node.link-group': 'equalizer' })
  const out = node(3, { 'node.link-group': 'equalizer' })
  const graph = [client, stream, link(1,2), entry, out, device]
  expect(inspect([...graph, link(3,4)])).toMatchObject({ status:'ok', filters: 1, device: { format: 'S24LE' } })
  for (const items of [graph, [...graph,link(3,1)], [...graph,link(3,8)]])
    expect(pipewireSummary(inspect(items), false)).toContain('设备未知')
})
it('never guesses by title, arbitrary format text, malformed data or ambiguous routing', () => {
  expect(inspect([stream,device,link(1,4)])).toEqual({status:'missing'})
  expect(inspect([...direct,link(1,8)])).toEqual({status:'ambiguous'})
  expect(inspect([...direct,node(6,{'application.process.id':38501,'media.class':'Stream/Output/Audio'}),link(6,4)]))
    .toEqual({status:'ambiguous'})
  expect(inspect({})).toEqual({status:'unavailable'})
  expect(JSON.stringify(inspect([null,client,stream,link(1,3),node(3,{'device.id':1,'media.class':'Audio/Sink'},'SECRET')])))
    .not.toContain('SECRET')
})
it('avoids probes outside Linux, coalesces concurrent reads and sanitizes exceptions', async () => {
  const dump = vi.fn(async () => JSON.stringify(direct))
  const pids = () => [38501]
  expect(await createPipewireProbe('win32',pids,dump)()).toEqual({status:'unsupported'})
  expect(dump).not.toHaveBeenCalled()
  const probe = createPipewireProbe('linux',pids,dump)
  const pair = await Promise.all([probe(),probe()])
  expect(pair).toEqual([inspect(direct),inspect(direct)])
  expect(dump).toHaveBeenCalledTimes(1)
  expect(await createPipewireProbe('linux',pids,async () => 'SECRET')()).toEqual({status:'unavailable'})
  expect(await createPipewireProbe('linux',pids,async () => { throw { killed: true } })()).toEqual({status:'timeout'})
})
