// PROTOTYPE, throwaway (issue #15). Variant E, "Briefing": one centered column that reads top to
// bottom like a short morning brief. One sentence on the state, the statements as calm cards,
// your subnets as tiles, then Worth a look. The Subnet view is a full page pushed over the brief.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { attention, passAge, RULES, TIER_LABEL, type Mark, type Statement } from '../signals';
import { useMarks } from '../useMarks';
import { fmt } from '../columns';
import type { Pass, Subnet } from '../types';
import { lower, MarkControl, Pill, seriesChange, Sparkline, StatementCard, word } from './VariantEParts';
import { SubnetPage } from './VariantESubnet';
import './VariantE.css';

const MAX_SHOWN = 5;
const LEAVE_MS = 280;

function readSn(): number | null {
  const v = new URLSearchParams(location.search).get('sn');
  return v != null && v !== '' && !Number.isNaN(Number(v)) ? Number(v) : null;
}

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

// The one sentence at the top, plus a quieter second line for whatever else is in the brief.
function summarise(statements: Statement[]): { lede: string; also: string | null } {
  const held = new Set(statements.filter((s) => s.tier === 'risk' || s.tier === 'exit').map((s) => s.netuid));
  const net = statements.filter((s) => s.tier === 'network').length;
  const buy = statements.filter((s) => s.tier === 'buy').length;
  const netPhrase = (n: number) => `${lower(word(n))} network ${plural(n, 'change', 'changes')}`;
  const buyPhrase = (n: number) => `${lower(word(n))} watched ${plural(n, 'subnet meets', 'subnets meet')} the buy rule`;

  if (held.size) {
    const extras = [net && netPhrase(net), buy && buyPhrase(buy)].filter(Boolean) as string[];
    return {
      lede: `${word(held.size)} of your held subnets ${plural(held.size, 'needs', 'need')} a look.`,
      also: extras.length ? `Also ${extras.join(', and ')}.` : null,
    };
  }
  if (buy) {
    return {
      lede: `${word(buy)} ${plural(buy, 'subnet you watch meets', 'subnets you watch meet')} the buy rule.`,
      also: net ? `Your held subnets look fine. There is also ${netPhrase(net)}.` : 'Your held subnets look fine.',
    };
  }
  return { lede: `Your subnets look fine. ${word(net)} network ${plural(net, 'change', 'changes')} to know about.`, also: null };
}

