export type ActivityType = 'buy' | 'sell' | 'dividend' | 'interest' | 'transfer_in' | 'transfer_out' | 'tax';

export interface Activity {
  id: string;
  type: ActivityType;
  /** Local time, `YYYY-MM-DDTHH:mm`. */
  date: string;
  /** ISIN, `CRYPTO-<symbol>` for crypto, null for account level entries. */
  isin: string | null;
  name: string;
  shares: number;
  /** EUR per share, null when the document carries no price (incoming transfers). */
  price: number | null;
  /** Gross EUR: shares * price for trades, gross income for dividends and interest. */
  amount: number;
  fee: number;
  /** Positive = paid, negative = refunded. */
  tax: number;
  source: 'tr-pdf' | 'cd-pdf' | 'tr-sync' | 'sc-sync' | 'manual';
  /** Portfolio id, see `Doc` of kind `portfolio`. */
  portfolio?: string;
  /** Tax details printed on the receipt, as a JSON string of `TaxMeta` when stored. */
  meta?: TaxMeta | string | null;
  doc?: string;
  file?: string;
  note?: string;
}

export interface Instrument {
  isin: string;
  name: string;
  type: 'stock' | 'etf' | 'fund' | 'derivative' | 'crypto' | 'bond' | 'other';
  wkn?: string;
  symbol?: string;
  country?: string;
  sector?: string;
  /** Fund breakdowns in percent. */
  sectors?: Record<string, number>;
  countries?: Record<string, number>;
  currencies?: Record<string, number>;
  /** Largest constituents of a fund, weights in percent. */
  holdings?: { isin: string; name: string; pct: number }[];
  /** Home currency of a stock (ISO code). */
  currency?: string;
  /** Master data version, bumped when the resolver learns new fields. */
  v?: number;
  /** Dividend per share by fiscal year with the ex-date where known, estimates carry an `e` in the label. */
  dividends?: { label: string; dps: number; ex?: string }[];
  /** Share multiplier events, `[date, ratio]`. */
  splits?: [string, number][];
  provider?: { entityType: string; entityValue: string; idNotation?: number; market?: string; alt?: number[]; /** Yahoo symbol, empty when Yahoo does not know the instrument. */ yahoo?: string };
  /** False when no price source knows the instrument. */
  priced?: boolean;
}

/** Daily closes in EUR as `[YYYY-MM-DD, close]`, ascending. */
export type PriceSeries = [string, number][];

export type DocKind = 'portfolio' | 'tag' | 'view' | 'watchlist' | 'meta' | 'settings';

/** Small user-defined records: portfolios, tags, saved views, watchlists, per-holding meta. */
export interface Doc<T = any> { kind: DocKind; id: string; data: T }

export interface Filter { portfolios?: string[]; types?: string[]; tags?: string[]; isins?: string[] }
/** `icon` is `brand:<key>` or `glyph:<name>`; without it the icon follows the name. */
export interface PortfolioDoc { name: string; icon?: string }
export interface TagDoc { name: string; color: number }
export interface ViewDoc { name: string; filter: Filter }
export interface WatchlistDoc { name: string; isins: string[] }
export interface MetaDoc { tags?: string[]; note?: string; /** Fund class for the partial tax exemption, see `FundKind` in tax.ts. Unset = guessed. */ fundKind?: 'equity' | 'mixed' | 'property' | 'propertyAbroad' | 'other' }
export interface SettingsDoc { benchmarks?: string[]; /** Exemption order per year, overriding what the receipts state. */ fsa?: Record<string, number>; /** Planning inputs. */ planAllowance?: number; savingsRate?: number; expectedReturn?: number; /** Client ID of the user's own Parqet integration. */ parqetClientId?: string; /** Date of birth, optional; wealth milestones are counted from it. */ birthday?: string }
export interface SearchHit { isin: string; name: string; type: string; wkn?: string; symbol?: string }

/** Fund constituent as stored: `[isin, name, percent, country, sector]`. */
export type ConstituentRow = [string, string, number, string?, string?];
export type FundHoldings = Record<string, { at: number; rows: ConstituentRow[] }>;

/** Tax figures a broker receipt states. Pairs are `[before, after]` in EUR. */
export interface TaxMeta {
  /** Remaining exemption order (Freistellungsauftrag). */
  fsa?: [number, number];
  /** Exemption order amount filed with the broker. */
  fsaFiled?: number;
  /** Loss pot for shares and the general loss pot. */
  potStock?: [number, number];
  potOther?: [number, number];
  /** Creditable foreign withholding tax. */
  wht?: [number, number];
  /** Taxable amount of the event after partial exemption and loss offsetting. */
  base?: number;
  /** Gain or loss of a sale before offsetting. */
  gain?: number;
}
