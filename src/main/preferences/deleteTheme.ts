import { lstatSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import catalog from '../../shared/catalog.json'
import type { State } from '../../shared/model'
import { ask } from '../decision'

function archived(s: State, id: string) {
  if (!s.themeArchive.includes(id) || catalog.themes.some((t) => t.id === id)) return
  const matches = s.themes.filter((t) => t.id === id)
  if (matches.length === 1) return matches[0]
}

function removeUnusedImage(s: State, profile: string, image: string) {
  // Only files created by the importer in this profile can be removed.
  if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\.png$/.test(image)) return
  const uses = (file?: string) => file?.toLowerCase() === image
  if (
    catalog.themes.some((t) => uses(t.image)) ||
    s.themes.some((t) => uses(t.image)) ||
    uses(s.wallpaper) ||
    Object.values(s.scenes).some((scene) => uses(scene?.image)) ||
    s.designs.some((preset) => uses(preset.value.image))
  ) return

  const directory = join(profile, 'themes')
  const folder = lstatSync(directory, { throwIfNoEntry: false })
  if (!folder) return
  if (!folder.isDirectory() || folder.isSymbolicLink()) throw Error('Invalid theme directory')
  const path = join(directory, image)
  const file = lstatSync(path, { throwIfNoEntry: false })
  if (!file) return
  if (!file.isFile()) throw Error('Invalid theme image')
  unlinkSync(path)
}

export async function deleteArchivedTheme(
  s: State,
  profile: string,
  id: string,
  save: () => void,
  refresh: () => void
) {
  const en = s.prefs.language === 'en'
  const theme = archived(s, id)
  const unavailable = en ? 'This theme is no longer in the archive.' : '该主题已不在归档中。'
  if (!theme) return unavailable
  const answer = await ask({
    kind: 'remove',
    danger: true,
    title: en ? 'Permanently delete this theme?' : '永久删除此主题？',
    description: en
      ? 'This removes the theme from Favorites and Recent and unlinks it from songs. Its background image is deleted only if nothing else uses it. This cannot be undone.'
      : '将清除该主题的收藏、最近使用记录和歌曲绑定。背景图片仅在没有其他引用时删除。此操作无法撤销。',
    items: [{ title: en ? theme.en : theme.zh }],
    confirm: en ? 'Delete permanently' : '永久删除'
  })
  if (answer !== 'confirm') return ''
  if (archived(s, id) !== theme) return unavailable

  const { themes, themeArchive, themeRecent, themeStars, prefs } = s
  const previous = { theme: prefs.theme, songThemes: prefs.songThemes }
  s.themes = themes.filter((t) => t !== theme)
  s.themeArchive = themeArchive.filter((key) => key !== id)
  s.themeStars = themeStars.filter((key) => key !== id)
  s.themeRecent = themeRecent.filter((key) => key !== id)
  if (prefs.theme === id) prefs.theme = 'default'
  prefs.songThemes = Object.fromEntries(Object.entries(prefs.songThemes).filter(([, key]) => key !== id))
  try {
    // Commit the library before removing any file it previously referenced.
    save()
  } catch {
    Object.assign(s, { themes, themeArchive, themeRecent, themeStars })
    Object.assign(prefs, previous)
    refresh()
    return en ? 'Could not save changes. The theme was kept.' : '保存失败，主题已保留。'
  }
  let message = en ? 'Theme permanently deleted.' : '主题已永久删除。'
  try {
    removeUnusedImage(s, profile, theme.image)
  } catch {
    message = en ? 'Theme deleted, but its background image could not be removed.' : '主题已删除，但背景图片清理失败。'
  }
  refresh()
  return message
}
