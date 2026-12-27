// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 furry-maimai-fork
// mods/lizi-628-paperflash/client.mjs
// 「LIZI 628 纸页快闪」：LIZI 628「纸页快闪」形态的 Folium 搬运版。
// 原版 HTML 原样放在 stage.mjs；这里用 sandbox iframe 挂载它，把 Folia 的歌词时钟、
// 逐行歌词、音频频段和节拍喂给形态自己的 init / tick / beat / live 协议。
// 形态自己的黑底用 mix-blend-mode:screen 滤掉，叠在 Folia 的封面背景上。

import STAGE_HTML from './stage.mjs';

const DEFAULTS = {
    opacity: 1,
    accentColor: '#96a5ff',
};

const SETTINGS = [
    {
        key: 'opacity', type: 'number', min: 0.2, max: 1, step: 0.01, defaultValue: DEFAULTS.opacity,
        label: { 'zh-CN': '不透明度', 'zh-TW': '不透明度', en: 'Opacity', in: 'Opasitas', vi: 'Độ mờ' }, group: { 'zh-CN': '外观', 'zh-TW': '外觀', en: 'Appearance', in: 'Tampilan', vi: 'Giao diện' },
    },
    {
        key: 'accentColor', type: 'color', defaultValue: DEFAULTS.accentColor,
        label: { 'zh-CN': '强调色', 'zh-TW': '強調色', en: 'Accent color', in: 'Warna aksen', vi: 'Màu nhấn' },
        description: { 'zh-CN': '形态用自己的强调色画歌词和光效；改这个会重新注入一次 init。', 'zh-TW': '形態用自己的強調色畫歌詞和光效；改這個會重新注入一次 init。', en: 'The stage uses this accent for lyrics and glow; changing it re-sends init.', in: 'Stage memakai aksen ini untuk lirik dan cahaya; mengubahnya mengirim ulang init.', vi: 'Stage dùng màu nhấn này cho lời và ánh sáng; đổi sẽ gửi lại init.' },
        group: { 'zh-CN': '外观', 'zh-TW': '外觀', en: 'Appearance', in: 'Tampilan', vi: 'Giao diện' },
    },
];

const clamp = (value, min, max) => (value < min ? min : value > max ? max : value);

const hexToRgb = (hex) => {
    const value = /^#[0-9a-f]{6}$/i.test(String(hex)) ? String(hex).slice(1) : '96a5ff';
    return [parseInt(value.slice(0, 2), 16), parseInt(value.slice(2, 4), 16), parseInt(value.slice(4, 6), 16)];
};

