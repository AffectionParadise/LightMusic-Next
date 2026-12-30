// SPDX-License-Identifier: AGPL-3.0-only
// 移植自 Folia 20381e2ad5faa65f5effd6419c918ab10c8d1761 · src/services/analysis/htdemucsWgsl/runtime.ts
/// <reference types="@webgpu/types" />
import {
    DEFAULT_PACING, DispatchCosts, MAX_TIMESTAMP_QUERIES, SERIAL_PACING, costSummary, createSliceQueue, durationsFromTicks, median,
    type PacedRunStats, type SlicePacing,
} from './gpuSlices';
import { buildHtdemucsGraph, type Step } from './runtimeGraph';
import {
    HTDEMUCS_SEGMENT, validateHtdemucsCreateOptions,
    type HtdemucsCreateOptions, type HtdemucsWgslManifest,
} from './runtimeContract';

export { HTDEMUCS_SEGMENT, HTDEMUCS_SOURCES } from './runtimeContract';
export type { HtdemucsCreateOptions, HtdemucsWgslManifest } from './runtimeContract';

export interface HtdemucsWgslResult {
    left: Float32Array;
    right: Float32Array;
    /** 分片间等待 GPU 的毫秒数，单片在途时为各片往返时间之和。 */
    gpuMs: number;
    /** 整轮运行耗时，单位为毫秒。 */
    wallMs: number;
    /** 已提交的命令缓冲区数。 */
    slices: number;
    /** 按节奏切片时的切分和提交方式，以及本轮刚完成的成本表。 */
    paced?: PacedRunStats;
    /** 按构建顺序返回各声源，首路与左右声道相同。 */
    stems: { left: Float32Array; right: Float32Array }[];
    /** 按需返回各阶段的中间激活值，保留通道优先顺序。 */
    stages?: Record<string, Float32Array>;
    /** 逐次调度并计时时按顺序记录各次往返耗时。 */
    timings?: { label: string; ms: number }[];
}

type RunOptions = {
    stages?: boolean; slice?: 'none' | 'stage' | 'dispatch' | 'paced'; pacing?: SlicePacing; timings?: boolean;
};

// 回读缓冲和时间戳只属于一次执行。正常读取后立即交还，异常时统一收回剩余资源。
class RunResources {
    private readonly pending = new Set<GPUBuffer | GPUQuerySet>();
    keep<T extends GPUBuffer | GPUQuerySet>(item: T): T {
        this.pending.add(item);
        return item;
    }
    release(item: GPUBuffer | GPUQuerySet) {
        if (this.pending.delete(item)) item.destroy();
    }
    clear() {
        for (const item of this.pending) this.release(item);
    }
}

/** 按设备和计算图缓存成本表，区分声源和矩阵乘法模式。同设备空闲释放后重载免于重新测量。 */
const costTables = new WeakMap<GPUDevice, Map<string, DispatchCosts>>();

export class HtdemucsWgsl {
    private constructor(
        private readonly device: GPUDevice,
        private readonly steps: Step[],
        private readonly mixBuffer: GPUBuffer,
        private readonly owned: GPUBuffer[],
        graphKey: string,
    ) {
        this.dispatches = steps.filter(step => step.kind === 'dispatch').length;
        let tables = costTables.get(device);
        if (!tables) costTables.set(device, tables = new Map<string, DispatchCosts>());
        let costs = tables.get(graphKey);
        if (!costs) tables.set(graphKey, costs = new DispatchCosts(this.dispatches));
        this.costs = costs;
    }

    private readonly dispatches: number;
    /** 首批按节奏运行时测得的各调度 GPU 成本，用于后续切片。 */
    private readonly costs: DispatchCosts;
    /** 本实例是否已上报成本表，每次加载仅记录一次。 */
    private reported = false;

    /** 模型权重、激活和统一变量占用的显存字节数，用于常驻预算。 */
    get bytes(): number {
        return this.owned.reduce((sum, buffer) => sum + buffer.size, 0);
    }

