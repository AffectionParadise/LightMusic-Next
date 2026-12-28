// Folia 媒体 ID 可能与目录 ID 不同，禁止按名称、网址、任意 providerData 值或冒充轻音来源的平台 ID 匹配。
export const providers = new Map([
  ['netease', 'NC'], ['qq', 'QQ'], ['qqmusic', 'QQ'], ['kuwo', 'KW'], ['kugou', 'KG'], ['migu', 'MG']
])
export const sourceNames = new Map([...providers].reverse().map(([name, code]) => [code, name]))
export const validId = (id: string) => !!id && id.length <= 512 && !/[\p{Cc}\u202a-\u202e\u2066-\u2069\\/?#]/u.test(id)
export function sameOnlineSong({ id, sourceRef }: {
  id?: string | number
  sourceRef?: { mediaId: string; providerData?: unknown }
}) {
  if (!sourceRef || !validId(sourceRef.mediaId)) return false
  if (id == null || String(id) === sourceRef.mediaId) return true
  const data = sourceRef.providerData
  return !!data && typeof data === 'object' && !Array.isArray(data) &&
    Object.entries(data).some(([key, value]) => /^(?:public_?|song_?|audio_?|media_?)?(?:id|mid)$/i.test(key) &&
      (typeof value === 'string' || typeof value === 'number') && String(value) === String(id))
}
