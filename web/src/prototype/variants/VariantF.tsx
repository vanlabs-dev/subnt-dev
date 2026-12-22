// PROTOTYPE, throwaway (issue #15). Variant F, "Inline list": the list is the page.
// Held then Watching, Apple Stocks rows; rows with something to say rise to the top of their
// section and carry their statements inline. Network changes sit in one slim banner.
// Worth a look closes the list. The Subnet view opens in place under its row (one at a time).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { attention, passAge, RULES, TIER_ORDER, type Mark, type Statement, type Tier } from '../signals';
import type { Pass, Subnet } from '../types';
import { useMarks } from '../useMarks';
import { NoteText, Row } from './VariantFParts';
import { SubnetPanel } from './VariantFSubnet';
import './VariantF.css';

const CAP = 5;
const WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'];

function readSn(): number | null {
  const v = new URLSearchParams(location.search).get('sn');
  const n = v == null ? NaN : Number(v);
  return Number.isFinite(n) ? n : null;
}

function snUrl(n: number | null): URL {
  const u = new URL(location.href);
  if (n == null) u.searchParams.delete('sn');
  else u.searchParams.set('sn', String(n));
  return u;
}

function goAll(e: React.MouseEvent) {
  e.preventDefault();
  const u = new URL(location.href);
  u.searchParams.delete('sn');
  u.searchParams.set('view', 'all');
  history.pushState(null, '', u);
  window.dispatchEvent(new Event('proto:nav'));
}

const tierRank = (t: Tier) => TIER_ORDER.indexOf(t);

type Line = { s: Subnet; notes: Statement[]; folded: Tier | null };

