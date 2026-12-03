// Picks the issuer fetcher for a fund. All fetchers only use `fetch`, so this runs in a Worker.
import type { Constituent } from './types.ts';
import * as amundi from './amundi.ts';
import * as ishares from './ishares.ts';
import * as vaneck from './vaneck.ts';
import * as vanguard from './vanguard.ts';
import * as xtrackers from './xtrackers.ts';

export type { Constituent, FetchHoldings } from './types.ts';
export type Issuer = 'ishares' | 'amundi' | 'vanguard' | 'xtrackers' | 'vaneck';

const PATTERNS: [Issuer, RegExp][] = [
  ['ishares', /\bishares\b/i],
  ['amundi', /\b(amundi|lyxor)\b/i],
  ['vanguard', /\bvanguard\b/i],
  ['xtrackers', /\b(x-?trackers|db x-trackers)\b/i],
  ['vaneck', /\bvan ?eck\b/i],
];

/** Detects the issuer from the fund name as stored, e.g. "iShares Core MSCI World". */
export const issuerOf = (name: string): Issuer | null => PATTERNS.find(([, re]) => re.test(name))?.[0] ?? null;

/** Issuers whose holdings are addressed by an internal id that has to be looked up from the ISIN first. */
const BY_ID = { ishares, vanguard, vaneck } as const;

/**
 * Looks up the issuer's internal id for a fund, or null when the issuer works by ISIN directly.
 * The id is stable: store it and pass it to fetchFundHoldings to save the lookup request.
 */
export const resolveFundId = async (isin: string, name: string): Promise<string | null> => {
  const issuer = issuerOf(name);
  if (!issuer) throw new Error(`No holdings source for "${name}"`);
  return issuer in BY_ID ? BY_ID[issuer as keyof typeof BY_ID].resolveId(isin) : null;
};

/** Complete constituent list of a fund. `id` is an optional cached result of resolveFundId. */
export const fetchFundHoldings = async (isin: string, name: string, id?: string | null): Promise<Constituent[]> => {
  const issuer = issuerOf(name);
  // iShares and Xtrackers publish only the substitute basket of a swap fund, and the data does not say so.
  if ((issuer === 'ishares' || issuer === 'xtrackers') && /\bswap\b/i.test(name)) {
    throw new Error(`${name} (${isin}) is swap-based: only the substitute basket is published`);
  }
  switch (issuer) {
    case 'ishares':
    case 'vanguard':
    case 'vaneck': {
      const source = BY_ID[issuer];
      return id ? source.fetchHoldingsById(id, isin) : source.fetchHoldings(isin);
    }
    case 'amundi':
      return amundi.fetchHoldings(isin);
    case 'xtrackers':
      return xtrackers.fetchHoldings(isin);
    default:
      throw new Error(`No holdings source for "${name}"`);
  }
};
