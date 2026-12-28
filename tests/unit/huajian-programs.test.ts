import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { expect, it, vi } from 'vitest'
import { bindInputs, claim, discard, matchesInputs, primePrograms, usesBlocks } from '../../src/folia/huajianPrograms'

function context() {
  const driver = {
    isContextLost: vi.fn(() => false),
    getExtension: vi.fn().mockReturnValue({ COMPLETION_STATUS_KHR: 91 }),
    getProgramParameter: vi.fn().mockReturnValue(true),
    fenceSync: vi.fn(() => ({})),
    deleteSync: vi.fn(),
    clientWaitSync: vi.fn().mockReturnValue(0),
    SYNC_GPU_COMMANDS_COMPLETE: 1,
    TIMEOUT_EXPIRED: 2,
    bindAttribLocation: vi.fn(),
    deleteProgram: vi.fn(),
    deleteShader: vi.fn(),
    flush: vi.fn()
  }
  return { gl: driver as unknown as WebGL2RenderingContext, driver }
}

function link() {
  return { e: {} as WebGLShader, s: {} as WebGLShader, i: {} as WebGLProgram }
}
const program = { _key: 0 }

it('prebinds sorted ES 1.00 inputs, verifying the active set before avoiding a second link', () => {
  const { gl, driver } = context()
  const { i } = link()
  const vertex = '#define in attribute\n in vec2 aUV;\n attribute highp vec4 aColor;\n'
  bindInputs(gl, i, vertex)
  expect(driver.bindAttribLocation.mock.calls).toEqual([[i, 0, 'aColor'], [i, 1, 'aUV']])
  expect(matchesInputs(i, ['aUV', 'aColor'])).toBe(true)
  bindInputs(gl, i, vertex)
  expect(matchesInputs(i, ['aColor'])).toBe(false)
  bindInputs(gl, i, vertex)
  expect(matchesInputs(i, ['aPosition', 'aColor'])).toBe(false)
  expect(usesBlocks({ vertex, fragment: 'void main() {}' })).toBe(false)
})

it('keeps explicit layouts and versioned stages on the original reflection path', () => {
  const { gl, driver } = context()
  const shader = '#  version 300 es\nin vec2 aPosition;'
  bindInputs(gl, link().i, shader)
  expect(driver.bindAttribLocation).not.toHaveBeenCalled()
  expect(usesBlocks({ vertex: shader, fragment: '' })).toBe(true)
  expect(usesBlocks({ vertex: '', fragment: '/* text */ #version 300 es' })).toBe(true)
})

it('does not instantiate shaders on drivers without parallel compilation or after context loss', () => {
  const { gl, driver } = context()
  driver.getExtension.mockReturnValueOnce(null)
  const candidates = vi.fn(() => [program])
  expect(primePrograms(gl, candidates, link)).toBeUndefined()
  driver.isContextLost.mockReturnValue(true)
  expect(primePrograms(gl, candidates, link)).toBeUndefined()
  expect(candidates).not.toHaveBeenCalled()
  expect(driver.getExtension).toHaveBeenCalledTimes(1)
})

it('submits a program once per GL context and waits without synchronously blocking', () => {
  const { gl, driver } = context()
  const job = link()
  const compile = vi.fn(() => job)
  driver.clientWaitSync.mockReturnValueOnce(driver.TIMEOUT_EXPIRED)
  driver.getProgramParameter.mockReturnValueOnce(false)
  const ready = primePrograms(gl, () => [undefined, program, { ...program }], compile)!
  expect(compile).toHaveBeenCalledTimes(1)
  expect(driver.flush).toHaveBeenCalledOnce()
  expect(ready(false)).toBe(false)
  expect(driver.clientWaitSync).toHaveBeenCalledWith(driver.fenceSync.mock.results[0].value, 0, 0)
  expect(driver.getProgramParameter).not.toHaveBeenCalled()
  expect(ready(false)).toBe(false)
  expect(driver.getProgramParameter).toHaveBeenCalledWith(job.i, 91)
  expect(ready(false)).toBe(true)
  expect(driver.deleteSync).toHaveBeenCalledOnce()
  expect(claim(context().gl, program)).toBeUndefined()
  expect(claim(gl, program)).toBe(job)
  expect(claim(gl, program)).toBeUndefined()
  discard(gl)
  expect(driver.deleteProgram).not.toHaveBeenCalled()
})

