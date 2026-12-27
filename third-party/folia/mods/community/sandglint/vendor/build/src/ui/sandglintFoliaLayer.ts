/**
 * Folia 透明模式的歌词层（Canvas2D，透明底）。
 *
 * 上游 Sandglint 的 WebGL 管线最后一步把画面合成成 `alpha = 1` 的整屏底色；把
 * fluid/flakes 缓冲整屏透明化需要重写多 pass 合成，收益不大且会丢掉可读性。
 * Folia 因此在「透明背景」打开时隐藏 WebGL 舞台，改用这一层只画歌词：
 *  - 复用上游 compileScore 的 cue/token 时间与 keywordRanges 拆分（逐字入场、整句、
 *    逐词停留、整句/逐词融化、关键词色都沿用同一份分镜）；
 *  - 字体只走 lyricFontStack（宿主栈优先，空时才用 font 参数对应的上游后备字族）；
 *  - 画布每个空闲像素 alpha=0，Folia 自己的背景完整可见；文字带深色描边和阴影，
 *    在浅色、彩色、深色宿主背景上都可读；另外绘制一簇带流动方向的闪粉光点。
 *  - 3D 相机、流体颜料、胶片颗粒、景深等 WebGL 专属画面不在透明层里（README 说明）。
 */
import { compileScore } from './sandglint/score';
import { colors, type Settings } from './sandglint/settings';
import type { CoverColors } from './coverColors';
import { lyricFontStack } from './lyricFont';

type Cues = ReturnType<typeof compileScore>;
type Cue = Cues[number];
type Token = Cue['tokens'][number];
type Rgb = [number, number, number];

const CELL = 96;
const FALLBACK = [
  '"Segoe UI Variable Display","Zilux2 Sans SC","PingFang SC","Microsoft YaHei UI","Noto Sans CJK SC",sans-serif',
  '"Songti SC",SimSun,serif',
  '"Arial Rounded MT Bold","YouYuan",sans-serif',
  'KaiTi,"Kaiti SC",serif',
];

const clamp = (value: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, value));
const easeOutCubic = (p: number) => 1 - Math.pow(1 - p, 3);
const easeOutBack = (p: number, overshoot: number) => {
  const c = Math.max(0, overshoot);
  return 1 + (c + 1) * Math.pow(p - 1, 3) + c * Math.pow(p - 1, 2);
};
const TAU = Math.PI * 2;

function hash01(n: number): number {
  let x = (Math.imul(n | 0, 0x9e3779b1) ^ 0x85ebca6b) >>> 0;
  x ^= x >>> 13;
  x = Math.imul(x, 0xc2b2ae35) >>> 0;
  x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}

