// PROTOTYPE, throwaway (issue #30). Phone-first screener. A phone (coarse pointer, at most 600 px wide)
// gets it in place of the sheet layout; ?phone forces it on any screen. Landscape phones are wider than
// 600 px and keep the sheet layout.
import type { Pass } from '../types';
import { useLogos } from '../screener/Marks';
import { tokenVars } from '../screener/tokens';
import '../screener/map-marks.css';
import './phone.css';
import { PhoneScreener } from './PhoneScreener';

export function wantsPhone() {
  if (new URLSearchParams(location.search).has('phone')) return true;
  return window.matchMedia('(pointer: coarse) and (max-width: 600px)').matches;
}

export function Phone({ pass }: { pass: Pass }) {
  const logos = useLogos();
  if (!logos) return null;
  return (
    <div className="mm ph-root is-doc" style={tokenVars}>
      <PhoneScreener pass={pass} logos={logos} />
    </div>
  );
}
