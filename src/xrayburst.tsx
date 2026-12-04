import { useEffect, useMemo, useRef, useState } from 'react';
import type { Xray } from '../shared/calc';
import { eur, pct } from './format';
import { Avatar } from './ui';
import { t } from './i18n.ts';
import { context, css, dice, DOT_PALETTE, fit, POINT_FRAGMENT, program, REDUCED, themeRgb } from './gl';

export interface BurstFund { name: string; isin: string; value: number }

interface Source { id: number; name: string; isin?: string; symbol?: 'more' | 'direct'; value: number; color: [number, number, number]; x: number; y: number; side: number; delay: number }
interface Bubble { id: number; name: string; isin?: string; value: number; note: string; x: number; y: number; radius: number; from: Set<number> }
interface Scene { width: number; height: number; sources: Source[]; bubbles: Bubble[]; particles: Float32Array; duration: number }
type Focus = { kind: 'source' | 'bubble'; id: number } | null;

const HEIGHT = 380;
/** start, target, colour, [delay, duration, seed, diameter], [source, bubble] */
const STRIDE = 14;

/** Largest first, each circle as close to the middle as it fits. Returns fewer circles when the field is full. */
function pack(radii: number[], field: { x: number; y: number; w: number; h: number }): [number, number, number][] {
  const out: [number, number, number][] = [];
  const mx = field.x + field.w / 2, my = field.y + field.h / 2, gap = 5;
  // The field is wider than tall, so sideways counts for less.
  const flat = Math.min(0.72, Math.max(0.3, field.h / field.w));
  for (const r of radii) {
    let best: [number, number] | null = null, bestScore = Infinity;
    for (let d = 0; d < Math.max(field.w, field.h); d += 3) {
      const steps = d === 0 ? 1 : Math.max(12, Math.floor(d * 0.5));
      for (let k = 0; k < steps; k++) {
        const a = (k / steps) * 2 * Math.PI, cx = mx + Math.cos(a) * d, cy = my + Math.sin(a) * d;
        if (cx - r < field.x || cx + r > field.x + field.w || cy - r < field.y || cy + r > field.y + field.h) continue;
        if (out.some(o => Math.hypot(o[0] - cx, o[1] - cy) < o[2] + r + gap)) continue;
        const score = Math.hypot((cx - mx) * flat, cy - my);
        if (score < bestScore) { bestScore = score; best = [cx, cy]; }
      }
      if (best && d > bestScore / flat + 4) break;
    }
    if (!best) return out;
    out.push([best[0], best[1], r]);
  }
  return out;
}

