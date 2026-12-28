import { mkdirSync } from 'node:fs'

// 临时截图不进入发布文档。
mkdirSync('.scratch/runs/screenshots', { recursive: true })
mkdirSync('.scratch/runs/reports', { recursive: true })
