// 只处理启动前的静态界面。禁止替换用户输入、歌词、工程内容或选择器依赖的枚举值。
const english = {
  '自定义': 'Custom', '无': 'None', '标题字体': 'Display font', '随机': 'Random',
  '随机生成一版': 'Generate', '菜单': 'Menu', '手机': 'Compact', '简易': 'Simple', '详细': 'Advanced',
  '打开': 'Open', '保存': 'Save', '导出到 AE': 'Export AE', '初始化': 'Reset', '使用说明': 'About',
  '歌名（显示在画面上）': 'Title', '艺人': 'Artist', '歌名': 'Title',
  '速度': 'Speed', '倒数': 'Count in', '下一行：': 'Next line', '撤销一次': 'Undo tap', '结束': 'Finish',
  '歌词': 'Lyrics', '读取 LRC / SRT': 'Open LRC / SRT', '清除歌词': 'Clear', '语法': 'Syntax',
  '歌词语言': 'Language', '自动识别': 'Auto', '音乐与时间': 'Audio and timing', '载入音乐': 'Load audio',
  '轻点同步': 'Tap to sync', '开始（秒）': 'Start (s)', '行时长': 'Line duration', '吸附节拍': 'Snap to beats',
  '清除手动时间': 'Reset timing', '行与镜头': 'Lines and shots', '循环': 'Loop', '音量': 'Volume',
  '随机编排': 'Shuffle', '不指定主题': 'Any theme', '文字PV': 'Text PV', '动态文字': 'Kinetic type',
  '和风': 'Japanese', '恐怖': 'Horror', '流行': 'Pop', '抒情': 'Ballad', '一键随机': 'Randomize',
  '撤销': 'Undo', '全曲': 'Full song', '手法': 'Techniques', '只更换这个镜头': 'Change shot', '自动': 'Auto',
  '一键生成': 'Generate', '主题': 'Theme', '◀ 上一个': 'Previous', '下一个 ▶': 'Next',
  '全局特效': 'Global effects', '使用新增特效': 'Extra effects', '使用和风特效': 'Japanese effects',
  '使用新增特效 2': 'Extra effects 2', '使用文字排版部件': 'Typography', '使用动态文字部件': 'Kinetic lettering',
  '也使用恐怖特效': 'Horror effects', '统一感': 'Consistency', '文字排列': 'Typesetting',
  '当前方案': 'Current variation', '只换这一项': 'Change only this', '风格': 'Style', '配色': 'Palette',
  '氛围': 'Mood', '编排': 'Layout', '播放效果': 'Playback', '播放分辨率': 'Resolution',
  '播放帧率': 'Frame rate', '导出': 'Export', '画面比例': 'Aspect ratio', '分辨率': 'Resolution',
  '背景': 'Background', '常规（风格背景）': 'Style background', '绿幕（用于合成）': 'Green screen',
  '黑底（用于合成）': 'Black', '留出画面中央（放角色用）': 'Keep the center clear', '竖屏时': 'Portrait',
  '分成上下': 'Top and bottom', '分成左右': 'Left and right', '导出范围': 'Range',
  '导出 MP4': 'Export MP4', '导出 LRC': 'Export LRC', 'PNG 序列（ZIP）': 'PNG sequence (ZIP)',
  '透明 PNG（ZIP，无背景）': 'Transparent PNG (ZIP)', '透明 PNG 前景／后景（ZIP）': 'Separate PNG layers (ZIP)',
  '取消': 'Cancel', '特效': 'Effects', '字体用途': 'Font roles', '添加': 'Add', '字体文件（.ttf/.otf）': 'Font file',
  '使用自定义颜色': 'Custom palette', '随机配色': 'Shuffle colors', '强调色与错位色': 'Accent and offset colors',
  '背景与文字颜色': 'Background and text', '自定义主背景和文字颜色': 'Custom background and text',
  '闪光': 'Flash', '抽帧': 'Frame step', '随风格': 'Follow style', '始终显示': 'Always', '不显示': 'Never',
  '种子': 'Seed', '新种子': 'New seed', '画质': 'Quality', '标准': 'Standard', '高': 'High',
  '最高': 'Highest', '在视频中包含音乐': 'Include audio', '歌词（LRC）': 'Lyrics (LRC)',
  '全局导出设置': 'Remember output settings', '提取 WAV': 'Extract WAV',
  '以下勾选的选项会记住，之后每首歌都会沿用上次勾选的内容。': 'Use these choices for other songs.',
  '未载入音乐（载入后会检测节拍并对齐镜头）': 'Load audio to detect beats and align shots.',
  '只影响播放页的画布与帧率，不影响下方导出。': 'Playback only. Export settings are independent.',
  '画面上可见的预览会自动循环播放。': 'Visible previews loop automatically.',
  '隐藏装饰数字': 'Hide decorative numbers', '隐藏装饰时间': 'Hide decorative times',
  '全帧（同输出 fps）': 'Match output', '一拍二（12 张/秒）': '12 fps', '一拍三（8 张/秒）': '8 fps',
  '应用到所有场景。亮度会根据背景自动调整': 'Apply to all scenes. Brightness adapts to the background.',
  '相同的种子会生成相同的编排。逐行“重新随机”和“锁定”请在左侧行列表中操作。': 'Use the same seed to repeat a layout. Shuffle or lock individual lines under Lines and shots.',
  '9:16 竖屏': '9:16 Portrait', '3:4 竖屏': '3:4 Portrait', '4:5 竖屏': '4:5 Portrait',
  '导出内容的权利与许可': 'Rights and licenses',
  '跳过': 'Skip', '上一步': 'Previous', '下一步': 'Next', '开始': 'Start',
  '布局': 'Layout', '入场': 'In', '保持': 'Hold', '退场': 'Out', '装饰': 'Decor', '文字处理': 'Type',
  '运镜': 'Camera', '画面效果': 'Screen FX', '镜头转场': 'Shot transitions', '转场': 'Transition',
  '动态强度': 'Motion', '故障效果': 'Glitch', '色彩错位': 'Chroma', '装饰量': 'Decor',
  '镜头密度': 'Density', '质感': 'Texture', '背景切换': 'Background',
  '选择后，会在该方向内随机生成': 'Choose a theme to guide random variations.',
  '每按一次，风格、氛围、动态、配色、编排都会整体改变。也可以按键盘上的': 'Generate a new style, mood, motion, palette and layout, or press',
  '键执行。': 'to randomize.',
  '此操作无法撤销。': 'This cannot be undone.', '歌词、歌名、艺人': 'Lyrics, title and artist',
  '时间点、逐行设置、导出范围': 'Timing, line edits and export range',
  '风格、特效、配色、字体等设置': 'Style, effects, colors and fonts',
  '生成新方案': 'New variation', '方案': 'Variation', '已锁住：': 'Locked · ', '已解锁：': 'Unlocked · ',
  '此位置没有镜头': 'No shot at this position', '间奏': 'Interlude', '〔间奏〕': '[Interlude]',
  '简体中文': 'Simplified Chinese', '繁體中文': 'Traditional Chinese', '日本語': 'Japanese', '한국어': 'Korean',
  '已撤销': 'Undone', '已重做': 'Redone', '已初始化': 'Project reset',
  '已清除歌词（可用“撤销”或 Ctrl+Z 找回）': 'Lyrics cleared. Use Undo or Ctrl+Z to restore them.',
  '这个位置没有可以重新抽选的镜头': 'No shot at this position', '这一行没有更多镜头': 'No more shots on this line',
  '这个镜头一键随机': 'New shot variation', '随机编排这个镜头': 'Shot rearranged',
  '配色：已更换强调色与错位色 A/B': 'Accent and offset colors updated', '编排：已重新随机布局与动态': 'Layout and motion shuffled',
  '竖屏画面：分成左右': 'Portrait · Left and right', '竖屏画面：分成上下': 'Portrait · Top and bottom',
  '已取消留出中央': 'Center space released', '已留出中央：文字与特效放在上下': 'Center clear · Top and bottom',
  '已留出中央：文字与特效放在左右': 'Center clear · Left and right',
  '背景：绿幕（仅白色文字和特效）': 'Green screen · White text and effects only',
  '背景：黑底（仅白色文字和特效）': 'Black background · White text and effects only',
  '背景：常规（风格配色）': 'Style background', '手机版面最高以 1080p 导出': 'Compact mode exports at up to 1080p'
}