function hexToRgb(value: string): Rgb | null {
  let hex = String(value ?? '').replace('#', '');
  if (hex.length === 3) hex = hex.split('').map((ch) => ch + ch).join('');
  if (!/^[0-9a-f]{6}$/i.test(hex)) return null;
  const n = parseInt(hex, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function mix(a: Rgb, b: Rgb, t: number): Rgb {
  const k = clamp(t, 0, 1);
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
}

function css(rgb: Rgb, alpha = 1): string {
  return `rgba(${Math.round(clamp(rgb[0], 0, 255))},${Math.round(clamp(rgb[1], 0, 255))},${Math.round(clamp(rgb[2], 0, 255))},${alpha})`;
}

function applyLight(rgb: Rgb, light: number): Rgb {
  const gain = clamp(light / 90, 0.4, 1.5);
  return gain >= 1 ? mix(rgb, [255, 255, 255], (gain - 1) * 0.55) : [rgb[0] * gain, rgb[1] * gain, rgb[2] * gain];
}

type Placement = {
  token: Token;
  index: number;
  left: number;
  baseline: number;
  size: number;
  widthUnits: number;
  charWidths: number[];
  row: number;
};
type CueLayout = { placements: Placement[]; pivotX: number; pivotY: number; fontStack: string };
type Transform = { dx: number; dy: number; sx: number; sy: number; rot: number };

export interface TransparentFrame {
  ms: number;
  cues: Cues;
  settings: Settings;
  cover: CoverColors | null;
  fontStack: string;
}

export function createSandglintFoliaLayer() {
  const canvas = document.createElement('canvas');
  canvas.className = 'sg-folia-transparent';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:none;pointer-events:none;';
  const ctx = canvas.getContext('2d', { alpha: true });
  let cssWidth = 0;
  let cssHeight = 0;
  let cache: Map<Cue, CueLayout> = new Map();
  let cacheKey = '';
  let lastMeta = '';
  let lastFontMeta = '';

  function invalidate() {
    cache = new Map();
    cacheKey = '';
  }

  function ensureSize(width: number, height: number, dpr: number) {
    const ratio = Math.min(Math.max(1, dpr || 1), 2, Math.sqrt(3600000 / Math.max(1, width * height)));
    const w = Math.max(2, Math.round(width * ratio));
    const h = Math.max(2, Math.round(height * ratio));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    cssWidth = width;
    cssHeight = height;
  }

  function layoutOf(cue: Cue, aspect: number, s: Settings, fontStackCss: string): CueLayout {
    const cached = cache.get(cue);
    if (cached) return cached;
    if (!ctx) {
      return { placements: [], pivotX: 0, pivotY: 0, fontStack: fontStackCss };
    }
    const tokens = cue.tokens;
    ctx.letterSpacing = s.tracking * 0.69 + 'px';
    ctx.font = s.weight + ' 69px ' + fontStackCss;
    const widths = tokens.map((token) => Math.min(10, ctx.measureText(token.text).width / CELL));
    const gap = (i: number) => (tokens[i].gap ? 0.215 : 0.012) * s.spacing * 0.01;
    const length = (a: number, b: number) => {
      let sum = 0;
      for (let i = a; i < b; i++) sum += widths[i] + (i === a ? 0 : gap(i));
      return sum;
    };
    const maxWidth = s.width * 0.02 * aspect;
    const desired = s.size * 0.0036;
    let split = tokens.length;
    if (length(0, split) * desired > maxWidth) {
      let best = Infinity;
      for (let i = 1; i < tokens.length; i++) {
        const cost = Math.max(length(0, i), length(i, tokens.length));
        if (cost < best) {
          best = cost;
          split = i;
        }
      }
    }
    const top = length(0, split);
    const bottom = length(split, tokens.length);
    const size = Math.min(
      desired,
      1.42 / (0.8 + (bottom ? s.rows * 0.01 : 0)),
      maxWidth / Math.max(top, bottom, 0.1),
    );
    const row = s.rows * 0.01 * size;
    const boxH = (bottom ? row : 0) + size * 0.8;
    const xSlot = [0, -1, 1, 0, 1, -1, 1, -1, 0][cue.index % 9];
    const ySlot = [0.22, -0.45, 0.68, -0.3, 0.32, 0.78, -0.55, 0.2, 0.76][cue.index % 9];
    const x = [xSlot, 0, -1, 1][s.placement] * Math.max(0, aspect * 0.89 - size * Math.max(top, bottom) * 0.5);
    const limit = 0.87 - boxH * 0.5;
    const y = Math.max(
      -limit,
      Math.min(limit, 1 - s.height * 0.02 + (s.placement === 0 ? ySlot * Math.max(0.12, 0.68 - boxH * 0.5) : 0)),
    );
    let left = x - 0.5 * top * size;
    let baseline = y + (bottom ? 0.5 * row : 0) - 0.28 * size;
    const placements: Placement[] = [];
    for (let i = 0; i < tokens.length; i++) {
      const rowIndex = i < split ? 0 : 1;
      if (i === split) {
        left = x - 0.5 * bottom * size;
        baseline -= row;
      } else if (i > 0) left += gap(i) * size;
      const token = tokens[i];
      // Per-character x offsets: measure each glyph with the same 69px font and
      // normalize to the token width the upstream layout measured (which includes
      // letter spacing), so the transparent layer keeps the exact same line box.
      const raw = Array.from(token.text).map((ch) => ctx.measureText(ch).width / CELL);
      const rawSum = raw.reduce((sum, w) => sum + w, 0) || 1;
      const factor = widths[i] / rawSum;
      placements.push({
        token,
        index: i,
        left,
        baseline,
        size,
        widthUnits: widths[i],
        charWidths: raw.map((w) => w * factor),
        row: rowIndex,
      });
      left += widths[i] * size;
    }
    const rectLeft = Math.min(...placements.map((word) => word.left));
    const rectRight = Math.max(...placements.map((word) => word.left + word.size * word.widthUnits));
    const pivotX = (rectLeft + rectRight) * 0.5;
    const pivotY =
      (Math.min(...placements.map((word) => word.baseline - word.size * 0.04)) +
        Math.max(...placements.map((word) => word.baseline + word.size * 1.27))) *
      0.5;
    const layout = { placements, pivotX, pivotY, fontStack: fontStackCss };
    cache.set(cue, layout);
    return layout;
  }

  function entryTransform(style: number, seed: number, p: number, s: Settings): Transform {
    const inv = 1 - p;
    const stretch = s.stretch * 0.01;
    const elastic = s.elastic * 0.01;
    const soft = 0.2 + s.elasticSoft * 0.008;
    const back = easeOutBack(p, elastic * (1.4 - soft));
    const side = seed < 0.5 ? -1 : 1;
    switch (style) {
      case 0: // 逐字混合
        return { dx: (seed - 0.5) * 0.16 * inv, dy: (0.5 - seed) * 0.18 * inv, sx: 1 - 0.2 * inv, sy: 1 - 0.2 * inv, rot: (seed - 0.5) * 0.35 * inv };
      case 1: // 盖印
        return { dx: 0, dy: 0.08 * inv, sx: 1 + 0.55 * inv, sy: 1 + 0.55 * inv, rot: 0 };
      case 2: // 侧滑
        return { dx: side * 0.62 * inv, dy: 0, sx: 1 - 0.22 * inv * stretch, sy: 1, rot: 0 };
      case 3: // 上浮
        return { dx: 0, dy: -0.62 * inv, sx: 1, sy: 1 + 0.55 * inv * stretch + 0.1 * inv, rot: 0 };
      case 4: // 弹出
        return { dx: 0, dy: 0.06 * inv, sx: 0.55 + 0.45 * back, sy: 0.55 + 0.45 * back, rot: 0 };
      case 5: // 折展
        return { dx: 0, dy: 0, sx: 1 + 0.38 * inv, sy: 0.16 + 0.84 * back, rot: 0 };
      case 6: // 摆入
        return { dx: side * 0.12 * inv, dy: -0.22 * inv, sx: 1, sy: 1, rot: side * 0.62 * inv };
      case 7: // 旋入
        return { dx: side * 0.34 * inv, dy: -0.24 * inv, sx: 0.58 + 0.42 * back, sy: 0.58 + 0.42 * back, rot: side * 1.25 * inv };
      default:
        return { dx: 0, dy: 0, sx: 1, sy: 1, rot: 0 };
    }
  }

  function drawStar(x: number, y: number, radius: number, alpha: number, color: Rgb) {
    if (!ctx || alpha <= 0.01 || radius <= 0.2) return;
    const r = radius;
    ctx.save();
    ctx.globalAlpha = Math.min(1, alpha);
    ctx.fillStyle = css(mix(color, [255, 255, 255], 0.55));
    ctx.beginPath();
    ctx.moveTo(x, y - r);
    ctx.quadraticCurveTo(x + r * 0.14, y - r * 0.14, x + r, y);
    ctx.quadraticCurveTo(x + r * 0.14, y + r * 0.14, x, y + r);
    ctx.quadraticCurveTo(x - r * 0.14, y + r * 0.14, x - r, y);
    ctx.quadraticCurveTo(x - r * 0.14, y - r * 0.14, x, y - r);
    ctx.fill();
    ctx.globalAlpha = Math.min(1, alpha * 0.34);
    ctx.fillStyle = css(color);
    ctx.beginPath();
    ctx.arc(x, y, r * 1.9, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  function draw(frame: TransparentFrame) {
    if (!ctx) return;
    const s = frame.settings;
    const cues = frame.cues;
    const clock = Math.max(0, frame.ms) / 1000;
    const W = cssWidth;
    const H = cssHeight;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!W || !H || !s.showLyrics || !cues.length) {
      if (lastMeta !== 'empty') {
        lastMeta = 'empty';
        canvas.dataset.sgTokens = '[]';
      }
      return;
    }
    const aspect = W / H;
    const pal = colors(s, frame.cover);
    const swatches: Rgb[] = Array.from({ length: 5 }, (_, i) => [
      pal.rgb[i * 3] * 255,
      pal.rgb[i * 3 + 1] * 255,
      pal.rgb[i * 3 + 2] * 255,
    ]);
    const text = cues.map((cue) => cue.tokens.map((token) => token.text).join('')).join('');
    const fallback = FALLBACK[s.font] ?? FALLBACK[0];
    const fontStackCss = lyricFontStack(fallback, text, 'sandglint');
    if (fontStackCss !== lastFontMeta) {
      lastFontMeta = fontStackCss;
      canvas.dataset.sgLayer = 'transparent-canvas2d';
      canvas.dataset.sgFont = fontStackCss;
      canvas.dataset.sgWeight = String(s.weight);
    }
    const key = [
      aspect, fontStackCss, s.weight, s.size, s.width, s.height, s.rows, s.placement, s.spacing, s.tracking,
      s.font, s.entry, s.motion, s.fade, s.stretch, s.elastic, s.elasticSoft, s.sentence, s.sentenceTilt,
      s.sentenceTime, s.release, s.hold, s.dissolve, s.shadow, s.bevel, s.tint, s.light, s.bloom, s.flakes,
      s.sparkle, s.flow, s.speed, s.swirl, s.fresh, s.quality,
    ].join('|');
    if (key !== cacheKey) {
      cacheKey = key;
      cache = new Map();
    }
    ctx.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.letterSpacing = '0px';
    ctx.lineJoin = 'round';

    // A cue stays alive while its last word is melting; keep at most the previous two
    // dissolving cues so rapid line changes do not stack the whole song.
    const visible: { cue: Cue; current: boolean }[] = [];
    let current: Cue | null = null;
    for (const cue of cues) {
      if (cue.start > clock + 0.02) break;
      let releaseEnd = cue.start;
      for (const token of cue.tokens) {
        const releaseAt = s.release ? cue.end : Math.max(token.end, Math.min(cue.end, Math.max(0, token.start) + s.hold * 0.001));
        releaseEnd = Math.max(releaseEnd, releaseAt);
      }
      if (clock > releaseEnd + s.dissolve * 0.001 + 0.08) continue;
      visible.push({ cue, current: false });
      current = cue;
    }
    if (current) {
      for (const entry of visible) entry.current = entry.cue === current;
      if (visible.length > 3) visible.splice(0, visible.length - 3);
    }
    const metaTokens: { text: string; color: string; keyword?: string }[] = [];
    const pxPerLocal = H / 2;
    const sentenceDir = (cue: Cue) => (cue.index % 2 ? 1 : -1);

    for (const { cue, current: isCurrent } of visible) {
      const layout = layoutOf(cue, aspect, s, fontStackCss);
      if (!layout.placements.length) continue;
      // Whole-sentence tilt while the cue enters (sentenceTilt=0 keeps this off).
      let tilt = 0;
      if (s.sentence && s.sentenceTilt) {
        const p = clamp((clock - cue.start) / Math.max(0.05, s.sentenceTime * 0.001), 0, 1);
        tilt = (s.sentenceTilt * Math.PI) / 180 * (1 - easeOutCubic(p)) * 0.92 * sentenceDir(cue);
      }
      const pivotPx = W / 2 + layout.pivotX * pxPerLocal;
      const pivotPy = H / 2 - layout.pivotY * pxPerLocal;
      ctx.save();
      if (tilt) {
        ctx.translate(pivotPx, pivotPy);
        ctx.rotate(tilt);
        ctx.translate(-pivotPx, -pivotPy);
      }

      for (const placement of layout.placements) {
        const token = placement.token;
        const keywordRgb = token.keyword ? hexToRgb(token.keyword) : null;
        const paletteRgb = swatches[(cue.color + placement.index) % 5];
        const rgb = keywordRgb ?? paletteRgb;
        const keywordCss = keywordRgb ? css(keywordRgb) : undefined;
        const chars = Array.from(token.text);
        if (isCurrent || token.keyword) {
          const existing = metaTokens.find((entry) => entry.text === token.text);
          if (!existing) metaTokens.push({ text: token.text, color: css(rgb), ...(keywordCss ? { keyword: keywordCss } : {}) });
        }
        const nonSpace = chars.filter((ch) => !/\s/.test(ch)).length || 1;
        let ordinal = 0;
        let offsetUnits = 0;
        for (let gi = 0; gi < chars.length; gi++) {
          const ch = chars[gi];
          const cw = placement.charWidths[gi] ?? 0;
          if (/\s/.test(ch)) {
            offsetUnits += cw;
            continue;
          }
          const tick = token.ticks && token.ticks.length >= nonSpace ? token.ticks[Math.min(ordinal, token.ticks.length - 1)] : null;
          // Token start/end are seconds; upstream per-glyph ticks stay in milliseconds
          // (arrival.ts divides them by 1000), so convert them here too.
          const start = Math.max(0, tick ? tick.start / 1000 : token.start + ((token.end - token.start) * ordinal) / nonSpace);
          const end = Math.max(start, tick ? tick.end / 1000 : token.start + ((token.end - token.start) * (ordinal + 1)) / nonSpace);
          const since = clock - start;
          if (since < -0.001) {
            ordinal += 1;
            offsetUnits += cw;
            continue;
          }
          const duration = s.motion > 0 ? 0.14 + 0.52 * (s.motion / 100) : 0.0001;
          const p = clamp(since / duration, 0, 1);
          const eased = easeOutCubic(p);
          const fadeDuration = s.fade * 0.001;
          const alphaIn = fadeDuration > 0 ? clamp(since / fadeDuration, 0, 1) : 1;
          // Release: per word by default (max of its own end and the reading hold), or
          // the whole cue at once when release=1; the melt is a soft fade + drop.
          const releaseAt = s.release
            ? cue.end
            : Math.max(end, Math.min(cue.end, start + s.hold * 0.001));
          const release = clamp((clock - releaseAt) / Math.max(0.05, s.dissolve * 0.001), 0, 1);
          if (release >= 1) {
            ordinal += 1;
            offsetUnits += cw;
            continue;
          }
          const alpha = alphaIn * (1 - release * release);
          const seed = hash01(cue.index * 131 + placement.index * 29 + gi * 7 + 3);
          const t = entryTransform(s.entry, seed, eased, s);
          // Fresh highlight: a short extra white flash as a word lands (fresh is a %).
          const fresh = clamp(s.fresh * 0.01, 0, 1.8);
          const landing = 1 - clamp(Math.abs(since - duration * 0.78) / (duration * 0.22), 0, 1);
          const flash = landing * landing * clamp(fresh - 0.6, 0, 0.9) * 0.4;
          const colorForGlyph = flash > 0.005 ? mix(rgb, [255, 255, 255], flash) : rgb;

          const centerX = W / 2 + (placement.left + (offsetUnits + cw * 0.5) * placement.size) * pxPerLocal;
          const baselineY = H / 2 - placement.baseline * pxPerLocal;
          const centerY = baselineY - 0.28 * placement.size * pxPerLocal;
          const fontPx = (69 / CELL) * placement.size * pxPerLocal;
          if (fontPx < 4 || alpha <= 0.004) {
            ordinal += 1;
            offsetUnits += cw;
            continue;
          }

          // Glints twinkle around the glyph and drift with the selected flow; they
          // are drawn behind the ink so the lettering stays crisp.
          if (isCurrent || release > 0) {
            const speed = 0.25 + s.speed * 0.006;
            const drift = clock * speed;
            const sparkleGain = clamp(s.sparkle * 0.01, -1.5, 1.5);
            const flakes = s.flakes * 0.01;
            const flow = s.flow;
            for (let g = 0; g < 3; g++) {
              const h1 = hash01(cue.index * 977 + placement.index * 89 + gi * 13 + g * 5 + 1);
              const h2 = hash01(cue.index * 331 + placement.index * 41 + gi * 11 + g * 3 + 2);
              const h3 = hash01(cue.index * 577 + placement.index * 67 + gi * 17 + g * 7 + 3);
              const orbit = 0.4 + s.swirl * 0.006;
              let fx = 0;
              let fy = 0;
              if (flow === 0) {
                fx = Math.sin(drift * 0.8 + h1 * TAU) * orbit;
                fy = Math.cos(drift * 0.7 + h2 * TAU) * orbit;
              } else if (flow === 1) {
                fy = -((drift * 0.45 + h1 + h2 * 0.3) % 1) * 1.5 + 0.25;
                fx = Math.sin(drift * 0.9 + h1 * TAU) * orbit * 0.7;
              } else if (flow === 2) {
                fx = (((drift * 0.55 + h1 * 0.7) % 1) - 0.5) * 1.9;
                fy = Math.sin(drift * 0.9 + h2 * TAU) * orbit * 0.55;
              } else if (flow === 3) {
                fy = ((drift * 0.45 + h1 + h2 * 0.3) % 1) * 1.5 - 0.3;
                fx = Math.cos(drift * 0.9 + h1 * TAU) * orbit * 0.7;
              } else {
                const angle = h1 * TAU + drift * 0.9;
                fx = Math.cos(angle) * orbit * 1.3;
                fy = Math.sin(angle) * orbit * 0.95;
              }
              fx += (h2 - 0.5) * 0.55;
              fy += (h3 - 0.5) * 0.55;
              const twinkle = Math.pow(0.5 + 0.5 * Math.sin(clock * (2.2 + h3 * 5.5) + h1 * 19), 2);
              const gain = sparkleGain >= 0 ? 0.4 + sparkleGain * 0.6 : 0.4 + sparkleGain * 0.45;
              const starAlpha = alpha * twinkle * gain * (0.35 + 0.65 * (1 - release));
              const radius = (1.1 + h3 * 4.8) * flakes * (fontPx / 70) * (0.6 + 0.4 * twinkle);
              drawStar(
                centerX + fx * placement.size * pxPerLocal,
                centerY + fy * placement.size * pxPerLocal,
                Math.max(0.8, radius),
                starAlpha,
                h2 > 0.55 && keywordRgb ? keywordRgb : swatches[(cue.color + placement.index + g + 1) % 5],
              );
            }
          }

          ctx.save();
          ctx.globalAlpha = Math.min(1, alpha);
          // Melt: glyphs drift down a little and shrink while dissolving.
          const meltDy = release * release * 0.26 + t.dy;
          ctx.translate(centerX + t.dx * placement.size * pxPerLocal, centerY + meltDy * placement.size * pxPerLocal);
          if (t.rot) ctx.rotate(t.rot);
          const shrink = 1 - release * 0.16;
          ctx.scale(t.sx * shrink, t.sy * shrink);
          ctx.font = `${s.weight} ${fontPx}px ${fontStackCss}`;
          const drawY = 0.28 * placement.size * pxPerLocal;
          // Dark outline + soft drop shadow: readability over light Folia backgrounds.
          ctx.lineWidth = Math.max(2, fontPx * (0.072 + s.bevel * 0.00055));
          ctx.strokeStyle = 'rgba(7,10,20,0.9)';
          ctx.shadowColor = `rgba(3,6,15,${clamp(0.5 + s.shadow * 0.004, 0, 0.95)})`;
          ctx.shadowBlur = fontPx * (0.1 + s.shadow * 0.0045 + s.bloom * 0.0025);
          ctx.shadowOffsetY = fontPx * (0.03 + s.shadow * 0.0011);
          ctx.strokeText(ch, 0, drawY);
          // Coloured fill: pale face at the top, the palette/keyword pigment at the foot.
          ctx.shadowColor = `rgba(${Math.round(colorForGlyph[0])},${Math.round(colorForGlyph[1])},${Math.round(colorForGlyph[2])},${clamp(0.18 + s.bloom * 0.004, 0, 0.6)})`;
          ctx.shadowBlur = fontPx * (0.05 + s.bloom * 0.0035);
          ctx.shadowOffsetY = 0;
          const tint = clamp(s.tint * 0.01, 0, 1);
          const lit = applyLight(colorForGlyph, s.light);
          const gradient = ctx.createLinearGradient(0, drawY - fontPx * 0.82, 0, drawY + fontPx * 0.18);
          gradient.addColorStop(0, css(mix(lit, [255, 255, 255], 0.9 - tint * 0.34)));
          gradient.addColorStop(0.54, css(mix(lit, [255, 255, 255], 0.56 - tint * 0.34)));
          gradient.addColorStop(1, css(lit));
          ctx.fillStyle = gradient;
          ctx.fillText(ch, 0, drawY);
          ctx.restore();

          ordinal += 1;
          offsetUnits += cw;
        }
      }
      ctx.restore();
    }

    const meta = JSON.stringify({ font: fontStackCss, tokens: metaTokens });
    if (meta !== lastMeta) {
      lastMeta = meta;
      canvas.dataset.sgTokens = JSON.stringify(metaTokens);
      canvas.dataset.sgKeywordColors = JSON.stringify(metaTokens.filter((entry) => entry.keyword).map((entry) => ({ text: entry.text, color: entry.keyword })));
    }
    return undefined;
  }

  function clear() {
    if (!ctx) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  }

  return {
    canvas,
    draw(frame: TransparentFrame) {
      if (!cssWidth || !cssHeight) return;
      draw(frame);
    },
    resize(width: number, height: number, dpr = 1) {
      if (!width || !height) return;
      ensureSize(width, height, dpr);
    },
    invalidate,
    clear,
    dispose() {
      clear();
      cache = new Map();
      canvas.remove();
    },
  };
}

export type SandglintFoliaLayer = ReturnType<typeof createSandglintFoliaLayer>;
