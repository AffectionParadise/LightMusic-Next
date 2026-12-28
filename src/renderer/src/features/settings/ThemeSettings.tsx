import { Reveal } from '../../ui/Disclosure'
import type { Theme } from '../../../../core/theme'
import { bindSongTheme } from '../../../../shared/playerChoices'
import { SettingExplanation } from './SettingExplanation'
import { ChevronRight } from 'lucide-react'
import { Background, PaletteSettings, backgroundFields, paletteFields } from './Appearance'
import type { SettingSection } from './SettingsPanel'

import type { SettingControls } from './SettingControls'

export function themeSections(
  { en, set, open, sharedParts, cn, p, t, privateSong, segmented }: SettingControls,
  theme: Theme,
  bins: number[]
): SettingSection[] {
  const libraryTitle = cn('选择与编辑主题', 'Browse and edit themes')
  return [
    {
      title: cn('主题与材质', 'Themes & material'),
      entries: [
        libraryTitle,
        ...Object.entries(paletteFields(en)).map(([pref, label]) =>
          pref === 'barStyle'
            ? {
                pref,
                label,
                aliases: '液态玻璃 磨砂 极光 渐变 纯色 liquid glass frosted aurora solid'
              }
            : pref === 'glassTint'
              ? { pref, label, aliases: '材质底色浓度 通透程度 透明度 透明程度 material tint opacity' }
              : label
        )
      ],
      keywords:
        '明暗 跟随系统 封面 融合 自动 深色 浅色 blend dark light 系统材质 背景材质 system material mica acrylic 云母 毛玻璃 亚克力 主题色 配色 folia spectrum',
      body: (
        <>
          <button className="link" onClick={() => open('theme')}>
            {libraryTitle}
            <ChevronRight />
          </button>
          <PaletteSettings {...sharedParts} />
        </>
      )
    },
    {
      title: cn('歌曲主题', 'Song themes'),
      keywords: '单曲 封面 配色 绑定 关联 song theme',
      body: (
        <>
          {segmented('songThemeMode', cn('切歌自动配色', 'Theme on track change'), [
            ['off', cn('关闭', 'Off')],
            ['custom', cn('固定主题', 'Fixed')],
            ['manual', cn('仅绑定', 'Bound only')],
            ['auto', cn('自动生成', 'Generate')]
          ])}
          <Reveal>
            {!['off', 'custom'].includes(p.songThemeMode) && (
              <SettingExplanation pref="songThemes" en={en} title={cn('主题关联', 'Theme bindings')}>
                <div className="choice-studio">
                  <small>
                    {privateSong
                      ? cn('隐私播放期间暂停关联', 'Bindings paused in private playback')
                      : t?.title || cn('暂无歌曲', 'No track')}{' '}
                    · {Object.keys(p.songThemes).length} / 256
                  </small>
                  <div className="choice-head">
                    <button
                      className="pill"
                      disabled={
                        privateSong || !t || !!t.video || !bindSongTheme(p.songThemes, t.id, p.theme)
                      }
                      onClick={() => {
                        const songThemes = t && bindSongTheme(p.songThemes, t.id, p.theme)
                        if (songThemes) set({ songThemes })
                      }}
                    >
                      {cn('绑定手选主题', 'Bind selected theme')}
                    </button>
                    {p.songThemeMode === 'auto' &&
                      t &&
                      !privateSong &&
                      !t.video &&
                      !!t.cover &&
                      !!p.songThemes[t.id] && (
                        <button
                          className="pill"
                          onClick={() => {
                            const songThemes = { ...p.songThemes }
                            delete songThemes[t.id]
                            set({ songThemes })
                          }}
                        >
                          {p.songThemes[t.id] === '-'
                            ? cn('恢复自动配色', 'Resume automatic color')
                            : cn('重新取色', 'Resample cover')}
                        </button>
                      )}
                    <button
                      className="pill"
                      disabled={privateSong || !t || !p.songThemes[t.id] || p.songThemes[t.id] === '-'}
                      onClick={() => {
                        if (!t) return
                        const songThemes = { ...p.songThemes }
                        if (p.songThemeMode === 'auto') songThemes[t.id] = '-'
                        else delete songThemes[t.id]
                        set({ songThemes })
                      }}
                    >
                      {cn('取消本曲关联', 'Unbind track')}
                    </button>
                  </div>
                </div>
              </SettingExplanation>
            )}
          </Reveal>
        </>
      )
    },
    {
      title: cn('背景', 'Background'),
      entries: [...Object.values(backgroundFields(en)), cn('静音视频背景', 'Muted video background')],
      keywords:
        '背景与配色 模糊 遮罩 图片 壁纸 渐变 场景 透明度 blur shade opacity wallpaper scene backdrop',
      body: <Background {...sharedParts} theme={theme} bins={bins} />
    }
  ]
}
