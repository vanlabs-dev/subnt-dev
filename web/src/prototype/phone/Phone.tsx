// PROTOTYPE, throwaway (issue #30). Phone-first screener: three layouts on the same route, switched by ?pv=.
// A phone (coarse pointer, at most 600 px wide) gets them by default; ?pv= forces them on any screen.
// A "Map first": map about 3/4 of the screen, low sheet, axis bar at the bottom, subnet slides up.
// B "Tab bar": Map, Movers, Watchlist, Search as full screens, subnet pushed from the right.
// C "List first": one scrolling page, map card, sticky list switch, subnet as its own page.
// D "Quadrant tiles": the four quadrants as a 2x2 grid of top movers, then the lists, no map.
// E "Mini-chart list": sections of rows with wide mini charts, the map one link away.
// 0 "Current": today's sheet layout, the baseline to compare against on the same phone.
import { useState } from 'react';
import { PrototypeSwitcher } from '../PrototypeSwitcher';
import type { Pass } from '../types';
import { useLogos } from '../screener/Marks';
import { tokenVars } from '../screener/tokens';
import { Screener } from '../screener/Screener';
import '../screener/map-marks.css';
import './phone.css';
import { PhoneA } from './PhoneA';
import { PhoneB } from './PhoneB';
import { PhoneC } from './PhoneC';
import { PhoneD } from './PhoneD';
import { PhoneE } from './PhoneE';

// Round 2 (owner, 2026-12-23: the map is too crammed to read on a phone): D and E lead without the map.
// Round 1 (A, B, C, all map-led) stays reachable by ?pv= for the record.
const VARIANTS = [
  { key: 'D', name: 'Quadrant tiles' },
  { key: 'E', name: 'Mini-chart list' },
  { key: '0', name: 'Current' },
];
const VIEWS = { A: PhoneA, B: PhoneB, C: PhoneC, D: PhoneD, E: PhoneE } as const;

export function wantsPhone() {
  if (new URLSearchParams(location.search).has('pv')) return true;
  return window.matchMedia('(pointer: coarse) and (max-width: 600px)').matches;
}

const readPv = () => {
  const v = new URLSearchParams(location.search).get('pv') ?? 'D';
  return v === '0' || v in VIEWS ? (v as keyof typeof VIEWS | '0') : 'D';
};

export function Phone({ pass }: { pass: Pass }) {
  const logos = useLogos();
  const [pv, setPv] = useState(readPv);
  const change = (k: string) => {
    const url = new URL(location.href);
    url.searchParams.set('pv', k);
    url.searchParams.delete('sn');
    history.replaceState(null, '', url);
    window.scrollTo(0, 0);
    setPv(readPv());
  };
  const switcher = <PrototypeSwitcher top variants={VARIANTS} current={pv} onChange={change} />;
  if (pv === '0') return <><Screener pass={pass} />{switcher}</>;
  if (!logos) return null;
  const View = VIEWS[pv];
  return (
    <div className={`mm ph-root${pv === 'C' || pv === 'D' || pv === 'E' ? ' is-doc' : ''}`} style={tokenVars}>
      <View key={pv} pass={pass} logos={logos} />
      {switcher}
    </div>
  );
}
