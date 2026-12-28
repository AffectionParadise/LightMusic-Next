import { expect, it } from 'vitest'
import { strongBeats } from '../../src/services/analysis/mixModels'
import { empty } from '../../src/shared/model'
import type { ConnectionOptions } from '../../src/shared/connections'
import { foliaSites, compatibleParameters, geminiParameters } from '../../src/shared/foliaProviders'
import { recoverSegmentRows, foliaProject, projectParts } from '../../src/core/foliaProject'
import { lyricSegmentEntries } from '../../src/core/lyricSegmentation'
import { readablePair, songPair } from '../../src/shared/foliaColors'
import { withSongColors } from '../../src/core/foliaPair'
import { resolvePalette } from '../../src/core/palette'
import { readTheme, writeTheme, type Theme } from '../../src/core/theme'
import { foliaRecord, paletteTheme } from '../../src/main/integrations/foliaArchive'
import { stageConfig } from '../../src/main/integrations/stream'
import { FoliaAiError, configureFoliaAi, clearFoliaAiKey, discoverFoliaAiModels, foliaAiStatus, recordAutoFailure, requestFoliaAi } from '../../src/main/integrations/foliaAi'
import { mixSnapshot, stemSamples, stemWindow, summarizeStems, validSummary } from '../../src/core/foliaAnalysis'
import type { MixFeatures } from '../../src/core/mixAnalysis'
import { getDrumHits, setSnapshot, stageAnalysis } from '../../src/folia/analysisSnapshot'

it('round trips FIA occurrence, graphemes, punctuation and word times without importing foreign timing', () => {
  const line = { text: 'a/文 👩‍💻e\u0301', time: 1.5, words: [{ text: 'a/', startTime: 1.5, endTime: 1.91 }] }
  const entries = lyricSegmentEntries([line, line])
  const parts = [['a/', '文 ', '👩‍💻', 'e\u0301'], [line.text]]
  const doc = JSON.parse(foliaProject(entries, parts, 3))
  expect(doc.lyrics.lines[0].words).toEqual(line.words)
  doc.lyrics.lines[0].words = []
  expect(projectParts(JSON.stringify(doc), entries)).toEqual(parts)
  expect(line.words[0].endTime).toBe(1.91)
  doc.lyrics.lines[1].startTime = 4
  expect(() => projectParts(JSON.stringify(doc), entries)).toThrow()
  expect(recoverSegmentRows(JSON.stringify([parts[0], ['wrong']]), [line.text, line.text])).toEqual([parts[0], undefined])
  expect(() => recoverSegmentRows('[]', ['a'])).toThrow()
})

const light = { name: 'Day', backgroundColor: '#ffffff', primaryColor: '#141414', secondaryColor: '#111111', accentColor: '#225599' }
const dark = { name: 'Night', backgroundColor: '#000000', primaryColor: '#ffffff', secondaryColor: '#dddddd',
  accentColor: '#b3ddff', wordColors: [{ word: 'a.*', color: '#eeeeee' }, { word: 'Moon', color: '#eeeeee' }],
  lyricsIcons: ['sun', 'SUN', 'file://demo'] }

