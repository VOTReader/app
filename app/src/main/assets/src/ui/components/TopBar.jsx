/* TopBar — the bar over every screen: what the screen puts in it, then the parts the app adds (the Continue button, Tabs, the gear's
   slot, the ⋯ menu). Drawn by ScreenLayout, and by ReaderPager for the reading page on show. */
import { ResumeReadingNavBtn } from './ResumeReadingNavBtn.jsx';
import { MoreMenuBtn } from './MoreMenu.jsx';
import { NavGearHost } from './NavButtons.jsx';
import { utilityNav } from './RootNav.jsx';

/** @param {{ navChildren?: any, utility?: any, root?: boolean, hideTabsBtn?: boolean, navEnd?: any, navRef?: any }} props */
export function TopBar({ navChildren, utility = null, root = false, hideTabsBtn = false, navEnd = null, navRef = null }) {
  // The slot after Tabs where NavButtons draws the Settings gear (NavGearHost, NavButtons.jsx).
  const [gearHost, setGearHost] = React.useState(/** @type {any} */ (null));
  const gearCtx = React.useMemo(() => ({ host: gearHost }), [gearHost]);
  return (
    <NavGearHost.Provider value={root || utility ? null : gearCtx}>
      {utility ? (
        <nav className="top-nav top-nav-utility" ref={navRef}>
          {utilityNav(utility)}
          <ResumeReadingNavBtn />
          {hideTabsBtn ? null : <TabsNavBtn />}
          {utility.menu || null}
        </nav>
      ) : (
        <nav className={root ? 'top-nav top-nav-root' : 'top-nav'} ref={navRef}>
          {navChildren}
          {root ? null : <ResumeReadingNavBtn />}
          {hideTabsBtn ? null : <TabsNavBtn />}
          {root ? navEnd : <span className="nav-gear-slot" ref={setGearHost} />}
          {root ? null : <MoreMenuBtn />}
        </nav>
      )}
    </NavGearHost.Provider>
  );
}
