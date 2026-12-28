import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import * as echarts from 'echarts';
import { arrow, day, eur, eurPrice, MONTHS, OTHER, pct, SERIES, signed, signedPct, tone } from './format';
import { api } from './api';
import type { SearchHit } from '../shared/types';
import { BRANDS, brandOf, isBrand, type BrandKey } from '../shared/brands';

import { isCockpit, T } from './theme';
import { Glyph, glyphFor, type GlyphName, type Tint } from './icons';
import { lang, locale, t } from './i18n';

// Chart ink follows the active theme, read when an option is built.
const INK = T;
const REDUCED = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
export const GOOD = '#35b577', BAD = '#e66767';
/** Axis value in thousands, e.g. "12,5 Tsd.". */
const thousands = (v: number) => t('{n} Tsd.', { n: (Math.round(v / 100) / 10).toLocaleString(locale) });

export function EChart({ option, height = 300, onClick, onInit }: { option: echarts.EChartsOption; height?: number; onClick?: (p: any) => void; onInit?: (chart: echarts.ECharts) => void | (() => void) }) {
  const el = useRef<HTMLDivElement>(null);
  const chart = useRef<echarts.ECharts | undefined>(undefined);
  useEffect(() => {
    const c = (chart.current = echarts.init(el.current!, undefined, { renderer: 'canvas' }));
    const ro = new ResizeObserver(() => c.resize());
    ro.observe(el.current!);
    const off = onInit?.(c);
    return () => { off?.(); ro.disconnect(); c.dispose(); };
  }, []);
  useEffect(() => { chart.current?.setOption(option, true); }, [option]);
  useEffect(() => {
    if (!onClick) return;
    chart.current?.on('click', onClick);
    return () => { chart.current?.off('click', onClick); };
  }, [onClick]);
  return <div ref={el} style={{ height, width: '100%' }} />;
}

const tip = () => ({
  backgroundColor: INK.tip, borderColor: INK.tipLine, borderWidth: 1, padding: [8, 12],
  textStyle: { color: INK.text, fontSize: 12, fontFamily: 'inherit' }, extraCssText: 'box-shadow:0 8px 24px rgba(0,0,0,.4);border-radius:8px;z-index:30;',
  // Keep the tooltip inside the window: right of the pointer in the left half, left of it in the right half, shifted when it would be cut off.
  position: (pt: number[], _p: unknown, dom: unknown, _r: unknown, size: { contentSize: number[] }) => {
    const host = (dom as HTMLElement).parentElement!.getBoundingClientRect();
    const [w, h] = size.contentSize;
    // The side depends on the pointer alone, never on the content width, so it flips once per pass instead of flickering.
    let x = pt[0] > host.width / 2 ? pt[0] - w - 16 : pt[0] + 16, y = pt[1] + 14;
    // Not innerWidth: on phones that grows with whatever sticks out, the tooltip itself included.
    const right = document.documentElement.clientWidth - 8;
    if (host.left + x + w > right) x = right - w - host.left;
    if (host.left + x < 8) x = 8 - host.left;
    if (host.top + y + h > innerHeight - 8) y = pt[1] - h - 14;
    return [x, y];
  },
});
const row = (color: string, name: string, value: string) =>
  `<div style="display:flex;gap:16px;justify-content:space-between;align-items:center"><span style="min-width:0;overflow:hidden;text-overflow:ellipsis"><i style="display:inline-block;width:8px;height:8px;border-radius:2px;background:${color};margin-right:6px"></i>${name}</span><b style="font-variant-numeric:tabular-nums">${value}</b></div>`;

export interface LineSeries { name: string; data: (number | null)[]; color: string; area?: boolean; dashed?: boolean; /** Series with the same key are drawn on top of each other. */ stack?: string }
export type TipRow = { color: string; name: string; value: string };

