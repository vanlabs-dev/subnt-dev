// PROTOTYPE, throwaway (issue #15). Variant G Network band: a thin strip of instruments.
// Each instrument is a button; tap or click shows its plain-words detail.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { MarketRow, Network } from '../market';
import type { Pass } from '../types';
import { Mark } from './VariantGCharts';
import { plural, signed } from './VariantGParts';

function age(time: string) {
  const min = Math.max(0, Math.round((Date.now() - Date.parse(time)) / 60000));
  return min < 60 ? `${min} min ago` : min < 48 * 60 ? `${Math.round(min / 60)} h ago` : `${Math.round(min / 1440)} d ago`;
}

function Inst({ id, open, setOpen, label, children, detail, className = '' }: {
  id: string; open: string | null; setOpen: (k: string | null) => void; label: string; children: ReactNode; detail: ReactNode; className?: string;
}) {
  const on = open === id;
  return (
    <div className={`vg-inst ${className}${on ? ' is-open' : ''}`}>
      <button type="button" className="vg-inst-btn" aria-expanded={on} aria-label={label} onClick={() => setOpen(on ? null : id)}>
        {children}
      </button>
      {on && <div className="vg-pop" role="note">{detail}</div>}
    </div>
  );
}

function Switch({ on, label }: { on: boolean; label: string }) {
  return (
    <span className={`vg-sw${on ? ' is-on' : ''}`} aria-label={`${label} ${on ? 'on' : 'off'}`} role="img">
      <span className="vg-sw-track"><span className="vg-sw-knob" /></span>
      <span className="vg-sw-lab">{label}</span>
    </span>
  );
}

// Semicircle gauge of the fullest subnet's use of its cap; tick at 90% (the "at the cap" rule).
function Gauge({ used, hot }: { used: number; hot: boolean }) {
  const R = 17, cx = 21, cy = 21;
  const pt = (f: number) => [cx - R * Math.cos(Math.PI * f), cy - R * Math.sin(Math.PI * f)];
  const f = Math.max(0, Math.min(1, used / 100));
  const [ex, ey] = pt(f);
  const [tx1, ty1] = [cx - (R - 5) * Math.cos(Math.PI * 0.9), cy - (R - 5) * Math.sin(Math.PI * 0.9)];
  const [tx2, ty2] = [cx - (R + 4) * Math.cos(Math.PI * 0.9), cy - (R + 4) * Math.sin(Math.PI * 0.9)];
  return (
    <svg className={`vg-gauge${hot ? ' is-hot' : ''}`} width={42} height={25} viewBox="0 0 42 25" aria-hidden>
      <path d={`M${cx - R} ${cy}A${R} ${R} 0 0 1 ${cx + R} ${cy}`} className="vg-gauge-track" />
      {f > 0 && <path d={`M${cx - R} ${cy}A${R} ${R} 0 0 1 ${ex.toFixed(2)} ${ey.toFixed(2)}`} className="vg-gauge-fill" />}
      <line x1={tx1} y1={ty1} x2={tx2} y2={ty2} className="vg-gauge-tick" />
    </svg>
  );
}

