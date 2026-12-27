/**
 * 糖果飞行 Candy Flight：Zilux2 的「糖果飞行」歌词效果（KaFuuChino2006/Zilux2，AGPL-3.0），
 * 按 Folium 歌词样式接入。
 *
 * 画面全部由 vendor/candy-engine.mjs 绘制——那是 Zilux2 自己的 candyWorld（Three.js：分层画面、
 * 失重漫游、糖果剧场、梦幻立体、纵深穿越、高空下坠、镜头路线与文字动效都在其中）。这里只负责：
 * 把 Folium 的歌词/封面/字体/音频翻成 Zilux2 的输入、按歌词时钟驱动 draw、把设置面板的值写进去，
 * 以及挂载与清理。
 */
import { createCandyEngine } from './vendor/candy-engine.mjs';
import { SETTINGS, DEFAULTS, optionsOf } from './settings.mjs';
import { coverColorsOfUrl } from './palette.mjs';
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

/**
 * 与 Zilux2 candyScore.syllables 对齐：Folia 的词带尾随空格，这里去掉首尾空白，时间换成毫秒；
 * 空词只把「下一个词前面有空格」记下来。糖果飞行的排版按字符和时间轴重新分段，不用 spaceBefore。
 */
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

/** 糖果飞行把译文/罗马音画在歌词下方的小胶囊里；跟着 Folia 的副字幕内容与「不显示译文」开关走。 */
const captionModeOf = (display) => {
    if (!display || display.hideTranslationSubtitle) return 'none';
    if (display.subtitleContentMode === 'none') return 'none';
    if (display.subtitleContentMode === 'romanization') return 'romanization';
    if (display.subtitleContentMode === 'translation') return 'translation';
    return display.showSubtitleTranslation === false ? 'none' : 'translation';
};

const captionOf = (line, mode) => {
    if (mode === 'none') return '';
    const role = mode === 'romanization' ? 'romanization' : 'translation';
    const direct = String(role === 'romanization' ? line.romanization ?? '' : line.translation ?? '').trim();
    if (direct) return direct;
    const alternate = Array.isArray(line.alternateTexts)
        ? line.alternateTexts.find((entry) => entry?.role === role && String(entry.text ?? '').trim())
        : null;
    return alternate ? String(alternate.text) : '';
};

