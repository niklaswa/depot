/** Dashboard, analysis, class comparison, holding page and watchlists. */
const en: Record<string, string> = {
  // Shared figures and labels
  Portfoliowert: 'Portfolio value', Investiert: 'Invested', Gewinn: 'Gain', Verlust: 'Loss', Wert: 'Value', Anteil: 'Weight', Kurs: 'Price', Kursgewinn: 'Price gain', Dividenden: 'Dividends', Allokation: 'Allocation',
  Einstieg: 'Cost basis', Positionen: 'Positions', IZF: 'IRR', Rendite: 'Return', Gebühren: 'Fees', Nettogewinn: 'Net gain', Realisiert: 'Realised', Assetklasse: 'Asset class', Branche: 'Sector', Jahr: 'Year', Monat: 'Month',
  Quartal: 'Quarter', Wertentwicklung: 'Performance', Vergleich: 'Comparison', Prognose: 'Forecast', Analyse: 'Analysis', Sonstige: 'Other', Ergebnis: 'Result', Einsatz: 'Stake', Haltedauer: 'Holding period',
  Positionswert: 'Position value', Weniger: 'Less', Löschen: 'Delete', Anlegen: 'Create', Entfernen: 'Remove', lädt: 'loading', '1J': '1Y', '3J': '3Y',
  'Dividenden (brutto)': 'Dividends (gross)', 'Realisiert (brutto)': 'Realised (gross)', 'Zinsen (brutto)': 'Interest (gross)', 'Gebühren & Steuern': 'Fees & taxes', 'Gebühren und Steuern': 'Fees and taxes',
  '{n} Position': '{n} position', '{n} Positionen': '{n} positions', '{a} von {b}': '{a} of {b}', '{from} bis {to}': '{from} to {to}', 'Alle anzeigen': 'Show all', 'Weitere anzeigen ({n})': 'Show more ({n})',

  // Dashboard
  Zugeführt: 'Net inflow', Heute: 'Today', Gewinner: 'Winners', Verlierer: 'Losers',
  'kein Kurs': 'no price', 'seit {date}': 'since {date}', 'Guten Morgen': 'Good morning', 'Guten Tag': 'Good afternoon', 'Guten Abend': 'Good evening',
  'Dein Depot im Überblick: Wert, Rendite und was sich bewegt hat.': 'Your portfolio at a glance: value, return and what has moved.',
  'Im Plus': 'In profit', 'im Plus': 'in profit', 'nach Kursgewinn': 'by price gain', 'zum Vortag': 'vs. previous day', '{up} im Plus · {down} im Minus': '{up} up · {down} down',
  'TTWROR · IZF {irr}': 'TTWROR · IRR {irr}', 'brutto · realisiert {v}': 'gross · realised {v}', 'in {n} Assetklassen': 'in {n} asset classes', '{n} Assetklassen': '{n} asset classes',
  'Investiert {v}': 'Invested {v}', 'Realisiert {v}': 'Realised {v}', 'Maximaler Drawdown': 'Max drawdown',
  'Performance im Vergleich': 'Performance comparison', 'TTWROR im Vergleich': 'TTWROR comparison', 'Vergleichen mit …': 'Compare with …', '{name} entfernen': 'Remove {name}',
  'Gewinn im Verhältnis zum eingesetzten Kapital. Die Vergleichswerte bekommen dieselben Käufe und Verkäufe an denselben Tagen wie dein Portfolio.': 'Gain relative to the capital employed. The benchmarks get the same buys and sells on the same days as your portfolio.',
  'Wert am {date}': 'Value on {date}', 'Alle Analysen': 'All analyses', 'Top Mover': 'Top movers', 'Keine Gewinner im Zeitraum': 'No winners in this period', 'Keine Verlierer im Zeitraum': 'No losers in this period',
  'Letzte Aktivitäten': 'Recent activities', 'Verkaufte Positionen ({n})': 'Sold positions ({n})',

  // Analysis: allocation, returns, costs
  Verteilung: 'Breakdown', Weltkarte: 'World map', 'Ohne Tag': 'Untagged', 'Performance nach {dim}': 'Performance by {dim}',
  'Gewinn, TTWROR und IZF gelten für den gewählten Zeitraum und enthalten Dividenden sowie bereits verkaufte Positionen der Gruppe.': 'Gain, TTWROR and IRR apply to the selected period and include dividends as well as positions of the group that have already been sold.',
  'ETFs und Fonds zählen anteilig mit ihren heutigen Gewichten, auch für die Vergangenheit. Berechnet werden die 14 größten Gruppen.': 'ETFs and funds count pro rata with their current weights, also for the past. The 14 largest groups are calculated.',
  'Noch keine Tags angelegt. Tags erstellst du unter „Portfolios & Ansichten“ und vergibst sie auf der Seite einer Position.': 'No tags yet. Create tags under “Portfolios & views” and assign them on the page of a position.',
  'Monatsrenditen (TTWROR)': 'Monthly returns (TTWROR)', Jahresrenditen: 'Annual returns', unverändert: 'unchanged',
  'Gebühren gesamt': 'Total fees', 'Steuern gesamt': 'Total taxes', 'Erstattungen bereits abgezogen': 'Refunds already deducted', Handelsvolumen: 'Trading volume', '{p} des Handelsvolumens': '{p} of trading volume',
  'Pro Jahr': 'Per year', 'Pro Position': 'Per position', 'Alle {n}': 'All {n}',

  // Analysis: X-Ray
  'Einzeltitel im Portfolio': 'Individual holdings in the portfolio', '{n} davon hältst du auch direkt': '{n} of them you also hold directly', 'Größte 10 Titel': 'Top 10 holdings', Klumpenrisiko: 'Concentration risk',
  'Über Fonds gehalten': 'Held via funds', '{p} davon Einzeltiteln zugeordnet': '{p} of it mapped to individual holdings', 'Fonds mit vollständiger Liste': 'Funds with a full holdings list', 'Stand ab {date}': 'Data from {date} or newer',
  'Nur mit den zehn größten Titeln durchleuchtet: {funds}. Der Rest dieser Fonds steht als „Übrige Titel“ in der Liste.': 'Looked through with the ten largest holdings only: {funds}. The rest of these funds is listed as “Other holdings”.',
  'Einzeltitel ({n})': 'Individual holdings ({n})', 'Titel oder ISIN suchen': 'Search holding or ISIN', Titel: 'Holding', Direkt: 'Direct', 'Über Fonds': 'Via funds', Gesamt: 'Total',
  'nicht aufgeschlüsselt': 'not broken down', 'in 1 Fonds': 'in 1 fund', 'in {n} Fonds': 'in {n} funds', 'über {fund}': 'via {fund}', '{p} des Titels': '{p} of the holding',
  Länder: 'Countries', Branchen: 'Sectors', Währungen: 'Currencies',

  // Analysis: forecast
  'Optimistisch ({p})': 'Optimistic ({p})', 'Erwartet ({p})': 'Expected ({p})', 'Vorsichtig ({p})': 'Cautious ({p})', Optimistisch: 'Optimistic', Erwartet: 'Expected', Vorsichtig: 'Cautious',
  'Heutiger Wert plus Einzahlungen': "Today's value plus deposits", Annahmen: 'Assumptions', '10 Jahre': '10 years', '20 Jahre': '20 years', '30 Jahre': '30 years',
  'Sparrate pro Monat in Euro': 'Savings per month in euros', 'Erwartete Rendite pro Jahr in Prozent': 'Expected return per year in percent', 'Annahmen merken': 'Save assumptions',
  'Vorbelegt ist deine durchschnittliche Netto-Einzahlung der letzten zwölf Monate ({avg} pro Monat). Dein Depot hat bisher {irr} pro Jahr gebracht (IZF). Gerechnet wird ohne Inflation, Steuern und Kosten, mit gleichbleibender Rendite. Die Spanne zeigt drei Prozentpunkte mehr und weniger.':
    'Prefilled with your average net deposit over the last twelve months ({avg} per month). Your portfolio has returned {irr} per year so far (IRR). The calculation ignores inflation, taxes and costs and assumes a constant return. The range shows three percentage points more and less.',
  'Vermögen in {n} Jahren': 'Wealth in {n} years', 'Erwartet im Jahr {year}': 'Expected in {year}', 'davon eingezahlt {v}': 'of which paid in {v}', 'Dividenden pro Jahr dann': 'Dividends per year by then',
  'bei heutiger Rendite von {p}': "at today's yield of {p}", Vermögensprognose: 'Wealth forecast', Meilensteine: 'Milestones', Eingezahlt: 'Paid in', 'Dividenden pro Monat': 'Dividends per month',
  '{n} Jahr': '{n} year', '{n} Jahren': '{n} years',

  // Class comparison
  'Noch keine Positionen': 'No positions yet', 'Lohnt sich Hebeln?': 'Is leverage worth it?', 'Ergebnis mit Derivaten': 'Result with derivatives', 'Je eingesetztem Euro': 'Per euro staked', 'Alles andere': 'Everything else',
  'Gleiche Zahlungen im Index': 'Same payments in the index', 'nach {fees} Gebühren, vor Steuern': 'after {fees} in fees, before taxes', '{n} abgeschlossen, {p} im Plus': '{n} closed, {p} in profit',
  'Einsatz gesamt {v}': 'Total stake {v}', '{gain} auf {stake}': '{gain} on {stake}', 'pro Jahr aufs gebundene Kapital, Ø {v}': 'per year on the capital tied up, avg. {v}',
  'Unterm Strich im Plus.': 'In profit on balance.', 'Unterm Strich im Minus.': 'At a loss on balance.', 'Gezählt sind alle Derivate seit {date}, auch die längst verkauften.': 'This counts all derivatives since {date}, including those sold long ago.',
  'Hättest du dieselben Beträge an denselben Tagen in den Vergleichsindex gesteckt und wieder entnommen, stünden dort {same} statt {gain}.': 'Had you put the same amounts into the benchmark index and taken them out again on the same days, it would show {same} instead of {gain}.',
  'Im Schnitt lagen {capital} in Derivaten, an {days} Tagen; die Hälfte der Positionen lief höchstens {hold}.': 'On average {capital} sat in derivatives, on {days} days; half of the positions ran for {hold} at most.',
  'einen Tag': 'one day', '{n} Tage': '{n} days', 'Assetklassen im Vergleich': 'Asset classes compared', 'Je Euro': 'Per euro', 'Im Index': 'In the index',
  '{a} von {b} im Plus': '{a} of {b} in profit', 'alle offen': 'all open', 'Ø {v} gebunden': 'avg. {v} tied up', '{v} Gebühren': '{v} fees',
  'Alle Zahlen gelten seit dem ersten Kauf und enthalten verkaufte Positionen und Dividenden. Gewinn ist nach Gebühren und vor Steuern. „Je Euro“ teilt den Gewinn durch alles, was je in die Klasse geflossen ist; der IZF berücksichtigt zusätzlich, wie lange das Geld gebunden war.':
    'All figures apply since the first buy and include sold positions and dividends. Gain is after fees and before taxes. “Per euro” divides the gain by everything that ever went into the class; the IRR also takes into account how long the money was tied up.',
  '„Im Index“ zeigt, was dieselben Ein- und Auszahlungen im {name} gebracht hätten.': '“In the index” shows what the same deposits and withdrawals would have returned in the {name}.',
  'Gewinn im Zeitverlauf': 'Gain over time', 'TTWROR im Zeitverlauf': 'TTWROR over time',
  'Der TTWROR verkettet die Tagesrenditen und blendet aus, wie viel Geld jeweils investiert war. Tage ohne Bestand zählen nicht mit.': 'TTWROR chains the daily returns and ignores how much money was invested at the time. Days without holdings do not count.',
  '{name} stehen seit {date} bei -100 %: An dem Tag wurde der gesamte Bestand der Klasse wertlos, davon erholt sich ein verketteter Index nicht mehr, egal wie klein der Betrag war. Für diese Klasse sagen Gewinn und IZF mehr.':
    '{name} have been at -100 % since {date}: on that day everything held in the class became worthless, and a chained index never recovers from that, however small the amount was. For this class, gain and IRR tell you more.',
  'Gewinn pro Jahr': 'Gain per year', 'Alle Positionen: {type}': 'All positions: {type}', '{n} Positionen, {p} im Plus': '{n} positions, {p} in profit', '{from}, offen': '{from}, open', '{n} T.': '{n} d',

  // Holding page
  '{type} am {date}': '{type} on {date}', 'Für dieses Wertpapier liegen keine Kurse vor.': 'No prices are available for this security.', 'Aktivität hinzufügen': 'Add activity', 'Tags anlegen': 'Create tags',
  'Ø {v}': 'avg. {v}', '{p} auf Einstand': '{p} on cost',
  'Für dieses Wertpapier gibt es keine Kursdaten mehr. Die Bewertung nutzt die Kurse aus deinen Abrechnungen.': 'There is no price data for this security any more. The valuation uses the prices from your statements.',
  'Mindestens eine Einlieferung hat keinen Einstandskurs und wird mit dem Tageskurs bewertet. Du kannst den Kurs in der Aktivität nachtragen.': 'At least one transfer in has no cost price and is valued at the price of the day. You can add the price in the activity.',
  'Kauf oder Einlieferung': 'Buy or transfer in', 'Verkauf oder Auslieferung': 'Sell or transfer out', 'Ausgezahlt (brutto)': 'Paid out (gross)', '{n} Zahlung': '{n} payment', '{n} Zahlungen': '{n} payments',
  'Letzte 12 Monate': 'Last 12 months', 'Letzte Zahlung': 'Last payment', '{v}/Stk.': '{v}/sh.', 'Steuern darauf': 'Taxes on them', 'netto {v}': 'net {v}', 'Branchen des Fonds': 'Sectors of the fund',
  'Aktivitäten ({n})': 'Activities ({n})',

  // Watchlists
  'Neue Watchlist': 'New watchlist', 'Name der Watchlist': 'Name of the watchlist', 'Lege eine Watchlist an, um Wertpapiere zu beobachten, die du (noch) nicht hältst.': 'Create a watchlist to follow securities you do not hold (yet).',
  'Wertpapier hinzufügen': 'Add security', 'Watchlist löschen': 'Delete watchlist', '„{name}“ wird entfernt.': '“{name}” will be removed.', 'Noch keine Wertpapiere auf dieser Liste': 'No securities on this list yet',
  'im Depot': 'in portfolio', Tag: 'Day', '1 Monat': '1 month', '1 Jahr': '1 year',
  Zeitraffer: 'Time-lapse', 'Klick auf eine Position': 'Click a position', 'Jeder Punkt steht für denselben Betrag': 'Every dot stands for the same amount', '{p} des Depots': '{p} of the portfolio',
  Abspielen: 'Play', Anhalten: 'Pause', 'Nochmal abspielen': 'Play again', 'Dein Browser kann diese Animation nicht darstellen.': 'Your browser cannot show this animation.',
  'Klick auf einen Fonds oder Titel': 'Click a fund or holding', 'Die feinen Punkte sind die übrigen {n} Titel': 'The fine dots are the other {n} holdings', 'Weitere Fonds': 'Other funds', 'Direkt gehalten': 'Held directly',
  'Noch keine Aktivitäten': 'No activities yet', 'direkt gehalten': 'held directly', 'direkt und {funds}': 'directly and {funds}',
  Einstand: 'Cost', 'Deine Käufe ({n})': 'Your purchases ({n})', 'Gekauft am': 'Bought on', Kaufkurs: 'Buy price', 'Wert heute': 'Value today', Entwicklung: 'Performance', 'noch {a} von {b}': '{a} of {b} left', 'Kurs geschätzt': 'price estimated',
  'Verkäufe bauen zuerst die ältesten Käufe ab. Dividenden sind hier nicht eingerechnet.': 'Sales use up the oldest purchases first. Dividends are not included here.',
};
export default en;
