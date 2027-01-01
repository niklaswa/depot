export type Lang = 'de' | 'en';

/**
 * Names that arrive as data in German (countries, regions, sectors, currencies), in English.
 * Anything missing here is shown as it came.
 */
const DATA_EN: Record<string, string> = {
  'Zinsen': 'Interest',
  // Countries and regions
  USA: 'USA', 'Vereinigte Staaten': 'United States', Deutschland: 'Germany', Japan: 'Japan', Großbritannien: 'United Kingdom', 'Vereinigtes Königreich': 'United Kingdom', Kanada: 'Canada', Frankreich: 'France', Schweiz: 'Switzerland',
  Australien: 'Australia', Niederlande: 'Netherlands', China: 'China', Taiwan: 'Taiwan', Indien: 'India', Südkorea: 'South Korea', 'Korea, Republik': 'South Korea', Korea: 'South Korea', Brasilien: 'Brazil', 'Saudi-Arabien': 'Saudi Arabia',
  Südafrika: 'South Africa', Mexiko: 'Mexico', Italien: 'Italy', Spanien: 'Spain', Schweden: 'Sweden', Dänemark: 'Denmark', Norwegen: 'Norway', Finnland: 'Finland', Belgien: 'Belgium', Österreich: 'Austria', Irland: 'Ireland',
  Portugal: 'Portugal', Polen: 'Poland', Griechenland: 'Greece', Türkei: 'Turkey', Israel: 'Israel', Singapur: 'Singapore', Hongkong: 'Hong Kong', 'Hong Kong': 'Hong Kong', Neuseeland: 'New Zealand', Indonesien: 'Indonesia',
  Thailand: 'Thailand', Malaysia: 'Malaysia', Philippinen: 'Philippines', Vietnam: 'Vietnam', 'Vereinigte Arabische Emirate': 'United Arab Emirates', Katar: 'Qatar', Kuwait: 'Kuwait', Chile: 'Chile', Kolumbien: 'Colombia',
  Peru: 'Peru', Argentinien: 'Argentina', Ägypten: 'Egypt', Ungarn: 'Hungary', Tschechien: 'Czechia', 'Tschechische Republik': 'Czechia', Luxemburg: 'Luxembourg', Bulgarien: 'Bulgaria', Russland: 'Russia', Bermuda: 'Bermuda',
  'Cayman Inseln': 'Cayman Islands', Kaimaninseln: 'Cayman Islands', 'Kayman Inseln': 'Cayman Islands', Jersey: 'Jersey', Rumänien: 'Romania', Island: 'Iceland', Pakistan: 'Pakistan', Nigeria: 'Nigeria', Marokko: 'Morocco',
  Kasachstan: 'Kazakhstan', Liechtenstein: 'Liechtenstein', Zypern: 'Cyprus', Malta: 'Malta', Curaçao: 'Curaçao', Panama: 'Panama', Macau: 'Macao', Liberia: 'Liberia',
  Europa: 'Europe', Euroland: 'Eurozone', Eurozone: 'Eurozone', Asien: 'Asia', Nordamerika: 'North America', International: 'International', Schwellenländer: 'Emerging markets', Welt: 'World', Krypto: 'Crypto',
  Barmittel: 'Cash', 'Barmittel und sonst. VM': 'Cash and other assets', Unbekannt: 'Unknown', Sonstige: 'Other', Sonstiges: 'Other', Weitere: 'Other', Diverse: 'Various', 'diverse Branchen': 'Various sectors',
  // Sectors and fund categories
  'Chemie / Pharma / Gesundheit': 'Chemicals / Pharma / Health', 'Energie / Rohstoffe': 'Energy / Commodities', Handel: 'Retail', Bauindustrie: 'Construction',
  'IT/Telekommunikation': 'IT/Telecommunications', Finanzen: 'Financials', Finanzsektor: 'Financials', Gesundheitswesen: 'Health care', Energie: 'Energy', Immobilien: 'Real estate', Versorger: 'Utilities', Rohstoffe: 'Materials',
  Industrie: 'Industrials', Konsumgüter: 'Consumer goods', 'Konsumgüter zyklisch': 'Consumer discretionary', 'Konsumgüter nicht-zyklisch': 'Consumer staples', Informationstechnologie: 'Information technology', Technologie: 'Technology',
  Telekommunikation: 'Telecommunications', Telekomdienste: 'Telecom services', Software: 'Software', 'Computer Hardware': 'Computer hardware', Medien: 'Media', 'Medien/Entertainment/ Freizeit': 'Media/Entertainment/Leisure',
  Unterhaltung: 'Entertainment', Freizeitartikel: 'Leisure products', Kraftfahrzeugindustrie: 'Automotive', 'Transport / Verkehrssektor': 'Transportation', 'Onlinehandel und -verkauf': 'Online retail',
  'Einzelhandel Verbraucherelektronik': 'Consumer electronics retail', 'Casinos/Glücksspiel': 'Casinos/Gambling', Halbleiter: 'Semiconductors', Banken: 'Banks', Versicherungen: 'Insurance', Pharma: 'Pharmaceuticals',
  'Aktien China': 'Equities China', 'Aktien Deutschland': 'Equities Germany', 'Aktien Dividendenstrategie': 'Equities dividend strategy', 'Aktien Emerging Markets': 'Equities emerging markets', 'Aktien Europa': 'Equities Europe',
  'Aktien International': 'Equities global', 'Aktien Schwellenländer': 'Equities emerging markets', 'Aktien USA': 'Equities USA', 'Branche: Alternative Energien Aktien': 'Sector: Alternative energy equities',
  'Branche: Gesundheit Aktien': 'Sector: Health care equities', 'Branche: Technologie & Telekom Aktien': 'Sector: Technology & telecom equities',
  // Currencies
  Euro: 'Euro', 'US-Dollar': 'US dollar', 'Britische Pfund': 'British pound', 'Pfund Sterling': 'Pound sterling', 'Japanische Yen': 'Japanese yen', 'Schweizer Franken': 'Swiss franc', 'Kanadische Dollar': 'Canadian dollar',
  'Hongkong-Dollar': 'Hong Kong dollar', 'Hongkong Dollar': 'Hong Kong dollar', 'Australische Dollar': 'Australian dollar', 'Schwedische Kronen': 'Swedish krona', 'Schwedische Krone': 'Swedish krona', 'Dänische Kronen': 'Danish krone',
  'Norwegische Kronen': 'Norwegian krone', 'Norwegische Krone': 'Norwegian krone', 'Bulgarische Lew': 'Bulgarian lev', 'Brasilianische Real': 'Brazilian real', 'Chilenischer Peso': 'Chilean peso',
  'Chinesischer Renminbi Yuan': 'Chinese yuan', 'Indische Rupie': 'Indian rupee', 'Indonesische Rupiah': 'Indonesian rupiah', 'Israelischer Neuer Shekel': 'Israeli new shekel', 'Katar-Riyal': 'Qatari riyal',
  'Kolumbianischer Peso': 'Colombian peso', 'Kuwait-Dinar': 'Kuwaiti dinar', 'Malaysische Ringgit': 'Malaysian ringgit', 'Mexikanische Peso Nuevo': 'Mexican peso', 'Neuer Taiwan-Dollar': 'New Taiwan dollar',
  'Neuseeland-Dollar': 'New Zealand dollar', 'Philippinischer Peso': 'Philippine peso', 'Polnischer Zloty': 'Polish zloty', 'Saudi-Arabischer Saudi Riyal': 'Saudi riyal', 'Singapur-Dollar': 'Singapore dollar',
  'Südafrikanischer Rand': 'South African rand', 'Südkoreanischer Won': 'South Korean won', 'Thailändischer Baht': 'Thai baht', 'Tschechische Kronen': 'Czech koruna', 'Türkische Lira': 'Turkish lira',
  'Ungarische Forint': 'Hungarian forint', 'Vereinigte Arabische Emirate Dirham': 'UAE dirham',
};

const PREFIX_EN: [string, string][] = [['Barmittel und Sonstiges in ', 'Cash and other assets in '], ['Übrige Titel in ', 'Other holdings in ']];

/** A country, region, sector or currency name in the given language. */
export function dataName(name: string, lang: Lang): string {
  if (lang === 'de') return name;
  const hit = DATA_EN[name];
  if (hit) return hit;
  for (const [de, en] of PREFIX_EN) if (name.startsWith(de)) return en + name.slice(de.length);
  return name;
}

/** Picks the language from a browser or request language tag. */
export const langOf = (tag: string | null | undefined): Lang => (/^de\b/i.test(tag ?? '') ? 'de' : 'en');
