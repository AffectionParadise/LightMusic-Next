import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { safeStorage } from 'electron'
import { Accounts } from '../../src/main/integrations/accounts'
import { foliaRecord } from '../../src/main/integrations/foliaArchive'
import { bucketSummary } from '../../src/main/integrations/foliaMirror'
import { validConnectionAction } from '../../src/shared/connections'
import { empty } from '../../src/shared/model'
import catalog from '../../src/shared/catalog.json'

vi.mock('electron', () => ({ safeStorage: {
  isAsyncEncryptionAvailable: async () => true, getSelectedStorageBackend: () => 'test',
  encryptStringAsync: async (text: string) => Buffer.from(text),
  decryptStringAsync: vi.fn(async (data: Buffer) => ({ result: data.toString() }))
} }))
vi.mock('../../src/main/decision', () => ({ ask: vi.fn() }))

const connect = { type: 'connect', target: 'sync', address: 'https://fixture.invalid', remember: true, secret: 'sample' } as const
const grant = { type: 'startupThemes', target: 'sync', enabled: true } as const
const apply = vi.fn()
const row = foliaRecord('qq:id:abc.3', catalog.themes[0])
const calls: string[] = []
let profile: string
let revision: string
function accounts() {
  return new Accounts(profile, () => empty().prefs, apply, vi.fn())
}
beforeEach(async () => {
  profile = await mkdtemp(join(tmpdir(), 'lightmusic-preload-'))
  calls.length = 0
  revision = '2025-01-01T00:00:00Z'
  vi.clearAllMocks()
  vi.stubGlobal('fetch', vi.fn(async (url: string, options: RequestInit) => {
    const path = new URL(url).pathname
    calls.push(options.method + ' ' + path)
    const themes = [{ ...row, updatedAt: revision }]
    if (options.redirect !== 'error') throw Error('redirects enabled')
    if (path === '/health') return Response.json({ ok: true })
    if (path === '/themes/manifest') return Response.json({ schemaVersion: 1, bucketCount: 256, buckets: bucketSummary(themes) })
    if (path === '/themes/bucket' && !String(options.body).includes(row.fingerprint)) return Response.json({ themes })
    throw Error('unexpected request')
  }))
})
afterEach(async () => {
  vi.unstubAllGlobals()
  await rm(profile, { force: true, recursive: true })
})

it('validates the dedicated sync action and never opens a saved vault by default', async () => {
  expect(validConnectionAction(grant)).toBe(true)
  for (const patch of [{ enabled: 'yes' }, { target: 'navidrome' }, { address: 'bad' }])
    expect(validConnectionAction({ ...grant, ...patch })).toBe(false)
  const owner = accounts()
  await expect(owner.run(grant)).rejects.toThrow('auth')
  await owner.run(connect)
  await accounts().start()
  expect(calls).toEqual(['GET /health'])
  expect(safeStorage.decryptStringAsync).not.toHaveBeenCalled()
  await owner.run({ ...connect, remember: false })
  await expect(owner.run(grant)).rejects.toThrow('auth')
})

it('loads once into memory, reuses identical buckets and fetches just the changed bucket', async () => {
  const owner = accounts()
  await owner.run(connect)
  await owner.run(grant)
  const resumed = accounts()
  await resumed.start()
  await resumed.start()
  expect(resumed.view.sync).toMatchObject({ savedSession: true, cachedThemes: 1, startupThemes: true, busy: false })
  expect(calls).toEqual(['GET /health', 'GET /health', 'GET /themes/manifest', 'POST /themes/bucket'])
  await resumed.themeSession().refresh()
  revision = '2025-02-01T00:00:00Z'
  expect((await resumed.themeSession().refresh())[0].updatedAt).toBe(revision)
  expect(calls.slice(4)).toEqual(['GET /themes/manifest', 'GET /themes/manifest', 'POST /themes/bucket'])
  expect(apply).not.toHaveBeenCalled()
})

it.each(['disable', 'disconnect', 'forget'] as const)('%s revokes the next startup', async action => {
  const owner = accounts()
  await owner.run(connect)
  await owner.run(grant)
  await owner.run(action === 'disable' ? { ...grant, enabled: false } : { type: action, target: 'sync' })
  const resumed = accounts()
  await resumed.start()
  expect(resumed.view.sync).toMatchObject({ startupThemes: false, saved: action !== 'forget' })
  expect(calls).toEqual(['GET /health'])
})

it('refuses changed credentials before sending a request and permits revocation offline', async () => {
  const owner = accounts()
  await owner.run(connect)
  await owner.run(grant)
  const file = join(profile, 'integration-sync.bin')
  await writeFile(file, (await readFile(file, 'utf8')).replace('fixture', 'changed'))
  const resumed = accounts()
  await resumed.start()
  expect(resumed.view.sync.startupFailed).toBe(true)
  expect(calls).toEqual(['GET /health'])
  await resumed.run({ ...grant, enabled: false })
  expect(resumed.view.sync.startupThemes).toBe(false)
})

it('keeps local visuals and authorization intact through a disconnected launch and the next successful restart', async () => {
  const owner = accounts()
  await owner.run(connect)
  await owner.run(grant)
  owner.stop()
  const prefs = empty().prefs
  prefs.style = 'sonnet'
  prefs.foliaDisplay = { ...prefs.foliaDisplay, subtitleOpacity: 0.37 }
  const before = structuredClone(prefs)
  const launch = () => new Accounts(profile, () => prefs, apply, vi.fn())
  vi.mocked(fetch).mockRejectedValueOnce(new TypeError('Offline'))
  const disconnected = launch()
  await disconnected.start()
  expect(disconnected.view.sync).toMatchObject({startupThemes:true,startupFailed:true,busy:false})
  expect(disconnected.view.sync.cachedThemes).toBeUndefined()
  expect(prefs).toEqual(before)
  disconnected.stop()
  const recovered = launch()
  await recovered.start()
  expect(recovered.view.sync).toMatchObject({startupThemes:true,cachedThemes:1,busy:false})
  expect(calls).toEqual(['GET /health','GET /health','GET /themes/manifest','POST /themes/bucket'])
  expect(apply).not.toHaveBeenCalled()
  expect(prefs).toEqual(before)
  recovered.stop()
})

it('surfaces failed reads without applying settings or installing a partial mirror', async () => {
  const owner = accounts()
  await owner.run(connect)
  await owner.run(grant)
  vi.mocked(fetch).mockResolvedValueOnce(Response.json({ ok: true })).mockResolvedValueOnce(Response.json({}))
  const resumed = accounts()
  await resumed.start()
  expect(resumed.view.sync).toMatchObject({ startupFailed: true, busy: false })
  expect(resumed.view.sync.cachedThemes).toBeUndefined()
  expect(apply).not.toHaveBeenCalled()
  await resumed.themeSession().refresh()
  expect(resumed.view.sync).toMatchObject({ startupFailed: false, cachedThemes: 1 })
})
