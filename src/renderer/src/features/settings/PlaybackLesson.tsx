import { useEffect, useState } from 'react'
import { Segments } from '../../ui/Controls'

// This demonstration deliberately has no player, library or preference handle.
export function PlaybackLesson({ en, open }: { en: boolean; open: boolean }) {
  const t = (zh: string, english: string) => en ? english : zh
  const chapters = [
    [t('筛选', 'Filter'), [
      t('列表里有三首示例歌曲。选中「雨」试试。', 'Three sample tracks. Choose Rain to filter the list.'),
      t('筛选保留两首带「雨」的歌。选中第二个结果。', 'Two titles contain Rain. Choose the second match.'),
      t('开启「筛选后点歌只播放结果」时，这次点歌会把两首结果加入队列。', 'With filtered playback on, choosing a match adds just the two results to the queue.')
    ]],
    [t('队列', 'Queue'), [
      t('现在正在听第一首。想让第三首先播放，选中它。', 'Track one is playing. Choose the third track to hear it next.'),
      t('选中「下一首播放」。当前歌曲会继续播放。', 'Choose Play next. The current track keeps playing.'),
      t('第三首紧跟在第一首之后，原本的第二首向后移。', 'Track three is now next. Track two follows it.')
    ]],
    [t('工具', 'Tools'), [
      t('在外观设置里选中一个底栏工具。', 'In Appearance, choose a toolbar control.'),
      t('用向右键把工具移到分隔线后。', 'Use the right arrow to move the control past the divider.'),
      t('把指针移到底栏或用键盘聚焦，重新显示隐藏的工具。', 'Hover over the bar or focus it with the keyboard to reveal hidden controls.')
    ]]
  ] as const
  const [at, setAt] = useState(0)
  const [playing, play] = useState(false)
  const chapter = Math.floor(at / 3), frame = at % 3
  const last = at === chapters.length * 3 - 1
  const select = (n: number) => {
    play(false)
    setAt(n)
  }
  useEffect(() => {
    if (!open || !playing || last) {
      if (!open || last) play(false)
      return
    }
    const pause = () => play(false)
    const timer = window.setTimeout(() => setAt(n => Math.min(n + 1, 8)), frame === 2 ? 4200 : 3200)
    window.addEventListener('blur', pause)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('blur', pause)
    }
  }, [open, playing, at, frame, last])
  const rain = t('雨', 'Rain')
  const tracks = [t('晨雨', 'Morning Rain'), t('微风', 'Breeze'), t('夜雨', 'Night Rain')]
  const tools = [t('音量', 'Volume'), t('封面', 'Covers'), t('分隔线', 'Divider')]
  const items = chapter === 2 ? tools : tracks
  const order = chapter === 1 && frame === 2 || chapter === 2 && frame > 0 ? [0, 2, 1] : [0, 1, 2]
  const focus = [[-1, 2, 2], [2, -1, 2], [1, 1, 1]][chapter][frame]
  const next = t('下一首播放', 'Play next')
  const advance = () => select(last ? 0 : at + 1)
  return (
    <section className="playback-lesson" data-step={at} aria-label={t('模拟操作', 'Practice')}>
      <strong>{t('操作演示 · 不改变实际设置和队列', 'Practice · leaves your settings and queue untouched')}</strong>
      <Segments label={t('演示章节','Chapter')} items={chapters.map(c => c[0])} value={chapter} change={i => select(i * 3)} />
      <div className="lesson-sample">
        {chapter !== 2 && <button type="button" className="pill" disabled={focus !== -1}
          onClick={advance}>{chapter ? next : rain}</button>}
        {order.map(i => <button key={i} type="button" className="pill"
          data-actor={chapter === 1 && i === 0 || undefined}
          data-filtered={chapter === 0 && i === 1 && frame > 0 || undefined}
          disabled={focus !== i} onClick={advance}
          onKeyDown={e => {
            if (chapter === 2 && frame === 1 && e.key === 'ArrowRight') {
              e.preventDefault()
              e.stopPropagation()
              advance()
            }
          }}>{items[i]}</button>)}
      </div>
      <div role="status">
        {chapters[chapter][1][frame]}
        {playing && frame === 2 && !last ? ' · ' + t('即将进入下一节', 'Next chapter shortly') : ''}
      </div>
      <div className="lesson-actions">
        <Segments label={t('关键帧', 'Keyframe')} items={['1','2','3']} value={frame} change={n => select(chapter * 3 + n)} />
        <button type="button" className="pill" aria-pressed={playing}
          data-tip={playing ? (frame === 2 ? t('取消自动前进','Cancel advance') : t('暂停演示','Pause demo')) :
            last ? t('重新演示','Replay') : undefined}
          onClick={() => {
            if (last) setAt(0)
            play(!playing)
          }}>{t('连续演示','Play demo')}</button>
        <button type="button" className="pill" onClick={advance}>
          {last ? t('返回开头','Start over') : frame === 2 ? t('下一节','Next chapter') : t('下一步','Next step')}
        </button>
      </div>
    </section>
  )
}
