// PROTOTYPE, throwaway (issue #15). Shared mark parts: the logo index, the disc with its rings and
// risk badge, and the renderer contract each variant fills in (MarksAll, MarksReveal, MarksNotable).
import { useEffect, useState, type ReactNode } from 'react';

export type Logos = { src: Record<number, string | null>; light: Set<number> };
export type MarkIn = {
  n: number; d: number; logo: string | null; light: boolean;
  reds: number; watched: boolean; notable: boolean;
};
export type MarkState = 'hover' | 'sel' | null;
export type MarkRenderer = {
  // true when the mark shows its logo disc at zoom k; false means the plain 8px disc
  face: (m: MarkIn, k: number, state: MarkState) => boolean;
  Mark: (p: { m: MarkIn; face: boolean; state: MarkState }) => ReactNode;
  legend: string;
};

export const PLAIN_D = 8;
export const discD = (pool: number, maxPool: number) => 14 + 26 * Math.sqrt(Math.max(0, pool) / maxPool);

// Outer radius of everything drawn for a mark, cutout included. Labels and the tooltip sit past it.
export function outerR(m: MarkIn, r: number, state: MarkState) {
  let o = r + (m.reds > 0 ? 1.5 : 1);
  if (m.watched) o += 3;
  if (state === 'sel') o += 4;
  return o + 1.5;
}

// Disc of radius r: map-colour cutout, logo (or empty disc, or plain), ring, watch ring, selection ring, risk badge.
export function Disc({ m, r, plain, state }: { m: MarkIn; r: number; plain?: boolean; state: MarkState }) {
  const risk = m.reds > 0;
  const rw = risk ? 1.5 : 1;
  let o = r + rw;
  const watchR = o + 2.5;
  if (m.watched) o += 3;
  const selR = o + 3;
  if (state === 'sel') o += 4;
  const d = 2 * r;
  const logo = !plain && m.logo;
  const digit = !plain && d >= 24;
  const bd = digit ? Math.max(14, 0.4 * d) : Math.max(6, 0.4 * d);
  const bx = r * Math.SQRT1_2;
  return (
    <>
      <circle r={o + 1.5} className="mm-cut" />
      <circle r={r} className={`mm-disc${!plain && !m.logo ? ' is-empty' : ''}`} />
      {logo && (
        <image href={m.logo!} x={-r} y={-r} width={d} height={d} clipPath="url(#mm-disc)"
          preserveAspectRatio="xMidYMid slice" className={m.light ? 'is-light' : undefined} />
      )}
      {!plain && !m.logo && d >= 22 && <text className="mm-disc-n" dy="0.35em">{m.n}</text>}
      <circle r={r + rw / 2} strokeWidth={rw} className={`mm-ring${state === 'hover' ? ' is-hi' : risk ? ' is-risk' : ''}`} />
      {m.watched && <circle r={watchR} className="mm-watch" />}
      {state === 'sel' && <circle r={selR} className="mm-sel" />}
      {risk && (
        <g transform={`translate(${bx.toFixed(2)} ${(-bx).toFixed(2)})`}>
          <circle r={bd / 2 + 1.5} className="mm-cut" />
          <circle r={bd / 2} className="mm-badge" />
          {digit && <text className="mm-badge-n" dy="0.35em">{m.reds}</text>}
        </g>
      )}
    </>
  );
}

// Logo index plus a cheap white-ground check: draw each logo to a canvas once and sample its four
// corners. Opaque near-white corners get brightness(0.9) on the map.
export function useLogos(): Logos | null {
  const [logos, setLogos] = useState<Logos | null>(null);
  useEffect(() => {
    let live = true;
    fetch('/prototype-logos/index.json')
      .then((r) => (r.ok ? r.json() : {}))
      .catch(() => ({}))
      .then(async (raw: Record<string, string | null>) => {
        const src: Record<number, string | null> = {};
        for (const [k, v] of Object.entries(raw)) src[Number(k)] = v;
        if (!live) return;
        setLogos({ src, light: new Set() });
        const light = new Set<number>();
        const cv = document.createElement('canvas');
        cv.width = cv.height = 96;
        const cx = cv.getContext('2d', { willReadFrequently: true });
        if (!cx) return;
        await Promise.all(Object.entries(src).map(async ([n, url]) => {
          if (!url) return;
          const img = new Image();
          img.src = url;
          try { await img.decode(); } catch { return; }
          cx.clearRect(0, 0, 96, 96);
          cx.drawImage(img, 0, 0, 96, 96);
          const px = [[3, 3], [92, 3], [3, 92], [92, 92]].map(([x, y]) => cx.getImageData(x, y, 1, 1).data);
          if (px.every((p) => p[3] > 200 && Math.min(p[0], p[1], p[2]) > 215)) light.add(Number(n));
        }));
        if (live) setLogos({ src, light });
      });
    return () => { live = false; };
  }, []);
  return logos;
}
