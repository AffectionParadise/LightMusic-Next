import { existsSync } from 'node:fs'
import { join } from 'node:path'

// 旧清单含有 Media Foundation 的设备探测结果，不与离线管线或独占输出混用。
export const offlineRegistry = 'offline-plugins-v1.bin'

// Windows 同时枚举硬件编码器会阻塞其他冷启动。文件解码和转封装使用随附的软件编解码器。
// 新增管线需同时核对元素所属插件和离线样本，实际需要设备的输出端另行配置。
const offlinePlugins = [
  'coreelements', 'app', 'typefindfunctions', 'playback', 'autodetect',
  'audioconvert', 'audioparsers', 'audioresample', 'audiotestsrc', 'audiofx', 'volume',
  'level', 'equalizer', 'replaygain', 'spectrum', 'soundtouch',
  'wavparse', 'wavenc', 'aiff', 'flac', 'id3demux', 'mpg123', 'ogg', 'opus', 'vorbis',
  'libav', 'isomp4', 'matroska', 'avi', 'flv', 'mpegtsdemux', 'hls', 'adaptivedemux2',
  'openh264', 'theora', 'vpx', 'videoconvertscale', 'videoparsersbad', 'videotestsrc', 'subparse'
].join(',')

export function bundledMediaEnv(root: string, cache: string): NodeJS.ProcessEnv {
  const gst = join(root, 'gstreamer')
  const plugins = join(gst, 'lib/gstreamer-1.0')
  const registry = join(cache, offlineRegistry)
  const scanner = join(gst, 'libexec/gstreamer-1.0/gst-plugin-scanner.exe')
  return {
    ...process.env,
    PATH: join(gst, 'bin') + ';' + process.env.PATH,
    GST_PLUGIN_SYSTEM_PATH: plugins,
    GST_PLUGIN_SYSTEM_PATH_1_0: plugins,
    GST_PLUGIN_PATH: '',
    GST_PLUGIN_PATH_1_0: '',
    GST_PLUGIN_LOADING_WHITELIST: offlinePlugins,
    GST_REGISTRY_FORK: 'no',
    GST_REGISTRY: registry,
    GST_REGISTRY_1_0: registry,
    GST_PLUGIN_SCANNER: scanner,
    GST_PLUGIN_SCANNER_1_0: scanner
  }
}

// 本地转换与离线 MV 重新封装共用随附的 Windows 插件。
export function mediaRuntime(root: string, cache: string) {
  const bin = join(root, 'gstreamer', 'bin')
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
  const env = !win || gstNative ? process.env : bundledMediaEnv(root, cache)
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
