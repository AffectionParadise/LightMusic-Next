/**
 * 失真频道 Signal Channel：Zilux2 的「失真频道」3D 歌词效果（KaFuuChino2006/Zilux2，AGPL-3.0）的 Folium 接入。
 *
 * 画面全部由 vendor/signal-engine.mjs 绘制——那是 Zilux2 自己的 signalWorld（Three.js 电视塔舞台、GLTF 模型、
 * 光学/Bloom 后处理）、signalFX、signalScore 与 signalSettings。这里只负责把 Folia 的歌词、封面、字体、时钟、
 * 音频和设置喂进去，并处理挂载、尺寸、暂停、静态预览、透明背景开关与清理。
 *
 * 「透明背景」是 Folia 专用开关：打开后引擎隐藏整块舞台、体积光束、吊顶灯和灯晕，只保留主歌词电视与亮边，
 * 画布其余像素 alpha 为 0，Folia 自己的背景直接透出；关闭后恢复与上游一致的完整舞台。
 */
import { createSignalEngine } from './vendor/signal-engine.mjs';
import { SETTINGS, DEFAULTS, optionsOf } from './settings.mjs';
import { mountSettingsPanel } from './panel.mjs';
import { labelOf, normalizeLocale, translate } from './i18n.mjs';

const read = (fn, fallback) => {
    try {
        const value = fn();
        return value === undefined || value === null ? fallback : value;
    } catch {
        return fallback;
    }
};

/** Folia 的逐词时间（秒）转成 Zilux2 的毫秒词表，并保留空格信息（signalScore.glyphs 用 spaceBefore 补空格）。 */
const toZiluxWords = (words) => {
    const result = [];
    let pendingSpace = false;
    for (const word of words || []) {
        const raw = String(word.text ?? '');
        const trimmed = raw.trim();
        if (!trimmed) {
            if (raw.length > 0) pendingSpace = true;
            continue;
        }
        const startMs = Math.max(0, Number(word.startTime) * 1000);
        const endMs = Math.max(startMs + 1, Number(word.endTime) * 1000);
        result.push({ text: trimmed, startMs, endMs, spaceBefore: pendingSpace || /^\s/.test(raw) });
        pendingSpace = /\s+$/u.test(raw);
    }
    return result;
};

/**
 * 静态预览只传选中的一行（signalScore 的 cue / 镜头 / 换句计划都按这一句重算）；正常播放传整首。
 * 上游电视塔只消费歌词正文；译文/罗马音由 Folia 共享副字幕层显示（hostLayers.subtitles=true）。
 */
const toZiluxSong = (ctx, staticIndex = -1) => {
    const song = ctx.song || {};
    const all = Array.isArray(ctx.lines) ? ctx.lines : [];
    const lines = staticIndex >= 0 && all[staticIndex] ? [all[staticIndex]] : all;
    return {
        trackKey: String(song.id ?? song.trackKey ?? song.title ?? ctx.seed ?? 'signal-channel'),
        title: String(song.title ?? ''),
        artist: String(song.artist ?? ''),
        album: String(song.album ?? ''),
        coverUrl: read(() => ctx.getCoverUrl(), null) || undefined,
        durationMs: Math.max(0, Math.round(read(() => ctx.getDuration(), 0) * 1000)),
        // Folia 的歌词时钟已经包含用户的歌词偏移，不再二次偏移（保持上游的 lyricOffsetMs=0）。
        lyricOffsetMs: 0,
        lines: lines.map((line) => {
            const start = Math.max(0, Number(line.startTime) || 0) * 1000;
            const end = Math.max(start + 20, (Number(line.endTime) || 0) * 1000);
            return {
                timeMs: start,
                durationMs: end - start,
                text: String(line.fullText ?? ''),
                translation: '',
                words: toZiluxWords(line.words),
            };
        }),
    };
};

const settingsOf = (ctx) => {
    const value = read(() => ctx.getSettings(), null);
    return value && typeof value === 'object' ? value : {};
};

