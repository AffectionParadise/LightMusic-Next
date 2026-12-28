import { expect, it, vi } from 'vitest'
import type { Endpoint } from '../../src/shared/output'
import {
  browserEndpoints,
  outputChoices,
  watchOutputDevices
} from '../../src/renderer/src/features/settings/outputDevices'

const speakers = [{ id: 'speakers', label: '扬声器' }]
const headset = [{ id: 'usb', label: '耳机' }]

it('过滤非输出、空编号和系统默认设备，保留无名称的真实输出', () => {
  expect(
    browserEndpoints([
      { kind: 'audioinput', deviceId: 'mic', label: '麦克风' },
      { kind: 'videoinput', deviceId: 'camera', label: '摄像头' },
      { kind: 'audiooutput', deviceId: '', label: '' },
      { kind: 'audiooutput', deviceId: 'default', label: '系统默认' },
      { kind: 'audiooutput', deviceId: 'speakers', label: '扬声器' },
      { kind: 'audiooutput', deviceId: 'usb', label: '' }
    ])
  ).toEqual([...speakers, { id: 'usb', label: 'Device 2' }])
})

it('共享与原生输出使用同一设备选择规则，重连后替换不可用的占位项', () => {
  const choices = (list: Endpoint[], selected: string) => outputChoices(list, selected, '默认', '已断开')
  expect(choices([], '')).toEqual([['', '默认']])
  expect(choices(speakers, 'usb')).toEqual([
    ['', '默认'],
    ['speakers', '扬声器'],
    ['usb', '已断开']
  ])
  expect(choices([...speakers, ...headset], 'usb')).toEqual([
    ['', '默认'],
    ['speakers', '扬声器'],
    ['usb', '耳机']
  ])
})

it('快速插拔时只接收最新的设备列表，退出页面后既不写回也不再枚举', async () => {
  const events = new EventTarget()
  const show = vi.fn()
  const requests: ((value: Endpoint[]) => void)[] = []
  const enumerate = () => new Promise<Endpoint[]>((resolve) => requests.push(resolve))
  const stop = watchOutputDevices(events, enumerate, show)
  events.dispatchEvent(new Event('devicechange'))
  requests[1](headset)
  await Promise.resolve()
  requests[0](speakers)
  await Promise.resolve()
  expect(show).toHaveBeenCalledExactlyOnceWith(headset)

  events.dispatchEvent(new Event('devicechange'))
  stop()
  requests[2](speakers)
  events.dispatchEvent(new Event('devicechange'))
  await Promise.resolve()
  expect(requests).toHaveLength(3)
  expect(show).toHaveBeenCalledTimes(1)
})

it('设备服务临时失败后保留列表，下一次插拔仍可恢复', async () => {
  const events = new EventTarget()
  const show = vi.fn()
  const enumerate = vi.fn<() => Promise<Endpoint[]>>()
    .mockResolvedValueOnce(speakers)
    .mockRejectedValueOnce(new Error('设备服务暂不可用'))
    .mockResolvedValueOnce(headset)
  const stop = watchOutputDevices(events, enumerate, show)
  await Promise.resolve()
  events.dispatchEvent(new Event('devicechange'))
  await Promise.resolve()
  expect(show).toHaveBeenCalledExactlyOnceWith(speakers)
  events.dispatchEvent(new Event('devicechange'))
  await Promise.resolve()
  expect(show).toHaveBeenLastCalledWith(headset)
  stop()
})