export function VariantE({ pass }: { pass: Pass }) {
  const { marks, setMark, resetDemo } = useMarks(pass);
  const calm = useMemo(() => new URLSearchParams(location.search).get('calm') === '1', []);
  const att = useMemo(() => attention(pass, marks), [pass, marks]);
  const statements = calm ? [] : att.statements;
  const byId = useMemo(() => new Map(pass.subnets.map((s) => [s.netuid, s])), [pass]);

  // Subnet view state: `sn` follows the URL, `shown` lags it while the page slides out.
  const [sn, setSn] = useState<number | null>(readSn);
  const [shown, setShown] = useState<number | null>(sn);
  const [leaving, setLeaving] = useState(false);
  const [animate, setAnimate] = useState(false);
  const pushed = useRef(false);
  const instant = useRef(false);
  const opener = useRef<number | null>(sn);
  const openerEl = useRef<HTMLElement | null>(null);
  const refocus = useRef(false);

  const [editing, setEditing] = useState(false);
  const [more, setMore] = useState(false);
  const [rules, setRules] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  const open = useCallback((netuid: number) => {
    const url = new URL(location.href);
    url.searchParams.set('sn', String(netuid));
    history.pushState(null, '', url);
    pushed.current = true;
    opener.current = netuid;
    const a = document.activeElement as HTMLElement | null;
    openerEl.current = a?.dataset.sn === String(netuid) ? a : null;
    setAnimate(!matchMedia('(prefers-reduced-motion: reduce)').matches);
    setSn(netuid);
  }, []);

  const close = useCallback((now = false) => {
    instant.current = now;
    if (pushed.current) { history.back(); return; }
    const url = new URL(location.href);
    url.searchParams.delete('sn');
    history.replaceState(null, '', url);
    setSn(null);
  }, []);

  useEffect(() => {
    const onPop = () => {
      const next = readSn();
      pushed.current = next != null;
      if (next != null) { opener.current = next; openerEl.current = null; setAnimate(false); }
      setSn(next);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    if (sn != null) { setShown(sn); setLeaving(false); return; }
    if (shown == null) return;
    if (instant.current || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      instant.current = false;
      refocus.current = true;
      setShown(null);
      return;
    }
    setLeaving(true);
    const t = setTimeout(() => { refocus.current = true; setShown(null); setLeaving(false); }, LEAVE_MS);
    return () => clearTimeout(t);
    // shown is read, not tracked: only a change of sn starts a transition
  }, [sn]);

  // After the Subnet view unmounts (and the brief is no longer inert), return focus to its opener.
  useEffect(() => {
    if (shown != null || !refocus.current) return;
    refocus.current = false;
    const el = openerEl.current?.isConnected ? openerEl.current : rootRef.current?.querySelector<HTMLElement>(`[data-sn="${opener.current}"]`);
    el?.focus({ preventScroll: true });
  }, [shown]);

  // Keyboard: j/k walk the brief, Enter opens (native button), Esc closes the Subnet view.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      if (shown != null) {
        if (e.key === 'Escape') { e.preventDefault(); close(true); }
        return;
      }
      if (e.key === 'Escape' && editing) { setEditing(false); return; }
      if (e.key !== 'j' && e.key !== 'k') return;
      const items = [...(rootRef.current?.querySelectorAll<HTMLElement>('[data-ve-item]') ?? [])];
      if (!items.length) return;
      e.preventDefault();
      const i = items.indexOf(document.activeElement as HTMLElement);
      const next = i < 0 ? 0 : Math.max(0, Math.min(items.length - 1, i + (e.key === 'j' ? 1 : -1)));
      items[next].focus();
      items[next].scrollIntoView({ block: 'nearest' });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [shown, editing, close]);

  const goAll = () => {
    const url = new URL(location.href);
    url.search = '';
    url.searchParams.set('variant', 'E');
    url.searchParams.set('view', 'all');
    history.pushState(null, '', url);
    window.dispatchEvent(new Event('proto:nav'));
  };

  const nameOf = (st: Statement) => st.name ?? (st.netuid != null ? byId.get(st.netuid)?.name ?? null : null);
  const cardOpen = (st: Statement) => (st.netuid != null && byId.has(st.netuid) ? () => open(st.netuid!) : undefined);

  const { lede, also } = statements.length ? summarise(statements) : { lede: 'Nothing needs you.', also: `Last pass ${passAge(pass)}.` };
  const visible = more ? statements : statements.slice(0, MAX_SHOWN);
  const hidden = statements.length - visible.length;

  const flagged = new Map<number, Statement>();
  for (const st of statements) if (st.netuid != null && !flagged.has(st.netuid)) flagged.set(st.netuid, st);
  const listOf = (m: Mark) =>
    pass.subnets
      .filter((s) => marks[s.netuid] === m)
      .sort((a, b) => Number(flagged.has(b.netuid)) - Number(flagged.has(a.netuid)) || a.name.localeCompare(b.name));
  const held = listOf('held');
  const watching = listOf('watching');

  const st = pass.strip;
  const date = new Date(pass.time).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
  const shownSubnet = shown != null ? byId.get(shown) : undefined;

  return (
    <div className="ve" ref={rootRef}>
      <main className="ve-brief" inert={shownSubnet != null}>
        <div className="ve-col">
          <p className="ve-date">{date}{statements.length ? ` · last pass ${passAge(pass)}` : ''}</p>
          <h1 className={`ve-lede${statements.length ? '' : ' is-calm'}`}>{lede}</h1>
          {also && <p className="ve-also">{also}</p>}
          <p className="ve-strip">
            <span>TAO {st.taoUsd.v != null ? `$${st.taoUsd.v.toFixed(2)}` : 'no value'}{st.taoUsd.s !== 'ok' && <small> ({st.taoUsd.s})</small>}</span>
            <span>Price gate {st.priceGateOn ? 'on' : 'off'}, flow gate {st.flowGateOn ? 'on' : 'off'}</span>
            <span>Spec {pass.spec}{st.unreviewedCount ? `, ${st.unreviewedCount} unreviewed` : ''}</span>
          </p>

          {statements.length > 0 && (
            <section className="ve-sec" aria-label="Statements">
              <div className="ve-cards">
                {visible.map((s) => <StatementCard key={s.id} st={s} title={nameOf(s)} onOpen={cardOpen(s)} />)}
              </div>
              {hidden > 0 && <button className="ve-more" onClick={() => setMore(true)}>{hidden} more</button>}
            </section>
          )}

          <section className="ve-sec" aria-labelledby="ve-yours">
            <div className="ve-sec-head">
              <h2 id="ve-yours" className="ve-h2">Your subnets</h2>
              <span className="ve-sec-note">past 7 days</span>
              <button className="ve-link" aria-pressed={editing} onClick={() => setEditing((e) => !e)}>{editing ? 'Done' : 'Edit'}</button>
            </div>
            <TileGroup title="Held" list={held} flagged={flagged} editing={editing} marks={marks} setMark={setMark} onOpen={open}
              empty="Nothing held yet. Open a subnet and mark it Held." />
            <TileGroup title="Watching" list={watching} flagged={flagged} editing={editing} marks={marks} setMark={setMark} onOpen={open}
              empty="Nothing watched. Tap Watch on a subnet in Worth a look." />
          </section>

          {statements.length > 0 && att.candidates.length > 0 && (
            <section className="ve-sec" aria-labelledby="ve-look">
              <div className="ve-sec-head">
                <h2 id="ve-look" className="ve-h2">Worth a look</h2>
                <span className="ve-sec-note">not marked yet</span>
              </div>
              <div className="ve-cards">
                {att.candidates.map((c) => (
                  <StatementCard key={c.id} st={c} title={nameOf(c)} onOpen={cardOpen(c)}
                    action={<button className="ve-watch" onClick={() => setMark(c.netuid!, 'watching')}>Watch</button>} />
                ))}
              </div>
            </section>
          )}

          <footer className="ve-foot">
            <button className="ve-link" onClick={goAll}>All subnets</button>
            <button className="ve-link" aria-expanded={rules} onClick={() => setRules((r) => !r)}>How the brief is written</button>
            <button className="ve-link is-dim" onClick={resetDemo}>Reset demo marks</button>
          </footer>
          {rules && <RulesPanel />}
          <p className="ve-colophon">Pass at block {pass.block.toLocaleString('en-US')}, {passAge(pass)}.</p>
        </div>
      </main>

      {shownSubnet && (
        <SubnetPage
          key={shownSubnet.netuid}
          pass={pass} s={shownSubnet} mark={marks[shownSubnet.netuid]}
          statements={calm ? [] : att.bySubnet.get(shownSubnet.netuid) ?? []}
          leaving={leaving} animate={animate}
          onBack={() => close(false)} onMark={(m) => setMark(shownSubnet.netuid, m)}
        />
      )}
    </div>
  );
}

