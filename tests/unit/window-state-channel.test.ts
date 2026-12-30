import { expect, it, vi } from 'vitest'
import type { BrowserWindow } from 'electron'
import { empty } from '../../src/shared/model'
import { createStateChannel } from '../../src/main/ipc/stateChannel'

function setup() {
  let closed = false
  let detached = false
  let exiting = false
  const send = vi.fn()
  const main = {
    webContents: { send, isDestroyed: () => detached },
    isDestroyed: () => closed
  } as unknown as BrowserWindow
  const miniSend = vi.fn()
  const mini = {
    webContents: { send: miniSend, isDestroyed: () => false },
    isDestroyed: () => false,
    isVisible: () => true
  } as unknown as BrowserWindow
  const state = empty()
  const channel = createStateChannel(
    new Map([
      ['main', main],
      ['mini', mini]
    ]),
    () => state,
    () => exiting,
    { queries: {}, audioCache: {}, catalogue: () => ({}) } as Parameters<typeof createStateChannel>[3]
  )
  return {
    channel,
    main,
    mini,
    send,
    miniSend,
    state,
    detach(value = true) {
      detached = value
    },
    close() {
      closed = true
    },
    quit() {
      exiting = true
    }
  }
}

it('每个窗口在主动同步之后才接收状态，重载需要重新建立基线', () => {
  const { channel, main, mini, send, miniSend, state } = setup()
  const publish = () => channel.publish('state', state, false)
  publish()
  channel.sendState(main)
  expect(send).not.toHaveBeenCalled()
  channel.syncSender(main)
  publish()
  expect(send).toHaveBeenCalledTimes(2)
  expect(miniSend).not.toHaveBeenCalled()
  channel.syncSender(mini)
  channel.resetSender(main)
  publish()
  channel.publish('state', state, true)
  expect(send).toHaveBeenCalledTimes(2)
  expect(miniSend).toHaveBeenCalledTimes(3)
  channel.syncSender(main)
  channel.publish('clock', { bins: [1], peak: 2, time: 5 }, false)
  expect(send).toHaveBeenLastCalledWith('clock', { bins: [1], peak: 2, time: 5 })
  expect(miniSend).toHaveBeenLastCalledWith('clock', { bins: [], peak: 0, time: 5 })
})

it('渲染内容已销毁时拒绝推送和重新同步，退出时不再建立发送器', () => {
  const { channel, main, send, state, detach, close, quit } = setup()
  channel.syncSender(main)
  detach()
  channel.publish('state', state, false)
  channel.sendState(main)
  channel.syncSender(main)
  detach(false)
  channel.sendState(main)
  expect(send).toHaveBeenCalledTimes(1)
  channel.syncSender(main)
  quit()
  channel.sendState(main)
  channel.syncSender(main)
  close()
  channel.publish('clock', {}, false)
  expect(send).toHaveBeenCalledTimes(2)
})

it('退出时即使窗口和订阅仍存活也不再广播状态或时钟', () => {
  const { channel, main, mini, send, miniSend, state, quit } = setup()
  channel.syncSender(main)
  channel.syncSender(mini)
  quit()
  channel.publish('state', state, false)
  channel.publish('clock', { time: 2 }, false)
  expect(send).toHaveBeenCalledOnce()
  expect(miniSend).toHaveBeenCalledOnce()
})

it('第一个窗口发送时触发退出，不再继续向其他窗口推送', () => {
  const { channel, send, miniSend, quit } = setup()
  send.mockImplementationOnce(quit)
  channel.publish('clock', { time: 1 }, false)
  expect(send).toHaveBeenCalledOnce()
  expect(miniSend).not.toHaveBeenCalled()
})
