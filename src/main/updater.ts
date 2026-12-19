import { ask } from './decision'
import { app, type BrowserWindow } from 'electron'
import { join, dirname, basename } from 'node:path'
import { createRequire } from 'node:module'
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
type Config = { publicKey: string; url: string }
type Info = { notes: string; version: string }
type Updater = {
  check(c: Config, v: string): Promise<{ m: Info | null; envelope: string }>
  download(
    dir: string,
    c: Config,
    v: string,
    envelope: string,
    progress: (percent: number) => void
  ): Promise<string>
  verifyStage(stage: string, c: Config, v: string, envelope: string): Promise<Info>
  prepare(dir: string, stage: string, c: Config, v: string, envelope: string): Promise<void>
}
const windows = process.platform === 'win32'
const dir =
  process.platform === 'darwin' ? dirname(dirname(dirname(process.execPath))) : dirname(process.execPath)
let busy = false
export function acknowledge(w: BrowserWindow) {
  const token = process.env.LIGHTMUSIC_CONFIRM
  if (!app.isPackaged || !token || !/^[a-f0-9]{32}$/.test(token)) return
  delete process.env.LIGHTMUSIC_CONFIRM
  setTimeout(async () => {
    try {
      if (
        !w.isDestroyed() &&
        (await w.webContents.executeJavaScript('Boolean(document.querySelector("main"))'))
      )
        writeFileSync(join(windows ? dir : dirname(dir), '.ready-' + token), app.getVersion(), {
          flag: 'wx'
        })
    } catch {
      /* The broker rolls back if startup fails. */
    }
  }, 3000)
}
export async function checkUpdate(
  w: BrowserWindow,
  root: string,
  profile: string,
  en: boolean,
  progress: (m: string) => void,
  startup?: { download: boolean }
) {
  const t = (zh: string, english: string) => (en ? english : zh)
  if (busy) return progress(t('更新任务正在进行', 'An update check is already running'))
  busy = true
  try {
    const config: Config = JSON.parse(readFileSync(join(root, 'update.json'), 'utf8'))
    if (!config.url || !config.publicKey)
      return progress(t('此版本尚未配置签名发布源', 'No signed release source configured'))
    const platform = ({ darwin: 'mac', win32: 'win', linux: 'linux' } as Record<string, string>)[
      process.platform
    ]
    if (!platform || !['x64', 'arm64'].includes(process.arch))
      return progress(t('当前平台暂不支持升级', 'Unsupported update platform'))
    config.url = config.url.replace(
      /latest-win-x64\.json$/,
      'latest-' + platform + '-' + process.arch + '.json'
    )
    if (
      !app.isPackaged ||
      (process.platform === 'darwin'
        ? !dir.endsWith('.app')
        : windows
          ? existsSync(join(dir, 'portable.flag'))
          : !existsSync(join(dir, 'portable.flag')))
    )
      return progress(t('仅支持正式分发版本更新', 'Packaged releases only'))
    const api = createRequire(import.meta.url)(join(root, 'update.cjs')) as Updater
    const current = app.getVersion()
    progress(t('检查更新中…', 'Checking…'))
    const { m, envelope } = await api.check(config, current)
    if (!m) return progress(t('已经是最新版本', 'Up to date') + ' · ' + current)
    const available = t('可用版本 ', 'Available ') + m.version
    const hidden = () => w.isDestroyed() || (startup && (!w.isVisible() || w.isMinimized()))
    if (hidden() && !startup?.download) return progress(available)
    const record = join(profile, 'pending-update.json')
    let stage = ''
    if (existsSync(record)) {
      try {
        const saved = JSON.parse(readFileSync(record, 'utf8'))
        if (saved.envelope === envelope && /^\.lightmusic-[a-zA-Z0-9]{6}$/.test(saved.name)) {
          const path = join(dirname(dir), saved.name)
          if (existsSync(path) && !existsSync(join(path, 'fresh')) && !existsSync(join(path, 'broker'))) {
            await api.verifyStage(path, config, current, envelope)
            stage = path
          }
        }
      } catch {
        /* Ignore an incomplete pending record. */
      }
    }
    if (!stage) {
      if (!startup?.download) {
        if (hidden()) return progress(available)
        const answer = await ask({
          kind: 'update',
          title: 'LightMusic ' + current + ' → ' + m.version,
          description: m.notes,
          confirm: t('下载更新', 'Download'),
          cancel: t('稍后', 'Later')
        })
        if (answer !== 'confirm') return progress(available)
      }
      progress(t('正在下载并校验…', 'Downloading and verifying…'))
      stage = await api.download(dir, config, current, envelope, (percent) => {
        progress(t('正在下载 ', 'Downloading ') + m.version + ' · ' + percent + '%')
      })
      writeFileSync(record, JSON.stringify({ envelope, name: basename(stage) }))
    }
    progress(t('已验证，下次检查时可以继续安装 ', 'Verified. Ready on the next check ') + m.version)
    if (hidden()) return
    const install = await ask({
      kind: 'update',
      title: t('重启并安装 LightMusic ', 'Restart and install LightMusic ') + m.version + '?',
      description: m.notes,
      confirm: t('重启并安装', 'Restart and install'),
      cancel: t('稍后安装', 'Later')
    })
    if (install !== 'confirm') return
    progress(t('正在准备安装…', 'Preparing installation…'))
    await api.prepare(dir, stage, config, current, envelope)
    app.quit()
  } catch (e) {
    progress(
      t('更新失败，当前安装未更改', 'Update failed. Installation unchanged') +
        (e instanceof Error && /^[\u4e00-\u9fa5 ]+$/.test(e.message) ? ' · ' + e.message : '')
    )
  } finally {
    busy = false
  }
}
