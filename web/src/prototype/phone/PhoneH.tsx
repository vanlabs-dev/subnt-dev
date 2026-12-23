// PROTOTYPE, throwaway (issue #30). Variant H, "Zoom into a quadrant": the real map, but a phone shows one
// quadrant at a time, zoomed to fill the screen, with every subnet's logo and as many names as fit.
// The 2x2 locator at the bottom jumps between quadrants; the map flies there. Pan and pinch still work.
// Owner, 2026-12-23: the whole map is too crammed on a phone; the 2x2 grid read as a table.
import { useState } from 'react';
import { QUADRANT_LABEL, type Quadrant } from '../market';
import type { Pass } from '../types';
import type { Logos } from '../screener/Marks';
import { HeadTools, Overlays, useOverlays } from './overlays';
import { AxisPick } from './PhoneF';
import { Locator, MapBox, QUAD_ORDER, QUAD_SUB, quadCounts, useScreen } from './shared';

export function PhoneH({ pass, logos }: { pass: Pass; logos: Logos }) {
  const sc = useScreen(pass);
  const ov = useOverlays();
  const [q, setQ] = useState<Quadrant>('turningUp');
  const counts = quadCounts(sc);
  const step = (d: number) => setQ(QUAD_ORDER[(QUAD_ORDER.indexOf(q) + d + 4) % 4]);

  return (
    <div className="ph ph-h">
      <header className="ph-head">
        <span className="ph-title"><b>{QUADRANT_LABEL[q]}</b><span className="ph-fresh">{counts[q]}</span></span>
        <HeadTools ov={ov} post={{ kind: 'quad', q }} />
      </header>
      <div className="ph-h-pick"><AxisPick sc={sc} /></div>
      <MapBox sc={sc} logos={logos} strip={false} zoom={q} className="ph-h-map" />
      <nav className="ph-h-bar" aria-label="Quadrants">
        <button type="button" className="ph-icon" aria-label="Previous quadrant" onClick={() => step(-1)}>‹</button>
        <span className="ph-h-mid">
          <b>{QUADRANT_LABEL[q]}</b>
          <span>{QUAD_SUB[q]}</span>
        </span>
        <Locator at={q} onPick={setQ} counts={counts} />
        <button type="button" className="ph-icon" aria-label="Next quadrant" onClick={() => step(1)}>›</button>
      </nav>
      <Overlays sc={sc} logos={logos} ov={ov} home={QUADRANT_LABEL[q]} />
    </div>
  );
}
