import { ask } from '../decision'
import { nativeImage, BrowserWindow, dialog } from 'electron'
import { join } from 'node:path'
import fs from 'node:fs'
import type { Command } from '../../shared/model'
import type { Library } from '../library/library'
import { picture, scenes, type Scene } from '../../shared/appearance'
import { sound } from '../../shared/effects'
import { loadThemeFolders, loadTheme, saveTheme } from './themes'
import { deleteArchivedTheme } from './deleteTheme'
import catalog from '../../shared/catalog.json'

export async function appearanceCommand(
  c: Command,
  lib: Library,
  main: BrowserWindow,
  actions: {
    root: string
    profile: string
    refresh: () => void
    applyTheme: (id: string) => void
    finishCommand: () => string
  }
): Promise<string> {
  const s = lib.s
  const { root, profile, refresh, applyTheme, finishCommand } = actions
  async function confirmPreset(name: string, background: boolean, replace: boolean) {
    const en = s.prefs.language === 'en'
    const type = background ? (en ? 'background preset' : '背景预设') : en ? 'effect preset' : '音效预设'
    const label = replace ? (en ? 'Replace' : '覆盖') : en ? 'Delete' : '删除'
    return (
      (await ask({
        kind: 'settings',
        danger: true,
        title: en ? label + ' ' + type + '?' : label + type + '？',
        description: replace
          ? en
            ? 'The saved preset will be replaced with your current settings.'
            : '当前设置将覆盖同名预设，原有设置无法恢复。'
          : en
            ? 'This removes the saved preset. Current settings are kept.'
            : '只删除已保存的预设，当前设置会保留。',
        items: [{ title: name }],
        confirm: label
      })) === 'confirm'
    )
  }
  switch (c.type) {
    case 'picture': {
      if (c.name) {
        const old = s.designs.find((x) => x.name === c.name)
        if (old && (!(await confirmPreset(old.name, true, !!c.value)) || !s.designs.includes(old)))
          return ''
        s.designs = s.designs.filter((x) => x.name !== c.name)
        if (c.value) s.designs = [{ name: c.name, value: c.value }, ...s.designs].slice(0, 48)
      } else if (c.value) s.scenes[c.key] = c.value
      else delete s.scenes[c.key]
      break
    }
    case 'wallpaper': {
      if (!scenes.includes(c.id as Scene)) break
      const r = await dialog.showOpenDialog(main, {
        properties: ['openFile'],
        filters: [{ name: 'Image', extensions: ['png', 'jpg', 'jpeg', 'webp'] }]
      })
      const file = r.filePaths[0]
      if (!file) return ''
      if ((await fs.promises.stat(file)).size > 33554432) throw Error()
      const image = nativeImage.createFromPath(file),
        size = image.getSize()
      if (image.isEmpty() || size.width * size.height > 35000000) throw Error()
      const path = join(profile, 'themes')
      await fs.promises.mkdir(path, { recursive: true })
      const name = crypto.randomUUID() + '.png'
      await fs.promises.writeFile(join(path, name), image.toPNG(), { flag: 'wx' })
      s.wallpaper = name
      const key = c.id as Scene
      s.scenes[key] = { ...(s.scenes[key] || s.scenes.home || picture), source: 'custom', image: name }
      break
    }
    case 'themeFolder': {
      const result = await loadThemeFolders(join(profile, 'themes'))
      if (!result) return ''
      s.themes.push(...result.themes)
      if (result.themes[0]) applyTheme(result.themes[0].id)
      refresh()
      return s.prefs.language === 'en'
        ? 'Imported ' + result.themes.length + ', skipped ' + result.skipped
        : '导入 ' + result.themes.length + ' 个主题，跳过 ' + result.skipped + ' 个'
    }
    case 'importTheme': {
      const theme = await loadTheme(join(profile, 'themes'))
      if (theme) {
        s.themes.push(theme)
        applyTheme(theme.id)
      }
      break
    }
    case 'exportFolder':
    case 'exportTheme': {
      const theme = [...catalog.themes, ...s.themes].find((x) => x.id === s.prefs.theme)
      if (theme) await saveTheme(root, join(profile, 'themes'), theme, c.type === 'exportFolder')
      break
    }
    case 'saveEffect': {
      const name = c.id.trim().slice(0, 40)
      if (!name) break
      const old = s.presets.find((p) => p.name === name)
      if (old && (!(await confirmPreset(name, false, true)) || !s.presets.includes(old))) return ''
      const values = Object.fromEntries(
        Object.keys(sound).map((k) => [k, Reflect.get(s.prefs, k)])
      ) as typeof sound
      s.presets = [{ name, values }, ...s.presets.filter((x) => x.name !== name)].slice(0, 60)
      break
    }
    case 'dropEffect': {
      const old = s.presets.find((p) => p.name === c.id)
      if (old && (await confirmPreset(old.name, false, false)))
        s.presets = s.presets.filter((p) => p !== old)
      break
    }
    case 'copyTheme': {
      const base = [...catalog.themes, ...s.themes].find((x) => x.id === c.id)
      if (!base) return '主题已失效'
      const id = crypto.randomUUID()
      const { accent, textPrimary, lyricHighlight, spectrum } = c
      s.themes.push({
        id,
        zh: c.name,
        en: c.name,
        colors: { ...base.colors, accent, textPrimary, lyricHighlight, spectrum },
        mode: c.mode,
        background: c.background,
        image: c.image ? base.image : ''
      })
      applyTheme(id)
      break
    }
    case 'starTheme': {
      if ([...catalog.themes, ...s.themes].some((x) => x.id === c.id))
        s.themeStars = s.themeStars.includes(c.id)
          ? s.themeStars.filter((i) => i !== c.id)
          : [c.id, ...s.themeStars]
      break
    }
    case 'deleteTheme':
      return deleteArchivedTheme(s, profile, c.id, lib.save, refresh)
    case 'archiveTheme': {
      if (s.themes.some((x) => x.id === c.id)) {
        s.themeArchive = s.themeArchive.includes(c.id)
          ? s.themeArchive.filter((i) => i !== c.id)
          : [c.id, ...s.themeArchive]
        if (s.prefs.theme === c.id) applyTheme('default')
      }
      break
    }
    default:
      throw Error('不支持的命令')
  }
  return finishCommand()
}
