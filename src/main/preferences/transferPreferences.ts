import { writeFile } from 'node:fs/promises'
import { dialog, type BrowserWindow } from 'electron'
import type { Prefs } from '../../shared/model'
import type { TransferCommand, TransferReply } from '../../shared/portable'
import { readDisplay } from './displayTransfer'
import { displayCode, decodeDisplay, portableFile, transferPlan, selectedPatch } from './portable'

let last: { expires: number; plan: ReturnType<typeof transferPlan> } | undefined

export async function transferPreferences(
  main: BrowserWindow,
  prefs: Prefs,
  c: TransferCommand,
  apply: (patch: Partial<Prefs>) => Promise<string>
) {
  const filters = [{ name: 'LightMusic', extensions: ['json'] }]
  const reply = (result: TransferReply) => JSON.stringify(result)
  try {
    if (c.action === 'share') return reply({ code: displayCode(prefs, c.theme) })
    if (c.action === 'export') {
      const target = await dialog.showSaveDialog(main, {
        defaultPath: 'LightMusic-preferences.json',
        filters
      })
      if (target.canceled || !target.filePath) return reply({})
      await writeFile(target.filePath, portableFile(prefs, c.groups), { mode: 0o600 })
      return reply({ saved: true })
    }
    if (c.action === 'apply') {
      if (!last || last.expires < Date.now()) return reply({ error: true })
      const patch = selectedPatch(last.plan, c.token, c.groups, prefs, c.keepSongMode)
      last = undefined
      if (!Object.keys(patch).length) return reply({})
      const error = await apply(patch)
      return reply(error ? { error: true } : { saved: true })
    }
    let json: string
    if (c.action === 'open') {
      const pick = await dialog.showOpenDialog(main, { properties: ['openFile'], filters })
      if (pick.canceled || !pick.filePaths[0]) return reply({})
      json = await readDisplay(pick.filePaths[0])
    } else json = decodeDisplay(c.code)
    const plan = transferPlan(json, prefs)
    last = { expires: Date.now() + 10 * 60 * 1000, plan }
    return reply({ preview: plan.preview })
  } catch {
    return reply({ error: true })
  }
}
