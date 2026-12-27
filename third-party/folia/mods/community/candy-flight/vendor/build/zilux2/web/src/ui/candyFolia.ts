// Folia-to-candy colour bridge: the theme palette and keyword colours.
// Folia's own visualizers make the theme's primary/accent/secondary/background
// colours the lyric palette, and `wordColors` the per-word keyword colours.
// The candy renderer keeps its shape layers, so here the same inputs are
// mapped onto the nine slots the palette already uses.

export interface FoliaCandyTheme {
  backgroundColor: string;
  primaryColor: string;
  accentColor: string;
  secondaryColor: string;
  wordColors?: ReadonlyArray<{ word: string; color: string }>;
}

export interface KeywordRange {
  startOffset: number;
  endOffset: number;
  color: string;
  priority: number;
}

type Rgb = [number, number, number];

const CJK = /[\u4e00-\u9fa5\u3040-\u30ff\uac00-\ud7af]/;
const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;

const parseHex = (value: string): Rgb | null => {
  const match = HEX.exec(String(value ?? '').trim());
  if (!match) return null;
  const body = match[1].length === 3 ? [...match[1]].map((char) => char + char).join('') : match[1];
  return [
    parseInt(body.slice(0, 2), 16),
    parseInt(body.slice(2, 4), 16),
    parseInt(body.slice(4, 6), 16),
  ];
};

const toHex = ([r, g, b]: Rgb) => '#' + [r, g, b].map((value) =>
  Math.max(0, Math.min(255, Math.round(value))).toString(16).padStart(2, '0')).join('');

const mix = (from: Rgb, to: Rgb, amount: number): Rgb => [
  from[0] + (to[0] - from[0]) * amount,
  from[1] + (to[1] - from[1]) * amount,
  from[2] + (to[2] - from[2]) * amount,
];

const blend = (from: string, to: string, amount: number, fallback: string) =>
  toHex(mix(parseHex(from) ?? parseHex(fallback)!, parseHex(to)!, amount));

const luminance = (color: string, fallback: string) => {
  const rgb = parseHex(color) ?? parseHex(fallback)!;
  return (0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]) / 255;
};

/** Theme colours painted over candy's nine palette slots (see candyPalette). */
export function themeCandyPalette(theme: FoliaCandyTheme | null | undefined): string[] {
  const background = theme?.backgroundColor ?? '#101820';
  const primary = theme?.primaryColor ?? '#fff9f2';
  const accent = theme?.accentColor ?? '#ffd166';
  const secondary = theme?.secondaryColor ?? '#8fd3c0';
  // Light themes have a dark primary; dark themes have a dark background.
  // Take the dark end for the keyline so the glossy fill keeps its contrast.
  const dark = luminance(background, '#101820') < 0.35 ? background : primary;
  const ink = blend(dark, '#000000', 0.4, '#101820');
  const shade = blend(ink, accent, 0.28, '#ffd166');
  const mixBc = blend(secondary, accent, 0.35, '#8fd3c0');
  return [
    background,
    primary,
    accent,
    secondary,
    mixBc,
    shade,
    accent,
    blend(secondary, accent, 0.5, '#8fd3c0'),
    ink,
  ];
}

/** Re-hue one word's candy shell from its Folia keyword colour. */
export function keywordCandyPalette(colors: string[], color: string): string[] {
  const parsed = parseHex(color);
  if (!parsed) return colors;
  const keyword = toHex(parsed);
  return [
    colors[0],
    blend(keyword, '#ffffff', 0.12, '#ffffff'),
    keyword,
    blend(keyword, '#ffffff', 0.55, '#ffffff'),
    colors[4],
    blend(keyword, '#000000', 0.35, '#000000'),
    keyword,
    blend(keyword, '#ffffff', 0.25, '#ffffff'),
    blend(keyword, '#000000', 0.62, '#000000'),
  ];
}

const normalizeWord = (value: string) => value.toLowerCase().replace(/[^\w]/g, '');

const overlaps = (left: KeywordRange, right: KeywordRange) =>
  left.startOffset < right.endOffset && right.startOffset < left.endOffset;

/**
 * Same ranges as Folia's `buildWordColorRanges`: a CJK target is a phrase to
 * find in the line; a Latin target contributes its words, case-folded. Longer
 * targets win when ranges overlap. The renderer only needs the colour at each
 * cue offset, so the result is reduced to non-overlapping ranges.
 */
export function keywordColorRanges(text: string, wordColors: ReadonlyArray<{ word: string; color: string }> | undefined): KeywordRange[] {
  if (!text || !wordColors?.length) return [];
  const ranges: KeywordRange[] = [];
  const english = new Map<string, { color: string; priority: number }>();

  for (const entry of wordColors) {
    const target = String(entry?.word ?? '').trim();
    const color = String(entry?.color ?? '').trim();
    if (!target || !parseHex(color)) continue;

    if (CJK.test(target)) {
      let cursor = 0;
      while (cursor < text.length) {
        const start = text.indexOf(target, cursor);
        if (start < 0) break;
        ranges.push({ startOffset: start, endOffset: start + target.length, color, priority: target.length });
        cursor = start + Math.max(1, target.length);
      }
      continue;
    }

    const words = target.split(/\s+/).map(normalizeWord).filter(Boolean);
    if (!words.length) continue;
    const priority = Math.max(...words.map((word) => word.length));
    for (const word of words) {
      const current = english.get(word);
      if (!current || priority > current.priority) english.set(word, { color, priority });
    }
  }

  if (english.size) {
    const match = /\w+/g;
    let token: RegExpExecArray | null;
    while ((token = match.exec(text))) {
      const entry = english.get(normalizeWord(token[0]));
      if (entry) ranges.push({
        startOffset: token.index,
        endOffset: token.index + token[0].length,
        color: entry.color,
        priority: entry.priority,
      });
    }
  }

  const chosen: KeywordRange[] = [];
  for (const range of ranges.sort((left, right) =>
    right.priority - left.priority || left.startOffset - right.startOffset || left.endOffset - right.endOffset)) {
    if (!chosen.some((current) => overlaps(current, range))) chosen.push(range);
  }
  return chosen.sort((left, right) => left.startOffset - right.startOffset || left.endOffset - right.endOffset);
}
