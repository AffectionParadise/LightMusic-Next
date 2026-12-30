import { useState } from 'react'
import type { Shared } from '../../lib/appContract'
import { Slider } from '../../ui/Inputs'
import { Reveal } from '../../ui/Disclosure'
import { ChoiceSetting, SettingExplanation, SettingRow } from './SettingExplanation'
import './videoBackdrop.css'

export function VideoBackdropSettings({
  s,
  en,
  set,
  still
}: Pick<Shared, 's' | 'en' | 'set'> & { still: boolean }) {
  const tr = (zh: string, english: string) => (en ? english : zh)
  const [busy, wait] = useState(false)
  const [error, fail] = useState(false)
  const file = s.videoBackdropFile
  const p = s.prefs
  const opacity = tr('视频不透明度', 'Video opacity')
  async function pick(remove: boolean) {
    wait(true)
    const result = await window.light.chooseVideoBackdrop(remove).catch(() => 'error')
    fail(result === 'error')
    wait(false)
  }
  return (
    <section className="backdrop-settings">
      <SettingRow pref="videoBackdrop" title={tr('静音视频背景', 'Muted video background')} en={en}>
        <input
          type="checkbox"
          checked={p.videoBackdrop && !!file?.id}
          disabled={busy || !file?.id}
          onChange={() => set({ videoBackdrop: !p.videoBackdrop })}
        />
      </SettingRow>
      <p>
        {tr(
          '普通播放页与 Folia 共用，跟随歌曲播放、暂停和跳转。背景视频不随歌词视频导出。',
          'Follows play, pause and seek on the regular player and Folia. Lyric video exports omit this layer.'
        )}
      </p>
      <div className="backdrop-file">
        <span data-tip={file?.name}>{file?.name || tr('选择本地视频', 'Choose a local video')}</span>
        <button className="pill" disabled={busy} onClick={() => void pick(false)}>
          {file?.id ? tr('更换', 'Replace') : tr('选择视频', 'Choose video')}
        </button>
        <Reveal mode="inline">{file && (
          <button className="pill" disabled={busy} onClick={() => void pick(true)}>
            {tr('移除', 'Remove')}
          </button>
        )}</Reveal>
      </div>
      <Reveal>{(error || (file && !file.id)) && (
        <p role="alert">{tr('视频不可用，请重新选择。', 'Video unavailable. Please select it again.')}</p>
      )}</Reveal>
      <Reveal>
        {p.videoBackdrop && !!file?.id && (
          <>
            <Reveal>{still && (
              <p>
                {tr('已停止动态背景，视频暂不播放。', 'Background motion is off. The video is paused.')}
              </p>
            )}</Reveal>
            <ChoiceSetting
              pref="backdropFit"
              title={tr('视频画幅', 'Video fit')}
              en={en}
              value={p.backdropFit}
              options={[
                ['cover', tr('铺满', 'Fill')],
                ['contain', tr('完整显示', 'Fit')]
              ]}
              change={(backdropFit) => set({ backdropFit })}
            />
            <SettingExplanation en={en} title={opacity} pref="backdropOpacity">
              <Slider
                value={p.backdropOpacity}
                label={opacity}
                min={0}
                max={100}
                unit="%"
                change={(backdropOpacity) => set({ backdropOpacity })}
              />
            </SettingExplanation>
          </>
        )}
      </Reveal>
    </section>
  )
}
