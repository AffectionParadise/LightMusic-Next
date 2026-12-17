import type { ReactNode } from 'react'
import { SettingExplanation } from '../settings/SettingExplanation'
import type { playbackHelp } from './playbackHelp'

export function ToolHeading({
  title,
  pref,
  en,
  children
}: {
  title: string
  pref: keyof typeof playbackHelp
  en: boolean
  children?: ReactNode
}) {
  return (
    <SettingExplanation title={title} pref={pref} en={en} action={children}>
      <h3>{title}</h3>
    </SettingExplanation>
  )
}
