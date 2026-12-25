import { expect, it } from 'vitest'
import { cancelFoliaAi, configureFoliaAi, discoverFoliaAiModels, requestFoliaAi } from '../../src/main/integrations/foliaAi'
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
