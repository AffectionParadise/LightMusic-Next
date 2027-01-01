import { app, nativeImage, protocol } from 'electron'
import { join, dirname } from 'node:path'
import { pathToFileURL } from 'node:url'
import fs from 'node:fs'
import { nativeWayland, shortcutPortal } from '../windows/desktopCapabilities'
import { systemMediaStartup } from '../integrations/systemMediaControls'
import { cacheLocation } from './cacheLocation'
import { adapterReader, gpuStartup } from './graphics'
import { backgroundTest, preventBackgroundActivation } from '../windows/testWindow'
import { defaultProfile } from './profile'

// 应用身份、资料目录和启动开关必须在 Electron 就绪前确定。
export function configureStartup(dir: string) {
  const root = app.isPackaged ? join(process.resourcesPath, 'assets') : join(app.getAppPath(), 'resources')
  const appTitle = 'LightMusic'
  app.setName(appTitle)
  if (backgroundTest && process.platform === 'win32') app.once('will-quit', preventBackgroundActivation())
  if (backgroundTest && process.platform === 'darwin') app.setActivationPolicy('accessory')
  // 桌面门户权限使用与 install-desktop.sh 一致的身份。
  if (process.platform === 'linux') app.setDesktopName('org.lightmusic.desktop.electron.desktop')
  if (nativeWayland(process.platform, app.commandLine.getSwitchValue('ozone-platform'), process.env)) {
    const features = shortcutPortal(
      app.commandLine.getSwitchValue('enable-features'),
      app.commandLine.getSwitchValue('disable-features')
    )
    if (features) app.commandLine.appendSwitch('enable-features', features)
  }
  if (app.isPackaged) {
    process.title = appTitle
    if (process.platform === 'win32') app.setAppUserModelId('org.lightmusic.desktop.electron')
  }
  const icon = nativeImage.createFromPath(join(root, 'logo.png'))
  const debugSnapshot = !app.isPackaged && process.env.LIGHTMUSIC_DEBUG_RENDERER === '1'
  const portable = join(dirname(process.execPath), 'LightMusic Data')
  let profile = defaultProfile(app.getPath('appData'))
  if (
    process.platform === 'win32' &&
    app.isPackaged &&
    fs.existsSync(join(dirname(process.execPath), 'portable.flag'))
  ) {
    try {
      fs.mkdirSync(portable, { recursive: true })
      fs.accessSync(portable, fs.constants.W_OK)
      profile = portable
    } catch {
      /* 回退到 AppData。 */
    }
  }
  if (process.env.LIGHTMUSIC_PROFILE) profile = process.env.LIGHTMUSIC_PROFILE
  const renderGpu = gpuStartup(profile, app.commandLine)
  const graphicsAdapter = adapterReader(() => app.getGPUInfo('complete'))
  app.on('child-process-gone', (_event, details) => {
    if (details.type === 'GPU') graphicsAdapter.invalidate()
  })
  const mediaStartup = systemMediaStartup(profile, app.commandLine)
  const location = cacheLocation(profile)
  const cache = location.info().active
  app.setPath('userData', profile)
  protocol.registerSchemesAsPrivileged([
    {
      scheme: 'light',
      privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true }
    }
  ])
  const dev = !app.isPackaged && process.env.ELECTRON_RENDERER_URL
  const base = dev ? new URL(dev).href : pathToFileURL(join(dir, '../renderer/index.html')).href
  return {
    root,
    appTitle,
    icon,
    debugSnapshot,
    profile,
    renderGpu,
    graphicsAdapter,
    mediaStartup,
    location,
    cache,
    base
  }
}
