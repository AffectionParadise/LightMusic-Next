import { Reveal } from '../../ui/Disclosure'
import { supportsSheets } from '../../../../shared/sheets'
import { playbackSections } from './PlaybackSettings'
import { SettingExplanation } from './SettingExplanation'
import { Icon } from '../../ui/Controls'
import type { SettingSection } from './SettingsPanel'

import type { SettingControls, SettingsNavigation } from './SettingControls'

export function mediaSections(
  { s, en, set, open, cn, t, range, check, quality, segmented }: SettingControls,
  { linkTo }: SettingsNavigation
): SettingSection[] {
  return [
    ...playbackSections({ s, en, set, check, range, segmented, go: linkTo }),
    {
      title: cn('音质', 'Quality'),
      keywords: '无损 母带 全景声 音质 Quality Hi-Res HR Master Atmosphere',
      body: (
        <>
          {quality('playQuality', cn('播放音质偏好', 'Playback quality'))}
          {check('preferLossless', cn('播放时优先无损', 'Prefer lossless playback'))}
          {quality('mvQuality', cn('MV 播放画质上限', 'MV resolution limit'))}
        </>
      )
    },
    {
      title: cn('视频', 'Video'),
      keywords: 'MV 字幕 音量 视频 高对比度字幕 ASS 排版 Video captions',
      body: (
        <>
          {segmented('videoMode', cn('视频结束时', 'On video end'), [
            ['stop', cn('停止', 'Stop')],
            ['repeat', cn('单条循环', 'Repeat')],
            ['next', cn('连续观看', 'Next video')]
          ])}
          {check('separateVideoVolume', cn('视频独立音量', 'Separate video volume'))}
          {check('videoFocus', cn('视频专注模式', 'Focus on video'))}
          {check('videoOnly', cn('视频播放页隐藏专辑信息', 'Hide video details during playback'))}
          {range('videoSeek', cn('视频快进步长（秒）', 'Video seek (s)'), 1, 60)}
          {range(
            'videoHideMs',
            cn('隐藏视频控件（毫秒，0 为常显）', 'Hide video controls (ms), 0 to keep'),
            0,
            15000,
            100
          )}
          {check('resumeVideo', cn('关闭视频后恢复原曲', 'Resume music after video'))}
          {check('videoRemaining', cn('显示视频剩余时间', 'Show time left in video'))}
          {range('videoSpeed', cn('视频播放速度', 'Video speed'), 0.5, 2, 0.05)}
          {check('highContrastCaptions', cn('高对比字幕', 'High contrast captions'))}
          <Reveal>{s.prefs.highContrastCaptions && <p className="pref-note">{cn(
            '已暂时停用 ASS 原有颜色和定位，关闭后恢复。', 'ASS colors and positioning are suspended until you turn this off.'
          )}</p>}</Reveal>
          {range('subtitleOffset', cn('字幕偏移（秒）', 'Subtitle offset'), -30, 30, 0.1)}
          {range('subtitleSize', cn('字幕字号', 'Subtitle size'), 12, 56)}
        </>
      )
    },
    {
      title: cn('视频画中画', 'Picture in picture'),
      keywords: '小窗 悬浮 贴边 缩放 显示器 PiP snap resize monitor',
      body: (
        <>
          {check('pipLock', cn('按视频比例缩放', 'Match video aspect ratio'))}
          {check('pipSnap', cn('靠近屏幕边缘时吸附', 'Snap to screen edges'))}
          {check('rememberPip', cn('记住小窗位置和大小', 'Remember position and size'))}
        </>
      )
    },
    {
      title: cn('曲目工具', 'Track tools'),
      keywords: 'MV 曲谱 音频信息 曲目工具 Track tools',
      body: (
        <>
          <SettingExplanation pref="trackTools" title={cn('工具可用范围', 'Tool availability')} en={en} />
          <Reveal>
            {t && (
              <div className="row wrap">
                {!t.video && (
                  <button className="pill" onClick={() => open('mv:' + t.id)}>
                    <Icon name="videoSearch" />
                    {cn('查找 MV', 'Find music videos')}
                  </button>
                )}
                {supportsSheets(t) && (
                  <button className="pill" onClick={() => open('sheets:' + t.id)}>
                    <Icon name="sheetMusic" />
                    {cn('查看曲谱', 'Sheet music')}
                  </button>
                )}
              </div>
            )}
          </Reveal>
          <Reveal>
            {!t && (
              <p className="pref-note">
                {cn('播放歌曲时可查看曲目工具。', 'Play a song to see its tools.')}
              </p>
            )}
          </Reveal>
        </>
      )
    }
  ]
}
