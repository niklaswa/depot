/** Banks and brokers with an icon. `match` finds the brand in a portfolio or bank name. */
export const BRANDS = {
  tr: { name: 'Trade Republic', domain: 'traderepublic.com', match: /trade\s?republic/i },
  scalable: { name: 'Scalable Capital', domain: 'scalable.capital', match: /scalable/i },
  c24: { name: 'C24', domain: 'c24.de', match: /\bc24\b/i },
  comdirect: { name: 'Comdirect', domain: 'comdirect.de', match: /comdirect/i },
  ing: { name: 'ING', domain: 'ing.de', match: /\bing\b|ing-diba/i },
  dkb: { name: 'DKB', domain: 'dkb.de', match: /\bdkb\b/i },
  consors: { name: 'Consorsbank', domain: 'consorsbank.de', match: /consors/i },
  flatex: { name: 'flatex', domain: 'flatex.de', match: /flatex/i },
  smartbroker: { name: 'Smartbroker', domain: 'smartbroker.de', match: /smartbroker/i },
  sparkasse: { name: 'Sparkasse', domain: 'sparkasse.de', match: /sparkasse/i },
  commerzbank: { name: 'Commerzbank', domain: 'commerzbank.de', match: /commerzbank/i },
  deutschebank: { name: 'Deutsche Bank', domain: 'deutsche-bank.de', match: /deutsche\s?bank/i },
  n26: { name: 'N26', domain: 'n26.com', match: /\bn26\b/i },
  parqet: { name: 'Parqet', domain: 'parqet.com', match: /parqet/i },
} as const;

export type BrandKey = keyof typeof BRANDS;
export const isBrand = (key: string): key is BrandKey => Object.prototype.hasOwnProperty.call(BRANDS, key);

/** The brand a name refers to, null when it names none. */
export const brandOf = (name: string): BrandKey | null => (Object.keys(BRANDS) as BrandKey[]).find(k => BRANDS[k].match.test(name)) ?? null;
