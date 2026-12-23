// PROTOTYPE, throwaway (issue #30). The plain scrolling-page shell shared by C, D and E: map-grey page
// behind the overscroll, a subnet as its own page, Back returns to the same scroll spot, Escape closes.
import { useEffect, useLayoutEffect, useRef } from 'react';
import { T } from '../screener/tokens';
import type { Screen } from './shared';

export function useDocPage(sc: Screen, onEscape: () => boolean) {
  const scrollY = useRef(0);
  useEffect(() => {
    const html = document.documentElement;
    const prev = html.style.background;
    html.style.background = T.map;
    return () => { html.style.background = prev; };
  }, []);

  const wasSel = useRef(sc.sel);
  useLayoutEffect(() => {
    if (sc.sel != null && wasSel.current == null) window.scrollTo(0, 0);
    if (sc.sel == null && wasSel.current != null) window.scrollTo(0, scrollY.current);
    wasSel.current = sc.sel;
  }, [sc.sel]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (!onEscape() && sc.sel != null) sc.close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // open a subnet, remembering where the home page was scrolled
  return (n: number) => { if (sc.sel == null) scrollY.current = window.scrollY; sc.open(n); };
}
