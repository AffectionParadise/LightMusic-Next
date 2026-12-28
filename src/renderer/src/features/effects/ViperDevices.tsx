import { ListViewport } from '../../ui/ListViewport'
import { Reveal } from '../../ui/Disclosure'
import { Icon } from '../../ui/Controls'
import { useEffect, useState } from 'react'
import { Check, AudioLines, FileOutput, Link2, MonitorSpeaker, Unlink } from 'lucide-react'
import { routeKey, maxBindings, type DeviceEffectsRequest } from '../../../../shared/deviceEffects'
import { v4aTargets, validV4aExport } from '../../../../shared/v4aExport'
import type { Shared } from '../../lib/appContract'
import { Segments } from '../../ui/Controls'
import { ClearField } from '../../ui/Inputs'
import { Module } from './Effects'
import './viperDevices.css'

type Props = Pick<Shared, 's' | 'en'>
export function ViperDevices({ s, en }: Props) {
  const text = (a: string, b: string) => (en ? b : a)
  const [confirm, check] = useState('')
  const [notice, note] = useState('')
  const [pending, wait] = useState(false)
  const state = s.deviceEffects
  const current = state?.route === routeKey(s) && !s.mePlayback ? state.current : undefined
  const id = current?.id
  useEffect(() => {
    note('')
    check('')
  }, [id])
  const routes = state?.bindings ?? []
  const bound = routes.some((d) => d.id === id)
  const full = !bound && routes.length >= maxBindings
  const active = !!id && state?.active === id
  async function act(request: DeviceEffectsRequest, message: string, ask = '') {
    if (pending) return
    if (ask && ask !== confirm) {
      check(ask)
      note('')
      return
    }
    check('')
    wait(true)
    const ok = await window.light.deviceEffects(request).catch(() => false)
    note(ok ? message : text('设备状态已变化，请重试。', 'The output changed. Try again.'))
    wait(false)
  }
  const fallback = s.outputFallback || s.deviceMissing
  return (
    <div className="viper-devices">
      <div className="device-stack">
        <Module title={text('当前输出', 'Current output')} icon={AudioLines} en={en}>
          <div className="device-detail">
            <strong>
              {current?.label ??
                (s.mePlayback
                  ? text('独立播放中', 'Separate playback')
                  : text('未识别到具体设备', 'No identifiable output'))}
            </strong>
            <small>
              {fallback
                ? text('临时回退', 'Fallback')
                : s.prefs.output === 'browser'
                  ? text('系统共享', 'Shared')
                  : s.prefs.output === 'exclusive'
                    ? text('WASAPI 独占', 'WASAPI exclusive')
                    : text('WASAPI 共享', 'WASAPI shared')}
            </small>
          </div>
          <p>
            {!id
              ? text('请在设置的音频输出中选择具体设备。', 'Select a specific output in Settings.')
              : active
                ? text(
                    '已关联。临时调整不会改写已保存的配置。',
                    'Linked. Live edits leave the saved settings intact.'
                  )
                : bound
                  ? text('已保存配置，自动切换已暂停。', 'Saved. Automatic switching is paused.')
                  : text(
                      '绑定后，再次使用这台设备时会自动载入当前音效。',
                      'Link this output to recall the current sound when it returns.'
                    )}
          </p>
          <div className="device-actions">
            <button
              disabled={!id || pending || full}
              className="device-main"
              onBlur={() => check('')}
              onClick={() =>
                id &&
                act(
                  { action: 'bind', id },
                  text('已保存设备配置', 'Output saved'),
                  bound ? 'bind:' + id : ''
                )
              }
            >
              <Link2 size={15} />
              {full
                ? text('配置已满', 'List full')
                : confirm === 'bind:' + id
                  ? text('确认覆盖', 'Replace settings')
                  : bound
                    ? text('更新配置', 'Update settings')
                    : text('绑定当前音效', 'Link current sound')}
            </button>
            {bound && (
              <button
                disabled={pending}
                onClick={() =>
                  id &&
                  act(
                    { action: 'recall', id },
                    text('已恢复并开启自动切换', 'Restored and enabled automatic switching')
                  )
                }
              >
                <Icon name="recallDevice" size={14} />
                {text('重新载入', 'Recall')}
              </button>
            )}
          </div>
          <div role="status" key={id}>
            {notice}
          </div>
        </Module>
        <Module title={text('设备配置', 'Output profiles')} icon={MonitorSpeaker} en={en}>
          <label className="device-toggle">
            {text('按输出自动切换', 'Switch automatically')}
            <input
              type="checkbox"
              checked={!!state?.enabled}
              disabled={!routes.length || pending}
              onChange={(e) => void act({ action: 'toggle', enabled: e.target.checked }, '')}
            />
          </label>
          <ListViewport en={en} className="device-bindings">
            {routes.map((d) => (
              <div className="device-detail" key={d.id}>
                {d.id === id && <Check size={15} aria-label={text('当前设备', 'Current device')} />}
                <span>
                  {d.label}
                  <small>{d.id.startsWith('native:') ? 'WASAPI' : text('系统设备', 'System output')}</small>
                </span>
                <button
                  disabled={pending}
                  onBlur={() => check('')}
                  aria-label={
                    (confirm === d.id
                      ? text('确认解除 ', 'Confirm unlink ')
                      : text('解除绑定 ', 'Unlink ')) + d.label
                  }
                  onClick={() =>
                    void act(
                      { action: 'remove', id: d.id },
                      text('已解除绑定，保留当前音效', 'Unlinked. Current sound kept.'),
                      d.id
                    )
                  }
                >
                  {confirm === d.id ? text('确认解除', 'Unlink?') : <Unlink size={15} />}
                </button>
              </div>
            ))}
          </ListViewport>
          <p>
            {text(
              '保存 ViPER、DDC、均衡、声场与设备调音，保留音量、速度和音效总开关。首次绑定后，未绑定设备使用原声设置。',
              'Saves ViPER, DDC, EQ, spatial effects and device tuning. Volume, speed and the master switch stay unchanged. Unlinked outputs start with neutral settings.'
            )}
          </p>
        </Module>
      </div>
      <ViperExport s={s} en={en} />
    </div>
  )
}

