import { useLayoutEffect, useRef, useState } from 'react'
import type { LxBatchResult } from '../../../../shared/model'
import { askUser } from '../../ui/DecisionDialog'
import { useLayerClosing } from '../../ui/Popups'
import type { LxItem } from './lxLibrary'

type Action = 'verify' | 'export' | 'remove'
type Progress = { index: number; total: number; name: string }

// 即使同一个音源先后出现在不同批次，也只消费本次校验的进度和取消信号。
export function useLxBatch(sources: LxItem[], en: boolean) {
  const tr = (zh: string, english: string) => (en ? english : zh)
  const [busy, start] = useState<Action>()
  const [progress, update] = useState<Progress>()
  const [message, report] = useState('')
  const [error, warn] = useState('')
  const [checks, results] = useState(new Map<string, string>())
  const token = useRef('')
  const closing = useLayerClosing()
  const failed = sources.filter((x) => checks.get(x.id))

  function cancel() {
    if (token.current) void window.light.send({ type: 'lxCancel', token: token.current })
  }

  useLayoutEffect(() => {
    if (!closing) return cancel
  }, [closing])

  async function run(action: Action, targets: LxItem[], hidden = 0) {
    if (busy || !targets.length || closing) return false
    const ids = targets.map((x) => x.id)
    const active = sources.find((x) => x.enabled)?.id ?? null
    if (action === 'remove') {
      const affected = targets.find((x) => x.enabled)
      const detail = affected
        ? tr(
            '包含正在使用的音源「' + affected.name + '」，移除后将恢复内置解析。',
            'Removing the active source “' + affected.name + '” restores built-in resolution.'
          )
        : tr('只移除音源库中的脚本，原始文件会保留。', 'Original files will be kept.')
      const answer = await askUser({
        kind: 'remove',
        title: tr(
          '移除所选的 ' + ids.length + ' 个音源？',
          'Remove selected sources (' + ids.length + ')?'
        ),
        description:
          (hidden
            ? tr('有 ' + hidden + ' 项不在当前筛选结果中。', hidden + ' outside this filter. ')
            : '') + detail,
        items: targets.map((x) => ({
          title: x.name,
          reason: [x.extension?.format || 'LX', x.version, x.id.slice(0, 8)].filter(Boolean).join(' · '),
          badge: x.enabled ? tr('使用中', 'Active') : undefined
        })),
        danger: true,
        confirm: tr('确认移除', 'Remove sources')
      })
      if (answer !== 'confirm') return false
    }
    start(action)
    warn('')
    report('')
    let unsubscribe: (() => void) | undefined
    try {
      const key = crypto.randomUUID()
      if (action === 'verify') {
        token.current = key
        update({ index: 0, total: ids.length, name: targets[0].name })
        unsubscribe = window.light.onLxProgress?.((event) => {
          if (event.token !== key) return
          const index = ids.indexOf(event.id)
          if (index >= 0) update({ index, total: ids.length, name: targets[index].name })
        })
      }
      const reply = await window.light.send(
        action === 'verify'
          ? { type: 'lxBatchVerify', ids, token: key }
          : action === 'export'
            ? { type: 'lxBatchExport', ids }
            : { type: 'lxBatchDelete', ids, active }
      )
      if (!reply) return false
      if (!reply.startsWith('{"saved":')) {
        warn(reply)
        return false
      }
      const { saved, failed = [], cancelled }: LxBatchResult = JSON.parse(reply)
      if (cancelled) {
        report(tr('已取消校验，未更改音源库。', 'Check cancelled. No changes saved.'))
        return false
      }
      if (action === 'verify') {
        const next = new Map(ids.map((id) => [id, '']))
        for (const entry of failed) next.set(entry.id, entry.error)
        results(next)
        report(
          tr('校验通过 ' + saved + ' 项', saved + ' passed') +
            (failed.length
              ? tr(
                  '，失败 ' + failed.length + ' 项，已保留原配置。',
                  ', ' + failed.length + ' failed. Previous settings kept.'
                )
              : '')
        )
      } else if (action === 'export') {
        report(tr('已导出 ' + saved + ' 个音源。', 'Exported ' + saved + ' sources.'))
      } else {
        report(tr('已移除 ' + saved + ' 个音源。', 'Removed ' + saved + ' sources.'))
        results((previous) => {
          const next = new Map(previous)
          for (const id of ids) next.delete(id)
          return next
        })
      }
      return true
    } catch {
      warn(tr('音源操作失败，请重试。', 'Source operation failed. Try again.'))
      return false
    } finally {
      unsubscribe?.()
      token.current = ''
      update(undefined)
      start(undefined)
    }
  }

  return { busy, progress, message, error, checks, failed, run, cancel }
}