function build(x: Xray, funds: BurstFund[], width: number): Scene {
  const scene: Scene = { width, height: HEIGHT, sources: [], bubbles: [], particles: new Float32Array(0), duration: 0 };
  if (!funds.length || x.total <= 0 || width <= 0) return scene;

  // Sources: the largest funds in colour, the rest of the funds in grey, direct holdings in the text colour.
  const shown = funds.length > 7 ? 6 : funds.length;
  const index = new Map(funds.map((f, i) => [f.name, Math.min(i, shown)]));
  const list: Source[] = funds.slice(0, shown).map((f, i) => ({ id: i, name: f.name, isin: f.isin, value: f.value, color: DOT_PALETTE[i], x: 0, y: 18, side: 0, delay: 0 }));
  if (funds.length > shown) list.push({ id: shown, name: t('Weitere Fonds'), symbol: 'more', value: funds.slice(shown).reduce((s, f) => s + f.value, 0), color: themeRgb('--muted', 0x8a909c), x: 0, y: 18, side: 0, delay: 0 });
  const directValue = Math.max(x.total - x.fundValue, 0), directId = list.length;
  if (directValue > 0.5) list.push({ id: directId, name: t('Direkt gehalten'), symbol: 'direct', value: directValue, color: themeRgb('--soft', 0xaeb8c6), x: 0, y: 18, side: 0, delay: 0 });
  const side = Math.min(40, (width - 32 - (list.length - 1) * 10) / list.length), row = list.length * side + (list.length - 1) * 10;
  list.forEach((s, i) => { s.side = side; s.x = (width - row) / 2 + i * (side + 10); s.delay = 0.45 + i * 0.2; });
  scene.sources = list;

  // Bubbles: the largest single stocks, packed around the middle of the field below the tiles.
  const field = { x: 10, y: 18 + side + 16, w: width - 20, h: HEIGHT - (18 + side + 16) - 8 };
  const top = x.positions.filter(p => !p.rest && p.total > 0).slice(0, width > 720 ? 24 : 14);
  const sum = top.reduce((s, p) => s + p.total, 0);
  if (sum <= 0) return scene;
  let unit = Math.sqrt((0.44 * field.w * field.h) / (Math.PI * sum));
  let placed: [number, number, number][] = [];
  for (let k = 0; k < 40; k++) {
    placed = pack(top.map(p => Math.sqrt(p.total) * unit), field);
    if (placed.length === top.length) break;
    unit *= 0.94;
  }
  const bubbles: Bubble[] = placed.map(([bx, by, r], i) => {
    const p = top[i], count = p.via.length, inFunds = count === 1 ? t('in 1 Fonds') : t('in {n} Fonds', { n: count });
    return { id: i, name: p.name, isin: p.key.startsWith('NAME-') ? undefined : p.key, value: p.total, note: count === 0 ? t('direkt gehalten') : p.direct > 0 ? t('direkt und {funds}', { funds: inFunds }) : inFunds, x: bx, y: by, radius: r, from: new Set<number>() };
  });
  scene.bubbles = bubbles;

  // Every dot stands for the same amount, so the bubbles come out equally dense.
  const area = bubbles.reduce((s, b) => s + Math.PI * b.radius * b.radius, 0);
  const count = Math.min(70_000, Math.max(4_000, (0.34 * area) / Math.max(sum / x.total, 0.02)));
  const per = x.total / count, rnd = dice(42);
  const left = list.map(s => s.value);
  const fine: number[] = [], solid: number[] = [];
  const add = (into: number[], s: number, bubble: number, tx: number, ty: number, alpha: number, diameter: number) => {
    const src = list[s];
    into.push(src.x + rnd() * src.side, src.y + rnd() * src.side, tx, ty, ...src.color, alpha, src.delay + rnd() * 0.75, 1.15 + rnd() * 0.55, rnd(), diameter, s, bubble);
  };
  bubbles.forEach((b, i) => {
    const p = top[i], parts: [number, number][] = [];
    for (const v of p.via) { const s = index.get(v.fund); if (s !== undefined) parts.push([s, v.value]); }
    if (p.direct > 0 && directId < list.length) parts.push([directId, p.direct]);
    b.from = new Set(parts.map(q => q[0]));
    // One wedge per source, so the ring around the logo reads like the mix behind the stock.
    const whole = Math.max(parts.reduce((s, q) => s + q[1], 0), 0.01);
    const inner = b.radius >= 15 ? (Math.min(b.radius * 0.9, 40) / 2 + 3) / b.radius : 0;
    let angle = -Math.PI / 2;
    for (const [s, value] of parts.sort((m, n) => m[0] - n[0])) {
      const span = (value / whole) * 2 * Math.PI;
      left[s] -= value;
      for (let k = Math.round(value / per); k > 0; k--) {
        const a = angle + rnd() * span, d = b.radius * Math.sqrt(inner * inner + (1 - inner * inner) * rnd());
        add(solid, s, i, b.x + Math.cos(a) * d, b.y + Math.sin(a) * d, 0.92, 2.1);
      }
      angle += span;
    }
  });
  // What is left of every source spreads as fine dots between the bubbles.
  left.forEach((value, s) => {
    for (let k = Math.round(Math.max(value, 0) / per); k > 0; k--) {
      let sx = 0, sy = 0;
      for (let tries = 0; tries < 10; tries++) {
        // Thick in the middle and thinning out towards the edges, so the cloud has no border.
        const gx = (rnd() + rnd() + rnd() + rnd() - 2) * 0.58, gy = (rnd() + rnd() + rnd() + rnd() - 2) * 0.58;
        sx = field.x + field.w / 2 + (gx * field.w) / 2; sy = field.y + field.h / 2 + (gy * field.h) / 2;
        if (sx < field.x - 6 || sx > field.x + field.w + 6 || sy < field.y - 4 || sy > field.y + field.h + 4) continue;
        if (!bubbles.some(b => Math.hypot(b.x - sx, b.y - sy) < b.radius + 3)) break;
      }
      add(fine, s, -1, sx, sy, 0.24, 1.3);
    }
  });
  scene.particles = new Float32Array(fine.concat(solid));
  scene.duration = list[list.length - 1].delay + 0.75 + 1.7;
  return scene;
}

