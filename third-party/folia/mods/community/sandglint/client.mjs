/**
 * 流麻闪粉 Sandglint：Zilux2 v1.4.0 的「流麻闪粉」歌词舞台（KaFuuChino2006/Zilux2，AGPL-3.0）
 * 的 Folium 1 移植。
 *
 * 正常模式由 vendor/sandglint-engine.mjs 里的真实 WebGL2 六通道引擎绘制（下游
 * createSandglintStage，draft 设置；不读 localStorage）；「透明背景」打开后由引擎的
 * Canvas2D 透明歌词层绘制，露出 Folia 自己的背景。这里负责把 Folia 的歌词、wordColors、
 * 宿主字体、封面色、时钟、设置和显示状态喂给引擎，并在设置面板顶部放透明背景开关。
 */
import { createSandglintEngine } from './vendor/sandglint-engine.mjs';
import { HOST_DEFAULTS, SETTINGS, optionsOf } from './settings.mjs';
import { coverColorsOfUrl } from './palette.mjs';
import { mountSettingsPanel } from './panel.mjs';
import { labelOf, normalizeLocale, translate } from './i18n.mjs';
import { keywordColorRanges, wordColorsKeyOf, wordColorsOf } from './wordcolors.mjs';

const read = (fn, fallback) => {
  try {
    const value = fn();
    return value === undefined || value === null ? fallback : value;
  } catch {
    return fallback;
  }
};

/** Folia 的逐词时间（秒）转成 Zilux2 的毫秒词表，并保留空格信息。 */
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
 * 整首歌词交给引擎：上游 compileScore 以 timeMs 生成全部 cue，静态预览只要把时钟
 * 固定在选中句中间即可，所以这里始终传整首（不信「只传选中行」）。
 * 关键词区间按 Folia 规则在 trim 后的整行文本上算，挂在 line.keywordRanges 上；
 * 标题兜底 cue 不挂区间，因此不会被误染。
 */
const toZiluxSong = (ctx, wordColors) => {
  const song = ctx.song || {};
  const all = Array.isArray(ctx.lines) ? ctx.lines : [];
  return {
    trackKey: String(song.id ?? song.trackKey ?? song.title ?? ctx.seed ?? 'sandglint'),
    title: String(song.title ?? ''),
    artist: String(song.artist ?? ''),
    album: String(song.album ?? ''),
    coverUrl: read(() => ctx.getCoverUrl(), null) || undefined,
    durationMs: Math.max(0, Math.round(read(() => ctx.getDuration(), 0) * 1000)),
    // Folia 的歌词时钟已经包含用户的歌词偏移，不再二次偏移。
    lyricOffsetMs: 0,
    lines: all.map((line) => {
      const start = Math.max(0, Number(line.startTime) || 0) * 1000;
      const end = Math.max(start + 20, (Number(line.endTime) || 0) * 1000);
      const text = String(line.fullText ?? '').trim();
      return {
        timeMs: start,
        durationMs: end - start,
        text,
        translation: '',
        words: toZiluxWords(line.words),
        // Folia 主题 wordColors 的关键词区间：CJK 短语 / 拉丁整词，长词优先、不重叠。
        keywordRanges: keywordColorRanges(text, wordColors),
      };
    }),
  };
};

const settingsOf = (ctx) => {
  const value = read(() => ctx.getSettings(), null);
  return value && typeof value === 'object' ? value : {};
};

const settingsKeyOf = (values) => SETTINGS
  .map(({ key }) => `${key}=${JSON.stringify(values?.[key] ?? HOST_DEFAULTS[key])}`)
  .join('|');

/** 始终使用 Folia 当前歌词字体栈；宿主没设字体时引擎才用上游 font 参数的后备字族。 */
const themeFontStack = (folium, ctx) => {
  const theme = read(() => ctx.getTheme(), null);
  if (!theme) return '';
  return String(read(() => folium.theme.resolveFontStack(theme), '') || '');
};

