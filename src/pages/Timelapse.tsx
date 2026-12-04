import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { timeline, type Timeline } from '../../shared/calc';
import { useStore } from '../store';
import { day, eur0, pct, tone } from '../format';
import { Avatar, Card } from '../ui';
import { t } from '../i18n.ts';
import { context, css, dice, DOT_PALETTE, fit, POINT_FRAGMENT, program, REDUCED } from '../gl';

/** The portfolio over the years: every position is a disc of dots that grows and shrinks, each dot the same amount of money. */
export default function Timelapse() {
  const s = useStore();
  const data = useMemo(() => timeline(s.model), [s.model]);
  if (data.days.length < 2 || !data.holdings.length) return <Card><p className="muted">{t('Noch keine Aktivitäten')}</p></Card>;
  return <Stage key={data.days.length + ':' + data.holdings.map(h => h.isin).join()} data={data} />;
}

const GOLD: [number, number, number] = [0.88, 0.66, 0.18];
/** Seconds the whole history takes. */
const LENGTH = 18;
const MAX_FLIGHTS = 3000;
const LOGO = 36;
const signed0 = (v: number) => (v > 0.5 ? '+' : '') + eur0(v);

interface Node { x: number; y: number; radius: number; hole: number; value: number; placed: boolean }
interface Ticker { kind: number; name: string; amount: number }

/** Keeps the clock, lays the discs out and tells the renderer what flies where. */
class Engine {
  readonly data: Timeline;
  nodes: Node[];
  position = 0;
  playing = false;
  selected: number | null = null;
  ticker: Ticker | null = null;
  /** Called when something the controls show has changed. */
  changed = () => {};

  width = 0;
  height = 0;
  unit = 1;
  spacing = 1.6;
  /** [holding, slot, seed] per dot, rebuilt when the stage changes size. */
  dots = new Float32Array(0);
  dotsVersion = 0;
  /** from, to, colour, [start, duration, seed, kind] per flying dot. */
  flights: number[][] = [];
  private cursor = 0;
  private resume = false;
  private lastTick = 0;
  private random = dice(7);
  private events: { kind: number; holding: number; amount: number }[][];

  constructor(data: Timeline) {
    this.data = data;
    this.nodes = data.holdings.map(() => ({ x: 0, y: 0, radius: 0, hole: 0, value: 0, placed: false }));
    this.events = data.days.map(() => []);
    [data.buys, data.sells, data.dividends].forEach((rows, kind) => {
      for (const r of rows) if (r.length >= 3 && this.events[r[0]] && data.holdings[r[1]]) this.events[r[0]].push({ kind, holding: r[1], amount: r[2] });
    });
  }

  get last() { return Math.max(this.data.days.length - 1, 1); }
  get fraction() { return this.position / this.last; }
  get date() { return this.data.days[Math.min(Math.round(this.position), this.data.days.length - 1)]; }
  get value() { return this.lerp(this.data.value); }
  get invested() { return this.lerp(this.data.invested); }

  private lerp(a: number[]) {
    const i = Math.min(Math.floor(this.position), a.length - 1), j = Math.min(i + 1, a.length - 1);
    return a[i] + (a[j] - a[i]) * (this.position - i);
  }

  /** Sizes the dots so the portfolio at its largest fills a good part of the stage. */
  resize(width: number, height: number, autoplay: boolean) {
    if (width <= 0 || height <= 0 || (width === this.width && height === this.height)) return;
    const first = this.width === 0;
    this.width = width; this.height = height;
    // A larger stage gets more dots, so they stay fine.
    const count = Math.min(24000, Math.max(9000, (width * height) / 18));
    this.unit = Math.max(Math.max(...this.data.value), 1) / count;
    this.spacing = Math.sqrt((0.42 * width * height) / (Math.PI * count));
    const out: number[] = [];
    this.data.holdings.forEach((item, h) => {
      const slots = Math.ceil(Math.max(...item.values) / this.unit);
      for (let j = 0; j < slots; j++) out.push(h, j, this.random());
    });
    this.dots = new Float32Array(out);
    this.dotsVersion++;
    for (const n of this.nodes) n.placed = false;
    this.measure(); this.settle(80);
    if (first && autoplay) this.playing = true;
    this.changed();
  }

