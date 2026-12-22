// PROTOTYPE, throwaway (map-marks). Network band: one flush opaque bar, same cells as Variant I.
import type { MarketRow, Network } from '../../prototype/market';
import type { Pass } from '../../prototype/types';
import { StatusMark, ago, signed } from './Parts';

const AT_CAP = 90;

function Switch({ on, label }: { on: boolean; label: string }) {
  return (
    <span className={`mm-sw${on ? ' is-on' : ''}`} title={`${label} ${on ? 'on' : 'off'}`}>
      <i aria-hidden />
      <span>{label}</span>
      <span className="mm-sr">{on ? ' on' : ' off'}</span>
    </span>
  );
}

// Ring gauge: the cap as % of pool, with the fullest subnet's use of it as the arc.
function CapGauge({ label, capPct, wasPct, used, atCap, children }: {
  label: string; capPct: number; wasPct: number | null; used: number; atCap: number; children: React.ReactNode;
}) {
  const R = 15, Cf = 2 * Math.PI * R;
  const frac = Math.min(1, used / 100);
  const hot = atCap > 0;
  return (
    <div className={`mm-band-cell mm-cap${hot ? ' is-hot' : ''}`}>
      <svg viewBox="0 0 40 40" width="38" height="38" aria-hidden className="mm-cap-ring">
        <circle cx="20" cy="20" r={R} className="mm-cap-track" />
        <circle cx="20" cy="20" r={R} className="mm-cap-arc" strokeDasharray={`${(Cf * frac).toFixed(1)} ${Cf.toFixed(1)}`} transform="rotate(-90 20 20)" />
        <line x1="20" y1="3" x2="20" y2="7.5" className="mm-cap-tick" transform={`rotate(${AT_CAP * 3.6} 20 20)`} />
        <text x="20" y="23.5" textAnchor="middle">{capPct}%</text>
      </svg>
      <span className="mm-band-txt">
        <span className="mm-band-k">
          {label}
          {wasPct != null && wasPct !== capPct && <span className={`mm-delta ${capPct > wasPct ? 'is-up' : 'is-down'}`}>{capPct > wasPct ? '↑' : '↓'} from {wasPct}%</span>}
        </span>
        <span className="mm-band-v">
          {hot ? <b className="mm-hot">{atCap} at the cap</b> : <>fullest {Math.round(used)}% used</>}
        </span>
        <span className="mm-band-sws">{children}</span>
      </span>
    </div>
  );
}

function capWas(pass: Pass, prefix: string): number | null {
  const c = pass.changes.find((x) => x.kind === 'parameterChanged' && x.detail.toLowerCase().startsWith(prefix));
  const o = c?.old != null ? parseFloat(c.old) : NaN;
  return Number.isNaN(o) ? null : o / 100;
}

