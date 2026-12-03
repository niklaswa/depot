import { useEffect, useRef } from 'react';
import { SERIES } from './format';
import { t as tr } from './i18n';

interface Theme {
  id: string;
  name: string;
  light?: boolean;
  font?: string;
  fx?: 'snow' | 'matrix';
  /** Themes with the cockpit layout get the floating sidebar, the greeting header and the tile row. */
  layout?: 'cockpit';
  vars: { bg: string; surface: string; surface2: string; line: string; lineStrong: string; text: string; soft: string; muted: string; accent: string; onAccent?: string; good: string; bad: string; radius?: string };
  series: string[];
}

const DARK = ['#3987e5', '#d95926', '#199e70', '#c98500', '#d55181', '#0ca30c', '#9085e9', '#e66767'];
const LIGHT = ['#2a78d6', '#eb6834', '#1baf7a', '#eda100', '#e87ba4', '#008300', '#6250d6', '#e34948'];
const MONO = "ui-monospace, 'SF Mono', Menlo, Consolas, monospace";

export const THEMES: Theme[] = [
  { id: 'cockpit', name: 'Cockpit', layout: 'cockpit', series: DARK, vars: { bg: '#07080b', surface: '#101114', surface2: '#191b20', line: 'rgba(255,255,255,0.07)', lineStrong: 'rgba(255,255,255,0.13)', text: '#f4f5f7', soft: '#a9adb8', muted: '#737884', accent: '#6aa6ff', onAccent: '#06152c', good: '#3ecf8e', bad: '#f2645c', radius: '16px' } },
  { id: 'depot', name: tr('Klassisch'), series: DARK, vars: { bg: '#131312', surface: '#1c1c1b', surface2: '#252524', line: 'rgba(255,255,255,0.08)', lineStrong: 'rgba(255,255,255,0.16)', text: '#f0efec', soft: '#b5b4ab', muted: '#8b8a83', accent: '#3987e5', good: '#35b577', bad: '#e66767' } },
  { id: 'hell', name: tr('Hell'), light: true, series: LIGHT, vars: { bg: '#f4f3f0', surface: '#ffffff', surface2: '#eeede9', line: 'rgba(0,0,0,0.08)', lineStrong: 'rgba(0,0,0,0.18)', text: '#161614', soft: '#4d4c48', muted: '#77766f', accent: '#2a78d6', good: '#0f8a4f', bad: '#cf3a3a' } },
  { id: 'mitternacht', name: tr('Mitternacht'), series: ['#4f8cff', '#ff8a4c', '#2fc7a0', '#e0b030', '#e86aa0', '#52c41a', '#a394ff', '#ff6b6b'], vars: { bg: '#0b1220', surface: '#111a2e', surface2: '#1a2540', line: 'rgba(160,190,255,0.10)', lineStrong: 'rgba(160,190,255,0.22)', text: '#e8eefc', soft: '#a9b6d3', muted: '#7a88a8', accent: '#4f8cff', good: '#3ccf91', bad: '#ff6b6b' } },
  { id: 'papier', name: tr('Papier'), light: true, font: "Georgia, 'Iowan Old Style', 'Times New Roman', serif", series: ['#9c4a1a', '#2f6f8f', '#5b7a2a', '#b8860b', '#8a3a5c', '#3d5a80', '#6b4e9b', '#a8321f'], vars: { bg: '#efe6d3', surface: '#f8f1e1', surface2: '#e9dec6', line: 'rgba(60,40,10,0.12)', lineStrong: 'rgba(60,40,10,0.28)', text: '#2b2418', soft: '#5a4d38', muted: '#857660', accent: '#9c4a1a', good: '#2f7a3d', bad: '#a8321f', radius: '4px' } },
  { id: 'terminal', name: 'Terminal', font: MONO, series: ['#ffb000', '#33c9ff', '#ffffff', '#00e676', '#ff6ad5', '#b0ff5c', '#9d8cff', '#ff4d4d'], vars: { bg: '#000000', surface: '#0a0a0a', surface2: '#161616', line: 'rgba(255,176,0,0.22)', lineStrong: 'rgba(255,176,0,0.45)', text: '#ffb000', soft: '#d99400', muted: '#9a6a00', accent: '#ffb000', onAccent: '#000000', good: '#00e676', bad: '#ff4d4d', radius: '0px' } },
  { id: 'matrix', name: 'Matrix', font: MONO, fx: 'matrix', series: ['#00ff66', '#b6ffcf', '#00c2a8', '#d8ff3e', '#39a0ff', '#7dffb0', '#ffffff', '#ff5f5f'], vars: { bg: '#000000', surface: '#00140a', surface2: '#002312', line: 'rgba(0,255,102,0.16)', lineStrong: 'rgba(0,255,102,0.34)', text: '#b6ffcf', soft: '#5fe08d', muted: '#2f9c58', accent: '#00ff66', onAccent: '#001b0a', good: '#7dffb0', bad: '#ff5f5f', radius: '2px' } },
  { id: 'synthwave', name: 'Synthwave', series: ['#ff3cac', '#2bffc6', '#ffd166', '#7c5cff', '#38bdf8', '#ff8a3d', '#c084fc', '#ff5c8a'], vars: { bg: '#140a2a', surface: '#1d1040', surface2: '#2a1858', line: 'rgba(255,60,172,0.18)', lineStrong: 'rgba(255,60,172,0.38)', text: '#fbe9ff', soft: '#c9a7ff', muted: '#8f79c9', accent: '#ff3cac', good: '#2bffc6', bad: '#ff5c8a', radius: '14px' } },
  { id: 'weihnachten', name: tr('Weihnachten'), fx: 'snow', series: ['#d4423b', '#e6b54a', '#3aa56b', '#f6efe2', '#7fb7e6', '#c07a3a', '#a394ff', '#ff8f80'], vars: { bg: '#0d1a14', surface: '#13251c', surface2: '#1c3327', line: 'rgba(246,239,226,0.10)', lineStrong: 'rgba(246,239,226,0.22)', text: '#f6efe2', soft: '#cdbfa6', muted: '#94a08f', accent: '#d4423b', good: '#5fd08a', bad: '#ff8f80' } },
];

