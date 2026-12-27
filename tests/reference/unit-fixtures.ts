// Extract only the contracts exercised by the unit tests. Never read Next's
// presets or exports here: they are the subjects of the comparisons.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DOMParser } from '@xmldom/xmldom'
import { javaRoot } from '../../scripts/java-root.mjs'
import type { BrowseKind } from '../../src/shared/catalogue'

export const kinds: Record<string, BrowseKind> = {
  rec_playlist: 'recommended',
  hot_playlist: 'hot',
  hot_song: 'hotSongs',
  new_song: 'new',
  new_album: 'newAlbum',
  artist: 'singers',
  radio: 'hotRadio',
  program: 'program',
  mv: 'mvTop'
}

const read = (file: string) => readFileSync(file, 'utf8')

export function javaTags(java: string) {
  const defs = read(join(java, 'java/net/doge/catalog/tag/TagModule.java'))
  const sources = new Map(
    [...defs.matchAll(/([A-Z_0-9]+)\(Tags\.(\w+), NetResourceSource\.(\w+)\)/g)].map(
      ([, module, key, source]) => [key.toLowerCase() + '.' + module, source]
    )
  )
  const dir = join(java, 'java/net/doge/sdk/service')
  const files = readdirSync(dir, { recursive: true, encoding: 'utf8' }).filter(
    (s) => s.includes('tag') && s.endsWith('TagReq.java')
  )
  const calls = files
    .filter((f) => !f.includes('impl'))
    .map((f) => read(join(dir, f)).replace(/\/\/.*$/gm, ''))
  type Modules = Record<string, { source: string; labels: Record<string, string> }>
  const result: Record<string, { modules: Modules; registered: string[] }> = {}
  for (const key of Object.keys(kinds)) {
    const labels: Record<string, Record<string, string>> = JSON.parse(
      read(join(java, 'resources/catalog/tags', key + '.json'))
    )
    const modules: Modules = {}
    for (const [name, values] of Object.entries(labels)) {
      for (const [module, value] of Object.entries(values)) {
        const source = sources.get(key + '.' + module)
        if (!source) throw Error('Missing Java source for ' + key + '.' + module)
        modules[module] ??= { source, labels: {} }
        modules[module].labels[name] = value
      }
    }
    const registered: string[] = []
    for (const call of calls) {
      if (call.match(/TagLoader\.load\(Tags\.(\w+)/)?.[1].toLowerCase() !== key) continue
      for (const [, cl, fn] of call.matchAll(/(\w+TagReq)\.getInstance\(\)::(\w+)/g)) {
        const file = files.find((s) => s.endsWith(cl + '.java'))
        if (!file) throw Error('Missing Java loader ' + cl)
        const code = read(join(dir, file))
        const start = code.indexOf('void ' + fn + '(')
        const part = code.slice(start).split(/\n\s*(?:public|private|protected) [^\n]*\(/)[0]
        const module = part.match(/TagModule\.(\w+)/)?.[1]
        if (!module) throw Error('Missing Java tag module in ' + cl + '.' + fn)
        registered.push(module)
      }
    }
    result[key] = { modules, registered }
  }
  return result
}

export function expertPanels(resources: string) {
  const load = (file: string) =>
    new DOMParser().parseFromString(read(join(resources, file)), 'application/xml')
  const arrays = new Map(
    Array.from(
      load('values/arrays.xml').getElementsByTagName('string-array'),
      (node) =>
        [
          node.getAttribute('name'),
          Array.from(node.getElementsByTagName('item'), (item) => item.textContent ?? '')
        ] as const
    )
  )
  const choices: Record<string, string[]> = {}
  function panel(route: string) {
    const fields: Record<string, string | null> = {}
    const xml = load('xml/' + route + '_preferences_l2.xml')
    for (const node of Array.from(xml.getElementsByTagName('*'))) {
      const key = node.getAttribute('android:key')
      if (!key) continue
      const steps = node.getAttribute('android:entryValues')?.split('/')[1]
      fields[key] = steps ?? null
      if (steps) {
        const values = arrays.get(steps)
        if (!values) throw Error('Missing Android choices for ' + key)
        choices[steps] = values
      }
    }
    return fields
  }
  return { headset: panel('headset'), speaker: panel('speaker'), choices }
}

// Refresh explicitly from the upstream revisions listed in docs/development.md.
if (import.meta.main) {
  const res = process.env.LIGHTMUSIC_V4A_RES
  if (!res) throw Error('Set LIGHTMUSIC_V4A_RES to the Android res directory')
  const tags = javaTags(join(javaRoot(), 'src/main'))
  const panels = expertPanels(res)
  writeFileSync('tests/fixtures/java-tags.json', JSON.stringify(tags, null, 2) + '\n')
  writeFileSync('tests/fixtures/v4a-panels.json', JSON.stringify(panels, null, 2) + '\n')
}
