import { mdiAlertCircleOutline, mdiCheckCircle, mdiChevronLeft, mdiChevronRight, mdiClose, mdiMagnify, mdiTrayRemove } from '@mdi/js';
import { useEffect, useRef, useState, type InputHTMLAttributes, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { store, toastStore, useData } from './api';

export const Icon = ({ p, size = 20, className }: { p: string; size?: number; className?: string }) => <svg viewBox="0 0 24 24" width={size} height={size} className={className} aria-hidden="true"><path d={p} fill="currentColor" /></svg>;
type BtnProps = { children?: ReactNode; onClick?: () => void; kind?: 'fill' | 'line' | 'danger' | 'dangerLine' | 'link'; icon?: string; busy?: boolean; disabled?: boolean; type?: 'button' | 'submit'; small?: boolean; label?: string; className?: string };
export const Btn = ({ children, onClick, kind = 'fill', icon, busy, disabled, type = 'button', small, label, className = '' }: BtnProps) => <button type={type} className={`btn ${kind} ${small ? 'small' : ''} ${className}`} onClick={onClick} disabled={disabled || busy} aria-label={label} title={label}>{busy ? <span className="spin" /> : icon ? <Icon p={icon} size={small ? 16 : 20} /> : null}{children}</button>;
export const Chip = ({ children, tone = 'green' }: { children: ReactNode; tone?: Tone }) => <span className={`chip ${tone}`}>{children}</span>;
export type Tone = 'green' | 'blue' | 'orange' | 'violet' | 'red' | 'grey';
export const STATUS: Record<string, [string, Tone]> = {
  payment_pending: ['Payment pending', 'grey'], confirmed: ['New', 'green'], accepted: ['Accepted', 'blue'], preparing: ['Preparing', 'orange'], on_the_way: ['Rider at restaurant', 'blue'], out_for_delivery: ['Out for Delivery', 'violet'], delivered: ['Delivered', 'green'], cancelled: ['Cancelled', 'red'],
  new: ['New', 'green'], ready: ['Ready', 'blue'], picked_up: ['Picked up', 'violet'], rejected: ['Rejected', 'red'], pending: ['Pending', 'orange'], paid: ['Paid', 'green'], done: ['Done', 'green'], failed: ['Failed', 'red'], created: ['Not paid yet', 'grey'], cod_due: ['Cash due', 'orange'], cod_collected: ['Cash collected', 'green'], refunded: ['Refunded', 'violet'], void: ['Not charged', 'grey'],
  open: ['Open', 'orange'], answered: ['Answered', 'blue'], resolved: ['Resolved', 'green'], approved: ['Approved', 'green'],
};
export const Status = ({ s }: { s: string }) => { const [l, c] = STATUS[s] ?? [s, 'grey']; return <Chip tone={c}>{l}</Chip>; };
export const Face = ({ src, name, size = 34 }: { src?: string | null; name: string; size?: number }) => { const [bad, setBad] = useState(false); return src && !bad ? <img className="face" src={src} width={size} height={size} alt="" onError={() => setBad(true)} /> : <span className="face letter" style={{ width: size, height: size }}>{(name || '?')[0].toUpperCase()}</span>; };
export const Empty = ({ text = 'Nothing here yet', icon = mdiTrayRemove, children }: { text?: string; icon?: string; children?: ReactNode }) => <div className="empty"><Icon p={icon} size={34} /><p>{text}</p>{children}</div>;
export const Load = ({ from, children }: { from: { data?: any; error?: string; reload: () => void }; children: () => ReactNode }) => from.data !== undefined ? <>{children()}</> : from.error ? <Empty icon={mdiAlertCircleOutline} text={from.error}><Btn small kind="line" onClick={from.reload}>Try again</Btn></Empty> : <div className="empty"><span className="spin big" aria-label="Loading" /></div>;

// ---------- form parts ----------
type FieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange'> & { label: string; onChange: (v: string) => void; hint?: string; area?: boolean };
export const Field = ({ label, onChange, hint, area, className = '', ...p }: FieldProps) => <label className={`field ${className}`}><span>{label}{p.required ? <i> *</i> : null}</span>{area ? <textarea rows={3} value={p.value as string} maxLength={p.maxLength} placeholder={p.placeholder} required={p.required} onChange={(e) => onChange(e.target.value)} /> : <input {...p} onChange={(e) => onChange(e.target.value)} />}{hint ? <small>{hint}</small> : null}</label>;
export const Select = ({ label, value, options, onChange, className = '' }: { label?: string; value: string; options: [string, string][]; onChange: (v: string) => void; className?: string }) => <label className={`field ${className}`}>{label ? <span>{label}</span> : null}<select value={value} aria-label={label ?? 'Filter'} onChange={(e) => onChange(e.target.value)}>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>;
export const Switch = ({ on, onChange, label, disabled }: { on: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) => <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} className={`switch ${on ? 'on' : ''}`} onClick={() => onChange(!on)}><i /></button>;
export const Row = ({ k, children }: { k: string; children: ReactNode }) => <div className="pair"><span>{k}</span><b>{children}</b></div>;

/** Window over the page. Escape and the cross close it. */
export function Modal({ title, onClose, children, footer, wide, onSubmit }: { title: ReactNode; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean; onSubmit?: () => void }) {
  const box = useRef<HTMLFormElement>(null), close = useRef(onClose); close.current = onClose;
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    (box.current?.querySelector('.modal-body input, .modal-body textarea, .modal-body select') as HTMLElement ?? box.current)?.focus();
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !e.defaultPrevented) { e.preventDefault(); close.current(); } };
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('keydown', key); before?.focus?.(); };
  }, []);
  return <div className="shade" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}><form ref={box} tabIndex={-1} className={`modal ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" onSubmit={(e) => { e.preventDefault(); onSubmit?.(); }}><header><h2>{title}</h2><button type="button" className="icon-btn" aria-label="Close" onClick={onClose}><Icon p={mdiClose} /></button></header><div className="modal-body">{children}</div>{footer ? <footer>{footer}</footer> : null}</form></div>;
}
type Ask = { title: string; body?: string; ok: string; danger?: boolean; input?: string; type?: string; done: (v: string | null) => void } | null;
const askStore = store<Ask>(null);
const open = (a: Omit<NonNullable<Ask>, 'done'>) => new Promise<string | null>((done) => askStore.set({ ...a, done: (v) => { askStore.set(null); done(v); } }));
export const confirm = (title: string, body: string, ok: string, danger = false) => open({ title, body, ok, danger }).then((v) => v !== null);
/** Asks for one text, for example a reason or a bank reference. */
export const ask = (title: string, input: string, ok: string, body?: string, danger = false, type = 'text') => open({ title, input, ok, body, danger, type });
export function Overlays() {
  const a = askStore.use(), t = toastStore.use(), [v, setV] = useState('');
  useEffect(() => setV(''), [a]);
  return <>{a ? <Modal title={a.title} onClose={() => a.done(null)} onSubmit={() => { if (!a.input || v.trim()) a.done(v.trim()); }} footer={<><Btn kind="line" onClick={() => a.done(null)}>Cancel</Btn><Btn type="submit" kind={a.danger ? 'danger' : 'fill'} disabled={Boolean(a.input) && !v.trim()}>{a.ok}</Btn></>}>{a.body ? <p>{a.body}</p> : null}{a.input ? <Field label={a.input} value={v} onChange={setV} type={a.type} step={a.type === 'number' ? '0.01' : undefined} min={a.type === 'number' ? 0 : undefined} maxLength={200} required /> : null}</Modal> : null}
    <div className="toast-box" role="status">{t ? <div className={`toast ${t.bad ? 'bad' : ''}`}><Icon p={t.bad ? mdiAlertCircleOutline : mdiCheckCircle} />{t.text}</div> : null}</div></>;
}

// ---------- lists ----------
export type Column = { h: string; c: (r: any) => ReactNode; right?: boolean };
export type ListProps = { path: string; columns: Column[]; search?: string; filters?: [string, string][]; onRow?: (r: any) => void; extra?: ReactNode; empty?: string; children?: (r: { reload: () => void; data: any }) => ReactNode; refresh?: number; id?: (r: any) => any };
/** Table with search, filter and pages. The choices live in the address, so a reload keeps them. */
export function List({ path, columns, search, filters, onRow, extra, empty, children, refresh = 0, id = (r) => r.id }: ListProps) {
  const [sp, setSp] = useSearchParams(), q = sp.get('q') ?? '', status = sp.get('status') ?? '', page = Number(sp.get('page')) || 1, [text, setText] = useState(q);
  const set = (o: Record<string, string>) => setSp((old) => { const n = new URLSearchParams(old); for (const [k, v] of Object.entries(o)) v ? n.set(k, v) : n.delete(k); if (!('page' in o)) n.delete('page'); return n; }, { replace: true });
  useEffect(() => { if (text === q) return; const i = setTimeout(() => set({ q: text }), 350); return () => clearTimeout(i); }, [text]);
  useEffect(() => setText(q), [q]);
  const d = useData(`${path}${path.includes('?') ? '&' : '?'}${new URLSearchParams({ page: String(page), q, status })}`);
  useEffect(() => { if (refresh) d.reload(); }, [refresh]);
  return <><div className="tools">{search ? <label className="search"><Icon p={mdiMagnify} /><input value={text} onChange={(e) => setText(e.target.value)} placeholder={search} aria-label={search} type="search" /></label> : null}{filters ? <div className="pills" role="tablist">{[['', 'All'] as [string, string], ...filters].map(([v, l]) => <button key={v} role="tab" aria-selected={v === status} className={v === status ? 'on' : ''} onClick={() => set({ status: v })}>{l}</button>)}</div> : null}<span className="grow" />{extra}</div>
    <Load from={d}>{() => <>{children?.({ reload: d.reload, data: d.data })}<div className={`card table ${d.stale ? 'dim' : ''}`}>{d.data.rows.length ? <div className="scroll"><table><thead><tr>{columns.map((c) => <th key={c.h} className={c.right ? 'right' : ''}>{c.h}</th>)}</tr></thead><tbody>{d.data.rows.map((r: any) => <tr key={id(r)} className={onRow ? 'click' : ''} tabIndex={onRow ? 0 : undefined} onClick={onRow ? (e) => { if (!(e.target as HTMLElement).closest('button,a')) onRow(r); } : undefined} onKeyDown={onRow ? (e) => { if (e.key === 'Enter' && e.target === e.currentTarget) onRow(r); } : undefined}>{columns.map((c) => <td key={c.h} data-h={c.h} className={c.right ? 'right' : ''}><div>{c.c(r)}</div></td>)}</tr>)}</tbody></table></div> : <Empty text={q || status ? 'Nothing found. Try another search or filter.' : empty} />}</div>
      {d.data.total ? <div className="pages"><span>{d.data.total} in total</span><span className="grow" /><Btn small kind="line" icon={mdiChevronLeft} label="Previous page" disabled={page <= 1} onClick={() => set({ page: String(page - 1) })} /><span>Page {d.data.page} of {d.data.pages}</span><Btn small kind="line" icon={mdiChevronRight} label="Next page" disabled={page >= d.data.pages} onClick={() => set({ page: String(page + 1) })} /></div> : null}</>}</Load></>;
}
export const SubTabs = ({ tabs, value, onChange }: { tabs: [string, string][]; value: string; onChange: (v: string) => void }) => <div className="subtabs" role="tablist">{tabs.map(([v, l]) => <button key={v} role="tab" aria-selected={v === value} className={v === value ? 'on' : ''} onClick={() => onChange(v)}>{l}</button>)}</div>;
/** Tab in the address. Changing it clears search and page. */
export function useTab(first: string): [string, (v: string) => void] { const [sp, setSp] = useSearchParams(); return [sp.get('tab') ?? first, (v) => setSp(v === first ? {} : { tab: v })]; }
