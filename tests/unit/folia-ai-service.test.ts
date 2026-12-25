import { expect, it } from 'vitest'
import { configureFoliaAi, requestFoliaAi } from '../../src/main/integrations/foliaAi'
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