    /**
     * 按原精度上传二进制权重并构建完整计算图。source 指定分轨索引，sources 可指定多路，
     * 自动混音取四路，首路以左右声道返回。
     */
    static async create(
        device: GPUDevice,
        weights: Uint8Array,
        manifest: HtdemucsWgslManifest,
        options: HtdemucsCreateOptions = {},
    ): Promise<HtdemucsWgsl> {
        const sources = validateHtdemucsCreateOptions(device, manifest, options);
        const owned: GPUBuffer[] = [];
        // 同步建图也会抛错。所有出口都要弹出同一个校验作用域，上传完成后才交给实例持有。
        device.pushErrorScope('validation');
        try {
            let graph: ReturnType<typeof buildHtdemucsGraph> | undefined;
            try {
                graph = buildHtdemucsGraph(device, weights, manifest, sources, options.f16 ? 'f16' : 'f32', owned);
            } finally {
                const invalid = await device.popErrorScope();
                if (graph && invalid) throw new Error('htdemucs graph rejected: ' + invalid.message);
            }
            await device.queue.onSubmittedWorkDone();
            return new HtdemucsWgsl(device, graph.steps, graph.mixBuffer, owned, graph.graphKey);
        } catch (error) {
            for (const buffer of owned) buffer.destroy();
            throw error;
        }
    }

    /**
     * 每段左右声道均须有 HTDEMUCS_SEGMENT 个 44.1 kHz 采样。
     * GPU 仅能在命令缓冲间切换，故分片提交以穿插可视化帧。stage 按阶段、
     * dispatch 按调度逐片等待，paced 按实测调度成本和时间预算切片，
     * 交由 createSliceQueue 控制节奏。成本表未就绪或设备不支持时间戳时改按阶段切片并尝试测量。
     * 切片方式不影响结果。
     */
    async run(left: Float32Array, right: Float32Array, options: RunOptions = {}): Promise<HtdemucsWgslResult> {
        if (!this.owned.length) throw Error('htdemucs destroyed');
        const resources = new RunResources();
        try {
            return await this.execute(left, right, options, resources);
        } finally {
            resources.clear();
        }
    }

