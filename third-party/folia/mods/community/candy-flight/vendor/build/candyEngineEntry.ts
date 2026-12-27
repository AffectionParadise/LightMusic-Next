/**
 * 糖果飞行独立入口（移植用，不经过 Zilux2 应用外壳）。
 *
 * 画面全部由 Zilux2 的 candyWorld 绘制；这里只创建 canvas/渲染器、把封面与字体转交给引擎，
 * 并把挂载、尺寸、重绘和销毁收成一个对象。歌词、设置、封面和字体由 Folia 模组提供。
 */
import { candyWorld } from './ui/candyWorld';
import { guides } from './ui/candyGuide';
import { layouts } from './ui/candyDesign';
import { routes } from './ui/candyRoute';
import { styles } from './ui/candyMotion';
import { setCandyFont } from './candyFont';
import type { LumiereSongInput } from './ui/lyricStage';
import type { CandyOptions } from './ui/candySettings';
import type { CoverColors } from './ui/coverColors';
import type { FoliaCandyTheme } from './ui/candyFolia';

/** 引擎内置的选项名称表（与 Zilux2 同一份顺序），用于核对模组里的多语言名称。 */
export const catalog = {
    guides,
    layouts,
    routes,
    styles,
    palettes: ['随句变色', '蜜桃', '苏打', '葡萄', '芒果', '跟随封面', 'Folia 主题色'],
    reveals: ['自动混合', '逐词', '逐字母'],
};

export interface CandyEngineOptions {
    onContextLost?: () => void;
}

export function createCandyEngine(host: HTMLElement, options: CandyEngineOptions = {}) {
    const canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    canvas.style.cssText = 'display:block;width:100%;height:100%;';
    host.appendChild(canvas);
    let world: ReturnType<typeof candyWorld>;
    try {
        world = candyWorld(canvas);
    } catch (error) {
        canvas.remove();
        throw error;
    }
    const onLost = (event: Event) => {
        event.preventDefault();
        options.onContextLost?.();
    };
    canvas.addEventListener('webglcontextlost', onLost);

    return {
        canvas,
        draw(
            song: LumiereSongInput,
            ms: number,
            opts: CandyOptions,
            energy = 0,
            reduced = false,
            cover: CoverColors | null = null,
            foliaTheme: FoliaCandyTheme | null = null,
        ) {
            world.draw(song, ms, opts, energy, reduced, cover, foliaTheme);
        },
        resize(width: number, height: number) {
            world.resize(width, height);
        },
        clear() {
            world.clear();
        },
        /** 改字体：Zilux2 在每次重排时读 lyricFontStack，换字体后重建当前镜头。 */
        setFont(stack: string) {
            setCandyFont(stack);
            world.clear();
        },
        dispose() {
            canvas.removeEventListener('webglcontextlost', onLost);
            world.dispose();
            canvas.remove();
        },
    };
}

export type CandyEngine = ReturnType<typeof createCandyEngine>;
