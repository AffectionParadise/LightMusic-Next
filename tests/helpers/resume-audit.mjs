// Attribute only the prefix from the deliberate pause. A later
// interruption can save and restore a larger prefix of that same file.
export function auditResume(initial, last, events) {
  if (!last || initial === last) return last
  const chain = events.filter((event) => /^(save|restore)\.\d+$/.test(event))
  if (!Number.isSafeInteger(initial) || initial <= 0 || chain.length < 4 || chain.length % 2)
    throw Error('unverified checkpoint change')
  let previous = initial
  for (let i = 0; i < chain.length; i += 2) {
    const bytes = Number(chain[i].slice(5))
    if (
      !Number.isSafeInteger(bytes) ||
      bytes < previous ||
      (i === 0 && bytes !== initial) ||
      chain[i] !== 'save.' + bytes ||
      chain[i + 1] !== 'restore.' + bytes
    )
      throw Error('unverified save / restore pair')
    previous = bytes
  }
  if (previous !== last) throw Error('missing final restore')
  return initial
}