    private async execute(left: Float32Array, right: Float32Array, options: RunOptions, resources: RunResources): Promise<HtdemucsWgslResult> {
        const L = HTDEMUCS_SEGMENT;
        if (left.length !== L || right.length !== L) throw new Error(`htdemucs segment must be ${L} samples per channel, got ${left.length} and ${right.length}`);
        const { device } = this;
        device.queue.writeBuffer(this.mixBuffer, 0, left.buffer, left.byteOffset, left.byteLength);
        device.queue.writeBuffer(this.mixBuffer, L * 4, right.buffer, right.byteOffset, right.byteLength);

        const slice = options.slice ?? 'none';
        const paced = slice === 'paced';
        const pacing = paced ? options.pacing ?? DEFAULT_PACING : SERIAL_PACING;
        let noTimestamps = false;
        if (paced && this.costs.wanted && (!device.features.has('timestamp-query') || this.dispatches * 2 > MAX_TIMESTAMP_QUERIES)) {
            this.costs.giveUp();
            noTimestamps = true;
        }
        const profiling = paced && this.costs.wanted;
        const querySet = profiling ? resources.keep(device.createQuerySet({ type: 'timestamp', count: this.dispatches * 2 })) : null;
        const cuts = paced ? this.costs.cutsFor(pacing.sliceMs) : null;
        // 按阶段切片时一片可能涵盖整个变换器层，只允许一片在途。
        const queue = createSliceQueue(device.queue, paced && !cuts ? { ...pacing, inFlight: 1 } : pacing);

        let encoder = device.createCommandEncoder();
        let pass: GPUComputePassEncoder | null = null;
        /** 编码器是否含上次提交后新增的命令。 */
        let recorded = false;
        const readbacks: { name: string; buffer: GPUBuffer }[] = [];
        const submit = async (last = false) => {
            pass?.end();
            pass = null;
            const commands = encoder.finish();
            encoder = device.createCommandEncoder();
            recorded = false;
            const started = performance.now();
            await queue.submit(commands, last);
            return performance.now() - started;
        };
        const timings: { label: string; ms: number }[] = [];
        let lastLabel = '';
        let index = 0;
        const wallStarted = performance.now();
        for (const step of this.steps) {
            if (slice === 'dispatch' && pass) {
                const took = await submit();
                if (options.timings) timings.push({ label: lastLabel, ms: took });
            }
            if (step.kind === 'dispatch') {
                if (cuts?.has(index) && recorded) await submit();
                lastLabel = step.label;
                if (querySet) {
                    pass?.end();
                    pass = encoder.beginComputePass({ timestampWrites: { querySet, beginningOfPassWriteIndex: index * 2, endOfPassWriteIndex: index * 2 + 1 } });
                }
                pass ??= encoder.beginComputePass();
                pass.setPipeline(step.pipeline);
                pass.setBindGroup(0, step.group);
                pass.dispatchWorkgroups(...step.count);
                index += 1;
                recorded = true;
                continue;
            }
            if (step.kind === 'copy') {
                pass?.end();
                pass = null;
                encoder.copyBufferToBuffer(step.from, 0, step.to, 0, step.bytes);
                recorded = true;
                continue;
            }
            const atStages = slice === 'stage' || (paced && !cuts);
            if (atStages && step.name !== 'out' && recorded) await submit();
            if (!options.stages && step.name !== 'out') continue;
            pass?.end();
            pass = null;
            const readback = resources.keep(device.createBuffer({ size: step.floats * 4, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST }));
            encoder.copyBufferToBuffer(step.buffer, 0, readback, 0, step.floats * 4);
            readbacks.push({ name: step.name, buffer: readback });
        }
        let timestamps: GPUBuffer | null = null;
        if (querySet) {
            pass?.end();
            pass = null;
            const bytes = this.dispatches * 16;
            const resolved = resources.keep(device.createBuffer({ size: bytes, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC }));
            timestamps = resources.keep(device.createBuffer({ size: bytes, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST }));
            encoder.resolveQuerySet(querySet, 0, this.dispatches * 2, resolved, 0);
            encoder.copyBufferToBuffer(resolved, 0, timestamps, 0, bytes);
            await submit(true);
            resources.release(resolved);
            resources.release(querySet);
        } else {
            await submit(true);
        }
        const wallMs = performance.now() - wallStarted;

        let costs: PacedRunStats['costs'];
        if (timestamps) {
            await timestamps.mapAsync(GPUMapMode.READ);
            this.costs.record(durationsFromTicks(new BigInt64Array(timestamps.getMappedRange()), this.dispatches));
            resources.release(timestamps);
        }
        // 每个实例仅报告一次成本表，在表完成时或首次复用设备缓存时上报。
        const table = paced ? this.costs.costs : null;
        if (table && !this.reported) {
            costs = costSummary(table, pacing.sliceMs);
            this.reported = true;
        }
        if (paced && this.costs.unusable) noTimestamps = true;

        const stages: Record<string, Float32Array> = {};
        for (const { name, buffer } of readbacks) {
            await buffer.mapAsync(GPUMapMode.READ);
            stages[name] = new Float32Array(buffer.getMappedRange().slice(0));
            resources.release(buffer);
        }
        const out = stages.out;
        if (!options.stages) delete stages.out;
        const stems = Array.from({ length: out.length / (2 * L) }, (_, index) => ({
            left: out.subarray(index * 2 * L, index * 2 * L + L),
            right: out.subarray(index * 2 * L + L, (index + 1) * 2 * L),
        }));
        return {
            left: stems[0].left,
            right: stems[0].right,
            stems,
            gpuMs: queue.waitedMs,
            wallMs,
            slices: queue.slices,
            ...(paced ? {
                paced: {
                    slices: queue.slices,
                    sliceMs: pacing.sliceMs,
                    byCosts: cuts !== null,
                    inFlight: cuts ? pacing.inFlight : 1,
                    pacedInFlight: pacing.inFlight,
                    roundTripMs: median(queue.roundTrips),
                    ...(costs ? { costs } : {}),
                    ...(noTimestamps ? { noTimestamps } : {}),
                },
            } : {}),
            ...(options.stages ? { stages } : {}),
            ...(options.timings ? { timings } : {}),
        };
    }

    destroy(): void {
        for (const buffer of this.owned.splice(0)) buffer.destroy();
    }
}