type TileGroupProps = {
  title: string; list: Subnet[]; flagged: Map<number, Statement>; editing: boolean; empty: string;
  marks: Record<number, Mark>; setMark: (n: number, m: Mark | null) => void; onOpen: (n: number) => void;
};

function TileGroup({ title, list, flagged, editing, empty, marks, setMark, onOpen }: TileGroupProps) {
  return (
    <div className="ve-group">
      <h3 className="ve-h3">{title}</h3>
      {list.length ? (
        <ul className="ve-tiles">
          {list.map((s) => {
            const f = flagged.get(s.netuid);
            const pts = s.history.hourly;
            return (
              <li key={s.netuid} className="ve-tile">
                <button className="ve-tile-open" data-ve-item="" data-sn={s.netuid} onClick={() => onOpen(s.netuid)}
                  aria-label={`${s.name}, SN${s.netuid}${f ? `, ${TIER_LABEL[f.tier].toLowerCase()}` : ''}`}>
                  <span className="ve-tile-top">
                    <span className="ve-tile-name">{s.name}</span>
                    {f && <i className={`ve-dot t-${f.tier}`} aria-hidden="true" />}
                  </span>
                  <span className="ve-tile-sn">SN{s.netuid}</span>
                  <Sparkline pts={pts} />
                  <span className="ve-tile-foot">
                    <span className="ve-tile-price">{fmt(s.cols.price.v, 'price') || 'no value'}</span>
                    <Pill v={seriesChange(pts)} />
                  </span>
                </button>
                {editing && <MarkControl value={marks[s.netuid]} onChange={(m) => setMark(s.netuid, m)} label={`Mark ${s.name}`} compact />}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="ve-quiet">{empty}</p>
      )}
    </div>
  );
}

function RulesPanel() {
  const groups = [
    { k: 'risk', tier: 'risk', note: 'Held subnets. Any one of these.' },
    { k: 'exit', tier: 'exit', note: 'Held subnets. Any one of these.' },
    { k: 'network', tier: 'network', note: 'Every subnet. Any one of these.' },
    { k: 'buy', tier: 'buy', note: 'Watching subnets, and unmarked ones for Worth a look. All of these.' },
  ] as const;
  return (
    <div className="ve-rules">
      <p className="ve-prose">The brief uses these rules and nothing else. There is no score.</p>
      {groups.map((g) => (
        <div key={g.k} className="ve-rules-group">
          <h3 className="ve-h3"><i className={`ve-dot t-${g.tier}`} aria-hidden="true" />{TIER_LABEL[g.tier]}</h3>
          <p className="ve-hint">{g.note}</p>
          <ul>{RULES[g.k].map((r) => <li key={r}>{r}</li>)}</ul>
        </div>
      ))}
    </div>
  );
}
