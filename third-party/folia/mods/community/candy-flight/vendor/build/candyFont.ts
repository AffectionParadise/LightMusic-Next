/**
 * 糖果飞行构建时的 lyricFont 替身。
 *
 * Zilux2 的 lyricFont 会读写宿主 localStorage 并监听 storage 事件；Folia 模组不能碰宿主页面的存储。
 * candyPrint 只用到 lyricFontStack，这里改成读模组传入的字体栈，没传时完全保留 Zilux2 的默认字族。
 */
let family = '';

export function setCandyFont(stack: string): void {
    family = String(stack ?? '').trim();
}

export function lyricFontStack(fallback: string): string {
    return family ? `${family}, ${fallback}` : fallback;
}
