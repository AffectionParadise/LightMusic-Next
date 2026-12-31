// 只处理启动前的静态界面。禁止替换用户输入、歌词、工程内容或选择器依赖的枚举值。
const english = {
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
  '选择后，会在该方向内随机生成': 'Choose a theme to guide random variations.',
  '每按一次，风格、氛围、动态、配色、编排都会整体改变。也可以按键盘上的': 'Generate a new style, mood, motion, palette and layout, or press',
  '键执行。': 'to randomize.',
  '此操作无法撤销。': 'This cannot be undone.', '歌词、歌名、艺人': 'Lyrics, title and artist',
  '时间点、逐行设置、导出范围': 'Timing, line edits and export range',
  '风格、特效、配色、字体等设置': 'Style, effects, colors and fonts'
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
}
