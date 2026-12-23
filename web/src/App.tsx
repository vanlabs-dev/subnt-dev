// PROTOTYPE, throwaway (issue #15). Screener layouts on one route, switched by ?variant=.
// Round 3 (G, H, I): whole market, no marking needed, a market map hero, turning points, red flags, network.
// Round 2 (D, E, F): attention first, plain-words statements, Apple Stocks feel. Rejected as lackluster.
// Round 1 (A, B, C) stays reachable by URL as the rejected baseline; A doubles as the "All subnets" view.
import { useEffect, useState } from 'react';
import { PrototypeSwitcher } from './prototype/PrototypeSwitcher';
import { usePass } from './prototype/usePass';
import { VariantA } from './prototype/variants/VariantA';
import { VariantB } from './prototype/variants/VariantB';
import { VariantC } from './prototype/variants/VariantC';
import { VariantD } from './prototype/variants/VariantD';
import { VariantE } from './prototype/variants/VariantE';
import { VariantF } from './prototype/variants/VariantF';
import { VariantG } from './prototype/variants/VariantG';
import { VariantH } from './prototype/variants/VariantH';
import { VariantI } from './prototype/variants/VariantI';
import { Screener } from './prototype/screener/Screener';
import { Phone, wantsPhone } from './prototype/phone/Phone';

const VARIANTS = [
  { key: 'G', name: 'Map hero' },
  { key: 'H', name: 'Bento' },
  { key: 'I', name: 'Map with rail' },
];
const EARLIER = { A: VariantA, B: VariantB, C: VariantC, D: VariantD, E: VariantE, F: VariantF } as const;

function readParams() {
  const q = new URLSearchParams(location.search);
  return { variant: q.get('variant') ?? 'G', view: q.get('view') };
}

export default function App() {
  const { pass, sample, error } = usePass();
  const [{ variant, view }, setParams] = useState(readParams);

  useEffect(() => {
    const onPop = () => setParams(readParams());
    window.addEventListener('popstate', onPop);
    // variants that pushState call this to keep App in step
    window.addEventListener('proto:nav', onPop);
    return () => {
      window.removeEventListener('popstate', onPop);
      window.removeEventListener('proto:nav', onPop);
    };
  }, []);

  const change = (key: string) => {
    const url = new URL(location.href);
    url.search = '';
    url.searchParams.set('variant', key);
    history.replaceState(null, '', url);
    setParams(readParams());
  };

  if (error) return <pre style={{ padding: 24 }}>Could not load prototype-pass.json: {error}</pre>;
  if (!pass) return null;

  // Issue #30: a phone (coarse pointer, narrow screen) or ?pv= gets the phone-first variants.
  if (!new URLSearchParams(location.search).get('variant') && wantsPhone()) return <Phone pass={pass} />;
  // The chosen design is the default view. Earlier rounds stay reachable by ?variant= for the record.
  if (!new URLSearchParams(location.search).get('variant')) return <Screener pass={pass} />;

  // The secondary "All subnets" view (Q3): round 1's wide table, reached from any round 2 variant.
  if (view === 'all') {
    return (
      <>
        <VariantA pass={pass} />
        <button
          onClick={() => history.back()}
          style={{ position: 'fixed', bottom: 16, left: 16, zIndex: 9999, padding: '8px 14px', borderRadius: 999, border: 0,
            background: '#fff', color: '#111', font: '600 13px system-ui', boxShadow: '0 6px 20px rgba(0,0,0,.4)', cursor: 'pointer' }}
        >
          ← Back
        </button>
      </>
    );
  }

  const Earlier = EARLIER[variant as keyof typeof EARLIER];
  return (
    <>
      {Earlier && <Earlier pass={pass} />}
      {variant === 'G' && <VariantG pass={pass} />}
      {variant === 'H' && <VariantH pass={pass} />}
      {variant === 'I' && <VariantI pass={pass} />}
      {sample && <div className="proto-sample-badge" style={{ position: 'fixed', top: 8, right: 8, zIndex: 9999, padding: '4px 8px', borderRadius: 6, background: '#ff3d7f', color: '#fff', font: '600 10px system-ui', pointerEvents: 'none' }}>SAMPLE DATA</div>}
      <PrototypeSwitcher variants={VARIANTS} current={variant} onChange={change} />
    </>
  );
}