const mountSandglint = (folium, container, ctx) => {
  const host = document.createElement('div');
  host.style.cssText = 'position:absolute;inset:0;overflow:hidden;';
  container.appendChild(host);

  const staticIndex = ctx.staticMode && Number.isInteger(ctx.staticLineIndex) ? Number(ctx.staticLineIndex) : -1;
  let wordColors = wordColorsOf(read(() => ctx.getTheme(), null));
  let wordColorsKey = wordColorsKeyOf(wordColors);
  let song = toZiluxSong(ctx, wordColors);
  let staticMs = 0;
  if (staticIndex >= 0) {
    const line = (ctx.lines || [])[staticIndex];
    if (line) {
      const start = Math.max(0, Number(line.startTime) || 0) * 1000;
      const end = Math.max(start + 20, (Number(line.endTime) || 0) * 1000);
      // 停在选中句已入场、尚未完全融化的位置：整首 lines + 固定时钟，playing=false。
      staticMs = start + Math.min(3200, Math.max(700, (end - start) * 0.82));
    }
  }

  let values = settingsOf(ctx);
  let settingsKey = settingsKeyOf(values);
  let options = optionsOf(values);
  let visible = read(() => ctx.getDisplay()?.showText, true) !== false;
  let fontStack = themeFontStack(folium, ctx);
  let coverUrl = read(() => ctx.getCoverUrl(), null);
  let cover = null;
  let coverRequested = false;
  let coverSeenUrl = null;
  let coverToken = 0;
  let disposed = false;
  let engine = null;
  let errorBox = null;
  let errorVisible = false;

  const hostTransparent = () => read(() => ctx.getSurface()?.transparent, false) === true;
  const effectiveTransparent = () => options.transparentBackground || hostTransparent();
  let surfaceTransparent = hostTransparent();

  const syncEngineSettings = () => {
    if (!engine) return;
    // 透明背景开关 + 宿主透明表面（OBS / alpha 导出）都走透明 Canvas2D 歌词层。
    engine.setSettings({ ...values, transparentBackground: effectiveTransparent() });
  };

  host.style.visibility = visible ? '' : 'hidden';

  const locale = normalizeLocale(read(() => document.documentElement.lang, '') || navigator.language);
  const fail = (error) => {
    if (disposed) return;
    folium.log.error('[sandglint] 渲染失败', error);
  };
  const showError = () => {
    if (!errorBox) {
      errorBox = document.createElement('div');
      errorBox.dataset.role = 'sandglint-error';
      errorBox.style.cssText = 'position:absolute;inset:0;z-index:3;display:flex;align-items:center;justify-content:center;padding:24px;text-align:center;color:#f8fafc;background:rgba(4,5,12,.72);text-shadow:0 1px 6px rgba(0,0,0,.85);font:500 14px/1.7 system-ui,sans-serif;white-space:pre-line;pointer-events:none;';
      errorBox.textContent = translate('WebGL 不可用，流麻闪粉暂时无法显示。', locale) + '\n' + translate('流麻闪粉渲染失败，请稍后重试或切换透明背景。', locale);
      host.appendChild(errorBox);
    }
    errorBox.style.display = 'flex';
    errorVisible = true;
  };
  const hideError = () => {
    if (!errorVisible) return;
    errorVisible = false;
    if (errorBox) errorBox.style.display = 'none';
  };

  try {
    engine = createSandglintEngine(host);
  } catch (error) {
    fail(error);
  }

  /** 只有「跟随封面」或透明模式需要封面色；固定配色且正常模式不发请求。 */
  const ensureCover = () => {
    if (!options.followCover) {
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
    if (!coverUrl) {
      cover = null;
      return;
    }
    // 新封面取色完成前保留上一张的色板，避免换歌时先闪回固定配色。
    void coverColorsOfUrl(coverUrl).then((colors) => {
      if (disposed || token !== coverToken) return;
      cover = colors;
    }).catch(() => {});
  };

  const paint = () => {
    if (disposed || !engine) return;
    const ms = staticIndex >= 0 ? staticMs : Math.max(0, read(() => ctx.lyricTime.get(), 0) * 1000);
    const playing = staticIndex < 0 && !read(() => ctx.isPaused(), false);
    try {
      engine.update({
        ms,
        playing,
        visible,
        cover: options.followCover ? cover : null,
      });
    } catch (error) {
      fail(error);
    }
    // WebGL 起不来时给出本地化提示；透明 Canvas2D 层不依赖 WebGL，切过去即可继续显示。
    if (!effectiveTransparent() && engine.failed()) showError();
    else hideError();
  };

  if (engine) {
    engine.setFont(fontStack);
    engine.setLines(song.lines, 0, song.title);
    syncEngineSettings();
  }
  ensureCover();
  paint();

  const offFrame = ctx.onFrame(() => {
    if (disposed || !engine) return;
    paint();
  });

  const offResize = ctx.onResize(() => {
    if (disposed) return;
    paint();
  });

  const applyDisplay = () => {
    const nextVisible = read(() => ctx.getDisplay()?.showText, true) !== false;
    if (nextVisible !== visible) {
      visible = nextVisible;
      host.style.visibility = visible ? '' : 'hidden';
    }
  };

  const offChange = ctx.onChange(() => {
    if (disposed) return;
    applyDisplay();
    const nextValues = settingsOf(ctx);
    const nextKey = settingsKeyOf(nextValues);
    const nextSurfaceTransparent = hostTransparent();
    if (nextKey !== settingsKey || nextSurfaceTransparent !== surfaceTransparent) {
      settingsKey = nextKey;
      values = nextValues;
      options = optionsOf(values);
      surfaceTransparent = nextSurfaceTransparent;
      syncEngineSettings();
      ensureCover();
    }
    const nextCoverUrl = read(() => ctx.getCoverUrl(), null);
    if (nextCoverUrl !== coverUrl) {
      coverUrl = nextCoverUrl;
      ensureCover();
    }
    const nextFont = themeFontStack(folium, ctx);
    if (nextFont !== fontStack) {
      fontStack = nextFont;
      engine?.setFont(fontStack);
    }
    const nextWordColors = wordColorsOf(read(() => ctx.getTheme(), null));
    const nextWordKey = wordColorsKeyOf(nextWordColors);
    if (nextWordKey !== wordColorsKey) {
      wordColorsKey = nextWordKey;
      wordColors = nextWordColors;
      // 新 lines 引用 → stage 重新 compileScore；透明层同步重算，改色/清空即时生效。
      song = toZiluxSong(ctx, wordColors);
      engine?.setLines(song.lines, 0, song.title);
    }
    paint();
  });

  return () => {
    disposed = true;
    offFrame();
    offResize();
    offChange();
    if (engine) {
      try {
        engine.dispose();
      } catch (error) {
        folium.log.warn?.('[sandglint] dispose failed', error);
      }
      engine = null;
    }
    errorBox = null;
    host.remove();
  };
};

export default function activate(folium) {
  folium.registries.visualizers.register({
    id: 'sandglint',
    label: labelOf('流麻闪粉'),
    order: 482,
    // 流麻闪粉不画译文/罗马音，交给 Folia 的共享副字幕层；背景层留给 Folia 自己。
    hostLayers: { background: true, subtitles: true },
    settings: SETTINGS,
    settingsPanel: mountSettingsPanel,
    mount: (container, ctx) => mountSandglint(folium, container, ctx),
  });
}
