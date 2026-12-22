// PROTOTYPE, throwaway (issue #15). Variant A hand-rolled SVG charts.
import { useId, useState } from 'react';
import type { Point } from '../types';

type Props = {
  points: Point[]; field: 'price' | 'poolTao'; height: number;
  fmtv: (v: number) => string; fmtt: (t: string) => string; label: string;
};

const W = 520;

export function LineChart({ points, field, height, fmtv, fmtt, label }: Props) {
  const id = useId();
  const [hover, setHover] = useState<number | null>(null);
  if (points.length < 2) return <div className="va-chart-empty">No history</div>;
  const vals = points.map((p) => p[field]);
  let lo = Math.min(...vals);
  let hi = Math.max(...vals);
  if (hi === lo) { hi += 1; lo -= 1; }
  const pad = (hi - lo) * 0.08;
  lo -= pad; hi += pad;
  const top = 8, bot = height - 18;
  const x = (i: number) => (i / (points.length - 1)) * W;
  const y = (v: number) => top + (1 - (v - lo) / (hi - lo)) * (bot - top);
  const d = vals.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join('');
  const first = vals[0], last = vals[vals.length - 1];
  const tone = last >= first ? 'va-up' : 'va-dn';
  const chg = ((last - first) / first) * 100;
  const hi0 = Math.max(...vals), lo0 = Math.min(...vals);
  const hv = hover == null ? null : points[hover];

  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const i = Math.round(((e.clientX - r.left) / r.width) * (points.length - 1));
    setHover(Math.max(0, Math.min(points.length - 1, i)));
  };

  return (
    <figure className={`va-chart ${tone}`}>
      <figcaption className="va-chart-cap">
        <span className="va-chart-label">{label}</span>
        <span className="va-chart-read">
          {hv ? (
            <><b>{fmtv(hv[field])}</b> <span className="va-muted">{fmtt(hv.t)}</span></>
          ) : (
            <><b>{fmtv(last)}</b> <span className={tone}>{chg >= 0 ? '+' : '−'}{Math.abs(chg).toFixed(1)}%</span></>
          )}
        </span>
      </figcaption>
      <div className="va-chart-plot" style={{ height }}>
      <svg
        viewBox={`0 0 ${W} ${height}`} preserveAspectRatio="none" className="va-chart-svg"
        role="img" aria-label={`${label}: from ${fmtv(first)} to ${fmtv(last)}, high ${fmtv(hi0)}, low ${fmtv(lo0)}`}
        onPointerMove={onMove} onPointerLeave={() => setHover(null)}
      >
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="currentColor" stopOpacity=".22" />
            <stop offset="1" stopColor="currentColor" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0.25, 0.5, 0.75].map((f) => (
          <line key={f} x1="0" x2={W} y1={top + f * (bot - top)} y2={top + f * (bot - top)} className="va-grid" />
        ))}
        <path d={`${d}L${W} ${bot}L0 ${bot}Z`} fill={`url(#${id})`} />
        <path d={d} className="va-line" vectorEffect="non-scaling-stroke" />
        {hover != null && (
          <>
            <line x1={x(hover)} x2={x(hover)} y1={top} y2={bot} className="va-cross" vectorEffect="non-scaling-stroke" />
          </>
        )}
      </svg>
      {hover != null && (
        <span className="va-dot" style={{ left: `${(x(hover) / W) * 100}%`, top: y(vals[hover]) }} />
      )}
      </div>
      <div className="va-chart-axis">
        <span>{fmtt(points[0].t)}</span>
        <span>H {fmtv(hi0)} · L {fmtv(lo0)}</span>
        <span>{fmtt(points[points.length - 1].t)}</span>
      </div>
    </figure>
  );
}
