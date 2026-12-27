import { describe, expect, it, vi } from 'vitest'
import { mkdtempDisposableSync, readFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { dialog, type BrowserWindow } from 'electron'
import { ask } from '../../src/main/decision'
import { empty, type Local } from '../../src/shared/model'
import {
  foliaFingerprints, foliaRecord, mappedThemes, paletteTheme, readFolia, restorableFingerprint, type ThemeRecord
} from '../../src/main/integrations/foliaArchive'
import { serverUpdates } from '../../src/main/integrations/foliaMirror'
import { syncThemeLibrary } from '../../src/main/integrations/syncThemeLibrary'

vi.mock('electron', () => ({ dialog: { showSaveDialog: vi.fn() }, safeStorage: {} }))
vi.mock('../../src/main/decision', () => ({ ask: vi.fn() }))

const song = { id: 'item', format: 'FLAC', title: 'Test', artist: 'Host', album: '', duration: 122 } as Local
const stored: ThemeRecord = {
  fingerprint: 'local|test|host|120', source: 'fallback', updatedAt: '2025-01-12T12:01:02Z',
  theme: {
    light: { name: 'Day', backgroundColor: '#ffffff', primaryColor: '#141414', secondaryColor: '#111111',
      accentColor: '#225599', fontStyle: 'serif' },
    dark: { name: 'Night', backgroundColor: '#000000', primaryColor: '#ffffff', secondaryColor: '#dddddd',
      accentColor: '#b3ddff', animationIntensity: 'calm', lyricsIcons: ['sun', 'SUN', 'file://invalid'],
      wordColors: [{ word:'Sample',color:'#eeeeee' }] }
  }
}
describe('Folia theme revisions and local-only decoration export', () => {
  it('keeps original metadata across reloads and only treats exported fields as changes', () => {
    const restored = paletteTheme(stored, true)
    const again = JSON.parse(JSON.stringify(restored))
    const convert = (local: boolean) => foliaRecord(stored.fingerprint, again, local)
    const first = convert(true)
    expect(first).toMatchObject({ updatedAt: stored.updatedAt, source:'fallback',
      theme:{ light:{fontStyle:'serif'},dark:{animationIntensity:'calm', lyricsIcons:['Sun']} } })
    expect(convert(true)).toStrictEqual(first)
    expect(serverUpdates([first],[stored])).toEqual([])
    again.folia.dark.lyricsIcons = ['Moon']
    expect(convert(true)).toMatchObject({ source:'edited',theme:{dark:{lyricsIcons:['Moon']}} })
    expect(convert(false)).toMatchObject({ updatedAt:stored.updatedAt,source:'fallback' })
    expect(JSON.stringify(convert(false))).not.toMatch(/Sample|lyricsIcons/)
    expect(JSON.stringify(serverUpdates([convert(true)],[]))).not.toMatch(/Sample|lyricsIcons/)
    again.folia.dark.accent = '#dddddd'
    expect(convert(false).source).toBe('edited')
  })

  it('writes keywords only to an explicitly selected local file and never on cancellation', async () => {
    using tmp = mkdtempDisposableSync(join(tmpdir(),'lm-theme-export-'))
    const s = empty()
    const theme = paletteTheme(stored,true)
    s.themes = [theme]
    s.prefs.songThemes = { [song.id]:theme.id }
    const save = (name:string) => {
      const filePath = join(tmp.path,name)
      vi.mocked(dialog.showSaveDialog).mockResolvedValueOnce({canceled:false,filePath})
      return filePath
    }
    const write = () => syncThemeLibrary({} as BrowserWindow,s,{[song.id]:song},'write',{themeSession:vi.fn()},vi.fn())
    vi.mocked(ask).mockResolvedValueOnce('alternate')
    vi.mocked(dialog.showSaveDialog).mockResolvedValueOnce({canceled:true,filePath:''})
    await write()
    expect(readdirSync(tmp.path)).toEqual([])
    vi.mocked(ask).mockResolvedValueOnce('confirm')
    const normal = save('normal.zip')
    await write()
    expect(JSON.stringify(readFolia(readFileSync(normal)))).not.toMatch(/Sample|lyricsIcons/)
    vi.mocked(ask).mockResolvedValueOnce('alternate')
    const details = save('details.zip')
    await write()
    expect(vi.mocked(ask).mock.calls.at(-1)?.[0].alternate).toMatch(/装饰|decorations/)
    const result = readFolia(readFileSync(details))
    expect(result.themes[0]).toMatchObject({theme:{dark:{lyricsIcons:['Sun'],wordColors:stored.theme.dark.wordColors}}})
    expect(JSON.stringify(result)).not.toMatch(/file:|invalid/)
  })

  it('handles each known identity, missing metadata, server scope, duplicate matches and unsafe inputs', () => {
    for (const [source, provider] of Object.entries({
      QQ:'qq', NC:'netease', KG:'kugou', KW:'kuwo', MG:'migu', FS:'5sing', QI:'qianqian', QS:'qishui'
    })) {
      const track = {...song,source,remote:{id:123}} as Local
      const candidates = foliaFingerprints(track)
      expect(candidates).toEqual([provider+':id:123',provider+'|test|host|120'])
      expect(candidates.every(restorableFingerprint)).toBe(true)
      const match = mappedThemes([{...stored,fingerprint:(source==='QQ'?'qqmusic':provider)+':id:123'}],[song,track])
      expect(match[0]?.track).toBe(track)
    }
    const t = {...song,artist:'',remote:{navidrome:true, id:'sensitive'}}
    const [fingerprint] = foliaFingerprints(t)
    expect(fingerprint).toBe('navidrome|test|unknown-artist|120')
    expect(mappedThemes([{...stored,fingerprint}],[t,{...t,id:'ambiguous'}])).toEqual([])
    expect(mappedThemes([{...stored,fingerprint}],[t,song])[0].track).toBe(t)
    for (const title of ['','a|b','file:///private','x:y']) expect(foliaFingerprints({...t,title})).toEqual([])
  })
})
