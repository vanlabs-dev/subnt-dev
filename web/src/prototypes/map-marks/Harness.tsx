// PROTOTYPE, throwaway (map-marks). Design exploration harness: one "Map with rail" at a time, full size,
// switched by the picker from the prototype skill. Variants differ only in how the map marks show.
// Reached with ?proto=map-marks; ?v=1..3 picks the variant.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Pass } from '../../prototype/types';
import { MapWithRail } from './MapWithRail';
import { useLogos, type MarkRenderer } from './Marks';
import { MarksAll } from './MarksAll';
import { MarksNotable } from './MarksNotable';
import { MarksReveal } from './MarksReveal';
import './picker.css';

const VARIANTS: { name: string; marks: MarkRenderer }[] = [
  { name: 'All logos', marks: MarksAll },
  { name: 'Reveal on zoom', marks: MarksReveal },
  { name: 'Notable logos', marks: MarksNotable },
];

function readV() {
  const v = parseInt(new URLSearchParams(location.search).get('v') ?? '', 10);
  return v >= 1 && v <= VARIANTS.length ? v - 1 : 0;
}

export function Harness({ pass }: { pass: Pass }) {
  const logos = useLogos();
  const [current, setCurrent] = useState(readV);
  const [mount, setMount] = useState(0);
  const [phone, setPhone] = useState(() => window.innerWidth <= 720);
  const [ready, setReady] = useState(false);
  const items = useRef<(HTMLButtonElement | null)[]>([]);
  const highlight = useRef<HTMLSpanElement>(null);

  const setActive = (i: number) => {
    if (i < 0 || i >= VARIANTS.length) return;
    setCurrent(i);
    setMount((m) => m + 1);
    const url = new URL(location.href);
    url.searchParams.set('v', String(i + 1));
    history.replaceState(history.state, '', url);
  };
  const replay = () => setMount((m) => m + 1);

  const moveHighlight = () => {
    const el = items.current[current];
    const hl = highlight.current;
    if (!el || !hl) return;
    hl.style.width = `${el.offsetWidth}px`;
    hl.style.transform = `translateX(${el.offsetLeft}px)`;
  };
  useLayoutEffect(moveHighlight, [current, phone]);

  useEffect(() => {
    const onResize = () => { setPhone(window.innerWidth <= 720); moveHighlight(); };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  });

  useEffect(() => {
    // enable the slide only after first paint, so load doesn't animate
    let b = 0;
    const a = requestAnimationFrame(() => { b = requestAnimationFrame(() => setReady(true)); });
    return () => { cancelAnimationFrame(a); cancelAnimationFrame(b); };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const num = parseInt(e.key, 10);
      if (num >= 1 && num <= VARIANTS.length) setActive(num - 1);
      else if (e.key === 'ArrowRight') setActive((current + 1) % VARIANTS.length);
      else if (e.key === 'ArrowLeft') setActive((current - 1 + VARIANTS.length) % VARIANTS.length);
      else if (e.key === 'r' || e.key === 'R') replay();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });

  return (
    <>
      {logos && <MapWithRail key={mount} pass={pass} marks={VARIANTS[current].marks} logos={logos} />}
      <nav className="proto-picker" aria-label="Prototype variants" data-ready={ready ? '' : undefined} data-position={phone ? 'top' : undefined}>
        <span className="proto-picker-highlight" aria-hidden="true" ref={highlight} />
        {VARIANTS.map((v, i) => (
          <button
            key={v.name}
            ref={(el) => { items.current[i] = el; }}
            type="button"
            className="proto-picker-item"
            data-active={i === current ? '' : undefined}
            aria-current={i === current ? 'true' : undefined}
            onClick={() => setActive(i)}
          >
            {v.name}
          </button>
        ))}
        <span className="proto-picker-divider" aria-hidden="true" />
        <button type="button" className="proto-picker-item proto-picker-replay" aria-label="Replay animation (R)" onClick={replay}>↻</button>
      </nav>
    </>
  );
}
