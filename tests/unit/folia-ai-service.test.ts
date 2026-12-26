import { mkdtempDisposableSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { cancelFoliaAi, configureFoliaAi, clearFoliaAiKey, loadFoliaUsage, foliaAiStatus, discoverFoliaAiModels, requestFoliaAi } from '../../src/main/integrations/foliaAi'
import { validFoliaAiEndpoint } from '../../src/shared/foliaAi'

it('accepts HTTPS and loopback endpoints while rejecting credentialed URLs', () => {
  expect(validFoliaAiEndpoint('https://api.example.com/v1')).toBe(true)
  expect(validFoliaAiEndpoint('http://127.0.0.1:4312')).toBe(true)
  expect(validFoliaAiEndpoint('http://192.168.1.2:4312')).toBe(false)
  expect(validFoliaAiEndpoint('https://user:pass@example.com')).toBe(false)
})

it('sends an OpenAI-compatible request without exposing credentials in the body', async () => {
  configureFoliaAi({ endpoint: 'http://127.0.0.1:4312', model: 'test-model', enabled: true }, 'secret-key')
  let request: Request | undefined
  const raw = await requestFoliaAi('segmentation', { lines: ['夜色刚好'] }, async (input, init) => {
    request = new Request(input, init)
    return new Response(JSON.stringify({ choices: [{ message: { content: '{"lines":[["夜色","刚好"]]}' } }] }), { status: 200 })
  })
  expect(new URL(request!.url).pathname).toBe('/v1/chat/completions')
  expect(request!.headers.get('authorization')).toBe('Bearer secret-key')
  expect(await request!.text()).not.toContain('secret-key')
  expect(JSON.parse(raw)).toEqual({ lines: [['夜色', '刚好']] })
})

it('normalizes provider failures to a safe error code', async () => {
  configureFoliaAi({ endpoint: 'https://api.example.com', model: 'test-model', enabled: true }, 'secret-key')
  await expect(requestFoliaAi('test', {}, async () => new Response('', { status: 429 }))).rejects.toMatchObject({ code: 'rateLimited' })
})

it('does not reuse a key after changing the model target', async () => {
  configureFoliaAi({ endpoint: 'https://api.example.com', model: 'first-model', enabled: true }, 'secret-key')
  configureFoliaAi({ endpoint: 'https://other.example.com', model: 'second-model', enabled: true })
  await expect(requestFoliaAi('test', {}, async () => new Response('', { status: 200 }))).rejects.toMatchObject({ code: 'notConfigured' })
})

it('adapts Gemini native contents and extracts text parts', async () => {
  configureFoliaAi({ provider: 'gemini', endpoint: 'https://generativelanguage.googleapis.com', model: 'gemini-2.0-flash', enabled: true }, 'gemini-key')
  let request: Request | undefined
  const raw = await requestFoliaAi('test', {}, async (input, init) => {
    request = new Request(input, init)
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"ok":true}' }] } }] }), { status: 200 })
  })
  expect(new URL(request!.url).pathname).toBe('/v1beta/models/gemini-2.0-flash:generateContent')
  expect(request!.headers.get('x-goog-api-key')).toBe('gemini-key')
  expect(JSON.parse(raw)).toEqual({ ok: true })
})

it('adapts Anthropic messages and extracts text blocks', async () => {
  configureFoliaAi({ provider: 'anthropic', endpoint: 'https://api.anthropic.com', model: 'claude-3-5-haiku', enabled: true }, 'anthropic-key')
  let request: Request | undefined
  const raw = await requestFoliaAi('test', {}, async (input, init) => {
    request = new Request(input, init)
    return new Response(JSON.stringify({ content: [{ type: 'text', text: '{"ok":true}' }] }), { status: 200 })
  })
  expect(new URL(request!.url).pathname).toBe('/v1/messages')
  expect(request!.headers.get('x-api-key')).toBe('anthropic-key')
  expect(JSON.parse(raw)).toEqual({ ok: true })
})

it('discovers bounded model IDs using the active provider', async () => {
  configureFoliaAi({ endpoint: 'https://api.example.com', model: 'test-model', enabled: true }, 'secret-key')
  let request: Request | undefined
  const models = await discoverFoliaAiModels(async (input, init) => {
    request = new Request(input, init)
    return new Response(JSON.stringify({ data: [{ id: 'first' }, { id: 'second', object: 'model' }, { id: '' }] }), { status: 200 })
  })
  expect(new URL(request!.url).pathname).toBe('/v1/models')
  expect(models.map((item) => item.id)).toEqual(['first', 'second'])
})