  toggle() {
    if (!this.playing && this.fraction >= 1) { this.position = 0; this.cursor = 0; this.ticker = null; this.flights = []; this.measure(); this.settle(60); }
    this.playing = !this.playing;
    this.changed();
  }

  /** Jumps to a share of the history. */
  seek(f: number) {
    this.position = Math.min(Math.max(f, 0), 1) * this.last;
    this.cursor = Math.floor(this.position); this.flights = []; this.ticker = null;
    this.measure(); this.settle(24);
    this.changed();
  }

  scrub(f: number, done: boolean) {
    if (this.playing) { this.resume = true; this.playing = false; }
    this.seek(f);
    if (done) { this.playing = this.resume && f < 1; this.resume = false; this.changed(); }
  }

  pick(x: number, y: number) {
    let hit: number | null = null;
    this.nodes.forEach((n, i) => {
      if (n.radius > 1 && Math.hypot(n.x - x, n.y - y) <= Math.max(n.radius, 16) && (hit === null || n.radius < this.nodes[hit].radius)) hit = i;
    });
    this.selected = hit === this.selected ? null : hit;
    this.changed();
  }

  /** One display frame, `now` in seconds. */
  tick(now: number) {
    const dt = Math.min(now - this.lastTick, 0.05);
    this.lastTick = now;
    if (this.playing) {
      this.position = Math.min(this.position + (dt * this.last) / LENGTH, this.last);
      while (this.cursor < Math.floor(this.position)) { this.cursor++; this.emit(this.cursor, now); }
      if (this.position >= this.last) { this.playing = false; this.changed(); }
    }
    this.measure(); this.settle(6);
    this.flights = this.flights.filter(f => now <= f[8] + f[9]);
  }

  /** Radius of every disc at the current moment. */
  private measure() {
    const days = this.data.days.length, i = Math.min(Math.floor(this.position), days - 1), j = Math.min(i + 1, days - 1), f = this.position - i;
    this.nodes.forEach((n, h) => {
      const v = this.data.holdings[h].values, value = v[i] + (v[j] - v[i]) * f;
      const body = this.spacing * Math.sqrt(Math.max(value / this.unit, 0));
      // Larger discs leave room for the logo in the middle.
      const ramp = Math.min(Math.max((body - 15) / 3, 0), 1);
      const hole = Math.min(20, 10 * ramp * ramp * (3 - 2 * ramp) + Math.max(0, (body - 18) * 0.5));
      n.value = value; n.hole = hole;
      n.radius = value > 0 ? Math.hypot(hole, body) : 0;
      if (value <= 0) n.placed = false;
    });
  }

  /** Pulls the discs to the middle and pushes them apart where they overlap. */
  private settle(rounds: number) {
    const w = this.width, h = this.height;
    if (w <= 0) return;
    const mx = w / 2, my = h / 2, gap = 5, nodes = this.nodes;
    nodes.forEach((n, i) => {
      if (n.radius <= 0 || n.placed) return;
      // A new position comes in from the rim, at an angle of its own.
      const a = i * 2.39996 + 0.6, far = Math.min(w, h) * 0.42;
      n.x = mx + Math.cos(a) * far * Math.max(1, (w / h) * 0.6); n.y = my + Math.sin(a) * far;
      n.placed = true;
    });
    const live = nodes.filter(n => n.radius > 0);
    for (let round = 0; round < rounds; round++) {
      for (const n of live) { n.x += (mx - n.x) * 0.02; n.y += (my - n.y) * 0.02; }
      for (let pass = 0; pass < 3; pass++) {
        for (let p = 0; p < live.length; p++) {
          const a = live[p];
          for (let q = p + 1; q < live.length; q++) {
            const b = live[q];
            let dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
            const need = a.radius + b.radius + gap;
            if (d >= need) continue;
            if (d < 0.01) { dx = Math.cos(p + q); dy = Math.sin(p + q); d = 1; }
            // The smaller disc gives way.
            const wa = b.radius * b.radius, wb = a.radius * a.radius, sum = Math.max(wa + wb, 0.01), push = (need - d) * 0.5;
            a.x -= (dx / d) * push * (wa / sum) * 2; a.y -= (dy / d) * push * (wa / sum) * 2;
            b.x += (dx / d) * push * (wb / sum) * 2; b.y += (dy / d) * push * (wb / sum) * 2;
          }
        }
      }
      for (const n of live) {
        const r = Math.min(n.radius, Math.min(w, h) / 2 - 10);
        n.x = Math.min(Math.max(n.x, r + 10), w - r - 10);
        n.y = Math.min(Math.max(n.y, r + 10), h - r - 10);
      }
    }
  }

