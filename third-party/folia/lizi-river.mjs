// 矩阵列长是方块的三个边长。按大小把不透明的河岸体素分成三段，远景只提交可见尺度，
// 近景重新启用全部实例。顶点和颜色始终成对移动，不为每帧重建几何或分配缓冲区。
export function prepareRiverBank(batch) {
    const mesh = batch.mesh;
    if (!mesh.count || !mesh.instanceColor) return;
    const matrices = mesh.instanceMatrix.array;
    const colors = mesh.instanceColor.array;
    const buckets = [[], [], []];
    for (let i = 0; i < mesh.count; i++) {
        const m = i * 16;
        const edge = Math.max(
            Math.hypot(matrices[m], matrices[m + 1], matrices[m + 2]),
            Math.hypot(matrices[m + 4], matrices[m + 5], matrices[m + 6]),
            Math.hypot(matrices[m + 8], matrices[m + 9], matrices[m + 10])
        );
        buckets[edge >= 0.45 ? 0 : edge >= 0.2 ? 1 : 2].push(i);
    }
    if (!buckets[0].length) return;
    const transforms = matrices.slice(0, mesh.count * 16);
    const tints = colors.slice(0, mesh.count * 3);
    let offset = 0;
    for (const group of buckets) {
        for (const index of group) {
            for (let k = 0; k < 16; k++) matrices[offset * 16 + k] = transforms[index * 16 + k];
            for (let k = 0; k < 3; k++) colors[offset * 3 + k] = tints[index * 3 + k];
            offset++;
        }
    }
    mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = true;
    const far = buckets[0].length;
    const mid = far + buckets[1].length;
    const count = mesh.count;
    batch.detail = distance => { mesh.count = distance > 55 ? far : distance > 29 ? mid : count; };
}
