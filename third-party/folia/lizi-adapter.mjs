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
    code = replace(code, 'return { song, accent: state.accentRgb.slice(),',
        'return { song, manualAccent: state.settings.followTheme === false, accent: state.accentRgb.slice(),');
    code = replace(code, "const accentChanged = next.accentRgb.join(',') !== state.accentRgb.join(',');",
        "const accentChanged = prev.followTheme !== next.values.followTheme || next.accentRgb.join(',') !== state.accentRgb.join(',');");
    // 内层画布不参与命中，仍由宿主接收鼠标活动和按键。仅为四季林径和凸面镜
    // 转发拖动或视角移动，取消、离窗、失焦和卸载都终止本次拖动。
    code = replace(code, 'const hostTheme = () => {', `const drag = new AbortController();
            const mirror = upstreamKeys.has('cameraMode') && upstreamKeys.has('curvature');
            if (mirror || (upstreamKeys.has('look') && upstreamKeys.has('recenter'))) {
                let pointer = null;
                const listen = (name, fn) => window.addEventListener(name, fn, { signal: drag.signal, passive: true });
                const end = () => {
                    if (pointer !== null) send('lm-look', { phase: 'end' });
                    pointer = null;
                };
                listen('pointerdown', e => {
                    if (mirror || !state.started || !e.isPrimary || e.button !== 0) return;
                    const rect = frame.getBoundingClientRect();
                    if (e.clientX < rect.left || e.clientX >= rect.right || e.clientY < rect.top || e.clientY >= rect.bottom) return;
                    pointer = e.pointerId;
                    send('lm-look', { phase: 'start', clientX: e.clientX, clientY: e.clientY });
                });
                listen('pointermove', e => {
                    if (mirror) {
                        if (!state.started || !e.isPrimary) return;
                        const rect = frame.getBoundingClientRect();
                        pointer = e.pointerId;
                        send('lm-look', { phase: 'move', clientX: e.clientX - rect.left, clientY: e.clientY - rect.top });
                        return;
                    }
                    if (e.pointerId !== pointer) return;
                    if (!(e.buttons & 1)) return end();
                    send('lm-look', { phase: 'move', clientX: e.clientX, clientY: e.clientY });
                });
                for (const name of ['pointercancel', 'pointerup', 'pointerout']) {
                    listen(name, e => {
                        if (pointer === e.pointerId && (e.type !== 'pointerout' || !e.relatedTarget)) end();
                    });
                }
                listen('blur', end);
            }
            const hostTheme = () => {`);
    code = replace(code, 'mountStage.disconnect();\n                window.removeEventListener',
        'drag.abort();\n                mountStage.disconnect();\n                window.removeEventListener');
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
    // 封面可能在首帧后到达。显式选色优先，取消手选时仍按上游规则从封面取色。
    if (id === 'lizi-664-deep-specimen') {
        html = replace(html, 'function setAccent(col) {', `var chosenInk = null, hostInk = null;
function setAccent(col) {
  col = chosenInk || col || hostInk;`);
        html = replace(html, 'loadCover(cov);', `hostInk = Array.isArray(p.accent) ? { r:p.accent[0], g:p.accent[1], b:p.accent[2] } : null;
  chosenInk = p.manualAccent ? hostInk : null;
  loadCover(cov);
  setAccent(COVER.img ? extractCoverAccent(COVER.img) : null);`);
    }
    if (id === 'lizi-668-polarity-kinetics') {
        html = replace(html, 'HOST_ACCENT = parseAccentInput(p.accent);',
            'S.manualAccent = p.manualAccent; HOST_ACCENT = parseAccentInput(p.accent);');
        html = replace(html, 'var base = COVER.primary || HOST_ACCENT;',
            'var base = S.manualAccent ? HOST_ACCENT : COVER.primary || HOST_ACCENT;');
    }
    if (id === 'lizi-683-convex-mirror') {
        html = replace(html, "if (d.type === 'init') {", `if (d.type === 'lm-look' && ev.source === parent) {
        if (p.phase === 'move') updatePointer(p.clientX, p.clientY);
        else pointerTX = pointerTY = 0;
      } else if (d.type === 'init') {`);
    }
    if (id === 'lizi-671-four-seasons') {
        html = replace(html, 'if (d.type === "init"){', `if (d.type === "lm-look" && ev.source === parent) {
      if (p.phase === 'start') onDragDown(p);
      else if (p.phase === 'move') onDragMove(p);
      else onDragUp();
    } else if (d.type === "init"){`);
    }
    if (id === 'lizi-685-swiss-collage') {
        // 鼓点反色和镜头震动是独立开关。宿主关闭震动时将 level 归零，但仍传递真实能量。
        html = replace(html, 'var energy = Math.max(level, rawEnergy * 0.5);',
            `var energy = Math.max(level, rawEnergy * 0.5);
    if (!S.settings.shake && S.settings.beatFlash && rawEnergy > 0.82 &&
        !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      S.kinetic.invertFlash = Math.min(1, rawEnergy * S.settings.beatImpulse);
    }`);
        html = replace(html, 'S.accent = sanitizeAccent(p.accent)', 'S.manualAccent = p.manualAccent; S.accent = sanitizeAccent(p.accent)');
        html = replace(html, 'applyPalette(pal || paletteFromAccent(accent));',
            'applyPalette((!S.manualAccent && pal) || paletteFromAccent(accent));');
    }
    if (id === 'lizi-696-washi-poetry') {
        html = replace(html, 'state.lastAccent = p.accent || null;',
            'state.manualAccent = p.manualAccent; state.lastAccent = p.accent || null;');
        html = replace(html, 'if (!extractPaletteFromImage(img)) {',
            'if (state.manualAccent || !extractPaletteFromImage(img)) {');
    }
    if (id === 'lizi-697-glitter-stack') {
        html = html.replaceAll('\r\n', '\n');
        // 固定贴纸配色总是先命中，原有的强调色回退永远不可达。
        // 在现有文字遮罩之前混合指定颜色，保留亮片明暗和外描边，不染背景。
        html = replace(html, 'var coverAccentRGB =', "var manualInk = null; var coverAccentRGB =");
        html = replace(html, 'if (Array.isArray(p.accent) && p.accent.length >= 3) {',
            `manualInk = p.manualAccent && Array.isArray(p.accent) && p.accent.length === 3
      ? 'rgba(' + p.accent.join(',') + ',0.38)' : null;
    if (Array.isArray(p.accent) && p.accent.length >= 3) {`);
        html = replace(html, "scratchCtx.globalCompositeOperation = 'destination-in';",
            `if (manualInk) {
      scratchCtx.globalCompositeOperation = 'source-atop';
      scratchCtx.globalAlpha = 1;
      scratchCtx.fillStyle = manualInk;
      scratchCtx.fillRect(0, 0, pw, ph);
    }
    scratchCtx.globalCompositeOperation = 'destination-in';`);
        // 两种反馈共用底鼓包络，分别控制缩放和转角，切换其中一项不会打断另一项。
        html = replace(html, 'var kickPolarity = 1;', `var kickPolarity = 1;
  var quietMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  function tiltOn() { return window.__liziShake !== false && !quietMotion.matches; }`);
        html = html.replaceAll('if (!CFG.kickBounce) return;', 'if (!CFG.kickBounce && !tiltOn()) return;');
        html = replace(html, 'if (!CFG.kickBounce) {', 'if (!CFG.kickBounce && !tiltOn()) {');
        html = replace(html, 'var kickTilt = 0;',
            'var kickTilt = tiltOn() && ageIdx < 2 ? kickScale * kickPolarity * (ageIdx === 0 ? 0.48 : -0.16) : 0;');
        html = replace(html, 'if (CFG.kickBounce) {\n      var kStiff =',
            'if (CFG.kickBounce || tiltOn() || kickScale !== 0 || kickVel !== 0) {\n      var kStiff =');
    }
    return code.slice(0, start) + JSON.stringify(html) + ';\n';
}
