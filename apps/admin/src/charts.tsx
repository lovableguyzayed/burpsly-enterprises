import { useEffect, useRef, useState, type ReactNode } from 'react';

/** Width of the box, so that charts keep their text size on every screen. */
function useWidth(): [React.RefObject<HTMLDivElement | null>, number] {
  const ref = useRef<HTMLDivElement>(null), [w, setW] = useState(600);
  useEffect(() => { const o = new ResizeObserver(([e]) => setW(Math.max(220, e.contentRect.width))); o.observe(ref.current!); return () => o.disconnect(); }, []);
  return [ref, w];
}
/** A round step, so that four lines cover the highest value. */
function scale(max: number, whole = true) { const raw = Math.max(max, whole ? 4 : 1) / 4, p = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].map((k) => k * p).find((s) => s >= raw && (!whole || Number.isInteger(s)))!; const n = Math.max(1, Math.ceil(max / step)); return { step, n, top: step * n }; }
export type Series = { name: string; color: string; values: number[]; area?: boolean };
type Common = { labels: string[]; /** How many labels fit under the chart. */ every: number; height?: number; format?: (n: number) => string; axis?: (n: number) => string };
const Tip = ({ x, w, title, children }: { x: number; w: number; title: string; children: ReactNode }) => <div className="tip" style={x > w / 2 ? { right: w - x + 12 } : { left: x + 12 }}><b>{title}</b>{children}</div>;
/** Leaves out a label that would touch the last one. */
const near = (labels: string[], every: number, i: number, slot: number) => i % every === 0 && (labels.length - 1 - i) * slot > 58;

