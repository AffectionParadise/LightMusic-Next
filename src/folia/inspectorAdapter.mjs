import { fileURLToPath } from 'node:url'

const groups = JSON.stringify(fileURLToPath(new URL('./InspectorGroups.jsx', import.meta.url)).replaceAll('\\', '/'))
const help = JSON.stringify(fileURLToPath(new URL('./InspectorHelp.jsx', import.meta.url)).replaceAll('\\', '/'))

// 此模组原始配置只有中文。只为随包版本补英文标签，保留原键、选项值和参数范围。
export function adaptStellarFields(code) {
  const labels = {
    段落来源: 'Section source', 自动: 'Automatic', 指定时间: 'Timed sections', 仅跟拍: 'Beats only', 关闭跃迁: 'No jumps',
    演出强度: 'Performance intensity', 标准: 'Standard', 静读: 'Quiet reading', 影院: 'Cinema',
    重逢连线: 'Connect repeated lines', 下一句预告: 'Upcoming line', 配色: 'Palette',
    跟随主题: 'Follow theme', 深蓝与黄铜金: 'Navy and brass', 窗外世界: 'Window view',
    星际巡航: 'Space cruise', 雪城: 'Snow city', 云海: 'Sea of clouds', 霓虹夜色: 'Neon night', 星点数量: 'Star count',
    '指定时间使用已有的单曲时间表，没有指定区间时按自动模式处理。':
      'Timed sections use a saved song schedule. With no intervals, automatic detection is used.',
    '在雪城控制飘雪数量。设为 0 时隐藏整个窗外场景。':
      'In Snow city this controls the snowfall. Choose 0 to hide the entire window view.'
  }
  const panel = code.replace("const zh = label => ({ 'zh-CN': label });",
    "const zh = label => ({ 'zh-CN': label, en: " + JSON.stringify(labels) + '[label] ?? label });')
  if (panel === code) throw Error('Missing Stellar field labels')
  return panel.replace('选择「指定时间」后，在播放器面板的「单曲时间表」中添加区间。', '指定时间使用已有的单曲时间表，没有指定区间时按自动模式处理。')
}

// 原有说明、即时状态提示与下方操作分别保留。只有设置行显示说明，通知行不增加交互。
export function adaptSettingHelp(code) {
  const row = code
    .replace('const [noteOpen, setNoteOpen] = useState(false);', '')
    .replace('const noteId = `${id}note`;', 'const help = useInspectorHelp(notice ? null : text, note);')
    .replace(/\{note && \(\s*<button[\s\S]*?<\/button>\s*\)\}/, '{help.button}')
    .replace(/\{note && \(\s*<Unfold[\s\S]*?<\/Unfold>\s*\)\}/, '{help.details}')
  if (!row.includes('const help = useInspectorHelp(') || !row.includes('{help.button}') ||
      !row.includes('{help.details}')) throw Error('Folia row help changed')
  return 'import { useInspectorHelp } from ' + help + '\n' + row
}

// 只替换检查器的展示层。订阅、字段校验、自定义挂载与重置仍使用同一个上游入口。
export function adaptParameterPanel(code) {
  const start = code.indexOf('<div\n            className="rounded-[24px] border p-4 space-y-4"')
  const mount = code.indexOf('{customPanel ? (', start)
  const reset = code.indexOf('{customPanel || hasPlainFields ? (', mount)
  const end = code.indexOf('</div>', reset)
  if (start < 0 || mount < 0 || reset < 0 || end < 0 ||
      !code.slice(start, mount).includes('foliumEntryAttributes(modId, entryKind, entryId)') ||
      !code.slice(reset, end).includes('access.reset()')) throw Error('Folia settings card changed')

  const children = code.slice(mount, reset)
    .replace(/<div className="grid grid-cols-2 gap-x-3 gap-y-3">\s*(<FoliumParamFields\b[\s\S]+?\n +\/>)\s*<\/div>/, '$1')
  if (!children.includes('<FoliumMountHost') || !children.includes('<FoliumParamFields') ||
      children.includes('grid-cols-2')) throw Error('Folia settings content changed')

  return 'import { ParameterPanel } from ' + groups + '\n' + code.slice(0, start) + `
    <ParameterPanel
      {...foliumEntryAttributes(modId, entryKind, entryId)}
      title={resolveFoliumLabel(title, i18n.language, fallbackTitle)}
      en={i18n.language === 'en'}
      description={description}
      custom={!!customPanel}
      reset={customPanel || hasPlainFields ? () => access.reset() : undefined}
    >
      ${children}
    </ParameterPanel>` + code.slice(end + '</div>'.length)
}