/** Time series with a shared crosshair. `kind` picks the value formatting. */
export function lineOption(days: string[], series: LineSeries[], kind: 'eur' | 'pct', marks?: { day: string; value: number; label: string; color: string }[], tipRows?: (index: number) => TipRow[]): echarts.EChartsOption {
  const stacked = series.some(s => s.stack);
  // Penny prices need more decimals than cents, both on the axis and in the labels.
  const values = series.flatMap(s => s.data.filter((v): v is number => v != null));
  const top = values.reduce((m, v) => Math.max(m, Math.abs(v)), 0), range = stacked || !values.length ? top : Math.max(...values) - Math.min(...values);
  const digits = kind === 'eur' ? Math.min(6, Math.max(0, Math.ceil(-Math.log10((range || top || 1) / 4)))) : 0;
  const axisNum = new Intl.NumberFormat(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits });
  const fmt = kind === 'eur' ? (top < 1 ? eurPrice : eur) : signedPct;
  // Label density follows the time span, not the number of points (forecasts are monthly).
  const span = days.length > 1 ? (Date.parse(days[days.length - 1]) - Date.parse(days[0])) / 864e5 : 0;
  const axisFmt = (v: number) => (kind === 'eur' ? (Math.abs(v) >= 1000 ? thousands(v) : axisNum.format(v)) : Math.round(v * 100) + ' %');
  return {
    animation: !REDUCED, animationDuration: 450, animationDurationUpdate: 250, animationEasing: 'cubicOut',
    grid: { left: 8, right: 20, top: series.length <= 2 ? 26 : 16, bottom: 4, containLabel: true },
    tooltip: {
      ...tip(), trigger: 'axis', axisPointer: { type: 'line', lineStyle: { color: INK.muted, width: 1 } },
      formatter: (ps: any) => `<div style="color:${INK.soft};margin-bottom:4px">${day(ps[0].axisValue)}</div>` + (tipRows ? tipRows(ps[0].dataIndex).map(r => row(r.color, r.name, r.value)) : ps.filter((p: any) => p.value != null).map((p: any) => row(p.color, p.seriesName, fmt(p.value)))).join(''),
    },
    xAxis: {
      type: 'category', data: days, boundaryGap: false, axisLine: { lineStyle: { color: INK.grid } }, axisTick: { show: false },
      axisLabel: {
        color: INK.muted, fontSize: 11, hideOverlap: true,
        // Label calendar boundaries instead of arbitrary ticks.
        interval: (i: number, v: string) => (span > 800 ? v.endsWith('-01-01') && (span < 5500 || +v.slice(0, 4) % 5 === 0) : span > 70 ? v.endsWith('-01') : span > 20 ? new Date(v).getUTCDay() === 1 : true),
        formatter: (v: string) => (span > 800 ? v.slice(0, 4) : span > 70 ? MONTHS[+v.slice(5, 7) - 1] + (v.slice(5, 7) === '01' ? ' ' + v.slice(2, 4) : '') : lang === 'de' ? v.slice(8, 10) + '.' + v.slice(5, 7) + '.' : v.slice(8, 10) + '/' + v.slice(5, 7)),
      },
    },
    yAxis: { type: 'value', scale: kind === 'eur' && !stacked, min: stacked ? (v: { min: number; max: number }) => (v.min >= -0.02 * v.max ? 0 : null) as any : undefined, position: 'left', splitLine: { lineStyle: { color: INK.grid } }, axisLabel: { color: INK.muted, fontSize: 11, formatter: axisFmt } },
    series: series.map((s, i) => ({
      name: s.name, type: 'line', data: s.data, showSymbol: false, connectNulls: true, stack: s.stack,
      lineStyle: { width: 2, color: s.color, type: s.dashed ? 'dashed' : 'solid' }, itemStyle: { color: s.color },
      areaStyle: s.area ? { color: s.color, opacity: s.stack ? 0.22 : 0.1 } : undefined,
      // The last value sits inside the plot, above the end of its line (below it for the second series), so the chart keeps the full width.
      endLabel: series.length <= 2 ? { show: true, formatter: (p: any) => fmt(p.value), color: INK.text, fontSize: 11, distance: 0, align: 'right', verticalAlign: i === 0 ? 'bottom' : 'top', offset: [0, i === 0 ? -7 : 7], backgroundColor: INK.tip, borderColor: INK.tipLine, borderWidth: 1, borderRadius: 6, padding: [3, 7] } : undefined,
      emphasis: { disabled: true },
      markPoint: i === 0 && marks?.length ? {
        symbol: 'circle', symbolSize: 9, label: { show: false },
        data: marks.map(m => ({ coord: [m.day, m.value], itemStyle: { color: m.color, borderColor: INK.surface, borderWidth: 2 }, name: m.label })),
        tooltip: { ...tip(), trigger: 'item', formatter: (p: any) => p.name },
      } : undefined,
    })) as any,
  };
}

