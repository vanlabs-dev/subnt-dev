// PROTOTYPE, throwaway (issue #15). Variant 3, "Notable logos": a logo disc only for subnets the rail
// lists (any turn, any red signal, any change in 24h, or on the watchlist) plus the 12 largest by pool TAO. Every other
// subnet is a plain 8px disc at every zoom.
import { Disc, PLAIN_D, type MarkRenderer } from './Marks';

export const MarksNotable: MarkRenderer = {
  face: (m) => m.notable,
  Mark: ({ m, face, state }) => (face ? <Disc m={m} r={m.d / 2} state={state} /> : <Disc m={m} r={PLAIN_D / 2} plain state={state} />),
  legend: 'Logos on listed subnets and the 12 largest',
};
