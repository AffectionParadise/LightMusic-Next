import { z } from 'zod'

export const idLimit = 512
export const id = z.string().max(idLimit)
// 摘要的格式相同，是否属于当前目录、脚本或字体仍由对应操作核对。
export const digestId = z.string().regex(/^[a-f0-9]{64}$/)
export const color = z.string().regex(/^#[a-f0-9]{6}$/i)
