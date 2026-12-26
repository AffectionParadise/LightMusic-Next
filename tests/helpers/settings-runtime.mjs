import assert from 'node:assert/strict'
import { isDeepStrictEqual } from 'node:util'
const read = (w) => w.evaluate(() => window.light.initial())
const send = (w, command) => w.evaluate((c) => window.light.send(c), command)
const set = (w, patch) => send(w, { type: 'settings', patch })
const page = (w, id) => w.locator('.pref-grid nav [data-page="' + id + '"]').click()

// Dependent controls are not all visible in the default configuration.
export async function collectConditional(w, values) {
  const original = (await read(w)).prefs
  const patch = {
    transition: 'automix',
    cardMode: 'timed',
    islandLyricOnly: true,
    crossLyrics: 'best',
    romaji: true,
    translation: true
  }
  await set(w, patch)
  for (const [id, keys] of Object.entries({
    appearance: ['cardOnHome', 'cardInPlayer'],
    lyrics: ['keepWordLyrics', 'lyricReadingFirst'],
    mini: ['islandLyricBackground'],
    playback: [
      'mixStretch',
      'mixGlide',
      'mixVocals',
      'mixProtect',
      'mixBass',
      'mixLevel',
      'mixTail',
      'mixSkipIntro',
      'mixAlbum'
    ]
  })) {
    await page(w, id)
    for (const key of keys) {
      const box = w.locator('.pref-page [data-pref="' + key + '"] input[type=checkbox]').first()
      const before = await box.isChecked()
      await box.click()
      assert.equal((await read(w)).prefs[key], !before, key)
      values[key] = !before
      await box.click()
      assert.equal((await read(w)).prefs[key], before, key)
    }
  }
  await set(w, Object.fromEntries(Object.keys(patch).map((k) => [k, original[k]])))
}

const actual = (s, key) => (['blur', 'shade'].includes(key) ? s.scenes.home?.[key] : s.prefs[key])
async function main(app) {
  const w = await app.firstWindow()
  await w.locator('main').waitFor({ timeout: 9500 })
  return w
}
async function check(w, values, stage) {
  const state = await read(w)
  const mismatches = Object.keys(values).filter((k) => !isDeepStrictEqual(actual(state, k), values[k]))
  for (const key of mismatches) console.log('mismatch', stage, key, values[key], actual(state, key))
  assert.deepEqual(mismatches, [], stage)
}

// Use the actual values captured from the UI, which restores each row to
// prevent one switch hiding the next. Reapply via normal commands, never by
// serializing a replacement library. Compare every field before and after boot.
export async function verifyRestart(launch, values) {
  const { home, blur, shade, rememberSort, ...prefs } = values
  delete values.home
  assert.ok(home && rememberSort === false)
  console.log('Collected', Object.keys(values).length, Object.keys(values).sort().join(' '))
  const app = await launch()
  try {
    const w = await main(app)
    await send(w, { type: 'picture', key: 'home', value: { ...home, blur, shade } })
    await set(w, { ...prefs, rememberSort: true })
    await check(w, { ...prefs, blur, shade }, 'applied')
  } finally {
    await app.close()
  }
  const again = await launch()
  try {
    const w = await main(again)
    await check(w, { ...prefs, blur, shade }, 'restarted')
    console.log('PASS restart', Object.keys(values).length - 1)
    await set(w, { rememberSort: false })
    await check(w, { sort: '', desc: false, rememberSort: false }, 'sort disabled')
  } finally {
    await again.close()
  }
  const last = await launch()
  try {
    const w = await main(last)
    await check(w, { sort: '', desc: false, rememberSort: false }, 'sort after restart')
    console.log('PASS disabling sort memory clears ordering and persists')
  } finally {
    await last.close()
  }
}
