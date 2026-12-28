// 保留上游客户端、共享桥接和舞台 HTML 原件，以下适配仅用于轻音离线构建。
import {readFileSync} from 'node:fs';

const assets = new URL('./mods/lizi/lizi-664-deep-specimen/assets/', import.meta.url);
const specimenCredits = readFileSync(new URL('664-credits.json', assets));

export function adaptLiziBridge(code, replace) {
    code = code.replaceAll('\r\n', '\n');
    code = replace(code, "frame.setAttribute('title',", "frame.setAttribute('aria-label',");
    // 关闭透明效果后恢复原纸张底色。
    code = replace(code, 'const applyVars = () => {',
        "const applyVars = () => {\n        root.toggleAttribute('data-host-transparent', state.transparent);");
    code = replace(code, "'html,body{background:transparent!important;",
        "'html[data-host-transparent],html[data-host-transparent] body,html[data-host-transparent] [data-host-backdrop]{background:transparent!important;");
    code = replace(code, "'canvas{background:transparent!important}'",
        "'html[data-host-transparent] canvas{background:transparent!important}'");
    code = replace(code, "el.style.setProperty('background', 'transparent', 'important');\n                el.style.setProperty('background-image', 'none', 'important');",
        "el.setAttribute('data-host-backdrop', '');");
    // 只有父页面加载已注册的封面句柄。复用上游缩略图转换，让不透明源的子页面无需访问 light://。
    code = replace(code, "let cover = read(() => ctx.getCoverUrl(), '') || '';",
        "const cover = state.coverData || '';");
    code = replace(code, "if (!source) return Promise.resolve('');",
        "if (!/^(data:image\\/|blob:|light:\\/\\/(?:art|cover)\\/)/i.test(source)) return Promise.resolve('');");
    code = replace(code, "const isBackground = config.kind === 'background';",
        // 701 另有独立壁纸，此宿主仅提供歌词舞台。
        "const isBackground = config.kind === 'background';\n" +
        "    if (isBackground) return;\n" +
        "    if (/\\.cover\\b/.test(config.html)) config.coverData = true;");
    code = replace(code, "const response = await fetch(source, { credentials: 'omit' });",
        "if (source.startsWith('light:')) return await coverImageToDataUrl(source, true);\n" +
        "            const response = await fetch(source, { credentials: 'omit' });");
    // 此处不支持独立宿主的壁纸、任意网址和原始音频选项，保留主题、封面、时间和本地颜色控件。
    code = replace(code, 'const schema = (config.settings || [])',
        "const unsupported = new Set(['wallBkg','bgSource','bgImage','bgImg','wallImg','customBg','preAnalyze']);\n" +
        '    const schema = (config.settings || []).filter(field => !unsupported.has(field?.key))');
    // 等尺寸非零且页面实际加载后再发送初始歌词，避免冷启动 GPU 时仅凭超时触发而丢掉唯一的初始化消息。
    code = replace(code, '            frame.srcdoc = html;\n            host.appendChild(frame);\n', '');
    code = replace(code,
        'const fallbackStart = setTimeout(() => { pageLoaded = true; sendUploadedFonts(); maybeStart(); }, 900);',
        'const mountStage = new ResizeObserver(() => {\n' +
        '                if (disposed || !host.isConnected || !host.clientWidth || !host.clientHeight) return;\n' +
        '                mountStage.disconnect();\n' +
        '                frame.srcdoc = html;\n' +
        '                host.appendChild(frame);\n' +
        '            });\n' +
        '            mountStage.observe(host);');
    code = replace(code, 'clearTimeout(fallbackStart);', 'mountStage.disconnect();');
    code = replace(code, "send('init', initPayload());\n                updateKeyword();",
        "send('init', initPayload());\n                " +
        "send('tick', {time: ctx.lyricTime.get(), playing: !ctx.isPaused()});\n                updateKeyword();");
    return replace(code, 'if (disposed) return;\n                paintHost();',
        'if (disposed || !state.started) return;\n                paintHost();');
}

