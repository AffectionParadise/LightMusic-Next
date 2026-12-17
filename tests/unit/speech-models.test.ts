import { afterEach, it, expect, vi } from 'vitest'
import { mkdtemp, rm, readdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { SpeechModels } from '../../src/services/lyrics/speechModels'
import { configuration, speechJob } from '../../src/services/library/offlineTools'
afterEach(() => vi.unstubAllGlobals())
it('does not use incomplete models or follow untrusted redirects', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'lm-models-'))
  try {
    const models = new SpeechModels(dir)
    const c = new AbortController()
    const mock = vi
      .fn()
      .mockResolvedValueOnce(new Response('wrong bytes'))
      .mockResolvedValueOnce(Response.redirect('https://fake.invalid/'))
    vi.stubGlobal('fetch', mock)
    await expect(models.install('tiny', c.signal, () => {})).rejects.toThrow('Checksum')
    await expect(models.install('small', c.signal, () => {})).rejects.toThrow('Invalid host')
    await expect(models.install('../x', c.signal, () => {})).rejects.toThrow('Unknown model')
    expect(mock).toHaveBeenCalledTimes(2)
    expect(await readdir(join(dir, 'speech-models'))).toEqual([])
    expect(models.list().every((m) => !m.installed)).toBe(true)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
it('uses stereo diarization and token confidence for local speech jobs', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'lm-speech-'))
  try {
    const file = join(dir, 'source.wav')
    await writeFile(file, 'wav')
    const result = await speechJob(
      file,
      5,
      new AbortController().signal,
      undefined,
      { ...configuration({}), ffmpeg: 'decoder', speech: 'engine', model: 'model', speakers: 'stereo' },
      async (bin, args) => {
        if (bin === 'decoder') expect(args[args.indexOf('-ac') + 1]).toBe('2')
        else {
          expect(args).toContain('-ojf')
          expect(args).toContain('-di')
          await writeFile(
            args.at(-1) + '.json',
            JSON.stringify({
              transcription: [
                {
                  text: 'Hi',
                  offsets: { from: 200, to: 470 },
                  speaker: '1',
                  tokens: [{ text: 'Hi', p: 0.93 }]
                }
              ]
            })
          )
        }
      }
    )
    expect(result.cues?.[0]).toMatchObject({ text: 'Hi', speaker: '1', tokens: [{ word: 'Hi', p: 0.93 }] })
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
