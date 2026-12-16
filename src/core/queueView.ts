// Queue operations use entry keys. Several rows can refer to the same recording.
export function selectRows(
  keys: string[],
  target: string,
  anchor: string,
  selected: string[],
  shift: boolean,
  toggle: boolean
) {
  const i = keys.indexOf(target),
    from = keys.indexOf(anchor)
  if (i < 0) return selected
  if (shift && from >= 0) return keys.slice(Math.min(i, from), Math.max(i, from) + 1)
  if (!toggle) return [target]
  const set = new Set(selected)
  if (set.has(target)) set.delete(target)
  else set.add(target)
  return keys.filter((k) => set.has(k))
}

export function moveRows(keys: string[], selection: string[], target: string) {
  const group = new Set(selection)
  const from = keys.findIndex((k) => group.has(k)),
    to = keys.indexOf(target)
  if (from < 0 || to < 0 || group.has(target)) return keys
  const retained = keys.filter((k) => !group.has(k))
  retained.splice(retained.indexOf(target) + Number(to > from), 0, ...keys.filter((k) => group.has(k)))
  return retained
}

export function matchIndex(matches: number[], current: number, backwards = false) {
  return backwards
    ? (matches.findLast((i) => i < current) ?? matches.at(-1))
    : (matches.find((i) => i > current) ?? matches[0])
}
