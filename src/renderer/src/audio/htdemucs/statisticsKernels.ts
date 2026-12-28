// SPDX-License-Identifier: AGPL-3.0-only
// 移植自 Folia 20381e2ad5faa65f5effd6419c918ab10c8d1761 · src/services/analysis/htdemucsWgsl/kernels.ts

// 两阶段统计共用 256 线程归约。屏障位置和累加顺序必须一致。
const sumGroup = /* wgsl */ `
  sums[li] = s;
  workgroupBarrier();
  for (var span = 128u; span > 0u; span >>= 1u) {
    if (li < span) { sums[li] += sums[li + span]; }
    workgroupBarrier();
  }
`;

/**
 * 分组统计首轮按工作组分片求和，元素位于 x[ch*cs+group*gs+i]。模式 0 累加原值，
 * 模式 1 按 stats[group*4] 的均值累加离差平方。
 */
export const STATS_PARTIAL = /* wgsl */ `
struct P { parts: u32, c: u32, inner: u32, cs: u32, gs: u32, mode: u32 }
@group(0) @binding(0) var<storage, read> x: array<f32>;
@group(0) @binding(1) var<storage, read> stats: array<f32>;
@group(0) @binding(2) var<storage, read_write> partial: array<f32>;
@group(0) @binding(3) var<uniform> p: P;
var<workgroup> sums: array<f32, 256>;
@compute @workgroup_size(256)
fn main(@builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_index) li: u32) {
  let g = wg.y;
  let n = p.c * p.inner;
  let chunk = (n + p.parts - 1u) / p.parts;
  let lo = wg.x * chunk;
  let hi = min(n, lo + chunk);
  let mean = stats[g * 4u];
  var s = 0.0;
  for (var e = lo + li; e < hi; e += 256u) {
    let ch = e / p.inner;
    let v = x[ch * p.cs + g * p.gs + e - ch * p.inner];
    if (p.mode == 0u) { s += v; } else { let d = v - mean; s = fma(d, d, s); }
  }${sumGroup}  if (li == 0u) { partial[g * p.parts + wg.x] = sums[0]; }
}
`;

/**
 * 第二轮每组汇总分片。模式 0 写均值，模式 1 写 1/√(方差+1e-5)，
 * 模式 2 按无偏标准差写 1/(标准差+1e-5)，另存标准差以恢复输出。
 */
export const STATS_FINAL = /* wgsl */ `
struct P { parts: u32, n: u32, mode: u32 }
@group(0) @binding(0) var<storage, read> partial: array<f32>;
@group(0) @binding(1) var<storage, read_write> stats: array<f32>;
@group(0) @binding(2) var<uniform> p: P;
var<workgroup> sums: array<f32, 256>;
@compute @workgroup_size(256)
fn main(@builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_index) li: u32) {
  let g = wg.x;
  var s = 0.0;
  for (var i = li; i < p.parts; i += 256u) { s += partial[g * p.parts + i]; }${sumGroup}  if (li != 0u) { return; }
  let total = sums[0];
  let n = f32(p.n);
  if (p.mode == 0u) {
    stats[g * 4u] = total / n;
  } else if (p.mode == 1u) {
    stats[g * 4u + 1u] = 1.0 / sqrt(total / n + 1e-5);
  } else {
    let sd = sqrt(total / (n - 1.0));
    stats[g * 4u + 1u] = 1.0 / (sd + 1e-5);
    stats[g * 4u + 2u] = sd;
  }
}
`;
