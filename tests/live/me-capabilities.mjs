// Opt-in, read-only probe. No license challenges, audio segments, keys or signed URLs in output.
import { _electron as electron } from 'playwright'
import { mkdtempSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'

const profile = mkdtempSync(join(tmpdir(), 'lm-me-capability-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({ env, args: [resolve('.'), '--mute-audio'] })
try {
  const window = await app.firstWindow()
  await window.waitForSelector('main')
  const capabilities = await window.evaluate(async () => {
    const contentType = 'audio/mp4; codecs="mp4a.40.2"'
    const systems = {}
    for (const [name, init, scheme] of [
      ['com.widevine.alpha', 'cenc', 'cenc'],
      ['com.widevine.alpha', 'cenc', 'cbcs'],
      ['com.apple.fps', 'sinf', 'cbcs'],
      ['com.apple.fps', 'skd', 'cbcs'],
      ['org.w3.clearkey', 'cenc', 'cenc']
    ]) {
      const profile = [name, init, scheme].join('/')
      try {
        const access = await navigator.requestMediaKeySystemAccess(name, [
          {
            initDataTypes: [init],
            audioCapabilities: [{ contentType, encryptionScheme: scheme }],
            distinctiveIdentifier: 'not-allowed',
            persistentState: 'not-allowed',
            sessionTypes: ['temporary']
          }
        ])
        systems[profile] = access.keySystem
      } catch (error) {
        systems[profile] = error.name
      }
    }
    return { secure: isSecureContext, mse: MediaSource.isTypeSupported(contentType), systems }
  })
  console.log('Renderer', capabilities)
  const ids = process.argv.slice(2)
  for (const id of ids.length ? ids : ['5883161', '984899', '3326856', '1032953', '8259033']) {
    assert.match(id, /^[1-9]\d{0,19}$/)
    const result = await app
      .evaluate(async (_, id) => {
        const response = await fetch('https://www.missevan.com/sound/getsound?soundid=' + id, {
          redirect: 'error',
          signal: AbortSignal.timeout(10000)
        })
        if (!response.ok) return { status: response.status }
        const sound = (await response.json()).info?.sound
        if (!sound || String(sound.id ?? sound.sound_id) !== id) return { unavailable: true }
        if (
          [sound.is_paid, sound.episode_vip, sound.need_pay, sound.pay_type, sound.vip].some(
            (x) => x && x !== '0' && x !== 'false'
          )
        )
          return { restricted: true }
        const dash = (sound.dash?.audio || []).map((a) => ({
          quality: a.id,
          codec: a.codecs,
          hasDrmUri: !!a.bilidrm_uri
        }))
        const hls = []
        for (const raw of new Set([sound.soundurl, sound.soundurl_128])) {
          if (!raw) continue
          const u = new URL(raw, 'https://static.missevan.com/')
          if (
            u.origin !== 'https://www.missevan.com' ||
            u.username ||
            u.password ||
            !u.pathname.endsWith('.m3u8')
          ) {
            hls.push('other')
            continue
          }
          const r = await fetch(u, {
            redirect: 'error',
            signal: AbortSignal.timeout(10000),
            headers: { Range: 'bytes=0-16383' }
          })
          if (!r.ok) {
            hls.push('HTTP ' + r.status)
            await r.body?.cancel()
            continue
          }
          const reader = r.body.getReader()
          const decoder = new TextDecoder()
          let head = ''
          try {
            while (head.length < 16384) {
              const { done, value } = await reader.read()
              if (done) break
              head += decoder.decode(value.subarray(0, 16384 - head.length), { stream: true })
              if (head.includes('#EXTINF:')) break
            }
          } finally {
            await reader.cancel()
          }
          hls.push(head.match(/#EXT-X-(?:SESSION-)?KEY:.*?METHOD=([\w-]+)/)?.[1] || 'no method in header')
        }
        return { dash, hls, download: sound.download }
      }, id)
      .catch(() => ({ error: 'Metadata or manifest unavailable' }))
    console.log('ME', id, JSON.stringify(result))
  }
} finally {
  await app.close()
  rmSync(profile, { recursive: true, force: true, maxRetries: 4, retryDelay: 250 })
}
