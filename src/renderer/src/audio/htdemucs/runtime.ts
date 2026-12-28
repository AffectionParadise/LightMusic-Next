// SPDX-License-Identifier: AGPL-3.0-only
// 移植自 Folia 20381e2ad5faa65f5effd6419c918ab10c8d1761 · src/services/analysis/htdemucsWgsl/runtime.ts
/// <reference types="@webgpu/types" />
import {
    DEFAULT_PACING, DispatchCosts, MAX_TIMESTAMP_QUERIES, SERIAL_PACING, costSummary, createSliceQueue, durationsFromTicks, median,
    type PacedRunStats, type SlicePacing,
} from './gpuSlices';
import {
    ADD, ATTN_SOFTMAX, GEMM_GELU, GEMM_RESIDUAL, GLU, GN_GLU_RESIDUAL, GN_INPLACE, ISTFT_A, ISTFT_B, LAYER_NORM, NORMALIZE, OVERLAP_ADD,
    STATS_FINAL, STATS_PARTIAL, STFT_A, STFT_B, TWIDDLE_N, attnOutSource, attnScoresSource, gemmSource, gemmTrSource, type GemmMode,
} from './kernels';

// 用 WebGPU 对 44.1 kHz 双声道混音的 172032 个采样执行一段 htdemucs，
// 默认输出鼓分轨。逐步复现 htdemucs.onnx 的短时傅里叶变换与归一化、每个分支四层编码、
// 五层交叉变换器、各四层解码、逆变换和双分支求和。图固定，创建时准备全部管线、缓冲与绑定，运行时只上传混音、
// 记录调度并回读分轨。
// 不论选择哪路输出都须运行完整网络，仅指定声源需要逆变换及重叠相加。
// @note 从分析服务第三阶段起（docs/analysis-service-plan.md），
// sources 支持多路输出。
// 自动混音需要四路，鼓击检测只取鼓。各路依次执行逆变换和重叠相加并写入独立区域，首路仍用左右声道返回，
// 仅增加少量调度。
// 支持 shader-f16 时，每 16 项半精度乘加后以单精度累积并存储激活值，M4 上约快一成，
// 鼓击结果保持一致。

export const HTDEMUCS_SEGMENT = 172032;
/** 按计算图顺序排列的声源。 */
export const HTDEMUCS_SOURCES = ['drums', 'bass', 'other', 'vocals'] as const;
const FRAMES = 168;
const FREQ_TOKENS = 8;
const BINS = 2048;
const DIM = 512;
const HEADS = 8;
/** 每批注意力头数。频域分支 1344 个词元的四头得分占 29 MB，分批便于切片。 */
const HEADS_PER_DISPATCH = 4;

export interface HtdemucsWgslManifest {
    segment: number;
    /** 仅半精度导出中原本就以半精度存储的张量标记为 f16。 */
    tensors: Record<string, { byte_offset: number; shape: number[]; dtype: 'f32' | 'f16' }>;
    bytes: number;
}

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

interface Binding { buffer: GPUBuffer; offset?: number; size?: number }
type Step =
    | { kind: 'dispatch'; label: string; pipeline: GPUComputePipeline; group: GPUBindGroup; count: [number, number, number] }
    | { kind: 'copy'; from: GPUBuffer; to: GPUBuffer; bytes: number }
    | { kind: 'stage'; name: string; buffer: GPUBuffer; floats: number };

