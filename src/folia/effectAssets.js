import { useEffect, useState } from 'react'
import { useVisualizerAssetStore as store } from '@/stores/useVisualizerAssetStore'
import { getCustomCappellaEmojiPack } from '@/services/cappellaEmojiPack'
import { getCustomCappellaAvatar } from '@/services/cappellaAvatarPack'
import { getMonetPortraitImage } from '@/services/monetPortraitImage'

// Each sandbox has its own blob URL table. Share only an invalidation signal,
// never file paths, across the inspector, preview and active stage.
export function useEffectAssets(mode, inspector = false) {
  const [assets, setAssets] = useState({})
  useEffect(() => {
    if (mode !== 'cappella' && mode !== 'monet') return
    const bus = new BroadcastChannel('folia-images-' + mode)
    let urls = [],
      version = 0,
      restoring = false
    const image = ({ id, name, blob }) => {
      const url = URL.createObjectURL(blob)
      urls.push(url)
      return { id, name, url }
    }
    const release = () => {
      urls.forEach((url) => URL.revokeObjectURL(url))
      urls = []
    }
    const off = store.subscribe((now, prev) => {
      if (
        mode === 'monet'
          ? now.storedMonetPortraitImage === prev.storedMonetPortraitImage
          : now.storedCappellaAvatarPack === prev.storedCappellaAvatarPack &&
            now.storedCappellaEmojiPack === prev.storedCappellaEmojiPack
      )
        return
      release()
      const next =
        mode === 'monet'
          ? {
              monetPortraitImage: now.storedMonetPortraitImage ? image(now.storedMonetPortraitImage) : null
            }
          : {
              cappellaCustomAvatarImages: now.storedCappellaAvatarPack.map(image),
              cappellaCustomEmojiImages: now.storedCappellaEmojiPack.map(image)
            }
      store.setState(next)
      setAssets({ mode, props: next })
      if (inspector && !restoring) bus.postMessage('changed')
    })
    async function restore() {
      const current = ++version
      const data =
        mode === 'monet'
          ? {
              storedMonetPortraitImage: await getMonetPortraitImage().catch(() => null),
              isLoadingMonetPortraitImage: false
            }
          : {
              storedCappellaEmojiPack: await getCustomCappellaEmojiPack().catch(() => []),
              storedCappellaAvatarPack: await getCustomCappellaAvatar().catch(() => []),
              isLoadingCappellaCustomAvatarPack: false,
              isLoadingCappellaCustomEmojiPack: false
            }
      if (current !== version) return
      restoring = true
      store.setState(data)
      restoring = false
    }
    void restore()
    bus.onmessage = () => void restore()
    return () => {
      ++version
      off()
      bus.close()
      release()
      setAssets({})
    }
  }, [mode, inspector])
  return assets.mode === mode ? assets.props : {}
}
