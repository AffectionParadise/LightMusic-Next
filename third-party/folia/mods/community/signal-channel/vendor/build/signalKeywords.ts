/**
 * Folia 关键词着色的纯算法（失真频道版）。
 *
 * 规则与 Folia 的 `buildWordColorRanges`（src/components/visualizer/wordColoring.ts）以及糖果飞行的
 * `candyFolia.keywordColorRanges` 相同：CJK 关键词按短语在行内查找；拉丁关键词拆词、忽略大小写与标点，
 * 按 `\w+` 分词命中；重叠范围按「更长/更具体优先」保留，结果按起点排序。颜色只接受 #rgb / #rrggbb。
 *
 * 只服务歌词电视：`signalScore.glyphs()` 把颜色挂到实际绘制的字形上，`signalWorld` 的 CRT 画布在
 * `type()` 里逐字形按 `fillStyle` 绘制。不读宿主存储，不引入字体或网络。
 */
export interface KeywordColorEntry {
  word: string;
  color: string;
}

export interface KeywordColorRange {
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

const normalizeWord = (value: string) => value.toLowerCase().replace(/[^\w]/g, '');

const overlaps = (left: KeywordColorRange, right: KeywordColorRange) =>
  left.startOffset < right.endOffset && right.startOffset < left.endOffset;

/**
 * 非重叠的关键词颜色范围；`text` 传实际绘制出来的字形串（可能含补的空格），偏移按 UTF-16 计。
 */
export function keywordColorRanges(
  text: string,
  wordColors: ReadonlyArray<KeywordColorEntry> | undefined,
): KeywordColorRange[] {
  if (!text || !wordColors?.length) return [];
  const ranges: KeywordColorRange[] = [];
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

  const chosen: KeywordColorRange[] = [];
  for (const range of ranges.sort((left, right) =>
    right.priority - left.priority || left.startOffset - right.startOffset || left.endOffset - right.endOffset)) {
    if (!chosen.some((current) => overlaps(current, range))) chosen.push(range);
  }
  return chosen.sort((left, right) => left.startOffset - right.startOffset || left.endOffset - right.endOffset);
}

/** 某个 UTF-16 偏移落在哪个关键词范围里（供测试与调试）。 */
export function keywordColorAt(
  ranges: ReadonlyArray<KeywordColorRange>,
  offset: number,
): KeywordColorRange | null {
  return ranges.find((range) => range.startOffset <= offset && offset < range.endOffset) ?? null;
}
