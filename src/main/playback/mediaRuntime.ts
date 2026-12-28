import { existsSync } from 'node:fs'
import { join } from 'node:path'

// 本地转换与离线 MV 重新封装共用随附的 Windows 插件。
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

// 首次立体声解码不探测视频、采集和设备插件。Windows 下 gst-launch 会误读非 ASCII 插件名，
// 须从随附 bin 目录以固定相对名称运行，禁止从媒体目录启动。
export function coldStemPlugins(env: NodeJS.ProcessEnv, path: string) {
  const base = env.GST_PLUGIN_SYSTEM_PATH
  if (env === process.env || !base || !env.GST_REGISTRY ||
      existsSync(env.GST_REGISTRY) || !/\.(?:mp3|m4a)$/i.test(path)) return []
  const plugins = ['coreelements', 'audioparsers', 'typefindfunctions', 'id3demux',
    'mpg123', 'audioconvert', 'audioresample', 'playback', 'isomp4', 'libav']
  return ['--gst-disable-registry-update', '--gst-plugin-load=' +
    plugins.map(name => '../lib/gstreamer-1.0/gst' + name + '.dll').join(',')]
}

// Windows 下空字符串会选用系统默认值。将发现路径指向包内非目录位置，仅加载以上插件。
export function stemPluginEnv(env: NodeJS.ProcessEnv) {
  const none = join(env.GST_PLUGIN_SYSTEM_PATH!, 'gstcoreelements.dll')
  return { ...env, GST_PLUGIN_SYSTEM_PATH: none, GST_PLUGIN_PATH: none,
    GST_PLUGIN_SYSTEM_PATH_1_0: none, GST_PLUGIN_PATH_1_0: none }
}