export function setFeedback(key, enabled) {
  const names = {
    extra: 'Extra effects', extra2: 'Extra effects 2', wa: 'Japanese effects', typo: 'Typography',
    kinetic: 'Kinetic lettering', horror: 'Horror effects', unify: 'Consistency', typeset: 'Typesetting'
  }
  return (names[key] || key) + (enabled ? ' · On' : ' · Off')
}

export function uiLabel(text) {
  return document.documentElement.lang === 'en' && Object.hasOwn(english, text) ? english[text] : text
}

export function lineCounts(lines, shots) {
  return `${lines} line${lines === 1 ? '' : 's'} / ${shots} shot${shots === 1 ? '' : 's'}`
}

export function englishBadges(item) {
  if (!item) return ''
  const labels = { horror: 'Horror', typo: 'Type', kinetic: 'Motion', extra2: 'Extra 2' }
  return [item.extra && 'Extra', item.wa && 'JP', labels[item.set], item.x2 && item.set !== 'extra2' && 'Extra 2']
    .filter(Boolean).map(label => '<span class="set-badge">' + label + '</span>').join('')
}

export function effectSummary(cuts) {
  const effects = cuts.filter(c => c.treat && c.treat !== 'none').length
  const backgrounds = new Set(cuts.map(c => c.bg).filter(b => b && b !== 'none')).size
  const moves = cuts.filter(c => c.cam && c.cam !== 'push').length
  return 'Type ' + effects + ' · Backgrounds ' + backgrounds + ' · Camera ' + moves
}

