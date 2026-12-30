import { builtinHelp } from './builtinHelp'
import { motionHelp } from './motionHelp'
import { styleHelp } from './styleHelp'
import { layerHelp } from './layerHelp'

function index(rows) {
  const map = new Map()
  for (const [keys, zh, en] of rows) {
    for (const key of keys) map.set(key, { zh, en })
  }
  return map
}

const native = index(builtinHelp)
const fields = index([...motionHelp, ...styleHelp, ...layerHelp])

// 只有糖果飞行的五个文字参数是编号池。其余文本输入（包括自定义颜色）沿用模组本身的说明。
const pools = new Map([
  ['paletteIds', '0–5'], ['layoutIds', '1–48'], ['routeIds', '1–40'], ['guideIds', '1–4'], ['styleIds', '1–12']
])

const rotation = new Map([
  ['文字构图 · 轮换', ['文字排版', 'text layouts']],
  ['动效海报 · 轮换', ['整屏海报', 'animated posters']],
  ['进场动画 · 轮换', ['文字入场动作', 'text entrances']]
])

function fieldHelp(name, param, en) {
  const title = param.label?.['zh-CN'] ?? param.label?.en ?? name
  const group = rotation.get(param.group?.['zh-CN'])
  if (group && param.type === 'boolean') {
    return en
      ? 'Include “' + name + '” in the rotation of ' + group[1] + '. Turn it off to skip it without changing the other choices.'
      : '将「' + name + '」加入' + group[0] + '轮换。关闭后跳过这一种，其他已选样式仍会参与。'
  }
  const range = param.type === 'text' && pools.get(param.key)
  if (range) return en
    ? 'Enter IDs from ' + range + ' separated by commas. Duplicates are ignored. Leave blank for automatic selection.'
    : '填写参与轮换的' + name + '编号（' + range + '），用英文逗号分隔。重复编号只保留一次，留空自动选择。'
  const curve = /控制点 ([12]) ([XY])$/.exec(title)
  if (curve) {
    const start = curve[1] === '1'
    const phase = en ? (start ? 'start' : 'end') : (start ? '起步' : '收尾')
    if (curve[2] === 'X') return en
      ? 'Set the time coordinate near the ' + phase + ' of the curve. Moving right shifts the control point later.'
      : '控制动画' + phase + '阶段的时间坐标。向右调整会让控制点靠近动画末尾。'
    return en
      ? 'Set the progress coordinate near the ' + phase + ' of the curve. Raise it to advance farther at the same time.'
      : '控制动画' + phase + '阶段的进度。相同时间下，调高会让动作推进得更多。'
  }
  const row = fields.get(title)
  if (row) return en ? row.en : row.zh
  // 外部模组更新可能先于本地文案，仍应给出声明的选项、边界或作用域。
  if (param.type === 'select') {
    const labels = param.options.map(option => option.label?.[en ? 'en' : 'zh-CN'] ?? option.label?.en ?? option.value)
    return en ? 'Choices for ' + name + ' include ' + labels.join(', ') + '.' : '「' + name + '」可选' + labels.join('、') + '。'
  }
  if (param.type === 'number' && Number.isFinite(param.min) && Number.isFinite(param.max)) {
    const limits = param.min + '–' + param.max
    return en ? 'Adjust ' + name + ' within ' + limits + '. Click the value to type an exact number.'
      : '「' + name + '」可在 ' + limits + ' 之间调整，点击数值可以直接输入。'
  }
  return null
}

export function explainParameter(name, note, param, en) {
  // 部分上游说明只写了单位，补充操作对象和调节方向。
  switch (param?.label?.['zh-CN']) {
    case '未唱连线透明度':
      return en ? 'Set how visible the links between upcoming words are. Higher percentages make them less transparent.'
        : '控制还未唱到的词之间的连线。百分比越高，线条越明显。'
    case '已唱连线透明度':
      return en ? 'Keep the path between sung words visible, or lower the percentage to fade it behind upcoming words.'
        : '设置唱过的词之间的连线有多明显。调低可淡化旧路径，突出即将演唱的文字。'
    case '连线粗细':
      return en ? 'Set the width in pixels of the lines connecting words. Thin lines leave more space for text.'
        : '以像素为单位设置词语之间的线宽。调细可减少连线对文字的遮挡。'
    case '提前量':
      if (note === '觉得慢了往负调' || /negative/i.test(note)) return en
        ? 'Adjust when the drop starts. Choose a negative value if the letters fall too late.'
        : '调整文字下落的时机。如果听到歌声后文字才落下，可往负值方向调整。'
      break
    case '重力':
      if (note?.includes('²')) return en
        ? 'Set downward acceleration in pixels per second squared. Smaller values make letters fall more slowly.'
        : '用像素每平方秒设置下落加速度。数值越小，文字落得越慢。'
      break
  }
  if (note && typeof note !== 'string') return note
  if (note?.trim() && note !== name) {
    // 保留特效限制和联动条件，去掉只面向开发者的消息名。
    if (/\binit\b/.test(note) && param?.type === 'color') {
      return /跟随主题|follow.*theme/i.test(note)
        ? en ? 'Turn off theme following to use this accent color.' : '关闭跟随主题后，重点文字和光效才会使用这里选择的颜色。'
        : en ? 'Set the accent for lettering and light effects.' : '指定此效果绘制歌词和光效时使用的颜色。'
    }
    return note
  }
  const row = native.get(name)
  const message = param ? fieldHelp(name, param, en) : row && (en ? row.en : row.zh)
  return message || (en
    ? 'Preview changes to ' + name + ' here. Saving applies them to this style only.'
    : '可在这里预览「' + name + '」的变化，保存后只应用于当前样式。')
}
