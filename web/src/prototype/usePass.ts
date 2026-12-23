// PROTOTYPE, throwaway (issue #15). Loads the captured pass; falls back to the synthetic sample
// (prototype-pass.sample.json) until the real capture exists. ?data=<name> forces another pass file.
import { useEffect, useState } from 'react';
import type { Pass } from './types';

async function load(file: string): Promise<Pass> {
  const r = await fetch(file);
  if (!r.ok || !(r.headers.get('content-type') ?? '').includes('json')) throw new Error(`${file}: HTTP ${r.status}`);
  return r.json();
}

export function usePass() {
  const [pass, setPass] = useState<Pass | null>(null);
  const [sample, setSample] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    // ?data=<name> loads public/prototype-pass.<name>.json, e.g. ?data=stress for worst-case names and values
    const data = new URLSearchParams(location.search).get('data');
    const named = data && /^[a-z]+$/.test(data) ? `/prototype-pass.${data}.json` : null;
    (named ? Promise.reject(new Error('named pass')) : load('/prototype-pass.json'))
      .catch(() => load(named ?? '/prototype-pass.sample.json').then((p) => { setSample(true); return p; }))
      .then(setPass)
      .catch((e) => setError(String(e)));
  }, []);
  return { pass, sample, error };
}
