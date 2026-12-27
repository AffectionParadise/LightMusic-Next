import { songChannels } from './sources'
import { permutation } from './playerChoices'

// Store the divider too. Installing or removing a provider invalidates an old
// permutation rather than silently sending future lookups to an extra source.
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