export function VariantF({ pass }: { pass: Pass }) {
  const { marks, setMark, resetDemo } = useMarks(pass);
  const forceCalm = useMemo(() => new URLSearchParams(location.search).get('calm') === '1', []);
  const att = useMemo(() => attention(pass, marks), [pass, marks]);

  const dismissKey = 'vf-net-dismissed';
  const [dismissed, setDismissed] = useState(() => localStorage.getItem(dismissKey) === String(pass.block));
  const dismiss = () => { localStorage.setItem(dismissKey, String(pass.block)); setDismissed(true); };

  const [showAll, setShowAll] = useState(false);
  const [editing, setEditing] = useState(false);
  const [query, setQuery] = useState('');
  const [rulesOpen, setRulesOpen] = useState(false);
  const [sn, setSn] = useState<number | null>(readSn);
  const [animate, setAnimate] = useState(false);
  const rows = useRef(new Map<number, HTMLButtonElement>());
  const root = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);

  // Statements in play: none when forced calm; a dismissed banner gives its slots back.
  const statements = useMemo(
    () => (forceCalm ? [] : att.statements.filter((s) => !(s.tier === 'network' && dismissed))),
    [att, forceCalm, dismissed],
  );
  const candidates = forceCalm ? [] : att.candidates;
  // The banner always shows its network changes; they take their slots of the cap first.
  const shown = useMemo(() => {
    if (showAll) return new Set(statements.map((s) => s.id));
    const net = statements.filter((s) => s.tier === 'network');
    const rest = statements.filter((s) => s.tier !== 'network');
    return new Set([...net, ...rest.slice(0, Math.max(0, CAP - net.length))].map((s) => s.id));
  }, [statements, showAll]);
  const foldedCount = statements.length - shown.size;
  const netShown = statements.filter((s) => s.tier === 'network' && shown.has(s.id));
  const calm = statements.length === 0 && candidates.length === 0;

  const byId = useMemo(() => new Map(pass.subnets.map((s) => [s.netuid, s])), [pass]);

  const line = useCallback((s: Subnet): Line => {
    const all = statements.filter((st) => st.netuid === s.netuid && st.tier !== 'network');
    const notes = all.filter((st) => shown.has(st.id));
    const hidden = all.filter((st) => !shown.has(st.id));
    return { s, notes, folded: hidden[0]?.tier ?? null };
  }, [statements, shown]);

  const section = useCallback((m: Mark): Line[] => {
    return pass.subnets
      .filter((s) => marks[s.netuid] === m)
      .map(line)
      .sort((a, b) => {
        const ra = a.notes.length ? tierRank(a.notes[0].tier) : 99;
        const rb = b.notes.length ? tierRank(b.notes[0].tier) : 99;
        return ra - rb || b.notes.length - a.notes.length || a.s.netuid - b.s.netuid;
      });
  }, [pass, marks, line]);

  const held = section('held');
  const watching = section('watching');
  const worth = candidates.map((c) => byId.get(c.netuid!)).filter((s): s is Subnet => !!s && !marks[s.netuid]);
  const listed = new Set([...held, ...watching].map((l) => l.s.netuid).concat(worth.map((s) => s.netuid)));
  const orphan = sn != null && !listed.has(sn) ? byId.get(sn) ?? null : null;

  const q = query.trim().toLowerCase().replace(/^sn\s*/, '');
  const results = q
    ? pass.subnets.filter((s) => s.name.toLowerCase().includes(q) || String(s.netuid) === q || String(s.netuid).startsWith(q)).slice(0, 8)
    : [];

  // URL state: &sn= on the open subnet, history-aware.
  useEffect(() => {
    const onPop = () => { setAnimate(false); setSn(readSn()); };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // Opening pushes one history entry; switching rows replaces it; closing steps back over it,
  // so Back never reopens a subnet the owner just closed.
  const open = useCallback((n: number, keyboard: boolean) => {
    setAnimate(!keyboard);
    if (sn == null) history.pushState({ vf: 1 }, '', snUrl(n));
    else history.replaceState(history.state, '', snUrl(n));
    setSn(n);
  }, [sn]);

  const close = useCallback((refocus: boolean) => {
    const was = sn;
    if (history.state?.vf) history.back();
    else history.replaceState(null, '', snUrl(null));
    setSn(null);
    if (refocus && was != null) requestAnimationFrame(() => rows.current.get(was)?.focus());
  }, [sn]);

  const toggle = (n: number, keyboard: boolean) => (sn === n ? close(keyboard) : open(n, keyboard));

  // Follow the open row: on open, and when a mark change moves it to another section.
  const openMark = sn != null ? marks[sn] : undefined;
  useEffect(() => {
    if (sn == null) return;
    const item = rows.current.get(sn)?.closest('.vf-item');
    if (!item) return;
    const r = item.getBoundingClientRect();
    if (r.top < 0 || r.top > innerHeight - 120) item.scrollIntoView({ block: 'start' });
    else if (r.bottom > innerHeight) window.scrollBy({ top: Math.min(r.bottom - innerHeight + 80, r.top - 16) });
  }, [sn, openMark]);

  // Keyboard: j/k through the rows, Enter opens (native button), Esc closes, / finds.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target instanceof HTMLElement ? e.target : null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) {
        if (e.key === 'Escape' && t === search.current) { setQuery(''); search.current?.blur(); }
        return;
      }
      if (e.key === 'j' || e.key === 'k') {
        const list = Array.from(root.current?.querySelectorAll<HTMLButtonElement>('.vf-row') ?? []);
        if (!list.length) return;
        const here = t?.closest('.vf-item')?.querySelector<HTMLButtonElement>('.vf-row') ?? null;
        const cur = here ? list.indexOf(here) : -1;
        const next = cur < 0 ? 0 : Math.min(list.length - 1, Math.max(0, cur + (e.key === 'j' ? 1 : -1)));
        list[next].focus();
        list[next].scrollIntoView({ block: 'nearest' });
        e.preventDefault();
      } else if (e.key === 'Escape' && sn != null) {
        close(true);
      } else if (e.key === '/') {
        search.current?.focus();
        e.preventDefault();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [sn, close]);

  const onMark = (n: number) => (m: Mark | null) => setMark(n, m);

  const render = (l: Line, action?: React.ReactNode) => {
    const isOpen = sn === l.s.netuid;
    const says = forceCalm ? [] : att.bySubnet.get(l.s.netuid) ?? [];
    return (
      <Row
        key={l.s.netuid}
        s={l.s}
        notes={l.notes}
        folded={l.folded}
        open={isOpen}
        editing={editing && !!marks[l.s.netuid]}
        mark={marks[l.s.netuid] ?? null}
        onToggle={(kb) => toggle(l.s.netuid, kb)}
        onMark={onMark(l.s.netuid)}
        rowRef={(el) => { if (el) rows.current.set(l.s.netuid, el); else rows.current.delete(l.s.netuid); }}
        action={action}
      >
        {isOpen && (
          <SubnetPanel s={l.s} pass={pass} says={says} mark={marks[l.s.netuid] ?? null} onMark={onMark(l.s.netuid)} animate={animate} />
        )}
      </Row>
    );
  };

  const needCount = statements.length;
  const headline = calm || needCount === 0
    ? 'Nothing needs you.'
    : `${WORDS[needCount] ?? needCount} ${needCount === 1 ? 'thing needs' : 'things need'} you.`;

  const strip = pass.strip;
  const gates = [strip.flowGateOn && 'Flow gate on', strip.priceGateOn && 'Price gate on'].filter(Boolean).join(', ') || 'Gates off';

  return (
    <div className="vf" ref={root}>
      <div className="vf-wrap">
        <p className="vf-strip">
          <span>TAO <b>${strip.taoUsd.v?.toFixed(2) ?? ''}</b></span>{' · '}
          <span>{gates}</span>{' · '}
          <span>Spec {pass.spec}{strip.unreviewedCount ? `, ${strip.unreviewedCount} unreviewed` : ''}</span>
        </p>

        <header className="vf-head">
          <h1>{headline}</h1>
          <p className="vf-sub-line">
            Last pass {passAge(pass)}.
            {needCount === 0 && candidates.length > 0 && ` ${WORDS[candidates.length]} worth a look below.`}
            {foldedCount > 0 && (
              <> <button type="button" className="vf-link" onClick={() => setShowAll(true)}>{foldedCount} more</button></>
            )}
            {showAll && statements.length > CAP && (
              <> <button type="button" className="vf-link" onClick={() => setShowAll(false)}>Show fewer</button></>
            )}
          </p>
        </header>

        {netShown.length > 0 && (
          <div className="vf-banner" role="status">
            <ul>
              {netShown.map((st) => <li key={st.id}><NoteText st={st} /></li>)}
            </ul>
            <button type="button" className="vf-x" aria-label="Dismiss network change for this pass" onClick={dismiss}>×</button>
          </div>
        )}

        <div className="vf-tools">
          <label className="vf-search">
            <span className="vf-search-icon" aria-hidden />
            <input ref={search} type="search" value={query} onChange={(e) => setQuery(e.target.value)}
              placeholder="Find a subnet to hold or watch" aria-label="Find a subnet by name or number" />
          </label>
          <button type="button" className="vf-link vf-edit" aria-pressed={editing} onClick={() => setEditing(!editing)}>
            {editing ? 'Done' : 'Edit'}
          </button>
        </div>

        {q ? (
          <section className="vf-sec" aria-label="Search results">
            <h2>Results</h2>
            {results.length ? (
              <ul className="vf-list">
                {results.map((s) => {
                  const m = marks[s.netuid] ?? null;
                  return render(line(s), (
                    <div className="vf-act">
                      <button type="button" className={`vf-chip${m === 'held' ? ' is-on' : ''}`} aria-pressed={m === 'held'} onClick={() => setMark(s.netuid, m === 'held' ? null : 'held')}>Held</button>
                      <button type="button" className={`vf-chip${m === 'watching' ? ' is-on' : ''}`} aria-pressed={m === 'watching'} onClick={() => setMark(s.netuid, m === 'watching' ? null : 'watching')}>Watch</button>
                    </div>
                  ));
                })}
              </ul>
            ) : <p className="vf-empty">No subnet matches “{query}”.</p>}
          </section>
        ) : (
          <>
            {orphan && (
              <section className="vf-sec" aria-label="Open, not on your list">
                <h2>Not on your list</h2>
                <ul className="vf-list">{render(line(orphan))}</ul>
              </section>
            )}

            <section className="vf-sec" aria-label="Held">
              <h2>Held <span className="vf-count">{held.length}</span><span className="vf-col-hint">price, 7 days</span></h2>
              {held.length ? <ul className="vf-list">{held.map((l) => render(l))}</ul>
                : <p className="vf-empty">Nothing held. Find a subnet above, or open one and mark it Held.</p>}
            </section>

            <section className="vf-sec" aria-label="Watching">
              <h2>Watching <span className="vf-count">{watching.length}</span></h2>
              {watching.length ? <ul className="vf-list">{watching.map((l) => render(l))}</ul>
                : <p className="vf-empty">Nothing watched. Tap Watch on a subnet worth a look.</p>}
            </section>

            {worth.length > 0 && (
              <section className="vf-sec vf-sec-worth" aria-label="Worth a look">
                <h2>Worth a look</h2>
                <ul className="vf-list">
                  {worth.map((s) => {
                    const c = candidates.find((st) => st.netuid === s.netuid)!;
                    return render({ s, notes: [c], folded: null }, (
                      <button type="button" className="vf-chip vf-watch" onClick={() => setMark(s.netuid, 'watching')}>Watch</button>
                    ));
                  })}
                </ul>
              </section>
            )}
          </>
        )}

        <footer className="vf-foot">
          <a href="?view=all" className="vf-link" onClick={goAll}>All subnets</a>
          <button type="button" className="vf-link" aria-expanded={rulesOpen} onClick={() => setRulesOpen(!rulesOpen)}>Rules</button>
          <button type="button" className="vf-link vf-reset" onClick={resetDemo}>Reset demo marks</button>
          <span className="vf-keys">j k move, Enter opens, Esc closes, / finds</span>
        </footer>
        {rulesOpen && (
          <div className="vf-rulebook">
            <p>Verdicts come from these rules only. There is no score.</p>
            {(['risk', 'exit', 'network', 'buy'] as const).map((k) => (
              <div key={k} className="vf-note" data-tier={k}>
                <span className="vf-note-tier">{k === 'buy' ? 'Buy candidate, all of' : `${k === 'risk' ? 'Risk' : k === 'exit' ? 'Consider exit' : 'Network'}, any one of`}</span>
                <ul>{RULES[k].map((r) => <li key={r}>{r}</li>)}</ul>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