export function adaptLiziStage(id, code, replace) {
    const start = code.indexOf('export default ') + 'export default '.length;
    let html = JSON.parse(code.slice(start).trimEnd().replace(/;$/, ''));
    // 这些可选接口属于独立 LIZI 服务器，离线播放器沿用舞台内置分词和壁纸回退。
    html = html.replace('loadSegDict();', '')
        .replace("fetch('/segdict.bin')", 'Promise.resolve(null)')
        .replace('function coverSrc(u) {', 'function coverSrc(u) { if (/^data:image\\//i.test(u)) return u;')
        .replace('function coverSrc(u){', 'function coverSrc(u){ if (/^data:image\\//i.test(u)) return u;');
    if (id === 'lizi-514-heavy-type') {
        // LIZI 生成器随 Three.js 内联了 Cannon。此舞台自带物理实现，可移除未使用的运行时。
        const end = html.indexOf('window.CANNON = module.exports;');
        const start = html.lastIndexOf('<script>', end);
        const close = html.indexOf('</script>', end);
        if (start < 0 || end < 0 || close < 0 || html.slice(close).includes('CANNON'))
            throw Error('Unexpected LIZI 514 physics runtime');
        html = html.slice(0, start) + html.slice(close + '</script>'.length);
    }
    if (id === 'lizi-519-prism-euphoria' || id === 'lizi-663-spring-verse')
        html = html.replaceAll('window.__liziAndroid', 'true');
    if (id === 'lizi-660-mirror-tide') {
        // 独立相机每次挂载都会穿越立柱 6.4 秒，此处只在确有器乐前奏时播放该镜头。
        html = html.replaceAll('\r\n', '\n');
        html = replace(html, 'LZ.introT += dt;\n    if (!LZ.introDone && LZ.introT >= INTRO) LZ.introDone = true;', '');
        html = replace(html, 'LZ.seekPend = true;', 'LZ.seekPend = true; LZ.snapCamera = true;');
        html = replace(html, 'if (!LZ.introDone) {', `LZ.introT = Math.max(0, S.t);
  var intro = !RM && !LZ.camGoal && LZ.introT < INTRO;
  var snap = LZ.snapCamera || (!intro && !LZ.introDone);
  LZ.introDone = !intro;
  LZ.snapCamera = false;
  if (intro) {`);
        // 首帧沿用上游直接定位，避免在无关歌词位置间模糊过渡，同时保留正常行间动效。
        html = replace(html, 'if (RM) {\n    /* 减少动态：直接给定位机位，不压弯、不加航线抖动 */',
            'if (RM || snap) {\n    if (snap) LZ.mbInit = false;');
    }
    if (id === 'lizi-701-daw-lens')
        html = replace(html, 'preAnalyze: true,', 'preAnalyze: false,');
    if (id === 'lizi-664-deep-specimen') {
        for (const {file} of JSON.parse(specimenCredits).items) {
            if (!/^664-[a-z]+\.jpg$/.test(file)) throw Error('Unexpected specimen asset');
            const bytes = readFileSync(new URL(file, assets));
            html = replace(html, 'assets/' + file, 'data:image/jpeg;base64,' + bytes.toString('base64'));
        }
    }
    if (id === 'lizi-669-sent-ios26') {
        html = replace(html, ' src="assets/669-rain-wallpaper.jpg"', '');
        html = replace(html, "var DEFAULT_WALL_SRC = 'assets/669-rain-wallpaper.jpg';", "var DEFAULT_WALL_SRC = '';");
        html = replace(html, 'var targetUrl = imgUrl || DEFAULT_WALL_SRC;',
            "if (!imgUrl) { updateBgTexCanvas(); return; } var targetUrl = imgUrl;");
    }
    if (id === 'lizi-680-fl-track-deck') {
        // 混音器仅作装饰，禁止显示原生提示或抢占键盘焦点。
        html = html.replaceAll(' title="', ' aria-label="').replaceAll('<button type="button"', '<span')
            .replaceAll('</button>', '</span>');
    }
    return code.slice(0, start) + JSON.stringify(html) + ';\n';
}