it('cancels a running request through its job ID', async () => {
  configureFoliaAi({ endpoint: 'https://api.example.com', model: 'test-model', enabled: true }, 'secret-key')
  const pending = requestFoliaAi('test', {}, async (_input, init) => await new Promise<Response>((_resolve, reject) => {
    init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')))
  }), 'job-1')
  await Promise.resolve()
  expect(cancelFoliaAi('job-1')).toBe(true)
  await expect(pending).rejects.toMatchObject({ code: 'cancelled' })
})

it('discovers Anthropic models before choosing a model and keeps the saved connection intact', async () => {
  const saved = { endpoint: 'https://one.example', model: 'first', enabled: true }
  configureFoliaAi(saved, 'original')
  const probe = { endpoint: 'https://two.example/v1/messages', model: '', provider: 'anthropic' as const }
  await expect(discoverFoliaAiModels(fetch, undefined, probe)).rejects.toMatchObject({ code: 'notConfigured' })
  const models = await discoverFoliaAiModels(async (url, init) => {
    expect(String(url)).toBe('https://two.example/v1/models')
    expect(new Headers(init?.headers).get('x-api-key')).toBe('probe')
    return Response.json({ data: [{ id: 'a' }, { id: 'a' }, { id: ' ' }, { id: 'b' }] })
  }, 'probe', { ...probe, apiKey: 'probe' })
  expect(models.map(m => m.id)).toEqual(['a', 'b'])
  expect(foliaAiStatus(saved)).toMatchObject({ ...saved, provider: 'openai', hasKey: true })
})

it('filters Gemini embedding models and records native usage', async () => {
  const saved = { provider: 'gemini' as const, endpoint: 'https://example.com/v1beta', model: 'demo', enabled: true }
  configureFoliaAi(saved, 'session')
  const before = foliaAiStatus(saved).usage
  const models = await discoverFoliaAiModels(async () => Response.json({ models: [
    { name: 'models/first', supportedGenerationMethods: ['embedContent'] },
    { name: 'models/demo', supportedGenerationMethods: ['generateContent'] }
  ] }))
  expect(models.map(m => m.id)).toEqual(['demo'])
  await requestFoliaAi('test', {}, async () => Response.json({
    candidates: [{ content: { parts: [{ text: '{"ok":true}' }] } }],
    usageMetadata: { promptTokenCount: 7, candidatesTokenCount: 3 }
  }))
  expect(foliaAiStatus(saved).usage).toMatchObject({ promptTokens: before.promptTokens + 7, completionTokens: before.completionTokens + 3 })
})

it('cancels discovery on clearing a key, rejects duplicate job IDs and stops oversized streams', async () => {
  const config = { endpoint: 'https://example.com', enabled: true, model: 'test' }
  configureFoliaAi(config, 'test')
  const pending = discoverFoliaAiModels(async (_url, init) => new Promise((_resolve, reject) => {
    init?.signal?.addEventListener('abort', () => reject(new Error('reset')))
  }), 'probe')
  await expect(discoverFoliaAiModels(fetch, 'probe')).rejects.toMatchObject({ code: 'busy' })
  clearFoliaAiKey()
  await expect(pending).rejects.toMatchObject({ code: 'cancelled' })
  configureFoliaAi(config, 'again')
  let stopped = false
  await expect(requestFoliaAi('test', {}, async () => new Response(new ReadableStream({
    pull(controller) { controller.enqueue(new Uint8Array(524288)) },
    cancel() { stopped = true }
  })))).rejects.toMatchObject({ code: 'truncated' })
  expect(stopped).toBe(true)
})

it('retains the daily quota across profile reloads, including tests and failed requests', async () => {
  const temp = mkdtempDisposableSync(join(tmpdir(), 'lm-ai-budget-'))
  try {
    loadFoliaUsage(temp.path)
    const settings = { endpoint: 'https://example.com', enabled: true, model: 'test', dailyLimit: 1 }
    configureFoliaAi(settings, 'key')
    await expect(requestFoliaAi('test', {}, async () => new Response('', { status: 403 }))).rejects.toMatchObject({ code: 'denied' })
    loadFoliaUsage(temp.path)
    expect(foliaAiStatus(settings).usage.requests).toBe(1)
    await expect(requestFoliaAi('theme', {}, async () => new Response(''))).rejects.toMatchObject({ code: 'quota' })
  } finally {
    temp.remove()
  }
})