  /** What happened in a frame flies across the stage: purchases come in from above, sales leave, dividends rise. */
  private emit(frame: number, now: number) {
    const list = this.events[frame];
    if (!list.length) return;
    const rnd = this.random;
    for (const e of list) {
      const n = this.nodes[e.holding];
      if (!n.placed && e.kind !== 0) continue;
      const color = DOT_PALETTE[e.holding % DOT_PALETTE.length];
      const count = e.kind === 2 ? Math.min(Math.max(Math.floor((e.amount / this.unit) * 6), 3), 14) : Math.min(Math.max(Math.floor(e.amount / this.unit), 2), 40);
      for (let k = 0; k < count && this.flights.length < MAX_FLIGHTS; k++) {
        const a = rnd() * 2 * Math.PI, d = Math.max(n.radius, 6) * Math.sqrt(rnd());
        const x = n.x + Math.cos(a) * d, y = n.y + Math.sin(a) * d, delay = rnd() * 0.25, seed = rnd();
        if (e.kind === 0) this.flights.push([x + (rnd() - 0.5) * 140, -14, x, y, ...color, 1, now + delay, 0.75, seed, 0]);
        else if (e.kind === 1) this.flights.push([x, y, x + (rnd() - 0.5) * 140, this.height + 14, ...color, 1, now + delay, 0.75, seed, 1]);
        else this.flights.push([x, y, x + (rnd() - 0.5) * 30, y - 46 - rnd() * 34, ...GOLD, 1, now + delay, 1, seed, 2]);
      }
    }
    const weight = (e: { kind: number; amount: number }) => (e.kind === 2 ? e.amount * 0.2 : e.amount);
    const top = list.reduce((a, b) => (weight(b) > weight(a) ? b : a));
    this.ticker = { kind: top.kind, name: this.data.holdings[top.holding].name, amount: top.amount };
    this.changed();
  }
}

const MAX_NODES = 40;

const DOT_VERTEX = `#version 300 es
// A dot of a position: its place in the disc follows from its slot, so a growing position gains dots at the rim.
layout(location = 0) in vec3 aDot;      // holding, slot, seed
uniform vec2 uSize;                     // canvas in CSS pixels
uniform float uTime;
uniform float uScale;                   // device pixels per CSS pixel
uniform float uSpacing;                 // grows the disc: radius = spacing * sqrt(dots)
uniform float uDot;                     // diameter in CSS pixels
uniform vec4 uNode[${MAX_NODES}];       // centre, dots on show, hole
uniform vec4 uColor[${MAX_NODES}];
out vec4 vColor;
void main() {
  int h = int(aDot.x);
  vec4 n = uNode[h];
  vec4 c = uColor[h];
  float show = clamp(n.z - aDot.y, 0.0, 1.0);
  float r = sqrt(n.w * n.w + uSpacing * uSpacing * (aDot.y + 0.5));
  // Sunflower order, turning slowly.
  float a = aDot.y * 2.39996323 + aDot.x * 1.7 + uTime * 0.05;
  vec2 pos = n.xy + vec2(cos(a), sin(a)) * r;
  pos += vec2(sin(uTime * 1.3 + aDot.z * 40.0), cos(uTime * 1.1 + aDot.z * 31.0)) * 0.3;
  float alpha = (0.8 + 0.2 * aDot.z) * c.a * show;
  gl_Position = show > 0.0 ? vec4(pos.x / uSize.x * 2.0 - 1.0, 1.0 - pos.y / uSize.y * 2.0, 0.0, 1.0) : vec4(2.0, 2.0, 0.0, 1.0);
  gl_PointSize = uDot * (0.4 + 0.6 * show) * uScale;
  vColor = vec4(c.rgb * alpha, alpha);
}`;