const settingsKeyOf = (values) => SETTINGS
    .map(({ key }) => `${key}=${JSON.stringify(values?.[key] ?? DEFAULTS[key])}`)
    .join('|');

/** 使用 Folia 当前歌词字体栈，叠在 Zilux2 默认字族前；signalScore 的 lyricFontStack 会把它排在最前。 */
const themeFontStack = (folium, ctx) => {
    const theme = read(() => ctx.getTheme(), null);
    if (!theme) return '';
    return String(read(() => folium.theme.resolveFontStack(theme), '') || '');
};

/** Folia 主题里的关键词颜色（wordColors）：主歌词里命中的词/短语用这些颜色绘制。缺失/非法项直接忽略。 */
const themeWordColors = (ctx) => {
    const theme = read(() => ctx.getTheme(), null);
    const list = theme && Array.isArray(theme.wordColors) ? theme.wordColors : [];
    const result = [];
    for (const entry of list) {
        if (!entry || typeof entry.word !== 'string' || typeof entry.color !== 'string') continue;
        const word = entry.word.trim();
        const color = entry.color.trim();
        if (word && color) result.push({ word, color });
    }
    return result;
};

const mountSignal = (folium, container, ctx) => {
    const host = document.createElement('div');
    host.style.cssText = 'position:absolute;inset:0;overflow:hidden;';
    host.dataset.signalState = 'loading';
    container.appendChild(host);

    const errorBox = document.createElement('div');
    errorBox.setAttribute('role', 'alert');
    errorBox.style.cssText = 'position:absolute;inset:0;z-index:2;display:none;align-items:center;justify-content:center;padding:24px;text-align:center;color:#fff;background:rgba(6,8,14,.62);font:500 14px/1.6 system-ui,sans-serif;text-shadow:0 1px 8px rgba(0,0,0,.7);';
    host.appendChild(errorBox);

    const staticIndex = ctx.staticMode && Number.isInteger(ctx.staticLineIndex) ? Number(ctx.staticLineIndex) : -1;
    let durationMs = Math.max(0, Math.round(Number(read(() => ctx.getDuration(), 0)) * 1000));
    let song = toZiluxSong(ctx, staticIndex);
    const selectedLine = staticIndex >= 0 ? song.lines[0] : null;
    const staticMs = selectedLine ? Math.max(0, selectedLine.timeMs + selectedLine.durationMs - 50) : 0;

    let values = settingsOf(ctx);
    let settingsKey = settingsKeyOf(values);
    let options = optionsOf(values);
    host.style.background = options.transparentBackground ? 'transparent' : '#02030a';
    host.dataset.signalTransparent = options.transparentBackground ? '1' : '0';
    let visible = read(() => ctx.getDisplay()?.showText, true) !== false;
    host.style.visibility = visible ? '' : 'hidden';
    let fontStack = themeFontStack(folium, ctx);
    let wordColors = themeWordColors(ctx);
    let coverUrl = read(() => ctx.getCoverUrl(), null);
    let cover = null;
    let coverRequested = false;
    let coverSeenUrl = null;
    let coverToken = 0;
    let paletteLoader = null;
    let energy = 0;
    let lastFrame = 0;
    let lastMs = Number.NaN;
    let lastPaused = staticIndex >= 0;
    let force = true;
    let disposed = false;
    let failed = false;
    let engine = null;

    const reducedQuery = typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null;
    let reduced = Boolean(reducedQuery?.matches);

    const fail = (error, text = 'WebGL 不可用，失真频道暂时无法显示。') => {
        if (failed || disposed) return;
        failed = true;
        folium.log.error('[signal-channel] 渲染失败', error);
        host.dataset.signalState = 'error';
        const locale = normalizeLocale(read(() => document.documentElement.lang, '') || navigator.language);
        errorBox.textContent = translate(text, locale);
        errorBox.style.display = 'flex';
    };

    const loadPalette = () => (paletteLoader ??= import('./palette.mjs'));

    /** 只有「跟随封面」生效（且随机配色关闭）时才取封面色；否则不发请求，由引擎按冷暖开场兜底。 */
    const ensureCover = () => {
        const usesCover = options.followCover === true && options.randomPalette !== true;
        if (!usesCover) {
            coverToken += 1;
            cover = null;
            coverRequested = false;
            coverSeenUrl = null;
            return;
        }
        if (coverRequested && coverSeenUrl === coverUrl) return;
        coverRequested = true;
        coverSeenUrl = coverUrl;
        const token = ++coverToken;
        cover = null;
        if (!coverUrl) {
            force = true;
            return;
        }
        void loadPalette()
            .then((module) => module.coverColorsOfUrl(coverUrl))
            .then((colors) => {
                if (disposed || failed || token !== coverToken) return;
                cover = colors;
                force = true;
                paint(true);
            })
            .catch(() => {});
    };

    const resize = () => {
        if (!engine) return;
        engine.resize();
        force = true;
    };

    const paint = (hard = false) => {
        if (disposed || failed || !engine || !visible) return;
        // lyricTime 已含歌词偏移，正偏移开头可以是负数；上游 signalScore 对负毫秒安全，不能钳 0 把环境动画冻住。
        const ms = staticIndex >= 0 ? staticMs : Number(read(() => ctx.lyricTime.get(), 0)) * 1000;
        const paused = staticIndex >= 0 || read(() => ctx.isPaused(), false);
        // 播放时每帧都画（上游按播放速率预测时钟并平滑）；暂停/静止时只在时钟变了或镜头/配色还在收敛时重画。
        if (!hard && !force && ms === lastMs && (paused || reduced) && !engine.needsFrame()) return;
        force = false;
        lastMs = ms;
        try {
            engine.draw({
                song,
                options,
                positionMs: ms,
                energy: paused ? 0 : energy,
                cover: options.followCover && options.randomPalette !== true ? cover : null,
                reduced,
                transparent: options.transparentBackground,
                wordColors,
            });
        } catch (error) {
            fail(error, '失真频道舞台加载失败，请稍后重试或换一个浏览器。');
        }
    };

    // 先启动引擎（异步加载/内嵌资源解析），期间保持宿主背景与错误层可用。
    void createSignalEngine(host, {
        transparentBackground: options.transparentBackground,
        onContextLost: () => fail(new Error('WebGL context lost')),
    }).then((created) => {
        if (disposed) {
            created.dispose();
            return;
        }
        engine = created;
        // 空字体栈也是合法输入（回退引擎默认字族）；setFont 用 null/'' 区分「没给过」与「明确给空」。
        engine.setFont(fontStack);
        engine.resize();
        engine.setTransparent(options.transparentBackground);
        // 仅供开发 harness / 自动化断言读取引擎状态；Folia 正常运行时不会设置这个全局开关。
        if (window.__SIGNAL_CHANNEL_DEBUG__) host.__signalEngine = engine;
        host.dataset.signalState = 'ready';
        force = true;
        lastMs = Number.NaN;
        paint(true);
    }).catch((error) => {
        fail(error, '失真频道舞台加载失败，请稍后重试或换一个浏览器。');
    });

    ensureCover();

    const offFrame = ctx.onFrame((timestamp) => {
        if (disposed || failed || !engine || !visible) return;
        const paused = staticIndex >= 0 || read(() => ctx.isPaused(), false);
        const power = Number(read(() => ctx.audio.getPower(), 0)) || 0;
        if (lastFrame) {
            const dt = Math.min(250, Math.max(0, timestamp - lastFrame));
            energy = paused ? 0 : Math.min(1, Math.max(0, Math.max(power, energy * Math.exp(-dt * 0.009))));
        } else {
            energy = paused ? 0 : Math.min(1, Math.max(0, power));
        }
        lastFrame = timestamp;
        if (paused !== lastPaused) {
            lastPaused = paused;
            force = true;
        }
        paint();
    });

    const offResize = ctx.onResize((size) => {
        if (disposed || failed) return;
        engine?.resize();
        force = true;
        lastMs = Number.NaN;
        paint(true);
    });

    const onReduced = () => {
        if (disposed) return;
        reduced = Boolean(reducedQuery?.matches);
        force = true;
        lastMs = Number.NaN;
        paint(true);
    };
    if (reducedQuery?.addEventListener) reducedQuery.addEventListener('change', onReduced);

    const onFonts = () => {
        if (disposed || failed) return;
        engine?.invalidate();
        force = true;
        lastMs = Number.NaN;
        paint(true);
    };
    if (document.fonts?.addEventListener) document.fonts.addEventListener('loadingdone', onFonts);
    if (document.fonts?.ready) {
        void document.fonts.ready.then(() => {
            if (!disposed) onFonts();
        });
    }

    const offChange = ctx.onChange(() => {
        if (disposed) return;

        const nextVisible = read(() => ctx.getDisplay()?.showText, true) !== false;
        if (nextVisible !== visible) {
            visible = nextVisible;
            host.style.visibility = visible ? '' : 'hidden';
            if (visible) {
                force = true;
                lastFrame = 0;
                lastMs = Number.NaN;
            }
        }

        // Folia 在时长未知时先给 0，之后用 onChange 通知；signalScore 用它算标题/末句，需要更新输入。
        const nextDuration = Math.max(0, Math.round(Number(read(() => ctx.getDuration(), 0)) * 1000));
        if (nextDuration !== durationMs) {
            durationMs = nextDuration;
            song = { ...song, durationMs: nextDuration };
            force = true;
            lastMs = Number.NaN;
        }

        const nextValues = settingsOf(ctx);
        const nextKey = settingsKeyOf(nextValues);
        if (nextKey !== settingsKey) {
            settingsKey = nextKey;
            values = nextValues;
            options = optionsOf(values);
            host.style.background = options.transparentBackground ? 'transparent' : '#02030a';
            host.dataset.signalTransparent = options.transparentBackground ? '1' : '0';
            // 即时切换：隐藏/恢复舞台实体，不重建场景。
            engine?.setTransparent(options.transparentBackground);
            force = true;
            lastMs = Number.NaN;
            ensureCover();
        }

        const nextCoverUrl = read(() => ctx.getCoverUrl(), null);
        if (nextCoverUrl !== coverUrl) {
            coverUrl = nextCoverUrl;
            force = true;
            lastMs = Number.NaN;
            ensureCover();
        }

        const nextFont = themeFontStack(folium, ctx);
        if (nextFont !== fontStack) {
            fontStack = nextFont;
            engine?.setFont(fontStack);
            force = true;
            lastMs = Number.NaN;
        }

        // 主题切换 / 日夜切换可能同时换 wordColors；引擎按内容序列化比较，变化时重建分镜并重画。
        wordColors = themeWordColors(ctx);

        paint(true);
    });

    return () => {
        disposed = true;
        offFrame();
        offResize();
        offChange();
        if (reducedQuery?.removeEventListener) reducedQuery.removeEventListener('change', onReduced);
        if (document.fonts?.removeEventListener) document.fonts.removeEventListener('loadingdone', onFonts);
        engine?.dispose();
        engine = null;
        if (host.__signalEngine) delete host.__signalEngine;
        host.remove();
    };
};

export default function activate(folium) {
    folium.registries.visualizers.register({
        id: 'signal-channel',
        label: labelOf('失真频道'),
        order: 490,
        // 自己画歌词（电视里的歌词就是画面主体）；背景永远交给宿主：透明背景模式要露出 Folia 自己的背景。
        // 上游电视画面只画歌词正文；译文/罗马音交给 Folia 的共享副字幕层，避免丢失。
        hostLayers: { background: true, subtitles: true },
        settings: SETTINGS,
        settingsPanel: mountSettingsPanel,
        mount: (container, ctx) => mountSignal(folium, container, ctx),
    });
}
