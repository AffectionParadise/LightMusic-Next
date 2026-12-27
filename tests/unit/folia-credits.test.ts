import {it,expect} from 'vitest'
import {contributors,findCredit,shuffledCredits} from '../../src/core/contributors'

it('keeps same-name work credits distinct, cycles and restarts without repeats',()=>{
  const list=contributors(['one','two','three'].map(id=>({id,name:'Same',work:'Demo'})))
  expect(new Set(list.map(entry=>entry.label)).size).toBe(3)
  expect(findCredit(list,'same','one')?.id).toBe('two')
  expect(findCredit(list,'DEMO','three')?.id).toBe('one')
  expect(findCredit(list,'none')).toBeUndefined()
  for(let i=0;i<12;i++)expect(shuffledCredits(list).sort()).toEqual(['one','three','two'])
  expect(findCredit([],'')).toBeUndefined()
  expect(shuffledCredits([])).toEqual([])
})