export function NetworkBand({ net, pass, rows }: { net: Network; pass: Pass; rows: MarketRow[] }) {
  const age = ago(net.time);
  const shortUsed = Math.max(0, ...rows.map((r) => r.s.cols.shortCapUsedPct.v ?? 0));
  const longUsed = Math.max(0, ...rows.map((r) => r.s.cols.longCapUsedPct.v ?? 0));
  const shortAt = rows.filter((r) => (r.s.cols.shortCapUsedPct.v ?? 0) >= AT_CAP).length;
  const longAt = rows.filter((r) => (r.s.cols.longCapUsedPct.v ?? 0) >= AT_CAP).length;
  const med = net.median7dPct ?? 0;
  const medW = Math.min(1, Math.abs(med) / 20) * 50;
  const fill = net.subnetCount / net.subnetLimit;

  return (
    <header className="mm-band" aria-label="Network">
      <div className="mm-band-scroll">
        <div className="mm-band-cell mm-brand">
          <span className="mm-logo" aria-hidden><i /><i /><i /></span>
          <span className="mm-band-txt">
            <span className="mm-band-v mm-brand-name">subnt</span>
            <span className={`mm-band-k mm-age is-${age.level}`} title={new Date(net.time).toUTCString()}>
              <i aria-hidden />Block <span className="mm-mono">{net.block.toLocaleString('en-US')}</span> · {age.text}
            </span>
          </span>
        </div>

        <div className={`mm-band-cell mm-spec${net.reviewed ? ' is-ok' : ' is-warn'}`}>
          <span className="mm-spec-badge" aria-hidden>{net.reviewed ? '✓' : '!'}</span>
          <span className="mm-band-txt" title={net.reviewed ? `Spec ${net.spec} is reviewed` : `Live spec ${net.spec}, reviewed spec ${net.reviewedSpec}: ${net.unreviewedCount} figures read from sources that changed since review`}>
            <span className="mm-band-k">{net.reviewed ? 'Live spec, reviewed' : `Live spec · reviewed ${net.reviewedSpec}`}</span>
            <span className="mm-band-v">
              {net.spec}
              {!net.reviewed && <small className="mm-unrev">{net.unreviewedCount} unreviewed</small>}
            </span>
          </span>
        </div>

        <div className="mm-band-cell mm-gates">
          <span className="mm-band-txt">
            <span className="mm-band-k">Gates</span>
            <span className="mm-band-sws">
              <Switch on={net.flowGateOn} label="Flow" />
              <Switch on={net.priceGateOn} label="Price" />
            </span>
          </span>
        </div>

        <CapGauge label="Short cap" capPct={net.shortCapPct} wasPct={capWas(pass, 'short cap')} used={shortUsed} atCap={shortAt}>
          <Switch on={net.shortingOn} label="Shorting" />
        </CapGauge>
        <CapGauge label="Long cap" capPct={net.longCapPct} wasPct={capWas(pass, 'long cap')} used={longUsed} atCap={longAt}>
          <Switch on={net.plainLongsOn} label="Plain" />
          <Switch on={net.buyLongsOn} label="Buy" />
        </CapGauge>

        <div className="mm-band-cell">
          <span className="mm-band-txt">
            <span className="mm-band-k">TAO <StatusMark fig={pass.strip.taoUsd} pass={pass} label="TAO price" /></span>
            <span className="mm-band-v">${net.taoUsd?.toFixed(2) ?? ''}</span>
          </span>
        </div>

        <div className="mm-band-cell">
          <span className="mm-band-txt">
            <span className="mm-band-k">Median 7d <StatusMark fig={pass.strip.median7dPct} pass={pass} label="Median 7d change" /></span>
            <span className="mm-band-v">
              <span className={med >= 0 ? 'is-up' : 'is-down'}>{signed(net.median7dPct)}</span>
              <span className="mm-med" aria-hidden>
                <i className={med >= 0 ? 'is-up' : 'is-down'} style={med >= 0 ? { left: '50%', width: `${medW}%` } : { right: '50%', width: `${medW}%` }} />
              </span>
            </span>
          </span>
        </div>

        <div className="mm-band-cell">
          <span className="mm-band-txt">
            <span className="mm-band-k">Subnets</span>
            <span className="mm-band-v">
              {net.subnetCount}<small> of {net.subnetLimit}</small>
              <span className="mm-meter" aria-hidden><i style={{ width: `${fill * 100}%` }} /></span>
            </span>
          </span>
        </div>

        {net.lastChange && (
          <div className="mm-band-cell mm-last" title={(net.paramChanges?.length ? net.paramChanges : [net.lastChange.text]).join('\n')}>
            <span className="mm-last-ico" aria-hidden>
              <svg viewBox="0 0 20 20" width="14" height="14"><path d={/lowered/.test(net.lastChange.text) ? 'M10 17V3M4 11l6 6 6-6' : 'M10 3v14M4 9l6-6 6 6'} fill="none" stroke="currentColor" strokeWidth="1.5" /></svg>
            </span>
            {(() => {
              const m = /^(.*), (\d{4}-\d{2}-\d{2})$/.exec(net.lastChange.text);
              return (
                <span className="mm-band-txt">
                  <span className="mm-band-k">Last change{m ? ` · ${m[2]}` : ''}{(net.paramChanges?.length ?? 0) > 1 ? ` · +${net.paramChanges.length - 1} more` : ''}</span>
                  <span className="mm-last-t">{m ? m[1] : net.lastChange.text}</span>
                </span>
              );
            })()}
          </div>
        )}
      </div>
    </header>
  );
}
