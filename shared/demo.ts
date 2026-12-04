import type { Activity, Doc, Instrument, PriceSeries } from './types.ts';

/** Instruments of the public preview and their fund constituents. Their logos may be served without a session. */
export const DEMO_ISINS = ['US02079K3059', 'US30303M1027', 'US11135F1012', 'US5324571083', 'US46625H1005', 'TW0002330008', 'KYG875721634', 'KR7005930003', 'KYG017191142', 'KR7000660001', 'INE002A01018', 'INE040A01034', 'IE00B4L5Y983', 'IE00BKM4GZ66', 'US0378331005', 'US5949181045', 'US67066G1040', 'DE0007164600', 'DE0008404005', 'DE0005557508', 'US88160R1014', 'CRYPTO-BTC', 'NL0010273215', 'US0231351067', 'IE00B4K48X80', 'IE00B53SZB19', 'CH0038863350', 'CH0012005267', 'CH0012032048', 'GB0009895292', 'GB0005405286', 'GB00BP6MXD84', 'DK0062498333', 'DE0007236101', 'FR0000121014', 'US64110L1061', 'US22160K1051', 'US8725901040', 'US17275R1023', 'US0079031078'];

interface Spec { isin: string; name: string; type: Instrument['type']; start: number; drift: number; vol: number; wkn?: string; country?: string; sector?: string; currency?: string; extra?: Partial<Instrument> }

const WORLD = {
  sectors: { 'IT/Telekommunikation': 36.9, Finanzen: 16.1, Konsumgüter: 12.6, Industrie: 11.9, Gesundheitswesen: 10.1, Energie: 4.6, Rohstoffe: 3.2, Versorger: 2.6, Immobilien: 2.0 },
  countries: { USA: 70.2, Japan: 5.7, Großbritannien: 3.5, Kanada: 3.5, Frankreich: 2.7, Schweiz: 2.4, Deutschland: 2.3, Australien: 1.7, Niederlande: 1.3 },
  currencies: { 'US-Dollar': 73.5, Euro: 8.9, 'Japanische Yen': 5.7, 'Pfund Sterling': 3.5, 'Kanadische Dollar': 3.2, 'Schweizer Franken': 2.4 },
  holdings: [['US0378331005', 'Apple', 5.6], ['US67066G1040', 'Nvidia', 5.2], ['US5949181045', 'Microsoft', 4.1], ['US0231351067', 'Amazon', 2.6], ['US02079K3059', 'Alphabet A', 2.1], ['US30303M1027', 'Meta Platforms', 1.8], ['US11135F1012', 'Broadcom', 1.7], ['US88160R1014', 'Tesla', 1.4], ['US5324571083', 'Eli Lilly', 1.1], ['US46625H1005', 'JPMorgan Chase', 1.0], ['NL0010273215', 'ASML', 0.6], ['DE0007164600', 'SAP', 0.4], ['DE0008404005', 'Allianz', 0.25], ['DE0005557508', 'Deutsche Telekom', 0.2]],
};
const EM = {
  sectors: { 'IT/Telekommunikation': 31.5, Finanzen: 22.4, Konsumgüter: 16.8, Industrie: 8.1, Rohstoffe: 7.2, Energie: 4.9, Gesundheitswesen: 3.8, Versorger: 2.7, Immobilien: 1.9 },
  countries: { China: 27.4, Taiwan: 19.6, Indien: 17.8, Südkorea: 11.2, Brasilien: 4.4, 'Saudi-Arabien': 3.6, Südafrika: 3.1, Mexiko: 2.0 },
  currencies: { 'Hongkong-Dollar': 21.3, 'Neuer Taiwan-Dollar': 19.6, 'Indische Rupie': 17.8, 'Südkoreanischer Won': 11.2, 'US-Dollar': 6.5, 'Brasilianischer Real': 4.4 },
  holdings: [['TW0002330008', 'Taiwan Semiconductor', 10.4], ['KYG875721634', 'Tencent', 4.6], ['KR7005930003', 'Samsung Electronics', 3.9], ['KYG017191142', 'Alibaba', 2.9], ['KR7000660001', 'SK Hynix', 1.7], ['INE002A01018', 'Reliance Industries', 1.2], ['INE040A01034', 'HDFC Bank', 1.2]],
};
const EUROPE = {
  sectors: { Finanzen: 23.5, Industrie: 18.6, Konsumgüter: 17.8, Gesundheitswesen: 13.9, 'IT/Telekommunikation': 11.2, Rohstoffe: 5.3, Energie: 4.4, Versorger: 4.3, Immobilien: 0.8 },
  countries: { Großbritannien: 22.5, Frankreich: 16.4, Deutschland: 14.9, Schweiz: 14.6, Niederlande: 7.4, Schweden: 5.2, Spanien: 5.0, Italien: 4.6, Dänemark: 3.6 },
  currencies: { Euro: 52.4, 'Pfund Sterling': 22.5, 'Schweizer Franken': 14.6, 'Schwedische Kronen': 5.2, 'Dänische Kronen': 3.6 },
  holdings: [['NL0010273215', 'ASML', 3.0], ['DE0007164600', 'SAP', 2.2], ['CH0038863350', 'Nestlé', 2.1], ['CH0012005267', 'Novartis', 2.0], ['CH0012032048', 'Roche', 2.0], ['GB0009895292', 'AstraZeneca', 2.0], ['GB0005405286', 'HSBC', 1.9], ['GB00BP6MXD84', 'Shell', 1.8], ['DK0062498333', 'Novo Nordisk', 1.7], ['DE0007236101', 'Siemens', 1.6], ['FR0000121014', 'LVMH', 1.5], ['DE0008404005', 'Allianz', 1.3], ['DE0005557508', 'Deutsche Telekom', 0.9]],
};
const NASDAQ = {
  sectors: { 'IT/Telekommunikation': 66.2, Konsumgüter: 19.1, Gesundheitswesen: 5.2, Industrie: 4.6, Versorger: 1.4, Rohstoffe: 1.2, Energie: 0.5, Finanzen: 0.4 },
  countries: { USA: 96.6, Niederlande: 0.9, Großbritannien: 0.6, Kanada: 0.5 },
  currencies: { 'US-Dollar': 100 },
  holdings: [['US67066G1040', 'Nvidia', 9.2], ['US0378331005', 'Apple', 8.1], ['US5949181045', 'Microsoft', 7.6], ['US0231351067', 'Amazon', 5.4], ['US11135F1012', 'Broadcom', 5.1], ['US30303M1027', 'Meta Platforms', 3.6], ['US02079K3059', 'Alphabet A', 3.3], ['US88160R1014', 'Tesla', 3.2], ['US64110L1061', 'Netflix', 2.6], ['US22160K1051', 'Costco', 2.4], ['US8725901040', 'T-Mobile US', 1.9], ['US17275R1023', 'Cisco', 1.5], ['US0079031078', 'AMD', 1.4], ['NL0010273215', 'ASML', 0.5]],
};
const fund = (d: { sectors: Record<string, number>; countries: Record<string, number>; currencies: Record<string, number>; holdings: (string | number)[][] }) => ({ sectors: d.sectors, countries: d.countries, currencies: d.currencies, holdings: d.holdings.map(([isin, name, pct]) => ({ isin: isin as string, name: name as string, pct: pct as number })) });

