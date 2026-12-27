// LightMusic offline adaptation of Kotonoha 0.4.2 by 2025Bigeye (MIT, see LICENSE).
// https://github.com/2025Bigeye/kotonoha/tree/9dcb1e64a45f83a39d588bd7587c92a9817c3868
// Keep word clocks and host-provided readings, including partially annotated words.

/** @typedef {{ start: number, end: number, jp: string, kana: string }} Unit */

/**
 * 一行歌词的分词结果：优先用宿主默认分词（icu-folia 对日文按文节切），
 * 退回 `line.words` 的切分，最后退回整行。
 * @param {{ fullText: string, words?: any[], wordSegments?: string[] }} line
 * @param {(line: any) => { segment: string, isWordLike: boolean }[]} segmentWords
 * @returns {{ text: string, start: number, end: number }[]}
 */
export function splitWords(line, segmentWords) {
    const words = Array.isArray(line.words) ? line.words : [];
    const text = line.fullText ?? '';
    if (!text) return [];

    // 分词时保留标点和空格，让按字符偏移匹配的时间戳对齐原文。
    /** @type {string[]} */
    let segments = [];
    try {
        segments = segmentWords({ fullText: text, wordSegments: line.wordSegments })
            .map((part) => part.segment).filter(Boolean);
    } catch {
        segments = [];
    }

    const hasWordClocks = words.length && words.map((word) => word.text).join('') === text;
    if (segments.join('') !== text) {
        if (hasWordClocks) {
            return words.map((word) => ({
                text: word.text,
                start: word.startTime,
                end: word.endTime,
            }));
        }
        return distributeByChars([text], line.startTime, line.endTime);
    }

    if (!hasWordClocks) {
        return distributeByChars(segments, line.startTime, line.endTime);
    }
    return timingForSegments(segments, line);
}

/**
 * 给一组**自定义**分词结果配时间。
 *
 * 时间戳只能来自 `line.words`。分词边界与 words 边界一般不重合，
 * 所以把 words 拼成一条"字符偏移 → 时间"的时间轴，再对每个片段的
 * 起止字符偏移线性插值。
 * @param {string[]} segments
 * @param {any} line
 * @returns {{ text: string, start: number, end: number }[]}
 */
export function timingForSegments(segments, line) {
    const words = Array.isArray(line?.words) ? line.words : [];
    const marks = [];
    let offset = 0;
    for (const word of words) {
        const wordText = String(word.text ?? '');
        const from = offset;
        offset += wordText.length;
        marks.push({
            from,
            to: offset,
            start: Number(word.startTime) || 0,
            end: Number(word.endTime) || 0,
        });
    }
    const firstMark = marks[0];
    const lastMark = marks[marks.length - 1];
    const fallbackStart = firstMark ? firstMark.start : (Number(line?.startTime) || 0);
    const fallbackEnd = lastMark ? lastMark.end : (Number(line?.endTime) || 0);

    /** 某个字符偏移处的时间；落在哪个 word 里就在那个 word 内线性插值。 */
    const timeAt = (target) => {
        if (marks.length === 0) return null;
        for (const mark of marks) {
            if (target >= mark.from && target <= mark.to) {
                const span = Math.max(1e-6, mark.to - mark.from);
                return mark.start + (mark.end - mark.start) * ((target - mark.from) / span);
            }
        }
        return null;
    };

    let cursor = 0;
    return segments.map((segment) => {
        const text = String(segment);
        const from = cursor;
        cursor += text.length;
        const start = timeAt(from);
        const end = timeAt(cursor);
        return {
            text,
            start: start ?? fallbackStart,
            end: end ?? fallbackEnd,
        };
    });
}

/**
 * 把 `[start, end]` 按每个片段的字符数摊开。
 * @param {string[]} segments
 * @param {number} start
 * @param {number} end
 * @returns {{ text: string, start: number, end: number }[]}
 */
export function distributeByChars(segments, start, end) {
    // 分词片段可能不含空白（例如日文），按非空白字符数摊更准。
    const weights = segments.map((segment) => Array.from(segment.replace(/\s/gu, '')).length || 1);
    const total = weights.reduce((sum, weight) => sum + weight, 0) || 1;
    const span = Math.max(0.001, end - start);

    let cursor = 0;
    return segments.map((segment, index) => {
        const from = start + (span * cursor) / total;
        cursor += weights[index];
        const to = start + (span * cursor) / total;
        return { text: segment, start: from, end: to };
    });
}

/**
 * 收集宿主歌词里自带的注音（`syllables[].ruby`），按词切分位置对上。
 * @param {any} line
 * @returns {{ text: string, ruby: string }[]}
 */
export function rubyTokensOf(line) {
    /** @type {{ text: string, ruby: string }[]} */
    const out = [];
    const words = Array.isArray(line.words) ? line.words : [];
    for (const word of words) {
        const syllables = Array.isArray(word.syllables) ? word.syllables : [];
        if (!syllables.some((s) => s.ruby?.some((r) => r.text?.trim()))) {
            out.push({ text: word.text, ruby: '' });
            continue;
        }
        // 一个 word 的音节（可能带 ruby）拼回这个词的注音。
        const ruby = syllables
            .map((syllable) => {
                const base = syllable.text ?? '';
                const parts = Array.isArray(syllable.ruby) ? syllable.ruby : [];
                if (parts.length === 0) return base;
                const reading = parts.map((part) => part.text).join('');
                return reading.trim() ? reading : base;
            })
            .join('');
        out.push({ text: word.text, ruby });
    }
    return out;
}

/** @returns {Unit[]} */
export function buildUnits(line, helpers) {
    const tokens = rubyTokensOf(line);
    if (tokens.some(({ text, ruby }) => ruby && ruby !== text)) {
        return tokens.map(({ text, ruby }, index) => ({
            start: line.words[index].startTime ?? line.startTime,
            end: line.words[index].endTime ?? line.endTime,
            jp: text,
            kana: ruby || text,
        }));
    }
    return splitWords(line, helpers.segmentWords).map(({ start, end, text }) => ({
        start, end, jp: text, kana: text,
    }));
}

/**
 * 单元的进度 0..1：唱到之前为 0，正在唱为 0..1，唱完为 1。
 * @param {Unit} unit
 * @param {number} time
 */
export function unitProgress(unit, time) {
    const span = Math.max(0.001, unit.end - unit.start);
    return Math.min(1, Math.max(0, (time - unit.start) / span));
}
