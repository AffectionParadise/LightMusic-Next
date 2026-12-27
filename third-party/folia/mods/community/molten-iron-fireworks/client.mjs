// mods/molten iron fireworks/client.mjs
// Molten Iron Fireworks: a lyric animation with gold particle bursts.
//
// The current line appears centered, and each character lights up with a
// ripple effect that spreads outward from the character boundaries. When a
// character lights up, a burst of particles explodes outward from it,
// rising and fading as they fly. The ripple color follows the theme
// accent/primary colors, and the animation is driven by the lyric clock so
// pausing freezes the effect and seeking resets it.
//
// Particles are drawn on one <canvas> (not one DOM element per particle), so a
// burst of hundreds costs one draw call per frame instead of hundreds of style
// writes, and the live particle count is capped so the lyric page never lags.
//
// Particles and keyword colors follow the theme's accent/primary/wordColors.
// Exercises in Folium: a visualizer with mount/ctx, lyric clock rendering
// (ctx.onLyricTime), theme-aware colors, and font resolution through folium.theme.

const MOUNT_DURATION = 0.35;
const CHARACTER_DURATION = 0.25;
const RIPPLE_RADIUS = 24;
const FADE_DURATION = 0.6;

const settings = [
  {
    key: 'particleCount',
    type: 'number',
    label: { 'zh-CN': '粒子数量', en: 'Particles per burst' },
    description: {
      'zh-CN': '每个字符点亮时炸出的粒子数；设为 0 关掉粒子',
      en: 'How many particles burst from each lit character; 0 disables particles',
    },
    min: 0,
    max: 600,
    step: 1,
    defaultValue: 40,
  },
  {
    key: 'particleGravity',
    type: 'number',
    label: { 'zh-CN': '粒子重力', en: 'Particle gravity' },
    description: { 'zh-CN': '越大粒子下落越快', en: 'Higher makes particles fall faster' },
    min: 0,
    max: 1200,
    step: 10,
    defaultValue: 260,
  },
  {
    key: 'particleLife',
    type: 'number',
    label: { 'zh-CN': '粒子寿命', en: 'Particle life (s)' },
    description: { 'zh-CN': '粒子消失前飞行多久', en: 'How long particles fly before fading away' },
    min: 0.3,
    max: 4,
    step: 0.1,
    defaultValue: 1.5,
  },
  {
    key: 'particleThemeColor',
    type: 'boolean',
    label: { 'zh-CN': '粒子跟随主题色', en: 'Particles follow theme color' },
    description: {
      'zh-CN': '开启时粒子颜色跟随主题强调色/主色；关闭时固定为金色',
      en: 'When on, particles use theme accent/primary color; when off, fixed gold',
    },
    defaultValue: false,
  },
];

/**
 * Build per-character timing from the line's words.
 * If word-level timing is available, distribute evenly within each word.
 * Otherwise distribute evenly across all characters.
 */
const buildCharTimings = (line) => {
  const timings = [];
  if (line.words && line.words.length > 0) {
    line.words.forEach((word) => {
      const chars = Array.from(word.text);
      const duration = Math.max(0.001, word.endTime - word.startTime);
      chars.forEach((char, index) => {
        timings.push({
          char,
          start: word.startTime + (duration * index) / chars.length,
          end: word.startTime + (duration * (index + 1)) / chars.length,
        });
      });
    });
    return timings;
  }
  const chars = Array.from(line.fullText);
  const duration = Math.max(0.001, line.endTime - line.startTime);
  return chars.map((char, index) => ({
    char,
    start: line.startTime + (duration * index) / chars.length,
    end: line.startTime + (duration * (index + 1)) / chars.length,
  }));
};

/**
 * Mount the fireworks lyric visualizer inside `container`, reading time from
 * `ctx.lyricTime.get()` and repainting on every lyric-clock tick plus theme
 * changes.
 *
 * All positioning is relative to `container` (the Folium mount host, which is
 * `position: relative; width: 100%; height: 100%`), so burst origins match the
 * lyric characters exactly in both the player page and the settings preview.
 * Particles move by canvas coordinates only — each particle stores its own
 * (x, y) and the canvas transform is identity, so no double positioning.
 */
