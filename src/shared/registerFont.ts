import { fontFamily } from './fonts'
const faces = new Map<string, FontFace>()
export const cssFont = (family: string) => '"' + family + '"'
const uses = new Map<string, string>()
// Keep only faces that are visible in this document. Previewing a folder
// of CJK fonts should not pin every decoded font for the entire session.
export function bindFont(slot: string, key: string) {
  const old = uses.get(slot)
  if (key) uses.set(slot, key)
  else uses.delete(slot)
  if (old && old !== key && ![...uses.values()].includes(old)) unregisterFont(old)
  registerFont(key)
}
function registerFont(key: string) {
  const family = fontFamily(key)
  if (!family || !key.startsWith('file:') || faces.has(key)) return
  const face = new FontFace(family, 'url(light://font/' + key.slice(5) + ')', { display: 'swap' })
  document.fonts.add(face)
  faces.set(key, face)
  void face.load().catch(() => {
    if (faces.get(key) === face) unregisterFont(key)
  })
}
export function unregisterFont(key: string) {
  const face = faces.get(key)
  if (face) document.fonts.delete(face)
  faces.delete(key)
}