const product = (shape: number[]) => shape.reduce((a, b) => a * b, 1);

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
        options: { source?: number; sources?: number[]; f16?: boolean } = {},
    ): Promise<HtdemucsWgsl> {
        if (manifest.segment !== HTDEMUCS_SEGMENT) throw new Error(`htdemucs weights are for a ${manifest.segment}-sample segment, not ${HTDEMUCS_SEGMENT}`);
        if (options.f16 && !device.features.has('shader-f16')) throw new Error('htdemucs f16 needs a device opened with shader-f16');
        const sources = options.sources ?? [options.source ?? 0];
        if (sources.length === 0 || sources.some(source => !(source >= 0 && source < HTDEMUCS_SOURCES.length))) throw new Error(`htdemucs sources must be indices into ${HTDEMUCS_SOURCES.join(', ')}, got ${sources.join(', ')}`);
        const mode: GemmMode = options.f16 ? 'f16' : 'f32';
        const ATTN_SCORES = attnScoresSource(mode);
        const ATTN_OUT = attnOutSource(mode);
        // 着色器或绑定不受支持时在创建阶段就报错。
        device.pushErrorScope('validation');
        const L = HTDEMUCS_SEGMENT;
        const owned: GPUBuffer[] = [];
        const storage = (floats: number) => {
            const buffer = device.createBuffer({
                size: Math.max(16, Math.ceil(floats) * 4),
                usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST,
            });
            owned.push(buffer);
            return buffer;
        };

        const weightBuffer = storage(Math.ceil(weights.byteLength / 4));
        device.queue.writeBuffer(weightBuffer, 0, weights.buffer, weights.byteOffset, weights.byteLength);
        const entry = (name: string) => {
            const found = manifest.tensors[name];
            if (!found) throw new Error(`htdemucs weights: missing tensor ${name}`);
            return found;
        };
        const tensor = (name: string): Binding => {
            const { byte_offset: offset, shape, dtype } = entry(name);
            const bytes = product(shape) * (dtype === 'f16' ? 2 : 4);
            return { buffer: weightBuffer, offset, size: Math.ceil(bytes / 4) * 4 };
        };
        const isHalf = (name: string) => entry(name).dtype === 'f16';
        const rows = (name: string) => entry(name).shape[0];

        const twiddles = new Float32Array(TWIDDLE_N * 2);
        for (let j = 0; j < TWIDDLE_N; j += 1) {
            twiddles[j * 2] = Math.cos((2 * Math.PI * j) / TWIDDLE_N);
            twiddles[j * 2 + 1] = Math.sin((2 * Math.PI * j) / TWIDDLE_N);
        }
        const tw = storage(twiddles.length);
        device.queue.writeBuffer(tw, 0, twiddles);

        // 第 i 层编码器频域激活为 [48×2^i,2048/4^(i+1),168]，
        // 时域为 [48×2^i,1,172032/4^(i+1)]，临时缓冲按最宽层分配。
        const top = 48 * (BINS / 4) * FRAMES;                  // [48, 512, 168]
        const mixBuffer = storage(2 * L);
        const outBuffer = storage(2 * L * sources.length);
        const mixStats = storage(4);
        const specStats = storage(4);
        const scratchStats = storage(4 * BINS);
        const partial = storage(4096);
        const zeros = storage(64);
        const dft = storage(2 * FRAMES * 4096 * 2);
        const xin = storage(4 * BINS * FRAMES);
        const stream = storage(top);
        const hidden = storage(top / 8);
        const wide = storage(2 * top);
        const ping = [storage(16 * BINS * FRAMES), storage(16 * BINS * FRAMES)];
        const freqOut = storage(16 * BINS * FRAMES);
        const timeOut = storage(8 * L);
        const frames = storage(2 * FRAMES * 4096);
        const skips: GPUBuffer[] = [];
        const tskips: GPUBuffer[] = [];
        for (let i = 0; i < 4; i += 1) {
            skips.push(storage(48 * 2 ** i * (BINS / 4 ** (i + 1)) * FRAMES));
            tskips.push(storage(48 * 2 ** i * (L / 4 ** (i + 1))));
        }
        const nf = FREQ_TOKENS * FRAMES;
        const nt = L / 256;
        const xf = storage(DIM * nf);
        const xt = storage(DIM * nt);
        const normF = storage(DIM * nf);
        const normT = storage(DIM * nt);
        const otherF = storage(DIM * nf);
        const otherT = storage(DIM * nt);
        const qkvF = storage(3 * DIM * nf);
        const qkvT = storage(3 * DIM * nt);
        const kvF = storage(2 * DIM * nt);   // 由时域词元生成频域分支的键和值。
        const kvT = storage(2 * DIM * nf);
        const attF = storage(DIM * nf);
        const attT = storage(DIM * nt);
        const ff = storage(4 * DIM * nf);
        const scores = storage(HEADS_PER_DISPATCH * nf * nf);

        const pipelines = new Map<string, GPUComputePipeline>();
        const pipeline = (code: string) => {
            let found = pipelines.get(code);
            if (!found) {
                found = device.createComputePipeline({ layout: 'auto', compute: { module: device.createShaderModule({ code }), entryPoint: 'main' } });
                pipelines.set(code, found);
            }
            return found;
        };
        const uniform = (values: number[]) => {
            const data = new Uint32Array(Math.ceil(values.length / 4) * 4);
            data.set(values);
            const buffer = device.createBuffer({ size: data.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
            device.queue.writeBuffer(buffer, 0, data);
            owned.push(buffer);
            return buffer;
        };

        const steps: Step[] = [];
        /** 为后续调度标记所属网络阶段，便于计时。 */
        let scope = 'input';
        const kernelNames = new Map<string, string>([
            [ADD, 'add'], [ATTN_OUT, 'attn_out'], [ATTN_SCORES, 'attn_scores'], [ATTN_SOFTMAX, 'softmax'], [GLU, 'glu'], [GN_GLU_RESIDUAL, 'gn_glu'], [GN_INPLACE, 'gn'], [ISTFT_A, 'istft_a'],
            [ISTFT_B, 'istft_b'], [LAYER_NORM, 'layer_norm'], [NORMALIZE, 'normalize'], [OVERLAP_ADD, 'overlap_add'],
            [STATS_FINAL, 'stats_final'], [STATS_PARTIAL, 'stats'], [STFT_A, 'stft_a'], [STFT_B, 'stft_b'],
        ]);
        const dispatch = (code: string, bindings: Array<Binding | GPUBuffer>, params: number[], count: [number, number, number], detail = '') => {
            const compute = pipeline(code);
            const entries = [...bindings, uniform(params)].map((resource, binding) => ({
                binding, resource: resource instanceof GPUBuffer ? { buffer: resource } : resource,
            }));
            const label = `${scope} ${kernelNames.get(code) ?? 'gemm'}${detail ? ` ${detail}` : ''}`;
            steps.push({ kind: 'dispatch', label, pipeline: compute, group: device.createBindGroup({ layout: compute.getBindGroupLayout(0), entries }), count });
        };
        /** 每组 256 个元素，超出单维限制时折为二维。 */
        const flat = (n: number): [number, number, number] => {
            const groups = Math.ceil(n / 256);
            const x = Math.min(groups, 32768);
            return [x, Math.ceil(groups / x), 1];
        };
        const stage = (name: string, buffer: GPUBuffer, floats: number) => steps.push({ kind: 'stage', name, buffer, floats });

        /** 每组统计 c × inner 个值的均值和离散程度并写入目标，索引为 ch*cs+g*gs+i。 */
        const statsOf = (input: GPUBuffer, target: GPUBuffer, groups: number, c: number, inner: number, cs: number, gs: number, final: 1 | 2) => {
            const n = c * inner;
            const parts = Math.max(1, Math.min(256, Math.floor(4096 / groups), Math.ceil(n / 16384)));
            dispatch(STATS_PARTIAL, [input, target, partial], [parts, c, inner, cs, gs, 0], [parts, groups, 1]);
            dispatch(STATS_FINAL, [partial, target], [parts, n, 0], [groups, 1, 1]);
            dispatch(STATS_PARTIAL, [input, target, partial], [parts, c, inner, cs, gs, 1], [parts, groups, 1]);
            dispatch(STATS_FINAL, [partial, target], [parts, n, final], [groups, 1, 1]);
        };
        /** 分组归一化可按高度逐行或按整个张量统计。 */
        const groupStats = (input: GPUBuffer, c: number, h: number, w: number, perH: boolean) => {
            if (perH) statsOf(input, scratchStats, h, c, w, h * w, w, 1);
            else statsOf(input, scratchStats, 1, 1, c * h * w, 0, 0, 1);
        };

        interface Geometry { hin: number; win: number; kh: number; kw: number; sh?: number; sw?: number; ph?: number; pw?: number; dh?: number; dw?: number }
        /** 对输入执行指定二维卷积，返回输出高度和宽度。 */
        const conv = (input: GPUBuffer, name: string, output: GPUBuffer, g: Geometry, flags = 0, side: Binding | GPUBuffer = zeros) => {
            const { sh = 1, sw = 1, ph = 0, pw = 0, dh = 1, dw = 1 } = g;
            const m = rows(`${name}.w`);
            const k = entry(`${name}.w`).shape[1];
            const cin = k / (g.kh * g.kw);
            const hout = Math.floor((g.hin + 2 * ph - dh * (g.kh - 1) - 1) / sh) + 1;
            const wout = Math.floor((g.win + 2 * pw - dw * (g.kw - 1) - 1) / sw) + 1;
            dispatch(gemmSource(isHalf(`${name}.w`), mode), [input, tensor(`${name}.w`), tensor(`${name}.b`), side, output],
                [m, k, cin, g.kh, g.kw, sh, sw, ph, pw, dh, dw, g.hin, g.win, hout, wout, flags],
                [Math.ceil((hout * wout) / 64), Math.ceil(m / 64), 1], name.split('.').slice(1).join('.'));
            return [hout, wout] as const;
        };
        /** 沿高度或宽度转置卷积，按原计算图裁切。 */
        const convTr = (input: GPUBuffer, name: string, output: GPUBuffer, hin: number, win: number, axis: 0 | 1, flags: number) => {
            const m = rows(`${name}.w`);
            const k = entry(`${name}.w`).shape[1];
            const n = axis === 0 ? (hin + 1) * win : hin * (win + 1);
            dispatch(gemmTrSource(isHalf(`${name}.w`), mode), [input, tensor(`${name}.w`), tensor(`${name}.b`), output],
                [m, k, k / 2, hin, win, axis, flags], [Math.ceil(n / 64), Math.ceil(m / 64), 1], 'tr');
        };

        /** 对数据流执行 DConv 两层残差，频域分支按高度逐行归一化。 */
        const dconv = (prefix: string, c: number, h: number, w: number, perH: boolean) => {
            for (let j = 0; j < 2; j += 1) {
                const p = `${prefix}.dc${j}`;
                const d = 2 ** j;
                const hid = rows(`${p}.c1.w`);
                conv(stream, `${p}.c1`, hidden, { hin: h, win: w, kh: 1, kw: 3, pw: d, dw: d });
                groupStats(hidden, hid, h, w, perH);
                dispatch(GN_INPLACE, [hidden, scratchStats, tensor(`${p}.n1.g`), tensor(`${p}.n1.b`)], [hid, h, w, perH ? 1 : 0, 1], flat(hid * h * w));
                conv(hidden, `${p}.c2`, wide, { hin: h, win: w, kh: 1, kw: 1 });
                groupStats(wide, 2 * c, h, w, perH);
                dispatch(GN_GLU_RESIDUAL, [wide, scratchStats, tensor(`${p}.n2.g`), tensor(`${p}.n2.b`), tensor(`${p}.ls`), stream],
                    [c, h, w, perH ? 1 : 0], flat(c * h * w));
            }
        };

        // 时域输入按混音自身均值和无偏标准差归一化，末层解码前暂存于空闲的 timeOut。
        const tIn = timeOut;
        statsOf(mixBuffer, mixStats, 1, 1, 2 * L, 0, 0, 2);
        steps.push({ kind: 'copy', from: mixBuffer, to: tIn, bytes: 2 * L * 4 });
        dispatch(NORMALIZE, [tIn, mixStats], [2 * L], flat(2 * L));

        // 频域输入为归一化后的短时傅里叶变换，实部与虚部分通道存放。
        dispatch(STFT_A, [mixBuffer, tensor('stft.window'), tw, dft], [FRAMES, L], [1, 64, 2 * FRAMES]);
        dispatch(STFT_B, [dft, tw, xin], [FRAMES], [1, 64, 2 * FRAMES]);
        statsOf(xin, specStats, 1, 1, 4 * BINS * FRAMES, 0, 0, 2);
        dispatch(NORMALIZE, [xin, specStats], [4 * BINS * FRAMES], flat(4 * BINS * FRAMES));
        stage('norm_spec', xin, 4 * BINS * FRAMES);

        let tCur = tIn;
        let fCur = xin;
        let tLen = L;
        let fBins = BINS;
        for (let i = 0; i < 4; i += 1) {
            const c = 48 * 2 ** i;
            scope = `tenc${i}`;
            // 时域先做核长 8、步长 4 的卷积及 GELU，再做 DConv、1 × 1 重写和 GLU。
            const [, tl] = conv(tCur, `tenc${i}.conv`, stream, { hin: 1, win: tLen, kh: 1, kw: 8, sw: 4, pw: 2 }, GEMM_GELU);
            tLen = tl;
            dconv(`tenc${i}`, c, 1, tLen, false);
            conv(stream, `tenc${i}.rw`, wide, { hin: 1, win: tLen, kh: 1, kw: 1 });
            dispatch(GLU, [wide, zeros, tskips[i]], [c, 1, tLen, 0], flat(c * tLen));
            stage(`tenc${i}`, tskips[i], c * tLen);
            tCur = tskips[i];
            scope = `enc${i}`;
            // 频域先做核为 (8,1)、步长 (4,1) 的卷积及 GELU，逐频率执行 DConv、重写和 GLU，
            // 首层后加入嵌入。
            const [fb] = conv(fCur, `enc${i}.conv`, stream, { hin: fBins, win: FRAMES, kh: 8, kw: 1, sh: 4, ph: 2 }, GEMM_GELU);
            fBins = fb;
            dconv(`enc${i}`, c, fBins, FRAMES, true);
            conv(stream, `enc${i}.rw`, wide, { hin: fBins, win: FRAMES, kh: 1, kw: 1 });
            dispatch(GLU, [wide, i === 0 ? tensor('freq_emb') : zeros, skips[i]], [c, fBins, FRAMES, i === 0 ? 1 : 0], flat(c * fBins * FRAMES));
            stage(`enc${i}`, skips[i], c * fBins * FRAMES);
            fCur = skips[i];
        }

        // 交叉变换器处理 512 维词元，频域按频率和时间展开，时域按时间展开。
        scope = 'tf_in';
        conv(skips[3], 'up', normF, { hin: 1, win: nf, kh: 1, kw: 1 });
        conv(tskips[3], 'up_t', normT, { hin: 1, win: nt, kh: 1, kw: 1 });
        dispatch(LAYER_NORM, [normF, tensor('norm_in.g'), tensor('norm_in.b'), tensor('pos'), xf], [DIM, nf, 1], [Math.ceil(nf / 64), 1, 1]);
        dispatch(LAYER_NORM, [normT, tensor('norm_in_t.g'), tensor('norm_in_t.b'), tensor('pos_t'), xt], [DIM, nt, 1], [Math.ceil(nt / 64), 1, 1]);
        stage('tf_in', xf, DIM * nf);
        stage('tf_in_t', xt, DIM * nt);
        const layerNorm = (input: GPUBuffer, name: string, output: GPUBuffer, n: number) =>
            dispatch(LAYER_NORM, [input, tensor(`${name}.g`), tensor(`${name}.b`), zeros, output], [DIM, n, 0], [Math.ceil(n / 64), 1, 1]);
        const linear = (input: GPUBuffer, name: string, output: GPUBuffer, n: number, flags = 0, side: Binding | GPUBuffer = zeros) =>
            conv(input, name, output, { hin: 1, win: n, kh: 1, kw: 1 }, flags, side);
        /** 按 HEADS_PER_DISPATCH 分批复用得分缓冲，计算得分、softmax 和加权和。 */
        const attention = (q: GPUBuffer, kv: GPUBuffer, out: GPUBuffer, nq: number, nk: number, rowsQ: number, rowsK: number, rowsV: number) => {
            for (let head = 0; head < HEADS; head += HEADS_PER_DISPATCH) {
                const heads = `heads ${head}-${head + HEADS_PER_DISPATCH - 1}`;
                dispatch(ATTN_SCORES, [q, kv, scores], [nq, nk, rowsQ, rowsK, head], [Math.ceil(nk / 64), Math.ceil(nq / 64), HEADS_PER_DISPATCH], heads);
                const rowCount = HEADS_PER_DISPATCH * nq;
                const x = Math.min(rowCount, 32768);
                dispatch(ATTN_SOFTMAX, [scores], [nk], [x, Math.ceil(rowCount / x), 1], heads);
                dispatch(ATTN_OUT, [scores, kv, out], [nq, nk, rowsV, head], [1, Math.ceil(nq / 64), HEADS_PER_DISPATCH], heads);
            }
        };
        /** 对数据流 x 执行第 p 层前馈部分和输出归一化。 */
        const feedForward = (x: GPUBuffer, p: string, n: number, norm: GPUBuffer) => {
            layerNorm(x, `${p}.nf`, norm, n);
            linear(norm, `${p}.ff1`, ff, n, GEMM_GELU);
            linear(ff, `${p}.ff2`, x, n, GEMM_RESIDUAL, tensor(`${p}.g2`));
            statsOf(x, scratchStats, 1, 1, DIM * n, 0, 0, 1);
            dispatch(GN_INPLACE, [x, scratchStats, tensor(`${p}.no.g`), tensor(`${p}.no.b`)], [DIM, 1, n, 0, 0], flat(DIM * n));
        };
        for (let layer = 0; layer < 5; layer += 1) {
            const pf = `tf${layer}`;
            const pt = `tft${layer}`;
            scope = pf;
            if (layer % 2 === 0) {
                for (const [x, p, n, norm, qkv, att] of [[xf, pf, nf, normF, qkvF, attF], [xt, pt, nt, normT, qkvT, attT]] as const) {
                    layerNorm(x, `${p}.n1`, norm, n);
                    linear(norm, `${p}.qkv`, qkv, n);
                    attention(qkv, qkv, att, n, n, 0, DIM, 2 * DIM);
                    linear(att, `${p}.out`, x, n, GEMM_RESIDUAL, tensor(`${p}.g1`));
                    feedForward(x, p, n, norm);
                }
            } else {
                // 先从两路原始数据计算查询、键和值，再同时更新两个分支。
                layerNorm(xf, `${pf}.n1`, normF, nf);
                linear(normF, `${pf}.q`, qkvF, nf);
                layerNorm(xt, `${pf}.nkv`, otherT, nt);
                linear(otherT, `${pf}.kv`, kvF, nt);
                layerNorm(xt, `${pt}.n1`, normT, nt);
                linear(normT, `${pt}.q`, qkvT, nt);
                layerNorm(xf, `${pt}.nkv`, otherF, nf);
                linear(otherF, `${pt}.kv`, kvT, nf);
                attention(qkvF, kvF, attF, nf, nt, 0, 0, DIM);
                attention(qkvT, kvT, attT, nt, nf, 0, 0, DIM);
                linear(attF, `${pf}.out`, xf, nf, GEMM_RESIDUAL, tensor(`${pf}.g1`));
                linear(attT, `${pt}.out`, xt, nt, GEMM_RESIDUAL, tensor(`${pt}.g1`));
                feedForward(xf, pf, nf, normF);
                feedForward(xt, pt, nt, normT);
            }
            stage(`tf${layer}`, xf, DIM * nf);
            stage(`tft${layer}`, xt, DIM * nt);
        }

        // 解码依次叠加跳跃连接、重写（频域 3 × 3，时域 3）、GLU、DConv 和转置卷积，末层省略 GELU。
        let cur = ping[0];
        scope = 'dec0';
        linear(xf, 'down', cur, nf);
        for (let i = 0; i < 4; i += 1) {
            const c = 48 * 2 ** (3 - i);
            scope = `dec${i}`;
            const plane = fBins * FRAMES;
            dispatch(ADD, [cur, skips[3 - i]], [c * plane], flat(c * plane));
            conv(cur, `dec${i}.rw`, wide, { hin: fBins, win: FRAMES, kh: 3, kw: 3, ph: 1, pw: 1 });
            dispatch(GLU, [wide, zeros, stream], [c, fBins, FRAMES, 0], flat(c * plane));
            dconv(`dec${i}`, c, fBins, FRAMES, true);
            const next = i === 3 ? freqOut : ping[(i + 1) % 2];
            convTr(stream, `dec${i}.tr`, next, fBins, FRAMES, 0, i === 3 ? 0 : GEMM_GELU);
            fBins *= 4;
            stage(`dec${i}`, next, (rows(`dec${i}.tr.w`) / 4) * fBins * FRAMES);
            cur = next;
        }
        cur = ping[0];
        scope = 'tdec0';
        linear(xt, 'down_t', cur, nt);
        for (let i = 0; i < 4; i += 1) {
            const c = 48 * 2 ** (3 - i);
            scope = `tdec${i}`;
            dispatch(ADD, [cur, tskips[3 - i]], [c * tLen], flat(c * tLen));
            conv(cur, `tdec${i}.rw`, wide, { hin: 1, win: tLen, kh: 1, kw: 3, pw: 1 });
            dispatch(GLU, [wide, zeros, stream], [c, 1, tLen, 0], flat(c * tLen));
            dconv(`tdec${i}`, c, 1, tLen, false);
            const next = i === 3 ? timeOut : ping[(i + 1) % 2];
            convTr(stream, `tdec${i}.tr`, next, 1, tLen, 1, i === 3 ? 0 : GEMM_GELU);
            tLen *= 4;
            stage(`tdec${i}`, next, (rows(`tdec${i}.tr.w`) / 4) * tLen);
            cur = next;
        }

        // 所选声源的四个频谱通道做逆变换后与时域分支相加，还原音频。
        scope = 'output';
        sources.forEach((source, index) => {
            dispatch(ISTFT_A, [freqOut, specStats, tw, dft], [FRAMES, source], [1, 64, 2 * FRAMES], HTDEMUCS_SOURCES[source]);
            dispatch(ISTFT_B, [dft, tw, tensor('istft.window'), frames], [FRAMES], [1, 64, 2 * FRAMES], HTDEMUCS_SOURCES[source]);
            dispatch(OVERLAP_ADD, [frames, tensor('istft.env'), timeOut, mixStats, outBuffer], [FRAMES, L, source, index * 2 * L], flat(2 * L), HTDEMUCS_SOURCES[source]);
            // 在声源间设置阶段边界。末阶段不切片，M4 上四路逆变换合计约 8.5 毫秒，已占满 120 Hz 的一帧，
            // 单路约 2 毫秒。
            if (index < sources.length - 1) stage(`out_${HTDEMUCS_SOURCES[source]}`, outBuffer, 2 * L * (index + 1));
        });
        stage('out', outBuffer, 2 * L * sources.length);

        const invalid = await device.popErrorScope();
        if (invalid) {
            owned.forEach(buffer => buffer.destroy());
            throw new Error(`htdemucs graph rejected: ${invalid.message}`);
        }
        const model = new HtdemucsWgsl(device, steps, mixBuffer, owned, `${sources.join(',')}|${mode}`);
        await device.queue.onSubmittedWorkDone();
        return model;
    }

    /**
     * 每段左右声道均须有 HTDEMUCS_SEGMENT 个 44.1 kHz 采样。
     * GPU 仅能在命令缓冲间切换，故分片提交以穿插可视化帧。stage 按阶段、
     * dispatch 按调度逐片等待，paced 按实测调度成本和时间预算切片，
     * 交由 createSliceQueue 控制节奏。成本表未就绪或设备不支持时间戳时改按阶段切片并尝试测量。
     * 切片方式不影响结果。
     */
    async run(left: Float32Array, right: Float32Array, options: {
        stages?: boolean; slice?: 'none' | 'stage' | 'dispatch' | 'paced'; pacing?: SlicePacing; timings?: boolean;
    } = {}): Promise<HtdemucsWgslResult> {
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
        const querySet = profiling ? device.createQuerySet({ type: 'timestamp', count: this.dispatches * 2 }) : null;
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
            const readback = device.createBuffer({ size: step.floats * 4, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
            encoder.copyBufferToBuffer(step.buffer, 0, readback, 0, step.floats * 4);
            readbacks.push({ name: step.name, buffer: readback });
        }
        let timestamps: GPUBuffer | null = null;
        if (querySet) {
            pass?.end();
            pass = null;
            const bytes = this.dispatches * 16;
            const resolved = device.createBuffer({ size: bytes, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC });
            timestamps = device.createBuffer({ size: bytes, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
            encoder.resolveQuerySet(querySet, 0, this.dispatches * 2, resolved, 0);
            encoder.copyBufferToBuffer(resolved, 0, timestamps, 0, bytes);
            await submit(true);
            resolved.destroy();
            querySet.destroy();
        } else {
            await submit(true);
        }
        const wallMs = performance.now() - wallStarted;

        let costs: PacedRunStats['costs'];
        if (timestamps) {
            await timestamps.mapAsync(GPUMapMode.READ);
            this.costs.record(durationsFromTicks(new BigInt64Array(timestamps.getMappedRange()), this.dispatches));
            timestamps.destroy();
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
            buffer.destroy();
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
        this.owned.forEach(buffer => buffer.destroy());
    }
}
