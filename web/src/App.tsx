// PROTOTYPE, throwaway (issue #15). Three screener layouts on one route, switched by ?variant=.
import { useEffect, useState } from 'react';
import { PrototypeSwitcher } from './prototype/PrototypeSwitcher';
import { usePass } from './prototype/usePass';
import { VariantA } from './prototype/variants/VariantA';
import { VariantB } from './prototype/variants/VariantB';
import { VariantC } from './prototype/variants/VariantC';

const VARIANTS = [
  { key: 'A', name: 'Wide table' },
  { key: 'B', name: 'Lens' },
  { key: 'C', name: 'Decision lanes' },
];

function readVariant() {
  return new URLSearchParams(location.search).get('variant') ?? 'A';
}

export default function App() {
  const { pass, sample, error } = usePass();
  const [variant, setVariant] = useState(readVariant);

  useEffect(() => {
    const onPop = () => setVariant(readVariant());
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const change = (key: string) => {
    const url = new URL(location.href);
    // each variant keeps its own state in the URL; start clean on switch
    url.search = '';
    url.searchParams.set('variant', key);
    history.replaceState(null, '', url);
    setVariant(key);
  };

  if (error) return <pre style={{ padding: 24 }}>Could not load prototype-pass.json: {error}</pre>;
  if (!pass) return null;

  return (
    <>
      {variant === 'A' && <VariantA pass={pass} />}
      {variant === 'B' && <VariantB pass={pass} />}
      {variant === 'C' && <VariantC pass={pass} />}
      {sample && <div className="proto-sample-badge" style={{ position: 'fixed', top: 8, right: 8, zIndex: 9999, padding: '4px 8px', borderRadius: 6, background: '#ff3d7f', color: '#fff', font: '600 10px system-ui', pointerEvents: 'none' }}>SAMPLE DATA</div>}
      <PrototypeSwitcher variants={VARIANTS} current={variant} onChange={change} />
    </>
  );
}
