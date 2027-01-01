import shell from './en/shell.ts';
import overview from './en/overview.ts';
import income from './en/income.ts';
import accounts from './en/accounts.ts';
import common from './en/common.ts';
import market from './en/market.ts';

/** English texts by their German source text. Later files win when a key repeats. */
const en: Record<string, string> = { ...shell, ...overview, ...income, ...accounts, ...market, ...common };
export default en;
