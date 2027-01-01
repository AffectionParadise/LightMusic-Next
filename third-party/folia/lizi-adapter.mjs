// 保留上游客户端、共享桥接和舞台 HTML 原件，以下适配仅用于轻音离线构建。
import {readFileSync} from 'node:fs';
import {prepareRiverBank} from './lizi-river.mjs';

const assets = new URL('./mods/lizi/lizi-664-deep-specimen/assets/', import.meta.url);
const specimenCredits = readFileSync(new URL('664-credits.json', assets));

// 中继不重放节拍。共享桥只为实际消费频谱的舞台附带当前频谱，换曲重建的视图只持有本次挂载的内容。
function relayBands(code, replace, ready, lastLive, spectrum = false) {
    const anchor = 'ctx.onFrame((timestamp) => {';
    return replace(code, anchor, `ctx.onLiziSignal?.((timestamp, redraw) => {
        if (!(${ready}) || (ctx.readLiziSong?.() ?? ctx) !== content || ctx.getDisplay().showText === false ||
            timestamp - ${lastLive} <= 33) return false;
        const bands = ctx.audio.getBands();
        const level = clamp((bands.bass + bands.lowMid + bands.mid + bands.vocal + bands.treble) / 5, 0, 1);
        ${lastLive} = timestamp;
        send('live', {
            bpm: 120, playing: true, level, ...(redraw && { lmRedraw: redraw }),${spectrum ? `
            ...(needsSpectrum && { spectrum: readSpectrum() }),` : ''}
            bass: clamp(bands.bass, 0, 1), mid: clamp(bands.mid, 0, 1), treble: clamp(bands.treble, 0, 1)
        });
        return true;
    });
    ${anchor}`);
}

// 旧桥每次绘制都重算颜色区间并跨文档发送整句。歌词与主题在宿主中按不可变快照更新。
export function adaptLiziPlayback(code, replace, needsPaint) {
    code = relayBands(code, replace, 'keywordReady', 'lastLive');
    code = replace(code, 'let lastLive = 0;', `let lastLive = 0;
    let content = ctx.readLiziSong?.() ?? ctx;
    let keywordLine, keywordColors, keywordReady = false;`);
    code = code.replaceAll('ctx.lines', 'content.lines').replaceAll('ctx.song', 'content.song');
    // 原版每 80 毫秒才送一次频段。与新版共用约 30 帧的上限，换曲首帧直接发送新频段。
    code = replace(code, 'timestamp - lastLive > 80', 'timestamp - lastLive > 33');
    code = replace(code, "id: 'folia',", "id: content.songKey ?? 'folia',");
    // 这些舞台的 ready 仅表示能接收歌词。空白文档的 load 不得消耗唯一一次初始化。
    // 只让当前子文档在接收首稿且提交实际绘制后解除等待，卸载时移除监听。
    if (needsPaint) {
        // 上一帧仍在软件合成时，等待下一次尺寸回调可能错过整个切换。已有尺寸就直接挂载，
        // 零尺寸继续等观察器。迟到的观察器与旧窗口不能再创建第二个文档。
        code = replace(code, 'const mountStage = new ResizeObserver(() => {', `const attach = () => {
        if (frame.parentNode) return;`);
        code = replace(code, '    });\n    mountStage.observe(root);', `    };
    const mountStage = new ResizeObserver(attach);
    mountStage.observe(root);
    attach();`);
        code = replace(code, '    container.appendChild(root);', `    const stageSignal = ({source, data}) => {
        if (!source || source !== frame.contentWindow || data?.__c100 !== 1 || !root.isConnected) return;
        if (!keywordReady && data.type === 'ready') {
            keywordReady = true;
            initialize(ctx.lyricTime.get());
        } else if (keywordReady && data.type === 'lm-painted') {
            root.removeAttribute('data-folia-initializing');
            window.removeEventListener('message', stageSignal);
        }
    };
    root.setAttribute('data-folia-initializing', '');
    window.addEventListener('message', stageSignal);
    container.appendChild(root);`);
    }
    code = replace(code, "frame.addEventListener('load', () => send('init', initPayload()), { once: true });",
        needsPaint ? '' : `frame.addEventListener('load', () => {
            keywordReady = true;
            initialize(ctx.lyricTime.get());
        }, { once: true });`);
    // 恢复预设可能同时改变透明度与配色。透明度由绘制帧读取，不能提前返回漏掉配色。
    code = replace(code, 'if (next.opacity !== settings.opacity) {',
        'if (next.opacity !== settings.opacity && next.accentColor === lastAccent) {');
    code = replace(code, "send('init', initPayload());", "if (keywordReady) initialize(ctx.lyricTime.get());");
    // 首帧、配色变化与换曲走同一顺序。传送门在初始化中读取当前时间，另一些舞台会将时间清零。
    code = replace(code, 'container.appendChild(root);', `const initialize = (seconds, next = ctx.readLiziSong?.() ?? ctx) => {
        if (next !== content) {
            content = next;
            lastLive = lastBeatAt = -Infinity;
            beatIndex = 0;
            bassAverage = 0.2;
            keywordLine = undefined;
        }
        const playing = !ctx.isPaused();
        if (ctx.liziResetsClock === false) send('tick', { time: seconds, playing });
        send('init', { ...initPayload(), playing });
        if (ctx.liziResetsClock !== false) send('tick', { time: seconds, playing });
    };
    container.appendChild(root);`);
    code = replace(code, "send('tick', { time: seconds, playing: !ctx.isPaused() });",
        "if (!replacing) send('tick', { time: seconds, playing: !ctx.isPaused() });");
    code = replace(code, 'const seconds = ctx.lyricTime.get();', `if (!keywordReady) return;
        const seconds = ctx.lyricTime.get();
        const next = ctx.readLiziSong?.() ?? ctx;
        const replacing = next !== content;
        if (replacing) initialize(seconds, next);`);
    return replace(code, "send('kw', currentLine ? keywordPayloadOf(currentLine) : null);",
        `if (keywordReady) {
                const colors = ctx.getTheme().wordColors;
                if (keywordLine !== currentLine || keywordColors !== colors) {
                    send('kw', currentLine ? keywordPayloadOf(currentLine) : null);
                    keywordLine = currentLine;
                    keywordColors = colors;
                }
            }`);
}

