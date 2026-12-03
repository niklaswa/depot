import { lang, locale, t } from './i18n.ts';

const eurFmt = new Intl.NumberFormat(locale, { style: 'currency', currency: 'EUR' });
const eur0Fmt = new Intl.NumberFormat(locale, { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
const pctFmt = new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const numFmt = new Intl.NumberFormat(locale, { maximumFractionDigits: 4 });

export const eur = (v: number) => (Number.isFinite(v) ? eurFmt.format(Math.abs(v) < 0.005 ? 0 : v) : '–');
const eurFineFmt = new Intl.NumberFormat(locale, { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 4 });
/** Prices: below one euro the cents alone say too little, so up to four decimals are kept. */
export const eurPrice = (v: number) => (Number.isFinite(v) && v !== 0 && Math.abs(v) < 1 ? eurFineFmt.format(v) : eur(v));
export const eur0 = (v: number) => (Number.isFinite(v) ? eur0Fmt.format(v) : '–');
export const signed = (v: number) => (Number.isFinite(v) ? (v > 0.004 ? '+' : '') + eur(v) : '–');
export const pct = (v: number) => (Number.isFinite(v) ? pctFmt.format(v * 100) + ' %' : '–');
export const signedPct = (v: number) => (Number.isFinite(v) ? (v > 0.00004 ? '+' : '') + pct(v) : '–');
export const num = (v: number) => numFmt.format(v);
export const tone = (v: number) => (!Number.isFinite(v) || Math.abs(v) < 0.00005 ? '' : v > 0 ? 'pos' : 'neg');
export const arrow = (v: number) => (!Number.isFinite(v) || Math.abs(v) < 0.00005 ? '' : v > 0 ? '▲ ' : '▼ ');
const SEP = lang === 'de' ? '.' : '/';
export const day = (iso: string) => iso.slice(8, 10) + SEP + iso.slice(5, 7) + SEP + iso.slice(0, 4);
export const dayTime = (iso: string) => day(iso) + (iso.length > 10 && iso.slice(11, 16) !== '12:00' ? ' ' + iso.slice(11, 16) : '');
export const MONTHS = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'].map(m => t(m));

const tAll = (o: Record<string, string>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, t(v)]));
export const TYPE_LABEL: Record<string, string> = tAll({ stock: 'Aktien', etf: 'ETFs', fund: 'Fonds', derivative: 'Derivate', crypto: 'Kryptowährungen', bond: 'Anleihen', other: 'Sonstiges' });
export const TYPE_ONE: Record<string, string> = tAll({ stock: 'Aktie', etf: 'ETF', fund: 'Fonds', derivative: 'Derivat', crypto: 'Krypto', bond: 'Anleihe', other: 'Sonstiges' });
export const ACT_LABEL: Record<string, string> = tAll({ buy: 'Kauf', sell: 'Verkauf', dividend: 'Dividende', interest: 'Zinsen', transfer_in: 'Einlieferung', transfer_out: 'Auslieferung', tax: 'Steuern' });

/** Categorical slots in fixed order (validated for the dark surface), index 8 is the neutral "other" bucket. */
export const SERIES = ['#3987e5', '#d95926', '#199e70', '#c98500', '#d55181', '#0ca30c', '#9085e9', '#e66767'];
export const OTHER = '#75746f';

const ISO: Record<string, string> = {
  USA: 'US', 'Vereinigte Staaten': 'US', Deutschland: 'DE', Japan: 'JP', Großbritannien: 'GB', 'Vereinigtes Königreich': 'GB', Kanada: 'CA', Frankreich: 'FR', Schweiz: 'CH', Australien: 'AU', Niederlande: 'NL',
  China: 'CN', Taiwan: 'TW', Indien: 'IN', Südkorea: 'KR', 'Korea, Republik': 'KR', Korea: 'KR', Brasilien: 'BR', 'Saudi-Arabien': 'SA', Südafrika: 'ZA', Mexiko: 'MX', Italien: 'IT', Spanien: 'ES', Schweden: 'SE',
  Dänemark: 'DK', Norwegen: 'NO', Finnland: 'FI', Belgien: 'BE', Österreich: 'AT', Irland: 'IE', Portugal: 'PT', Polen: 'PL', Griechenland: 'GR', Türkei: 'TR', Israel: 'IL', Singapur: 'SG', Hongkong: 'HK',
  'Hong Kong': 'HK', Neuseeland: 'NZ', Indonesien: 'ID', Thailand: 'TH', Malaysia: 'MY', Philippinen: 'PH', Vietnam: 'VN', 'Vereinigte Arabische Emirate': 'AE', Katar: 'QA', Kuwait: 'KW', Chile: 'CL', Kolumbien: 'CO',
  Peru: 'PE', Argentinien: 'AR', Ägypten: 'EG', Ungarn: 'HU', Tschechien: 'CZ', 'Tschechische Republik': 'CZ', Luxemburg: 'LU', Bulgarien: 'BG', Russland: 'RU', Bermuda: 'BM', 'Cayman Inseln': 'KY', Kaimaninseln: 'KY', 'Kayman Inseln': 'KY',
  Jersey: 'JE', Rumänien: 'RO', Island: 'IS', Pakistan: 'PK', Nigeria: 'NG', Marokko: 'MA', Kasachstan: 'KZ', Liechtenstein: 'LI', Zypern: 'CY', Malta: 'MT', Curaçao: 'CW', Panama: 'PA', Macau: 'MO', Liberia: 'LR',
};
/** ISO code of a German country name, undefined for regions and unknown names. */
export const isoOf = (name: string): string | undefined => ISO[name];
const REGION: Record<string, string> = { Europa: '🇪🇺', Euroland: '🇪🇺', Eurozone: '🇪🇺', Krypto: '🪙' };

/** Flag emoji for a German country name, a globe for regions and unknown names. */
export function flag(name: string): string {
  const iso = ISO[name];
  if (iso) return String.fromCodePoint(...[...iso].map(c => 0x1f1e6 + c.charCodeAt(0) - 65));
  return REGION[name] ?? '🌐';
}

/** Compact instrument name for narrow tables: drops legal wrappers, "UCITS ETF" and share class suffixes. */
export function shortName(name: string, dropIssuer = false): string {
  let s = name
    .replace(/^.*\bplc\s+-\s+/i, '')
    .replace(/\s*-?\s*UCITS ETF.*$/i, '')
    .replace(/\s+ACT\.NOM\..*$/i, '')
    .replace(/Trinkaus & Burkhardt AG\s+/i, '')
    .replace(/^OPEN END-TURBO-OPTIONSSCHEIN AUF /i, 'Open End Turbo ')
    .replace(/\s+Open End Turbo$/i, '')
    .replace(/Information Technology/i, 'IT')
    .replace(/Emerging Markets/i, 'EM')
    .replace(/High Dividend( Yield)?/i, 'High Div.')
    .replace(/Health Care Sector/i, 'Health Care')
    .trim();
  // Next to a logo the fund company's name only costs room.
  if (dropIssuer) s = s.replace(/^(iShares|Amundi|Xtrackers|Vanguard|VanEck|Lyxor|SPDR|Invesco|HSBC|UBS)\s+(?=\S)/i, '');
  return s || name;
}
