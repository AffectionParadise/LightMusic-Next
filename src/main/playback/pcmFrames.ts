// 仅接受无压缩的有符号 16 位 PCM，采样率、块对齐和字节率须互相吻合。
export function pcm16Channels(format: Buffer, sampleRate: number) {
  if (format.length < 16) return 0
  const channels = format.readUInt16LE(2)
  if ((channels !== 1 && channels !== 2) || format.readUInt16LE(0) !== 1 ||
      format.readUInt32LE(4) !== sampleRate || format.readUInt32LE(8) !== sampleRate * channels * 2 ||
      format.readUInt16LE(12) !== channels * 2 || format.readUInt16LE(14) !== 16) return 0
  return channels
}

// 读取区间和整段解码共用同一条读入路径。数据块上限约束取消延迟，短读从实际偏移继续。
type ReadAt = (bytes: Buffer, offset: number, length: number, position: number) => Promise<{ bytesRead: number }>

export async function readPcmFrames(
  read: ReadAt,
  from: number,
  frames: number,
  channels: number,
  signal: AbortSignal
) {
  signal.throwIfAborted()
  if ((channels !== 1 && channels !== 2) || !Number.isSafeInteger(from) || from < 0 ||
    !Number.isSafeInteger(frames) || frames < 0 || !Number.isSafeInteger(from + frames * channels * 2)) return
  const output = new Int16Array(frames * 2)
  const bytes = Buffer.from(output.buffer)
  // 单声道也直接写入最终数组。按块从后往前展开，下一块从已展开区域之后开始。
  const stride = channels * 2
  const block = 1024 * 1024
  for (let first = 0; first < frames; first += block) {
    const count = Math.min(block, frames - first)
    const size = count * stride
    let offset = 0
    while (offset < size) {
      signal.throwIfAborted()
      const { bytesRead } = await read(bytes, first * 4 + offset, size - offset, from + first * stride + offset)
      signal.throwIfAborted()
      if (!bytesRead) return
      offset += bytesRead
    }
    if (channels === 1) {
      const base = first * 2
      for (let i = count - 1; i >= 0; i--)
        output[base + 2 * i] = output[base + 2 * i + 1] = output[base + i]
    }
  }
  return output
}
