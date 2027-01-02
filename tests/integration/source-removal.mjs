// 在来源目录实际缺失时验证真实 Vite 通配解析，不重命名或编辑当前源码树。
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, cpSync, rmSync, realpathSync } from 'node:fs'
import { join, resolve, dirname, basename } from 'node:path'
import { createServer } from 'vite'
const scratch = resolve('.scratch')
mkdirSync(scratch, { recursive: true })
for (const missing of [
  ['DB'],
  ['HK'],
  ['GG'],
  ['HF'],
  ['WM'],
  ['NC', 'KG', 'XM', 'FA', 'BI', 'DB', 'QS'],
  ['QQ', 'MG', 'KW', 'QI', 'ME', 'HK', 'DT', 'HF', 'GG', 'FS', 'YY', 'LZ'],
  'NC KG QQ KW MG XM QI ME HK DB DT BI HF GG FS YY FA LZ QS WM'.split(' ')
]) {
  const root = mkdtempSync(join(realpathSync(scratch), 'source-check-'))
  const modules = resolve('src/services/sources')
  let server
  try {
    for (const dir of ['services', 'shared', 'core']) {
      cpSync(resolve('src', dir), join(root, 'src', dir), {
        recursive: true,
        filter: (file) => dirname(file) !== modules || !missing.includes(basename(file).toUpperCase())
      })
    }
    server = await createServer({
      root,
      configFile: false,
      logLevel: 'error',
      server: { middlewareMode: true, hmr: false, watch: null },
      optimizeDeps: { noDiscovery: true }
    })
    const load = (path) => server.ssrLoadModule('/src/' + path + '.ts')
    const { installedSources, selectableSources, channels, firstParty, lyricSources, sourceIndex } =
      await load('shared/sources')
    const { sourcesFor, supports, browseKinds } = await load('shared/catalogue')
    const { sourceAdapter } = await load('services/sources/registry')
    const { querySource, pageFor, sourcePage } = await load('services/providers')
    const { lyrics, stream } = await load('services/online')
    const { discover } = await load('services/catalogue/discover')
    const { userInfo } = await load('services/catalogue/userInfo')
    if (missing.includes('HK'))
      await assert.rejects(userInfo('HK', '12345', AbortSignal.timeout(2000)), { message: 'source' })
    else assert.equal(typeof sourceAdapter('HK').userProfile, 'function')
    if (!missing.includes('DB'))
      for (const kind of ['artistId', 'artistPhotosId', 'radioId', 'radioPostersId'])
        assert.ok(sourceAdapter('DB').directBrowse.includes(kind))
    const signal = AbortSignal.timeout(2000)
    assert.deepEqual(
      installedSources,
      Object.keys(channels).filter((id) => !missing.includes(id))
    )
    assert.deepEqual(selectableSources, installedSources.filter((id) => id !== 'WM'))
    assert.equal(firstParty.includes('WM'), !missing.includes('WM'))
    for (const [index, id] of Object.keys(channels).entries()) {
      assert.equal(sourceIndex(id), index)
      if (!missing.includes(id)) {
        assert.equal(typeof sourceAdapter(id).search, 'function')
        continue
      }
      assert.equal(sourceAdapter(id), undefined)
      assert.ok(!firstParty.includes(id) && !lyricSources.includes(id))
      for (const kind of browseKinds) {
        assert.ok(!sourcesFor(kind).includes(id))
        assert.equal(supports(id, kind), false)
      }
      const track = { source: id, remote: { id: '1' } }
      assert.equal(pageFor(track), undefined)
      assert.equal(await sourcePage({ ...track, video: true, remote: { mlogId: '1' } }, signal), undefined)
      assert.equal(await lyrics(track, signal), undefined)
      await assert.rejects(querySource(id, 'test', 1, signal), /source/)
      await assert.rejects(discover('album', 'test', 1, signal, id), /source/)
      await assert.rejects(stream(track, null, signal), /来源/)
    }
    console.log('PASS omitted', missing.join(','), 'remaining', installedSources.join(','))
  } finally {
    await server?.close()
    if (dirname(realpathSync(root)) === realpathSync(scratch) && basename(root).startsWith('source-check-'))
      rmSync(root, { recursive: true, force: true, maxRetries: 3 })
  }
}