it('releases only unused programs when leaving during initialization and never polls a retired batch', () => {
  const { gl, driver } = context()
  const jobs = [link(), link()]
  const ready = primePrograms(gl, () => [program, { _key: 1 }], (_, p) => jobs[Number(p._key)])!
  expect(claim(gl, program)).toBe(jobs[0])
  discard(gl)
  discard(gl)
  expect(ready(false)).toBe(true)
  expect(driver.clientWaitSync).not.toHaveBeenCalled()
  expect(driver.deleteSync).toHaveBeenCalledOnce()
  expect(driver.deleteProgram.mock.calls).toEqual([[jobs[1].i]])
  expect(driver.deleteShader.mock.calls).toEqual([[jobs[1].e], [jobs[1].s]])
})

it('bounds waiting, and avoids polling or deleting invalid objects after loss', () => {
  const { gl, driver } = context()
  const expired = primePrograms(gl, () => [program], link)!
  expect(expired(true)).toBe(true)
  expect(driver.clientWaitSync).not.toHaveBeenCalled()
  expect(driver.getProgramParameter).not.toHaveBeenCalled()
  const ready = primePrograms(gl, () => [program], link)!
  expect(driver.deleteSync).toHaveBeenCalledOnce()
  driver.isContextLost.mockReturnValue(true)
  expect(ready(false)).toBe(true)
  discard(gl)
  expect(driver.deleteSync).toHaveBeenCalledOnce()
  expect(driver.deleteProgram).toHaveBeenCalledOnce()
  expect(claim(gl, program)).toBeUndefined()
})

it('cleans up earlier submissions if another shader cannot be prepared', () => {
  const { gl, driver } = context()
  expect(() => primePrograms(gl, () => [program, { _key: 1 }], (_, p) => {
    if (p._key) throw Error('compiler')
    return link()
  })).toThrow('compiler')
  expect(driver.deleteShader).toHaveBeenCalledTimes(2)
  expect(driver.deleteProgram).toHaveBeenCalledOnce()
  expect(claim(gl, program)).toBeUndefined()
})

it('花笺只缓存着色器精度，探测画布立即释放，再次查询无需重新创建', async () => {
  const startup = '../../src/folia/visualizerStartup.mjs'
  const { adaptVisualizerStartup } = await import(startup)
  const file = 'third-party/folia/mods/community/huajian/vendor/pixi.min.mjs'
  const code = adaptVisualizerStartup(readFileSync(file, 'utf8'), file)
  const start = code.indexOf('let _s;function ya()')
  const end = code.indexOf('function qp(', start)
  expect(start).toBeGreaterThan(0)
  expect(end).toBeGreaterThan(start)

  for (const precision of [23, 0, null]) {
    const loseContext = vi.fn()
    const getContext = vi.fn(() => ({
      getExtension: (name: string) => name === 'WEBGL_lose_context' ? { loseContext } : null,
      getShaderPrecisionFormat: () => precision === null ? null : { precision }
    }))
    const j = { get: () => ({ createCanvas: () => ({ getContext }) }) }
    const probe = runInNewContext(code.slice(start, end) + ';[Kp(), Kp(), _s]', { j })
    const expected = precision ? 'highp' : 'mediump'
    expect(probe).toEqual([expected, expected, null])
    expect(getContext).toHaveBeenCalledOnce()
    expect(loseContext).toHaveBeenCalledOnce()
  }
})