function ViperExport({ s: { prefs: p }, en }: Props) {
  const text = (a: string, b: string) => (en ? b : a)
  const [format, choose] = useState(0)
  const [target, select] = useState(p.viperSpeaker ? 3 : 0)
  const [name, rename] = useState('LightMusic')
  const [status, note] = useState('')
  const [busy, wait] = useState(false)
  const folder = format === 0
  const legacy = format === 2
  const options = folder
    ? ({ format: 'folder', target: 'all', name } as const)
    : ({
        format: legacy ? 'prf' : 'xml',
        target: v4aTargets[target],
        name: legacy ? name : 'LightMusic'
      } as const)
  const valid = validV4aExport(options)
  async function save() {
    if (!valid || busy) return
    wait(true)
    note('')
    try {
      const ok = await window.light.exportV4a(options)
      note(
        ok
          ? text('预设已导出', 'Profile exported')
          : text('已取消，未写入文件', 'Cancelled. No file written.')
      )
    } catch {
      note(
        folder
          ? text(
              '请检查目录权限，或换一个未使用的预设名称。',
              'Check folder permissions or use a new profile name.'
            )
          : text(
              '导出失败，请检查文件扩展名和保存位置。',
              'Export failed. Check the extension and destination.'
            )
      )
    } finally {
      wait(false)
    }
  }
  return (
    <Module title={text('导出 V4A 预设', 'Export V4A profile')} icon={FileOutput} en={en}>
      <div className="device-export">
        <Segments
          label={text('文件格式', 'File format')}
          items={[text('完整目录', 'Folder'), 'XML', 'PRF']}
          value={format}
          change={(i) => {
            choose(i)
            note('')
          }}
        />
        <p>
          {folder
            ? text(
                '选择保存位置，新建同名目录。耳机、蓝牙和 USB 共用当前音色，扬声器只保留兼容项。',
                'Choose a parent folder. Headset, Bluetooth and USB share this sound. Speaker keeps supported effects only.'
              )
            : legacy
              ? text('旧版文本预设，每个文件保存一套音色。', 'Legacy text profile. One sound per file.')
              : text(
                  'Android 单设备配置。建议沿用原版文件名。',
                  'Android single-output profile. Keep the suggested filename.'
                )}
        </p>
        <Reveal>
          {!folder && (
            <>
              <strong>{text('目标设备', 'Target output')}</strong>
              <Segments
                label={text('目标设备', 'Target output')}
                items={en ? ['Headset', 'Bluetooth', 'USB', 'Speaker'] : ['耳机', '蓝牙', 'USB', '扬声器']}
                value={target}
                change={(i) => {
                  select(i)
                  note('')
                }}
              />
            </>
          )}
        </Reveal>
        <Reveal>
          {(folder || legacy) && (
            <div className="device-name">
              <strong>{text('预设名称', 'Profile name')}</strong>
              <ClearField
                className="pattern"
                value={name}
                change={(v) => {
                  rename(v)
                  note('')
                }}
                maxLength={60}
                placeholder={text('预设名称', 'Profile name')}
                aria-label={text('预设名称', 'Profile name')}
                clearLabel={text('清空名称', 'Clear name')}
              />
            </div>
          )}
        </Reveal>
        <div className="device-compat">
          <strong>{text('转换说明', 'Compatibility')}</strong>
          <p>
            {!folder && target === 3
              ? text(
                  '扬声器只保留均衡、混响、自动增益、音箱优化、输出和限幅。',
                  'Speaker files include EQ, reverb, AGC, speaker tuning, level and limiting.'
                )
              : text(
                  '转换当前 ViPER 增强和原版 DDC 型号。连续参数将取最近的原版档位。',
                  'Converts the ViPER stage and stock DDC ID. Continuous controls use the nearest original steps.'
                )}
          </p>
          <p>
            {text(
              '不含主均衡、个人 VDC、FET、复古功放和脉冲文件。',
              'Excludes the main EQ, personal VDC, FET, AnalogX and impulse files.'
            )}
          </p>
          <Reveal>
            {p.viperImpulse && (
              <p>{text('需在目标设备上重新选择脉冲。', 'Select the impulse again on the target device.')}</p>
            )}
          </Reveal>
          <Reveal>
            {!p.viperEnabled && (
              <p>{text('当前增强关闭，导出的开关也会关闭。', 'The exported stage will be off.')}</p>
            )}
          </Reveal>
        </div>
        <button className="device-main" disabled={!valid || busy} onClick={save}>
          <Icon name="exportFx" size={15} />
          {folder
            ? text('导出完整预设', 'Export profile folder')
            : text('导出 ', 'Export ') + options.format.toUpperCase()}
        </button>
        <div role="status">
          {valid ? status : text('请输入有效的预设名称。', 'Enter a valid profile name.')}
        </div>
      </div>
    </Module>
  )
}
