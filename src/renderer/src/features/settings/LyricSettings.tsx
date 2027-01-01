import { DisclosureLabel, Reveal } from '../../ui/Disclosure'
import { regularSearch } from '../../../../shared/regularLyrics'
import { numberChoice } from './numberChoice'
import { MovieSettings } from '../lyrics/MovieSettings'
import type { Theme } from '../../../../core/theme'
import { FineTiming, LookupStatus, LyricRules, OrderEditor } from './PlayerChoices'
import { sourceName } from '../../../../shared/catalogue'
import { lyricProviders } from '../../../../shared/playerChoices'
import { ColorSetting, SettingExplanation, SettingRow } from './SettingExplanation'
import catalog from '../../../../shared/catalog.json'
import { FoliaDisplayControls, foliaDisplayEntries } from './FoliaDisplayControls'
import { ReadingEditor } from './SettingsParts'
import { Icon, SegmentSetting } from '../../ui/Controls'
import { DesktopChoices, DesktopLyricPreview } from '../lyrics/DesktopLyrics'
import type { SettingSection } from './SettingsPanel'

import type { SettingControls, SettingsNavigation } from './SettingControls'

export function lyricSections(
  {
    s,
    en,
    set,
    send,
    open,
    sharedParts,
    cn,
    p,
    t,
    privateSong,
    explain,
    range,
    check,
    shuffleStyles,
    segmented,
    selectOne
  }: SettingControls,
  { settingLink }: SettingsNavigation,
  theme: Theme,
  time: number
): SettingSection[] {
  return [
    {
      title: cn('显示', 'Display'),
      keywords:
        '本地歌词 联网匹配 online match local lyrics 文字 副歌词 翻译 繁体 罗马音 romanization 假名 注音 furigana 日语 读音 词典 修正 dictionary Japanese 逐字 显示 Display',
      body: (
        <>
          {settingLink(
            'local',
            'onlineLyrics',
            cn('本地曲库 · 歌词来源', 'Local library · Lyrics priority')
          )}
          {selectOne('lyricCopyMode', cn('复制歌词时包含', 'Copy lyric lines'), [
            ['legacy', cn('原文及附加行', 'Original and extra lines')], ['original', cn('仅原文', 'Original only')], ['visible', cn('按显示顺序', 'Display order')]
          ])}
          {selectOne('lyricMouseSeek', cn('鼠标点击歌词定位', 'Seek from lyrics'), [
            ['double', cn('双击', 'Double click')], ['single', cn('单击', 'Single click')], ['button', cn('仅定位按钮', 'Seek button only')]
          ])}
          {check('translation', cn('显示翻译', 'Show translation'))}
          {check('furigana', cn('日语假名注音', 'Japanese furigana'))}
          {check('romaji', cn('显示罗马音', 'Show romanization'))}
          <Reveal>
            {(p.romaji || (p.furigana && t)) && (
              <ReadingEditor key={t?.id ?? ''} s={s} en={en} track={t?.id ?? ''} />
            )}
          </Reveal>
          {check('traditionalLyric', cn('繁体歌词', 'Traditional Chinese lyrics'))}
          <Reveal>
            {!p.traditionalLyric &&
              segmented('script', cn('主歌词字形', 'Main lyric script'), [
                ['original', cn('原文', 'Original')],
                ['cn', cn('简体', 'Simplified')]
              ])}
          </Reveal>
          {check('wordByWord', cn('逐字高亮', 'Word-by-word highlighting'))}
          {check('simulateLyrics', cn('普通歌词模拟逐字', 'Simulate timing for line lyrics'))}
        </>
      )
    },
    {
      title: cn('歌词样式', 'Lyric style'),
      entries: Object.entries(regularSearch).map(([key, names]) => ({
        pref: key,
        label: names[Number(en)],
        aliases: '普通歌词 Normal lyrics ' + names.join(' '),
        activate: () => open('style:normal:' + key)
      })),
      keywords:
        '雾笺 AI 笔顺 handwriting stroke full6 own2 歌词样式 lyric style Folia 动效 参数 调谐 像素 歌词 角色 场景 关键字 着色 tune pixel lyrics scene character keyword colors ' +
        catalog.styles.map((l) => l.zh + ' ' + l.en).join(' '),
      body: (
        <>
          <SettingExplanation
            pref="foliaProfiles"
            en={en}
            title={cn('歌词样式参数', 'Lyric style settings')}
            action={
              <button className="style-tune-current" onClick={() => open('style')}>
                <Icon name="style" size={16} />
                {cn('样式与参数', 'Styles and controls')}
              </button>
            }
          />
          {segmented('lyricPreviewStart', cn('样式预览开始方式', 'Start style preview'), [
            ['auto', cn('自动', 'Auto')], ['follow', cn('跟随播放', 'Follow playback')], ['manual', cn('手动', 'Manual')]
          ])}
          <p className="folia-panel-guide">
            {cn(
              '在「样式与参数」中点击样式旁的调节按钮，可单独设置该效果。「普通」可调整文字、布局、换行、逐字高亮和对唱。',
              'Open Styles and controls and use the sliders beside a style. Choose Normal for typography, layout, scrolling, highlights and duets.'
            )}
          </p>
        </>
      )
    },
    {
      title: cn('Folia 动效', 'Folia effects'),
      entries: foliaDisplayEntries(en),
      keywords: 'Folia 动效 随机 切歌 自动隐藏 播放栏 底栏 shuffle random auto hide bar',
      body: (
        <>
          {shuffleStyles}
          <FoliaDisplayControls
            prefs={p}
            en={en}
            set={set}
            dark={theme.mode !== 'LIGHT'}
            song={privateSong || t?.video ? undefined : t}
            tempo={s.styleTempo}
            send={send}
            session={s.session}
          />
          {settingLink(
            'graphics',
            'visualizerFps',
            cn('舞台帧率、画质与采样', 'Stage frame rate, quality and sampling')
          )}
          {check('foliaAutoHide', cn('自动隐藏 Folia 播放栏', 'Auto-hide the Folia player bar'))}
          {check('foliaBeatPulse', cn('跟随智能混音拍点', 'Follow AutoMix beats'))}
          {explain(
            'foliaAnalysis',
            cn('整曲分析', 'Full-track analysis'),
            <SegmentSetting
              title={cn('整曲分析', 'Full-track analysis')}
              value={p.foliaAnalysis === true ? 'on' : p.foliaAnalysis || 'off'}
              options={[
                ['off', cn('关闭', 'Off')],
                ['cached', cn('只读缓存', 'Cached only')],
                ['on', cn('实时分析', 'Analyze')]
              ]}
              change={(value) => set({ foliaAnalysis: value === 'cached' ? value : value === 'on' })}
            />
          )}
          <Reveal>
            {p.foliaAnalysis && (
              <p className="folia-panel-guide" role="status">
                {s.foliaScan?.timedOut
                  ? cn('分析超时，已恢复基础动效。', 'Analysis timed out. Base effects restored.')
                  : s.foliaScan?.status === 'missing'
                  ? cn(
                      '请先在智能混音中安装拍点、人声或分轨模型。',
                      'Install beat, vocal or stem models in AutoMix.'
                    )
                  : s.foliaScan?.status === 'unsupported'
                    ? cn(
                        '当前曲目不满足分析条件，不会启动模型。',
                        'This track is ineligible. No analysis will start.'
                      )
                    : s.foliaScan?.status === 'checking'
                      ? cn('正在核对本地分析结果。', 'Checking saved results.')
                      : s.foliaScan?.status === 'uncached'
                        ? cn(
                            '没有可用的本地分析结果，不会重新分析。',
                            'No cached results. Analysis will not start.'
                          )
                        : s.foliaScan?.status === 'waiting'
                          ? cn(
                              '模型已暂停或智能混音优先，暂不补算。',
                              'Models suspended or AutoMix has priority.'
                            )
                          : s.foliaScan?.status === 'analyzing'
                            ? cn(
                                '正在等候完整音频或在本机分析，切歌将取消。',
                                'Waiting for complete audio or analyzing locally. Changing tracks cancels this task.'
                              )
                            : s.foliaScan?.status === 'failed'
                              ? cn(
                                  '分析失败，已保留原动效。',
                                  'Analysis failed. Original effects retained.'
                                )
                              : s.foliaScan?.data
                                ? [
                                    s.foliaScan.cached && cn('已复用本地分析', 'Using cached results'),
                                    (s.foliaScan.device === 'mnn' || s.foliaScan.data.provider === 'MNN') &&
                                      'MNN · CPU',
                                    s.foliaScan.device === 'fallback' &&
                                      cn('分轨不可用，已回退', 'Stem model unavailable, using fallback'),
                                    s.foliaScan.data.beatTimes.length > 0 &&
                                      cn(
                                        `拍点 ${s.foliaScan.data.beatTimes.length}`,
                                        `${s.foliaScan.data.beatTimes.length} beats`
                                      ),
                                    s.foliaScan.data.downbeats &&
                                      cn(
                                        `强拍 ${s.foliaScan.data.downbeats.length}`,
                                        `${s.foliaScan.data.downbeats.length} downbeats`
                                      ),
                                    s.foliaScan.data.drums &&
                                      cn(
                                        `鼓点 ${s.foliaScan.data.drums.length}`,
                                        `${s.foliaScan.data.drums.length} drum hits`
                                      ),
                                    s.foliaScan.data.vocals && cn('人声包络', 'Vocal envelope')
                                  ]
                                    .filter(Boolean)
                                    .join(' · ')
                                : p.foliaAnalysis === 'cached'
                                  ? cn(
                                      '只读取本次运行中已分析的本地歌曲。',
                                      'Only local tracks analyzed during this session can be reused.'
                                    )
                                  : cn(
                                      '适用于 12 秒至 8 分钟的本地歌曲和允许分析的完整播放缓存。',
                                      'Available for local files and eligible, fully cached tracks from 12 seconds to 8 minutes.'
                                    )}
              </p>
            )}
          </Reveal>
        </>
      )
    },
    {
      title: cn('歌词匹配与过滤', 'Matching and filtering'),
      entries: [
        {
          label: cn('同名歌词格式优先级', 'Sidecar priority'),
          pref: 'lyricPreference',
          aliases: '排序 格式 LRC QRC TTML'
        },
        { label: cn('过滤词', 'Keywords'), pref: 'lyricKeywords' },
        { label: cn('受限正则', 'Pattern'), pref: 'lyricPattern', aliases: 'regex' }
      ],
      keywords:
        '跨源 补查 提供方 逐字 优先级 过滤词 正则 署名 本地 同名歌词格式 排序 lyrics keyword regex sidecar order',
      body: (
        <>
          {segmented('crossLyrics', cn('在线歌曲跨源查词', 'Cross-source lyrics'), [
            ['off', cn('关闭', 'Off')],
            ['missing', cn('仅补缺', 'If missing')],
            ['best', cn('择优', 'Best match')]
          ])}
          <Reveal>
            {p.crossLyrics === 'best' &&
              check('keepWordLyrics', cn('保留原音源逐字歌词', 'Keep original word timing'))}
          </Reveal>
          {selectOne('preferredLyrics', cn('首选歌词源', 'Preferred provider'), [
            ['', cn('自动', 'Auto')],
            ...lyricProviders.map((id) => [id, en ? id : sourceName(id)])
          ])}
          <Reveal>{p.crossLyrics !== 'off' && <LookupStatus s={s} en={en} set={set} />}</Reveal>
          <OrderEditor {...sharedParts} />
          {check('hideLyricCredits', cn('隐藏片头署名', 'Hide opening credits'))}
          <LyricRules {...sharedParts} />
        </>
      )
    },
    {
      title: cn('时间轴', 'Timing'),
      keywords: '偏移 时间轴 Timing',
      entries: [
        {
          label: cn('歌词偏移', 'Lyric offset'),
          pref: 'offset',
          aliases: '毫秒 延时 精调 ms timing delay'
        }
      ],
      body: (
        <>
          <FineTiming {...sharedParts} key={s.session + '-' + p.offset} time={time} />
        </>
      )
    },
    {
      title: cn('透明歌词视频', 'Transparent lyric video'),
      keywords:
        '导出透明背景 整首歌曲 合并音频 片段 字幕 竖屏 视频 MOV Alpha QuickTime Animation RGBA export audio full song portrait clip',
      body: (
        <div data-settings-target="movie">
          <MovieSettings key={s.session} set={set} s={s} en={en} time={time} />
        </div>
      )
    },
    {
      title: cn('桌面歌词', 'Desktop lyrics'),
      keywords:
        '悬浮歌词 锁定 置顶 模拟 逐字 回位 倒计时 透明度 配色 floating desktop lyrics recenter always on top lock 桌面歌词 Desktop lyrics',
      body: (
        <>
          <div className="desktop-options">
            <DesktopLyricPreview p={p} en={en} image={theme.image} />
            <div className="desk-actions-row">
              <SettingRow pref="desktop" title={cn('显示桌面歌词', 'Show desktop lyrics')} en={en}>
                <input type="checkbox" checked={s.desktop} onChange={() => send({ type: 'desktop' })} />
              </SettingRow>
              <button className="pill" disabled={!s.desktop} onClick={() => send({ type: 'recenter' })}>
                <Icon name="recenter" />
                {cn('移回屏幕', 'Recenter')}
              </button>
            </div>
            <div className="desk-layouts">
              <DesktopChoices explain en={en} set={set} p={p} />
            </div>
            {range('deskSize', cn('桌面歌词字号', 'Desktop size'), 16, 70)}
            {range('opacity', cn('桌面歌词透明度', 'Text opacity'), 15, 100)}
            <Reveal>
              {p.deskBackground !== 'clear' &&
                range('deskShade', cn('桌面歌词底衬（%）', 'Backdrop opacity (%)'), 1, 100)}
            </Reveal>
            {check('desktopIndependent', cn('桌面歌词独立配色', 'Custom desktop lyric colors'))}
            <Reveal>
              {p.desktopIndependent && (
                <>
                  <ColorSetting
                    pref="desktopText"
                    title={cn('歌词文字', 'Lyric text')}
                    en={en}
                    value={p.desktopText}
                    change={(desktopText) => set({ desktopText })}
                  />
                  <ColorSetting
                    pref="desktopAccent"
                    title={cn('歌词高亮', 'Lyric highlight')}
                    en={en}
                    value={p.desktopAccent}
                    change={(desktopAccent) => set({ desktopAccent })}
                  />
                  <Reveal>
                    {p.deskBackground === 'contrast' && (
                      <p>{cn('高对比度模式会自动提亮文字。', 'High contrast mode brightens the text.')}</p>
                    )}
                  </Reveal>
                </>
              )}
            </Reveal>
            <div className="desk-toggles">
              {check('deskSimulate', cn('模拟逐字', 'Simulate timing'))}
              {check('deskCountdown', cn('首句前倒计时', 'Countdown'))}
              {numberChoice(en, 'deskCountdownSeconds', cn('首句倒计时时长', 'First line countdown'), p.deskCountdownSeconds,
                [2, 3, 5] as const, n => n + cn(' 秒', ' s'), deskCountdownSeconds => set({ deskCountdownSeconds }), !p.deskCountdown)}
              {selectOne('deskToolbarResponse', cn('桌面歌词工具栏响应', 'Desktop lyric toolbar'), [
                ['standard', cn('标准', 'Standard')], ['deliberate', cn('防误触', 'Deliberate')], ['easy', cn('易操作', 'Accessible')]
              ])}
              {check('deskTitle', cn('保留歌曲名', 'Show track title'))}
              {check('hideDeskVideo', cn('看视频时隐藏', 'Hide during video'))}
              {check('deskTop', cn('桌面歌词置顶', 'Keep on top'))}
              {check('lock', cn('锁定并穿透鼠标', 'Lock and click through'))}
            </div>
            <p className="desk-help">
              <DisclosureLabel
                expanded={p.lock}
                more={cn(
                  '拖动歌词移动位置，按住 Shift 可水平移动。拖动两侧可调宽度。',
                  'Drag to move, hold Shift to move horizontally, or drag either edge to resize.'
                )}
                less={cn('从播放栏的歌词选项或系统托盘解锁。', 'Unlock in the lyrics menu or system tray.')}
              />
            </p>
          </div>
          {check('deskReturnMotion', cn('移回桌面歌词时平滑移动', 'Animate recentering'))}
        </>
      )
    }
  ]
}