/** 静态模式只画 staticLineIndex 这一句；其它情况给整首。 */
const toZiluxSong = (ctx, staticIndex = -1, captionMode = 'translation') => {
    const song = ctx.song || {};
    const all = Array.isArray(ctx.lines) ? ctx.lines : [];
    const lines = staticIndex >= 0 && all[staticIndex] ? [all[staticIndex]] : all;
    return {
        trackKey: String(song.id ?? song.trackKey ?? song.title ?? ctx.seed ?? 'candy-flight'),
        title: String(song.title ?? ''),
        artist: String(song.artist ?? ''),
        album: String(song.album ?? ''),
        coverUrl: read(() => ctx.getCoverUrl(), null) || undefined,
        durationMs: Math.max(0, Math.round(read(() => ctx.getDuration(), 0) * 1000)),
        // Folia 的歌词时钟已经把用户偏移算进去了，这里不再二次偏移。
        lyricOffsetMs: 0,
        lines: lines.map((line) => {
            const start = Math.max(0, Number(line.startTime) || 0) * 1000;
            const end = Math.max(start + 20, (Number(line.endTime) || 0) * 1000);
            return {
                timeMs: start,
                durationMs: end - start,
                text: String(line.fullText ?? ''),
                translation: captionOf(line, captionMode),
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

/** 始终跟随 Folia 的歌词字体栈（默认字体风格、自定义字体和后备字族）；拿不到宿主字体时才退回 Zilux2 默认字族。 */
const themeFontStack = (folium, ctx) => {
    const theme = read(() => ctx.getTheme(), null);
    if (!theme) return '';
    return String(read(() => folium.theme.resolveFontStack(theme), '') || '');
};

/** Folia 主题色的四项主色 + 主题里的关键词颜色；关键词着色关闭时只传主题主色。 */
const foliaThemeOf = (ctx, options) => {
    const theme = read(() => ctx.getTheme(), null);
    if (!theme) return null;
    const wordColors = options.keywordColors && Array.isArray(theme.wordColors)
        ? theme.wordColors
            .filter((entry) => entry && typeof entry.word === 'string' && typeof entry.color === 'string')
            .map((entry) => ({ word: entry.word, color: entry.color }))
        : [];
    return {
        backgroundColor: String(theme.backgroundColor ?? ''),
        primaryColor: String(theme.primaryColor ?? ''),
        accentColor: String(theme.accentColor ?? ''),
        secondaryColor: String(theme.secondaryColor ?? ''),
        wordColors,
    };
};

const mountCandy = (folium, container, ctx) => {
    const host = document.createElement('div');
    // 背景色在建好设置之后设置：透明背景模式要让宿主背景透出来，常规模式才铺自己的深色底。
    host.style.cssText = 'position:absolute;inset:0;overflow:hidden;';
    container.appendChild(host);

    const errorBox = document.createElement('div');
    errorBox.style.cssText = 'position:absolute;inset:0;z-index:2;display:none;align-items:center;justify-content:center;padding:24px;text-align:center;color:#fff;font:500 14px/1.6 system-ui,sans-serif;text-shadow:0 1px 8px rgba(0,0,0,.7);';
    host.appendChild(errorBox);

    const staticIndex = ctx.staticMode && Number.isInteger(ctx.staticLineIndex) ? Number(ctx.staticLineIndex) : -1;
    let captionMode = captionModeOf(read(() => ctx.getDisplay(), null));
    let song = toZiluxSong(ctx, staticIndex, captionMode);
    const selectedLine = staticIndex >= 0 ? song.lines[0] : null;
    const staticMs = selectedLine ? Math.max(0, selectedLine.timeMs + selectedLine.durationMs - 50) : 0;

    let values = settingsOf(ctx);
    let settingsKey = settingsKeyOf(values);
    let optionsInfo = optionsOf(values);
    let options = optionsInfo.options;
    let foliaTheme = foliaThemeOf(ctx, options);
    host.style.background = options.transparentBackground ? 'transparent' : '#0b0a1a';
    let visible = read(() => ctx.getDisplay()?.showText, true) !== false;
    let fontStack = themeFontStack(folium, ctx);
    let coverUrl = read(() => ctx.getCoverUrl(), null);
    let cover = null;
    let coverRequested = false;
    let coverSeenUrl = null;
    let coverToken = 0;
    let energy = 0;
    let lastFrame = 0;
    let lastMs = Number.NaN;
    let force = true;
    let disposed = false;
    let failed = false;
    let engine = null;

    const reducedQuery = typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null;
    let reduced = Boolean(reducedQuery?.matches);

    host.style.visibility = visible ? '' : 'hidden';

    const fail = (error) => {
        if (failed || disposed) return;
        failed = true;
        folium.log.error('[candy-flight] 渲染失败', error);
        const locale = normalizeLocale(read(() => document.documentElement.lang, '') || navigator.language);
        errorBox.textContent = translate('WebGL 不可用，糖果飞行暂时无法显示。', locale);
        errorBox.style.display = 'flex';
    };

    try {
        engine = createCandyEngine(host, {
            onContextLost: () => fail(new Error('WebGL context lost')),
        });
    } catch (error) {
        fail(error);
    }

    const resize = (width, height) => {
        if (!engine || !width || !height) return;
        engine.resize(width, height);
        force = true;
        lastMs = Number.NaN;
    };

    /** 按需取封面色；设置里没有「跟随封面」时不发任何请求。 */
    const ensureCover = () => {
        if (!optionsInfo.usesCover) {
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
        void coverColorsOfUrl(coverUrl).then((colors) => {
            if (disposed || token !== coverToken) return;
            cover = colors;
            force = true;
            paint(true);
        });
    };

    const paint = (hard = false) => {
        if (disposed || failed || !engine || !visible) return;
        const ms = staticIndex >= 0 ? staticMs : Math.max(0, read(() => ctx.lyricTime.get(), 0) * 1000);
        if (!hard && !force && ms === lastMs) return;
        force = false;
        lastMs = ms;
        try {
            engine.draw(song, ms, options, energy, reduced, cover, foliaTheme);
        } catch (error) {
            fail(error);
        }
    };

    const initialWidth = host.clientWidth || container.clientWidth;
    const initialHeight = host.clientHeight || container.clientHeight;
    resize(initialWidth, initialHeight);
    if (fontStack && engine) engine.setFont(fontStack);

    ensureCover();
    paint(true);

    const offFrame = ctx.onFrame((timestamp) => {
        if (disposed || failed || !engine || !visible) return;
        const power = Number(read(() => ctx.audio.getPower(), 0)) || 0;
        if (lastFrame) {
            const dt = Math.min(250, Math.max(0, timestamp - lastFrame));
            energy = Math.max(power, energy * Math.exp(-dt * 0.009));
        } else {
            energy = power;
        }
        lastFrame = timestamp;
        paint();
    });

    const offResize = ctx.onResize((size) => {
        if (disposed) return;
        resize(Number(size?.width) || host.clientWidth, Number(size?.height) || host.clientHeight);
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
        if (disposed || !engine || failed) return;
        engine.clear();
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

        const nextCaptionMode = captionModeOf(read(() => ctx.getDisplay(), null));
        if (nextCaptionMode !== captionMode) {
            captionMode = nextCaptionMode;
            song = toZiluxSong(ctx, staticIndex, captionMode);
            force = true;
            lastMs = Number.NaN;
        }

        const nextValues = settingsOf(ctx);
        const nextKey = settingsKeyOf(nextValues);
        if (nextKey !== settingsKey) {
            settingsKey = nextKey;
            values = nextValues;
            optionsInfo = optionsOf(values);
            options = optionsInfo.options;
            host.style.background = options.transparentBackground ? 'transparent' : '#0b0a1a';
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

        // 主题色与 wordColors 会随 Folia 主题/日夜切换；引擎按内容比较，不会每帧重建。
        foliaTheme = foliaThemeOf(ctx, options);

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
        host.remove();
    };
};

export default function activate(folium) {
    folium.registries.visualizers.register({
        id: 'candy-flight',
        label: labelOf('糖果飞行'),
        order: 470,
        // 背景层交给宿主：透明背景模式要露出 Folia 自己的背景；常规模式的整屏糖果天空会盖住它。
        hostLayers: { background: true, subtitles: false },
        settings: SETTINGS,
        settingsPanel: mountSettingsPanel,
        mount: (container, ctx) => mountCandy(folium, container, ctx),
    });
}
