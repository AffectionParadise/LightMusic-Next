import { expect, it, vi } from 'vitest'
import { empty, type Local } from '../../src/shared/model'
import { MixInputs } from '../../src/main/playback/mixInputs'

const track = { id: 'a', source: 'QQ' } as Local
const response = () => new Response(null, { headers: { 'content-length': '4' } })

it('缓存提前失效时继续观察同一会话的完整响应，截断时允许新响应接管', async () => {
  const inputs = new MixInputs({ mixInput: vi.fn(async () => undefined) })
  const state = empty()
  const session = String(state.session)
  const pending = inputs.read(track, 'cache', session, new AbortController().signal, false)
  await new Promise((resolve) => setImmediate(resolve))
  const partial = inputs.observe(track, response(), session, state)!
  await partial.write(Uint8Array.of(1))
  await partial.finish(true)
  const writer = inputs.observe(track, response(), session, state)!
  await writer.write(Uint8Array.of(1, 2, 3, 4))
  await writer.finish(true)
  await expect(pending).resolves.toEqual({ bytes: Buffer.from([1, 2, 3, 4]) })
})

it('已取消的读取不再注册观察，切换后旧写入不能给新请求填入录音', async () => {
  const inputs = new MixInputs({ mixInput: vi.fn() })
  const state = empty()
  const session = 'next-' + state.session
  await expect(inputs.read(track, '', session, AbortSignal.abort(), false)).resolves.toBeUndefined()
  const old = inputs.read(track, '', session, new AbortController().signal, false)
  const writer = inputs.observe(track, response(), session, state)!
  inputs.clear()
  const fresh = inputs.read(track, '', session, new AbortController().signal, false)
  await writer.write(Uint8Array.of(1, 2, 3, 4))
  await writer.finish(true)
  expect(inputs.nextRecording).toBeUndefined()
  expect(inputs.observe(track, response(), session, state)).toBeDefined()
  inputs.clear()
  await expect(old).resolves.toBeUndefined()
  await expect(fresh).resolves.toBeUndefined()
})
