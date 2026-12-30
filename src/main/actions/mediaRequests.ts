import type { Command, Local, State } from '../../shared/model'
import { active } from '../../shared/model'
import { KugouMemberError, memberRestrictionMessage } from '../../shared/sourceAccounts'
import { linkedVideo } from '../../services/media/mvDetails'
import { mediaIssue, serviceError } from '../../services/media/streamErrors'
import type { createDirectoryReader } from '../downloads/directoryReader'
import type { SourceAccounts } from '../integrations/sourceAccounts'
import { canQueueDirectorySong } from '../playback/directoryPlay'
import type { VideoProbe } from '../playback/videoProbe'
import type { PlaybackIntent } from '../playback/requestIdentity'

export function createMediaRequests({
  state: s, video, directories, putSongs, command, isExiting, lookup, begin
}: {
  begin: () => PlaybackIntent
  state: State
  video: Pick<VideoProbe, 'begin' | 'finish' | 'unavailableVideo'>
  directories: Pick<ReturnType<typeof createDirectoryReader>, 'directoryTracks'>
  putSongs: (tracks: Local[]) => void
  command: (c: Command) => Promise<string>
  isExiting: () => boolean
  lookup: (id: string) => Local | undefined
}) {
  async function playDirectory(key: string, account?: Pick<SourceAccounts, 'readDirectory'>) {
    if (isExiting()) return ''
    const task = video.begin()
    const { session, stale: superseded } = begin()
    const queue = s.queue
    const en = s.prefs.language === 'en'
    const stale = () => task.signal.aborted || superseded() || queue !== s.queue
    try {
      const result = account
        ? await account.readDirectory(key, AbortSignal.any([task.signal, AbortSignal.timeout(180000)]))
        : await directories.directoryTracks(key, task, 'play')
      if (stale()) return ''
      if (!result) return en ? 'Reopen this directory and try again' : '请重新打开此目录后重试'
      const songs = result.songs.filter((t) => canQueueDirectorySong(t, result.source))
      if (!songs.length) return en ? 'No playable songs in this directory' : '这个目录没有可播放的歌曲'
      putSongs(songs)
      const skipped = result.missing + result.songs.length - songs.length
      return command({
        type: 'play',
        ids: songs.map((t) => t.id),
        session,
        origin: result.name.slice(0, 180)
      }).then((message) => {
        if (message || !skipped || s.session === session || active(s)?.id !== songs[0].id) return message
        return en
          ? `Skipped ${skipped} unavailable track${skipped === 1 ? '' : 's'}`
          : `已跳过 ${skipped} 首不可用歌曲`
      })
    } catch (error) {
      if (stale()) return ''
      if (error instanceof KugouMemberError) return memberRestrictionMessage(en, error.restriction)
      if (account && error instanceof Error) {
        if (error.message === 'folderRestricted')
          return en ? 'This account cannot open this folder.' : '当前账号无权查看这个收藏夹'
        if (error.message === 'listRestricted')
          return en
            ? 'Kugou requires verification. Check Kugou and retry later.'
            : '酷狗限制了歌单请求，请在酷狗查看验证提示后重试'
        if (error.message === 'expired')
          return en ? 'Session expired. Sign in again.' : '登录已过期，请重新登录'
        if (error.message === 'changed')
          return en ? 'Account or list changed. Refresh to continue.' : '账号或列表已变化，请刷新后重试'
      }
      if (error instanceof Error && error.message === 'Directory preview')
        return en
          ? 'Only part of this directory is available. Open it to choose tracks.'
          : '来源仅提供部分内容，请进入详情选择播放'
      if (error instanceof Error && error.message === 'Directory limit')
        return en ? 'Directory too large. Select tracks to play.' : '目录过大，请进入详情分批选择播放'
      return en ? 'Could not load the full directory. Try again.' : '未能完整读取目录，请稍后重试'
    } finally {
      video.finish(task)
    }
  }
  async function requestVideo(id: string, play: boolean) {
    const song = lookup(id)
    if (!song) return video.unavailableVideo()
    // 仅播放意图占用探测槽位。下载详情查询独立完成，退出或录音替换后两者均失效。
    const intent = play ? begin() : undefined
    const controller = play ? video.begin() : new AbortController()
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(9000)])
    const stale = () => controller.signal.aborted || isExiting() || intent?.stale() || lookup(id) !== song
    try {
      const clip = await linkedVideo(song, play ? 'play' : 'download', signal)
      if (stale()) return ''
      signal.throwIfAborted()
      putSongs([clip])
      return command(intent
        ? { type: 'play', ids: [clip.id], session: intent.session }
        : { type: 'download', id: clip.id })
    } catch (error) {
      if (stale()) return ''
      const en = s.prefs.language === 'en'
      const reason = mediaIssue(error, en, signal.aborted)
      if (reason) return reason
      if (serviceError(error) === 'format')
        return en ? 'Invalid music video details from the source' : '原站返回的 MV 详情格式或编号不匹配'
      return en ? 'Unable to load music video details' : '无法获取歌曲 MV 详情'
    } finally {
      if (play) video.finish(controller)
    }
  }
  return { playDirectory, requestVideo }
}