export function NetworkBand({ net, pass, rows, search, onAll }: { net: Network; pass: Pass; rows: MarketRow[]; search: ReactNode; onAll: () => void }) {
  const mk = (f: Pass['strip']['taoUsd']) => <Mark fig={f} spec={pass.spec} reviewedSpec={pass.reviewedSpec} />;
  // "..., 2026-12-21": the date goes in the kicker so the clamp never cuts it
  const lc = net.lastChange?.text ?? null;
  const lcm = lc ? /^(.*), (\d{4}-\d{2}-\d{2})$/.exec(lc) : null;
  const lcDate = lcm ? new Date(`${lcm[2]}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }) : null;
  const lcText = lcm ? lcm[1] : lc;
  const [open, setOpen] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(null); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(null); };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('pointerdown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open]);

  const fullest = (k: 'shortCapUsedPct' | 'longCapUsedPct') => {
    let top: MarketRow | null = null;
    rows.forEach((r) => { if ((r.s.cols[k].v ?? -1) > (top?.s.cols[k].v ?? -1)) top = r; });
    const atCap = rows.filter((r) => (r.s.cols[k].v ?? 0) >= 90).length;
    return { top: top as MarketRow | null, used: (top as MarketRow | null)?.s.cols[k].v ?? 0, atCap };
  };
  const sh = fullest('shortCapUsedPct'), lo = fullest('longCapUsedPct');
  const p = { open, setOpen };
  const med = net.median7dPct;
  const fill = net.subnetCount / net.subnetLimit;

  return (
    <div ref={ref} className="vg-band" role="region" aria-label="Network">
      <div className="vg-band-brand">
        <span className="vg-logo" aria-hidden><span /></span>
        <span className="vg-brand-t">subnt</span>
        <span className="vg-brand-pass" title={new Date(net.time).toUTCString()}>Block {net.block.toLocaleString('en-US')} · {age(net.time)}</span>
      </div>
      <div className="vg-band-insts">
        <Inst id="spec" {...p} className="vg-i-spec" label={`Spec ${net.spec}, ${net.reviewed ? 'reviewed' : `not reviewed, ${net.unreviewedCount} figures unreviewed`}`}
          detail={net.reviewed
            ? <>Live spec {net.spec} matches the reviewed spec. Every figure source is reviewed.</>
            : <>Live spec <b>{net.spec}</b>, reviewed spec <b>{net.reviewedSpec}</b>. {plural(net.unreviewedCount, 'figure')} read from changed sources and carry an unreviewed mark until review.</>}>
          <span className="vg-i-k">Live spec</span>
          <span className="vg-i-v">{net.spec}</span>
          <span className={`vg-badge ${net.reviewed ? 'is-ok' : 'is-warn'}`}>{net.reviewed ? '✓ Reviewed' : `${net.unreviewedCount} unreviewed`}</span>
        </Inst>
        <Inst id="gates" {...p} className="vg-i-gates" label={`Flow gate ${net.flowGateOn ? 'on' : 'off'}, price gate ${net.priceGateOn ? 'on' : 'off'}`}
          detail={<>Each subnet keeps a share of its price weight after the gates (its gate multiplier, 0 to 1). Flow gate is <b>{net.flowGateOn ? 'on' : 'off'}</b>, price gate is <b>{net.priceGateOn ? 'on' : 'off'}</b>.</>}>
          <span className="vg-i-k">Gates</span>
          <span className="vg-sws"><Switch on={net.flowGateOn} label="Flow" /><Switch on={net.priceGateOn} label="Price" /></span>
        </Inst>
        <Inst id="short" {...p} className="vg-i-cap" label={`Short cap ${net.shortCapPct}% of pool, fullest subnet ${sh.used.toFixed(0)}% used, ${sh.atCap} at the cap`}
          detail={<>Shorts may take up to <b>{net.shortCapPct}% of a pool</b>. Shorting is <b>{net.shortingOn ? 'on' : 'off'}</b>. The fullest subnet{sh.top ? `, SN${sh.top.s.netuid} ${sh.top.s.name},` : ''} uses <b>{sh.used.toFixed(0)}%</b> of its cap. At the cap means 90% used or more: {sh.atCap ? <b>{plural(sh.atCap, 'subnet')}</b> : 'none today'}.</>}>
          <Gauge used={sh.used} hot={sh.atCap > 0} />
          <span className="vg-cap-t">
            <span className="vg-i-k">Short cap {!net.shortingOn && <em>off</em>}</span>
            <span className="vg-i-v">{net.shortCapPct}%<small className="vg-ofpool"> of pool</small></span>
            <span className={`vg-cap-sub${sh.atCap ? ' is-hot' : ''}`}>{sh.atCap ? `${sh.atCap} at cap` : `max ${sh.used.toFixed(0)}% used`}</span>
          </span>
        </Inst>
        <Inst id="long" {...p} className="vg-i-cap" label={`Long cap ${net.longCapPct}% of pool, fullest subnet ${lo.used.toFixed(0)}% used`}
          detail={<>Longs may take up to <b>{net.longCapPct}% of a pool</b>. Plain longs are <b>{net.plainLongsOn ? 'on' : 'off'}</b>, buy longs are <b>{net.buyLongsOn ? 'on' : 'off'}</b>. The fullest subnet uses <b>{lo.used.toFixed(0)}%</b> of its cap.</>}>
          <Gauge used={lo.used} hot={lo.atCap > 0} />
          <span className="vg-cap-t">
            <span className="vg-i-k">Long cap</span>
            <span className="vg-i-v">{net.longCapPct}%<small className="vg-ofpool"> of pool</small></span>
            <span className="vg-cap-sub"><span className={`vg-dotsw${net.plainLongsOn ? ' is-on' : ''}`} />plain <span className={`vg-dotsw${net.buyLongsOn ? ' is-on' : ''}`} />buy</span>
          </span>
        </Inst>
        <Inst id="tao" {...p} className="vg-i-tao" label={`TAO ${net.taoUsd != null ? `$${net.taoUsd.toFixed(2)}` : 'no value'}`}
          detail={<>TAO price in US dollars at this pass.</>}>
          <span className="vg-i-k">TAO</span>
          <span className="vg-i-v">{net.taoUsd != null ? `$${net.taoUsd.toFixed(2)}` : '–'}{mk(pass.strip.taoUsd)}</span>
        </Inst>
        <Inst id="med" {...p} className="vg-i-med" label={`Median 7d change ${signed(med)}`}
          detail={<>Half of all subnets moved more than <b>{signed(med)}</b> over 7 days, half less.</>}>
          <span className="vg-i-k">Median 7d</span>
          <span className={`vg-i-v vg-t-${(med ?? 0) >= 0 ? 'up' : 'down'}`}>{signed(med) || '–'}{mk(pass.strip.median7dPct)}</span>
          <span className="vg-medbar" aria-hidden><span style={{ [(med ?? 0) >= 0 ? 'left' : 'right']: '50%', width: `${Math.min(50, Math.abs(med ?? 0) * 2.5)}%` }} className={`vg-t-${(med ?? 0) >= 0 ? 'up' : 'down'}`} /></span>
        </Inst>
        <Inst id="count" {...p} className="vg-i-count" label={`${net.subnetCount} of ${net.subnetLimit} subnets`}
          detail={<><b>{net.subnetCount}</b> subnets registered of a limit of <b>{net.subnetLimit}</b>. {net.subnetLimit - net.subnetCount} slots open.</>}>
          <span className="vg-i-k">Subnets</span>
          <span className="vg-i-v">{net.subnetCount}<small>/{net.subnetLimit}</small></span>
          <span className="vg-meter" aria-hidden><span style={{ width: `${fill * 100}%` }} /></span>
        </Inst>
        <Inst id="change" {...p} className="vg-i-change" label={`Last parameter change: ${net.lastChange?.text ?? 'none in this pass'}`}
          detail={<>{net.lastChange?.text ?? 'No parameter change in this pass.'}<br /><button type="button" className="vg-link" onClick={onAll}>All subnets →</button></>}>
          <span className="vg-i-k">Last change{lcDate && <> · {lcDate}</>}</span>
          <span className="vg-change-t">{lcText ?? 'None in this pass'}</span>
        </Inst>
      </div>
      <div className="vg-band-search">{search}</div>
    </div>
  );
}
