import { EventEmitter } from 'node:events'
import type { BrowserWindow } from 'electron'
import { afterEach, expect, it, vi } from 'vitest'
import { overUnlockStrip, unlockStrip } from '../../src/shared/desktop'
import { mainClickThrough } from '../../src/main/windows/mainClickThrough'
import { commandSchema } from '../../src/main/commands'

const bounds = { x: -1516, y: 37, width: 917, height: 491 }
const center = bounds.x + bounds.width / 2
afterEach(() => { vi.useRealTimers() })

it.each([0.5, 1, 1.25, 1.5, 1.75, 2])('limits the unlock strip to the top center at %sx', zoom => {
  const hit = (x: number, y: number) => overUnlockStrip(bounds, {x:center+x,y:bounds.y+y}, zoom)
  const right = Math.ceil(unlockStrip.width * zoom / 2)
  const bottom = Math.ceil(unlockStrip.height * zoom)
  expect(hit(-right, 0)).toBe(true)
  expect(hit(right, bottom-1)).toBe(true)
  expect(hit(0, bottom)).toBe(false)
  expect(hit(right+1, 0)).toBe(false)
  expect(hit(0, -1)).toBe(false)
})

it('accepts only explicit boolean main-window actions', () => {
  const cmd = {type:'mainClickThrough', enabled:true}
  expect(commandSchema.safeParse(cmd).success).toBe(true)
  for(const invalid of [{...cmd, enabled:1},{...cmd, enabled:'false'},{...cmd, bounds},{type:cmd.type}])
    expect(commandSchema.safeParse(invalid).success).toBe(false)
})

function fixture() {
  vi.useFakeTimers()
  let supported = true, zoom = 1
  let cursor = { x:center, y:bounds.y + 80 }
  const page = Object.assign(new EventEmitter(), {
    getZoomFactor:()=>zoom, isDestroyed:()=>false, isLoadingMainFrame:()=>false
  })
  const states: boolean[] = [], ignores: boolean[] = []
  const win = Object.assign(new EventEmitter(), {
    webContents: page, isDestroyed:()=>false, isVisible:()=>true, isMinimized:()=>false,
    getContentBounds:()=>bounds, setIgnoreMouseEvents:(ignore:boolean)=>ignores.push(ignore)
  })
  const lock = mainClickThrough(()=>cursor, ()=>supported, value=>states.push(value))
  return { start:()=>lock.start(win as unknown as BrowserWindow), stop:lock.stop, win, page, states, ignores,
    disable:()=>{ supported=false }, scale:()=>{ zoom=2 }, move:()=>{ cursor={x:bounds.x,y:bounds.y} } }
}

it('switches on boundary crossings, keeps subframes independent and fails open if the tray is lost', () => {
  const f = fixture()
  expect(f.start()).toBe(true)
  f.start()
  f.page.emit('did-start-navigation', {isMainFrame:false})
  f.page.emit('did-start-navigation', {isMainFrame:true, isSameDocument:true})
  vi.advanceTimersByTime(150)
  expect(f.ignores).toEqual([true])
  f.scale()
  vi.advanceTimersByTime(64)
  f.move()
  vi.advanceTimersByTime(64)
  f.disable()
  vi.advanceTimersByTime(64)
  expect(f.ignores).toEqual([true,false,true,false])
  expect(f.states).toEqual([true,false])
  expect(f.start()).toBe(false)
  expect(vi.getTimerCount()).toBe(0)
})

it.each(['hide','minimize','unresponsive','closed','render-process-gone','did-start-navigation'])(
  'restores mouse input on %s without leaving listeners', event => {
    const f = fixture()
    f.start()
    if(event.startsWith('render') || event.startsWith('did-')) f.page.emit(event,{isMainFrame:true})
    else f.win.emit(event)
    expect(f.states).toEqual([true,false])
    f.stop()
    expect(f.ignores).toEqual([true,false])
    expect(f.page.eventNames()).toEqual([])
    expect(f.win.eventNames()).toEqual([])
    expect(vi.getTimerCount()).toBe(0)
  }
)
