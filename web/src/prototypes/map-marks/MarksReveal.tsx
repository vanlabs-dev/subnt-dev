// PROTOTYPE, throwaway (map-marks). Variant 2, "Reveal on zoom": plain 8px discs at the default view.
// The would-be logo disc scales with zoom as d * k * REVEAL; a mark switches to its logo once that
// reaches 14px, with a 180ms ease-out opacity crossfade. REVEAL keeps the largest disc (40px) just
// under 14px at k = 1, so the default view is all plain. The hovered, focused or selected mark always
// shows its face, so the rail-hover fly reveals the target even where its neighbours stay plain.
import { Disc, PLAIN_D, type MarkRenderer } from './Marks';

const REVEAL = 0.34;

export const MarksReveal: MarkRenderer = {
  face: (m, k, state) => state != null || m.d * k * REVEAL >= 14,
  Mark: ({ m, face, state }) => (
    <>
      <g className={`mm-face${face ? ' is-off' : ''}`}><Disc m={m} r={PLAIN_D / 2} plain state={state} /></g>
      <g className={`mm-face${face ? '' : ' is-off'}`}><Disc m={m} r={m.d / 2} state={state} /></g>
    </>
  ),
  legend: 'Logos appear as you zoom in',
};