const SPECS: Spec[] = [
  { isin: 'IE00B4L5Y983', name: 'iShares Core MSCI World UCITS ETF', type: 'etf', wkn: 'A0RPWH', start: 58, drift: 0.115, vol: 0.14, country: 'International', sector: 'Aktien International', extra: fund(WORLD) },
  { isin: 'IE00BKM4GZ66', name: 'iShares Core MSCI EM IMI UCITS ETF', type: 'etf', wkn: 'A111X9', start: 29, drift: 0.05, vol: 0.16, country: 'Emerging Markets', sector: 'Aktien Schwellenländer', extra: fund(EM) },
  { isin: 'US0378331005', name: 'Apple', type: 'stock', wkn: '865985', start: 108, drift: 0.17, vol: 0.26, country: 'USA', sector: 'Technologie', currency: 'USD' },
  { isin: 'US5949181045', name: 'Microsoft', type: 'stock', wkn: '870747', start: 182, drift: 0.16, vol: 0.24, country: 'USA', sector: 'Software', currency: 'USD' },
  { isin: 'US67066G1040', name: 'Nvidia', type: 'stock', wkn: '918422', start: 11, drift: 0.52, vol: 0.46, country: 'USA', sector: 'Halbleiter', currency: 'USD' },
  { isin: 'DE0007164600', name: 'SAP', type: 'stock', wkn: '716460', start: 106, drift: 0.11, vol: 0.24, country: 'Deutschland', sector: 'Software', currency: 'EUR' },
  { isin: 'DE0008404005', name: 'Allianz', type: 'stock', wkn: '840400', start: 196, drift: 0.11, vol: 0.2, country: 'Deutschland', sector: 'Versicherungen', currency: 'EUR' },
  { isin: 'DE0005557508', name: 'Deutsche Telekom', type: 'stock', wkn: '555750', start: 15, drift: 0.11, vol: 0.18, country: 'Deutschland', sector: 'Telekommunikation', currency: 'EUR' },
  { isin: 'US88160R1014', name: 'Tesla', type: 'stock', wkn: 'A1CX3T', start: 215, drift: 0.02, vol: 0.52, country: 'USA', sector: 'Kraftfahrzeugindustrie', currency: 'USD' },
  { isin: 'CRYPTO-BTC', name: 'Bitcoin', type: 'crypto', start: 24000, drift: 0.42, vol: 0.5 },
  { isin: 'NL0010273215', name: 'ASML', type: 'stock', wkn: 'A1J4U4', start: 400, drift: 0.13, vol: 0.32, country: 'Niederlande', sector: 'Halbleiter', currency: 'EUR' },
  { isin: 'US0231351067', name: 'Amazon', type: 'stock', wkn: '906866', start: 132, drift: 0.09, vol: 0.3, country: 'USA', sector: 'Handel', currency: 'USD' },
  { isin: 'IE00BK5BQT80', name: 'Vanguard FTSE All-World UCITS ETF', type: 'etf', start: 80, drift: 0.1, vol: 0.13 },
  { isin: 'DE0008469008', name: 'DAX', type: 'other', start: 13900, drift: 0.095, vol: 0.16 },
  // Appended, because the price curves are seeded by position.
  { isin: 'IE00B4K48X80', name: 'iShares Core MSCI Europe UCITS ETF', type: 'etf', wkn: 'A0RPWG', start: 52, drift: 0.08, vol: 0.14, country: 'Europa', sector: 'Aktien Europa', extra: fund(EUROPE) },
  { isin: 'IE00B53SZB19', name: 'iShares Nasdaq 100 UCITS ETF', type: 'etf', wkn: 'A0YEDL', start: 560, drift: 0.16, vol: 0.2, country: 'USA', sector: 'Aktien USA', extra: fund(NASDAQ) },
];

