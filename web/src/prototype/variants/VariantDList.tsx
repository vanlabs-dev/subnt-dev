// PROTOTYPE, throwaway (issue #15). Variant D list: Held and Watching rows, Worth a look.
import type { RefObject } from 'react';
import { fmt } from '../columns';
import { TIER_LABEL, type Mark, type Statement } from '../signals';
import type { Subnet } from '../types';
import { Pill, Sparkline, TIER_TONE } from './VariantDParts';

export type RowRefs = RefObject<Map<number, HTMLButtonElement>>;

type RowProps = {
  s: Subnet; mark: Mark | null; sts: Statement[]; selected: boolean; editing: boolean;
  rowRefs: RowRefs; onOpen: (netuid: number, el: HTMLElement) => void; setMark: (netuid: number, m: Mark | null) => void;
};

function Row({ s, mark, sts, selected, editing, rowRefs, onOpen, setMark }: RowProps) {
  const top = sts[0];
  return (
    <li className={`vd-row-wrap${selected ? ' selected' : ''}${editing ? ' editing' : ''}`}>
      <button
        className="vd-row"
        data-netuid={s.netuid}
        aria-current={selected ? 'true' : undefined}
        ref={(el) => { if (el) rowRefs.current.set(s.netuid, el); else rowRefs.current.delete(s.netuid); }}
        onClick={(e) => onOpen(s.netuid, e.currentTarget)}
      >
        <span className="vd-row-id">
          <span className="vd-row-name">
            {top && <i className={`vd-dot tone-${TIER_TONE[top.tier]}`} aria-hidden="true" />}
            <span className="vd-ellip">{s.name}</span>
          </span>
          <span className="vd-row-sn">
            SN{s.netuid}
            {top && <span className="vd-sr">, needs you: {TIER_LABEL[top.tier]}</span>}
          </span>
        </span>
        {!editing && (
          <>
            <Sparkline pts={s.history.hourly} change={s.cols.ch7.v} />
            <span className="vd-row-px">
              <span className="vd-px">{fmt(s.cols.price.v, 'price') || '–'}</span>
              <Pill v={s.cols.ch7.v} />
            </span>
          </>
        )}
      </button>
      {editing && (
        <div className="vd-row-edit" role="group" aria-label={`Mark ${s.name}`}>
          <button aria-pressed={mark === 'held'} onClick={() => setMark(s.netuid, 'held')}>Held</button>
          <button aria-pressed={mark === 'watching'} onClick={() => setMark(s.netuid, 'watching')}>Watching</button>
          <button className="vd-remove" aria-label={`Remove mark from ${s.name}`} onClick={() => setMark(s.netuid, null)}>
            <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 4.5l7 7M11.5 4.5l-7 7" /></svg>
          </button>
        </div>
      )}
    </li>
  );
}

type ListProps = {
  held: Subnet[]; watching: Subnet[]; marks: Record<number, Mark>; bySubnet: Map<number, Statement[]>;
  sn: number | null; editing: boolean; onEdit: () => void; rowRefs: RowRefs;
  onOpen: (netuid: number, el: HTMLElement) => void; setMark: (netuid: number, m: Mark | null) => void;
};

export function MarkedList({ held, watching, marks, bySubnet, sn, editing, onEdit, rowRefs, onOpen, setMark }: ListProps) {
  const section = (title: string, subs: Subnet[], empty: string, edit?: boolean) => (
    <section className="vd-sec" aria-label={title}>
      <div className="vd-sec-row">
        <h2 className="vd-sec-h">{title}</h2>
        {edit && <button className="vd-edit" aria-pressed={editing} onClick={onEdit}>{editing ? 'Done' : 'Edit marks'}</button>}
      </div>
      {subs.length === 0 ? (
        <p className="vd-sec-empty">{empty}</p>
      ) : (
        <ul className="vd-rows">
          {subs.map((s) => (
            <Row key={s.netuid} s={s} mark={marks[s.netuid] ?? null} sts={bySubnet.get(s.netuid) ?? []} selected={sn === s.netuid}
              editing={editing} rowRefs={rowRefs} onOpen={onOpen} setMark={setMark} />
          ))}
        </ul>
      )}
    </section>
  );
  return (
    <>
      {section('Held', held, 'Nothing marked Held. Open a subnet and mark it Held to get exit and risk warnings.', true)}
      {section('Watching', watching, 'Nothing marked Watching. Watched subnets tell you when they meet the buy rule.')}
    </>
  );
}

type WorthProps = {
  candidates: Statement[]; subnets: Map<number, Subnet>; sn: number | null; rowRefs: RowRefs;
  onOpen: (netuid: number, el: HTMLElement) => void; onWatch: (netuid: number) => void;
};

export function WorthALook({ candidates, subnets, sn, rowRefs, onOpen, onWatch }: WorthProps) {
  const rows = candidates.filter((c) => c.netuid != null && subnets.has(c.netuid));
  if (!rows.length) return null;
  return (
    <section className="vd-sec vd-worth" aria-label="Worth a look">
      <h2 className="vd-sec-h">Worth a look</h2>
      <ul className="vd-rows">
        {rows.map((c) => {
          const s = subnets.get(c.netuid!)!;
          return (
            <li key={s.netuid} className={`vd-row-wrap vd-worth-row${sn === s.netuid ? ' selected' : ''}`}>
              <button
                className="vd-row"
                data-netuid={s.netuid}
                aria-current={sn === s.netuid ? 'true' : undefined}
                ref={(el) => { if (el) rowRefs.current.set(s.netuid, el); else rowRefs.current.delete(s.netuid); }}
                onClick={(e) => onOpen(s.netuid, e.currentTarget)}
              >
                <span className="vd-row-id">
                  <span className="vd-row-name"><span className="vd-ellip">{s.name}</span> <span className="vd-row-sn-inline">SN{s.netuid}</span></span>
                  <span className="vd-worth-why">{c.headline}</span>
                </span>
              </button>
              <button className="vd-watch" onClick={() => onWatch(s.netuid)} aria-label={`Watch ${s.name}`}>Watch</button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