const FLIGHT_VERTEX = `#version 300 es
// A dot on its way: kind 0 flies into a position, 1 leaves it, 2 rises from it and fades.
layout(location = 0) in vec4 aPath;     // from, to
layout(location = 1) in vec4 aColor;
layout(location = 2) in vec4 aMisc;     // start, duration, seed, kind
uniform vec2 uSize;
uniform float uTime;
uniform float uScale;
uniform float uDot;
out vec4 vColor;
void main() {
  float t = clamp((uTime - aMisc.x) / aMisc.y, 0.0, 1.0);
  float kind = aMisc.w;
  float e = kind > 1.5 ? 1.0 - pow(1.0 - t, 2.0) : (t < 0.5 ? 4.0 * t * t * t : 1.0 - pow(-2.0 * t + 2.0, 3.0) / 2.0);
  vec2 path = aPath.zw - aPath.xy;
  vec2 side = normalize(vec2(-path.y, path.x) + 1e-4);
  vec2 pos = aPath.xy + path * e + side * (aMisc.z - 0.5) * 60.0 * sin(3.14159265 * e) * (kind > 1.5 ? 0.2 : 1.0);
  float alpha = smoothstep(0.0, 0.08, t) * (kind > 1.5 ? 1.0 - t * t : 1.0 - smoothstep(0.85, 1.0, t));
  vec3 rgb = mix(aColor.rgb, vec3(1.0), kind > 1.5 ? 0.0 : 0.35 * sin(3.14159265 * e));
  gl_Position = uTime < aMisc.x ? vec4(2.0, 2.0, 0.0, 1.0) : vec4(pos.x / uSize.x * 2.0 - 1.0, 1.0 - pos.y / uSize.y * 2.0, 0.0, 1.0);
  gl_PointSize = uDot * (kind > 1.5 ? 1.15 : 1.0 + 0.6 * sin(3.14159265 * e)) * uScale;
  vColor = vec4(rgb * alpha, alpha);
}`;

/** Draws the engine's dots. Returns the frame function, or nothing without WebGL 2. */
function renderer(canvas: HTMLCanvasElement, e: Engine) {
  const gl = context(canvas);
  if (!gl) return null;
  const dotProgram = program(gl, DOT_VERTEX, POINT_FRAGMENT), flightProgram = program(gl, FLIGHT_VERTEX, POINT_FRAGMENT);
  if (!dotProgram || !flightProgram) return null;
  const loc = (p: WebGLProgram, name: string) => gl.getUniformLocation(p, name);
  const dotBuffer = gl.createBuffer(), flightBuffer = gl.createBuffer();
  const dotArray = gl.createVertexArray(), flightArray = gl.createVertexArray();
  gl.bindVertexArray(dotArray);
  gl.bindBuffer(gl.ARRAY_BUFFER, dotBuffer);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 12, 0);
  gl.bindVertexArray(flightArray);
  gl.bindBuffer(gl.ARRAY_BUFFER, flightBuffer);
  for (let i = 0; i < 3; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 48, i * 16); }
  const nodeData = new Float32Array(MAX_NODES * 4), colorData = new Float32Array(MAX_NODES * 4);
  let version = -1;

  return (now: number) => {
    if (e.width <= 0) return;
    const scale = fit(gl, canvas, e.width, e.height);
    gl.clear(gl.COLOR_BUFFER_BIT);
    const common = (p: WebGLProgram) => {
      gl.useProgram(p);
      gl.uniform2f(loc(p, 'uSize'), e.width, e.height);
      gl.uniform1f(loc(p, 'uTime'), now);
      gl.uniform1f(loc(p, 'uScale'), scale);
      gl.uniform1f(loc(p, 'uDot'), e.spacing * 1.25);
    };
    if (e.dots.length) {
      gl.bindVertexArray(dotArray);
      if (version !== e.dotsVersion) { version = e.dotsVersion; gl.bindBuffer(gl.ARRAY_BUFFER, dotBuffer); gl.bufferData(gl.ARRAY_BUFFER, e.dots, gl.STATIC_DRAW); }
      e.nodes.forEach((n, h) => {
        const c = DOT_PALETTE[h % DOT_PALETTE.length];
        nodeData.set([n.x, n.y, Math.max(n.value / e.unit, 0), n.hole], h * 4);
        colorData.set([...c, e.selected === null || e.selected === h ? 1 : 0.22], h * 4);
      });
      common(dotProgram);
      gl.uniform1f(loc(dotProgram, 'uSpacing'), e.spacing);
      gl.uniform4fv(loc(dotProgram, 'uNode'), nodeData);
      gl.uniform4fv(loc(dotProgram, 'uColor'), colorData);
      gl.drawArrays(gl.POINTS, 0, e.dots.length / 3);
    }
    if (e.flights.length) {
      gl.bindVertexArray(flightArray);
      gl.bindBuffer(gl.ARRAY_BUFFER, flightBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(e.flights.flat()), gl.DYNAMIC_DRAW);
      common(flightProgram);
      gl.drawArrays(gl.POINTS, 0, e.flights.length);
    }
  };
}

