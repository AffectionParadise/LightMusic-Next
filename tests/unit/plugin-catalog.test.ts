import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { catalogTracks, sourceTier } from '../../src/main/integrations/pluginCatalog'
import { musicQuery } from '../../src/services/integrations/lx'

const worker = readFileSync('src/main/sourceWorker.js', 'utf8')
const music = { id: 'book-1', title: '第一章', artist: '朗读', duration: 90, url: 'https://example.com/?token=private' }
const script = 'a'.repeat(64)
describe('插件独立曲库', () => {
  it('隔离提供方与脚本，拒绝歧义、非曲目、付费和试听，链接与平台参数不进入曲库', () => {
    const sample = { ...music, providerData: { secret: 'never copy' } }
    const rows = catalogTracks(script, [sample, { ...sample, id: '2', type: 'album' }, { title: '无编号' }])
    const [{ track, entity }] = [...rows.values()]
    expect(rows.size).toBe(1)
    const song = { id: 'wy:1', name: '对唱', artists: [{ name: '甲' }, { name: '乙' }],
      album: { name: '专辑' }, duration: 141500 }
    expect([...catalogTracks(script, [song], 'MyGo').values()][0].track)
      .toMatchObject({ artist: '甲 / 乙', album: '专辑', duration: 141.5 })
    expect(entity).toBe(sample)
    expect(track).toMatchObject({ title: '第一章', noDownload: true, restricted: false, remote: { plugin: script } })
    expect(JSON.stringify(track)).not.toMatch(/token|secret|book-1|example/)
    expect(catalogTracks('b'.repeat(64), [music]).has(track.id)).toBe(false)
    for (const input of [{ title: '另一章' }, { isTrial: 1 }, { playable: false }, { __isPaid: true },
      { providerData: { needLogin: true } }, { _src: { music: { vip: 1 } } }]) {
      expect(catalogTracks(script, [music, { ...music, ...input }]).get(track.id)?.track.restricted).toBe(true)
    }
    const ref = { kind: 'track', id: 'x', providerId: 'p', data: { artist: '嘉宾', duration: 62 } }
    expect([...catalogTracks(script, [{ title: '节目', ref }]).values()][0].track)
      .toMatchObject({ artist: '嘉宾', duration: 62 })
  })
  it('独立曲库按声明的档名选档，映射播放也能把高解析请求交给只声明 hires 的插件', async () => {
    const aliases = ['standard', 'high', 'lossless', 'super']
    const resolve = (choices: string[], type: string) => run(
      `module.exports={platform:'qq',supportedQualities:${JSON.stringify(choices)},getMediaSource(s,q){return q}}`,
      { info: { type, entity: { id: 'signal' } } }
    )
    for (const pref of ['hires', 'atmosphere', 'master'] as const) {
      expect(await resolve(aliases, sourceTier(pref, aliases))).toBe('super')
      expect(await resolve(aliases.slice(0, 3), sourceTier(pref, aliases.slice(0, 3)))).toBe('lossless')
    }
    expect(await resolve(aliases, sourceTier(320000, aliases))).toBe('high')
    expect(await resolve(aliases, sourceTier(128000, aliases))).toBe('standard')
    expect(await resolve(['128k', 'hires'], 'flac24bit')).toBe('hires')
    expect(await resolve(['flac24bit', 'super'], 'flac24bit')).toBe('flac24bit')
  })
  it('低码率和高解析度按真实能力选档', () => {
    expect(sourceTier(128000, ['64k', '96k', '320k'])).toBe('96k')
    expect(sourceTier(320000, ['64k', '320k', 'flac'])).toBe('320k')
    expect(sourceTier(999000, ['64k', 'flac', 'hires'])).toBe('flac')
    expect(sourceTier('hires', ['64k', 'flac', 'hires'])).toBe('hires')
  })
})

async function run(raw: string, query: unknown) {
  // 只在此处运行下方固定的测试声明。用户脚本始终在 Chromium 的受限 Worker 中执行。
  const register = runInNewContext('let handler; const sendMessage = () => {};\n' + worker +
    '\n; (async (raw, query) => { await registerSource(raw, { utils:{ crypto:{} } }); return handler(query) })',
    { URL, URLSearchParams })
  return register(raw, query)
}

describe('原生平台编号', () => {
  const base = { id: 'a', title: '歌曲', artist: '作者', album: '专辑', duration: 89, format: 'MP3' }
  it('MusicFree 区分酷狗歌曲哈希和音质哈希，保留不同咪咕编号', async () => {
    const kg = musicQuery({ ...base, source: 'KG', remote: { id: '101', hash: 'normal', hqHash: 'high' } },
      320000, { kg: ['128k', '320k'] })
    expect(kg?.info.musicInfo.hash).toBe('high')
    expect(await run(`module.exports={platform:'kugou',getMediaSource(s,q){
      return {url:[s.id,s._srcOrder[0],s._src.kugou.hash320,s._src.kugou.mixsongid,q].join('/')}
    }}`, kg)).toBe('kugou_normal/kugou/high/101/320k')
    const mg = musicQuery({ ...base, source: 'MG', remote: { id: 'cr', contentId: 'ct', songId: 's' } },
      128000, { mg: ['128k'] })
    expect(await run(`module.exports={platform:'migu',getMediaSource(s){
      return [s.id,s._src.migu.copyrightId,s._src.migu.songId].join('/')
    }}`, mg)).toBe('migu_ct/cr/s')
  })
  it('Ceru 回传原 ref，Baka 使用 entity.providerData 并拒绝受限结果', async () => {
    const qq = musicQuery({ ...base, source: 'QQ', remote: { id: 'mid', mediaMid: 'media', songId: '12' } },
      320000, { tx: ['320k'] })
    const baka = `module.exports={manifest:{sourceId:'qq.v1',kind:'provider',apiVersion:2},
      handlers:{media:{resolve({entity,quality}){return {url:entity.providerData.mediaMid+'/'+quality}}}}}`
    expect(await run(baka, qq)).toBe('media/320k')
    await expect(run(baka.replace('url:', 'isTrial:true,url:'), qq)).rejects.toThrow('Restricted')
    const ceru = `exports.manifest={manifestVersion:3,provides:{providers:[{id:'ceru.qq'}]}}
      exports.activate=ctx=>ctx.providers.register('ceru.qq',{tracks:{
        resolve(r){return {ok:true,data:{url:r.data.mid+'/'+r.id}}}
      }})`
    expect(await run(ceru, qq)).toBe('mid/mid')
    expect(await run(ceru, { info: { type: '128k', entity: { ref: { data: { mid: 'x' }, id: 'r' } } } }))
      .toBe('x/r')
  })
})
