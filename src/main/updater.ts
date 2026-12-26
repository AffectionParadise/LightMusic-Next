import { ask } from './decision'
import { app, type BrowserWindow } from 'electron'
import { join, dirname, basename } from 'node:path'
import { createRequire } from 'node:module'
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import type { State } from '../shared/model'
import {
  day,
  readReminder,
  suppressUpdate,
  type ReleaseInfo,
  type UpdateChannel,
  type UpdateTransfer
} from '../shared/update'

export function scheduleStartupCheck(
  packaged: boolean,
  profile: string | undefined,
  prefs: () => Pick<State['prefs'], 'autoCheckUpdates' | 'updateReminder'>,
  check: () => void
) {
  if (!packaged || profile || !prefs().autoCheckUpdates) return
  return setTimeout(() => {
    const current = prefs()
    if (!current.autoCheckUpdates) return
    const due = readReminder(current.updateReminder)?.until
    if (!due || due > Date.now()) check()
  }, 12000).unref()
}

type Config = { publicKey: string; url: string; channel?: UpdateChannel }
type Updater = {
  check(c: Config, v: string): Promise<{ m: ReleaseInfo | null; envelope: string }>
  download(
    dir: string,
    c: Config,
    v: string,
    envelope: string,
    progress: (percent: number, transfer: UpdateTransfer) => void,
    options: { cache: string; signal: AbortSignal }
  ): Promise<string>
  clearCache(dir: string): Promise<void>
  verifyStage(stage: string, c: Config, v: string, envelope: string): Promise<ReleaseInfo>
  prepare(dir: string, stage: string, c: Config, v: string, envelope: string): Promise<void>
}
const windows = process.platform === 'win32'
const dir =
  process.platform === 'darwin' ? dirname(dirname(dirname(process.execPath))) : dirname(process.execPath)
type UpdateKind = NonNullable<State['updateFeedback']>['kind']
type Detail = Pick<
  NonNullable<State['updateFeedback']>,
  'percent' | 'transfer' | 'interrupted' | 'reminder'
>
export type UpdateProgress = (message: string, kind: UpdateKind, manual: boolean, detail?: Detail) => void
type UpdateTask = {
  manual: boolean
  message: string
  kind: UpdateKind
  detail?: Detail
  controller?: AbortController
}
let running: UpdateTask | undefined
let clearing = false
type Policy = {
  channel: UpdateChannel
  reminder: string
  remember: (value: string) => void
}
const updater = (root: string) => createRequire(import.meta.url)(join(root, 'update.cjs')) as Updater
export function cancelUpdate() {
  if (running?.controller && running.detail?.percent != null) {
    running.manual = true
    running.controller.abort()
  }
}
export async function clearUpdateCache(root: string, profile: string, en: boolean, report: UpdateProgress) {
  if (running || clearing) return
  clearing = true
  try {
    await updater(root).clearCache(join(profile, 'update-cache'))
    report(en ? 'Update cache cleared' : '更新缓存已清理', 'success', true)
  } catch {
    report(en ? 'Could not clear the update cache' : '无法清理更新缓存', 'info', true)
  } finally {
    clearing = false
  }
}

async function latest(api: Updater, stable: Config, current: string, channel: UpdateChannel) {
  const primary = await api.check(stable, current)
  if (channel === 'stable') return { ...primary, config: stable, missing: false }
  const preview: Config = {
    ...stable,
    channel,
    url: stable.url.replace(/latest-([^/]+\.json)$/, 'preview-$1')
  }
  if (preview.url === stable.url) return { ...primary, config: stable, missing: true }
  try {
    const candidate = await api.check(preview, current)
    if (
      candidate.m &&
      (!primary.m || candidate.m.version.localeCompare(primary.m.version, 'en', { numeric: true }) > 0)
    )
      return { ...candidate, config: preview, missing: false }
  } catch (error) {
    if (!(error instanceof Error && error.message === '未发布更新清单')) throw error
    return { ...primary, config: stable, missing: true }
  }
  return { ...primary, config: stable, missing: false }
}

