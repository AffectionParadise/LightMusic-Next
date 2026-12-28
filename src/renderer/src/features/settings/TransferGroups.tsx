import {
  type PortableGroup,
  type TransferPreview,
  portableIds,
  portableGroups
} from '../../../../shared/portable'
import { useState } from 'react'
import { ListCheckbox } from '../../ui/ListCheckbox'
import { Reveal } from '../../ui/Disclosure'
import { ListViewport } from '../../ui/ListViewport'

const groupExamples: Record<PortableGroup, [string, string]> = {
  appearance: ['主题、动效、封面', 'Theme, motion, artwork'],
  lyrics: ['排版、翻译、舞台效果', 'Layout, translation, effects'],
  spectrum: ['形态、响应、配色', 'Shape, response, color'],
  general: ['语言、导航、浏览记忆', 'Language, tabs, navigation'],
  playback: ['队列、淡入淡出、混音', 'Queue, fades, mixing'],
  shortcuts: ['按键组合与快捷操作', 'Key bindings and actions']
}

type Tr = (zh: string, en: string) => string
const transferNames: Record<string, [string, string]> = {
  theme: ['内置主题', 'Built-in theme'],
  appearanceMode: ['明暗模式', 'Appearance mode'],
  followOS: ['跟随系统', 'Follow system theme'],
  songThemeMode: ['切歌自动配色', 'Theme on track change'],
  scratchHandle: ['稍后再听浮签', 'Listen later handle'],
  lyricRenderScale: ['舞台渲染比例', 'Stage render scale'],
  lyricAntialias: ['舞台抗锯齿', 'Stage antialiasing'],
  coverAccent: ['封面主色', 'Cover accent'],
  barLayout: ['底栏工具编排', 'Toolbar arrangement'],
  barLift: ['底栏位置', 'Bar offset'],
  hideAudioProgress: ['隐藏进度条', 'Hide progress'],
  hideAudioTools: ['隐藏工具组', 'Hide tools'],
  persistentTransport: ['收起时保留播放和切歌键', 'Keep transport visible'],
  persistentBack: ['收起时保留返回键', 'Keep Back visible'],
  cardInPlayer: ['播放页歌曲卡片', 'Card in player'],
  cardInObs: ['OBS 歌曲卡片', 'Card in OBS'],
  wallStack: ['堆叠边缘', 'Stack edges'],
  wallClear: ['透明信息缝', 'Transparent strip'],
  wallStyle: ['信息缝材质', 'Strip material'],
  wallLyrics: ['歌词底景', 'Lyric backdrop'],
  wallBlur: ['模糊歌词底景', 'Blur lyric backdrop'],
  wallDirection: ['信息缝方向', 'Strip direction'],
  wallBadge: ['仅当前曲显示徽标', 'Badge on current song only'],
  wallSuite: ['封面墙布局', 'Cover layout'],
  wallCard: ['显示歌名卡片', 'Show title cards'],
  wallLook: ['墙体构图', 'Wall composition'],
  wallFinite: ['布拉维首页只排一轮', 'Finite Bravais home'],
  wallWindows: ['每 12 格留窗数', 'Windows per 12 tiles'],
  wallFollow: ['切歌时跟随封面', 'Follow the playing cover'],
  wallVignette: ['墙体暗角', 'Wall vignette'],
  wallSquare: ['直角封面', 'Square corners'],
  wallBleed: ['紧密铺满', 'Full bleed'],
  wallMinSize: ['边缘尺寸（%）', 'Edge size (%)'],
  wallMinOpacity: ['边缘不透明度（%）', 'Edge opacity (%)'],
  wallTint: ['海报着色', 'Poster tint'],
  wallColor: ['海报颜色', 'Poster color'],
  wallTintAmount: ['着色强度（%）', 'Tint strength (%)'],
  cardX: ['卡片横向位置（%）', 'Card horizontal position (%)'],
  cardY: ['卡片纵向位置（%）', 'Card vertical position (%)'],
  cardMode: ['歌曲卡片', 'Track card'],
  cardSeconds: ['卡片显示时长（秒）', 'Card duration (s)'],
  cardOnHome: ['首页歌曲卡片', 'Card on home page'],
  style: ['歌词样式', 'Lyric style'],
  fontSize: ['歌词字号', 'Lyric size'],
  translation: ['显示翻译', 'Show translation'],
  foliaRandom: ['随机舞台效果', 'Random stage effect'],
  foliaDisplay: ['舞台背景、和声、副轨与随机范围', 'Stage backgrounds, harmonies, subtitles and shuffle pool'],
  staticLyrics: ['静态歌词', 'Static lyrics'],
  foliaProfiles: ['舞台参数', 'Stage parameters'],
  lyricAlign: ['歌词对齐', 'Lyric alignment'],
  regularLook: ['普通歌词排版与动效', 'Normal lyric layout and motion'],
  wordByWord: ['逐字歌词', 'Word timing'],
  keepWordLyrics: ['保留逐字时间', 'Preserve word timing'],
  hideLyricCredits: ['隐藏制作信息', 'Hide lyric credits'],
  showSectionSeek: ['段落跳转按钮', 'Jump to section button'],
  showChorus: ['副歌标记', 'Chorus markers'],
  spectrum: ['显示频谱', 'Show spectrum'],
  spectrumType: ['频谱样式', 'Spectrum style'],
  spectrumColor: ['频谱颜色', 'Spectrum color'],
  shuffleRoundNoRepeat: ['随机播放不重复', 'Shuffle without repeats'],
  crossfadeSeconds: ['交叉淡化（秒）', 'Crossfade (s)'],
  mixRing: ['混音圆环', 'Mix ring'],
  mixCard: ['混音卡片', 'Mix card'],
  smoothPause: ['播放淡入淡出', 'Playback fades'],
  language: ['界面语言', 'Language'],
  albumTabEnabled: ['专辑入口', 'Albums tab'],
  playlistTabEnabled: ['歌单入口', 'Playlists tab'],
  radioTabEnabled: ['电台入口', 'Radio tab'],
  seekStep: ['快进快退步长', 'Seek step'],
  queuePlacement: ['队列添加位置', 'Queue placement']
}
function displayValue(key: string, value: string, tr: Tr) {
  if (key === 'songThemeMode') {
    if (value === 'custom') return tr('固定当前主题','Keep current theme fixed')
    if (value === 'auto') return tr('跟随歌曲，自动从封面配色', 'Follow song and generate from cover')
    if (value === 'manual') return tr('仅跟随已有配色', 'Follow existing colors only')
    if (value === 'off') return tr('不跟随，不自动配色', 'No switching or generation')
  }
  if (value === 'true') return tr('开启', 'On')
  if (value === 'false') return tr('关闭', 'Off')
  return value || '—'
}
export function GroupPicker({
  en,
  preview,
  selected,
  keepMode,
  setKeepMode,
  choose,
  busy,
  tr
}: {
  preview?: TransferPreview
  selected: PortableGroup[]
  keepMode: boolean
  setKeepMode: (value: boolean) => void
  choose: (groups: PortableGroup[]) => void
  busy: boolean
  tr: Tr
  en: boolean
}) {
  const [expanded, expand] = useState<PortableGroup>()
  const groupIds = preview ? preview.groups.map((g) => g.id) : portableIds
  const all = selected.length === groupIds.length && !keepMode
  const groupName = (id: PortableGroup) => tr(portableGroups[id][0], portableGroups[id][1])
  const count = preview?.groups.reduce((n, g) =>
    n + (selected.includes(g.id) ? g.changes.filter(item => !keepMode || item.key !== 'songThemeMode').length : 0), 0)
  const label = preview ? tr('确认设置更改', 'Review changes') : tr('选择导出分组', 'Export groups')
  const toggleGroup = (id: PortableGroup, next: boolean) =>
    choose(groupIds.filter((k) => (k === id ? next : selected.includes(k))))
  const status = tr(
    '已选 ' + selected.length + ' / ' + groupIds.length + ' 组',
    selected.length + ' of ' + groupIds.length + ' groups'
  )
  const name = (n: number) => tr(n + ' 项更改', n + (n === 1 ? ' change' : ' changes'))
  return (
    <div className="transfer-picker" role="group" aria-label={label}>
      <div className="transfer-head">
        <div className="transfer-heading">
          <strong>{label}</strong>
          <span className="transfer-total" role="status" aria-atomic="true">
            {status}
            {count === undefined ? '' : ' · ' + name(count)}
          </span>
        </div>
        {!!groupIds.length && (
          <button
            type="button"
            className="pill"
            disabled={busy}
            onClick={() => { setKeepMode(false); choose(all ? [] : groupIds) }}
          >
            {all ? tr('取消全选', 'Clear selection') : tr('全选', 'Select all')}
          </button>
        )}
      </div>
      {!preview && (
        <p>
          {tr(
            '仅导出已选偏好。账号、路径、设备、网络和历史保留策略留在本机。',
            'Only selected preferences travel. Accounts, paths, devices, network and history retention stay local.'
          )}
        </p>
      )}
      {preview?.source === 'folia' && (
        <p>
          {tr(
            '来自 Folia，仅迁移兼容设置。保留本机主题、字体和资源。',
            'From Folia. Only compatible settings will be imported. Local themes, fonts and assets are kept.'
          )}
        </p>
      )}
      {!!preview?.skipped && (
        <p>
          {tr('已跳过未知或不可迁移字段', 'Skipped unknown or private fields')} · {preview.skipped}
        </p>
      )}
      {!groupIds.length ? (
        <p>{tr('没有可应用的差异。', 'No changes to apply.')}</p>
      ) : (
        <div className={preview ? 'transfer-review' : 'transfer-groups'}>
          {groupIds.map((id) => {
            const checked = selected.includes(id)
            const changes = preview?.groups.find((g) => g.id === id)?.changes
            const show = expanded === id
            const theme = preview?.source === 'folia' && changes?.find(item => item.key === 'songThemeMode')
            const canKeep = theme && changes && changes.length > 1
            return (
              <div key={id} className="transfer-option" data-selected={checked} data-group={id}>
                <div className="transfer-choice">
                  <label>
                    <ListCheckbox
                      title={groupName(id)}
                      checked={checked}
                      disabled={busy}
                      toggle={(next) => toggleGroup(id, next)}
                    />
                    <span>
                      <b>{groupName(id)}</b>
                      <small>{changes ? name(changes.length - (canKeep && keepMode ? 1 : 0)) : tr(...groupExamples[id])}</small>
                    </span>
                  </label>
                  {changes && (
                    <button
                      type="button"
                      className="pill"
                      disabled={busy}
                      aria-expanded={show}
                      onClick={() => expand(show ? undefined : id)}
                    >
                      {show ? tr('收起', 'Collapse') : tr('查看差异', 'Show changes')}
                    </button>
                  )}
                </div>
                {theme && <div className="transfer-linked">
                  {canKeep && <label>
                    <ListCheckbox title={tr('应用切歌配色联动', 'Apply linked song colors')}
                      checked={checked && !keepMode} disabled={busy || !checked}
                      toggle={value => setKeepMode(!value)} />
                    <span>{tr('应用切歌配色联动', 'Apply linked song colors')}</span>
                  </label>}
                  <Reveal>{theme.from==='custom'&&checked&&!keepMode&&<small>{tr('应用后将取消固定主题，原有歌曲绑定会保留。','Applying this stops using a fixed theme. Existing song bindings will be kept.')}</small>}</Reveal>
                  <small>{!checked || keepMode
                    ? tr('保留当前的切歌配色策略。', 'Keep the current song color settings.')
                    : theme.to === 'auto'
                      ? tr('自动生成会同时开启跟随歌曲。已有绑定优先，没有绑定时从封面配色。', 'Generation also enables switching. Bound colors take priority, otherwise the cover supplies the colors.')
                      : theme.to === 'manual'
                        ? tr('优先使用歌曲绑定的配色，不自动生成。', 'Prefer bound colors without generating new ones.')
                        : tr('停止跟随歌曲时也会关闭自动生成，保留原有绑定。', 'Turning off switching also stops generation. Existing bindings are kept.')}</small>
                </div>}
                {changes && (
                  <Reveal>
                    {show && (
                      <ListViewport
                        en={en}
                        className="transfer-changes"
                        tabIndex={0}
                        role="region"
                        aria-label={groupName(id)}
                      >
                        {changes.map((item) => (
                          <div key={item.key}>
                            <strong data-tip={transferNames[item.key] ? item.key : undefined}>
                              {transferNames[item.key] ? tr(...transferNames[item.key]) : item.key}
                            </strong>
                            <span>{displayValue(item.key, item.from, tr)}</span>
                            <span>{item.key === 'songThemeMode' && theme && (keepMode || !checked)
                              ? tr('保留当前值', 'Keep current setting')
                              : '→ ' + displayValue(item.key, item.to, tr)}</span>
                          </div>
                        ))}
                      </ListViewport>
                    )}
                  </Reveal>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
