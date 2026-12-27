// Compare market IDs to the actual registry, including 52Hz, IronTime and
// the original LIZI clients. No code or artwork is downloaded from the market.
import { readFile } from 'node:fs/promises'
import { clients, notices } from '../third-party/folia/visualizers.mjs'

const url = 'https://folium-compound.cielaniska.top/catalog.json'
async function catalog(file) {
  if (file) return JSON.parse(await readFile(file, 'utf8'))
  const response = await fetch(url, { signal: AbortSignal.timeout(15000) })
  if (!response.ok) throw Error('Folium catalog HTTP ' + response.status)
  return response.json()
}

const { mods, commit } = await catalog(process.argv[2])
const live = mods.filter((mod) => mod.category === 'visualizer')
const ids = new Set(live.map((mod) => mod.id))
if (!live.length || ids.size !== live.length || !live.every((mod) => mod.id && mod.version))
  throw Error('Empty, incomplete or duplicate Folium visualizer entries')

const sources = new Map(
  ['sources', 'market'].flatMap((name) =>
    Object.entries(JSON.parse(String(notices.get('folium/' + name + '.json'))))
  )
)
const missing = []
const versions = []
const changedArchives = []
let matchedHashes = 0
for (const { id, name, version, channel, download } of live) {
  const client = clients.get(id)
  const digest = sources.get(id)?.sha256
  if (!client) missing.push({ id, name, version, channel })
  else if (client.version !== version) versions.push({ id, name, local: client.version, market: version })
  else if (digest && download?.sha256) {
    if (digest === download.sha256) matchedHashes++
    else changedArchives.push({ id, name, version })
  }
}
const installed = live.length - missing.length
const standalone = [...clients.keys()].filter((id) => !ids.has(id))
const report = {
  commit,
  total: live.length,
  installed,
  sameVersion: installed - versions.length,
  matchedHashes,
  missing,
  versions,
  changedArchives,
  standalone
}
console.log(JSON.stringify(report, null, 2))
