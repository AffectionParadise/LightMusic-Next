// SPDX-License-Identifier: AGPL-3.0-only
// 移植自 Folia 20381e2ad5faa65f5effd6419c918ab10c8d1761 · src/services/analysis/gpuSlices.ts
/// <reference types="@webgpu/types" />

// 统一三种 WebGPU 分析任务的分片节奏。GPU 只能在命令缓冲区之间切换，拆分提交才能穿插可视化帧。
// 旧算法按提交至完成的往返时间切片。在 Windows 的 Dawn 与 D3D12 下，
// 该值主要反映 GPU 进程响应等待，空闲时约 3 毫秒，120 Hz 显示忙时约 17 至 25 毫秒，
// 导致每片仅一次调度。2026 年 11 月 14 日的用户日志和 RTX 5070 Ti 复现显示，
// 3.9 秒的片段耗时从约 0.1 秒增至 3 至 16 秒，M4 上则正常。
// 改用 DispatchCosts 根据首轮时间戳估算 GPU 成本。上一片完成或下一帧到来即可提交，
// 队列上限为 inFlight。回调及时则逐片执行，回调滞后时也能保持 GPU 忙碌。分片不改变调度顺序和结果。

export interface SlicePacing {
    /** 按调度实测成本确定的每片 GPU 时间预算，单位为毫秒。 */
    sliceMs: number;
    /** 同时排队的分片数，设为 1 时逐片等待。 */
    inFlight: number;
    /** 下一显示帧到来时完成，允许多片在途时也可提交新片。 */
    frame?: () => Promise<void>;
}

/** 分片队列仅依赖 GPUQueue 的提交接口，测试也只需模拟此部分。 */
export interface SubmitQueue {
    submit(commandBuffers: Iterable<GPUCommandBuffer>): void;
    onSubmittedWorkDone(): Promise<void>;
}

export interface SliceQueue {
    /** 提交一片，允许记录下一片时返回。末片须等全部完成。 */
    submit(commands: GPUCommandBuffer, last?: boolean): Promise<void>;
    /** 已提交的分片数。 */
    readonly slices: number;
    /** 提交时累计等待的毫秒数。 */
    readonly waitedMs: number;
    /** 按完成顺序记录每片的往返耗时，单位为毫秒。 */
    readonly roundTrips: readonly number[];
}

/** 未启用节奏控制时逐片提交并等待。 */
export const SERIAL_PACING: SlicePacing = { sliceMs: Infinity, inFlight: 1 };
/** 默认按 120 Hz 下四分之一帧的时长逐片执行。 */
export const DEFAULT_PACING: SlicePacing = { sliceMs: 2, inFlight: 1 };
/** WebGPU 单个查询集的容量上限，每次调度测量占两项。 */
export const MAX_TIMESTAMP_QUERIES = 4096;

/** 按配置提交。并发为一时逐片等待，否则上一片完成或新帧到达即可继续，但不能超过并发上限，末片等待所有任务完成。 */
export const createSliceQueue = (queue: SubmitQueue, pacing: SlicePacing = SERIAL_PACING): SliceQueue => {
    const inFlight = Math.max(1, Math.floor(pacing.inFlight));
    const pending: Promise<void>[] = [];
    const roundTrips: number[] = [];
    let unfinished = 0;
    let slices = 0;
    let waitedMs = 0;
    return {
        async submit(commands, last = false) {
            const started = performance.now();
            queue.submit([commands]);
            slices += 1;
            unfinished += 1;
            const done = queue.onSubmittedWorkDone().then(() => {
                unfinished -= 1;
                roundTrips.push(performance.now() - started);
            });
            // 运行抛错后无人等待的分片也须处理拒绝。
            done.catch(() => undefined);
            pending.push(done);
            try {
                if (last) {
                    await Promise.all(pending.splice(0));
                    return;
                }
                if (inFlight > 1 && pacing.frame) await Promise.race([done, pacing.frame()]);
                else if (inFlight === 1) await done;
                while (unfinished >= inFlight) await pending.shift();
            } finally {
                waitedMs += performance.now() - started;
            }
        },
        get slices() { return slices; },
        get waitedMs() { return waitedMs; },
        get roundTrips() { return roundTrips; },
    };
};

/** 按顺序累加成本，在下一调度将超过预算时切片。单次调度超限则独占一片，继续细分需拆分内核。 */
export const planCuts = (costs: ArrayLike<number>, sliceMs: number): Set<number> => {
    const cuts = new Set<number>();
    let sum = 0;
    for (let index = 0; index < costs.length; index += 1) {
        const cost = costs[index];
        if (sum > 0 && sum + cost > sliceMs) {
            cuts.add(index);
            sum = 0;
        }
        sum += cost;
    }
    return cuts;
};

