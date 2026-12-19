// File-picker input only. Presets carry a content identifier, never a local
// path or megabytes of samples. Keep the small list separate from the binary data.
export const maxImpulseBytes = 8 * 1024 * 1024
export type ImpulseInfo = { id: string; name: string; channels: number; rate: number; frames: number }

export function inspectImpulse(bytes: ArrayBuffer) {
  const view = new DataView(bytes)
  const u32 = (i: number) => view.getUint32(i, true)
  const u16 = (i: number) => view.getUint16(i, true)
  const invalid = () => {
    throw Error('Invalid impulse')
  }
  if (
    bytes.byteLength < 44 ||
    bytes.byteLength > maxImpulseBytes ||
    u32(0) !== 0x46464952 ||
    u32(8) !== 0x45564157 ||
    u32(4) + 8 !== bytes.byteLength
  )
    invalid()
  let rate = 0,
    channels = 0,
    stride = 0,
    frames = 0
  for (let i = 12; i + 8 <= bytes.byteLength;) {
    const tag = u32(i),
      size = u32(i + 4),
      start = i + 8
    if (start + size > bytes.byteLength) invalid()
    if (tag === 0x20746d66) {
      if (rate || size < 16) invalid()
      let format = u16(start)
      channels = u16(start + 2)
      rate = u32(start + 4)
      const bits = u16(start + 14)
      stride = (channels * bits) / 8
      if (format === 0xfffe && size >= 40 && u16(start + 16) >= 22) format = u32(start + 24)
      if (
        (channels !== 1 && channels !== 2) ||
        rate < 8000 ||
        rate > 192000 ||
        u16(start + 12) !== stride ||
        u32(start + 8) !== rate * stride ||
        !((format === 1 && [8, 16, 24, 32].includes(bits)) || (format === 3 && bits === 32))
      )
        invalid()
    }
    if (tag === 0x61746164) {
      if (!stride || !size || frames || size % stride !== 0 || size > 4 * rate * stride) invalid()
      frames = size / stride
    }
    i = start + size + (size & 1)
  }
  if (!frames) invalid()
  return { rate, channels, frames }
}

async function library<T>(mode: IDBTransactionMode, action: (tx: IDBTransaction) => IDBRequest<T>) {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open('lightmusic-impulses', 1)
    open.onupgradeneeded = () => {
      open.result.createObjectStore('list', { keyPath: 'id' })
      open.result.createObjectStore('samples')
    }
    open.onsuccess = () => resolve(open.result)
    open.onerror = () => reject(open.error)
  })
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(['list', 'samples'], mode)
      const request = action(tx)
      tx.oncomplete = () => resolve(request.result)
      tx.onabort = () => reject(tx.error)
    })
  } finally {
    db.close()
  }
}

export const impulseList = () => library<ImpulseInfo[]>('readonly', (tx) => tx.objectStore('list').getAll())
// A saved preset may already reference an import that was previously missing.
const subscribers = new Set<(id: string, exists: boolean) => void>()
export function subscribeLibrary(fn: (id: string, exists: boolean) => void) {
  subscribers.add(fn)
  return () => {
    subscribers.delete(fn)
  }
}
export async function removeImpulse(id: string) {
  await library('readwrite', (tx) => {
    tx.objectStore('samples').delete(id)
    return tx.objectStore('list').delete(id)
  })
  for (const fn of subscribers) fn(id, false)
}

export async function importImpulse(file: File) {
  if (file.size > maxImpulseBytes || !/\.(wav|irs)$/i.test(file.name)) throw Error('Invalid impulse')
  const bytes = await file.arrayBuffer()
  const info = inspectImpulse(bytes)
  const id = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (n) =>
    n.toString(16).padStart(2, '0')
  ).join('')
  const meta = { ...info, id, name: file.name.slice(0, 120) }
  // Check the samples before replacing the user's active selection.
  const decoder = new OfflineAudioContext(1, 1, info.rate)
  normalizeImpulse(await decoder.decodeAudioData(bytes.slice(0)), info.channels)
  await library('readwrite', (tx) => {
    tx.objectStore('samples').put(bytes, id)
    return tx.objectStore('list').put(meta)
  })
  for (const fn of subscribers) fn(id, true)
  return meta
}

export function normalizeImpulse(buffer: AudioBuffer, channels: number) {
  if (buffer.numberOfChannels !== channels || buffer.duration > 4.001) throw Error('Invalid channels')
  // One gain for both ears preserves the measured channel balance.
  let maxEnergy = 0
  for (let ch = 0; ch < channels; ch++) {
    const data = buffer.getChannelData(ch)
    let energy = 0
    for (const sample of data) energy += sample * sample
    maxEnergy = Math.max(energy, maxEnergy)
  }
  if (!Number.isFinite(maxEnergy) || maxEnergy < 1e-12) throw Error('Empty impulse')
  const gain = 1 / Math.sqrt(maxEnergy)
  for (let ch = 0; ch < channels; ch++) {
    const data = buffer.getChannelData(ch)
    for (let i = 0; i < data.length; i++) data[i] *= gain
  }
  return buffer
}
export async function loadImpulse(ctx: AudioContext, id: string) {
  const raw = await library<ArrayBuffer | undefined>('readonly', (tx) => tx.objectStore('samples').get(id))
  if (!(raw instanceof ArrayBuffer)) throw Error('Missing impulse')
  const { channels } = inspectImpulse(raw)
  return normalizeImpulse(await ctx.decodeAudioData(raw), channels)
}
