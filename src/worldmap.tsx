import { useEffect, useMemo, useRef, useState } from 'react';
import { eur0, isoOf, OTHER, pct, SERIES } from './format';
import { Legend } from './ui';
import { t as tr, td } from './i18n';
import { CENTER, LAND_ROWS } from '../shared/geo';

const STEP = 2, TOP = 82, W = 360, H = LAND_ROWS.length * STEP;
const LAND = LAND_ROWS.map((row, r) => {
  let d = '';
  for (let i = 0; i < row.length; i++) {
    const n = parseInt(row[i], 16);
    for (let b = 0; b < 4; b++) if (n & (8 >> b)) d += `M${(i * 4 + b) * STEP + 1} ${r * STEP + 1}h0`;
  }
  return d;
}).join('');

const AREAS = [
  { name: tr('Nordamerika'), color: SERIES[0], iso: 'US CA BM KY' },
  { name: tr('Europa'), color: SERIES[1], iso: 'DE GB FR CH NL IT ES SE DK NO FI BE AT IE PT PL GR HU CZ LU BG RO IS LI CY MT JE RU TR' },
  { name: tr('Asien und Pazifik'), color: SERIES[2], iso: 'JP CN TW IN KR SG HK MO AU NZ ID TH MY PH VN PK KZ' },
  { name: tr('Übrige Welt'), color: SERIES[3], iso: '' },
];
const areaOf = (iso: string) => AREAS.find(a => a.iso.split(' ').includes(iso)) ?? AREAS[3];

interface Spot { key: string; value: number; x: number; y: number; r: number; color: string }
interface Box { x: number; y: number; w: number; h: number }
const PILL = 24;

let ruler: CanvasRenderingContext2D | null | undefined;
function textWidth(text: string, weight: number): number {
  if (ruler === undefined) ruler = document.createElement('canvas').getContext('2d');
  if (!ruler) return text.length * 7;
  ruler.font = `${weight} 12px ${getComputedStyle(document.body).fontFamily}`;
  return ruler.measureText(text).width;
}
const pillWidth = (s: Spot, extra = '') => Math.ceil(8 + 8 + 6 + textWidth(td(s.key), 400) + 6 + textWidth(eur0(s.value) + extra, 600) + 10 + 4);

const hits = (a: Box, b: Box, pad = 4) => a.x < b.x + b.w + pad && b.x < a.x + a.w + pad && a.y < b.y + b.h + pad && b.y < a.y + a.h + pad;
function covers(box: Box, s: Spot): boolean {
  const dx = s.x - Math.max(box.x, Math.min(s.x, box.x + box.w)), dy = s.y - Math.max(box.y, Math.min(s.y, box.y + box.h));
  return dx * dx + dy * dy < s.r * s.r;
}

/** Best free place for a label next to its bubble: inside the map, clear of other labels, covering as little as possible. */
function placeLabel(s: Spot, lw: number, spots: Spot[], taken: Box[], w: number, h: number): Box | null {
  let best: Box | null = null, bestCost = Infinity;
  // Farther rings are joined to the bubble by a thin line and only win when the near ring would cover something.
  [6, 22, 40].forEach((g, ring) => {
    const d = s.r * 0.71;
    const tries: [number, number][] = [
      [s.x + s.r + g, s.y - PILL / 2], [s.x - lw / 2, s.y - s.r - g - PILL], [s.x - s.r - g - lw, s.y - PILL / 2], [s.x - lw / 2, s.y + s.r + g],
      [s.x + d + g, s.y - d - g - PILL], [s.x + d + g, s.y + d + g], [s.x - d - g - lw, s.y - d - g - PILL], [s.x - d - g - lw, s.y + d + g],
    ];
    tries.forEach(([x, y], n) => {
      const box = { x, y, w: lw, h: PILL };
      if (x < 0 || y < 0 || x + lw > w || y + PILL > h || taken.some(t => hits(box, t))) return;
      const cost = spots.reduce((t, o) => t + (o !== s && covers(box, o) ? o.r + 4 : 0), n * 0.5 + ring * 3);
      if (cost < bestCost) { best = box; bestCost = cost; }
    });
  });
  return best;
}

/** Line from the edge of a bubble to its label, null when the label sits right next to it. */
function leader(s: Spot, b: Box): [number, number, number, number] | null {
  const px = Math.max(b.x, Math.min(s.x, b.x + b.w)), py = Math.max(b.y, Math.min(s.y, b.y + b.h));
  const dist = Math.hypot(px - s.x, py - s.y);
  if (dist < s.r + 10) return null;
  return [s.x + ((px - s.x) / dist) * (s.r + 2), s.y + ((py - s.y) / dist) * (s.r + 2), px, py];
}