export interface Measure { label: string; value: string; tone?: string }

/**
 * Time series chart. Dragging across it marks a span and shows how each series moved between the two dates.
 * `measure` replaces the default readout, it receives the indices of the span within `days`.
 */
export function LineChart({ title, days, series, kind, marks, height = 300, measure, tipRows }: { title?: string; days: string[]; series: LineSeries[]; kind: 'eur' | 'pct'; marks?: { day: string; value: number; label: string; color: string }[]; height?: number; measure?: (from: number, to: number) => Measure[]; /** Replaces the tooltip rows, it receives the index of the day within `days`. */ tipRows?: (index: number) => TipRow[] }) {
  const [sel, setSel] = useState<[number, number] | null>(null);
  const [full, setFull] = useState(false);
  const option = useMemo(() => lineOption(days, series, kind, marks, tipRows), [days, series, kind, marks, tipRows]);
  const count = useRef(days.length);
  count.current = days.length;
  const charts = useRef(new Set<echarts.ECharts>());
  const byView = useRef<{ inline?: echarts.ECharts; full?: echarts.ECharts }>({});
  useEffect(() => { setSel(null); }, [days]);
  useEffect(() => {
    const area = sel ? { silent: true, itemStyle: { color: 'rgba(57,135,229,0.16)' }, data: [[{ xAxis: days[Math.min(...sel)] }, { xAxis: days[Math.max(...sel)] }]] } : { data: [] };
    for (const c of charts.current) c.setOption({ series: [{ markArea: area }] });
  }, [sel, option, full]);
  useEffect(() => {
    if (!full) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && setFull(false);
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [full]);

  const attach = (view: 'inline' | 'full') => (chart: echarts.ECharts) => {
    charts.current.add(chart);
    byView.current[view] = chart;
    const zr = chart.getZr();
    let start: number | null = null, frame = 0;
    const at = (e: any): number | null => {
      if (!chart.containPixel({ gridIndex: 0 }, [e.offsetX, e.offsetY])) return null;
      const p = chart.convertFromPixel({ gridIndex: 0 }, [e.offsetX, e.offsetY]) as number[];
      return Math.max(0, Math.min(count.current - 1, Math.round(p[0])));
    };
    const down = (e: any) => { start = at(e); if (start !== null) setSel(null); };
    const move = (e: any) => {
      if (start === null) return;
      const i = at(e);
      if (i === null || i === start) return;
      cancelAnimationFrame(frame);
      const s0 = start;
      frame = requestAnimationFrame(() => setSel([s0, i]));
    };
    const up = () => { start = null; };
    zr.on('mousedown', down); zr.on('mousemove', move); zr.on('mouseup', up); zr.on('globalout', up);
    return () => { charts.current.delete(chart); if (byView.current[view] === chart) byView.current[view] = undefined; cancelAnimationFrame(frame); };
  };

  const lo = sel ? Math.min(...sel) : 0, hi = sel ? Math.max(...sel) : 0;
  const rows: Measure[] = !sel ? [] : measure ? measure(lo, hi) : series.slice(0, 4).flatMap(sr => {
    const a = sr.data[lo], b = sr.data[hi];
    if (a == null || b == null) return [];
    if (kind === 'pct') { const v = (1 + b) / (1 + a) - 1; return [{ label: sr.name, value: arrow(v) + signedPct(v), tone: tone(v) }]; }
    const d = b - a;
    return [{ label: sr.name, value: arrow(d) + signed(d) + (a > 0 ? ` (${signedPct(b / a - 1)})` : ''), tone: tone(d) }];
  });
  // The readout floats above the marked span like a tooltip, so marking never moves the layout.
  const readout = (view: 'inline' | 'full') => {
    const c = byView.current[view];
    if (!sel || !c) return null;
    const x0 = c.convertToPixel({ xAxisIndex: 0 }, lo) as unknown as number, x1 = c.convertToPixel({ xAxisIndex: 0 }, hi) as unknown as number;
    const width = c.getWidth(), center = Math.min(Math.max((x0 + x1) / 2, 130), Math.max(130, width - 130));
    return (
      <div className="chart-readout" style={{ left: center }}>
        <header><span className="num">{t('{from} bis {to}', { from: day(days[lo]), to: day(days[hi]) })}</span><button type="button" aria-label={t('Auswahl aufheben')} onClick={() => setSel(null)}>✕</button></header>
        {rows.map(r => <div key={r.label}><span>{r.label}</span><b className={'num ' + (r.tone ?? '')}>{r.value}</b></div>)}
      </div>
    );
  };
  const body = (h: number, view: 'inline' | 'full') => (
    <>
      <div className="chart-bar">
        <span className="muted">{t('Bereich im Diagramm ziehen, um ihn zu messen')}</span>
        <span className="spacer" />
        {view === 'inline' && (
          <button type="button" className="icon-btn" aria-label={t('Vollbild')} title={t('Vollbild')} onClick={() => setFull(true)}>
            <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden><path d="M7 14H5v5h5v-2H7v-3zm-2-4h2V7h3V5H5v5zm12 7h-3v2h5v-5h-2v3zM14 5v2h3v3h2V5h-5z" fill="currentColor" /></svg>
          </button>
        )}
      </div>
      <div className="chart-host">
        <EChart option={option} height={h} onInit={attach(view)} />
        {readout(view)}
      </div>
    </>
  );
  return (
    <>
      {body(height, 'inline')}
      {full && createPortal(
        <div className="chart-full" role="dialog" aria-label={title ?? t('Diagramm')}>
          <header><h2>{title ?? t('Diagramm')}</h2>
            <button type="button" className="icon-btn" aria-label={t('Vollbild verlassen')} title={t('Vollbild verlassen (Esc)')} onClick={() => setFull(false)}>
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden><path d="M5 16h3v3h2v-5H5v2zm3-8H5v2h5V5H8v3zm6 11h2v-3h3v-2h-5v5zm2-11V5h-2v5h5V8h-3z" fill="currentColor" /></svg>
            </button></header>
          {body(Math.max(320, window.innerHeight - 170), 'full')}
          <Legend items={series.map(x => ({ name: x.name, color: x.color }))} />
        </div>, document.body)}
    </>
  );
}

export function barOption(labels: string[], series: { name: string; data: number[]; color: string }[], opts: { stack?: boolean; fmt?: (v: number) => string } = {}): echarts.EChartsOption {
  const fmt = opts.fmt ?? eur;
  // In a stack only the topmost segment of each bar is rounded, passing over slivers too thin to show it.
  const top = opts.stack ? labels.map((_, k) => { const min = series.reduce((t, s) => t + Math.max(s.data[k], 0), 0) * 0.02; return series.reduce((t, s, i) => (s.data[k] > min ? i : t), -1); }) : [];
  return {
    animation: !REDUCED, animationDuration: 450, animationDurationUpdate: 250, animationEasing: 'cubicOut',
    grid: { left: 8, right: 16, top: 16, bottom: 4, containLabel: true },
    tooltip: {
      ...tip(), trigger: 'axis', axisPointer: { type: 'shadow', shadowStyle: { color: INK.grid } },
      formatter: (ps: any) => {
        const rows = ps.filter((p: any) => Math.abs(p.value) > 0.004);
        const total = rows.reduce((s: number, p: any) => s + p.value, 0);
        const html = `<div style="color:${INK.soft};margin-bottom:4px">${ps[0].axisValue}</div>` + rows.map((p: any) => row(p.color, p.seriesName, fmt(p.value))).join('') + (rows.length > 1 && opts.stack ? row('transparent', t('Summe'), fmt(total)) : '');
        // The parts differ from bar to bar, so a stack keeps one width and cuts long names, otherwise the tooltip jumps with every bar.
        return opts.stack ? `<div style="width:min(270px,calc(100vw - 42px))">${html}</div>` : html;
      },
    },
    xAxis: { type: 'category', data: labels, axisLine: { lineStyle: { color: INK.grid } }, axisTick: { show: false }, axisLabel: { color: INK.muted, fontSize: 11, hideOverlap: true } },
    yAxis: { type: 'value', splitLine: { lineStyle: { color: INK.grid } }, axisLabel: { color: INK.muted, fontSize: 11, formatter: (v: number) => (Math.abs(v) >= 1000 ? thousands(v) : String(v)) } },
    series: series.map((s, i) => ({
      name: s.name, type: 'bar', data: opts.stack ? s.data.map((v, k) => (top[k] === i ? { value: v, itemStyle: { borderRadius: [4, 4, 0, 0] } } : v)) : s.data, stack: opts.stack ? 'a' : undefined, barMaxWidth: 28, barGap: '15%',
      itemStyle: { color: s.color, borderRadius: opts.stack ? 0 : [4, 4, 0, 0], borderColor: INK.surface, borderWidth: opts.stack ? 1 : 0 },
    })) as any,
  };
}

/** Lines over fixed categories (e.g. months), one per series, with a shared tooltip. */
export function categoryLineOption(labels: string[], series: { name: string; data: (number | null)[]; color: string }[]): echarts.EChartsOption {
  const base = barOption(labels, []) as any;
  return {
    ...base,
    tooltip: { ...base.tooltip, axisPointer: { type: 'line', lineStyle: { color: INK.muted, width: 1 } }, formatter: (ps: any) => `<div style="color:${INK.soft};margin-bottom:4px">${ps[0].axisValue}</div>` + ps.filter((p: any) => p.value != null).map((p: any) => row(p.color, p.seriesName, eur(p.value))).join('') },
    xAxis: { ...base.xAxis, boundaryGap: false },
    series: series.map(s => ({ name: s.name, type: 'line', data: s.data, showSymbol: true, symbolSize: 6, lineStyle: { width: 2, color: s.color }, itemStyle: { color: s.color, borderColor: INK.surface, borderWidth: 1 }, emphasis: { disabled: true } })),
  };
}

export interface Slice { name: string; value: number; color: string }

/** Caps a breakdown at eight slices, folding the tail into "Sonstige". */
export function slices(items: { key: string; value: number }[], label: (k: string) => string = k => k): Slice[] {
  const top = items.slice(0, items.length > 8 ? 7 : 8).map((s, i) => ({ name: label(s.key), value: s.value, color: SERIES[i] }));
  const rest = items.slice(top.length).reduce((s, x) => s + x.value, 0);
  if (rest > 0) top.push({ name: t('Sonstige'), value: rest, color: OTHER });
  return top;
}

export function donutOption(data: Slice[], center?: string): echarts.EChartsOption {
  const total = data.reduce((s, d) => s + d.value, 0);
  return {
    animation: !REDUCED, animationDuration: 500, animationDurationUpdate: 250, animationEasing: 'cubicOut',
    tooltip: { ...tip(), trigger: 'item', formatter: (p: any) => row(p.color, p.name, `${eur(p.value)} · ${pct(p.value / total)}`) },
    title: center ? { text: center, left: 'center', top: 'center', textStyle: { color: INK.text, fontSize: 18, fontWeight: 600, fontFamily: getComputedStyle(document.documentElement).getPropertyValue('--font') || 'sans-serif' } } : undefined,
    series: [{ type: 'pie', radius: ['62%', '88%'], padAngle: 1.5, itemStyle: { borderRadius: 4 }, label: { show: false }, emphasis: { scaleSize: 4 }, data: data.map(d => ({ name: d.name, value: d.value, itemStyle: { color: d.color } })) }],
  };
}

export const Legend = ({ items }: { items: { name: string; color: string; value?: string }[] }) => (
  <div className="legend">
    {items.map(i => <span key={i.name}><i style={{ background: i.color }} />{i.name}{i.value && <b>{i.value}</b>}</span>)}
  </div>
);

/** In the cockpit layout a card with a plain title carries a tinted glyph, picked from the title unless `icon` names one. */
export const Card = ({ title, action, children, className = '', icon, tint }: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string; icon?: GlyphName; tint?: Tint }) => {
  const auto = isCockpit() && (icon || typeof title === 'string') ? (icon ? [icon, tint ?? 'blue'] as const : glyphFor(title as string)) : null;
  return (
    <section className={'card ' + className}>
      {(title || action) && <header><h2>{auto && <span className={'card-icon tint-' + (tint ?? auto[1])}><Glyph name={auto[0]} /></span>}{title}</h2><div className="card-action">{action}</div></header>}
      {children}
    </section>
  );
};

