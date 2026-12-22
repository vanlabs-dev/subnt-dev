// PROTOTYPE, throwaway (map-marks). Variant 1, "All logos": every plotted subnet is its logo disc
// at d = 14 + 26 * sqrt(pool / maxPool) screen px, at every zoom. Largest drawn first, rings keep the stack countable.
import { Disc, type MarkRenderer } from './Marks';

export const MarksAll: MarkRenderer = {
  face: () => true,
  Mark: ({ m, state }) => <Disc m={m} r={m.d / 2} state={state} />,
  legend: 'Every subnet shows its logo',
};