export function Lines({ series, labels, every, height = 210 }: Common & { series: Series[] }) {
  const [ref, w] = useWidth(), [on, setOn] = useState<number | null>(null), L = 36, B = 28, T = 10, H = height, s = scale(Math.max(0, ...series.flatMap((k) => k.values)));
  const X = (i: number) => L + 8 + (i * (w - L - 18)) / Math.max(1, labels.length - 1), Y = (v: number) => T + (H - T - B) * (1 - v / s.top);
  const pick = (cx: number) => setOn(Math.max(0, Math.min(labels.length - 1, Math.round(((cx - L - 8) / (w - L - 18)) * (labels.length - 1)))));
  return <div ref={ref} className="chart" tabIndex={0} role="img" aria-label={series.map((k) => `${k.name}: ${k.values.reduce((a, b) => a + b, 0)}`).join(', ')} onKeyDown={(e) => { if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); setOn((n) => Math.max(0, Math.min(labels.length - 1, (n ?? -1) + (e.key === 'ArrowRight' ? 1 : -1)))); } }} onBlur={() => setOn(null)} onPointerMove={(e) => pick(e.clientX - ref.current!.getBoundingClientRect().left)} onPointerLeave={() => setOn(null)}>
    <svg width={w} height={H}>{Array.from({ length: s.n + 1 }, (_, i) => <g key={i}><line x1={L} x2={w} y1={Y(i * s.step)} y2={Y(i * s.step)} className="grid" /><text x={L - 8} y={Y(i * s.step) + 4} textAnchor="end">{i * s.step}</text></g>)}
      {labels.map((l, i) => near(labels, every, i, (w - L) / labels.length) || i === labels.length - 1 ? <text key={i} x={X(i)} y={H - 6} textAnchor={i === labels.length - 1 ? 'end' : i ? 'middle' : 'start'}>{l}</text> : null)}
      {series.map((k) => { const p = k.values.map((v, i) => `${X(i)},${Y(v)}`).join(' L'); return <g key={k.name}>{k.area ? <><defs><linearGradient id={`g-${k.name.replace(/\W/g, '')}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={k.color} stopOpacity=".2" /><stop offset="1" stopColor={k.color} stopOpacity=".02" /></linearGradient></defs><path d={`M${X(0)},${Y(0)} L${p} L${X(labels.length - 1)},${Y(0)} Z`} fill={`url(#g-${k.name.replace(/\W/g, '')})`} /></> : null}<path d={`M${p}`} fill="none" stroke={k.color} strokeWidth="1.7" strokeLinejoin="round" />{labels.length < 40 ? k.values.map((v, i) => <circle key={i} cx={X(i)} cy={Y(v)} r={on === i ? 4 : 2.2} fill={k.color} stroke={on === i ? '#fff' : 'none'} strokeWidth="1.5" />) : null}</g>; })}
      {on != null ? <line x1={X(on)} x2={X(on)} y1={T} y2={H - B} className="cross" /> : null}</svg>
    {on != null ? <Tip x={X(on)} w={w} title={labels[on]}>{series.map((k) => <span key={k.name}><i style={{ background: k.color }} />{k.name}<em>{k.values[on]}</em></span>)}</Tip> : null}</div>;
}
export function Bars({ values, labels, every, height = 150, format = String, axis = String, color = '#0B7F3F' }: Common & { values: number[]; color?: string }) {
  const [ref, w] = useWidth(), [on, setOn] = useState<number | null>(null), L = 40, B = 24, T = 8, H = height, s = scale(Math.max(0, ...values)), slot = (w - L) / values.length, bw = Math.max(3, Math.min(20, slot * 0.6)), Y = (v: number) => T + (H - T - B) * (1 - v / s.top);
  return <div ref={ref} className="chart" role="img" aria-label={`Total ${format(values.reduce((a, b) => a + b, 0))}`} onPointerLeave={() => setOn(null)}><svg width={w} height={H}>{Array.from({ length: s.n + 1 }, (_, i) => <g key={i}><line x1={L} x2={w} y1={Y(i * s.step)} y2={Y(i * s.step)} className="grid" /><text x={L - 8} y={Y(i * s.step) + 4} textAnchor="end">{axis(i * s.step)}</text></g>)}
    {values.map((v, i) => { const x = L + slot * i + (slot - bw) / 2, y = Y(v), h = H - B - y, r = Math.min(3, h, bw / 2); return <g key={i} onPointerEnter={() => setOn(i)} onPointerDown={() => setOn(i)}><rect x={L + slot * i} y={T} width={slot} height={H - T - B} fill="transparent" />{v > 0 ? <path d={`M${x},${H - B} V${y + r} Q${x},${y} ${x + r},${y} H${x + bw - r} Q${x + bw},${y} ${x + bw},${y + r} V${H - B} Z`} fill={color} opacity={on == null || on === i ? 1 : 0.55} /> : null}{near(labels, every, i, slot) || i === labels.length - 1 ? <text x={i === labels.length - 1 ? w : x + bw / 2} y={H - 6} textAnchor={i === labels.length - 1 ? 'end' : 'middle'}>{labels[i]}</text> : null}</g>; })}</svg>
    {on != null ? <Tip x={L + slot * (on + 0.5)} w={w} title={labels[on]}><span>{format(values[on])}</span></Tip> : null}</div>;
}
export function Donut({ parts, total }: { parts: { name: string; n: number; color: string }[]; total: number }) {
  const [on, setOn] = useState<number | null>(null), R = 57, C = 2 * Math.PI * R;
  let at = 0;
  return <div className="donut"><svg viewBox="0 0 148 148" role="img" aria-label={parts.map((p) => `${p.name} ${p.n}`).join(', ')}><circle cx="74" cy="74" r={R} fill="none" stroke="#EEF1F0" strokeWidth="32" />{parts.map((p, i) => { const len = (p.n / Math.max(1, total)) * C, o = at; at += len; return <circle key={p.name} cx="74" cy="74" r={R} fill="none" stroke={p.color} strokeWidth={on === i ? 34 : 32} strokeDasharray={`${Math.max(0, len - (parts.length > 1 ? 1.5 : 0))} ${C}`} strokeDashoffset={-o} transform="rotate(-90 74 74)" onPointerEnter={() => setOn(i)} onPointerLeave={() => setOn(null)} />; })}</svg><div className="mid"><b>{on == null ? new Intl.NumberFormat('en-IN').format(total) : parts[on].n}</b><span>{on == null ? 'Total' : parts[on].name}</span></div></div>;
}
export function Spark({ values, color, area }: { values: number[]; color: string; area?: boolean }) {
  const w = 66, h = 44, max = Math.max(...values), min = Math.min(...values), p = values.map((v, i) => `${2 + (i * (w - 4)) / (values.length - 1)},${h - 4 - ((v - min) / (max - min || 1)) * (h - 10)}`).join(' L');
  return <svg width={w} height={h} className="spark" aria-hidden="true">{area ? <path d={`M2,${h} L${p} L${w - 2},${h} Z`} fill={color} opacity=".09" /> : null}<path d={`M${p}`} fill="none" stroke={color} strokeWidth="1.6" strokeLinejoin="round" /></svg>;
}
