import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { spawn, execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { createInterface } from 'node:readline'

// No audio source. A one-use identity prevents observation or control of
// existing LightMusic sessions even if the desktop application is running.
assert.equal(process.platform, 'win32', 'Requires Windows with WinRT media controls')
const identity = 'org.lightmusic.test.' + randomUUID()
const helper = readFileSync('src/main/integrations/smtc.ps1', 'utf8')
  .replace('org.lightmusic.desktop.electron', identity)
assert.ok(helper.includes(identity))
const observer = readFileSync('src/main/integrations/windowsMedia.ps1', 'utf8')
  .split('function Limit-Field')[0] + `
$manager = Wait-MediaResult ($managerType::RequestAsync()) $managerType
for ($attempt = 0; $attempt -lt 20; $attempt++) {
    foreach ($item in $manager.GetSessions()) {
        if ($item.SourceAppUserModelId -ne '${identity}') { continue }
        $meta = Wait-MediaResult ($item.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
        if ($meta.Title -ne '${identity}' -or $item.GetPlaybackInfo().PlaybackStatus -ne 'Paused') { continue }
        if (!(Read-MediaThumbnail $meta.Thumbnail)) { continue }
        if (Wait-MediaResult ($item.TryPlayAsync()) ([bool])) {
            [Console]::WriteLine('play sent')
            exit 0
        }
    }
    Start-Sleep -Milliseconds 100
}
throw 'No matching synthetic session with readable artwork'
`
const flags = ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command']
const child = spawn('powershell.exe', ['-MTA', ...flags, helper], { windowsHide: true, stdio: ['pipe', 'pipe', 'inherit'] })
const done = new Promise(resolve => child.once('exit', resolve))
const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]()
const timeout = setTimeout(() => child.kill(), 20000)
const write = async (msg) => {
  child.stdin.write(JSON.stringify(msg) + '\n')
  assert.equal((await lines.next()).value, 'ok')
}
try {
  assert.equal((await lines.next()).value, 'ready')
  await write({ kind: 'track', session: 42, enabled: true, title: identity, artist: 'Test', album: 'Synthetic' })
  await write({ kind: 'clock', session: 42, playing: false, duration: 72, time: 12 })
  await write({ kind: 'cover', session: 42, data: readFileSync('resources/logo.png').toString('base64') })
  const play = lines.next()
  const result = await promisify(execFile)('powershell.exe', [...flags, observer], { windowsHide: true, timeout: 9000 })
  assert.equal(result.stdout.trim(), 'play sent')
  assert.equal((await play).value, '42 Play')
  await write({ kind: 'track', session: 43, enabled: false })
  child.stdin.end()
  assert.equal(await done, 0)
  console.log('PASS synthetic Windows SMTC session, paused status, thumbnail, Play callback and teardown')
} finally {
  clearTimeout(timeout)
  if (child.exitCode == null) child.kill()
}