const VERTEX = `#version 300 es
// One dot of the burst. The whole flight is computed here from the clock, the page only fills the buffer once.
layout(location = 0) in vec4 aPath;     // start, target
layout(location = 1) in vec4 aColor;
layout(location = 2) in vec4 aMisc;     // delay, duration, seed, diameter in CSS pixels
layout(location = 3) in vec2 aIds;      // source index, bubble index (-1 for the fine dots)
uniform vec2 uSize;
uniform float uTime;
uniform float uScale;
uniform vec3 uFocus;                    // kind (0 none, 1 source, 2 bubble), id, amount
out vec4 vColor;
void main() {
  float t = clamp((uTime - aMisc.x) / aMisc.y, 0.0, 1.0);
  float e = t < 0.5 ? 4.0 * t * t * t : 1.0 - pow(-2.0 * t + 2.0, 3.0) / 2.0;
  float seed = aMisc.z;
  float angle = seed * 6.2831853;
  float flight = sin(3.14159265 * e);
  vec2 path = aPath.zw - aPath.xy;
  vec2 side = normalize(vec2(-path.y, path.x) + 1e-4);
  // The tile bursts first, then every dot swings out to one side on its way down.
  vec2 burst = vec2(cos(angle * 7.0), sin(angle * 7.0)) * (8.0 + 22.0 * fract(seed * 13.7));
  float spread = 1.0 - pow(1.0 - min(t / 0.22, 1.0), 3.0);
  vec2 pos = aPath.xy + burst * spread * (1.0 - e) + path * e;
  pos += side * (fract(seed * 5.3) - 0.5) * 110.0 * flight;
  pos += vec2(sin(uTime * 2.3 + angle * 3.0), cos(uTime * 1.9 + angle * 5.0)) * 4.0 * flight;
  float alpha = mix(aColor.a, 1.0, flight) * smoothstep(0.0, 0.03, t);
  if (uFocus.x > 0.5) {
    bool hit = uFocus.x < 1.5 ? abs(aIds.x - uFocus.y) < 0.5 : abs(aIds.y - uFocus.y) < 0.5;
    alpha = mix(alpha, hit ? max(alpha, 0.9) : alpha * 0.1, uFocus.z);
  }
  gl_Position = vec4(pos.x / uSize.x * 2.0 - 1.0, 1.0 - pos.y / uSize.y * 2.0, 0.0, 1.0);
  gl_PointSize = aMisc.w * (1.0 + 0.7 * flight) * uScale;
  vColor = vec4(aColor.rgb * alpha, alpha);
}`;

