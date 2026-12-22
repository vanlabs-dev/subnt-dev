// PROTOTYPE, throwaway (issue #15). The chosen design: "Map with rail" on the research tokens,
// with Notable logos (logos only for subnets the rail lists, plus the 12 largest pools).
import type { Pass } from '../types';
import { MapWithRail } from './MapWithRail';
import { useLogos } from './Marks';
import { MarksNotable } from './MarksNotable';

export function Screener({ pass }: { pass: Pass }) {
  const logos = useLogos();
  return logos ? <MapWithRail pass={pass} marks={MarksNotable} logos={logos} /> : null;
}