export function adaptLiziBridge(code, replace) {
    code = code.replaceAll('\r\n', '\n');
    code = relayBands(code, replace, 'state.started && !disposed', 'state.lastLive', true);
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
        // 已审查的内嵌舞台直接读取该字段。保守保留所有提及频谱的页面，其余只传频段与节拍。
        "    const needsSpectrum = config.html.includes('spectrum');\n" +
        "    if (/\\.cover\\b/.test(config.html)) config.coverData = true;");
    // 常规帧和补绘包沿用上游相同的取样、数值转换和失败回退。
    const spectrum = code.match(/let spectrum = null;[\s\S]*?(?=\s+send\('live', \{)/)?.[0];
    if (!spectrum?.includes('ctx.audio.getSpectrum')) throw new Error('LIZI 共享桥的频谱读取位置已变化');
    code = replace(code, spectrum, 'const spectrum = needsSpectrum ? readSpectrum() : null;');
    code = replace(code, 'let backgroundTime = 0, lastBackgroundFrame = 0;',
        `function readSpectrum() {
                    ${spectrum}
                    return spectrum;
                }
            let backgroundTime = 0, lastBackgroundFrame = 0;`);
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
    // 挂载前 contentWindow 为空。旧文档移除后排队的消息也可能没有来源，不能让它消耗唯一一次初始化。
    code = replace(code, 'if (event.source !== frame.contentWindow) return;',
        'if (disposed || !event.source || event.source !== frame.contentWindow) return;');
    // 在真正的舞台文档内确认脚本已装好。保留模组主动发来的 ready，空白页的 load 不再代表就绪。
    code = replace(code, 'const bootDom = () => {', `const bootDom = () => {
        window.parent.postMessage({ __c100: 1, type: 'ready' }, '*');`);
    code = replace(code, "frame.addEventListener('load', () => { pageLoaded = true; sendUploadedFonts(); maybeStart(); });", '');
    code = replace(code, "if (data.type === 'ready') { pageLoaded = true;",
        "if (data.type === 'ready' && !pageLoaded) { pageLoaded = true;");
    code = replace(code, "id: String(song.id ?? 'folia'),", "id: content.songKey ?? String(song.id ?? 'folia'),");
    // 共享桥可能因文档、字体或主题先于绘制回调就绪。霓虹雨巷在初始化中立即生成歌词，
    // 因此要先校准时钟并读取新快照。其他共享舞台保持原有的首帧发送顺序。
    code = replace(code, "send('init', initPayload());\n                updateKeyword();",
        "initialize();\n                " +
        "if (ctx.liziResetsClock !== false) send('tick', {time: ctx.lyricTime.get(), playing: !ctx.isPaused()});\n                updateKeyword();");
    code = code.replaceAll("send('init', initPayload());", "initialize();");
    code = replace(code, 'const start = () => {', `const initialize = (next = ctx.readLiziSong?.() ?? ctx, seconds) => {
                if (next !== content) {
                    content = next;
                    state.lastLive = state.lastBeatAt = -Infinity;
                    state.beatIndex = 0;
                    state.bassAverage = 0.2;
                    currentKwKey = '';
                }
                const playing = !ctx.isPaused();
                if (ctx.liziResetsClock === false) send('tick', { time: seconds ?? ctx.lyricTime.get(), playing });
                send('init', { ...initPayload(), playing });
            };
            const start = () => {`);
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
    code = code.replaceAll('ctx.lines', 'content.lines').replaceAll('ctx.song', 'content.song');
    code = replace(code, 'let disposed = false;', `let disposed = false;
            let content = ctx.readLiziSong?.() ?? ctx;`);
    code = replace(code, 'if (disposed) return;\n                paintHost();', `if (disposed || !state.started) return;
                paintHost();`);
    return replace(code, "send('tick', { time: seconds, playing: !ctx.isPaused() });",
        `const next = ctx.readLiziSong?.() ?? ctx;
                if (next !== content) initialize(next, seconds);
                else send('tick', { time: seconds, playing: !ctx.isPaused() });`);
}

// 歌词、时长回填也会触发 init。保留本画布已经生成的纹理，换图后旧请求不能覆盖新图。
function reuseNeonTextures(source, replace) {
    let html = source.replaceAll('\r\n', '\n');
    html = replace(html, 'function setHudText(name, artists){', `var lastHudMesh, lastHudName, lastHudArtists;
function setHudText(name, artists){
  if (hudMesh === lastHudMesh && name === lastHudName && artists === lastHudArtists) return;
  lastHudMesh = hudMesh;
  lastHudName = name;
  lastHudArtists = artists;`);
    html = replace(html, 'function updateCoverShowcase(url){', `var coverRevision = 0, fallbackKey;
function updateCoverShowcase(url){`);
    html = replace(html, `  drawCoverFallback();
  if (!url || typeof url !== "string") return;
  if (url === coverLoadedUrl) return;
  coverLoadedUrl = url;`, `  if (typeof url !== "string") url = "";
  var key = JSON.stringify([SONG.name, ACCENT]);
  if (url === coverLoadedUrl && (url || key === fallbackKey)) return;
  var request = ++coverRevision;
  coverLoadedUrl = url;
  fallbackKey = key;
  drawCoverFallback();
  if (!url) return;`);
    html = replace(html, 'img.onload = function(){', 'img.onload = function(){\n    if (request !== coverRevision) return;');
    return replace(html, 'img.onerror = function(){', `img.onerror = function(){
    if (request !== coverRevision) return;
    coverLoadedUrl = "";`);
}

// 只改已核对过主循环和消息格式的舞台。普通回调仍是唯一的动画循环，补绘只进入绘制函数一次。
const redrawStages = new Map([
    ['lizi-582-tunnel', 'gotInit && THREE_OK'],
    ['lizi-614-portal', 'gotInit && glReady'],
    ['lizi-674-neon-alley', 'GL_OK && readySent'],
    ['lizi-581-spatial-glass', 'initSeen && glReady && renderer && scene && camera'],
]);

function adaptRedraw(id, source, replace) {
    let html = source.replaceAll('\r\n', '\n');
    const tunnel = id === 'lizi-582-tunnel';
    const glass = id === 'lizi-581-spatial-glass';
    const start = html.match(/function frame\(now\) ?\{\n +var js0 = [^;]+;/)?.[0];
    const end = html.match(/S\.js = [^;]+;\n +requestAnimationFrame\(frame\);/)?.[0];
    if (!start || !end) throw new Error(id + ' 的绘制边界已变化');
    html = replace(html, end, end.split('\n')[0]);
    // 前一个包可能被跨文档传输耽搁，后一个包紧跟着到达。源端间隔足够的相邻补绘仍容忍 8 毫秒误差。
    // 更近时只等剩余间隔，不积压帧。常规绘制、换曲、时钟恢复或新频段到达都使待绘位置失效。
    const ready = redrawStages.get(id);
    const guard = 'if (!d || d.__c100 !== 1) return;';
    html = replace(html, guard, `${guard}
    if (ev.source === parent && (d.type === "tick" || d.type === "init" || d.type === "live")) cancelSignal();`);
    html = replace(html, start, `var lastDraw = performance.now(), signalDraw = -Infinity, signalSent = -Infinity;
  var delayedSignal = null;
  function cancelSignal() {
    if (delayedSignal !== null) clearTimeout(delayedSignal);
    delayedSignal = null;
  }
  addEventListener("pagehide", cancelSignal);
  addEventListener("visibilitychange", cancelSignal);
  addEventListener("webglcontextlost", cancelSignal, true);
  function drawSignal(redraw) {
    signalDraw = performance.now();
    signalSent = redraw.sent;
    drawStage(signalDraw, redraw.time);
  }
  function requestSignal(redraw) {
    var gap = performance.now() - lastDraw;
    var consecutive = lastDraw === signalDraw && redraw.sent - signalSent >= 80;
    if (gap >= 80 || (consecutive && gap >= 72)) return drawSignal(redraw);
    var wait = Math.ceil(80 - gap);
    if (!consecutive || Date.now() - redraw.sent + wait >= 100) return;
    var timer = setTimeout(function() {
      if (delayedSignal !== timer) return;
      delayedSignal = null;
      var age = Date.now() - redraw.sent;
      if (document.hidden || !S.playing || !(${ready}) || !(age >= 0 && age < 100) ||
          performance.now() - lastDraw < 72) return;
      drawSignal(redraw);
    }, wait);
    delayedSignal = timer;
  }
  function frame(now) {
    cancelSignal();
    if (now - signalDraw >= 8) drawStage(now);
    requestAnimationFrame(frame);
  }

  function drawStage(now, position) {
    ${start.split('\n')[1].trim()}
    lastDraw = position === undefined ? js0 : now;
    if (position !== undefined) {
      S.t = position;${glass ? '\n      lastTickAt = now;' : ''}
    }`);
    // 隧道平时自行推进时钟。补绘已经对齐当前包，不能再加一次动画步长。
    if (tunnel) html = replace(html, 'if (S.playing) S.t += dt;', 'if (position === undefined && S.playing) S.t += dt;');
    // 中继发送至少相隔 80 毫秒。玻璃视窗若仍按 60 毫秒截断，镜头和文字会持续落后。
    // 仅在频谱有效期内按实际间隔推进，常规帧和长时间挂起后沿用上游的步长保护。
    if (glass) html = replace(html, 'if (dt > 0.06) dt = 0.06;',
        'if (dt > 0.06 && (position === undefined || dt > 0.35)) dt = 0.06;');
    const live = tunnel ? '} else if (d.type === "live") {' : '} else if (d.type === "live"){';
    const playing = 'if (typeof p.playing === "boolean") S.playing = p.playing;';
    const at = html.indexOf(live);
    const until = html.indexOf(playing, at);
    if (at < 0 || until < 0) throw new Error(id + ' 的实时频段协议已变化');
    const update = html.slice(at + live.length, until);
    return replace(html, live + update + playing, `${live}
        var redraw = p.lmRedraw;
        if (redraw) {
          var age = Date.now() - redraw.sent;
          if (ev.source !== parent || document.hidden || !S.playing || !p.playing ||
              !Number.isFinite(redraw.time) || !(age >= 0 && age < 100)) return;
        }${update}${playing}
        if (redraw && ${ready}) requestSignal(redraw);`);
}

// 内嵌舞台各有一条绘制循环。保留原有调度，暂停后只在位置、内容或视图变化时补绘。
// 此函数会原样注入舞台的独立文档，不引用构建器的闭包。
function pausedScene() {
    let lastTime;
    const refresh = () => { lastTime = undefined; };
    window.addEventListener('message', ({source, data}) => {
        if (source === parent && data?.__c100 === 1 &&
            (data.type === 'init' || data.type === 'kw' || data.type === 'setting')) refresh();
    });
    for (const type of ['resize', 'pointermove', 'pointerup', 'mousemove', 'webglcontextrestored'])
        window.addEventListener(type, refresh, true);
    // 子文档与主舞台不能共享 WebGL 对象。只轮询自己的上一帧，等待期间仍接收最新的时间和歌词。
    let pending;
    function release() {
        if (pending && !pending.gl.isContextLost()) pending.gl.deleteSync(pending.fence);
        pending = undefined;
    }
    window.addEventListener('pagehide', release);
    function admit(state, ready) {
        if (!ready) refresh();
        if (pending) {
            const {gl, fence} = pending;
            if (!gl.isContextLost() && gl.clientWaitSync(fence, 0, 0) === gl.TIMEOUT_EXPIRED) return false;
            release();
        }
        if (state.playing || !ready) {
            refresh();
            return true;
        }
        if (state.t === lastTime) return false;
        lastTime = state.t;
        return true;
    }
    admit.submitted = renderer => {
        const gl = renderer.getContext();
        if (gl.isContextLost()) return;
        const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        if (fence) {
            pending = {gl, fence};
            gl.flush();
        }
    };
    return admit;
}

// 内嵌舞台各自带一份 Three。软件渲染的首帧先批量提交程序，不能边上传纹理、
// 边逐个阻塞读取着色器日志。沿用原帧循环，页面离开后不再轮询旧上下文。
function preparePrograms(renderer, scene, camera, target, post, postCamera) {
    const gl = renderer.getContext();
    renderer.setRenderTarget(target);
    try {
        renderer.compile(scene, camera);
    } finally {
        renderer.setRenderTarget(null);
    }
    if (post) renderer.compile(post, postCamera);
    const programs = renderer.info.programs.slice();
    return () => {
        const start = performance.now();
        while (programs.length) {
            if (gl.isContextLost()) return false;
            const next = programs[programs.length - 1];
            if (next.program) {
                if (!next.isReady()) return false;
                const debug = renderer.debug;
                const original = debug.checkShaderErrors;
                try {
                    // 只有链接成功才省略驱动日志。失败时仍运行原引擎的错误诊断。
                    if (original && gl.getProgramParameter(next.program, gl.LINK_STATUS)) debug.checkShaderErrors = false;
                    next.getUniforms();
                } finally {
                    debug.checkShaderErrors = original;
                }
            }
            programs.pop();
            if (programs.length && performance.now() - start > 5) return false;
        }
        return true;
    };
}

function adaptPausedScene(id, source) {
    let html = source.replaceAll('\r\n', '\n');
    function change(anchor, patch) {
        const at = html.indexOf(anchor);
        if (at < 0 || at !== html.lastIndexOf(anchor)) throw Error(id + ' 的绘制锚点缺失或重复：' + anchor);
        html = html.slice(0, at) + patch + html.slice(at + anchor.length);
    }
    if (id === 'lizi-542-thunderhead') {
        // 雷暴先发送 ready，之后才在定时器里创建渲染器。不能把空画布交给用户，
        // 也不能让它的体积云在已进入下一场景时仍然占用软件绘制队列。
        change('var hasInit = false;', `var hasInit = false, lmPainted = false;
var lmPausedDraw = window.__lmSoftwarePlayback === true ? (${pausedScene.toString()})() : null;`);
        change('function qualityCfg() { return QCFG[qualityLevel()]; }',
            'function qualityCfg() { return lmPausedDraw ? QCFG.low : QCFG[qualityLevel()]; }');
        // 只降低云层步进纹理与后处理开销，三维歌词仍按原布局测量。
        change(' * qualityCfg().march;', ' * (lmPausedDraw ? 0.3 : qualityCfg().march);');
        change('return Math.min(qualityCfg().pr, dpr);',
            'return Math.min(lmPausedDraw ? 0.5 : qualityCfg().pr, dpr);');
        change('  renderGL(0.016);', '  if (!lmPausedDraw) renderGL(0.016);');
        change('function relayoutText() {', 'function relayoutText() { if (lmPausedDraw) lmPausedDraw(S, false);');
        change('  var t0 = performance.now();\n  try {\n    var dt = (now - lastNow) / 1000;', `  var t0 = performance.now();
  if (lmPausedDraw && (!hasInit || !(gfx.ok || gfx.fallback) || !lmPausedDraw(S, true))) {
    lastNow = now;
    requestAnimationFrame(frame);
    return;
  }
  try {
    var dt = (now - lastNow) / 1000;`);
        change('    g.age += dt;', '    g.age = lmPausedDraw && !S.playing ? 1.15 : g.age + dt;');
        change('g.exit = Math.min(1, g.exit + dt / (RM ? 2.8 : 1.8));',
            'g.exit = lmPausedDraw && !S.playing ? 1 : Math.min(1, g.exit + dt / (RM ? 2.8 : 1.8));');
        change('    else if (gfx.fallback) drawFallback(dt);', `    else if (gfx.fallback) drawFallback(dt);
    var painted = gfx.ok && gfx.renderer.info.render.calls > 0 && !gfx.renderer.getContext().isContextLost();
    if (painted && lmPausedDraw) lmPausedDraw.submitted(gfx.renderer);
    if (!lmPainted && hasInit && (painted || gfx.fallback)) {
      lmPainted = true;
      parent.postMessage({ __c100: 1, type: 'lm-painted' }, '*');
    }`);
        return html;
    }
    const rain = id === 'lizi-552-rainpavilion';
    const arcade = id === 'lizi-563-arcade';
    const software = 'window.__lmSoftwarePlayback === true';
    const frame = 'function frame(now){\n  var js0 = performance.now();';
    change(frame, `var lmPausedDraw = ${software} ? (${pausedScene.toString()})() : null;
${frame}
  if (lmPausedDraw && !lmPausedDraw(S, ${rain ? 'GL_OK' : 'sceneReady'})) {
    lastNow = now;
    requestAnimationFrame(frame);
    return;
  }`);
    // 渲染器构造晚于文档就绪。只在收到初始歌词、目标画布实际出帧后通知父窗口。
    const drawn = rain ? 'renderer.render(scene, camera);' : 'if (sceneReady) renderScene(dt, now);';
    change('var readySent = false;', `var readySent = false, lmPainted = false, lmReceived = false;
window.addEventListener("pagehide", function(event){
  if (!event.persisted && renderer) {
    renderer.dispose();
    // 软件设备在同步销毁上下文时还需等待上一场景排队的指令。文档确定离开时，
    // 清理 Three 的订阅与缓存后随子文档释放，避免阻塞下一个场景的文档创建。
    if (!lmPausedDraw) renderer.forceContextLoss();
  }
});`);
    if (rain) change('S.lines = normLines(p.lines);', 'S.lines = normLines(p.lines); lmReceived = true;');
    change(drawn, drawn + `
    if (!lmPainted && ${rain ? 'lmReceived' : 'sceneReady && initReceived'} && renderer.info.render.calls > 0 &&
        !renderer.getContext().isContextLost()) {
      lmPainted = true;
      parent.postMessage({ __c100: 1, type: 'lm-painted' }, '*');
    }`);
    if (!arcade) {
        const compile = rain ? 'null' : 'rt, postScene, postCam';
        const actual = rain ? 'renderer.render(scene, camera);' : 'renderer.setRenderTarget(rt);\n  renderer.render(scene, camera);';
        const withPrograms = `var lmPrograms = null;
var lmWarm = false;
function lmLinked(){
  if (!lmPausedDraw || lmWarm) return true;
  if (!lmPrograms) {
    lmPrograms = (${preparePrograms.toString()})(renderer, scene, camera, ${compile});
  } else if (lmPrograms()) {
    lmWarm = true;
    lmPrograms = null;
    return true;
  }
  lmPausedDraw(S, false);
  return false;
}
`;
        change('var readySent = false,', withPrograms + 'var readySent = false,');
        // 烟雨江南和公路的主绘制入口不同。未提交绘制的编译帧不可发送就绪事件。
        if (!rain) change(actual, 'if (!lmLinked()) return;\n  ' + actual);
    }
    if (rain) {
        // 每次交接会再收一次曲目信息。标题与歌手相同时保留上一张纹理，字形画布直接按读回用途创建。
        change('function setHudText(name, artists){\n  if (!hudMesh) return;', `var lmHudOwner, lmHudName, lmHudArtists;
function setHudText(name, artists){
  if (!hudMesh) return;
  if (lmPausedDraw && hudMesh === lmHudOwner && lmHudName === name && lmHudArtists === artists) return;`);
        change('hudMesh.material.needsUpdate = true;', `hudMesh.material.needsUpdate = true;
  lmHudOwner = hudMesh; lmHudName = name; lmHudArtists = artists;`);
        change('mkCanvas(SZ, SZ), g = c.getContext("2d");',
            'mkCanvas(SZ, SZ), g = c.getContext("2d", { willReadFrequently: !!lmPausedDraw });');
        // 四核软件绘制只调整河岸的静态方块，不改近景船体、字形、灯光或场景的循环距离。
        change('function buildChunk(id){', prepareRiverBank.toString() + '\nfunction buildChunk(id){');
        change('  buildChunkFronds(ctx);\n  closeBatches(ctx);', `  buildChunkFronds(ctx);
  closeBatches(ctx);
  if (lmPausedDraw && window.navigator?.hardwareConcurrency <= 4) {
    prepareRiverBank(ctx.lit);
    prepareRiverBank(ctx.litM);
  }`);
        const wrap = 'if (c.parent.position.z > CAM_Z + CHUNK / 2 + 0.6) c.parent.position.z -= PERIOD;';
        change(wrap, wrap + `
    var distance = Math.abs(camera.position.z - c.parent.position.z);
    c.lit.detail?.(distance);
    c.litM.detail?.(distance);`);
        // 远景体素与倒影成对绘制。软件后端少建最远的一段，同时沿用原本的循环拼接距离计算。
        // 雨景的逻辑宽度已经过缩放，软件画布不再按整倍上传每次换词的倒影。
        change('renderer.setPixelRatio(1);', 'renderer.setPixelRatio(lmPausedDraw ? 0.75 : 1);');
        change('NCHUNK = 5, PERIOD = CHUNK * NCHUNK;', `NCHUNK = ${software} ? 4 : 5, PERIOD = CHUNK * NCHUNK;`);
        // 软件绘制先交付实景中的船、近岸、河面、倒影和歌词。额外的波纹、雾、雨和远景
        // 各有独立材质，集中在首帧上传会阻塞软件着色器编译，随远处街道分批装入。
        const details = '  buildRings();\n  buildWakes();\n  buildMist();\n  buildRain();\n  buildBirds();';
        change(details, '  if (!lmPausedDraw) {\n' + details + '\n  }');
        // 即使暂停也要补绘，滚动期间补入的街道沿用当前位移，不能留出空隙。
        change('for (var i = 0; i < NCHUNK; i++) buildChunk(i);', `var count = lmPausedDraw ? 1 : NCHUNK;
  for (var i = 0; i < count; i++) buildChunk(i);
}
function lmExtendChunk(){
  if (!lmPausedDraw || !renderer || renderer.getContext().isContextLost() || chunks.length >= NCHUNK) return;
  var index = chunks.length;
  buildChunk(index);
  if (index === 1) { buildRings(); buildWakes(); }
  if (index === 2) { buildMist(); buildRain(); }
  if (index === 3) buildBirds();
  var z = chunks[0].parent.position.z - index * CHUNK;
  var edge = CAM_Z + CHUNK / 2 + 0.6;
  if (z <= edge - PERIOD) z += PERIOD;
  chunks[index].parent.position.z = z;
  lmPausedDraw(S, false);
  if (chunks.length < NCHUNK) requestAnimationFrame(lmExtendChunk);`);
        const painted = "parent.postMessage({ __c100: 1, type: 'lm-painted' }, '*');";
        change(painted, painted + ' if (lmPausedDraw) requestAnimationFrame(lmExtendChunk);');
        // 不让毛坯画布与真实首句竞争同一条软件绘制队列。
        change('try { initWorld(); }', 'try { sendReady(); initWorld(); }');
        change('renderer.render(scene, camera);', `if ((!lmPausedDraw || lmReceived) && lmLinked()) {
      renderer.render(scene, camera);
      if (lmPausedDraw) lmPausedDraw.submitted(renderer);
    }`);
        // 暂停时环境时钟速度只有正常的三分之一。直接补全淡入，恢复播放时不重新变暗。
        const fade = 'var fade = clamp((AT - lyricMeta.born) / 0.45, 0, 1);';
        change(fade, `if (lmPausedDraw && !S.playing) lyricMeta.born = AT - 1;
  ${fade}`);
        change('var age = AT - gh.t0;', 'var age = lmPausedDraw && !S.playing ? 0.5 : AT - gh.t0;');
        // 共用的光晕纹理由场景持有，不随单个字形一同释放。
        change('if (m.map) { try { m.map.dispose();', 'if (m.map && m.map !== glowTex) { try { m.map.dispose();');
    } else {
        // 街机初始化晚于 ready。首次绘制及延迟重排都要唤醒静止画面，旧字形不能滞留在新稿上。
        if (arcade) {
            change('canvas: canvas, antialias: true, alpha: false', 'canvas: canvas, antialias: !lmPausedDraw, alpha: false');
            change('layoutStamp++; activeKey = "";', 'layoutStamp++; activeKey = ""; if (lmPausedDraw) lmPausedDraw(S, false);');
            change('var age = (now - de.outStart) / 1000;', 'var age = lmPausedDraw && !S.playing ? 3 : (now - de.outStart) / 1000;');
            const ratio = 'renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));';
            for (const lead of ['powerPreference: "high-performance" });\n  ', 'if (renderer){\n    '])
                change(lead + ratio, lead + 'renderer.setPixelRatio(lmPausedDraw ? 0.5 : Math.min(2, window.devicePixelRatio || 1));');
            return html;
        }
        // 软件渲染先建立天空、夕阳、公路、歌词和后处理。额外材质在真实帧提交后分批创建，
        // 避免紧接着另一场景切入时，星空、远山和路侧设施与本句一起等待着色器。
        const road = `  buildSky();
  buildStars();
  buildSun();
  buildMountains();
  buildRoad();
  buildSideRails();
  buildPylons();
  buildGantries();
`;
        change(road, `  if (lmPausedDraw) {
    buildSky();
    buildSun();
    buildRoad();
  } else {
${road}  }
`);
        change('function buildSky(){', `var lmRoadPart = 0;
function lmExtendRoad(){
  if (!lmPausedDraw || !renderer || renderer.getContext().isContextLost() || lmRoadPart >= 3) return;
  if (lmRoadPart === 0) buildMountains();
  if (lmRoadPart === 1) { buildStars(); buildSideRails(); }
  if (lmRoadPart === 2) { buildPylons(); buildGantries(); }
  lmRoadPart++;
  lmPausedDraw(S, false);
  if (lmRoadPart < 3) requestAnimationFrame(lmExtendRoad);
}
function buildSky(){`);
        const painted = "parent.postMessage({ __c100: 1, type: 'lm-painted' }, '*');";
        change(painted, painted + ' if (lmPausedDraw) requestAnimationFrame(lmExtendRoad);');
        change(drawn, 'if (sceneReady && (!lmPausedDraw || initReceived)) renderScene(dt, now);');
        change('renderer.render(postScene, postCam);', 'renderer.render(postScene, postCam); if (lmPausedDraw) lmPausedDraw.submitted(renderer);');
        // 后处理目标取自主画布尺寸。首次建立和缩放时必须使用相同的倍率。
        // 软件公路的离屏与后处理共用同一缓冲区尺寸。低核设备降低首帧与缩放后的目标倍率。
        change('canvas: cv, antialias: true, alpha: false', 'canvas: cv, antialias: !lmPausedDraw, alpha: false');
        const ratio = 'renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));';
        for (const lead of ['powerPreference: "high-performance" });', 'camera.updateProjectionMatrix();']) {
            change(lead + '\n  ' + ratio, lead + '\n  renderer.setPixelRatio(lmPausedDraw ? (window.navigator?.hardwareConcurrency <= 4 ? 0.375 : 0.5) : Math.min(2, window.devicePixelRatio || 1));');
        }
        // 首帧的扫描线尚未进入字形。停在新句时直接呈现完成态，并立即回收离场文字。
        change('var pOut = clamp(aOut / 0.78, 0, 1);', 'var pOut = lmPausedDraw && !S.playing ? 1 : clamp(aOut / 0.78, 0, 1);');
        const age = 'var age = (now - e.born) / 1000;';
        change(age, `if (lmPausedDraw && !S.playing) e.born = Math.min(e.born, now - 1000);
  ${age}`);
    }
    return html;
}

export function adaptLiziStage(id, code, replace) {
    const start = code.indexOf('export default ') + 'export default '.length;
    let html = JSON.parse(code.slice(start).trimEnd().replace(/;$/, ''));
    if (id === 'lizi-542-thunderhead' || id === 'lizi-552-rainpavilion' || id === 'lizi-559-highway' || id === 'lizi-563-arcade')
        return code.slice(0, start) + JSON.stringify(adaptPausedScene(id, html)) + ';\n';
    if (redrawStages.has(id)) html = adaptRedraw(id, html, replace);
    if (id === 'lizi-582-tunnel' || id === 'lizi-614-portal') return code.slice(0, start) + JSON.stringify(html) + ';\n';
    if (id === 'lizi-674-neon-alley') html = reuseNeonTextures(html, replace);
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
