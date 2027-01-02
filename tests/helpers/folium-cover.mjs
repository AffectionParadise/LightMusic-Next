import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

// 只在合成回归给两首测试音频设置不同的随包图片，不修改本地歌曲的元数据。
export function glassTestCover(profile, index) {
  const cache = join(profile, 'media-cache')
  mkdirSync(cache, { recursive: true })
  const art = readFileSync(resolve('resources/theme/images', index ? 'deepSea.jpg' : 'autumn.jpg'))
  const name = createHash('sha256').update(art).digest('hex') + '.jpeg'
  writeFileSync(join(cache, name), art)
  return { cover: 'light://cover/' + name, coverChecked: true }
}

// 只观察本次舞台收到的封面。每个文档按首次上传顺序编号，切回首曲应重新上传第一张。
// 统计真实的 WebGL 纹理上传，收到了消息但没有换掉材质时仍然失败。
export function observeGlassCover() {
  const accepted = new Set()
  const seen = []
  window.addEventListener('message', ({ source, data }) => {
    if (source !== window.parent || data?.__c100 !== 1) return
    const cover = data.type === 'init' ? data.payload.song?.cover : data.type === 'lm-cover' && data.payload.cover
    if (cover && cover.startsWith('data:image/jpeg')) accepted.add(cover)
  })
  const gl = WebGL2RenderingContext.prototype
  for (const key of ['texImage2D', 'texSubImage2D']) {
    const upload = gl[key]
    gl[key] = function (...args) {
      const result = upload.apply(this, args)
      const image = args.at(-1)
      if (image instanceof HTMLImageElement && accepted.has(image.src)) {
        if (!seen.includes(image.src)) seen.push(image.src)
        window.glassTexture = seen.indexOf(image.src)
      }
      return result
    }
  }
}

export async function verifyGlassCover(pair, index) {
  await Promise.all(pair.map(frame => frame.waitForFunction(i => window.glassTexture === i, index)))
  console.log('glass texture', index, pair.length)
}
