// WebM 的段长、索引和簇长需要回填。只缓冲最后一段连续输出，较大的帧直接写入文件。
type Write = (data: Buffer, offset: number, length: number, at: number) => Promise<{ bytesWritten: number }>

export class WebmWriter {
  private readonly buffer = Buffer.allocUnsafe(65536)
  private used = 0
  position = 0

  constructor(private readonly output: Write, private readonly signal: AbortSignal) {}

  private async writeAll(data: Buffer, at: number) {
    for (let offset = 0; offset < data.length;) {
      this.signal.throwIfAborted()
      const remaining = data.length - offset
      const { bytesWritten } = await this.output(data, offset, remaining, at + offset)
      if (bytesWritten <= 0 || bytesWritten > remaining) throw Error('incomplete webm')
      offset += bytesWritten
    }
  }

  async flush() {
    if (!this.used) return
    await this.writeAll(this.buffer.subarray(0, this.used), this.position - this.used)
    this.used = 0
  }

  async write(data: Buffer, at = this.position) {
    this.signal.throwIfAborted()
    if (at !== this.position) {
      if (at < 0 || at + data.length > this.position) throw Error('invalid webm offset')
      const start = this.position - this.used
      if (at >= start) data.copy(this.buffer, at - start)
      else {
        // 跨越已落盘和待写区域时先排空，避免旧缓冲覆盖修订后的长度。
        if (at + data.length > start) await this.flush()
        await this.writeAll(data, at)
      }
      return
    }
    if (this.used + data.length > this.buffer.length) await this.flush()
    if (data.length >= this.buffer.length) await this.writeAll(data, at)
    else this.used += data.copy(this.buffer, this.used)
    this.position += data.length
  }
}
