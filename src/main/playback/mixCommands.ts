import { ask } from '../decision'
import { type BrowserWindow, dialog, shell } from 'electron'
import fs from 'node:fs'
import type { Command } from '../../shared/model'
import type { Library } from '../library/library'
import type { MixInstaller } from './mixInstaller'
import type { AutoMix } from './autoMix'

export async function mixCommand(
  c: Command,
  lib: Library,
  main: BrowserWindow,
  mixInstaller: MixInstaller,
  autoMix: AutoMix,
  syncAutoMix: () => void,
  publish: () => void
): Promise<string> {
  const s = lib.s
  switch (c.type) {
    case 'mixFile': {
      if (c.action === 'get') {
        void mixInstaller.install(s.prefs, s.prefs.mixMirror, c.model)
        return ''
      }
      const dir = mixInstaller.dir
      const en = s.prefs.language === 'en'
      const bank = (c.model === 0 && !s.mixFiles?.[5]) || (c.model === 5 && !s.mixFiles?.[0])
      const name =
        ['Beat This!', 'S-KEY', 'MDX-Net', '', 'HTDemucs', 'Beat This! · MNN'][c.model] +
        (bank ? ' + mel-filterbank.bin' : '')
      const answer = await ask({
        kind: 'trash',
        danger: true,
        title: en ? 'Move AutoMix model to trash?' : '将 AutoMix 模型移至回收站？',
        description: en
          ? 'To use this model again, restore its files or download it again.'
          : '再次使用前，需要恢复模型文件或重新下载。',
        items: [{ title: name, detail: dir }],
        confirm: en ? 'Move to trash' : '移至回收站'
      })
      if (answer !== 'confirm') return ''
      if (!(await mixInstaller.remove(c.model, dir, (path) => shell.trashItem(path)))) return 'error'
      if (c.model === 4 && s.prefs.mixNeuralAuto) {
        s.prefs.mixNeuralAuto = false
        lib.later()
      }
      autoMix.invalidate()
      syncAutoMix()
      return ''
    }
    case 'mixModels':
      if (c.action === 'choose' || c.action === 'default' || c.action === 'copy') {
        const folder =
          c.action === 'default'
            ? ''
            : (await dialog.showOpenDialog(main, { properties: ['openDirectory', 'createDirectory'] }))
                .filePaths[0]
        if (folder === undefined) return ''
        const originals = c.action === 'copy' ? await mixInstaller.present() : []
        if (!(await mixInstaller.choose(folder).catch(() => false))) return 'error'
        s.mixFolder = mixInstaller.name
        if (originals.length) void mixInstaller.importFiles(originals)
        autoMix.invalidate()
        syncAutoMix()
        publish()
      } else if (c.action === 'cancel') mixInstaller.cancel()
      else if (c.action === 'import') {
        const picked = await dialog.showOpenDialog(main, {
          properties: ['openFile', 'multiSelections'],
          filters: [{ name: 'AutoMix', extensions: ['onnx', 'bin'] }]
        })
        if (!picked.canceled) void mixInstaller.importFiles(picked.filePaths)
      } else
        void mixInstaller.install(
          s.prefs,
          c.action === 'download' ? s.prefs.mixMirror : c.action === 'mirror'
        )
      return ''
    case 'openMixModels': {
      const dir = mixInstaller.dir
      await fs.promises.mkdir(dir, { recursive: true })
      return (await shell.openPath(dir)) ? 'error' : ''
    }
    default:
      throw Error('不支持的命令')
  }
}
