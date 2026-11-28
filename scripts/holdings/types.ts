/** One constituent of a fund as published by its issuer. */
export interface Constituent {
  /** ISIN when the issuer publishes one. */
  isin?: string;
  name: string;
  /** Weight in percent of the fund, e.g. 5.62. */
  pct: number;
  /** Country name or ISO code as published. */
  country?: string;
  sector?: string;
  /** ISO currency code. */
  currency?: string;
}

/** Returns the complete constituent list of the fund, or throws when the issuer has no data for it. */
export type FetchHoldings = (isin: string) => Promise<Constituent[]>;
