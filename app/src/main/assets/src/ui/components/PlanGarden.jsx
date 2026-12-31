/* PlanGarden — a picture of A Return to The Garden as a page of a plan day: it turns with the plan's other pages, in the plan's
   frame, and ends with Next. The Garden itself (ui/screens/GardenView.jsx) stays the viewer to zoom and leaf through. The small
   picture comes with the app; the large one from the internet, over it. */

import { EndNav } from './EndNav.jsx';
import { UiButton } from './UiParts.jsx';
import { planHost } from '../../utils/plan-mode.js';
import { registerPageKind } from '../../utils/page-turn.js';
import { gardenUrl, gardenSmall, GARDEN_DEFAULT_TIER } from '../../utils/garden.js';

/** @param {{ place: { page: number } }} props */
export function PlanGarden({ place }) {
  const [state, setState] = React.useState(''), [n, setN] = React.useState(0), host = planHost();
  const again = () => { setState(''); setN((x) => x + 1); };
  React.useEffect(() => {
    if (state !== 'failed') return undefined;
    window.addEventListener('online', again);
    return () => window.removeEventListener('online', again);
  }, [state]);
  return (
    <ScreenLayout className="pm-garden">
      <div className="reading-column">
        <h1 className="sr-only">{'A Return to The Garden, page ' + place.page}</h1>
        <div className="pm-pic">
          <div className="garden-small" style={gardenSmall(place.page)} />
          <img key={n} src={gardenUrl(place.page, (host && host.gardenTier) || GARDEN_DEFAULT_TIER)} alt="" className="garden-page-img" style={{ opacity: state === 'shown' ? 1 : 0 }} onLoad={() => setState('shown')} onError={() => setState('failed')} />
        </div>
        {state === 'failed' ? <UiButton wide icon="reset" className="pm-again" onClick={again}>Try again</UiButton> : null}
        <div className="reading-end" />
        <EndNav />
      </div>
    </ScreenLayout>
  );
}

registerPageKind('plan-garden', (place) => <PlanGarden place={place} />);