const mountLyricRipple = (folium, container, ctx) => {
  // lineBox fills the mount container and centers its text content.
  // flex-wrap lets long lines wrap; align-content: center stops flex from
  // stretching wrapped lines apart (the default `normal`/`stretch` would add
  // gaps between lines when the container is taller than the text).
  const lineBox = document.createElement('div');
  lineBox.style.cssText = [
    'position:absolute', 'inset:0',
    'display:flex', 'flex-wrap:wrap', 'align-content:center', 'align-items:center', 'justify-content:center',
    'text-align:center', 'line-height:1.4',
    'letter-spacing:0.02em', 'white-space:pre-wrap',
    'word-break:break-word', 'overflow-wrap:anywhere',
  ].join(';');
  container.appendChild(lineBox);

  // One canvas for all particles; it covers the mount box exactly, sized to
  // the device pixel ratio so dots stay crisp at any zoom.
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:absolute;inset:0;pointer-events:none;';
  lineBox.appendChild(canvas);
  const ctx2d = canvas.getContext('2d');

  let spans = [];
  let renderedIndex = -2;
  let lastLit = [];
  let rafId = null;
  let lastFrameTime = null;

  // Particle pool: recycled slots, so no per-burst allocation churn.
  const pool = [];
  const particles = [];
  const PARTICLE_CAP = 600;

  const values = () => ctx.getSettings();

  const resizeCanvas = () => {
    const width = lineBox.clientWidth;
    const height = lineBox.clientHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.round(width * dpr));
    canvas.height = Math.max(1, Math.round(height * dpr));
    ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0);
  };

  const spawnParticles = (x, y, particleColor) => {
    const count = Number(values().particleCount ?? 40);
    if (count <= 0) return;
    const lifeBase = Number(values().particleLife ?? 1.5);
    const gravity = Number(values().particleGravity ?? 260);

    for (let i = 0; i < count; i += 1) {
      if (particles.length >= PARTICLE_CAP) break;
      const angle = Math.random() * Math.PI * 2;
      const speed = 260 + Math.random() * 420;
      const size = 2 + Math.random() * 6;
      const life = pool.pop() ?? {
        x: 0, y: 0, vx: 0, vy: 0, life: 0, lifeTime: 1, gravity: 0, size: 1, age: 0,
      };
      life.x = x;
      life.y = y;
      life.vx = Math.cos(angle) * speed;
      life.vy = Math.sin(angle) * speed - 60;
      life.life = 0;
      life.lifeTime = lifeBase * (0.7 + Math.random() * 0.8);
      life.gravity = gravity;
      life.size = size;
      life.age = 0;
      life.color = particleColor;
      particles.push(life);
    }
  };

  const updateParticles = (dt) => {
    for (let i = particles.length - 1; i >= 0; i -= 1) {
      const p = particles[i];
      p.life += dt;
      const progress = p.life / p.lifeTime;
      if (progress >= 1) {
        pool.push(p);
        particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += p.gravity * dt;
      p.age = 1 - progress;
    }
  };

  const drawParticles = () => {
    const width = canvas.width / Math.min(window.devicePixelRatio || 1, 2);
    const height = canvas.height / Math.min(window.devicePixelRatio || 1, 2);
    ctx2d.clearRect(0, 0, width, height);
    for (let i = 0; i < particles.length; i += 1) {
      const p = particles[i];
      const opacity = 1 - (p.life / p.lifeTime);
      ctx2d.globalAlpha = Math.max(0, Math.min(1, opacity));
      ctx2d.fillStyle = p.color || '#FFD700';
      ctx2d.beginPath();
      ctx2d.arc(p.x, p.y, p.size * (1 - (p.life / p.lifeTime) * 0.7) * 0.5, 0, Math.PI * 2);
      ctx2d.fill();
    }
    ctx2d.globalAlpha = 1;
  };

  const frame = () => {
    const now = performance.now();
    const dt = lastFrameTime === null ? 0 : (now - lastFrameTime) / 1000;
    lastFrameTime = now;
    if (dt > 0 && dt < 0.5) {
      updateParticles(dt);
      drawParticles();
    }
    rafId = requestAnimationFrame(frame);
  };

  const applyTheme = () => {
    const theme = ctx.getTheme();
    lineBox.style.fontFamily = folium.theme.resolveFontStack(theme);
    lineBox.style.fontWeight = String(folium.theme.resolveFontWeight(theme, 500));
    lineBox.style.fontSize = `${56 * ctx.getDisplay().lyricsFontScale}px`;
    lineBox.style.color = theme.primaryColor || '#ffffff';
    lineBox.style.setProperty('--ripple-color', theme.accentColor || '#ff6b6b');
    lineBox.style.setProperty('--ripple-dim', theme.isDaylight ? 'rgba(0,0,0,0.3)' : 'rgba(255,255,255,0.3)');
  };

  const renderLine = (index) => {
    renderedIndex = index;
    lineBox.replaceChildren();
    lineBox.appendChild(canvas);
    spans = [];
    lastLit = [];
    const line = index >= 0 ? ctx.lines[index] : null;
    if (!line || !line.fullText.trim()) return;
    buildCharTimings(line).forEach(({ char, start, end }) => {
      const span = document.createElement('span');
      span.textContent = char;
      span.style.cssText = 'display:inline-block;white-space:pre;transition:none;';
      lineBox.appendChild(span);
      spans.push({ el: span, start, end });
    });
  };

  const paint = (timeSec) => {
    const index = ctx.staticMode && ctx.staticLineIndex !== null
      ? ctx.staticLineIndex
      : ctx.getLineIndex();
    if (index !== renderedIndex) renderLine(index);
    if (!spans.length) return;

    const lineBoxRect = lineBox.getBoundingClientRect();
    const newLit = [];
    spans.forEach(({ el, start, end }, i) => {
      const t = (timeSec - start) / Math.max(0.001, end - start);
      const clamped = Math.min(1, Math.max(0, t));
      const wasLit = lastLit[i] ?? false;
      const nowLit = clamped > 0.05;
      if (!wasLit && nowLit) {
        const rect = el.getBoundingClientRect();
        // Particle color: theme color when enabled, otherwise fixed gold
        const theme = ctx.getTheme();
        const useThemeColor = values().particleThemeColor ?? false;
        const particleColor = useThemeColor
          ? (theme.accentColor || theme.primaryColor || '#FFD700')
          : '#FFD700';
        spawnParticles(
          rect.left - lineBoxRect.left + rect.width / 2,
          rect.top - lineBoxRect.top + rect.height / 2,
          particleColor,
        );
      }
      newLit[i] = nowLit;

      // Keyword coloring using theme.wordColors (same as builtin modes)
      const theme = ctx.getTheme();
      const wordColors = theme.wordColors ?? [];
      const resolvedColor = wordColors.length > 0
        ? folium.lyrics.resolveWordColor(el.textContent, wordColors, theme.accentColor)
        : theme.accentColor || '#ff6b6b';

      if (clamped <= 0) {
        el.style.color = 'var(--ripple-dim)';
        el.style.textShadow = 'none';
        el.style.transform = 'none';
      } else if (clamped >= 1) {
        el.style.color = resolvedColor;
        el.style.textShadow = `0 0 ${RIPPLE_RADIUS / 4}px ${resolvedColor}`;
        el.style.transform = 'none';
      } else {
        const glow = clamped * RIPPLE_RADIUS;
        el.style.color = resolvedColor;
        el.style.textShadow = `0 0 ${glow}px ${resolvedColor}`;
        el.style.transform = 'translateY(-1px)';
      }
    });
    lastLit = newLit;
  };

  resizeCanvas();
  applyTheme();
  paint(ctx.lyricTime.get());
  ctx.onLyricTime(paint);
  ctx.onChange(() => {
    applyTheme();
    paint(ctx.lyricTime.get());
  });
  ctx.onResize(() => {
    resizeCanvas();
  });
  rafId = requestAnimationFrame(frame);

  return () => {
    if (rafId !== null) cancelAnimationFrame(rafId);
    lineBox.remove();
    spans = [];
    lastLit = [];
    particles.length = 0;
    pool.length = 0;
  };
};

export default function activate(folium) {
  folium.registries.visualizers.register({
    id: 'molten-iron-fireworks',
    label: { 'zh-CN': '铁树银花', en: 'Molten Iron Fireworks' },
    order: 410,
    mount: (container, ctx) => mountLyricRipple(folium, container, ctx),
    settings,
  });
}
