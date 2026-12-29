import { useLayoutEffect, useRef, useState } from 'react'
import { useAccountNavigation } from '../accounts/AccountNavigation'
import type { CatalogueRequest } from '../catalogue/SearchTypes'

type Credit = Omit<CatalogueRequest, 'id'>
type CreditView = CatalogueRequest & { accountVisit?: number }

// 播放器、评论与收藏共用详情栈。只有从账号页进入的详情随本次账号访问失效。
export function useLibraryOverlay(creditRequest: Credit | undefined, dismissMenu: () => void) {
  const [creditView, showCredit] = useState<CreditView>()
  const sequence = useRef(0)
  const closeCredit = () => showCredit(undefined)
  const personal = useAccountNavigation(() => {
    closeCredit()
    dismissMenu()
  })
  const account = personal.current
  const creditPage = creditView?.accountVisit && (!account || creditView.accountVisit !== personal.route?.visitId)
    ? undefined : creditView
  useLayoutEffect(() => {
    if (creditView?.accountVisit && !creditPage) closeCredit()
  }, [creditPage, creditView])
  function visitCredit(target: Credit & { accountVisit?: number }) {
    showCredit({ ...target, id: ++sequence.current })
  }
  function visitAccountCredit(target: Credit) {
    visitCredit({ ...target, accountVisit: personal.route?.visitId })
  }
  useLayoutEffect(() => {
    if (creditRequest) visitCredit({ ...creditRequest, fromPlayer: true })
  }, [creditRequest])
  const covered = !!creditPage || !!account
  return { personal, account, covered, creditPage, visitCredit, closeCredit, visitAccountCredit }
}