/** The logos in the middle of the larger discs. They keep one size and are only moved and scaled, without React. */
const Logos = memo(function Logos({ data, into }: { data: Timeline; into: (el: HTMLDivElement | null, i: number) => void }) {
  return <>{data.holdings.map((h, i) => <div key={h.isin} className="lapse-logo" ref={el => into(el, i)}><Avatar name={h.name} isin={h.isin} /></div>)}</>;
});

function Stage({ data }: { data: Timeline }) {
  const engine = useMemo(() => new Engine(data), [data]);
  const [, redraw] = useState(0);
  const [ok, setOk] = useState(true);
  const stage = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null);
  const logos = useRef<(HTMLDivElement | null)[]>([]);
  const into = useMemo(() => (el: HTMLDivElement | null, i: number) => { logos.current[i] = el; }, []);

  useEffect(() => {
    const box = stage.current!, draw = renderer(canvas.current!, engine);
    if (!draw) { setOk(false); return; }
    let frame = 0, shown = -1, lastShown = 0;
    engine.changed = () => redraw(n => n + 1);
    const size = () => engine.resize(box.clientWidth, box.clientHeight, !REDUCED);
    // Without motion the stage opens on today and waits for the slider.
    if (REDUCED) engine.seek(1);
    size();
    const watch = new ResizeObserver(size);
    watch.observe(box);
    const loop = (ms: number) => {
      const now = ms / 1000;
      engine.tick(now);
      draw(now);
      engine.nodes.forEach((n, i) => {
        const el = logos.current[i];
        if (!el) return;
        const on = n.hole >= 5;
        el.style.opacity = on ? (engine.selected === null || engine.selected === i ? '1' : '0.3') : '0';
        if (on) el.style.transform = `translate(${n.x - LOGO / 2}px, ${n.y - LOGO / 2}px) scale(${(n.hole * 2 - 4) / LOGO})`;
      });
      // The texts follow at about 20 steps a second.
      if (shown !== engine.position && now - lastShown > 0.05) { shown = engine.position; lastShown = now; redraw(n => n + 1); }
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(frame); watch.disconnect(); engine.changed = () => {}; };
  }, [engine]);

  const e = engine, value = e.value, put = e.invested, sel = e.selected, tick = e.ticker;
  const pickAt = (ev: React.MouseEvent) => { const r = stage.current!.getBoundingClientRect(); e.pick(ev.clientX - r.left, ev.clientY - r.top); };
  if (!ok) return <Card><p className="muted">{t('Dein Browser kann diese Animation nicht darstellen.')}</p></Card>;
  return (
    <Card className="lapse">
      <div className="lapse-head">
        <span className="lapse-date num">{day(e.date)}</span>
        <b className="lapse-value num">{eur0(value)}</b>
        <span className="lapse-sub"><span className="muted">{t('Eingezahlt')}</span> <span className="num">{eur0(put)}</span> <span className="muted">·</span> <span className={'num ' + tone(value - put)}>{signed0(value - put)}</span></span>
      </div>
      <div className="lapse-stage" ref={stage} onClick={pickAt}>
        <canvas ref={canvas} />
        <Logos data={data} into={into} />
      </div>
      <div className="dots-caption">
        {sel !== null ? (
          <><b>{data.holdings[sel].name}</b><small><span className="num">{eur0(e.nodes[sel].value)}</span> · {t('{p} des Depots', { p: pct(value > 0 ? e.nodes[sel].value / value : 0) })}</small></>
        ) : tick ? (
          <><b><i style={{ background: tick.kind === 0 ? 'var(--good)' : tick.kind === 1 ? 'var(--bad)' : css(GOLD) }} />{[t('Kauf'), t('Verkauf'), t('Dividende')][tick.kind]}</b><small>{tick.name} · <span className="num">{eur0(tick.amount)}</span></small></>
        ) : (
          <><b className="soft">{t('Klick auf eine Position')}</b><small>{t('Jeder Punkt steht für denselben Betrag')}</small></>
        )}
      </div>
      <div className="lapse-controls">
        <button type="button" className="round-btn" onClick={() => e.toggle()} aria-label={e.playing ? t('Anhalten') : t('Abspielen')}>
          <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden>
            {e.playing ? <path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" /> : e.fraction >= 1 ? <path d="M12 5V2L7 6l5 4V7a5 5 0 1 1-5 5H5a7 7 0 1 0 7-7z" /> : <path d="M8 5v14l11-7z" />}
          </svg>
        </button>
        <Scrubber values={data.value} fraction={e.fraction} seek={(f, done) => e.scrub(f, done)} />
      </div>
      <div className="lapse-years num"><span>{data.days[0].slice(0, 4)}</span><span>{data.days[data.days.length - 1].slice(0, 4)}</span></div>
    </Card>
  );
}