export const Tabs = <T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: readonly T[] | { id: T; label: ReactNode }[] }) => (
  <div className="tabs" role="tablist">
    {(options as any[]).map(o => {
      const id = typeof o === 'string' ? o : o.id, label = typeof o === 'string' ? o : o.label;
      return <button key={id} type="button" role="tab" aria-selected={id === value} className={id === value ? 'on' : ''} onClick={() => onChange(id)}>{label}</button>;
    })}
  </div>
);

export const Delta = ({ value, percent, both }: { value?: number; percent?: number; both?: boolean }) => {
  const v = value ?? percent ?? 0;
  return <span className={'num ' + tone(v)}>{arrow(v)}{value !== undefined ? signed(value) : signedPct(percent!)}{both && percent !== undefined && value !== undefined ? ` (${signedPct(percent)})` : ''}</span>;
};

export const Stat = ({ label, value, sub, big }: { label: string; value: ReactNode; sub?: ReactNode; big?: boolean }) => (
  <div className={'stat' + (big ? ' big' : '')}><span className="stat-label">{label}</span><span className="stat-value num">{value}</span>{sub && <span className="stat-sub">{sub}</span>}</div>
);

const noLogo = new Set<string>();

/** Logo from our own proxy, initials on a tinted tile when there is none. */
export function Avatar({ name, isin }: { name: string; isin: string }) {
  const [failed, setFailed] = useState(() => noLogo.has(isin));
  const [attempt, setAttempt] = useState(0);
  let h = 0;
  for (let i = 0; i < isin.length; i++) h = (h * 31 + isin.charCodeAt(i)) >>> 0;
  const letters = name.replace(/[^A-Za-zÄÖÜ0-9 ]/g, '').split(' ').filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();
  if (!failed && /^[A-Z0-9-]{3,20}$/.test(isin))
    return (
      <span className="avatar logo">
        <img src={`/api/logo/${isin}?v=2${attempt ? '&r=' + attempt : ''}`} alt="" loading="lazy" referrerPolicy="no-referrer"
          onError={() => {
            // One retry covers a busy logo service, after that the initials stay for this visit.
            // Until then the initials show, never the browser's broken image icon.
            setFailed(true);
            if (attempt > 0) { noLogo.add(isin); return; }
            setTimeout(() => {
              const probe = new Image();
              probe.onload = () => { setAttempt(1); setFailed(false); };
              probe.onerror = () => noLogo.add(isin);
              probe.src = `/api/logo/${isin}?v=2&r=1`;
            }, 2500);
          }} />
      </span>
    );
  return <span className="avatar" style={{ background: `hsl(${h % 360} 28% 30%)` }}>{letters || '?'}</span>;
}

