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