/** The funds break apart into dots that fly to the single stocks they hold. Each dot is the same share of the portfolio. */
export function XrayBurst({ xray: x, funds }: { xray: Xray; funds: BurstFund[] }) {
  const box = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null);
  const [width, setWidth] = useState(0);
  const [run, setRun] = useState(0);
  const [broken, setBroken] = useState(0);
  const [settled, setSettled] = useState(false);
  const [focus, setFocus] = useState<Focus>(null);
  const [ok, setOk] = useState(true);
  const scene = useMemo(() => build(x, funds, width), [x, funds, width]);
  // What the frame loop reads: the clock's start, the wanted focus and a way to wake the loop.
  const live = useRef({ started: 0, focus: null as Focus, wake: () => {} });

  useEffect(() => {
    const el = box.current!;
    const watch = new ResizeObserver(() => setWidth(Math.round(el.clientWidth)));
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  // The clock the tiles and logos follow. The dots follow the same clock on the GPU.
  useEffect(() => {
    if (!scene.sources.length) return;
    setFocus(null);
    const now = performance.now() / 1000;
    if (REDUCED) { live.current.started = now - scene.duration - 1; setBroken(scene.sources.length); setSettled(true); live.current.wake(); return; }
    live.current.started = now;
    setBroken(0); setSettled(false);
    const timers = scene.sources.map(s => setTimeout(() => setBroken(s.id + 1), s.delay * 1000));
    timers.push(setTimeout(() => setSettled(true), (scene.duration - 0.5) * 1000));
    live.current.wake();
    return () => timers.forEach(clearTimeout);
  }, [scene, run]);

  useEffect(() => {
    if (!scene.particles.length) return;
    const gl = context(canvas.current!), prog = gl && program(gl, VERTEX, POINT_FRAGMENT);
    if (!gl || !prog) { setOk(false); return; }
    const buffer = gl.createBuffer(), bytes = STRIDE * 4;
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, scene.particles, gl.STATIC_DRAW);
    [[4, 0], [4, 16], [4, 32], [2, 48]].forEach(([n, at], i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, bytes, at); });
    gl.useProgram(prog);
    const u = (name: string) => gl.getUniformLocation(prog, name);
    let frame = 0, last = 0, amount = 0, shown: Focus = null;
    const loop = (ms: number) => {
      frame = 0;
      const now = ms / 1000, dt = Math.min(now - last, 0.1), want = live.current.focus;
      last = now;
      // The dimming eases in and out, and keeps pointing at the last target while it fades.
      const wanted = want ? 1 : 0;
      if (want) { if (shown && (shown.kind !== want.kind || shown.id !== want.id) && amount > 0.01) amount = 0.35; shown = want; }
      amount += (wanted - amount) * Math.min(1, dt * 12);
      if (Math.abs(wanted - amount) < 0.004) amount = wanted;
      const scale = fit(gl, canvas.current!, scene.width, scene.height);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform2f(u('uSize'), scene.width, scene.height);
      gl.uniform1f(u('uTime'), now - live.current.started);
      gl.uniform1f(u('uScale'), scale);
      gl.uniform3f(u('uFocus'), shown ? (shown.kind === 'source' ? 1 : 2) : 0, shown?.id ?? 0, amount);
      gl.drawArrays(gl.POINTS, 0, scene.particles.length / STRIDE);
      // Nothing moves once the dots have landed, so the loop rests until the next change.
      if (now - live.current.started <= scene.duration + 0.3 || amount !== wanted) frame = requestAnimationFrame(loop);
    };
    live.current.wake = () => { if (!frame) frame = requestAnimationFrame(loop); };
    live.current.wake();
    return () => { cancelAnimationFrame(frame); live.current.wake = () => {}; gl.deleteBuffer(buffer); gl.deleteProgram(prog); };
  }, [scene]);

  useEffect(() => { live.current.focus = focus; live.current.wake(); }, [focus]);

  if (!ok) return null;
  const total = Math.max(x.total, 0.01);
  const pick = (kind: 'source' | 'bubble', id: number) => (ev: React.MouseEvent) => { ev.stopPropagation(); setFocus(f => (f?.kind === kind && f.id === id ? null : { kind, id })); };
  const sel = focus && (focus.kind === 'bubble' ? scene.bubbles[focus.id] : scene.sources[focus.id]);
  const named = x.positions.filter(p => !p.rest).length;
  return (
    <section className="card burst">
      <div className="burst-stage" ref={box} style={{ height: HEIGHT }} onClick={() => setFocus(null)}>
        <canvas ref={canvas} />
        {scene.bubbles.map(b => {
          const side = Math.min(b.radius * 0.9, 40), dim = focus !== null && !(focus.kind === 'bubble' && focus.id === b.id);
          return (
            <button key={'b' + b.id} type="button" className="burst-bubble" aria-label={b.name} title={b.name} onClick={pick('bubble', b.id)} style={{ left: b.x - b.radius, top: b.y - b.radius, width: b.radius * 2, height: b.radius * 2 }}>
              {b.radius >= 15 && <span className="burst-logo" style={{ width: side, height: side, opacity: settled ? (dim ? 0.3 : 1) : 0, transform: settled ? 'none' : 'scale(0.7)' }}><Avatar name={b.name} isin={b.isin ?? ''} /></span>}
            </button>
          );
        })}
        {scene.sources.map(s => {
          const gone = broken > s.id && !settled;
          // A picked stock leaves the funds lit that hold it.
          const dim = focus !== null && (focus.kind === 'source' ? focus.id !== s.id : !scene.bubbles[focus.id]?.from.has(s.id));
          return (
            <button key={'s' + s.id} type="button" className="burst-tile" aria-label={s.name} title={s.name} onClick={pick('source', s.id)}
              style={{ left: s.x, top: s.y, width: s.side, height: s.side, borderColor: css(s.color), opacity: gone ? 0 : dim ? 0.35 : 1, transform: gone ? 'scale(0.6)' : 'none' }}>
              {s.symbol === 'more' ? <b>…</b> : s.symbol === 'direct'
                ? <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden><path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm0 2c-4.4 0-8 2-8 4.5V20h16v-1.500C20 16 16.400 14 12 14z" /></svg>
                : <Avatar name={s.name} isin={s.isin ?? ''} />}
            </button>
          );
        })}
      </div>
      <div className="burst-foot">
        <div className="dots-caption">
          {sel && focus ? (
            <><b>{sel.name}</b><small><span className="num">{eur(sel.value)}</span> · {focus.kind === 'bubble' ? pct(sel.value / total) + ' · ' + (sel as Bubble).note : t('{p} des Depots', { p: pct(sel.value / total) })}</small></>
          ) : (
            <><b className="soft">{t('Klick auf einen Fonds oder Titel')}</b><small>{t('Die feinen Punkte sind die übrigen {n} Titel', { n: Math.max(named - scene.bubbles.length, 0) })}</small></>
          )}
        </div>
        <button type="button" className="round-btn small" onClick={() => setRun(n => n + 1)} aria-label={t('Nochmal abspielen')} title={t('Nochmal abspielen')}>
          <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden><path d="M12 5V2L7 6l5 4V7a5 5 0 1 1-5 5H5a7 7 0 1 0 7-7z" /></svg>
        </button>
      </div>
    </section>
  );
}