export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  // Rendered at the document root so no ancestor stacking context can cover it.
  return createPortal(
    <div className="modal-backdrop" onMouseDown={e => e.target === e.currentTarget && onClose()}>
      <div className={'modal' + (wide ? ' wide' : '')} role="dialog" aria-label={title}>
        <header><h2>{title}</h2><button className="icon-btn" onClick={onClose} aria-label={t('Schließen')}>✕</button></header>
        {children}
      </div>
    </div>,
    document.body,
  );
}

/** Instrument search by name, WKN or ISIN. */
export function InstrumentSearch({ onPick, placeholder = t('Name, WKN oder ISIN') }: { onPick: (hit: SearchHit) => void; placeholder?: string }) {
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (q.trim().length < 2) { setHits([]); return; }
    let live = true;
    const t = setTimeout(() => api<SearchHit[]>('/search?q=' + encodeURIComponent(q.trim())).then(r => live && (setHits(r), setOpen(true))).catch(() => {}), 250);
    return () => { live = false; clearTimeout(t); };
  }, [q]);
  return (
    <div className="search">
      <input value={q} onChange={e => setQ(e.target.value)} placeholder={placeholder} onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)} />
      {open && hits.length > 0 && (
        <ul className="search-results">
          {hits.map(h => <li key={h.isin} onMouseDown={() => { onPick(h); setQ(''); setHits([]); }}><span>{h.name}</span><small>{h.type} · {h.isin}</small></li>)}
        </ul>
      )}
    </div>
  );
}

