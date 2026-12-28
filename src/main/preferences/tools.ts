import type { PlaybackSession } from '../playback/session'

import type { Connections } from '../integrations/connections'
import { ask } from '../decision'
import { fontList, importFonts, removeFont, installedFamilies } from './fontLibrary'
import { app, type BrowserWindow, dialog, shell } from 'electron'
import fs from 'node:fs'
import { cancelUpdate, clearUpdateCache, type UpdateProgress } from '../updater'
import { projectUrl } from '../../shared/update'
import { updateHistory, closeUpdateHistory } from '../updateHistory'
import { createPipewireProbe } from '../playback/pipewire'
import { active, type Command } from '../../shared/model'
import type { Output } from '../../services/media/wasapi'
import type { cacheLocation } from './cacheLocation'
import { syncThemeLibrary } from '../integrations/syncThemeLibrary'
import { transferPreferences } from './transferPreferences'
import { displayChanges, exportDisplay, readDisplay } from './displayTransfer'
import type { Library } from '../library/library'
import { configureLx } from '../integrations/lx'
import type { AudioCache } from '../playback/mediaBuffer'
import type { MixInstaller } from '../playback/mixInstaller'
import type { AutoMix } from '../playback/autoMix'
import type { adapterReader } from './graphics'
import catalog from '../../shared/catalog.json'
import type { createCatalogueQueries } from '../library/catalogueQueries'
import { appearanceCommand } from './appearanceCommands'
import { mixCommand } from '../playback/mixCommands'
import { storageCommand } from './storageCommands'

