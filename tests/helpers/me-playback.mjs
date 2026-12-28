// 来源自行解码，静音套件无法通过 LightMusic 分析器检查其 PCM。须同时验证 Chromium 播放与主时钟推进。
export async function monitorMePlayback(app) {
  const monitor = await app.evaluateHandle(({ app, session, webContents }) => {
    const playing = new Set()
    const isolated = session.fromPartition('me-player')
    app.on('web-contents-created', (_, wc) => {
      if (wc.session !== isolated) return
      wc.on('media-started-playing', () => playing.add(wc))
      wc.on('media-paused', () => playing.delete(wc))
      wc.once('destroyed', () => playing.delete(wc))
    })
    return () => webContents.getAllWebContents().some((wc) => playing.has(wc))
  })
  return () => monitor.evaluate((isPlaying) => isPlaying())
}
