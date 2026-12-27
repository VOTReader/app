/* MenuRow — one row of the ⋯ menu (MoreMenu.jsx) and of the gear's sheet (QuickSettings.jsx). Cluster D, bundle-d. */
import { UiIcon } from './UiIcon.jsx';

/**
 * Its icon, its words, and beside them what it stands at or what it takes.
 * @param {{ icon?: any, label: any, sub?: any, onClick: () => void, dialog?: boolean, door?: boolean, className?: string }} p
 *   icon: UiIcon's name for it, or a picture of its own; dialog: a tap opens one; door: a tap leaves for another screen
 */
export function MenuRow({ icon = null, label, sub = null, onClick, dialog = false, door = false, className = '' }) {
  return (
    <button type="button" role="menuitem" className={'more-menu-item' + className} aria-haspopup={dialog ? 'dialog' : undefined} onClick={onClick}>
      {icon && typeof icon === 'string' ? <UiIcon name={icon} /> : icon || null}
      {sub ? <span className="more-menu-item-text"><span>{label}</span><span className="more-menu-item-sub">{sub}</span></span> : <span>{label}</span>}
      {door ? <UiIcon name="chev" size="sm" /> : null}
    </button>
  );
}