export function createPreferenceTools({
  lib,
  command,
  refresh,
  cache,
  profile,
  audioCache,
  sink,
  mixInstaller,
  autoMix,
  queries,
  connections,
  broadcast,
  root,
  reportUpdate,
  runUpdate,
  finishCommand,
  applyTheme,
  syncAutoMix,
  graphicsAdapter,
  location,
  select
}: {
  lib: Library
  command: (c: Command, fromDownload?: boolean) => Promise<string>
  refresh: () => void
  cache: string
  profile: string
  audioCache: AudioCache
  sink: Output
  mixInstaller: MixInstaller
  autoMix: AutoMix
  queries: ReturnType<typeof createCatalogueQueries>
  connections: Connections
  broadcast: (channel: string, value: unknown, aux?: boolean) => void
  root: string
  reportUpdate: UpdateProgress
  runUpdate: (main: BrowserWindow, automatic?: boolean) => void
  finishCommand: () => string
  applyTheme: (id: string) => void
  syncAutoMix: () => void
  graphicsAdapter: ReturnType<typeof adapterReader>
  location: ReturnType<typeof cacheLocation>
  select: PlaybackSession['select']
}) {
  const s = lib.s
  const pipewire = createPipewireProbe(process.platform, () => [
    process.pid,
    ...app.getAppMetrics().map((m) => m.pid)
  ])
  return async function handle(c: Command, main: BrowserWindow): Promise<string> {
    switch (c.type) {
      case 'starStyle':
        if (catalog.styles.some((t) => t.id === c.id))
          s.styleStars = s.styleStars.includes(c.id)
            ? s.styleStars.filter((v) => v !== c.id)
            : [c.id, ...s.styleStars]
        break
      case 'foliaSync':
        return syncThemeLibrary(main, s, lib.data, c.action, connections, refresh)
      case 'graphicsAdapter':
        return process.platform === 'win32' ? graphicsAdapter.get() : ''
      case 'transferPrefs':
        return transferPreferences(main, s.prefs, c, (patch) => command({ type: 'settings', patch }))
      case 'exportDisplay':
      case 'importDisplay': {
        const en = s.prefs.language === 'en'
        const filters = [{ name: 'LightMusic Display', extensions: ['json'] }]
        if (c.type === 'exportDisplay') {
          const save = await dialog.showSaveDialog(main, {
            defaultPath: 'LightMusic-display.json',
            filters
          })
          if (save.canceled || !save.filePath) return ''
          await fs.promises.writeFile(save.filePath, exportDisplay(s.prefs), { mode: 0o600 })
          return en ? 'Display preferences saved.' : '已保存显示偏好。'
        }
        const pick = await dialog.showOpenDialog(main, { properties: ['openFile'], filters })
        if (pick.canceled || !pick.filePaths[0]) return ''
        let changes
        try {
          changes = displayChanges(await readDisplay(pick.filePaths[0]), s.prefs)
        } catch {
          return en
            ? 'Choose a valid LightMusic display preferences JSON file (up to 4 MiB).'
            : '请选择有效的轻音显示偏好 JSON 文件，最大 4 MiB。'
        }
        const { patch, counts } = changes
        if (!Object.keys(patch).length)
          return en ? 'Your display preferences already match.' : '显示偏好没有变化。'
        const answer = await ask({
          kind: 'settings',
          title: en ? 'Apply display preferences?' : '应用显示偏好？',
          description: en
            ? `Changes to appearance · ${counts.appearance}, lyrics · ${counts.lyrics}, spectrum · ${counts.spectrum}. Your library, accounts and audio output will stay the same. Use Revert before closing Settings to undo.`
            : `将更改外观 ${counts.appearance} 项、歌词 ${counts.lyrics} 项、频谱 ${counts.spectrum} 项。保留曲库、账号与音频输出。关闭设置前可用「还原设置」撤销。`,
          confirm: en ? 'Apply' : '应用'
        })
        if (answer !== 'confirm') return ''
        await command({ type: 'settings', patch })
        return en ? 'Display preferences applied.' : '已应用显示偏好。'
      }
      case 'backup':
        if (!(await lib.export())) return ''
        return s.prefs.language === 'en' ? 'Playlist backup saved.' : '已保存列表备份。'
      case 'pipewireProbe': {
        const current = () => c.session === s.session && s.playing && !s.stopping
        const reading = current() ? await pipewire() : null
        return JSON.stringify(reading && current() ? reading : { status: 'stale' })
      }
      case 'streamMetrics':
        return JSON.stringify({
          ...audioCache.metrics(),
          outputOpenings: sink.openings,
          outputReopens: sink.reopens
        })
      case 'chooseCacheFolder':
      case 'defaultCacheFolder':
      case 'cacheLocation': {
        if (c.type === 'chooseCacheFolder') {
          const result = await dialog.showOpenDialog(main, {
            properties: ['openDirectory', 'createDirectory']
          })
          if (!result.canceled && result.filePaths[0]) location.choose(result.filePaths[0])
        } else if (c.type === 'defaultCacheFolder') location.choose('')
        return JSON.stringify(location.info())
      }
      case 'mixFile':
      case 'mixModels':
      case 'openMixModels':
        return mixCommand(c, lib, main, mixInstaller, autoMix, syncAutoMix, () => broadcast('state', s))
      case 'openCacheFolder':
      case 'clearMemoryRecords':
      case 'storageReport':
      case 'clearStorage':
      case 'cacheUsage':
      case 'clearCache':
        return storageCommand(c, lib, main, { profile, cache, audioCache, autoMix, queries, refresh })
      case 'searchWebsite': {
        const target =
          c.source === 'HK'
            ? 'https://haokan.baidu.com/web/search/page?query='
            : 'https://www.yinyuetai.com/search/?keyword='
        await shell.openExternal(target + encodeURIComponent(c.term))
        return ''
      }
      case 'updateLink':
        await shell.openExternal(c.url)
        return ''
      case 'aboutLink': {
        const project = projectUrl
        const links = {
          project,
          issues: project + '/issues',
          java: 'https://github.com/AffectionParadise/LightMusic',
          license: project + '/blob/main/LICENSE',
          notices: project + '/blob/main/resources/legal/NOTICE.md',
          guide: project + '/blob/main/' + (s.prefs.language === 'en' ? 'README.en.md' : 'README.md')
        }
        await shell.openExternal(links[c.target])
        return ''
      }
      case 'fontList':
        return JSON.stringify(await fontList(profile))
      case 'fontSystem':
        return JSON.stringify(await installedFamilies())
      case 'fontImport':
        return JSON.stringify(await importFonts(main, profile, s.prefs.language === 'en'))
      case 'fontDelete': {
        await removeFont(profile, c.id)
        if (s.prefs.uiFont === 'file:' + c.id) s.prefs.uiFont = 'system'
        if (s.prefs.lyricFont === 'file:' + c.id) s.prefs.lyricFont = 'inherit'
        break
      }

      case 'lxCancel':
      case 'lxExport':
        return configureLx(c, main, profile, s)
      case 'lxVerify':
      case 'lxSelect':
      case 'lxDelete':
      case 'lxImportUrl':
      case 'lxImport':
      case 'lxRemove':
      case 'lxToggle': {
        const before = s.lxSources?.find((x) => x.enabled)?.id
        const message = await configureLx(c, main, profile, s)
        const after = s.lxSources?.find((x) => x.enabled)?.id
        if (before !== after) {
          audioCache.clear()
          const track = active(s)
          if (s.current && track?.source && !lib.data[track.id]?.path && !track.video)
            select(s.current, s.playing, s.time)
        }
        refresh()
        return message
      }
      case 'updateAction':
        if (c.action === 'history') return updateHistory()
        if (c.action === 'closeHistory') closeUpdateHistory()
        if (c.action === 'cancel') cancelUpdate()
        if (c.action === 'clearCache')
          await clearUpdateCache(root, profile, s.prefs.language === 'en', reportUpdate)
        return ''
      case 'updates':
        await runUpdate(main)
        return ''
      case 'picture':
      case 'wallpaper':
      case 'themeFolder':
      case 'importTheme':
      case 'exportFolder':
      case 'exportTheme':
      case 'saveEffect':
      case 'dropEffect':
      case 'copyTheme':
      case 'starTheme':
      case 'deleteTheme':
      case 'archiveTheme':
        return appearanceCommand(c, lib, main, { root, profile, refresh, applyTheme, finishCommand })
      default:
        return '操作不可用'
    }
    return finishCommand()
  }
}