function rng(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export interface DemoData { activities: Activity[]; instruments: Instrument[]; prices: Record<string, PriceSeries>; docs: Doc[]; benchmarks: string[] }

/** Deterministic sample portfolio from January 2021 until `today`. */
export function demoData(today: string): DemoData {
  const start = Date.parse('2021-01-04'), end = Date.parse(today);
  const days: string[] = [];
  for (let t = start; t <= end; t += 864e5) { const wd = new Date(t).getUTCDay(); if (wd !== 0 && wd !== 6) days.push(new Date(t).toISOString().slice(0, 10)); }
  const prices: Record<string, PriceSeries> = {};
  const market = rng(11);
  const shocks = days.map(() => (market() + market() + market() - 1.5) * 1.6);
  SPECS.forEach((s, k) => {
    const r = rng(100 + k);
    let p = s.start;
    const beta = s.type === 'crypto' ? 0.3 : 0.6;
    prices[s.isin] = days.map((d, i) => {
      const own = (r() + r() + r() - 1.5) * 1.6;
      // A shared market factor plus a dip in 2022 keeps the curves believable.
      const slump = d > '2022-01-10' && d < '2022-10-01' ? -0.0009 : d >= '2022-10-01' && d < '2023-06-01' ? 0.0011 : 0;
      p *= Math.exp((s.drift - (s.vol * s.vol) / 2) / 252 + slump * Math.min(s.vol / 0.2, 1.6) + (s.vol / Math.sqrt(252)) * (beta * shocks[i] + Math.sqrt(1 - beta * beta) * own));
      return [d, Math.round(p * 100) / 100] as [string, number];
    });
  });
  const price = (isin: string, day: string) => { const s = prices[isin]; let v = s[0][1]; for (const e of s) { if (e[0] > day) break; v = e[1]; } return v; };
  const tradingDay = (day: string) => days.find(d => d >= day) ?? days[days.length - 1];

  const acts: Activity[] = [];
  const held = new Map<string, number>();
  let n = 0;
  const add = (type: Activity['type'], day: string, isin: string, shares: number, amount: number, extra: Partial<Activity> = {}) => {
    const name = SPECS.find(s => s.isin === isin)!.name;
    held.set(isin, (held.get(isin) ?? 0) + (type === 'buy' ? shares : type === 'sell' ? -shares : 0));
    acts.push({ id: 'demo:' + ++n, type, date: day + 'T' + (type === 'dividend' ? '12:00' : '09:3' + (n % 10)), isin, name, shares, price: shares ? Math.round((amount / shares) * 1e4) / 1e4 : null, amount: Math.round(amount * 100) / 100, fee: 0, tax: 0, source: 'tr-pdf', portfolio: 'demo', ...extra });
  };
  const buyFor = (day: string, isin: string, euros: number, note?: string) => { const d = tradingDay(day); if (d > today) return; const p = price(isin, d); add('buy', d, isin, Math.round((euros / p) * 1e6) / 1e6, euros, { note, fee: note ? 0 : 1 }); };
  const buy = (day: string, isin: string, shares: number) => { const d = tradingDay(day); if (d > today) return; add('buy', d, isin, shares, shares * price(isin, d), { fee: 1 }); };

  const months: string[] = [];
  for (let d = new Date('2021-01-01T00:00:00Z'); d.toISOString().slice(0, 10) <= today; d.setUTCMonth(d.getUTCMonth() + 1)) months.push(d.toISOString().slice(0, 7));
  buy('2021-01-11', 'US0378331005', 20); buy('2021-02-08', 'DE0007164600', 12); buy('2021-02-15', 'US88160R1014', 6);
  buy('2021-03-22', 'DE0008404005', 8); buy('2021-06-14', 'US5949181045', 9); buy('2022-05-16', 'US67066G1040', 60);
  buy('2022-06-20', 'DE0005557508', 160); buy('2023-01-16', 'US0378331005', 10); buy('2024-04-15', 'US5949181045', 4);
  for (const m of months) {
    buyFor(m + '-02', 'IE00B4L5Y983', m < '2023-01' ? 400 : 600, 'Sparplan');
    if (m >= '2022-01') buyFor(m + '-02', 'IE00BKM4GZ66', 150, 'Sparplan');
    if (m >= '2021-07') buyFor(m + '-02', 'IE00B4K48X80', 200, 'Sparplan');
    if (m >= '2023-01') buyFor(m + '-16', 'IE00B53SZB19', 150, 'Sparplan');
    if (m >= '2023-06' && +m.slice(5) % 2 === 0) buyFor(m + '-16', 'CRYPTO-BTC', 100, 'Sparplan');
  }
  const sellDay = tradingDay('2023-07-17');
  if (sellDay <= today) add('sell', sellDay, 'US88160R1014', 6, 6 * price('US88160R1014', sellDay), { fee: 1, tax: 0 });

  // Dividends on the shares held at that time, taxed at source.
  const sharesAt = (isin: string, day: string) => acts.filter(a => a.isin === isin && a.date.slice(0, 10) < day).reduce((s, a) => s + (a.type === 'buy' ? a.shares : a.type === 'sell' ? -a.shares : 0), 0);
  const pay = (day: string, isin: string, perShare: number) => {
    const sh = sharesAt(isin, day);
    if (sh <= 0 || day > today) return;
    const gross = Math.round(sh * perShare * 100) / 100;
    add('dividend', day, isin, sh, gross, { tax: Math.round(gross * 0.26375 * 100) / 100 });
  };
  for (let y = 2021; y <= +today.slice(0, 4); y++) {
    const g = 1 + (y - 2021) * 0.07;
    for (const m of ['02', '05', '08', '11']) pay(`${y}-${m}-15`, 'US0378331005', 0.2 * g);
    for (const m of ['03', '06', '09', '12']) pay(`${y}-${m}-12`, 'US5949181045', 0.52 * g);
    pay(`${y}-05-18`, 'DE0007164600', 1.85 * g); pay(`${y}-05-10`, 'DE0008404005', 9.6 * g); pay(`${y}-04-12`, 'DE0005557508', 0.6 * g);
    for (const m of ['03', '06', '09', '12']) pay(`${y}-${m}-27`, 'US67066G1040', 0.008 * g);
  }
  acts.sort((a, b) => a.date.localeCompare(b.date));

  const instruments: Instrument[] = SPECS.map(s => ({ isin: s.isin, name: s.name, type: s.type, wkn: s.wkn, country: s.country, sector: s.sector, currency: s.currency, priced: true, v: 3, ...s.extra }));
  const docs: Doc[] = [
    { kind: 'portfolio', id: 'demo', data: { name: 'Beispieldepot' } },
    { kind: 'tag', id: 'core', data: { name: 'Kernanlage', color: 0 } },
    { kind: 'tag', id: 'growth', data: { name: 'Wachstum', color: 1 } },
    { kind: 'tag', id: 'income', data: { name: 'Dividende', color: 2 } },
    ...['IE00B4L5Y983', 'IE00BKM4GZ66', 'IE00B4K48X80'].map(id => ({ kind: 'meta' as const, id, data: { tags: ['core'] } })),
    ...['US67066G1040', 'US0378331005', 'US5949181045', 'CRYPTO-BTC', 'IE00B53SZB19'].map(id => ({ kind: 'meta' as const, id, data: { tags: ['growth'] } })),
    ...['DE0008404005', 'DE0005557508', 'DE0007164600'].map(id => ({ kind: 'meta' as const, id, data: { tags: ['income'] } })),
    { kind: 'view', id: 'etfs', data: { name: 'Nur ETFs', filter: { types: ['etf'] } } },
    { kind: 'view', id: 'div', data: { name: 'Dividendenwerte', filter: { tags: ['income'] } } },
    { kind: 'watchlist', id: 'w1', data: { name: 'Beobachten', isins: ['NL0010273215', 'US0231351067', 'US88160R1014'] } },
  ];
  return { activities: acts, instruments, prices, docs, benchmarks: ['IE00BK5BQT80', 'DE0008469008'] };
}
