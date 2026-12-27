import { expect, it } from 'vitest'
import { wallIndexOf, wallLayout, wallDirectory } from '../../src/renderer/src/features/player/wallLayout'
import { validPlayerChoice } from '../../src/shared/playerChoices'

it('drills into a scan root with both child folders and songs without joining namesakes', () => {
  const node = { folder:'Root/Live/2026', folderRoot:'a', folderId:'album' }
  const root = ['root:a']
  expect(wallDirectory(node, [], '')).toMatchObject({ folder:root,label:'Root' })
  expect(wallDirectory({ ...node,folderRoot:'b' },root,'')).toBeNull()
  expect(wallDirectory(node,root,'')).toMatchObject({ label:'Live' })
  expect(wallDirectory({...node,folder:'Root/Live'},[...root,'Live'],'')).toBe('track')
  expect(wallDirectory(node,[...root,'Live'],'')).toMatchObject({ label:'2026' })
  expect(wallDirectory(node,[...root,'Live','2026'],'')).toBe('track')
  expect(wallDirectory({...node,folderRoot:undefined},root,'')).toBeNull()
  expect(wallDirectory({}, [], 'Other')).toMatchObject({label:'Other'})
})

it.each([0, 1, 2, 3, 4, 5, 6])('keeps every occurrence with %i gaps per 12 slots', gaps => {
  for (const columns of [3,4,5,8,11,15,27]) {
    const l = wallLayout(gaps, columns)
    const seen: number[] = []
    expect(l.row(-1)).toBe(-1)
    expect(l.before(12)).toBe(12-gaps)
    for (let row=0; row<=l.row(121); row++) {
      for (let i=l.before(row*columns); i<Math.min(122,l.before((row+1)*columns)); i++) {
        seen.push(i)
        if (l.row(i)!==row || l.before(l.slot(i))!==i ||
            l.row(l.vertical(i, 1))!==row+1 || l.row(l.vertical(i, -1))!==Math.max(0,row-1))
          throw Error('wall traversal failed at '+[columns, row, i])
      }
    }
    expect(seen).toEqual(Array.from({length:122}, (_,i)=>i))
  }
})

it('restores the same occurrence and never guesses a missing queue key or ambiguous list position', () => {
  const song = { id: 'duplicate', key: 'a' }, other = { ...song, key: 'b' }
  expect(wallIndexOf([other, song], song, '')).toBe(1)
  expect(wallIndexOf([other], song, '')).toBe(-1)
  expect(wallIndexOf([other], song, 'local')).toBe(0)
  expect(wallIndexOf([other, { ...other, key: 'c' }], song, 'local')).toBe(-1)
})

it('rejects invalid look, window counts, styles and directions', () => {
  for(const [key,value] of [['wallLook','none'],['wallSuite','__proto__'],['wallStyle','url(x)'],
    ['wallDirection','north'],['wallWindows',0],['wallWindows',7],['wallWindows',1.5],
    ['wallRemember',1],['wallCard','true'],['wallColor','url(x)'],['wallColor','#12345678'],
    ['wallTint','--fg'],['wallTintAmount',101],['wallRadioHide','false']] as const)
    expect(validPlayerChoice(key,value)).toBe(false)
})
