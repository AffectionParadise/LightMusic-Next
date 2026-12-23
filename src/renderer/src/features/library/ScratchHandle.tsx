import { Icon } from '../../ui/Controls'
import { Choice, MenuButton } from '../../ui/Popups'
import { scratchpadCommands } from '../commands/collectionCommands'
import type { PaletteContext } from '../commands/playerCommands'
import './scratchHandle.css'

// Read selection when the popup mounts. A selection can change without a
// parent render, and the clock can be stopped while browsing.
function ScratchChoices({ ctx }: { ctx: PaletteContext }) {
  const { en } = ctx
  return <>
    <div className="menu-heading">{en ? 'Listen later' : '稍后再听'}</div>
    {scratchpadCommands(ctx).map(action =>
      <Choice key={action.id} icon={action.icon} click={action.run}
        disabled={!!action.disabled} hint={action.disabled}>
        {en ? action.en : action.zh}{action.detail && ' · ' + action.detail}
      </Choice>)}
    <hr />
    <Choice icon="settings" click={() => ctx.open('settings:appearance')}>
      {en ? 'Appearance settings' : '外观设置'}
    </Choice>
  </>
}

export function ScratchHandle({ ctx }: { ctx: PaletteContext }) {
  const { s, en } = ctx
  const count = s.lists.find(list => list.id === 'scratchpad')?.ids.length ?? 0
  const title = (en ? 'Listen later' : '稍后再听') + ' · ' + count
  return <div className="scratch-edge">
    <div className="scratch-position" style={{ top: s.prefs.scratchPosition + '%' }}>
      <MenuButton title={title} cls={'scratch-handle ' + s.prefs.scratchHandle}
        menuClass="scratch-menu" content={<ScratchChoices ctx={ctx} />}>
        <Icon name="scratchpad" size={16} />
        <b aria-hidden="true">{count > 99 ? '99+' : count}</b>
      </MenuButton>
    </div>
  </div>
}
