// PROTOTYPE, throwaway (issue #15). Floating variant switcher, dev builds only.
import { useEffect } from 'react';

type Props = { variants: { key: string; name: string }[]; current: string; onChange: (key: string) => void; top?: boolean };

export function PrototypeSwitcher({ variants, current, onChange, top }: Props) {
  const i = Math.max(0, variants.findIndex((v) => v.key === current));
  const go = (d: number) => onChange(variants[(i + d + variants.length) % variants.length].key);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'ArrowLeft') go(-1);
      if (e.key === 'ArrowRight') go(1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (import.meta.env.PROD) return null;
  const v = variants[i];
  return (
    <div className="proto-switcher" style={{
      // top: phone variants keep their own bars at top and bottom, so the switcher stands on the right edge (issue #30)
      position: 'fixed', zIndex: 9999,
      ...(top ? { right: 0, top: '38%', flexDirection: 'column' as const, borderRadius: '999px 0 0 999px', padding: '4px 2px' }
        : { bottom: 16, left: '50%', transform: 'translateX(-50%)', borderRadius: 999, padding: 4 }),
      display: 'flex', alignItems: 'center', gap: 4,
      background: '#ff3d7f', color: '#fff', font: '600 13px/1 system-ui, sans-serif',
      boxShadow: '0 8px 24px rgba(0,0,0,.35)',
    }}>
      <button onClick={() => go(-1)} style={top ? small : btn} aria-label="Previous variant">←</button>
      <span style={{ padding: top ? '2px 0' : '0 10px', whiteSpace: 'nowrap' }} title={v.name}>{top ? v.key : `${v.key} (${v.name})`}</span>
      <button onClick={() => go(1)} style={top ? small : btn} aria-label="Next variant">→</button>
    </div>
  );
}

const btn: React.CSSProperties = {
  width: 32, height: 32, borderRadius: 999, border: 0, background: 'rgba(255,255,255,.18)',
  color: '#fff', font: 'inherit', cursor: 'pointer',
};
const small: React.CSSProperties = { ...btn, width: 26, height: 26 };
