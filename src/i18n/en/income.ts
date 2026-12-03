/** Dividends, taxes, activities, portfolios and backups. */
const en: Record<string, string> = {
  // Shared buttons and columns
  Datum: 'Date', Typ: 'Type', Betrag: 'Amount', Kurs: 'Price', Stück: 'Shares', Gebühren: 'Fees', Notiz: 'Note', Wert: 'Value', Summe: 'Total', Aktivitäten: 'Activities',
  Löschen: 'Delete', Abbrechen: 'Cancel', Speichern: 'Save', Suchen: 'Search', Anlegen: 'Create', Öffnen: 'Open', Anzeigen: 'Show', Umbenennen: 'Rename', Wiederherstellen: 'Restore',
  Brutto: 'Gross', Netto: 'Net', Dividenden: 'Dividends',
  Januar: 'January', Februar: 'February', März: 'March', Juni: 'June', Juli: 'July', Oktober: 'October', Dezember: 'December',
  Di: 'Tu', Mi: 'We', Do: 'Th', So: 'Su',
  '{n} Position': '{n} position', '{n} Positionen': '{n} positions',
  '{n} Aktivität': '{n} activity', '{n} Aktivitäten': '{n} activities',

  // Dividends
  'Vorheriger Monat': 'Previous month', 'Nächster Monat': 'Next month', Heute: 'Today',
  'Gezahlt {b}': 'Paid {b}', 'Erwartet {b}': 'Expected {b}', 'Keine Zahlungen': 'No payments', '(erwartet)': '(expected)',
  'Gedämpfte Einträge sind erwartete Zahlungen nach den Terminen des Vorjahres.': "Dimmed entries are expected payments based on last year's dates.",
  Jahresvergleich: 'Year comparison', Monatlich: 'Monthly', Jährlich: 'Yearly', 'Kumuliert pro Jahr': 'Cumulative per year', 'Kumuliert gesamt': 'Cumulative total',
  'Dividenden kumuliert': 'Cumulative dividends',
  'Dividenden im Zeitraum': 'Dividends in period', '{n} Zahlung': '{n} payment', '{n} Zahlungen': '{n} payments',
  'Jahr {year}': 'Year {year}', 'Letzte 12 Monate': 'Last 12 months', '{amount} pro Monat': '{amount} per month',
  'Rendite auf Einstand': 'Yield on cost', 'auf Kurswert {pct}': 'on market value {pct}',
  'Prognose 12 Monate': '12-month forecast', 'auf Basis der letzten 12 Monate': 'based on the last 12 months', 'Zinsen im Zeitraum': 'Interest in period',
  Entwicklung: 'Development', 'Zeigt den oben gewählten Zeitraum.': 'Shows the period selected above.',
  'Nächste Zahlungen': 'Upcoming payments', 'Noch keine Dividenden in den letzten 12 Monaten': 'No dividends in the last 12 months yet',
  Termin: 'Date', Erwartet: 'Expected', Grundlage: 'Basis', 'um den {date}': 'around {date}',
  'Ex-Tag gemeldet': 'Ex-date announced', 'Termin des Vorjahres': "Last year's date", ', Analystenschätzung {pct} %': ', analyst estimate {pct} %',
  'Termine und Beträge stammen aus deinen eigenen Zahlungen des letzten Jahres und deinem heutigen Bestand. Wo die Kursquelle für Aktien schon einen Ex-Tag oder eine geschätzte Dividende für das neue Geschäftsjahr führt, ist das eingerechnet. Für ETFs gibt es keine gemeldeten Termine.':
    'Dates and amounts come from your own payments of the last year and your holdings today. Where the price source already lists an ex-date or an estimated dividend for the new financial year of a stock, that is included. There are no announced dates for ETFs.',
  Dividendenkalender: 'Dividend calendar', Kalender: 'Calendar', Tabelle: 'Table',
  'Nach Position': 'By position', 'Im Zeitraum': 'In period', '12 Monate': '12 months', Zahlungen: 'Payments',

  // Taxes
  Vorabpauschale: 'Advance lump sum (Vorabpauschale)', Verkäufe: 'Sales', Korrekturen: 'Corrections', Abgleich: 'Reconciliation',
  'Abgleich mit Belegen': 'Reconciliation with receipts', 'Abgleich mit dem Beleg': 'Reconciliation with the receipt',
  'Rest des Freistellungsauftrags': 'Exemption order remaining',
  'Noch keine steuerrelevanten Belege. Importiere Abrechnungen, Dividenden und Vorabpauschalen als PDF.': 'No tax-relevant receipts yet. Import statements, dividends and advance lump sums (Vorabpauschale) as PDFs.',
  'Freistellungsauftrag {year}': 'Exemption order (Freistellungsauftrag) {year}', 'Freistellungsauftrag {amount}': 'Exemption order {amount}', 'Betrag in Euro': 'Amount in euros', 'Betrag ändern': 'Change amount',
  Verbraucht: 'Used', 'von {amount} laut Beleg': 'of {amount} per receipt', 'von {amount} laut deiner Angabe': 'of {amount} as entered by you', 'von {amount} (Annahme, bitte prüfen)': 'of {amount} (assumed, please check)',
  Rest: 'Remaining', 'Aufgebraucht am': 'Used up on', 'noch nicht': 'not yet', 'nach {n} Tag im Jahr': 'after {n} day of the year', 'nach {n} Tagen im Jahr': 'after {n} days of the year',
  'Steuerpflichtig darüber': 'Taxable beyond that', 'Erträge ohne Freibetrag': 'Income not covered by the allowance',
  'Steuern gezahlt': 'Taxes paid', '{paid} abgeführt, {refunded} erstattet': '{paid} withheld, {refunded} refunded',
  'Belege mit ausgewiesenem Rest (vor allem Vorabpauschalen und alle Belege ab 2026) zählen exakt. Dazwischen ist der Verbrauch geschätzt und wird am nächsten Beleg abgeglichen. Berücksichtigt sind nur Buchungen aus Trade-Republic-Belegen, denn der Freistellungsauftrag gilt je Bank.':
    'Receipts that state the remaining amount (mainly advance lump sums and all receipts from 2026 on) count exactly. In between, usage is estimated and reconciled at the next receipt. Only transactions from Trade Republic receipts are included, because the exemption order applies per bank.',
  'Wodurch verbraucht': 'Used by', 'In diesem Jahr wurde nichts verbraucht': 'Nothing was used this year', 'Größte Verbraucher': 'Biggest contributors',
  'Steuerrelevante Buchungen {year} ({n})': 'Tax-relevant transactions {year} ({n})',
  Art: 'Type', Steuerpflichtig: 'Taxable', 'Freibetrag genutzt': 'Allowance used', 'Rest danach': 'Remaining after', Steuer: 'Tax', Quelle: 'Source', Beleg: 'Receipt', geschätzt: 'estimated',
  Verlusttöpfe: 'Loss pots', 'verrechenbar mit Aktiengewinnen': 'offsettable against stock gains', Allgemein: 'General', 'verrechenbar mit allen Erträgen': 'offsettable against all income',
  Quellensteuer: 'Withholding tax', anrechenbar: 'creditable', Stand: 'As of', 'laut letztem Beleg': 'per latest receipt',
  'Planung {year}': 'Planning {year}', 'Erwartete steuerpflichtige Erträge': 'Expected taxable income', 'bei {amount} Freistellungsauftrag': 'with an exemption order of {amount}',
  'Vorabpauschale im Januar': 'Advance lump sum in January', 'Basiszins {rate} für {year}': 'Base rate {rate} for {year}', 'nach Teilfreistellung': 'after partial exemption',
  'Bleibt ungenutzt': 'Left unused', 'Liegt über dem Freibetrag': 'Above the allowance', 'rund {amount} Steuer': 'around {amount} tax',
  'Wann er aufgebraucht ist:': 'When it is used up:',
  'Voraussichtlich gar nicht, am Jahresende bleiben rund {amount} übrig.': 'Probably not at all, around {amount} will be left at the end of the year.',
  'Schon im Januar, allein durch die Vorabpauschale deiner thesaurierenden Fonds ({amount}).': 'Already in January, from the advance lump sum of your accumulating funds alone ({amount}).',
  'Voraussichtlich im {month}.': 'Probably in {month}.',
  'Nur mit Dividenden ausnutzen:': 'Using it up with dividends only:',
  'Das geht mit dem jetzigen Depot nicht. Vorabpauschale und Zinsen ({amount}) übersteigen den Freibetrag schon für sich, jede Dividende wird voll besteuert.':
    'That is not possible with the current portfolio. Advance lump sum and interest ({amount}) already exceed the allowance on their own, every dividend is taxed in full.',
  'Nach Vorabpauschale und Zinsen bleiben {left} für Dividenden. Erwartet werden {expected} steuerpflichtig, das sind {over} zu viel.':
    'After advance lump sum and interest, {left} remain for dividends. {expected} of taxable dividends are expected, which is {over} too much.',
  'Nach Vorabpauschale und Zinsen bleiben {left} für Dividenden. Erwartet werden {expected} steuerpflichtig, es fehlen also {short}. Das entspricht rund {stocks} zusätzlicher Bruttodividende aus Aktien oder {funds} aus ausschüttenden Aktienfonds.':
    'After advance lump sum and interest, {left} remain for dividends. {expected} of taxable dividends are expected, so {short} are missing. That equals around {stocks} of additional gross dividends from stocks or {funds} from distributing equity funds.',
  'Rest nutzen ohne Dividenden:': 'Using the rest without dividends:',
  'Du könntest Kursgewinne von rund {stocks} bei Aktien oder {funds} bei Aktienfonds steuerfrei realisieren und direkt wieder kaufen.':
    'You could realise price gains of around {stocks} on stocks or {funds} on equity funds tax-free and buy back straight away.',
  Anteile: 'Shares', 'je Anteil': 'per share', 'auf den Jahresgewinn begrenzt': "capped at the year's gain",
  'Die Vorabpauschale für {prev} wird im Januar {year} gebucht. Gerechnet ist mit dem Kurs vom 1. Januar, dem Basiszins von {rate} und dem heutigen Kurs als Jahresendstand. Fällt ein Fonds bis Jahresende unter seinen Jahresanfangskurs, entfällt sie. Dividenden und Zinsen sind aus den letzten zwölf Monaten hochgerechnet. Das ist eine Schätzung und keine Steuerberatung.':
    "The advance lump sum for {prev} is booked in January {year}. It is calculated with the price on 1 January, the base rate of {rate} and today's price as the year-end value. If a fund falls below its price at the start of the year by year end, it does not apply. Dividends and interest are projected from the last twelve months. This is an estimate and not tax advice.",

  // Activities
  'Aktivität bearbeiten': 'Edit activity', 'Aktivität hinzufügen': 'Add activity', 'Aktivität löschen': 'Delete activity',
  'Die Aktivität wird entfernt und bei einem späteren Import nicht wieder angelegt.': 'The activity will be removed and not created again by a later import.',
  'Wertpapier suchen': 'Search security', 'Kurs in EUR': 'Price in EUR', 'leer = Tageskurs': "empty = day's price",
  'Betrag in EUR (leer = Stück × Kurs)': 'Amount in EUR (empty = shares × price)', 'Bruttobetrag in EUR': 'Gross amount in EUR', 'Steuern (negativ = Erstattung)': 'Taxes (negative = refund)',
  'Keine Aktivitäten gefunden': 'No activities found', 'Weitere anzeigen ({n})': 'Show more ({n})',
  'CSV exportieren': 'Export CSV', 'PDFs importieren': 'Import PDFs', 'Alle Typen': 'All types', 'Alle Jahre': 'All years', aktivitaeten: 'activities',

  // Portfolios, views, tags and backups
  'Portfolios & Ansichten': 'Portfolios & views', Ansichten: 'Views', Alles: 'Everything',
  Sicherung: 'Backup', Sicherungen: 'Backups', 'Sicherung anlegen': 'Create backup', 'Name, z. B. Vor dem Live-Sync': 'Name, e.g. Before the live sync', Sichern: 'Back up', 'Sicherung angelegt': 'Backup created',
  'Vor der Wiederherstellung': 'Before the restore', 'Vor dem Löschen eines Portfolios': 'Before deleting a portfolio',
  'Sicherung wiederherstellen': 'Restore backup', 'Sicherung wiederhergestellt': 'Backup restored', 'Aus Datei wiederherstellen': 'Restore from file',
  'Alle Aktivitäten, Portfolios, Tags, Ansichten und Watchlists werden durch den Stand vom {date} ersetzt. Der jetzige Stand wird vorher automatisch gesichert.':
    'All activities, portfolios, tags, views and watchlists will be replaced with the state from {date}. The current state is backed up automatically beforehand.',
  'Alle Aktivitäten, Portfolios, Tags, Ansichten und Watchlists werden durch die Datei vom {date} ersetzt ({n} Aktivitäten). Der jetzige Stand wird vorher automatisch gesichert.':
    'All activities, portfolios, tags, views and watchlists will be replaced with the file from {date} (activities: {n}). The current state is backed up automatically beforehand.',
  'Die Datei lässt sich nicht lesen.': 'The file cannot be read.', 'Das ist keine Sicherung von Depot.': 'This is not a Depot backup.',
  'depot-sicherung': 'depot-backup', 'Datei gespeichert': 'File saved', 'Als Datei laden': 'Download as file', Datei: 'File',
  'Lädt …': 'Loading …', 'Noch keine Sicherung angelegt': 'No backup created yet', automatisch: 'automatic',
  'Sicherung löschen': 'Delete backup', '„{name}“ vom {date} wird entfernt.': '“{name}” from {date} will be removed.', 'Sicherung gelöscht': 'Backup deleted',
  'Eine Sicherung enthält Aktivitäten, Portfolios, Tags, Ansichten und Watchlists. Kurse und Bankumsätze gehören nicht dazu, die werden neu geladen. Vor jeder Wiederherstellung und vor dem Löschen eines Portfolios legt Depot selbst eine Sicherung an. Es bleiben die letzten 12 erhalten.':
    'A backup contains activities, portfolios, tags, views and watchlists. Prices and bank transactions are not included, they are loaded again. Before every restore and before deleting a portfolio, Depot creates a backup itself. The latest 12 are kept.',
  'Position verschoben': 'Position moved',
  'Portfolio löschen': 'Delete portfolio', 'Portfolio gelöscht': 'Portfolio deleted', '„{name}“ wird entfernt.': '“{name}” will be removed.',
  '„{name}“ wird mit {n} Aktivität gelöscht. Vorher legt Depot automatisch eine Sicherung an.': '“{name}” will be deleted along with {n} activity. Depot creates a backup automatically beforehand.',
  '„{name}“ wird mit {n} Aktivitäten gelöscht. Vorher legt Depot automatisch eine Sicherung an.': '“{name}” will be deleted along with {n} activities. Depot creates a backup automatically beforehand.',
  'Icon von {name} ändern': 'Change icon of {name}', 'Icon ändern': 'Change icon', 'Portfolio umbenennen': 'Rename portfolio', 'Neues Portfolio': 'New portfolio',
  'Ein Portfolio bündelt Aktivitäten, zum Beispiel pro Depot. Beim Import und beim Anlegen einer Aktivität wählst du das Ziel.':
    'A portfolio groups activities, for example per brokerage account. You choose the target when importing and when creating an activity.',
  'Noch keine Ansicht gespeichert': 'No view saved yet', 'Ansicht löschen': 'Delete view', '„{name}“ wird entfernt. Deine Daten bleiben unverändert.': '“{name}” will be removed. Your data stays unchanged.',
  'Eine Ansicht ist ein gespeicherter Filter über Portfolios, Assetklassen und Tags. Stelle oben im Dashboard einen Filter ein und wähle „Als Ansicht speichern“. Alle Kennzahlen und Diagramme rechnen dann nur mit diesem Ausschnitt.':
    'A view is a saved filter across portfolios, asset classes and tags. Set a filter at the top of the dashboard and choose “Save as view”. All figures and charts then only use this selection.',
  '{name} löschen': 'Delete {name}', 'Tag löschen': 'Delete tag', '„{name}“ wird von allen Positionen entfernt.': '“{name}” will be removed from all positions.', 'Neuer Tag, z. B. Kernanlage': 'New tag, e.g. Core holding',
};
export default en;