export interface Column<T> { key: string; label: string; value: (row: T) => number | string; render?: (row: T) => ReactNode; align?: 'left' | 'right'; hideSm?: boolean; hideMd?: boolean }

export function DataTable<T>({ rows, columns, rowKey, onRow, initialSort, initialDir = -1, empty = t('Keine Einträge') }: { rows: T[]; columns: Column<T>[]; rowKey: (r: T) => string; onRow?: (r: T) => void; initialSort?: string; initialDir?: 1 | -1; empty?: string }) {
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 } | null>(initialSort ? { key: initialSort, dir: initialDir } : null);
  const col = columns.find(c => c.key === sort?.key);
  const sorted = col ? [...rows].sort((a, b) => {
    const x = col.value(a), y = col.value(b);
    return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), lang)) * sort!.dir;
  }) : rows;
  if (!rows.length) return <p className="empty">{empty}</p>;
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>{columns.map(c => (
            <th key={c.key} className={(c.align === 'left' ? 'left' : '') + (c.hideSm ? ' hide-sm' : '') + (c.hideMd ? ' hide-md' : '')} aria-sort={sort?.key === c.key ? (sort.dir > 0 ? 'ascending' : 'descending') : undefined}>
              <button onClick={() => setSort(s => ({ key: c.key, dir: s?.key === c.key ? (-s.dir as 1 | -1) : c.align === 'left' ? 1 : -1 }))}>{c.label}{sort?.key === c.key ? (sort.dir > 0 ? ' ↑' : ' ↓') : ''}</button>
            </th>
          ))}</tr>
        </thead>
        <tbody>
          {sorted.map(r => (
            <tr key={rowKey(r)} onClick={onRow ? () => onRow(r) : undefined} className={onRow ? 'clickable' : ''}>
              {columns.map(c => <td key={c.key} className={(c.align === 'left' ? 'left' : 'num') + (c.hideSm ? ' hide-sm' : '') + (c.hideMd ? ' hide-md' : '')}>{c.render ? c.render(r) : c.value(r)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export const go = (path: string) => { location.hash = path; };

/** Icon of a portfolio or bank account: the chosen one, else the brand its name mentions, else a neutral glyph. */
export function BrandIcon({ icon, name, fallback = 'folder' }: { icon?: string; name: string; fallback?: GlyphName }) {
  const [failed, setFailed] = useState(false);
  const brand = icon?.startsWith('brand:') ? icon.slice(6) : icon ? null : brandOf(name);
  const glyph = icon?.startsWith('glyph:') && icon.slice(6) in ICON_GLYPHS ? (icon.slice(6) as GlyphName) : fallback;
  if (brand && isBrand(brand) && !failed) return <img className="brand-icon" src={`/api/brand/${brand}`} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} />;
  return <span className="brand-icon plain" aria-hidden><Glyph name={glyph} /></span>;
}

/** Neutral icons offered next to the brands. */
export const ICON_GLYPHS: Partial<Record<GlyphName, string>> = { folder: t('Ordner'), wallet: t('Geldbörse'), trend: t('Kurs'), pie: t('Anteile'), coin: t('Münze'), star: t('Stern'), flag: t('Flagge'), tag: t('Etikett'), bars: t('Balken'), calendar: t('Kalender') };

/** Lets the owner pick the icon of a portfolio. `undefined` means "follow the name". */
export function IconPicker({ name, value, onPick, onClose }: { name: string; value?: string; onPick: (icon: string | undefined) => void; onClose: () => void }) {
  const option = (icon: string | undefined, label: string) => (
    <button key={icon ?? 'auto'} type="button" className={'icon-option' + (value === icon ? ' on' : '')} onClick={() => onPick(icon)}>
      <BrandIcon icon={icon} name={icon ? '' : name} /><span>{label}</span>
    </button>
  );
  return (
    <Modal title={t('Icon wählen')} onClose={onClose}>
      <div className="icon-grid">{option(undefined, t('Automatisch'))}</div>
      <h3 className="icon-head">{t('Banken und Broker')}</h3>
      <div className="icon-grid">{(Object.keys(BRANDS) as BrandKey[]).map(k => option('brand:' + k, BRANDS[k].name))}</div>
      <h3 className="icon-head">{t('Symbole')}</h3>
      <div className="icon-grid">{(Object.keys(ICON_GLYPHS) as GlyphName[]).map(g => option('glyph:' + g, ICON_GLYPHS[g]!))}</div>
    </Modal>
  );
}