// 每次重新编排都会重建列表。在插入前设置操作名称，保留歌词和引擎给出的镜头编号。
export function labelLine(row, number, manual) {
  const label = (selector, name, hint) => {
    const node = row.querySelector(selector)
    if (!node) return
    node.setAttribute('aria-label', name)
    node.removeAttribute('title')
    node.dataset.tip = hint
  }
  label('.time', `Start of line ${number} in seconds`, manual ? 'Start (s) · Manual' : 'Start (s) · Auto')
  label('.tapfrom', `Tap from line ${number}`, 'Tap to sync from this line')
  label('.rng', `Export line ${number}`, 'Set the export range. Shift-click to extend it.')
  label('.dice', `Shuffle line ${number}`, 'Shuffle this line (D for the current line)')
  label('.lock', `Lock layout of line ${number}`, 'Lock this layout (L for the current line)')
  for (const pair of row.querySelectorAll('.cut-pair')) {
    const shot = `shot ${Number(pair.dataset.shot)} on line ${number}`
    pair.querySelector('select').setAttribute('aria-label', 'Layout of ' + shot)
    pair.querySelector('input')?.setAttribute('aria-label', 'Start of ' + shot + ' in seconds')
  }
}

// 导览目标仍由上游管理，说明与当前模式下可见的按钮及快捷键一致。
const guide = [
  ['Enter lyrics', 'Use one line per phrase. Blank lines leave short pauses. Write [间奏 8] for an eight-second instrumental break.'],
  ['Load audio', 'Load a file to detect its beat, or tap along to time each line. You can also work without audio.'],
  ['New variation', 'Change the style, palette and layout together. Use Previous in the preview to go back.'],
  ['Preview', 'Play the result and drag the markers on the timeline to adjust timing. Use + and − to zoom.'],
  ['Refine a line', 'Expand a line to edit its text, shots or timing. Use Expand all to compare lines.'],
  ['Export', 'Choose an aspect ratio and resolution, then export an MP4. Select a line range to export a shorter clip.']
]

