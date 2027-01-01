/** Outline glyphs of the cockpit layout, drawn on a 24 px grid. */
const GLYPHS = {
  grid: 'M4 4h6v6H4zM14 4h6v6h-6zM14 14h6v6h-6zM4 14h6v6H4z',
  pie: 'M21.2 15.9A10 10 0 1 1 8 2.8M22 12A10 10 0 0 0 12 2v10z',
  list: 'M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01',
  coin: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zM15.5 8.6a4.2 4.2 0 1 0 0 6.8M7 11h6M7 13.4h5',
  percent: 'M19 5L5 19M6.5 4a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM17.5 15a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z',
  folder: 'M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z',
  star: 'M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5-5.9-3.1-5.9 3.1 1.2-6.5L2.5 9.4l6.6-.9z',
  download: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3',
  menu: 'M3 6h18M3 12h18M3 18h18',
  trend: 'M3 17l6-6 4 4 8-8M15 7h6v6',
  bars: 'M5 20V10M12 20V4M19 20v-7',
  calendar: 'M4 6h16v15H4zM4 10.5h16M8 3v4M16 3v4',
  tag: 'M20.6 13.4l-7.2 7.2a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8zM7.5 7.5h.01',
  flag: 'M5 21V4h13l-2.5 4 2.5 4H5',
  sliders: 'M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1M15 4v4M9 10v4M17 16v4',
  refresh: 'M20 11a8 8 0 0 0-14.3-4.4L4 8M4 4v4h4M4 13a8 8 0 0 0 14.3 4.4L20 16M20 20v-4h-4',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4',
  wallet: 'M3 7a2 2 0 0 1 2-2h13v4M3 7v10a2 2 0 0 0 2 2h15V9H5a2 2 0 0 1-2-2zM16.5 14h.01',
  globe: 'M12 2.5a9.5 9.5 0 1 0 0 19 9.5 9.5 0 0 0 0-19zM2.5 12h19M12 2.5c2.6 2.6 3.9 5.8 3.9 9.5s-1.3 6.9-3.9 9.5c-2.6-2.6-3.9-5.8-3.9-9.5s1.3-6.9 3.9-9.5z',
  news: 'M4 5h13v14H6a2 2 0 0 1-2-2zM17 9h3v8a2 2 0 0 1-2 2M7.5 9h6M7.5 12.5h6M7.5 16h4',
  check: 'M4 12.5l5 5L20 6.5',
  pulse: 'M3 12h4l3-8 4 16 3-8h4',
  chevrons: 'M8 9l4-4 4 4M8 15l4 4 4-4',
} as const;

export type GlyphName = keyof typeof GLYPHS;

export const Glyph = ({ name, className = 'glyph' }: { name: GlyphName; className?: string }) => (
  <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={GLYPHS[name]} /></svg>
);

export type Tint = 'blue' | 'green' | 'orange' | 'amber' | 'purple' | 'pink';

// Titles arrive in the current language, so every row lists the German and the English words.
const BY_TITLE: [RegExp, GlyphName, Tint][] = [
  [/kontostand|umsätze|bankkonto|verbundene|balance|transactions|bank account|connected/i, 'wallet', 'blue'],
  [/sicherung|synchronisieren|backup|sync/i, 'refresh', 'green'],
  [/kalender|nächste|calendar|upcoming|next/i, 'calendar', 'blue'],
  [/dividend|zahlung|payment|payout/i, 'coin', 'green'],
  [/steuer|freistellung|verlust|gebühr|verbrauch|tax|exemption|loss|fee|used|usage/i, 'percent', 'amber'],
  [/allokation|verteilung|anteile|branchen|einzeltitel|allocation|breakdown|distribution|weights|sectors|individual|single stocks|underlying/i, 'pie', 'purple'],
  [/vergleich|pro jahr|pro position|nach position|renditen|comparison|compare|per year|by year|per position|by position|returns/i, 'bars', 'pink'],
  [/mover/i, 'pulse', 'green'],
  [/rendite|performance|entwicklung|kurs|vermögen|gewinn|hebeln|return|price|wealth|net worth|assets|gain|levers|leverage/i, 'trend', 'blue'],
  [/aktivität|position|buchung|activit|holding|booking|entries/i, 'list', 'orange'],
  [/portfolio|ansicht|view/i, 'folder', 'blue'],
  [/tags/i, 'tag', 'pink'],
  [/import|pdf|parqet/i, 'download', 'blue'],
  [/meilenstein|milestone/i, 'flag', 'amber'],
  [/annahmen|planung|assumptions|planning/i, 'sliders', 'purple'],
];

/** Picks the header glyph of a card from its title, so every card gets one without naming it. */
export function glyphFor(title: string): [GlyphName, Tint] {
  const hit = BY_TITLE.find(([re]) => re.test(title));
  return hit ? [hit[1], hit[2]] : ['grid', 'blue'];
}
