// PROTOTYPE, throwaway (issue #30). Phone-first screener: three layouts on the same route, switched by ?pv=.
// A phone (coarse pointer, at most 600 px wide) gets them by default; ?pv= forces them on any screen.
// A "Map first": map about 3/4 of the screen, low sheet, axis bar at the bottom, subnet slides up.
// B "Tab bar": Map, Movers, Watchlist, Search as full screens, subnet pushed from the right.
// C "List first": one scrolling page, map card, sticky list switch, subnet as its own page.
import { useState } from 'react';
import { PrototypeSwitcher } from '../PrototypeSwitcher';
import type { Pass } from '../types';
import { useLogos } from '../screener/Marks';
import { tokenVars } from '../screener/tokens';
import '../screener/map-marks.css';
import './phone.css';
import { PhoneA } from './PhoneA';
import { PhoneB } from './PhoneB';
import { PhoneC } from './PhoneC';

const VARIANTS = [
  { key: 'A', name: 'Map first' },
  { key: 'B', name: 'Tab bar' },
  { key: 'C', name: 'List first' },
];
const VIEWS = { A: PhoneA, B: PhoneB, C: PhoneC } as const;

export function wantsPhone() {
  if (new URLSearchParams(location.search).has('pv')) return true;
  return window.matchMedia('(pointer: coarse) and (max-width: 600px)').matches;
}

const readPv = () => {
  const v = new URLSearchParams(location.search).get('pv') ?? 'A';
  return v in VIEWS ? (v as keyof typeof VIEWS) : 'A';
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
  if (!logos) return null;
  const View = VIEWS[pv];
  return (
    <div className={`mm ph-root${pv === 'C' ? ' is-doc' : ''}`} style={tokenVars}>
      <View key={pv} pass={pass} logos={logos} />
      <PrototypeSwitcher top variants={VARIANTS} current={pv} onChange={change} />
    </div>
  );
}