it('sanitizes both palettes, keeps the pair in a theme zip and limits cloud output to colors', () => {
  const pair = songPair({ light, dark }, ['a long Moon'])!
  expect(readablePair(pair)).toBe(true)
  expect(pair.dark.lyricsIcons).toEqual(['Sun'])
  expect(pair.dark.wordColors).toEqual([{ word: 'Moon', color: '#eeeeee' }])
  expect(songPair({ light, dark: { ...dark, mode: 'LIGHT' } })).toBeUndefined()
  const theme = withSongColors({ id: 'draft', image: '', folia: pair } as Theme, pair.dark)
  const restored = readTheme(writeTheme(theme), 'new').theme
  expect(restored.folia).toEqual(pair)
  const s = empty()
  s.prefs.followOS = true
  expect(resolvePalette(restored, s.prefs, false).background).toBe('#ffffff')
  expect(resolvePalette(restored, s.prefs, true).background).toBe('#000000')
  const row = foliaRecord('local|sample|demo|90', theme)
  expect(JSON.stringify(row)).not.toContain('Moon')
  expect(paletteTheme(row, false).folia?.dark.background).toBe('#000000')
  Object.assign(s.prefs, { style: 'sonnet', foliaColor: 'theme' })
  s.dark = true
  const song = { title: 'Sample', artist: '', album: '', duration: 4, lines: [{ time: 1, words: [], text: 'Moon' }] }
  const options = { layout: 'folia' } as ConnectionOptions
  const obs = stageConfig(song, options, s, theme).effect?.theme
  expect(obs?.backgroundColor).toBe('#000000')
  expect(obs).not.toHaveProperty('wordColors')
  expect(stageConfig(song, options, s).effect?.theme.backgroundColor).toBe('#101724')
})

it.each(['gemini', 'anthropic', 'openai'] as const)('bounds %s model cursors, ignoring provider URLs', async provider => {
  const calls: URL[] = []
  const results = await discoverFoliaAiModels(async input => {
    calls.push(new URL(String(input)))
    const list = [{ id: 'model' + calls.length }]
    return Response.json({ data: list, models: list, nextPageToken: 'a & b', last_id: 'a & b', has_more: true,
      next: 'https://outside.invalid/' })
  }, undefined, { provider, model: '', endpoint: 'https://example.org', apiKey: 'sample' })
  expect(results.map(x => x.id)).toEqual(['model1', 'model2'])
  expect(calls[1].hostname).toBe('example.org')
  expect(calls[1].searchParams.get(provider === 'gemini' ? 'pageToken' : provider === 'anthropic' ? 'after_id' : 'after')).toBe('a & b')
})

it('uses model knobs only at the selected service and makes one request per failure', async () => {
  expect(new Set(foliaSites.map(s => s.endpoint)).size).toBe(foliaSites.length)
  expect(compatibleParameters('https://api.openai.com/v1', 'gpt-5', 512)).toHaveProperty('max_completion_tokens')
  expect(compatibleParameters('https://example.org', 'gpt-5', 512)).not.toHaveProperty('reasoning_effort')
  expect(geminiParameters('gemini-2.5-flash', 512).thinkingConfig).toEqual({ thinkingBudget: 0 })
  const config = { endpoint: 'https://example.org', model: 'test', enabled: true }
  configureFoliaAi(config, 'sample')
  let count = 0
  await expect(requestFoliaAi('test', {}, async () => {
    count++
    return Response.json({ choices: [{ message: { reasoning_content: 'private' } }] })
  })).rejects.toMatchObject({ code: 'truncated' })
  await expect(requestFoliaAi('test', {}, async () => {
    count++
    return new Response('', { status: 429 })
  })).rejects.toMatchObject({ code: 'rateLimited' })
  expect(count).toBe(2)
  for (let i = 0; i < 12; i++) recordAutoFailure('theme', new FoliaAiError('rateLimited', 'private'))
  const status = foliaAiStatus(config)
  expect(status.failures).toHaveLength(10)
  expect(JSON.stringify(status)).not.toContain('private')
  clearFoliaAiKey()
  expect(foliaAiStatus(config).failures).toEqual([])
})