// Never forward URLs, filesystem paths or server-provided text from exceptions.
function failureReason(error: unknown, en: boolean) {
  const t = (zh: string, english: string) => (en ? english : zh)
  if (error instanceof Error) {
    if (error.name === 'TimeoutError') return t('连接超时，请重试', 'Connection timed out. Try again.')
    if ('code' in error) {
      if (error.code === 'ENOSPC') return t('磁盘空间不足', 'Not enough disk space.')
      if (error.code === 'EACCES' || error.code === 'EPERM')
        return t(
          '安装目录没有写入权限。请从官方发行页下载新版安装包，以相同安装范围升级。',
          'No write access. Download the installer from the official release page and choose the same installation scope.'
        )
    }
    switch (error.message) {
      case 'fetch failed':
      case '未发布更新清单':
      case '更新服务器不可用':
        return t(
          '无法连接更新服务，请检查网络后重试',
          'Cannot reach the update service. Check your connection and retry.'
        )
      case '发布签名无效':
        return t('发布签名无效', 'Invalid release signature.')
      case '不完整的 Electron 安装':
      case '无效安装程序':
        return t(
          '安装文件不完整，请重新获取发行包',
          'Invalid installation files. Download the release again.'
        )
      case '更新平台或类型不匹配':
        return t('更新平台或类型不匹配', 'The release does not match this platform or package type.')
      case '旧格式发行包不支持自动安装':
        return t('旧格式发行包需要手动安装', 'This older package format requires manual installation.')
      case '更新包校验失败':
      case '无效文件长度或版本':
      case '响应超限':
        return t('更新包校验失败，请重新检查更新', 'Package verification failed. Check for updates again.')
      case '更新通道不匹配':
        return t('更新通道不匹配', 'Update channel mismatch.')
      case '发布清单无效':
      case '无效版本':
        return t('发布清单无效', 'Invalid release manifest.')
    }
    if (error instanceof SyntaxError) return t('无法读取更新信息', 'Cannot read update information.')
  }
  return t('请稍后重试', 'Please try again later.')
}
export function acknowledge(w: BrowserWindow, onRestart: (updated: boolean) => void) {
  if (!app.isPackaged) return
  const token = process.env.LIGHTMUSIC_CONFIRM
  const restored = process.env.LIGHTMUSIC_ROLLBACK === '1'
  delete process.env.LIGHTMUSIC_ROLLBACK
  if (restored && !token) return onRestart(false)
  if (!token || !/^[a-f0-9]{32}$/.test(token)) return
  delete process.env.LIGHTMUSIC_CONFIRM
  setTimeout(async () => {
    try {
      if (
        !w.isDestroyed() &&
        (await w.webContents.executeJavaScript('Boolean(document.querySelector("main"))'))
      ) {
        writeFileSync(join(windows ? dir : dirname(dir), '.ready-' + token), app.getVersion(), {
          flag: 'wx'
        })
        onRestart(true)
      }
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
  report: UpdateProgress,
  policy: Policy,
  startup?: { download: boolean }
) {
  const t = (zh: string, english: string) => (en ? english : zh)
  if (clearing) return
  if (running) {
    // A manual request can follow an automatic check without starting a second download.
    if (!startup) {
      running.manual = true
      report(running.message, running.kind, true, running.detail)
    }
    return
  }
  const task: UpdateTask = { manual: !startup, message: '', kind: 'loading' }
  running = task
  function progress(message: string, kind: UpdateKind = 'loading', detail?: Detail) {
    task.message = message
    task.kind = kind
    task.detail = detail
    report(message, kind, task.manual, detail)
  }
  try {
    const stable: Config = JSON.parse(readFileSync(join(root, 'update.json'), 'utf8'))
    if (!stable.url || !stable.publicKey)
      return progress(t('此版本尚未配置签名发布源', 'No signed release source configured'), 'info')
    const platform = ({ darwin: 'mac', win32: 'win', linux: 'linux' } as Record<string, string>)[
      process.platform
    ]
    if (!platform || !['x64', 'arm64'].includes(process.arch))
      return progress(t('当前平台暂不支持升级', 'Unsupported update platform'), 'info')
    stable.channel = 'stable'
    stable.url = stable.url.replace(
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
      return progress(t('仅支持正式分发版本更新', 'Packaged releases only'), 'info')
    const api = updater(root)
    const current = app.getVersion()
    progress(t('正在检查更新…', 'Checking for updates…'))
    const { m, envelope, config, missing } = await latest(api, stable, current, policy.channel)
    if (!m) {
      if (missing)
        return progress(
          t('暂无测试版，也没有更高的稳定版', 'No preview or newer stable release available') +
            ' · ' +
            current,
          'info'
        )
      return progress(t('已经是最新版本', 'Up to date') + ' · ' + current, 'success')
    }
    const channel = m.channel ?? 'stable'
    const versionKey = channel + ':' + m.version + ':'
    if (!task.manual && suppressUpdate(policy.reminder, channel, m.version)) {
      return progress(
        t('已按提醒设置略过版本 ', 'Skipped according to your reminder settings · ') + m.version,
        'info'
      )
    }
    const available =
      (channel === 'preview'
        ? t('发现测试版 ', 'Preview available · ')
        : t('发现新版本 ', 'Update available · ')) + m.version
    const release = { version: m.version, size: m.size, notes: m.notes.trim(), channel }
    function defer(answer: string) {
      if (answer !== 'skipUpdate' && answer !== 'remindUpdate') return false
      const skip = answer === 'skipUpdate'
      policy.remember(versionKey + (skip ? 0 : Date.now() + day))
      progress(
        available +
          (skip
            ? t('，已跳过此版本', ' · Version skipped')
            : t('，已延后 24 小时提醒', ' · Reminder deferred for 24 hours')),
        'info'
      )
      return true
    }
    const hidden = () => w.isDestroyed() || !w.isVisible() || w.isMinimized()
    if (hidden() && !startup?.download) return progress(available, 'info')
    const record = join(profile, 'pending-update.json')
    let stage = ''
    if (existsSync(record)) {
      try {
        const saved = JSON.parse(readFileSync(record, 'utf8'))
        if (saved.envelope === envelope && /^\.lightmusic-[a-zA-Z0-9]{6}$/.test(saved.name)) {
          const path = join(dirname(dir), saved.name)
          if (existsSync(path) && !existsSync(join(path, 'fresh')) && !existsSync(join(path, 'broker'))) {
            progress(t('正在校验已下载的更新 ', 'Verifying downloaded update ') + m.version + '…')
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
        if (hidden()) return progress(available, 'info')
        progress(available, 'prompt')
        const answer = await ask({
          kind: 'update',
          title: 'LightMusic ' + current + ' → ' + m.version,
          description: t(
            '下载完成后会先校验更新包，再由你决定何时重启安装。',
            'After the download is verified, you can choose when to restart and install.'
          ),
          release,
          confirm: t('下载更新', 'Download'),
          cancel: t('稍后', 'Later')
        })
        task.manual = true
        if (defer(answer)) return
        if (answer !== 'confirm')
          return progress(available + t('，已暂缓下载', ' · Download postponed'), 'info')
      }
      const controller = new AbortController()
      task.controller = controller
      const downloading = t('正在下载 ', 'Downloading ') + m.version
      progress(downloading + '…', 'loading', { percent: 0 })
      stage = await api.download(
        dir,
        config,
        current,
        envelope,
        (percent, transfer) => {
          if (percent === 100) return progress(t('正在校验更新 ', 'Verifying update ') + m.version + '…')
          const label =
            transfer.mode === 'delta'
              ? t('增量更新 ', 'Incremental update ')
              : transfer.mode === 'resume'
                ? t('继续下载 ', 'Resuming ')
                : transfer.mode === 'fallback'
                  ? t('改为完整下载 ', 'Full download ')
                  : t('正在下载 ', 'Downloading ')
          progress(label + m.version + ' · ' + percent + '%', 'loading', { percent, transfer })
        },
        { cache: join(profile, 'update-cache'), signal: controller.signal }
      )
      task.controller = undefined
      writeFileSync(record, JSON.stringify({ envelope, name: basename(stage) }))
    }
    const verified = t('已下载并校验 ', 'Downloaded and verified · ') + m.version
    const later = () =>
      progress(verified + t('，再次检查更新可继续安装', '. Check for updates again to install.'), 'success')
    if (hidden()) return later()
    progress(verified, 'prompt')
    const install = await ask({
      kind: 'install',
      title: t('重启并安装 LightMusic ', 'Restart and install LightMusic ') + m.version + t('？', '?'),
      description: t(
        '更新包已通过校验。重启会中断播放。',
        'Update verified. Restarting will interrupt playback.'
      ),
      release,
      confirm: t('重启并安装', 'Restart and install'),
      cancel: t('稍后安装', 'Later')
    })
    task.manual = true
    if (defer(install)) return
    if (install !== 'confirm') return later()
    if (policy.reminder.startsWith(versionKey)) policy.remember('')
    progress(t('正在准备安装…', 'Preparing installation…'))
    await api.prepare(dir, stage, config, current, envelope)
    app.quit()
  } catch (e) {
    if (task.controller?.signal.aborted)
      return progress(
        t('已取消下载，可再次检查更新以继续', 'Download cancelled. Check again to resume.'),
        'info',
        { interrupted: true }
      )
    progress(
      t('更新失败，当前安装未更改', 'Update failed. Installation unchanged') + ' · ' + failureReason(e, en),
      'error'
    )
  } finally {
    running = undefined
  }
}
