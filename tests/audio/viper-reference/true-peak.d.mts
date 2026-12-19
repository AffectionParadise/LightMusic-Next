export function measurePeaks(
  channels: Float32Array[],
  trim?: number
): { sample: number; itu4: number; sinc16: number }
