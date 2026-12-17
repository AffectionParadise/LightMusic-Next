import { mkdirSync } from 'node:fs'

// Keep ad hoc screenshots out of the published documentation.
mkdirSync('.scratch/runs/screenshots', { recursive: true })
mkdirSync('.scratch/runs/reports', { recursive: true })