// 沿用上游按本地化组名合并后的顺序。组标题与卡片为兄弟节点，分隔线只画在参数行之间。
export function adaptParameterGroups(code) {
  const panel = code
    .replace(/<React\.Fragment (key=\{group\.title[^\n]+)>\s*\{group\.title \? \([\s\S]*?\) : null\}/,
      '<ParameterGroup $1 title={group.title}>')
    .replace(/<\/React\.Fragment>(\s*\)\)\})/, '</ParameterGroup>$1')
    .replace(/<Row className=\{[^\n]+\} title=\{title\}>[\s\S]*?(<span className=\{`\$\{token.readonlyLabel\}[\s\S]*?<\/span>)[\s\S]*?\)\}\s*(?=\{param.type === 'number')/,
      '<InspectorField label={label} labelId={labelId} description={description} param={param}>' +
      "{param.type === 'number' && $1}")
    .replace('</Row>', '</InspectorField>')
    .replace('<ColorField', '<ColorField fieldId={labelId}')
    .replace('type="text"', 'type="text" id={labelId}')
  if (!panel.includes('<ParameterGroup key=') || !panel.includes('</ParameterGroup>') ||
      !panel.includes('<InspectorField label=')) throw Error('Folia parameter groups changed')
  return 'import { ParameterGroup } from ' + groups + '\nimport { InspectorField } from ' + help + '\n' + panel
}

// 两个随包效果在沙箱内仍由原引擎绘制。宿主只替换文件读取与编排输入，不向沙箱开放文件系统。
const assets = JSON.stringify(fileURLToPath(new URL('./creativeAssets.js', import.meta.url)).replaceAll('\\', '/'))

export function adaptCreativeStage(code, prompt) {
  if (prompt) {
    const stage = code
      .replace('const ensureFont = () => loadFont(folium).then((font) => {', `let fontVersion = 0;
    const ensureFont = () => {
        const version = ++fontVersion;
        return promptFont().then((font) => {
        if (version !== fontVersion) return;
        pendingFont = null;`)
      .replace(/return ownFont;\s*\}\);\s*ctx.onChange/, `return ownFont;
    });
    };
    const stopFont = watchAsset('prompt', () => {
        ensureFont().then(() => { if (frame.isConnected && ready) sendSong(true); });
    });
    disposers.push(() => { fontVersion++; stopFont(); });
    ctx.onChange`)
    if (!stage.includes('++fontVersion') || !stage.includes('stopFont()')) throw Error('Folia prompt font changed')
    return 'import { promptFont, watchAsset } from ' + assets + '\n' + stage
  }
  // 时钟回调早于 React 提交新行号。静态画面在提交后定位，沿用暂停状态，
  // 不依赖下一拍，也不为每一行重新载入引擎。首次载入由工程握手提供当前时间。
  const stage = code
    .replace('const post = (message) => {', `const post = (message) => {
        if (ctx.staticMode && message.playing === false && Number.isFinite(message.time)) {
            message = { ...message, time: previewFrameTime(ctx, message.time) };
        }`)
    .replace('ctx.onLyricTime(tick);', 'if (!ctx.staticMode) ctx.onLyricTime(tick);')
    .replace('const onChange = () => {\n        applyDisplay();',
      'const onChange = () => {\n        applyDisplay();\n        if (ctx.staticMode) tick(ctx.lyricTime.get());')
    .replace('const playbackProjectOf =', 'let arrangement;\n    const playbackProjectOf =')
    .replace('const quality = readExportPrefs();', 'const quality = { ...readExportPrefs(), ...arrangement };')
    .replace('playbackProjectOf(project)', 'playbackProjectOf(composeProject(project, arrangement))')
    .replace('const onResize = () => { try { sendProject(true);', `disposers.push(watchProject(folium.storage, ctx.seed, value => {
        arrangement = value;
        sendProject();
    }));
    const onResize = () => { try { sendProject(true);`)
  if (!stage.includes('previewFrameTime(ctx, message.time)') ||
      !stage.includes('if (!ctx.staticMode) ctx.onLyricTime(tick);') || !stage.includes('if (ctx.staticMode) tick(ctx.lyricTime.get());') ||
      !stage.includes('watchProject(folium.storage') || !stage.includes('composeProject(project, arrangement)') ||
      !stage.includes('...arrangement }') || !stage.includes('let arrangement;')) throw Error('Folia kinetic input changed')
  return 'import { composeProject, watchProject, previewFrameTime } from ' + assets + '\n' + stage
}