/** Colors the charts read at draw time. Kept in sync with the active theme. */
export const T = { text: '', soft: '', muted: '', grid: '', surface: '', tip: '', tipLine: '', good: '', bad: '' };

/** The choice lives under its own key since the cockpit became the default, so the former default does not stick. */
export const currentTheme = () => {
  try {
    const old = localStorage.getItem('depot.theme');
    return localStorage.getItem('depot.design') ?? (old && old !== 'depot' ? old : 'cockpit');
  } catch { return 'cockpit'; }
};
let activeLayout: string | undefined;
export const isCockpit = () => activeLayout === 'cockpit';

export function applyTheme(id: string) {
  const t = THEMES.find(x => x.id === id) ?? THEMES[0];
  const root = document.documentElement, v = t.vars;
  const set = (k: string, val: string) => root.style.setProperty(k, val);
  set('--bg', v.bg); set('--surface', v.surface); set('--surface-2', v.surface2); set('--line', v.line); set('--line-strong', v.lineStrong);
  set('--text', v.text); set('--soft', v.soft); set('--muted', v.muted); set('--accent', v.accent); set('--on-accent', v.onAccent ?? '#ffffff');
  set('--good', v.good); set('--bad', v.bad); set('--radius', v.radius ?? '12px');
  set('--font', t.font ?? "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif");
  root.style.colorScheme = t.light ? 'light' : 'dark';
  root.dataset.theme = t.id;
  activeLayout = t.layout;
  if (t.layout) root.dataset.layout = t.layout; else delete root.dataset.layout;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', v.bg);
  SERIES.splice(0, SERIES.length, ...t.series);
  Object.assign(T, { text: v.text, soft: v.soft, muted: v.muted, grid: v.line, surface: v.surface, tip: v.surface2, tipLine: v.lineStrong, good: v.good, bad: v.bad });
  try { localStorage.setItem('depot.design', t.id); } catch { /* private mode */ }
  return t;
}

/** Full-screen canvas effects of the playful themes. Never intercepts input and stays off with reduced motion. */
export function ThemeFx({ theme }: { theme: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const fx = THEMES.find(t => t.id === theme)?.fx;
  useEffect(() => {
    const canvas = ref.current;
    if (!fx || !canvas || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const ctx = canvas.getContext('2d')!;
    let w = 0, h = 0, raf = 0, last = 0;
    const size = () => { w = canvas.width = innerWidth; h = canvas.height = innerHeight; };
    size();
    addEventListener('resize', size);
    if (fx === 'snow') {
      const flakes = Array.from({ length: Math.min(160, Math.round(innerWidth / 9)) }, () => ({ x: Math.random() * w, y: Math.random() * h, r: 1 + Math.random() * 2.6, v: 0.25 + Math.random() * 0.9, p: Math.random() * 6.28 }));
      const draw = (t: number) => {
        ctx.clearRect(0, 0, w, h);
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        for (const f of flakes) {
          f.y += f.v; f.x += Math.sin(t / 1400 + f.p) * 0.35;
          if (f.y > h + 4) { f.y = -4; f.x = Math.random() * w; }
          ctx.globalAlpha = 0.35 + f.r / 5;
          ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, 6.28); ctx.fill();
        }
        raf = requestAnimationFrame(draw);
      };
      raf = requestAnimationFrame(draw);
    } else {
      const step = 16, glyphs = 'ｱｲｳｴｵｶｷｸｹｺｻｼｽｾｿﾀﾁﾂﾃﾄﾅﾆﾇﾈﾉ0123456789€$%';
      let drops: number[] = [];
      const draw = (t: number) => {
        raf = requestAnimationFrame(draw);
        if (t - last < 55) return;
        last = t;
        const cols = Math.ceil(w / step);
        if (drops.length !== cols) drops = Array.from({ length: cols }, () => Math.random() * -60);
        ctx.fillStyle = 'rgba(0,0,0,0.09)';
        ctx.fillRect(0, 0, w, h);
        ctx.font = `${step - 2}px monospace`;
        for (let i = 0; i < cols; i++) {
          ctx.fillStyle = Math.random() > 0.96 ? '#d9ffe6' : '#00ff66';
          ctx.fillText(glyphs[(Math.random() * glyphs.length) | 0], i * step, drops[i] * step);
          drops[i] = drops[i] * step > h && Math.random() > 0.975 ? 0 : drops[i] + 1;
        }
      };
      raf = requestAnimationFrame(draw);
    }
    return () => { cancelAnimationFrame(raf); removeEventListener('resize', size); ctx.clearRect(0, 0, w, h); };
  }, [fx]);
  if (!fx) return null;
  return (
    <>
      <canvas ref={ref} className={'fx fx-' + fx} aria-hidden />
      {fx === 'snow' && <div className="fx-santa" aria-hidden>🦌🦌🦌🛷🎅</div>}
    </>
  );
}
