// PROTOTYPE, throwaway (issue #30). Post view: one Share action turns the map or a subnet into a clean
// frame to screenshot: title, pass time, axis names and a subnt.dev watermark, no controls (research #29:
// people post screenshots, and the watermarked ones keep their source when cropped). Tap anywhere to close.
import { useEffect, useState } from 'react';
import { QUADRANT_LABEL, type Quadrant } from '../market';
import type { Logos } from '../screener/Marks';
import { priceText, signed } from '../screener/Parts';
import { change, periodPoints, PriceChart, type Period } from './PhoneSubnet';
import { AXIS_LONG, Logo, MapBox, QUAD_SUB, passWhen, quadCounts, type Screen } from './shared';
import { Tiles } from './tiles';

export type PostWhat = { kind: 'map' } | { kind: 'tiles' } | { kind: 'quad'; q: Quadrant } | { kind: 'subnet'; n: number; period: Period };

export function Post({ what, sc, logos, onClose }: { what: PostWhat; sc: Screen; logos: Logos; onClose: () => void }) {
  const [hint, setHint] = useState(true);
  useEffect(() => {
    document.body.classList.add('ph-posting');
    const t = window.setTimeout(() => setHint(false), 2200);
    return () => { document.body.classList.remove('ph-posting'); clearTimeout(t); };
  }, []);
  const row = what.kind === 'subnet' ? sc.m.rows.find((r) => r.s.netuid === what.n) : undefined;

  return (
    <div className="ph-post" role="dialog" aria-label="Post view. Take a screenshot, then tap to close." onClick={onClose}>
      <div className="ph-post-frame">
        <header className="ph-post-head">
          <span className="ph-post-brand">subnt.dev</span>
          <span className="ph-post-when">{passWhen(sc.pass)}</span>
        </header>

        {what.kind === 'map' && (
          <>
            <h2 className="ph-post-title">Bittensor subnets, 30 days against 7</h2>
            <MapBox sc={sc} logos={logos} strip={false} controls={false} still mark={false} className="ph-post-map" />
            <p className="ph-post-axes">Across: 30-day price change. Up: {AXIS_LONG[sc.up].toLowerCase()}. Size: pool TAO.</p>
          </>
        )}

        {what.kind === 'quad' && (
          <>
            <h2 className="ph-post-title">{QUADRANT_LABEL[what.q]} <span>{quadCounts(sc)[what.q]} subnets · {QUAD_SUB[what.q].toLowerCase()}</span></h2>
            <MapBox sc={sc} logos={logos} strip={false} controls={false} still mark={false} zoom={what.q} className="ph-post-map" />
            <p className="ph-post-axes">Across: 30-day price change. Up: {AXIS_LONG[sc.up].toLowerCase()}. Size: pool TAO.</p>
          </>
        )}

        {what.kind === 'tiles' && (
          <>
            <h2 className="ph-post-title">Bittensor subnets, 30 days against 7</h2>
            <Tiles sc={sc} logos={logos} onTile={() => {}} onOpen={() => {}} />
            <p className="ph-post-axes">Across: 30-day price change. Up: {AXIS_LONG[sc.up].toLowerCase()}. Biggest moves listed first.</p>
          </>
        )}

        {row && what.kind === 'subnet' && (() => {
          const pts = periodPoints(row.s, what.period);
          const c = change(pts);
          return (
            <>
              <div className="ph-post-sub">
                <Logo n={row.s.netuid} src={logos.src[row.s.netuid] ?? null} big />
                <h2 className="ph-post-title">{row.s.name} <span>SN{row.s.netuid}</span></h2>
              </div>
              <div className="ph-sub-price">
                <span className="ph-price">{priceText(row.s.cols.price.v)}<small> τ</small></span>
                <span className={`ph-badge is-lg ${c == null ? '' : c >= 0 ? 'is-up' : 'is-down'}`}>{signed(c)}</span>
                <span className="ph-when">{what.period}</span>
              </div>
              <PriceChart pts={pts} hi={null} setHi={() => {}} height={230} water={false} />
              <dl className="ph-keys is-post">
                <div><dt>7d</dt><dd className={(row.s.cols.ch7.v ?? 0) >= 0 ? 'is-up' : 'is-down'}>{signed(row.s.cols.ch7.v)}</dd></div>
                <div><dt>30d</dt><dd className={(row.s.cols.ch30.v ?? 0) >= 0 ? 'is-up' : 'is-down'}>{signed(row.s.cols.ch30.v)}</dd></div>
                <div><dt>On the map</dt><dd>{row.quadrant ? QUADRANT_LABEL[row.quadrant] : 'Too young'}</dd></div>
              </dl>
            </>
          );
        })()}

        <footer className="ph-post-foot">
          <span>Chain data, block {sc.pass.block.toLocaleString()}</span>
          <span className="ph-post-mark">subnt.dev</span>
        </footer>
      </div>
      <p className={`ph-post-hint${hint ? '' : ' is-gone'}`} aria-hidden>Take a screenshot. Tap to close.</p>
    </div>
  );
}
