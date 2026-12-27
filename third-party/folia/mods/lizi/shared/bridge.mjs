// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 furry-maimai-fork
// Shared Folium bridge for the LIZI visualizer ports. Each mod copies this file so it stays standalone.
// The upstream stage runs in a script-only sandbox; this bridge feeds timing/audio, exposes every native
// stage setting, and injects a small host layer for transparency, host fonts, theme colours and word colours.

const LOCALES = ['zh-CN', 'zh-TW', 'en', 'in', 'vi'];
const FALLBACK_THEME = {
    backgroundColor: '#10131c', primaryColor: '#f5f7ff', accentColor: '#96a5ff', secondaryColor: '#aab3cc',
    fontStyle: 'sans', fontFamily: undefined, fontFamilyStack: [], fontWeight: undefined,
    wordColors: [], animationIntensity: 'normal', isDaylight: false,
};

const read = (fn, fallback) => {
    try {
        const value = fn();
        return value === undefined || value === null ? fallback : value;
    } catch {
        return fallback;
    }
};
const clamp = (value, min, max) => (value < min ? min : value > max ? max : value);
const asColor = (value, fallback) => {
    const text = String(value ?? '').trim();
    if (/^#[0-9a-f]{6}$/i.test(text)) return text.toLowerCase();
    if (/^#[0-9a-f]{3}$/i.test(text)) return ('#' + text[1] + text[1] + text[2] + text[2] + text[3] + text[3]).toLowerCase();
    return fallback;
};
const hexToRgb = (value, fallback = [150, 165, 255]) => {
    const text = asColor(value, '');
    if (!text) return fallback.slice();
    return [parseInt(text.slice(1, 3), 16), parseInt(text.slice(3, 5), 16), parseInt(text.slice(5, 7), 16)];
};
const copyLabel = (label, fallback) => {
    const result = {};
    for (const locale of LOCALES) {
        const text = label && label[locale];
        if (typeof text === 'string' && text.trim()) result[locale] = text;
    }
    if (!result['zh-CN'] && typeof fallback === 'string' && fallback.trim()) result['zh-CN'] = fallback.trim();
    for (const locale of LOCALES) if (!result[locale]) result[locale] = result['zh-CN'] || result.en || fallback || '';
    return result;
};

/** Resolve the Folia theme to the values every stage needs. */
const themeOf = (folium, ctx, fallback) => {
    const source = read(() => ctx.getTheme(), null) || fallback;
    let fontStack = '';
    try { fontStack = String(folium.theme?.resolveFontStack?.(source) || ''); } catch { fontStack = ''; }
    if (!fontStack) {
        const names = Array.isArray(source.fontFamilyStack) ? source.fontFamilyStack.filter(Boolean) : [];
        if (names.length) fontStack = names.map((name) => (/[",]/.test(name) ? name : '"' + String(name).replace(/["\\]/g, '\\$&') + '"')).join(', ');
        else if (typeof source.fontFamily === 'string' && source.fontFamily.trim()) fontStack = '"' + source.fontFamily.replace(/["\\]/g, '\\$&') + '"';
    }
    if (!fontStack) fontStack = source.fontStyle === 'serif' ? 'Georgia, "Noto Serif SC", serif' : source.fontStyle === 'mono' ? 'ui-monospace, Consolas, monospace' : 'system-ui, "Noto Sans SC", sans-serif';
    return {
        backgroundColor: asColor(source.backgroundColor, FALLBACK_THEME.backgroundColor),
        primaryColor: asColor(source.primaryColor, FALLBACK_THEME.primaryColor),
        accentColor: asColor(source.accentColor, FALLBACK_THEME.accentColor),
        secondaryColor: asColor(source.secondaryColor, FALLBACK_THEME.secondaryColor),
        fontStyle: source.fontStyle === 'serif' || source.fontStyle === 'mono' ? source.fontStyle : 'sans',
        fontFamily: source.fontFamily,
        fontFamilyStack: Array.isArray(source.fontFamilyStack) ? source.fontFamilyStack : [],
        fontWeight: typeof source.fontWeight === 'number' ? source.fontWeight : undefined,
        fontStack,
        wordColors: Array.isArray(source.wordColors) ? source.wordColors.filter((entry) => entry && typeof entry.word === 'string' && typeof entry.color === 'string') : [],
        animationIntensity: source.animationIntensity === 'calm' || source.animationIntensity === 'chaotic' ? source.animationIntensity : 'normal',
        isDaylight: !!source.isDaylight,
    };
};
const themeKeyOf = (theme) => JSON.stringify([theme.backgroundColor, theme.primaryColor, theme.accentColor, theme.secondaryColor, theme.fontStack, theme.fontWeight, theme.wordColors, theme.isDaylight]);

/** Copy the host's already-loaded @font-face rules so a theme font registered by Folia is usable in srcdoc too. */
const hostFontFaces = (fontStack) => {
    const wanted = new Set();
    for (const part of String(fontStack).split(',')) {
        const name = part.trim().replace(/^['"]|['"]$/g, '').trim();
        if (name) wanted.add(name.toLowerCase());
    }
    if (!wanted.size || typeof document === 'undefined') return '';
    const rules = [];
    let sheets;
    try { sheets = Array.from(document.styleSheets || []); } catch { return ''; }
    for (const sheet of sheets) {
        let list;
        try { list = Array.from(sheet.cssRules || []); } catch { continue; }
        for (const rule of list) {
            if (!rule || rule.type !== 5 || !rule.style) continue; // CSSRule.FONT_FACE_RULE
            const family = String(rule.style.getPropertyValue('font-family') || rule.style.fontFamily || '').replace(/^['"]|['"]$/g, '').trim().toLowerCase();
            if (!family || (wanted.size && !wanted.has(family) && !Array.from(wanted).some((name) => family.includes(name)))) continue;
            try {
                const clone = rule.cssText.replace(/url\((["']?)([^)"']+)\1\)/g, (all, q, url) => {
                    if (/^(data:|https?:|blob:)/i.test(url)) return all;
                    try { return 'url("' + new URL(url, sheet.href || location.href).href + '")'; } catch { return all; }
                });
                rules.push(clone);
            } catch { /* ignore a malformed face */ }
        }
    }
    return rules.join('\n');
};

/** Uploaded Folia lyrics fonts live in document.fonts as FontFace objects, not in a CSSStyleSheet. The theme
 * carries only their generated family name, so read the cached font bytes once and hand them to the sandbox. */
const uploadedFontFamilyOf = (fontStack) => {
    for (const part of String(fontStack || '').split(',')) {
        const name = part.trim().replace(/^["']+|["']+$/g, '').trim();
        if (/^FoliaUploadedLyricsFont_/i.test(name)) return name;
    }
    return '';
};

const readUploadedHostFont = async (fontStack) => {
    const family = uploadedFontFamilyOf(fontStack);
    if (!family || typeof indexedDB === 'undefined' || typeof Blob === 'undefined') return null;
    let db = null;
    try {
        if (typeof indexedDB.databases === 'function') {
            const databases = await indexedDB.databases();
            if (!databases.some((entry) => entry.name === 'KineticPlayerDB')) return null;
        }
        db = await new Promise((resolve, reject) => {
            const request = indexedDB.open('KineticPlayerDB');
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
            request.onblocked = () => reject(new Error('font-cache-blocked'));
        });
        if (!db.objectStoreNames.contains('api_cache')) return null;
        const record = await new Promise((resolve, reject) => {
            const tx = db.transaction('api_cache', 'readonly');
            const request = tx.objectStore('api_cache').get('lyrics_uploaded_font');
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
        const data = record && record.data;
        const blob = data && data.blob;
        if (!(blob instanceof Blob)) return null;
        if (data.family && String(data.family).toLowerCase() !== family.toLowerCase()) return null;
        return { family: String(data.family || family), buffer: await blob.arrayBuffer() };
    } catch {
        return null;
    } finally {
        try { db?.close(); } catch { /* ignore */ }
    }
};

const coverDataCache = new Map();
const coverBlobToDataUrl = (blob) => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
});
const coverImageToDataUrl = (url, crossOrigin) => new Promise((resolve, reject) => {
    const img = new Image();
    if (crossOrigin) img.crossOrigin = 'anonymous';
    let settled = false;
    const timer = setTimeout(() => { if (!settled) { settled = true; reject(new Error('cover-timeout')); } }, 1800);
    img.onload = () => {
        if (settled) return;
        settled = true; clearTimeout(timer);
        try {
            const max = 384;
            const iw = img.naturalWidth || img.width || 1, ih = img.naturalHeight || img.height || 1;
            const k = Math.min(1, max / Math.max(iw, ih));
            const canvas = document.createElement('canvas');
            canvas.width = Math.max(1, Math.round(iw * k)); canvas.height = Math.max(1, Math.round(ih * k));
            const g = canvas.getContext('2d');
            if (!g) throw new Error('cover-canvas');
            g.drawImage(img, 0, 0, canvas.width, canvas.height);
            resolve(canvas.toDataURL('image/jpeg', 0.86));
        } catch (error) { reject(error); }
    };
    img.onerror = () => { if (!settled) { settled = true; clearTimeout(timer); reject(new Error('cover-image')); } };
    img.src = url;
});

/** Turn the host cover URL into a self-contained data URL a sandboxed stage can read, even when it is a
 * custom folia-cover: URL or a cross-origin CDN address. One small promise cache per page. */
const readCoverDataUrl = (url) => {
    const source = typeof url === 'string' ? url.trim() : '';
    if (!source) return Promise.resolve('');
    if (/^data:/i.test(source)) return Promise.resolve(source);
    if (coverDataCache.has(source)) return coverDataCache.get(source);
    const task = (async () => {
        try {
            const response = await fetch(source, { credentials: 'omit' });
            if (response && response.ok) {
                const blob = await response.blob();
                if (blob && blob.size > 0 && blob.size < 20 * 1024 * 1024) return await coverBlobToDataUrl(blob);
            }
        } catch { /* custom schemes and CORS fall through to an <img> readback */ }
        try { return await coverImageToDataUrl(source, true); } catch { /* try same-origin image readback */ }
        try { return await coverImageToDataUrl(source, false); } catch { return ''; }
    })();
    coverDataCache.set(source, task);
    if (coverDataCache.size > 6) { const first = coverDataCache.keys().next().value; coverDataCache.delete(first); }
    return task;
};

/**
 * Map a line's words (and their optional syllable timings) to per-character times. Folia's word.syllables
 * keeps the real timing of long-held syllables; averaging the whole word would reveal them far too early.
 */
const buildCharTimes = (text, words, lineStart) => {
    if (!text || !Array.isArray(words) || !words.length) return null;
    const times = new Array(text.length).fill(null);
    let cursor = 0;
    for (const word of words) {
        const wordText = typeof word?.text === 'string' ? word.text : '';
        if (!wordText) continue;
        let at = text.indexOf(wordText, cursor);
        if (at < 0) at = text.indexOf(wordText);
        if (at < 0) continue;
        const ws = Number.isFinite(word.startTime) ? word.startTime : lineStart;
        const we = Number.isFinite(word.endTime) ? word.endTime : ws + 0.2;
        const span = Math.max(0.001, we - ws);
        const fillFallback = (from) => {
            for (let k = from; k < wordText.length; k += 1) {
                if (times[at + k] === null) times[at + k] = ws + (span * k) / wordText.length;
            }
        };
        let nextSyllable = 0;
        let placedSyllables = false;
        if (Array.isArray(word.syllables)) {
            for (const syllable of word.syllables) {
                const syllableText = typeof syllable?.text === 'string' ? syllable.text : '';
                if (!syllableText) continue;
                let local = wordText.indexOf(syllableText, nextSyllable);
                if (local < 0) local = wordText.indexOf(syllableText);
                if (local < 0) continue;
                const ss = Number.isFinite(syllable.startTime) ? syllable.startTime : ws;
                const se = Number.isFinite(syllable.endTime) ? syllable.endTime : we;
                const syllableSpan = Math.max(0.001, se - ss);
                for (let k = 0; k < syllableText.length; k += 1) {
                    times[at + local + k] = ss + (syllableSpan * k) / syllableText.length;
                }
                nextSyllable = local + syllableText.length;
                placedSyllables = true;
                if (syllable.endsWithSpace && wordText[nextSyllable] === ' ') {
                    times[at + nextSyllable] = Math.max(ss, se);
                    nextSyllable += 1;
                }
            }
        }
        if (!placedSyllables || wordText) fillFallback(0);
        cursor = at + wordText.length;
    }
    return times.some((value) => value !== null) ? times : null;
};

/** Runs inside the stage iframe before any upstream script. It only uses standard browser APIs. */
function installStageHost(boot) {
    'use strict';
    const clamp = (value, min, max) => (value < min ? min : value > max ? max : value);
    const state = {
        theme: boot.theme || {},
        fontStack: String(boot.fontStack || ''),
        transparent: boot.transparent !== false,
        strip2d: boot.strip2d !== false,
        kw: null,
        kwSeq: 0,
        kwCursors: Object.create(null),
        patched2d: new Set(),
        patchedGL: new Set(),
    };
    window.__foliaHostState = state;

    const root = document.documentElement;
    const applyVars = () => {
        const t = state.theme || {};
        const vars = {
            '--folia-font': state.fontStack,
            '--folia-bg': t.backgroundColor || '#10131c',
            '--folia-primary': t.primaryColor || '#f5f7ff',
            '--folia-accent': t.accentColor || '#96a5ff',
            '--folia-secondary': t.secondaryColor || '#aab3cc',
            '--accent': t.accentColor || '#96a5ff',
        };
        for (const name of Object.keys(vars)) {
            if (vars[name]) root.style.setProperty(name, String(vars[name]));
        }
    };
    applyVars();

    const style = document.createElement('style');
    style.setAttribute('data-folia-host', '1');
    style.textContent = [
        'html,body{background:transparent!important;background-image:none!important}',
        'canvas{background:transparent!important}',
        'html,body,body *:not(svg):not(path):not(defs):not(clippath){font-family:var(--folia-font)!important}',
        '::highlight(folia-kw){font-weight:inherit}',
    ].join('\n');
    (document.head || document.documentElement).appendChild(style);
    if (boot.fontFaces) {
        const faceStyle = document.createElement('style');
        faceStyle.setAttribute('data-folia-font-faces', '1');
        faceStyle.textContent = boot.fontFaces;
        (document.head || document.documentElement).appendChild(faceStyle);
    }

    const parseHostFont = (value) => {
        const text = String(value || '');
        if (!state.fontStack || !text) return text;
        const match = /(\d*\.?\d+(?:px|pt|pc|em|rem|ex|ch|vw|vh|vmin|vmax|px)\b)/i.exec(text);
        if (!match) return text;
        let at = match.index + match[0].length;
        const tail = text.slice(at);
        if (/^\s*\//.test(tail)) {
            const slash = tail.indexOf('/');
            const after = tail.slice(slash + 1).match(/^\s*\S+/);
            if (after) at += slash + after[0].length;
        }
        return text.slice(0, at) + ' ' + state.fontStack;
    };

    const colorAt = (kw, offset) => {
        if (!kw || !Array.isArray(kw.ranges)) return '';
        for (let i = 0; i < kw.ranges.length; i += 1) {
            const range = kw.ranges[i];
            if (range.startOffset <= offset && range.endOffset > offset) return range.color || '';
        }
        return '';
    };
    const sameColor = (a, b) => String(a || '') === String(b || '');
    const callText = (original, ctx, prop, text, x, y, maxWidth) => {
        const kw = state.kw;
        if (!kw || !Array.isArray(kw.ranges) || !kw.ranges.length || typeof text !== 'string' || !text || !kw.text) {
            return original.call(ctx, text, x, y, maxWidth);
        }
        let start = -1;
        if (text === kw.text) start = 0;
        else {
            if (text.length === 1) {
                let cursor = state.kwCursors[text] || 0;
                let hit = kw.text.indexOf(text, cursor);
                if (hit < 0) hit = kw.text.indexOf(text);
                state.kwCursors[text] = hit < 0 ? 0 : hit + 1;
                start = hit;
            } else {
                start = kw.text.indexOf(text);
            }
        }
        if (start < 0) return original.call(ctx, text, x, y, maxWidth);
        let any = false;
        for (let i = 0; i < text.length; i += 1) {
            if (colorAt(kw, start + i)) { any = true; break; }
        }
        if (!any) return original.call(ctx, text, x, y, maxWidth);
        const align = ctx.textAlign;
        const total = ctx.measureText(text).width;
        const left = align === 'center' ? x - total / 2 : (align === 'right' || align === 'end') ? x - total : x;
        const saved = ctx[prop];
        try {
            let i = 0;
            while (i < text.length) {
                let j = i + (text.charCodeAt(i) >= 0xD800 && text.charCodeAt(i) <= 0xDBFF && i + 1 < text.length ? 2 : 1);
                const color = colorAt(kw, start + i);
                if (color) ctx[prop] = color;
                // Group adjacent code units with the same keyword colour. Kerning is nearly identical for one line;
                // prefix measurement keeps the start of every run at its exact original pen position.
                while (j < text.length) {
                    const next = j + (text.charCodeAt(j) >= 0xD800 && text.charCodeAt(j) <= 0xDBFF && j + 1 < text.length ? 2 : 1);
                    if (!sameColor(color, colorAt(kw, start + j))) break;
                    j = next;
                }
                const px = left + ctx.measureText(text.slice(0, i)).width;
                original.call(ctx, text.slice(i, j), px, y, maxWidth);
                i = j;
            }
        } finally {
            ctx[prop] = saved;
        }
    };

    const isFullCanvasRect = (ctx, x, y, w, h) => {
        const canvas = ctx.canvas;
        // Only the visible full-viewport stage canvas is a background surface. Sprite atlases, blur scratch
        // pads and other detached/offscreen canvases must keep their drawings intact.
        if (!(canvas instanceof HTMLCanvasElement) || !canvas.isConnected || !canvas.width || !canvas.height) return false;
        try {
            const rect = canvas.getBoundingClientRect();
            if (rect.width < window.innerWidth * 0.8 || rect.height < window.innerHeight * 0.8) return false;
            const cs = getComputedStyle(canvas);
            if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) return false;
        } catch { return false; }
        let a = 1, d = 1;
        try { const tr = ctx.getTransform ? ctx.getTransform() : null; if (tr) { a = Math.abs(tr.a) || 1; d = Math.abs(tr.d) || 1; } } catch { /* ignore */ }
        return Math.abs(w) * a >= canvas.width * 0.86 && Math.abs(h) * d >= canvas.height * 0.86;
    };

    const patch2d = (proto) => {
        if (!proto || state.patched2d.has(proto)) return;
        state.patched2d.add(proto);
        try {
            const fd = Object.getOwnPropertyDescriptor(proto, 'font');
            if (fd && fd.set && fd.get) {
                Object.defineProperty(proto, 'font', {
                    configurable: true,
                    enumerable: fd.enumerable,
                    get() { return fd.get.call(this); },
                    set(value) {
                        try { return fd.set.call(this, parseHostFont(value)); } catch { return fd.set.call(this, value); }
                    },
                });
            }
            const fill = proto.fillText;
            if (typeof fill === 'function') proto.fillText = function (text, x, y, maxWidth) {
                try { return callText(fill, this, 'fillStyle', text, x, y, maxWidth); } catch { return fill.call(this, text, x, y, maxWidth); }
            };
            const stroke = proto.strokeText;
            if (typeof stroke === 'function') proto.strokeText = function (text, x, y, maxWidth) {
                try { return callText(stroke, this, 'strokeStyle', text, x, y, maxWidth); } catch { return stroke.call(this, text, x, y, maxWidth); }
            };
            const rect = proto.fillRect;
            if (typeof rect === 'function') proto.fillRect = function (x, y, w, h) {
                if (state.transparent && state.strip2d && this.globalCompositeOperation === 'source-over') {
                    try {
                        if (isFullCanvasRect(this, x, y, w, h)) {
                            const style = this.fillStyle;
                            let a = 1;
                            if (typeof style === 'string') {
                                const rgba = /rgba?\(([^)]+)\)/i.exec(style);
                                const hex = /^#([0-9a-f]{8})$/i.exec(style);
                                if (rgba) { const p = rgba[1].split(/[\s,\/]+/).filter(Boolean); if (p.length >= 4) a = parseFloat(p[p.length - 1]); }
                                else if (hex) a = parseInt(hex[1].slice(6), 16) / 255;
                            }
                            const ga = Number(this.globalAlpha);
                            const alpha = clamp((Number.isFinite(a) ? a : 1) * (Number.isFinite(ga) ? ga : 1), 0, 1);
                            if (alpha >= 0.94) { this.clearRect(x, y, w, h); return; }
                            if (alpha > 0.015) {
                                // A translucent full-screen pass is a trail fade. In a transparent canvas it must erase
                                // old pixels (destination-out) rather than paint a dark sheet over Folia's background.
                                const oldAlpha = this.globalAlpha, oldStyle = this.fillStyle;
                                this.globalCompositeOperation = 'destination-out';
                                this.globalAlpha = alpha;
                                this.fillStyle = '#000';
                                rect.call(this, x, y, w, h);
                                this.globalAlpha = oldAlpha; this.fillStyle = oldStyle; this.globalCompositeOperation = 'source-over';
                                return;
                            }
                        }
                    } catch { /* ignore */ }
                }
                return rect.call(this, x, y, w, h);
            };
        } catch (e) { try { console.warn('[folia-host] 2d patch', e); } catch { /* ignore */ } }
    };
    patch2d(window.CanvasRenderingContext2D && window.CanvasRenderingContext2D.prototype);
    patch2d(window.OffscreenCanvasRenderingContext2D && window.OffscreenCanvasRenderingContext2D.prototype);

    const originalGetContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, attrs) {
        let next = attrs;
        if (typeof type === 'string' && /^(2d|webgl2?|experimental-webgl)$/.test(type)) {
            try { next = Object.assign({}, attrs || {}, { alpha: true }); } catch { next = attrs; }
        }
        const ctx = originalGetContext.call(this, type, next);
        if (ctx) {
            if (type === '2d' || type === '2d') {
                let proto = null; try { proto = Object.getPrototypeOf(ctx); } catch { /* ignore */ }
                patch2d(proto);
            }
            try { if (type !== '2d') patchGL(ctx); } catch { /* ignore */ }
        }
        return ctx;
    };

    function patchGL(ctx) {
        if (!ctx) return;
        const proto = Object.getPrototypeOf(ctx);
        if (!proto || !proto.clearColor || state.patchedGL.has(proto)) return;
        state.patchedGL.add(proto);
        try {
            const original = proto.clearColor;
            proto.clearColor = function (r, g, b, a) {
                return original.call(this, r, g, b, state.transparent ? 0 : a);
            };
        } catch { /* ignore */ }
    }

    // CSS Highlight API: DOM-based stages keep their own elements and text nodes; keyword colours are painted
    // without mutating their markup. Canvas stages take the fillText/strokeText path above.
    const highlights = new Map();
    const clearHighlights = () => {
        try {
            for (const name of highlights.keys()) window.CSS?.highlights?.delete?.(name);
        } catch { /* ignore */ }
        highlights.clear();
    };
    const applyDomHighlights = () => {
        if (!window.CSS || !window.CSS.highlights || typeof window.Highlight !== 'function') return;
        clearHighlights();
        try { for (const el of Array.from(document.querySelectorAll('style[data-folia-highlight]'))) el.remove(); } catch { /* ignore */ }
        const kw = state.kw;
        if (!kw || !kw.text || !Array.isArray(kw.ranges) || !kw.ranges.length || !document.body) return;
        const names = new Map();
        const nodes = [];
        try {
            const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
                acceptNode(node) {
                    if (!node || !node.nodeValue || !node.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
                    const p = node.parentElement;
                    if (!p || /^(SCRIPT|STYLE|TEXTAREA|NOSCRIPT)$/.test(p.tagName)) return NodeFilter.FILTER_REJECT;
                    return NodeFilter.FILTER_ACCEPT;
                },
            });
            while (walker.nextNode() && nodes.length < 600) nodes.push(walker.currentNode);
        } catch { return; }
        for (const node of nodes) {
            const value = node.nodeValue || '';
            let at = -1;
            if (value === kw.text) at = 0; else at = value.indexOf(kw.text);
            if (at < 0) {
                // A DOM stage may show the line in fragments (one word/character per span). A keyword token is
                // still safe to find in its own text node.
                const trimmed = value.trim();
                if (!trimmed || trimmed.length > 80) continue;
                at = kw.text.indexOf(trimmed);
                if (at < 0) continue;
            }
            for (let i = 0; i < value.length; i += 1) {
                const color = colorAt(kw, at + i);
                if (!color) continue;
                let j = i + 1;
                while (j < value.length && sameColor(color, colorAt(kw, at + j))) j += 1;
                try {
                    const range = new Range();
                    range.setStart(node, i); range.setEnd(node, j);
                    let name = names.get(color);
                    if (!name) {
                        const id = 'folia-kw-' + (highlights.size + 1);
                        name = 'folia-kw-' + (names.size + 1);
                        names.set(color, name); highlights.set(name, true);
                        const css = document.createElement('style');
                        css.setAttribute('data-folia-highlight', name);
                        css.textContent = '::highlight(' + name + '){color:' + color + '!important}';
                        (document.head || document.documentElement).appendChild(css);
                    }
                    let hl = highlights.get(name);
                    if (!(hl instanceof Highlight)) { hl = new Highlight(); highlights.set(name, hl); CSS.highlights.set(name, hl); }
                    hl.add(range);
                } catch { /* ignore invalid range */ }
                i = j - 1;
            }
        }
    };

    // Remove viewport-sized opaque CSS layers (gradients/vignettes/body paints). The actual stage art, its
    // canvases and any element containing text stay in place. This is a fallback for DOM stages; canvas and
    // WebGL stages are handled by the context hooks/alpha.
    const stripDomBackgrounds = () => {
        if (!state.transparent || !document.body) return;
        try {
            const vw = innerWidth || 1, vh = innerHeight || 1;
            const els = Array.from(document.body.querySelectorAll('*')).slice(0, 1200);
            for (const el of els) {
                if (!el || /^(CANVAS|IMG|VIDEO|SCRIPT|STYLE|LINK|SVG|svg|path|TEXTAREA|INPUT)$/.test(el.tagName)) continue;
                const rect = el.getBoundingClientRect();
                if (rect.width < vw * 0.88 || rect.height < vh * 0.88) continue;
                if (el.childElementCount > 6) continue;
                const cs = getComputedStyle(el);
                const hasBg = (cs.backgroundColor && cs.backgroundColor !== 'rgba(0, 0, 0, 0)' && cs.backgroundColor !== 'transparent') || (cs.backgroundImage && cs.backgroundImage !== 'none');
                if (!hasBg) continue;
                let hasText = false;
                for (const child of el.childNodes) if (child.nodeType === 3 && child.nodeValue && child.nodeValue.trim()) { hasText = true; break; }
                if (hasText) continue;
                el.style.setProperty('background', 'transparent', 'important');
                el.style.setProperty('background-image', 'none', 'important');
            }
        } catch { /* ignore */ }
    };

    window.addEventListener('message', (event) => {
        const data = event.data;
        if (!data || typeof data !== 'object') return;
        if (data.__foliaHost === true) {
            if (data.type === 'theme') {
                state.theme = data.theme || state.theme;
                state.fontStack = String(data.fontStack || state.fontStack || '');
                state.transparent = data.transparent !== false;
                applyVars();
                stripDomBackgrounds();
            } else if (data.type === 'font' && data.font && data.font.buffer && typeof FontFace === 'function') {
                const family = String(data.font.family || '');
                Promise.resolve().then(async () => {
                    try {
                        const face = new FontFace(family, data.font.buffer);
                        await face.load();
                        document.fonts.add(face);
                    } catch { /* fall through to the host font stack */ }
                    try { parent.postMessage({ __foliaFontDone: true, family }, '*'); } catch { /* ignore */ }
                });
            }
            return;
        }
        if (data.__c100 !== 1 || data.type !== 'kw') return;
        state.kw = data.payload || null;
        state.kwCursors = Object.create(null);
        state.kwSeq += 1;
        if (document.readyState !== 'loading') applyDomHighlights(); else setTimeout(applyDomHighlights, 0);
    }, true);

    // LIZI's host-wide shake switch: the original host writes this global before forwarding a setting.
    window.addEventListener('message', (event) => {
        const d = event.data;
        if (!d || d.__c100 !== 1 || d.type !== 'setting' || !d.payload) return;
        if (d.payload.key === 'shake') window.__liziShake = d.payload.value !== false;
    }, true);

    const bootDom = () => {
        stripDomBackgrounds();
        try { state.kwCursors = Object.create(null); applyDomHighlights(); } catch { /* ignore */ }
        setTimeout(stripDomBackgrounds, 350);
        setTimeout(stripDomBackgrounds, 1400);
        setTimeout(stripDomBackgrounds, 3500);
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bootDom, { once: true }); else bootDom();
    // DOM stages rebuild their word spans on nearly every frame; keep the Highlight ranges on the live nodes.
    const hlRefresh = setInterval(() => {
        if (!state.kw || !state.kw.ranges || !state.kw.ranges.length || document.visibilityState === 'hidden') return;
        try { applyDomHighlights(); } catch { /* ignore */ }
    }, 300);
    window.addEventListener('pagehide', () => clearInterval(hlRefresh), { once: true });
    window.addEventListener('click', () => setTimeout(stripDomBackgrounds, 0), true);
    window.addEventListener('resize', () => setTimeout(stripDomBackgrounds, 80));
}

const PRELUDE_SOURCE = (boot) => '(' + installStageHost.toString() + ')(' + JSON.stringify(boot) + ');';

const settingsValue = (ctx) => {
    const value = read(() => ctx.getSettings(), null);
    return value && typeof value === 'object' ? value : {};
};

/** Register one stage as a Folium visualizer. config: { id, label, order, settings, stageKeys, blendMode } */
export const registerLiziStage = (folium, config) => {
    const isBackground = config.kind === 'background';
    const registry = isBackground ? folium.registries.backgrounds : folium.registries.visualizers;
    const upstreamKeys = new Set(config.stageKeys || []);
    const FIELD_FALLBACK = { 'zh-CN': '舞台设置', en: 'Stage setting' };
    // The bridge owns these three keys and never forwards them as upstream settings.
    const bridgeKeys = new Set(['opacity', 'transparentBg', 'accentColor', 'followTheme']);
    const schema = (config.settings || [])
        .filter((field) => field && typeof field.key === 'string')
        .map((field) => ({ ...field, label: copyLabel(field.label, field.key), ...(field.description ? { description: copyLabel(field.description, field.key) } : {}), ...(field.group ? { group: copyLabel(field.group, '') } : {}) }));
    const stageSettings = schema.filter((field) => upstreamKeys.has(field.key) && !bridgeKeys.has(field.key));
    for (const field of stageSettings) {
        if (field.type === 'number') {
            const min = Number.isFinite(field.min) ? field.min : 0;
            const max = Number.isFinite(field.max) ? field.max : Math.max(1, Number(field.defaultValue) || 1);
            field.min = min; field.max = max;
            field.defaultValue = clamp(Number.isFinite(field.defaultValue) ? field.defaultValue : min, min, max);
            field.step = Number.isFinite(field.step) && field.step > 0 ? field.step : (Number.isInteger(min) && Number.isInteger(max) ? 1 : 0.01);
        }
        if (field.type === 'color') field.defaultValue = asColor(field.defaultValue, '#96a5ff');
    }
    const allSettings = [
        ...schema.filter((field) => bridgeKeys.has(field.key)),
        ...stageSettings,
    ];

    const definition = {
        id: config.id || 'stage',
        label: copyLabel(config.label, config.label?.['zh-CN'] || 'LIZI'),
        order: Number.isFinite(config.order) ? config.order : 520,
        ...(isBackground ? {} : { hostLayers: { background: true, subtitles: false } }),
        settings: allSettings,
        mount: (container, ctx) => {
            let disposed = false;
            const state = { started: false, theme: null, settings: null, themeKey: '', accentRgb: [150, 165, 255], lastLive: 0, bassAverage: 0.2, lastBeatAt: 0, beatIndex: 0, lastKwKey: '' };
            const host = document.createElement('div');
            host.style.cssText = 'position:absolute;inset:0;overflow:hidden;background:transparent;pointer-events:none;';
            const frame = document.createElement('iframe');
            frame.setAttribute('sandbox', 'allow-scripts');
            frame.setAttribute('allow', 'autoplay');
            frame.setAttribute('scrolling', 'no');
            frame.setAttribute('title', String(config.label?.['zh-CN'] || config.label?.en || 'LIZI stage'));
            frame.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;border:0;display:block;background:transparent;';

            const normalized = (values) => {
                const out = { ...values };
                for (const field of stageSettings) {
                    if (field.type === 'color') out[field.key] = asColor(out[field.key], field.defaultValue || '#96a5ff');
                    if (field.type === 'number' && (typeof out[field.key] !== 'number' || !Number.isFinite(out[field.key]))) out[field.key] = field.defaultValue;
                }
                return out;
            };
            const recompute = () => {
                const values = normalized(settingsValue(ctx));
                const theme = themeOf(folium, ctx, FALLBACK_THEME);
                const accent = asColor(values.followTheme === false ? values.accentColor : theme.accentColor, theme.accentColor) || theme.accentColor;
                return { values, theme, accentRgb: hexToRgb(accent) };
            };
            const initial = recompute();
            state.settings = initial.values;
            state.theme = initial.theme;
            state.themeKey = themeKeyOf(initial.theme);
            state.accentRgb = initial.accentRgb;
            state.coverData = '';
            let coverDataResolved = config.coverData !== true;

            const fontFaces = read(() => hostFontFaces(initial.theme.fontStack), '');
            const boot = {
                theme: {
                    backgroundColor: initial.theme.backgroundColor, primaryColor: initial.theme.primaryColor,
                    accentColor: initial.accentRgb ? '#' + initial.accentRgb.map((n) => n.toString(16).padStart(2, '0')).join('') : initial.theme.accentColor,
                    secondaryColor: initial.theme.secondaryColor, isDaylight: initial.theme.isDaylight,
                },
                fontStack: initial.theme.fontStack,
                fontFaces,
                transparent: initial.values.transparentBg !== false,
                strip2d: config.strip2d !== false,
            };
            const script = PRELUDE_SOURCE(boot);
            const styleBlock = '';
            let html = String(config.html || '');
            if (/<head[^>]*>/i.test(html)) html = html.replace(/<head[^>]*>/i, (m) => m + '<script>' + script.replace(/<\/script/gi, '<\\/script') + '</script>' + styleBlock);
            else html = '<script>' + script.replace(/<\/script/gi, '<\\/script') + '</script>' + html;
            frame.srcdoc = html;
            host.appendChild(frame);
            container.appendChild(host);

            const send = (type, payload) => {
                try { frame.contentWindow?.postMessage({ __c100: 1, type, payload }, '*'); } catch { /* iframe not ready */ }
            };
            const hostTheme = () => {
                try {
                    frame.contentWindow?.postMessage({
                        __foliaHost: true, type: 'theme', fontStack: state.theme.fontStack,
                        theme: { backgroundColor: state.theme.backgroundColor, primaryColor: state.theme.primaryColor, accentColor: state.accentRgb ? '#' + state.accentRgb.map((n) => n.toString(16).padStart(2, '0')).join('') : state.theme.accentColor, secondaryColor: state.theme.secondaryColor, isDaylight: state.theme.isDaylight },
                        transparent: state.settings.transparentBg !== false,
                    }, '*');
                } catch { /* ignore */ }
            };
            const paintHost = () => {
                const opacity = clamp(Number(state.settings.opacity ?? 1), 0, 1).toFixed(3);
                if (frame.style.opacity !== opacity) frame.style.opacity = opacity;
                const transparent = state.settings.transparentBg !== false;
                const blend = transparent ? (config.blendMode || 'screen') : 'normal';
                if (frame.style.mixBlendMode !== blend) frame.style.mixBlendMode = blend;
                host.style.visibility = !isBackground && ctx.getDisplay().showText === false ? 'hidden' : 'visible';
            };
            paintHost();

            const colorRangesOf = (text) => {
                const wordColors = Array.isArray(state.theme.wordColors) ? state.theme.wordColors : [];
                if (!wordColors.length || !text) return [];
                try { return folium.lyrics.buildWordColorRanges(text, wordColors) || []; } catch { return []; }
            };
            const linesOf = () => {
                const lines = !isBackground && Array.isArray(ctx.lines) ? ctx.lines : [];
                return lines.map((line) => {
                    const start = Number.isFinite(line?.startTime) ? Number(line.startTime) : 0;
                    const end = Number.isFinite(line?.endTime) ? Number(line.endTime) : start + 3;
                    const text = String(line?.fullText ?? line?.text ?? '');
                    const ranges = colorRangesOf(text);
                    let chars = null;
                    const words = Array.isArray(line?.words) ? line.words : [];
                    if (text && words.length) {
                        const times = buildCharTimes(text, words, start);
                        if (times) chars = times.map((value, index) => value === null ? null : { c: text[index], t: value });
                    }
                    if (chars && ranges.length) {
                        chars = chars.map((entry, index) => {
                            if (!entry) return entry;
                            const range = ranges.find((r) => r.startOffset <= index && r.endOffset > index);
                            return range ? { ...entry, kc: range.color } : entry;
                        });
                    }
                    return { t: start, dur: Math.max(0.4, end - start), text, chars: chars || null };
                });
            };
            const songOf = () => {
                const song = (!isBackground && ctx.song) || config.backgroundSong || {};
                let cover = read(() => ctx.getCoverUrl(), '') || '';
                return {
                    id: String(song.id ?? 'folia'), name: String(song.title ?? 'Folia'), title: String(song.title ?? 'Folia'),
                    artists: String(song.artist ?? ''), artist: String(song.artist ?? ''), album: String(song.album ?? ''), cover: String(cover), coverData: String(state.coverData || ''),
                };
            };
            const initPayload = () => {
                const song = songOf();
                const lines = linesOf();
                const duration = Math.max(1, Number(isBackground ? 0 : ctx.getDuration?.() || 0) || Number(config.backgroundDuration || 0) || (lines.length ? lines[lines.length - 1].t + lines[lines.length - 1].dur + 4 : 40));
                return { song, accent: state.accentRgb.slice(), duration, lines };
            };
            const sendOneSetting = (key, value) => send('setting', { key, value });
            const pushSettings = (previous) => {
                for (const field of stageSettings) {
                    const key = field.key;
                    const value = state.settings[key];
                    if (previous && previous[key] === value) continue;
                    sendOneSetting(key, value);
                }
            };
            const start = () => {
                if (state.started || disposed) return;
                state.started = true;
                hostTheme();
                pushSettings(null);
                const shake = state.settings.shake;
                if (shake !== undefined) sendOneSetting('shake', shake !== false);
                send('init', initPayload());
                updateKeyword();
            };
            let pageLoaded = false;
            let fontsToSend = [];
            let fontsSent = false;
            let fontAckPending = 0;
            let fontsReadyToStart = !uploadedFontFamilyOf(initial.theme.fontStack);
            let currentUploadedFamily = uploadedFontFamilyOf(initial.theme.fontStack);
            const maybeStart = () => {
                if (disposed || state.started) return;
                if (!pageLoaded || !fontsReadyToStart || fontAckPending > 0 || !coverDataResolved) return;
                start();
            };
            if (config.coverData === true) {
                const coverSource = read(() => ctx.getCoverUrl(), '') || '';
                const coverTask = coverSource ? readCoverDataUrl(coverSource) : Promise.resolve('');
                Promise.race([coverTask, new Promise((resolve) => setTimeout(() => resolve(''), 1900))]).then((data) => {
                    if (disposed) return;
                    state.coverData = typeof data === 'string' ? data : '';
                    coverDataResolved = true;
                    maybeStart();
                }).catch(() => { if (!disposed) { coverDataResolved = true; maybeStart(); } });
            }
            const sendUploadedFonts = () => {
                if (!pageLoaded) return;
                if (fontsSent || !fontsToSend.length) { if (!fontsToSend.length) maybeStart(); return; }
                fontsSent = true;
                let acked = 0;
                for (const font of fontsToSend) {
                    try {
                        frame.contentWindow.postMessage({ __foliaHost: true, type: 'font', font }, '*', [font.buffer]);
                        acked += 1;
                    } catch { /* keep the CSS host font stack fallback */ }
                }
                fontAckPending = acked;
                if (!acked) { fontsReadyToStart = true; maybeStart(); return; }
                // If the sandbox cannot acknowledge, do not freeze the stage forever.
                setTimeout(() => {
                    if (disposed || fontAckPending === 0) return;
                    fontAckPending = 0;
                    fontsReadyToStart = true;
                    const wasStarted = state.started;
                    maybeStart();
                    if (wasStarted) send('init', initPayload());
                }, 1800);
            };
            const onMessage = (event) => {
                if (event.source !== frame.contentWindow) return;
                const data = event.data;
                if (!data) return;
                if (data.__foliaFontDone === true) {
                    if (fontAckPending > 0) fontAckPending -= 1;
                    if (fontAckPending === 0) {
                        fontsReadyToStart = true;
                        const wasStarted = state.started;
                        maybeStart();
                        if (wasStarted) send('init', initPayload());
                    }
                    return;
                }
                if (data.__c100 !== 1) return;
                if (data.type === 'ready') { pageLoaded = true; sendUploadedFonts(); maybeStart(); }
            };
            window.addEventListener('message', onMessage);
            frame.addEventListener('load', () => { pageLoaded = true; sendUploadedFonts(); maybeStart(); });
            const fallbackStart = setTimeout(() => { pageLoaded = true; sendUploadedFonts(); maybeStart(); }, 900);
            if (uploadedFontFamilyOf(initial.theme.fontStack)) {
                const fontRead = readUploadedHostFont(initial.theme.fontStack);
                Promise.race([fontRead, new Promise((resolve) => setTimeout(() => resolve(null), 1600))]).then((font) => {
                    if (disposed) return;
                    fontsToSend = font ? [font] : [];
                    fontsReadyToStart = !fontsToSend.length;
                    if (fontsToSend.length) sendUploadedFonts(); else maybeStart();
                }).catch(() => { if (!disposed) { fontsReadyToStart = true; maybeStart(); } });
            }

            let currentKwKey = '';
            const updateKeyword = () => {
                if (isBackground || !state.started) return;
                try {
                    const idx = typeof ctx.getLineIndex === 'function' ? ctx.getLineIndex() : -1;
                    const line = idx >= 0 && Array.isArray(ctx.lines) ? ctx.lines[idx] : null;
                    const text = line ? String(line.fullText ?? line.text ?? '') : '';
                    const key = text + '\u0001' + state.themeKey;
                    if (key === currentKwKey) return;
                    currentKwKey = key;
                    send('kw', { text, ranges: colorRangesOf(text) });
                } catch { /* no active line */ }
            };

            let backgroundTime = 0, lastBackgroundFrame = 0;
            ctx.onFrame((timestamp) => {
                if (disposed) return;
                paintHost();
                let seconds;
                if (isBackground) {
                    if (lastBackgroundFrame > 0 && !ctx.isPaused()) backgroundTime += Math.min(0.1, Math.max(0, (timestamp - lastBackgroundFrame) / 1000));
                    lastBackgroundFrame = timestamp;
                    seconds = ctx.staticMode ? Math.min(8, backgroundTime + 4) : backgroundTime;
                } else {
                    if (ctx.getDisplay().showText === false) return;
                    seconds = ctx.lyricTime.get();
                }
                send('tick', { time: seconds, playing: !ctx.isPaused() });
                if (!isBackground) updateKeyword();
                const bands = ctx.audio.getBands();
                const level = clamp((bands.bass + bands.lowMid + bands.mid + bands.vocal + bands.treble) / 5, 0, 1);
                if (timestamp - state.lastLive > 33) {
                    state.lastLive = timestamp;
                    let spectrum = null;
                    try {
                        const raw = typeof ctx.audio.getSpectrum === 'function' ? ctx.audio.getSpectrum() : null;
                        if (raw && raw.length) spectrum = Array.from(raw, (value) => Number(value) || 0);
                    } catch { /* no raw spectrum on this host: stages keep their band-based animation */ }
                    send('live', {
                        bpm: 120, playing: !ctx.isPaused(), level,
                        bass: clamp(bands.bass, 0, 1), mid: clamp(bands.mid, 0, 1), treble: clamp(bands.treble, 0, 1),
                        spectrum,
                    });
                }
                state.bassAverage = state.bassAverage * 0.94 + bands.bass * 0.06;
                if (bands.bass > Math.max(0.18, state.bassAverage * 1.22) && timestamp - state.lastBeatAt > 140) {
                    state.lastBeatAt = timestamp;
                    state.beatIndex += 1;
                    const liveLevel = state.settings.shake === false ? 0 : clamp(bands.bass, 0, 1);
                    send('beat', { index: state.beatIndex, level: liveLevel });
                    send('kick', { level: liveLevel, energy: clamp(level, 0, 1), bpm: 120 });
                }
            });

            ctx.onChange(() => {
                if (disposed) return;
                const next = recompute();
                const prev = state.settings;
                const prevTheme = state.theme;
                const themeChanged = themeKeyOf(next.theme) !== state.themeKey;
                const accentChanged = next.accentRgb.join(',') !== state.accentRgb.join(',');
                state.settings = next.values;
                state.theme = next.theme;
                state.accentRgb = next.accentRgb;
                state.themeKey = themeKeyOf(next.theme);
                paintHost();
                if (themeChanged || accentChanged || prev.transparentBg !== next.values.transparentBg) {
                    hostTheme();
                    if (state.started && (themeChanged || accentChanged)) send('init', initPayload());
                }
                const nextUploadedFamily = uploadedFontFamilyOf(state.theme.fontStack);
                if (themeChanged && nextUploadedFamily !== currentUploadedFamily) {
                    currentUploadedFamily = nextUploadedFamily;
                    if (nextUploadedFamily && pageLoaded) {
                        const wantedFamily = nextUploadedFamily;
                        const stackForLoad = state.theme.fontStack;
                        readUploadedHostFont(stackForLoad).then((font) => {
                            if (disposed || !font || currentUploadedFamily !== wantedFamily) return;
                            fontAckPending += 1;
                            try {
                                frame.contentWindow?.postMessage({ __foliaHost: true, type: 'font', font }, '*', [font.buffer]);
                            } catch { fontAckPending = Math.max(0, fontAckPending - 1); }
                        }).catch(() => { /* keep the fallback font stack */ });
                    }
                }
                pushSettings(prev);
                if (prev.shake !== next.values.shake && next.values.shake !== undefined) sendOneSetting('shake', next.values.shake !== false);
            });

            return () => {
                disposed = true;
                clearTimeout(fallbackStart);
                window.removeEventListener('message', onMessage);
                host.remove();
            };
        },
    };
    registry.register(definition);
};

export { LOCALES, FALLBACK_THEME, themeOf, themeKeyOf, hostFontFaces, copyLabel, uploadedFontFamilyOf, readUploadedHostFont, buildCharTimes };