const mountStage = (container, ctx) => {
    const settingsOf = () => ({ ...DEFAULTS, ...(ctx.getSettings() || {}) });
    let settings = settingsOf();

    const root = document.createElement('div');
    root.style.cssText = 'position:absolute;inset:0;overflow:hidden;pointer-events:none;';
    const frame = document.createElement('iframe');
    frame.setAttribute('sandbox', 'allow-scripts');
    frame.setAttribute('allow', 'autoplay');
    frame.setAttribute('scrolling', 'no');
    frame.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;border:0;display:block;background:transparent;';
    frame.style.mixBlendMode = 'screen';

    const KEYWORD_HOOK_SCRIPT = `<script>(function () {
        if (window.__foliaKeywordReady) return;
        window.__foliaKeywordReady = true;
        window.__foliaKw = null;
        window.addEventListener('message', function (event) {
            var data = event.data;
            if (!data || data.__c100 !== 1 || data.type !== 'kw') return;
            window.__foliaKw = data.payload || null;
        });
        var proto = window.CanvasRenderingContext2D && window.CanvasRenderingContext2D.prototype;
        if (!proto || typeof proto.fillText !== 'function') return;
        var original = proto.fillText;
        function colorAt(kw, offset) {
            for (var i = 0; i < kw.ranges.length; i++) {
                var range = kw.ranges[i];
                if (range.startOffset <= offset && range.endOffset > offset) return range.color;
            }
            return '';
        }
        proto.fillText = function (text, x, y, maxWidth) {
            var kw = window.__foliaKw;
            if (!kw || !kw.ranges || !kw.ranges.length || typeof text !== 'string' || !text) {
                return original.call(this, text, x, y, maxWidth);
            }
            var value = String(text);
            var saved = this.fillStyle;
            try {
                if (value === kw.text) {
                    var chars = Array.from(value);
                    var total = this.measureText(value).width;
                    var align = this.textAlign;
                    var cursor = align === 'center' ? x - total / 2 : (align === 'right' || align === 'end') ? x - total : x;
                    for (var i = 0; i < chars.length; i++) {
                        var color = colorAt(kw, i);
                        if (color) this.fillStyle = color;
                        original.call(this, chars[i], cursor, y);
                        cursor += this.measureText(chars[i]).width;
                    }
                    return;
                }
                if (Array.from(value).length === 1) {
                    var at = kw.text.indexOf(value);
                    var single = at >= 0 ? colorAt(kw, at) : '';
                    if (single) {
                        this.fillStyle = single;
                        original.call(this, text, x, y, maxWidth);
                        return;
                    }
                }
            } finally {
                this.fillStyle = saved;
            }
            return original.call(this, text, x, y, maxWidth);
        };
    })();<\/script>`;

    const colorRangesOf = (text) => {
        const wordColors = Array.isArray(ctx.getTheme().wordColors) ? ctx.getTheme().wordColors : [];
        if (!wordColors.length || !text) return [];
        try {
            return folium.lyrics.buildWordColorRanges(text, wordColors) || [];
        } catch {
            return [];
        }
    };

    const keywordPayloadOf = (line) => {
        const text = String(line && (line.fullText || line.text) || '');
        return { text, ranges: colorRangesOf(text) };
    };

    const html = STAGE_HTML.replace('</head>', KEYWORD_HOOK_SCRIPT + '<style>html,body{background:transparent!important}</style></head>');;
    frame.srcdoc = html;
    root.appendChild(frame);
    container.appendChild(root);

    let started = false;
    let lastAccent = settings.accentColor;
    let lastLive = 0;
    let bassAverage = 0.2;
    let lastBeatAt = 0;
    let beatIndex = 0;

    const send = (type, payload) => {
        try {
            frame.contentWindow?.postMessage({ __c100: 1, type, payload }, '*');
        } catch {
            // iframe 还没就绪。
        }
    };

    const linesOf = () => ctx.lines.map((line) => {
        const start = Number.isFinite(line.startTime) ? line.startTime : 0;
        const end = Number.isFinite(line.endTime) ? line.endTime : start + 3;
        const text = line.fullText || '';
        let chars = null;
        const words = Array.isArray(line.words) ? line.words : [];
        if (words.length > 0 && text) {
            const times = new Array(text.length).fill(null);
            let cursor = 0;
            for (const word of words) {
                const wordText = typeof word.text === 'string' ? word.text : '';
                if (!wordText) continue;
                let at = text.indexOf(wordText, cursor);
                if (at < 0) at = text.indexOf(wordText);
                if (at < 0) continue;
                const wordStart = Number.isFinite(word.startTime) ? word.startTime : start;
                const wordEnd = Number.isFinite(word.endTime) ? word.endTime : wordStart + 0.2;
                const span = Math.max(0.001, wordEnd - wordStart);
                for (let index = 0; index < wordText.length; index += 1) {
                    times[at + index] = wordStart + (span * index) / wordText.length;
                }
                cursor = at + wordText.length;
            }
            if (times.some((value) => value !== null)) {
                const ranges = colorRangesOf(text);
            chars = times.map((value, index) => {
                if (value === null) return null;
                let kc = '';
                for (const range of ranges) {
                    if (range.startOffset <= index && range.endOffset > index) { kc = range.color; break; }
                }
                return { t: value, kc };
            });
            }
        }
        return {
            t: start,
            dur: Math.max(0.4, end - start),
            text,
            chars,
        };
    });

    const initPayload = () => {
        const song = ctx.song || {};
        const lines = linesOf();
        const duration = Math.max(1, ctx.getDuration() || (lines.length > 0 ? lines[lines.length - 1].t + lines[lines.length - 1].dur + 4 : 40));
        return {
            song: {
                id: 'folia',
                name: song.title || 'Folia',
                artists: song.artist || '',
                album: song.album || '',
                cover: '',
            },
            accent: hexToRgb(settings.accentColor),
            duration,
            lines,
        };
    };

    const start = () => {
        if (started) return;
        started = true;
        send('init', initPayload());
    };

    frame.addEventListener('load', () => {
        setTimeout(start, 60);
    });
    const fallbackStart = setTimeout(start, 700);

    const onMessage = (event) => {
        if (event.source !== frame.contentWindow) return;
        const data = event.data;
        if (!data || data.__c100 !== 1) return;
        if (data.type === 'ready') start();
    };
    window.addEventListener('message', onMessage);

    root.style.isolation = 'auto';

    ctx.onFrame((timestamp) => {
        if (ctx.getDisplay().showText === false) {
            frame.style.visibility = 'hidden';
            return;
        }
        frame.style.visibility = 'visible';
        const seconds = ctx.lyricTime.get();
        try {
            const lyricIndex = ctx.getLineIndex();
            const currentLine = lyricIndex >= 0 ? ctx.lines[lyricIndex] : null;
            send('kw', currentLine ? keywordPayloadOf(currentLine) : null);
        } catch {}
        send('tick', { time: seconds, playing: !ctx.isPaused() });

        const bands = ctx.audio.getBands();
        const level = clamp((bands.bass + bands.lowMid + bands.mid + bands.vocal + bands.treble) / 5, 0, 1);
        if (timestamp - lastLive > 80) {
            lastLive = timestamp;
            send('live', {
                bpm: 120,
                playing: !ctx.isPaused(),
                level,
                bass: clamp(bands.bass, 0, 1),
                mid: clamp(bands.mid, 0, 1),
                treble: clamp(bands.treble, 0, 1),
            });
        }

        bassAverage = bassAverage * 0.94 + bands.bass * 0.06;
        if (bands.bass > Math.max(0.18, bassAverage * 1.22) && timestamp - lastBeatAt > 140) {
            lastBeatAt = timestamp;
            beatIndex += 1;
            send('beat', { index: beatIndex, level: clamp(bands.bass, 0, 1) });
        }

        const opacity = clamp(settings.opacity, 0.2, 1).toFixed(3);
        if (frame.style.opacity !== opacity) frame.style.opacity = opacity;
    });

    ctx.onChange(() => {
        const next = settingsOf();
        if (next.opacity !== settings.opacity) {
            settings = next;
            return;
        }
        if (next.accentColor !== lastAccent) {
            lastAccent = next.accentColor;
            settings = next;
            send('init', initPayload());
            return;
        }
        settings = next;
    });

    return () => {
        clearTimeout(fallbackStart);
        window.removeEventListener('message', onMessage);
        root.remove();
    };
};

export default function activate(folium) {
    folium.registries.visualizers.register({
        id: 'stage',
        label: { 'zh-CN': '纸页快闪', 'zh-TW': '紙頁快閃', en: 'Paper Flash', in: 'Kilat Kertas', vi: 'Chớp trang giấy' },
        order: 488,
        hostLayers: { background: true, subtitles: true },
        settings: SETTINGS,
        mount: (container, ctx) => mountStage(container, ctx),
    });
}
