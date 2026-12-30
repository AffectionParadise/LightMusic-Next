import { expect, it } from 'vitest'
import { playerPageLayout } from '../../src/renderer/src/features/shell/playerPageModel'

const view = {
  full: true, video: false, browse: false, graphic: false, style: 'normal',
  immersiveCover: false, showLyrics: false, narrow: false, shortPlayer: false
}

it('播放器折叠时无残留页，视频优先于封面浏览，浏览优先于动画', () => {
  const mixed = { ...view, style: 'nebbia', browse: true }
  expect(Object.values(playerPageLayout({ ...mixed, full: false })).some(Boolean)).toBe(false)
  expect(playerPageLayout({ ...mixed, video: true })).toMatchObject({
    watching: true, playerPage: false, animated: false, picking: false, sidebar: false
  })
  expect(playerPageLayout(mixed)).toMatchObject({ picking: true, animated: false, playerPage: false })
})

it('歌词图片和不可用的舞台样式回到普通播放页，仍向主进程报告播放页', () => {
  const scene = { ...view, style: 'nebbia' }
  expect(playerPageLayout(scene)).toMatchObject({ playerPage: true, animated: true, sidebar: false })
  for (const options of [{ graphic: true }, { style: 'missing' }])
    expect(playerPageLayout({ ...scene, ...options })).toMatchObject({
      playerPage: true, animated: false, musicPage: true, sidebar: true
    })
})

it('窄窗沉浸封面可切换至歌词，短窗普通封面不占侧栏', () => {
  const narrow = { ...view, immersiveCover: true, narrow: true, shortPlayer: true }
  expect(playerPageLayout(narrow)).toMatchObject({ immersive: true, switchable: true, sidebar: true })
  expect(playerPageLayout({ ...narrow, showLyrics: true })).toMatchObject({
    immersive: false, switchable: true, sidebar: false
  })
  expect(playerPageLayout({ ...view, shortPlayer: true }).sidebar).toBe(false)
})