/** The value curve as a track to drag along. */
function Scrubber({ values, fraction, seek }: { values: number[]; fraction: number; seek: (f: number, done: boolean) => void }) {
  const path = useMemo(() => {
    const hi = Math.max(...values, 1), n = Math.max(values.length - 1, 1);
    return 'M0 44' + values.map((v, i) => `L${((i / n) * 1000).toFixed(1)} ${(41 - 41 * (v / hi)).toFixed(1)}`).join('') + 'L1000 44Z';
  }, [values]);
  const at = (ev: React.PointerEvent) => { const r = ev.currentTarget.getBoundingClientRect(); return Math.min(Math.max((ev.clientX - r.left) / Math.max(r.width, 1), 0), 1); };
  return (
    <div className="lapse-scrub" aria-hidden
      onPointerDown={ev => { ev.currentTarget.setPointerCapture(ev.pointerId); seek(at(ev), false); }}
      onPointerMove={ev => { if (ev.currentTarget.hasPointerCapture(ev.pointerId)) seek(at(ev), false); }}
      onPointerUp={ev => { if (ev.currentTarget.hasPointerCapture(ev.pointerId)) { ev.currentTarget.releasePointerCapture(ev.pointerId); seek(at(ev), true); } }}
      onPointerCancel={ev => seek(at(ev), true)}>
      <svg viewBox="0 0 1000 44" preserveAspectRatio="none"><path d={path} className="rest" /></svg>
      <svg viewBox="0 0 1000 44" preserveAspectRatio="none" style={{ clipPath: `inset(0 ${(1 - fraction) * 100}% 0 0)` }}><path d={path} className="done" /></svg>
      <i style={{ left: fraction * 100 + '%' }} />
    </div>
  );
}
