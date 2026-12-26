import { existsSync } from 'node:fs'
import { join } from 'node:path'

// The bundled Windows plugins are shared by local conversion and offline MV remuxing.
export function mediaRuntime(root: string, cache: string) {
  const gst = join(root, 'gstreamer'),
    bin = join(gst, 'bin')
  const win = process.platform === 'win32'
  const native = process.env.GSTREAMER_1_0_ROOT_MSVC_ARM64
  const gstNative =
    win && process.arch === 'arm64' && native && existsSync(join(native, 'bin', 'gst-launch-1.0.exe'))
      ? join(native, 'bin', 'gst-launch-1.0.exe')
      : undefined
  const gstCommand = win
    ? gstNative || join(bin, 'gst-launch-1.0.exe')
    : [
        '/usr/bin/gst-launch-1.0',
        '/opt/homebrew/bin/gst-launch-1.0',
        '/usr/local/bin/gst-launch-1.0',
        '/Library/Frameworks/GStreamer.framework/Versions/1.0/bin/gst-launch-1.0'
      ].find((path) => existsSync(path))
  const ffmpeg = ['/usr/bin/ffmpeg', '/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg'].find((path) =>
    existsSync(path)
  )
  if (!gstCommand && !ffmpeg) throw Error('此格式需要安装 GStreamer 或 FFmpeg')
  const env =
    !win || gstNative
      ? process.env
      : {
          ...process.env,
          PATH: bin + ';' + process.env.PATH,
          GST_PLUGIN_SYSTEM_PATH: join(gst, 'lib/gstreamer-1.0'),
          GST_PLUGIN_PATH: '',
          GST_REGISTRY_FORK: 'no',
          GST_REGISTRY: join(cache, 'registry.bin'),
          GST_PLUGIN_SCANNER: join(gst, 'libexec/gstreamer-1.0/gst-plugin-scanner.exe')
        }
  return { gstCommand, ffmpeg, env }
}

// Do not probe video, capture and device plugins on the first stereo decode.
// gst-launch misreads non-ASCII plugin names on Windows. Run from the
// bundled bin directory with fixed relative names, never from the media folder.
export function coldStemPlugins(env: NodeJS.ProcessEnv, path: string) {
  const base = env.GST_PLUGIN_SYSTEM_PATH
  if (env === process.env || !base || !env.GST_REGISTRY ||
      existsSync(env.GST_REGISTRY) || !/\.(?:mp3|m4a)$/i.test(path)) return []
  const plugins = ['coreelements', 'audioparsers', 'typefindfunctions', 'id3demux',
    'mpg123', 'audioconvert', 'audioresample', 'playback', 'isomp4', 'libav']
  return ['--gst-disable-registry-update', '--gst-plugin-load=' +
    plugins.map(name => '../lib/gstreamer-1.0/gst' + name + '.dll').join(',')]
}

// An empty string selects the system defaults on Windows. Point discovery
// at a non-directory inside the bundle and load only the plugins above.
export function stemPluginEnv(env: NodeJS.ProcessEnv) {
  const none = join(env.GST_PLUGIN_SYSTEM_PATH!, 'gstcoreelements.dll')
  return { ...env, GST_PLUGIN_SYSTEM_PATH: none, GST_PLUGIN_PATH: none,
    GST_PLUGIN_SYSTEM_PATH_1_0: none, GST_PLUGIN_PATH_1_0: none }
}
