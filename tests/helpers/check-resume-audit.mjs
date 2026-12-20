import assert from 'node:assert/strict'
import { auditResume } from './resume-audit.mjs'
const first = 245760
const last = 2980510
const full = ['save.245760', 'restore.245760', 'save.2980510', 'restore.2980510']
assert.equal(auditResume(first, last, full), first)
assert.equal(auditResume(first, first, []), first)
assert.equal(auditResume(first, 0, []), 0)
for (const chain of [
  [],
  full.slice(0, 2),
  full.slice(2),
  full.slice(1),
  full.toReversed(),
  full.with(2, 'save.1'),
  [...full, 'save.123', 'restore.123']
]) {
  assert.throws(() => auditResume(first, last, chain))
}
assert.throws(() => auditResume(0, last, full))
