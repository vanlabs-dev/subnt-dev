// PROTOTYPE, throwaway (issue #15). Variant D "Stocks split": the Apple Stocks for Mac layout.
// Desktop: sidebar of Held and Watching (sparkline, price, change pill), Worth a look at its foot;
// the right pane shows what needs you, or the open Subnet view. Phone: statements, then the list;
// a tap opens the Subnet view as a sheet.
import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { attention, passAge, type Mark, type Statement } from '../signals';
import type { Pass, Subnet } from '../types';
import { useMarks } from '../useMarks';
import './VariantD.css';
import { MarkedList, WorthALook } from './VariantDList';
import { plural, StatementItem, Strip } from './VariantDParts';
import { SubnetView } from './VariantDSubnet';

const SHOWN = 5;

function readSn(): number | null {
  const v = new URLSearchParams(location.search).get('sn');
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function pushSn(n: number | null) {
  const u = new URL(location.href);
  if (n == null) u.searchParams.delete('sn');
  else u.searchParams.set('sn', String(n));
  if (u.href !== location.href) history.pushState(null, '', u);
}

function useNarrow(q = '(max-width: 760px)') {
  const [m, setM] = useState(() => matchMedia(q).matches);
  useEffect(() => {
    const mq = matchMedia(q);
    const on = () => setM(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [q]);
  return m;
}

function goAll() {
  const u = new URL(location.href);
  u.searchParams.delete('sn');
  u.searchParams.set('view', 'all');
  history.pushState(null, '', u);
  window.dispatchEvent(new Event('proto:nav'));
}

type AttProps = { pass: Pass; statements: Statement[]; onOpen: (netuid: number, el: HTMLElement) => void; phone: boolean };

function AttentionPane({ pass, statements, onOpen, phone }: AttProps) {
  const [all, setAll] = useState(false);
  const n = statements.length;
  const shown = all ? statements : statements.slice(0, SHOWN);
  const age = passAge(pass);
  if (!n) {
    return (
      <section className="vd-att calm" aria-label="What needs you">
        <h2 className="vd-att-h">Nothing needs you.</h2>
        <p className="vd-att-sub">Last pass {age}.</p>
        {!phone && <p className="vd-att-hint">Pick a subnet on the left to see its chart.</p>}
      </section>
    );
  }
  return (
    <section className="vd-att" aria-label="What needs you">
      <h2 className="vd-att-h">{n} {plural(n, 'thing needs you', 'things need you')}</h2>
      <p className="vd-att-sub">Last pass {age}</p>
      <ol className="vd-sts">
        {shown.map((st) => <StatementItem key={st.id} st={st} onOpen={onOpen} />)}
      </ol>
      {n > SHOWN && (
        <button className="vd-more" aria-expanded={all} onClick={() => setAll((a) => !a)}>
          {all ? 'Show fewer' : `${n - SHOWN} more`}
        </button>
      )}
    </section>
  );
}

export function VariantD({ pass }: { pass: Pass }) {
  const { marks, setMark, resetDemo } = useMarks(pass);
  const phone = useNarrow();
  const calm = useMemo(() => new URLSearchParams(location.search).get('calm') === '1', []);
  const att = useMemo(() => attention(pass, marks), [pass, marks]);
  const statements = calm ? [] : att.statements;
  const bySubnet = useMemo(() => (calm ? new Map<number, Statement[]>() : att.bySubnet), [calm, att]);
  // Q7: with nothing to act on, only the Held and Watching list stays.
  const candidates = statements.length ? att.candidates : [];

  const subnets = useMemo(() => new Map(pass.subnets.map((s) => [s.netuid, s])), [pass]);
  const held = pass.subnets.filter((s) => marks[s.netuid] === 'held');
  const watching = pass.subnets.filter((s) => marks[s.netuid] === 'watching');

  const [snRaw, setSn] = useState<number | null>(readSn);
  const sn = snRaw != null && subnets.has(snRaw) ? snRaw : null;
  const open = sn != null ? subnets.get(sn)! : null;
  const [editing, setEditing] = useState(false);
  const [closing, setClosing] = useState(false);

  const rootRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const homeRef = useRef<HTMLButtonElement>(null);
  const rowRefs = useRef(new Map<number, HTMLButtonElement>());
  const opener = useRef<HTMLElement | null>(null);
  const titleId = useId();

  useEffect(() => {
    const on = () => setSn(readSn());
    window.addEventListener('popstate', on);
    window.addEventListener('proto:nav', on);
    return () => {
      window.removeEventListener('popstate', on);
      window.removeEventListener('proto:nav', on);
    };
  }, []);

  const onOpen = useCallback((netuid: number, el: HTMLElement) => {
    if (!subnets.has(netuid)) return;
    opener.current = el;
    setClosing(false);
    setSn(netuid);
    pushSn(netuid);
  }, [subnets]);

  const finishClose = useCallback(() => {
    const was = sn;
    setClosing(false);
    setSn(null);
    pushSn(null);
    requestAnimationFrame(() => {
      const back = (opener.current?.isConnected && opener.current) || (was != null && rowRefs.current.get(was)) || homeRef.current;
      back?.focus();
    });
  }, [sn]);

  const close = useCallback(() => {
    if (sn == null) return;
    if (!phone || matchMedia('(prefers-reduced-motion: reduce)').matches) { finishClose(); return; }
    setClosing(true);
    window.setTimeout(finishClose, 220);
  }, [sn, phone, finishClose]);

  // Phone sheet: focus it and lock page scroll while open.
  const sheetOpen = phone && open != null;
  useEffect(() => {
    if (!sheetOpen) return;
    sheetRef.current?.focus();
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, [sheetOpen, sn]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      if (e.key === 'Escape') {
        if (editing) setEditing(false);
        else if (sn != null) close();
        return;
      }
      if (e.key !== 'j' && e.key !== 'k') return;
      if (sheetOpen) return;
      const rows = [...(rootRef.current?.querySelectorAll<HTMLButtonElement>('button.vd-row') ?? [])];
      if (!rows.length) return;
      e.preventDefault();
      const i = rows.indexOf(document.activeElement as HTMLButtonElement);
      const next = i < 0 ? (e.key === 'j' ? 0 : rows.length - 1) : Math.min(rows.length - 1, Math.max(0, i + (e.key === 'j' ? 1 : -1)));
      rows[next].focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editing, sn, close, sheetOpen]);

  const trap = (e: ReactKeyboardEvent) => {
    if (e.key !== 'Tab' || !sheetRef.current) return;
    const f = [...sheetRef.current.querySelectorAll<HTMLElement>('button, [href], [tabindex]:not([tabindex="-1"])')].filter((x) => !x.hasAttribute('disabled') && x.offsetParent !== null);
    if (!f.length) return;
    const first = f[0];
    const last = f[f.length - 1];
    if (e.shiftKey && (document.activeElement === first || document.activeElement === sheetRef.current)) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  };

  const watch = (netuid: number) => setMark(netuid, 'watching');

  const listBlock = (
    <>
      <MarkedList held={held} watching={watching} marks={marks} bySubnet={bySubnet} sn={sn} editing={editing} onEdit={() => setEditing((x) => !x)}
        rowRefs={rowRefs} onOpen={onOpen} setMark={setMark} />
      <WorthALook candidates={candidates} subnets={subnets} sn={sn} rowRefs={rowRefs} onOpen={onOpen} onWatch={watch} />
    </>
  );

  const head = (
    <header className="vd-head">
      <h1>Screener</h1>
      <Strip pass={pass} />
    </header>
  );

  const foot = (
    <footer className="vd-foot">
      <button className="vd-link" onClick={goAll}>All subnets <span aria-hidden="true">›</span></button>
      <button className="vd-link quiet" onClick={resetDemo}>Reset demo marks</button>
    </footer>
  );

  const view = (s: Subnet) => (
    <SubnetView key={s.netuid} pass={pass} s={s} mark={(marks[s.netuid] as Mark | undefined) ?? null} sts={bySubnet.get(s.netuid) ?? []}
      titleId={titleId} setMark={setMark} onClose={close} />
  );

  if (phone) {
    return (
      <div className="vd vd-phone" ref={rootRef}>
        <div className="vd-phone-scroll" aria-hidden={sheetOpen || undefined} inert={sheetOpen || undefined}>
          {head}
          <AttentionPane pass={pass} statements={statements} onOpen={onOpen} phone />
          {listBlock}
          {foot}
        </div>
        {open && (
          <>
            <div className={`vd-scrim${closing ? ' closing' : ''}`} onClick={close} aria-hidden="true" />
            <div className={`vd-sheet${closing ? ' closing' : ''}`} role="dialog" aria-modal="true" aria-labelledby={titleId}
              tabIndex={-1} ref={sheetRef} onKeyDown={trap}>
              <div className="vd-grab" aria-hidden="true" />
              {view(open)}
            </div>
          </>
        )}
      </div>
    );
  }

  const count = statements.length;
  return (
    <div className="vd vd-split" ref={rootRef}>
      <aside className="vd-side" aria-label="Your subnets">
        {head}
        <button ref={homeRef} className="vd-home" aria-current={sn == null ? 'page' : undefined} onClick={() => { if (sn != null) finishClose(); }}>
          <span>What needs you</span>
          {count > 0 && <span className="vd-count" aria-label={`${count} ${plural(count, 'statement', 'statements')}`}>{count}</span>}
        </button>
        {listBlock}
        {foot}
      </aside>
      <main className="vd-main">
        {open ? view(open) : <AttentionPane pass={pass} statements={statements} onOpen={onOpen} phone={false} />}
      </main>
    </div>
  );
}

