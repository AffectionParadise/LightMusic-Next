import { useId, useState, type ReactNode } from 'react'
import { Info } from 'lucide-react'
import type { Prefs } from '../../shared/model'

const explanations: Partial<Record<keyof Prefs, [string, string]>> = {
  reduce: [
    '减少界面过渡和动态背景的运动。需要更安静的画面时可以开启。',
    'Limit transitions and background motion for a steadier interface.'
  ],
  simulateLyrics: [
    '开启逐字高亮后，缺少逐字时间轴的歌词会按每行时长估算进度。已有逐字时间轴的歌词仍使用原始时间。',
    'With word highlighting on, line timing is used to estimate progress only when word timing is missing.'
  ],
  offset: [
    '歌词慢了就调大，快了就调小。正值让歌词提前显示，负值让歌词延后显示。',
    'Increase the value if lyrics lag behind the music. Positive values show lyrics earlier, negative values later.'
  ],
  follow: [
    '手动滚动歌词后，等待这段时间再回到当前行。设为 0 时，需手动恢复跟随。',
    'After scrolling, wait this long before returning to the current line. Set to 0 to resume manually.'
  ],
  miniHide: [
    '将迷你窗口拖到屏幕边缘，移开指针后窗口会收起。把指针移回边缘即可展开。',
    'Dock the mini player at the screen edge. It collapses when you move away and opens when you return.'
  ],
  doubleClick: [
    '跟随来源列表时，从当前列表开始播放，下载管理中只播放双击的曲目。插入下一首或追加到队尾会保留队列中的其他歌曲。',
    'Follow source plays the current list, or just the selected download. Insert and append keep other tracks in the queue.'
  ],
  preload: [
    '播放当前歌曲时提前准备下一首本地音乐，缩短切歌时的等待。',
    'Prepare the next local track during playback to shorten the wait between songs.'
  ],
  autoResume: [
    '启动时自动播放上次的歌曲。开启「记住播放进度」可从上次停下的位置继续，否则从头播放。',
    'Play the last track on launch. Enable Remember position to continue where you stopped, or leave it off to start from the beginning.'
  ],
  autoSwitch: [
    '在线歌曲无法播放时，按歌名、歌手等信息从其他音源查找匹配版本，实际音质可能不同。',
    'When an online song fails, look for a matching title and artist on other services. Audio quality may differ.'
  ],
  downloadSwitch: [
    '原下载地址不可用时，尝试从其他音源匹配同一首歌。只希望下载所选音源的版本时可关闭。',
    'Try matching the song on another service if the download fails. Turn this off to use only the selected source.'
  ],
  skipFailed: [
    '加载失败后等待 2 秒再切歌，连续跳过达到上限时停止。单曲循环、播完暂停或队列只有一首歌时不会跳过。',
    'Wait two seconds after a failure and stop at the skip limit. Repeat one, pause after track and single-track queues never skip.'
  ],
  connectionRetries: [
    '网络连接失败后最多重试的次数。设为 0 可关闭自动重试。',
    'Maximum retries after a connection failure. Set to 0 to disable automatic retries.'
  ],
  output: [
    '共享模式允许其他应用同时发声。WASAPI 独占会单独占用所选设备，遇到无声或设备冲突时可切回系统共享。',
    'Shared mode lets other apps play audio. WASAPI exclusive reserves the device. Switch to Shared if audio stops or another app needs the device.'
  ],
  resampleQuality: [
    '音源和输出采样率不同时才需要转换。提高转换质量会增加处理器负载。',
    'Resampling is needed when source and output rates differ. Higher quality uses more CPU.'
  ],
  lowLatency: [
    '缩短音频缓冲以加快操作响应。如果播放出现断音，尝试关闭此项。',
    'Reduce buffering for faster response. Turn this off if you hear dropouts.'
  ],
  depth: [
    '自动协商会选择设备支持的格式。提高输出位深无法恢复音源中缺失的细节。',
    'Negotiation selects a supported device format. Higher output bit depth cannot recover detail missing from the recording.'
  ],
  minimum: [
    '扫描时跳过短于此时长的音频。设为 0 可保留短音频和无法读取时长的文件。',
    'Skip shorter files during scanning. Set to 0 to include short files and files with unknown duration.'
  ],
  duplicate: [
    '下载目录中已有同名文件时，可自动追加编号、跳过本次下载，或每次询问。',
    'If the filename is taken, add a number, skip the download or ask each time.'
  ],
  downloadPattern: [
    '用 {title} 表示标题、{artist} 表示歌手、{id} 表示资源编号。模板必须包含 {title}，扩展名会自动添加。',
    'Use {title} for the title, {artist} for the artist and {id} for the resource ID. Include {title}. The extension is added automatically.'
  ],
  verbatimTimeline: [
    '音源提供逐字时间时，保存为 LML 供支持逐字高亮的播放器使用。只有逐行时间时仍保存为 LRC。',
    'Save word timing as LML for compatible players. Lyrics with line timing only are saved as LRC.'
  ],
  defaultSource: [
    '选择歌曲搜索的起始音源。喜马拉雅和猫耳会直接进入节目搜索。开启音源记忆后，优先使用上次的选择。',
    'Choose the starting source for songs. Ximalaya and MissEvan open Shows. Remembered sources take priority.'
  ],
  rememberSources: [
    '歌曲、节目、歌手、专辑等分类分别记住音源。搜索框旁的快捷切换会优先保留当前音源。',
    'Songs, shows, artists and albums remember their sources separately. Quick switches keep the current source when supported.'
  ],
  suggest: [
    '输入时会向搜索服务发送关键词以获取建议。关闭后仍可手动搜索，热搜和历史记录不受影响。',
    'Send keywords to the search service as you type. Turning this off keeps manual search, trending searches and history available.'
  ],
  searchLimit: [
    '各分类分别保留最近的关键词。调低上限会移除较早的记录。',
    'Each category keeps its own recent keywords. Lowering this limit removes older entries.'
  ],
  mediaTimeout: [
    '加载在线媒体或下载时，连接长时间没有响应就会超时。网络较慢时可适当调大。',
    'Limit how long online playback and downloads wait for a response. Increase this on slower connections.'
  ]
}

export function SettingExplanation({
  pref,
  title,
  en,
  children
}: {
  pref: keyof Prefs
  title: string
  en: boolean
  children: ReactNode
}) {
  const [expanded, toggle] = useState(false)
  const id = useId()
  const text = explanations[pref]
  if (!text) return children
  const label = en
    ? (expanded ? 'Hide help for ' : 'Show help for ') + title
    : (expanded ? '收起' : '展开') + '「' + title + '」说明'
  return (
    <div className="explained-setting" data-pref={pref}>
      <div className="setting-line">
        {children}
        <button
          type="button"
          className="setting-info"
          aria-label={label}
          aria-expanded={expanded}
          aria-controls={id}
          aria-describedby={id}
          onClick={() => toggle(!expanded)}
        >
          <Info aria-hidden />
        </button>
      </div>
      <div id={id} className="setting-description" aria-hidden={!expanded}>
        <div>
          <p>{text[en ? 1 : 0]}</p>
        </div>
      </div>
    </div>
  )
}