/** Dotted world map with one bubble per country, sized by value. Groups without a place are listed below. */
export function WorldMap({ items, total }: { items: { key: string; value: number }[]; total: number }) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  const [hot, setHot] = useState<string>();
  useEffect(() => {
    const el = box.current!;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    setW(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  const k = w / W, h = H * k;

  const { spots, rest, areas } = useMemo(() => {
    const placed = items.filter(i => i.value > 0 && CENTER[isoOf(i.key) ?? '']);
    const max = placed[0]?.value ?? 1, rMax = Math.max(14, Math.min(44, w * 0.045));
    const sums = new Map<string, number>();
    const spots: Spot[] = placed.map(i => {
      const iso = isoOf(i.key)!, [lat, lon] = CENTER[iso], area = areaOf(iso);
      sums.set(area.name, (sums.get(area.name) ?? 0) + i.value);
      return { key: i.key, value: i.value, x: (lon + 180) * k, y: (TOP - lat) * k, r: Math.max(3, Math.sqrt(i.value / max) * rMax), color: area.color };
    });
    return { spots, rest: items.filter(i => i.value > 0 && !placed.includes(i)), areas: AREAS.filter(a => sums.has(a.name)).map(a => ({ name: a.name, color: a.color, value: pct(total ? sums.get(a.name)! / total : 0) })) };
  }, [items, total, w, k]);

  const labels = useMemo(() => {
    if (!w) return [];
    const out: { spot: Spot; box: Box }[] = [];
    // A phone-sized map has no room for fixed labels; a tap on a bubble shows its label instead.
    for (const s of spots.slice(0, w < 560 ? 0 : 5)) {
      const b = placeLabel(s, pillWidth(s), spots, out.map(o => o.box), w, h);
      if (b) out.push({ spot: s, box: b });
    }
    return out;
  }, [spots, w, h]);
  const hotSpot = spots.find(s => s.key === hot);
  const hotExtra = hotSpot ? ' · ' + pct(total ? hotSpot.value / total : 0) : '';
  const hotBox = useMemo(() => {
    if (!hotSpot || !w) return null;
    const lw = pillWidth(hotSpot, hotExtra), others = labels.filter(l => l.spot !== hotSpot).map(l => l.box);
    return placeLabel(hotSpot, lw, spots, others, w, h) ?? placeLabel(hotSpot, lw, spots, [], w, h) ?? { x: Math.max(0, Math.min(w - lw, hotSpot.x - lw / 2)), y: Math.max(0, hotSpot.y - hotSpot.r - 6 - PILL), w: lw, h: PILL };
  }, [hotSpot, hotExtra, labels, spots, w, h]);

  return (
    <>
      <div className="worldmap" ref={box} onPointerLeave={() => setHot(undefined)}>
        {w > 0 && (
          <svg viewBox={`0 0 ${w} ${h}`} role="img" aria-label={tr('Weltkarte der Verteilung nach Ländern: {list}', { list: spots.slice(0, 5).map(s => `${td(s.key)} ${eur0(s.value)}`).join(', ') })} onClick={() => setHot(undefined)}>
            <path className="land" d={LAND} transform={`scale(${k})`} strokeWidth={0.86} />
            {spots.map(s => (
              <g key={s.key} onPointerEnter={() => setHot(s.key)} onClick={e => { e.stopPropagation(); setHot(s.key); }}>
                <circle className={'spot' + (hot === s.key ? ' on' : '')} cx={s.x} cy={s.y} r={s.r} fill={s.color} />
                <circle cx={s.x} cy={s.y} r={s.r + 5} fill="transparent" />
              </g>
            ))}
            {labels.filter(l => l.spot.key !== hot).map(l => { const ln = leader(l.spot, l.box); return ln && <line key={l.spot.key} className="lead" x1={ln[0]} y1={ln[1]} x2={ln[2]} y2={ln[3]} />; })}
          </svg>
        )}
        {labels.filter(l => l.spot.key !== hot).map(l => <Pill key={l.spot.key} spot={l.spot} box={l.box} />)}
        {hotSpot && hotBox && <Pill spot={hotSpot} box={hotBox} extra={hotExtra} on />}
      </div>
      <Legend items={areas} />
      {rest.length > 0 && <p className="chart-note">{tr('Ohne festen Ort auf der Karte: {list}', { list: rest.slice(0, 6).map(r => `${td(r.key)} ${eur0(r.value)}`).join(', ') })}{rest.length > 6 ? ' ' + tr('und {n} weitere', { n: rest.length - 6 }) : ''}.</p>}
    </>
  );
}

const Pill = ({ spot, box, extra = '', on }: { spot: Spot; box: Box; extra?: string; on?: boolean }) => (
  <div className={'map-pill' + (on ? ' on' : '')} style={{ left: box.x, top: box.y }}><i style={{ background: spot.color }} />{td(spot.key)}<b>{eur0(spot.value)}{extra}</b></div>
);
