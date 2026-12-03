import { useEffect, useMemo, useRef, useState } from 'react';
import { eur0, isoOf, OTHER, pct, SERIES } from './format';
import { Legend } from './ui';
import { t as tr, td } from './i18n';

// Land mask on a 2 degree grid, one hex string per row from 82° north to 56° south (generated from Natural Earth 1:110m).
const LAND_ROWS = ["000000000017ff3fffffe000000000000040000000000", "00000000061df0ffffff0000f8000000003c000000000", "000000030027c3ffffff8000200000000006000000000", "0000000038afc007ffff00000000030007ffc001d8000", "0000000e88b7b003fffe000000000c003ffffec000000", "80180009fc33fc00fffa00000300041dffffffffffffe", "00ffffffffffffffffffffffe00fff120000000000020", "1fffffffffffffffffffffff800140020000000000000", "cfffffffffffffffffffffff061400000000000000000", "00fffffffff8034078000003e7fffffffffffffffffff", "01fdffffffe01e0038000007e7ffffffffffffffff2f0", "007807ffffe01e4000000007e3ffffffffffffff82200", "001001fffff80fe000000182c7fffffffffffffe00f00", "0080007fffff9ff8000003820ffffffffffffffc00e00", "0000007fffff9ffc000006cfffffffffffffffffc0800", "0000003ffffffffc000000dfffffffffffffffff40000", "00000017ffffff460000007fffffffffffffffff40000", "0000000fffffffc10000007ffffffffffffffffe40000", "0000000fffffff600000007f7f97cffffffffffc00000", "0000000ffffffe00000007f19f03cffffffffff8c0000", "0000000ffffffc00000003c26f7fe7ffffffffe080000", "0000000ffffff000000007c02dffe7fffffff84080000", "00000007fffff0000000018740ffe7fffffffe6300000", "00000003fffff000000001fe022ffffffffffc4f00000", "00000001ffffc000000003ff000ffffffffffc1800000", "00000000ffff8000000007ffef7ffffffffffe0000000", "000000003fc04000000007ffffffdffffffffe0000000", "000000005f80400000001fffffefe7fffffffc0000000", "000000002f80000000001fffffe7f41ffffffc0000000", "000000000780c00000003ffffff7ff07fffff20000000", "000000000786100000007ffffffbfe07fcff000000000", "0000000003cc020000003ffffff9fe03f07e800000000", "0000000000fc000000003ffffff9f801e07f020000000", "00000000000f000000007ffffffde001c01f020000000", "000000000003000000003ffffffe8001c01f820000000", "0000000000010f0000003fffffff3000c013008000000", "000000000000aff000001fffffffe000a012000000000", "0000000000001ff800000fffffffe0002000008000000", "0000000000001fff00000687ffffc000002c180000000", "0000000000001fff80000001ffff80000014380000000", "0000000000003fff80000001ffff000000187a0000000", "0000000000003fffe0000003fffe0000000c781800000", "0000000000003ffffc000001fffc00000006762b80000", "0000000000007fffff000000fffc000000020101e0000", "0000000000003fffff800000fffc00000001c001f0800", "0000000000001fffff000000fffc000000000880d0200", "0000000000001ffffe0000007ffc00000000000000000", "0000000000000ffffe000000fffc20000000001c40000", "0000000000000ffffe000000fffc2000000000fc60040", "00000000000003fffc000000fff8e000000001fe60000", "00000000000001fffc000000fff0e000000001ffe0000", "00000000000001fffc0000007ff0c00000000ffff8080", "00000000000001fff00000007ff0c00000001ffff8000", "00000000000001ffc00000007fe0800000001ffffc000", "00000000000001ffc00000003fc0000000001ffffe000", "00000000000003ff800000003fc0000000001ffffe000", "00000000000003ff800000001f80000000000ffffe000", "00000000000003ff000000001f00000000000f07fc000", "00000000000003f8000000000000000000000801f8008", "00000000000007fc000000000000000000000000f8004", "00000000000007e000000000000000000000000000006", "00000000000007a00000000000000000000000003000c", "00000000000003c000000000000000000000000010018", "000000000000078000000000000000000000000000030", "000000000000078000000000000000000000000000000", "0000000000000f0000000000000000080000000000000", "0000000000000e0000000000000000000000000000000", "000000000000070000000000000000000000000000000", "000000000000030000000000000000000000000000000"];
const STEP = 2, TOP = 82, W = 360, H = LAND_ROWS.length * STEP;
const LAND = LAND_ROWS.map((row, r) => {
  let d = '';
  for (let i = 0; i < row.length; i++) {
    const n = parseInt(row[i], 16);
    for (let b = 0; b < 4; b++) if (n & (8 >> b)) d += `M${(i * 4 + b) * STEP + 1} ${r * STEP + 1}h0`;
  }
  return d;
}).join('');

/** Rough centre of a country as [latitude, longitude]. */
const CENTER: Record<string, [number, number]> = {
  US: [39, -98], CA: [56, -106], MX: [23.5, -102], BM: [32.3, -64.8], KY: [19.3, -81.3], PA: [8.5, -80], CW: [12.2, -69], BR: [-10, -53], CL: [-33, -71], CO: [4, -73], PE: [-10, -75.5], AR: [-35, -65],
  DE: [51, 10], GB: [54, -2], FR: [46.5, 2.5], CH: [46.8, 8.2], NL: [52.2, 5.5], IT: [42.8, 12.5], ES: [40, -3.7], SE: [62, 15], DK: [56, 9.5], NO: [61, 9], FI: [64, 26], BE: [50.6, 4.6], AT: [47.5, 14.5],
  IE: [53.2, -8], PT: [39.5, -8], PL: [52, 19.5], GR: [39, 22], HU: [47, 19.5], CZ: [49.8, 15.5], LU: [49.8, 6.1], BG: [42.7, 25.3], RO: [46, 25], IS: [65, -18.5], LI: [47.15, 9.55], CY: [35, 33], MT: [35.9, 14.4],
  JE: [49.2, -2.1], RU: [60, 90], TR: [39, 35], JP: [36, 138], CN: [35, 104], TW: [23.7, 121], IN: [22, 79], KR: [36.5, 128], SG: [1.35, 103.8], HK: [22.3, 114.2], MO: [22.15, 113.55], AU: [-25, 134], NZ: [-42, 173],
  ID: [-2, 118], TH: [15.5, 101], MY: [4, 102], PH: [12.5, 122.5], VN: [16, 107.5], PK: [30, 69.5], KZ: [48, 67], SA: [24, 45], AE: [24, 54], QA: [25.3, 51.2], KW: [29.3, 47.6], IL: [31.5, 35],
  ZA: [-29, 25], EG: [26.5, 30], NG: [9.5, 8], MA: [32, -6.5], LR: [6.5, -9.5],
};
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
