// Select-all is a snapshot of identities. A later insertion must never become a deletion target.
// A small set of exceptions avoids cloning tens of thousands of keys for each checkbox.
export class HistorySelection {
  private constructor(
    private base: ReadonlySet<string>,
    private exceptions: ReadonlySet<string>,
    readonly size: number
  ) {}
  static of(keys: Iterable<string> = []) {
    const base = new Set(keys)
    return new HistorySelection(base, new Set(), base.size)
  }
  has(key: string) {
    return this.base.has(key) !== this.exceptions.has(key)
  }
  with(keys: string[], checked: boolean) {
    if (!keys.length) return this
    if (keys.length + this.exceptions.size > 128) {
      const base = new Set(this.base)
      for (const key of this.exceptions) if (!base.delete(key)) base.add(key)
      for (const key of keys)
        if (checked) base.add(key)
        else base.delete(key)
      return new HistorySelection(base, new Set(), base.size)
    }
    const changes = new Set(this.exceptions)
    let size = this.size
    for (const key of keys) {
      if ((this.base.has(key) !== changes.has(key)) === checked) continue
      if (!changes.delete(key)) changes.add(key)
      size += checked ? 1 : -1
    }
    return size ? new HistorySelection(this.base, changes, size) : HistorySelection.of()
  }
}
