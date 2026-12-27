// The vendored clients, their shared bridge and their stage HTML stay unmodified.
// Only the offline LightMusic build uses these changes.
import {readFileSync} from 'node:fs';

const assets = new URL('./mods/lizi/lizi-664-deep-specimen/assets/', import.meta.url);
const specimenCredits = readFileSync(new URL('664-credits.json', assets));

export function adaptLiziBridge(code, replace) {
    code = code.replaceAll('\r\n', '\n');
    code = replace(code, "frame.setAttribute('title',", "frame.setAttribute('aria-label',");
    // A user turning transparency off should get the original paper back.
    code = replace(code, 'const applyVars = () => {',
        "const applyVars = () => {\n        root.toggleAttribute('data-host-transparent', state.transparent);");
    code = replace(code, "'html,body{background:transparent!important;",
        "'html[data-host-transparent],html[data-host-transparent] body,html[data-host-transparent] [data-host-backdrop]{background:transparent!important;");
    code = replace(code, "'canvas{background:transparent!important}'",
        "'html[data-host-transparent] canvas{background:transparent!important}'");
    code = replace(code, "el.style.setProperty('background', 'transparent', 'important');\n                el.style.setProperty('background-image', 'none', 'important');",
        "el.setAttribute('data-host-backdrop', '');");
    // Only the parent loads registered cover handles. Reuse the upstream thumbnail
    // conversion so that an opaque-origin child never needs access to light://.
    code = replace(code, "let cover = read(() => ctx.getCoverUrl(), '') || '';",
        "const cover = state.coverData || '';");
    code = replace(code, "if (!source) return Promise.resolve('');",
        "if (!/^(data:image\\/|blob:|light:\\/\\/(?:art|cover)\\/)/i.test(source)) return Promise.resolve('');");
    code = replace(code, "const isBackground = config.kind === 'background';",
        // 701 also offers a standalone wallpaper. This host exposes lyric stages only.
        "const isBackground = config.kind === 'background';\n" +
        "    if (isBackground) return;\n" +
        "    if (/\\.cover\\b/.test(config.html)) config.coverData = true;");
    code = replace(code, "const response = await fetch(source, { credentials: 'omit' });",
        "if (source.startsWith('light:')) return await coverImageToDataUrl(source, true);\n" +
        "            const response = await fetch(source, { credentials: 'omit' });");
    // The standalone host's wallpaper, arbitrary URL and raw audio options are
    // unavailable here. Keep theme, cover, timing and local color controls.
    code = replace(code, 'const schema = (config.settings || [])',
        "const unsupported = new Set(['wallBkg','bgSource','bgImage','bgImg','wallImg','customBg','preAnalyze']);\n" +
        '    const schema = (config.settings || []).filter(field => !unsupported.has(field?.key))');
    // Wait for non-zero dimensions and a real load before sending the initial lyrics.
    // Starting on a timeout can drop the only init message on a cold GPU.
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
    // These optional endpoints belong to the standalone LIZI server. Retain the
    // stages' built-in word splitting and wallpaper fallbacks on the offline player.
    html = html.replace('loadSegDict();', '')
        .replace("fetch('/segdict.bin')", 'Promise.resolve(null)')
        .replace('function coverSrc(u) {', 'function coverSrc(u) { if (/^data:image\\//i.test(u)) return u;')
        .replace('function coverSrc(u){', 'function coverSrc(u){ if (/^data:image\\//i.test(u)) return u;');
    if (id === 'lizi-514-heavy-type') {
        // LIZI's generator inlined Cannon alongside Three.js. This stage uses its
        // own physics and never consumes Cannon, so omit the unused runtime.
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
        // The standalone camera spends 6.4 seconds diving past the pillars on
        // every mount. Only play that shot during an actual instrumental intro.
        html = html.replaceAll('\r\n', '\n');
        html = replace(html, 'LZ.introT += dt;\n    if (!LZ.introDone && LZ.introT >= INTRO) LZ.introDone = true;', '');
        html = replace(html, 'LZ.seekPend = true;', 'LZ.seekPend = true; LZ.snapCamera = true;');
        html = replace(html, 'if (!LZ.introDone) {', `LZ.introT = Math.max(0, S.t);
  var intro = !RM && !LZ.camGoal && LZ.introT < INTRO;
  var snap = LZ.snapCamera || (!intro && !LZ.introDone);
  LZ.introDone = !intro;
  LZ.snapCamera = false;
  if (intro) {`);
        // Use the upstream direct camera placement for one frame. Do not blur
        // between two unrelated lyric positions or disable normal line motion.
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
        // The mixer is decorative. It must not provide native tooltips or steal tab focus.
        html = html.replaceAll(' title="', ' aria-label="').replaceAll('<button type="button"', '<span')
            .replaceAll('</button>', '</span>');
    }
    return code.slice(0, start) + JSON.stringify(html) + ';\n';
}