it('bounds stem frames, distinguishes silence, expires mod data and rejects non-finite samples', () => {
  const pcm = new Int16Array(44100 * 2)
  const input = stemWindow(pcm, 0)
  expect(input.pcm.length).toBe(stemSamples * 2)
  const drums = new Float32Array(stemSamples)
  const voice = new Float32Array(stemSamples)
  expect(summarizeStems(drums, voice, input.samples).drums).toEqual([])
  drums.fill(0.6, 21900, 22600)
  const result = summarizeStems(drums, voice, input.samples)
  expect(result.drums.length).toBeGreaterThan(0)
  expect(validSummary(result, input.samples)).toBe(true)
  expect(result.voice).toHaveLength(10)
  result.voice[0] = NaN
  expect(validSummary(result, input.samples)).toBe(false)
  const partial = mixSnapshot({ duration: 90, beatTimes: [2, 1, NaN, 90, 91], downbeats: [1.02],
    models: ['MDX-Net'], vocals: [0, 0, 0.4], vocalMask: { start: 2, rows: ['aaa'] } } as MixFeatures)!
  expect(partial.vocals).toEqual({ start: 0.2, levels: [0.4] })
  const { events, key } = setSnapshot({ ...partial, drums: result.drums })
  expect(events).toEqual([{ t: 1, kind: 'downbeat' }, { t: 2, kind: 'beat' }])
  stageAnalysis.getBeats()!.beats.length = 0
  expect(stageAnalysis.getBeats()!.beats).toEqual([1, 2])
  expect(getDrumHits(key)?.times.length).toBe(result.drums.length)
  setSnapshot()
  expect(getDrumHits(key)).toBeNull()
  expect(stageAnalysis.getVocalEnvelope()).toBeNull()
})

it('checks dense downbeat candidates against neighboring accents without assuming four beats per bar', () => {
  const times = Array.from({ length: 12 }, (_, i) => i * 0.5)
  const mono = new Float32Array(22050 * 6)
  times.forEach((t, i) => { mono[t * 22050] = i % 3 ? 0.25 : 0.75 })
  expect(strongBeats(times, times, mono)).toEqual([0, 1.5, 3, 4.5])
  expect(strongBeats(times, [0.51, 3.52], mono)).toEqual([0.5, 3.5])
  expect(strongBeats(times, times, mono.fill(0))).toEqual([])
})

it.each(foliaSites)('constructs and parses the $label transport without contacting the provider', async site => {
  const models: Record<string, string> = {
    OpenAI: 'gpt-5', Gemini: 'gemini-2.5-flash', Anthropic: 'claude-test', DeepSeek: 'deepseek-v4-flash',
    GLM: 'glm-4.6', Kimi: 'kimi-k2.6', MiMo: 'mimo-v2.6-flash', Qwen: 'qwen3', TokenHub: 'deepseek-v4-flash'
  }
  const brand = site.label.split(' ')[0]
  const model = models[brand]
  const expected = '{"ok":true}'
  configureFoliaAi({ endpoint: site.endpoint, model, provider: site.provider, enabled: true }, 'example-key')
  let sent: Request | undefined
  const response = await requestFoliaAi('test', {}, async (url, init) => {
    sent = new Request(url, init)
    if (site.provider === 'gemini') return Response.json({ candidates: [{ content: {
      parts: [{ thought: true, text: 'private' }, { text: expected }]
    } }] })
    if (site.provider === 'anthropic') return Response.json({ content: [{ type: 'text', text: expected }] })
    return Response.json({ choices: [{ message: { content: expected } }] })
  })
  expect(response).toBe(expected)
  expect(sent!.url).toBe(site.endpoint + (site.provider === 'gemini' ? '/models/' + model + ':generateContent'
    : site.provider === 'anthropic' ? '/messages' : '/chat/completions'))
  expect(sent!.redirect).toBe('error')
  expect(sent!.credentials).toBe('omit')
  const body = await sent!.json()
  expect(JSON.stringify(body)).not.toContain('example-key')
  if (brand === 'Qwen') expect(body.enable_thinking).toBe(false)
  if (['GLM', 'Kimi', 'TokenHub', 'MiMo', 'DeepSeek'].includes(brand)) expect(body.thinking.type).toBe('disabled')
  if (brand === 'OpenAI') expect(body.max_completion_tokens).toBeGreaterThan(0)
  clearFoliaAiKey()
})