export function guideStep(el, index, step) {
  const revised = {
    2: ['生成新方案', '按主题更换风格、配色和编排。在预览区点「上一个方案」即可返回。'],
    4: ['逐行调整', '展开一行修改歌词、镜头数或起始时间。点「全部展开」可对照编辑多行。']
  }
  const copy = document.documentElement.lang === 'en' ? guide[index] : revised[index]
  el.querySelector('.tour-title').textContent = copy ? copy[0] : step.title.replace(/^\d+\.\s*/, '')
  el.querySelector('.tour-text').textContent = copy ? copy[1] : step.text
}

export function localize() {
  const reader = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  let node
  while ((node = reader.nextNode())) {
    const key = node.nodeValue.trim()
    if (!Object.hasOwn(english, key) || node.parentElement.matches('script,style,textarea')) continue
    if (node.parentElement.matches('option:not([value])')) node.parentElement.value = key
    node.nodeValue = node.nodeValue.replace(key, english[key])
  }
  document.documentElement.lang = 'en'
  document.getElementById('songTitle').placeholder = 'Title'
  document.getElementById('songArtist').placeholder = 'Artist'
  document.getElementById('techFilter').placeholder = 'Find a technique'
  const tips = {
    btnTour: 'Simple mode tour', btnSave: 'Save project as JSON · Ctrl+S', btnTerms: 'Rights and licenses',
    btnReset: 'Reset this project', btnAE: 'Save an After Effects plan', btnOmakase: 'Randomize everything · R',
    modeEasy: 'Quick generation and export', modePro: 'Show all editing controls', modeMobile: 'Compact layout for smaller windows',
    btnUndoEdit: 'Undo lyrics or timing edits · Ctrl+Z', btnShuffle: 'Shuffle layout, keeping locked lines',
    btnTap: 'Tap at the beginning of each line', btnOmakaseTop: 'Generate a new variation',
    tlFit: 'Fit the whole song', tlIn: 'Zoom in', tlOut: 'Zoom out', btnPrev: 'Previous variation', btnNext: 'Next variation'
  }
  for (const [id, value] of Object.entries(tips)) {
    const button = document.getElementById(id)
    button.removeAttribute('title')
    button.dataset.tip = value
  }
  const labels = {
    songTitle: 'Title', songArtist: 'Artist', lyrics: 'Lyrics, one line per shot group',
    techFilter: 'Find a technique', scrub: 'Playback position', vol: 'Preview volume',
    timeline: 'Timeline. Click to seek or drag markers to adjust timing.', tapRate: 'Tap tempo playback speed'
  }
  for (const [id, value] of Object.entries(labels)) document.getElementById(id).ariaLabel = value
  const sets = {
    'extra-toggle': 'Include additional effects, palettes and fonts when generating variations.',
    'wa-toggle': 'Include Japanese styles such as lanterns, fans and cherry blossoms.',
    'extra2-toggle': 'Include version 0.12 additions when the corresponding category is enabled.',
    'typo-toggle': 'Include compositions built from type, lines and numbers.',
    'kinetic-toggle': 'Include moving letters and bouncing words.',
    'horror-toggle': 'Include eerie effects and palettes in random variations.'
  }
  for (const [key, description] of Object.entries(sets))
    for (const small of document.querySelectorAll('label:has(.' + key + ') small')) small.textContent = description
  for (const option of document.querySelectorAll('.themeSel')) option.ariaLabel = 'Theme for random variations'
  for (const lock of document.querySelectorAll('.pv-tools')) lock.dataset.tip = 'Share output settings across songs. The line range stays with this song.'
  document.getElementById('pvWav').dataset.tip = 'Save the selected range or the full audio track as WAV.'
}