/** 参与成本均值计算的运行次数，首轮后即可使用。 */
const PROFILE_RUNS = 2;

/**
 * 按计算图统计前 PROFILE_RUNS 轮每次调度的 GPU 均值。
 * Chromium 将时间戳量化到 100 微秒，取最小值会低估。首轮按阶段切片，第二轮起按表切片并继续采样。
 * 首轮数据缺失或驱动返回全零时永久按阶段切片，后续异常只丢弃当轮。按设备和计算图缓存，
 * 模型空闲释放后重新加载无需再测。
 */
export class DispatchCosts {
    private sums: Float64Array | null = null;
    private runs = 0;
    private broken = false;
    private cuts: { sliceMs: number; at: Set<number> } | null = null;

    constructor(private readonly dispatches: number) {}

    /** 下轮是否采样。 */
    get wanted(): boolean {
        return !this.broken && this.runs < PROFILE_RUNS;
    }

    /** 首轮采样后的平均成本，未就绪时为空。 */
    get costs(): Float64Array | null {
        if (this.broken || this.runs === 0 || !this.sums) return null;
        return this.sums.map(sum => sum / this.runs);
    }

    /** 时间戳不可用时永久按阶段边界切片。 */
    get unusable(): boolean {
        return this.broken;
    }

    /** 按调度顺序记录单轮耗时，单位为毫秒。 */
    record(durations: ArrayLike<number>): void {
        if (this.broken || this.runs >= PROFILE_RUNS) return;
        let total = 0;
        let valid = durations.length === this.dispatches;
        for (let index = 0; valid && index < durations.length; index += 1) {
            const ms = durations[index];
            if (!Number.isFinite(ms) || ms < 0) valid = false;
            total += ms;
        }
        if (!valid || total <= 0) {
            if (this.runs === 0) this.broken = true;
            return;
        }
        this.sums ??= new Float64Array(this.dispatches);
        for (let index = 0; index < durations.length; index += 1) this.sums[index] += durations[index];
        this.runs += 1;
        this.cuts = null;
    }

    /** 设备不支持时间戳查询或计算图超限时标记成本表不可用。 */
    giveUp(): void {
        this.broken = true;
    }

    /** 按时间预算计算各片起点，无成本表时返回空值。 */
    cutsFor(sliceMs: number): Set<number> | null {
        const costs = this.costs;
        if (!costs) return null;
        if (this.cuts?.sliceMs !== sliceMs) this.cuts = { sliceMs, at: planCuts(costs, sliceMs) };
        return this.cuts.at;
    }
}

/** 根据各调度成对的起止时间戳计算耗时，单位为毫秒。 */
export const durationsFromTicks = (ticks: BigInt64Array, dispatches: number): Float64Array => {
    const durations = new Float64Array(dispatches);
    for (let index = 0; index < dispatches; index += 1) durations[index] = Number(ticks[index * 2 + 1] - ticks[index * 2]) / 1e6;
    return durations;
};

/** 取中位数，空集返回零。 */
export const median = (values: readonly number[]): number => {
    if (!values.length) return 0;
    const sorted = [...values].sort((a, b) => a - b);
    return sorted[sorted.length >> 1];
};

/** 供调用方记录的单轮运行报告。 */
export interface PacedRunStats {
    slices: number;
    /** 每片请求的 GPU 时长，单位为毫秒。 */
    sliceMs: number;
    /** 本轮是否按成本表切片，否则按阶段边界切片。 */
    byCosts: boolean;
    /** 本轮同时排队的分片数，按阶段切片时为一。 */
    inFlight: number;
    /** 按成本表切片时配置的并发数。 */
    pacedInFlight: number;
    /** 本轮分片往返耗时的中位数，单位为毫秒。 */
    roundTripMs: number;
    /** 成本表完成当轮记录调度次数、GPU 总耗时、最长耗时及按预算计算的后续分片数。 */
    costs?: { dispatches: number; totalMs: number; longestMs: number; slices: number };
    /** 本轮发现时间戳不可用时设置。 */
    noTimestamps?: boolean;
}

/** 成本表刚就绪时按分片时间预算汇总成本。 */
export const costSummary = (costs: Float64Array, sliceMs: number): NonNullable<PacedRunStats['costs']> => {
    let total = 0;
    let longest = 0;
    for (const ms of costs) {
        total += ms;
        longest = Math.max(longest, ms);
    }
    return { dispatches: costs.length, totalMs: total, longestMs: longest, slices: planCuts(costs, sliceMs).size + 1 };
};
