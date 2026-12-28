import { songChannels } from './sources'
import { permutation } from './playerChoices'

// 同时存储分隔线。增删来源时使旧排列失效，避免后续查询静默发往额外来源。
const primary = songChannels.filter(id => id === 'QQ' || id === 'NC').sort((a,b) => b.localeCompare(a))
const extra = songChannels.filter(id => id !== 'QQ' && id !== 'NC')
export const fillOrder = primary.length ? [...primary,'float',...extra] : [...extra,'float']
export const validFillOrder = (raw: unknown) => raw === '' ||
  (typeof raw === 'string' && raw.length <= 512 && !raw.startsWith('float,') && permutation(raw,fillOrder))

export function fillGroups(raw:string) {
  const entries = raw && validFillOrder(raw) ? raw.split(',') : fillOrder
  const split = entries.indexOf('float')
  return {
    preferred: songChannels.filter(id=>entries.indexOf(id)<split).sort((a,b)=>entries.indexOf(a)-entries.indexOf(b)),
    extended: songChannels.filter(id=>entries.indexOf(id)>split).sort((a,b)=>entries.indexOf(a)-entries.indexOf(b))
  }
}
