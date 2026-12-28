import { ListViewport } from '../../ui/ListViewport'
import { useEffect, useRef, useState } from 'react'
import {
  portableIds,
  portableGroups,
  shareLimit,
  type PortableGroup,
  type TransferPreview,
  type TransferReply,
  type TransferCommand
} from '../../../../shared/portable'
import { ListCheckbox } from '../../ui/ListCheckbox'
import { Reveal } from '../../ui/Disclosure'
import { ClearTextArea } from '../../ui/Inputs'
import { SettingExplanation } from './SettingExplanation'
import './preferenceTransfer.css'

type Task = TransferCommand extends infer T ? (T extends TransferCommand ? Omit<T, 'type'> : never) : never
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
function GroupPicker({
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

export function PreferenceTransfer({ en, builtIn }: { en: boolean; builtIn: boolean }) {
  const tr = (zh: string, eng: string) => (en ? eng : zh)
  const [open, toggle] = useState(false)
  const [code, enter] = useState('')
  const [theme, include] = useState(true)
  const [preview, show] = useState<TransferPreview>()
  const [exportGroups, chooseExport] = useState<PortableGroup[]>(portableIds)
  const [previewGroups, choosePreview] = useState<PortableGroup[]>([])
  const [keepMode, setKeepMode] = useState(false)
  const selected = preview ? previewGroups : exportGroups
  const [shareNotice, markShare] = useState(false)
  const pasteButton = useRef<HTMLButtonElement>(null)
  const openButton = useRef<HTMLButtonElement>(null)
  const cancelButton = useRef<HTMLButtonElement>(null)
  const origin = useRef<'open' | 'paste' | undefined>(undefined)
  const wasPreview = useRef(false)
  useEffect(() => {
    if (preview) {
      wasPreview.current = true
      cancelButton.current?.focus()
    } else if (wasPreview.current) {
      wasPreview.current = false
      if (origin.current === 'paste') {
        const button = pasteButton.current
        if (button?.disabled) button.parentElement?.querySelector('input')?.focus()
        else button?.focus()
      } else openButton.current?.focus()
    }
  }, [preview])
  const [message, notify] = useState('')
  const [busy, mark] = useState(false)
  function clean() {
    show(undefined)
    setKeepMode(false)
    choosePreview([])
    notify('')
  }
  async function run(task: Task) {
    if (busy) return
    mark(true)
    markShare(task.action === 'share' || task.action === 'paste')
    notify('')
    try {
      const result: TransferReply = JSON.parse(await window.light.send({ type: 'transferPrefs', ...task }))
      if (result.error) throw Error('Invalid transfer')
      if (result.code) {
        try {
          await navigator.clipboard.writeText(result.code)
          notify(tr('轻音外观分享码已复制。', 'Display code copied.'))
        } catch {
          enter(result.code)
          notify(tr('无法访问剪贴板，请手动复制。', 'Clipboard unavailable. Copy the code manually.'))
        }
      }
      if (result.preview) {
        show(result.preview)
        setKeepMode(false)
        choosePreview(result.preview.groups.map((g) => g.id))
      }
      if (result.saved) {
        if (task.action === 'apply') {
          clean()
          if (origin.current === 'paste') enter('')
        }
        notify(
          task.action === 'apply'
            ? tr('已应用所选设置。关闭设置前可还原。', 'Applied. Revert before closing Settings to undo.')
            : tr('已保存设置文件。', 'Preferences saved.')
        )
      }
    } catch {
      notify(
        task.action === 'apply'
          ? tr(
              '预览已过期或当前设置已变化，请重新预览。',
              'Preview expired or settings changed. Preview again.'
            )
          : tr(
              '请检查轻音文件格式、分享码或文件权限。',
              'Check the LightMusic file, display code or file permissions.'
            )
      )
    } finally {
      mark(false)
    }
  }
  const openPreview = (action: 'open' | 'paste') => {
    if (action === 'paste' && !code.trim()) return
    origin.current = action
    // 单行输入曾丢失分享码换行。用户粘贴 JSON 文档时也保留原格式。
    const input = code.trimStart().startsWith('{') ? code : code.replace(/[\r\n]/g, '')
    void run(action === 'paste' ? { action, code: input } : { action })
  }
  const codeUpdated = (v: string) => {
    enter(v)
    notify('')
  }
  const picker = (value: PortableGroup[]) => {
    if (preview) choosePreview(value)
    else chooseExport(value)
    notify('')
  }
  return (
    <>
      <SettingExplanation
        pref="transferPrefs"
        title={tr('分享与分组迁移', 'Sharing and migration')}
        en={en}
        action={
          <button type="button" aria-expanded={open} className="pill" onClick={() => toggle((v) => !v)}>
            {open ? tr('收起', 'Close') : tr('管理', 'Manage')}
          </button>
        }
      />
      <Reveal>
        {open && (
          <div className="pref-transfer" aria-busy={busy}>
            {!preview && (
              <section className="transfer-share" aria-label={tr('外观分享码', 'Display code')}>
                <div className="transfer-head">
                  <div className="transfer-heading">
                    <strong>{tr('外观分享码', 'Display code')}</strong>
                    <span className="transfer-format">LM1</span>
                  </div>
                  <label>
                    {builtIn
                      ? tr('附带内置主题', 'Include built-in theme')
                      : tr('不含自定义主题', 'Custom theme excluded')}
                    <input
                      type="checkbox"
                      disabled={!builtIn || busy}
                      checked={builtIn && theme}
                      onChange={(e) => {
                        include(e.target.checked)
                        notify('')
                      }}
                    />
                  </label>
                </div>
                <p>
                  {tr(
                    '复制轻音的界面、歌词和频谱样式，可能包含自定义着色词。也可预览 Folia 分享码。',
                    'Copy LightMusic appearance, lyrics and spectrum styles, including highlighted words. Folia codes can also be previewed.'
                  )}
                </p>
                <ClearTextArea
                  rows={3}
                  aria-label={tr('轻音分享码', 'LightMusic display code')}
                  value={code}
                  maxLength={shareLimit}
                  change={codeUpdated}
                  readOnly={busy}
                  autoComplete="off"
                  spellCheck={false}
                  onKeyDown={(e) => {
                    if (e.nativeEvent.isComposing || busy) return
                    if (e.key === 'Escape' && code) {
                      e.preventDefault()
                      e.stopPropagation()
                      codeUpdated('')
                    } else if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault()
                      e.stopPropagation()
                      openPreview('paste')
                    }
                  }}
                  clearLabel={tr('清空分享码', 'Clear code')}
                  placeholder={tr('粘贴 LM1 或 Folia 分享码', 'Paste an LM1 or Folia code')}
                />
                <div className="transfer-code">
                  <button
                    type="button"
                    className="pill primary"
                    disabled={busy}
                    onClick={() => void run({ action: 'share', theme: builtIn && theme })}
                  >
                    {tr('复制分享码', 'Copy code')}
                  </button>
                  <button
                    ref={pasteButton}
                    type="button"
                    className="pill"
                    disabled={!code.trim() || busy}
                    onClick={() => openPreview('paste')}
                  >
                    {tr('预览分享码', 'Preview code')}
                  </button>
                </div>
                {message && shareNotice && (
                  <p className="storage-feedback" role="status">
                    {message}
                  </p>
                )}
              </section>
            )}
            <section className="transfer-library">
              <GroupPicker
                key={preview?.token ?? 'export'}
                tr={tr}
                en={en}
                preview={preview}
                selected={selected}
                keepMode={keepMode}
                setKeepMode={setKeepMode}
                choose={picker}
                busy={busy}
              />
              <div className="transfer-footer">
                {preview ? (
                  <button type="button" ref={cancelButton} className="pill" disabled={busy} onClick={clean}>
                    {tr('取消', 'Cancel')}
                  </button>
                ) : (
                  <button
                    type="button"
                    ref={openButton}
                    className="pill"
                    disabled={busy}
                    onClick={() => openPreview('open')}
                  >
                    {tr('打开设置文件', 'Open settings file')}
                  </button>
                )}
                <button
                  type="button"
                  className="pill primary"
                  disabled={busy || !selected.length}
                  onClick={() =>
                    void run(
                      preview
                        ? { action: 'apply', token: preview.token, groups: selected, keepSongMode: keepMode }
                        : { action: 'export', groups: selected }
                    )
                  }
                >
                  {preview ? tr('应用所选', 'Apply selected') : tr('导出所选', 'Export selected')}
                </button>
              </div>
              {message && !shareNotice && (
                <p className="storage-feedback" role="status">
                  {message}
                </p>
              )}
            </section>
          </div>
        )}
      </Reveal>
    </>
  )
}
