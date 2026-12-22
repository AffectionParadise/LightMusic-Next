import { useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import weixin from '../../../../../resources/payment/weixin.png'
import alipay from '../../../../../resources/payment/alipay.png'
import { Icon, Segments } from '../../ui/Controls'
import { closeModal, openModal } from '../../ui/modalMotion'
import { iconHint } from '../../ui/Tooltip'
import { CoffeeArt } from './CoffeeArt'
import './donation.css'

// The original Java posters include the recipient hint and the provider branding.
// Never keep the previous poster on screen under a newly selected provider.
const posters = [weixin, alipay]

export function DonationDialog({ en, close }: { en: boolean; close: () => void }) {
  const tr = (zh: string, english: string) => (en ? english : zh)
  const dialog = useRef<HTMLDialogElement>(null)
  const [method, choose] = useState(0)
  const [zoom, enlarge] = useState(false)
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [cheers, cheer] = useState(0)
  const methods = [tr('微信支付', 'WeChat Pay'), tr('支付宝', 'Alipay')]
  const provider = methods[method]
  const zoomLabel = zoom ? tr('缩小收款码', 'Zoom out') : tr('放大收款码', 'Enlarge code')
  const messages = [
    tr('叮！祝你今天遇到一首单曲循环的歌。', 'Cheers! May you find a song worth playing on repeat.'),
    tr('干杯！愿你的每次随机播放都有惊喜。', 'Cheers! May shuffle bring you a new favorite.'),
    tr('这一杯，敬陪你走过四季的歌。', 'Here’s to the songs that stay with you all year.')
  ]
  useLayoutEffect(() => {
    const node = dialog.current!
    openModal(node)
    node.querySelector<HTMLButtonElement>('.segments [aria-pressed=true]')?.focus({ preventScroll: true })
    return () => closeModal(node)
  }, [])

  function back() {
    if (zoom) enlarge(false)
    else close()
  }

  return createPortal(
    <dialog
      ref={dialog}
      className="donation"
      data-zoom={zoom}
      aria-labelledby="donation-title"
      aria-describedby={zoom ? undefined : 'donation-note'}
      onCancel={(e) => {
        e.preventDefault()
        back()
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) back()
      }}
    >
      <div className="donation-sheet">
        <div className="donation-head">
          <Icon name="donate" />
          <h2 id="donation-title">{zoom ? provider : tr('捐赠', 'Donate')}</h2>
          <button className="btn" {...iconHint(tr('关闭', 'Close'))} onClick={close}>
            <Icon name="close" />
          </button>
        </div>
        <div className="donation-body scroll">
          <div className="donation-welcome">
            <CoffeeArt key={cheers} celebrating={!!cheers} />
            <h3>{tr('请轻音喝杯咖啡', 'Buy LightMusic a coffee')}</h3>
            <p role="status">
              {cheers
                ? messages[(cheers - 1) % messages.length]
                : en ? 'Enjoying LightMusic? Help keep it growing.' : <>如果轻音陪你度过了好时光，<br />欢迎支持它的开发与维护。</>}
            </p>
            <button
              className="pill primary donation-cheers"
              aria-description={tr('播放碰杯动画，不涉及支付', 'A playful animation, no payment involved')}
              onClick={() => cheer((n) => n + 1)}
            >
              {tr('隔空碰杯', 'Clink cups')}
            </button>
          </div>
          <div className="donation-payment">
            <Segments
              label={tr('捐赠方式', 'Donation method')}
              items={methods}
              value={method}
              change={(i) => {
                if (i === method) return
                setStatus('loading')
                choose(i)
              }}
            />
            {status === 'error' ? (
              <div className="donation-error">
                <p role="alert">{tr(provider + '收款码加载失败', 'Could not load the ' + provider + ' code.')}</p>
                <button className="pill" onClick={() => setStatus('loading')}>{tr('重试', 'Retry')}</button>
              </div>
            ) : (
              <button
                className="donation-code"
                aria-label={zoomLabel + ' · ' + provider}
                aria-expanded={zoom}
                aria-busy={status === 'loading'}
                disabled={status !== 'ready'}
                onClick={() => enlarge(!zoom)}
              >
                <img
                  key={method}
                  src={posters[method]}
                  alt={tr(provider + '收款码', provider + ' payment code')}
                  draggable={false}
                  onLoad={() => setStatus('ready')}
                  onError={() => setStatus('error')}
                />
                <span>
                  <Icon name={zoom ? 'zoomOut' : 'zoomIn'} size={15} />
                  {zoomLabel}
                </span>
              </button>
            )}
          </div>
        </div>
        <p id="donation-note">
          {tr(
            '捐赠完全自愿。请用' + (method === 0 ? '微信' : '支付宝') + '扫码，在手机上核对收款人和金额。',
            'Donations are optional. Scan with ' + provider + ' and check the recipient and amount.'
          )}
        </p>
      </div>
    </dialog>,
    document.fullscreenElement || document.querySelector('main')!
  )
}
