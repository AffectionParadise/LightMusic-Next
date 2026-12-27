import { sourceName } from '../../../../shared/catalogue'
import { officialAccountSources, type AccountSource } from '../../../../shared/sourceAccounts'
import type { AccountView } from './session'

const appNames: Record<AccountSource, [string, string]> = {
  NC: ['网易云音乐', 'NetEase Cloud Music'],
  KG: ['酷狗音乐', 'Kugou Music'],
  QQ: ['QQ 音乐', 'QQ Music'],
  QS: ['汽水音乐', 'Soda Music'],
  BI: ['哔哩哔哩', 'Bilibili'],
  XM: ['喜马拉雅', 'Ximalaya'],
  MG: ['咪咕音乐', 'Migu Music'],
  ME: ['猫耳 FM', 'Maoer FM'],
  FS: ['5sing', '5sing'],
  LZ: ['李志音乐站', 'Li Zhi'],
  DT: ['堆糖', 'Duitang'],
  DB: ['豆瓣', 'Douban'],
  QI: ['千千音乐', 'Qianqian Music'],
  KW: ['酷我音乐', 'Kuwo Music'],
  HK: ['好看视频', 'Haokan Video'],
  GG: ['咕咕音乐', 'Gugu Music'],
  HF: ['HiFiTi', 'HiFiTi'],
  FA: ['发姐', 'Fajie'],
  YY: ['音悦台', 'YinYueTai']
}

export const accountAppName = (source: AccountSource, en: boolean) => appNames[source][Number(en)]

const normalize = (text: string) => text.normalize('NFKC').toLowerCase().replace(/\s+/gu, '')

// Only search displayed identities. Never index login challenges, errors or expired names.
export function accountMatches({ source, phase, name }: Pick<AccountView, 'source' | 'phase' | 'name'>, query: string) {
  const words = query.trim().split(/\s+/u).map(normalize)
  const fields = [source, sourceName(source), ...appNames[source], phase === 'active' ? name || '' : ''].map(normalize)
  return words.every(word => fields.some(field => field.includes(word)))
}

export type LoginStep = 'scan' | 'phone' | 'website' | 'read' | 'check'

export function loginProgress(
  view: Pick<AccountView, 'source' | 'phase' | 'restoring' | 'retryAt' | 'officialLogin' | 'confirmedQr' | 'issuingQr' | 'login'>,
  checking: boolean
): { steps: LoginStep[]; current: LoginStep } | undefined {
  if (view.phase !== 'pending' || view.retryAt) return
  if (view.restoring) return { steps: ['check'], current: 'check' }
  if (view.issuingQr || view.login?.qr || view.confirmedQr) {
    const steps: LoginStep[] = ['scan', 'phone', 'read']
    if (view.confirmedQr && checking) steps.push('check')
    return {
      steps,
      current: view.confirmedQr ? (checking ? 'check' : 'read') : view.login?.scanned ? 'phone' : 'scan'
    }
  }
  if (view.officialLogin === 'pending' || officialAccountSources.some(source => source === view.source))
    return { steps: ['website', 'check'], current: checking ? 'check' : 'website' }
}
