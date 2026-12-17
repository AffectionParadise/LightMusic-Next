// The provider owns its decoder. Muted suites cannot inspect its PCM via
// LightMusic's analyser. Require Chromium playback and an advancing main clock.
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
