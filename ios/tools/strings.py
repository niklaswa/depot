#!/usr/bin/env python3
"""Writes Depot/Localizable.xcstrings from the table below. German is the source language."""
import json, os

EN = {
    '%@ Stk. · %@': '%1$@ sh. · %2$@',
    '%@ · %lld im Plus, %lld im Minus': '%1$@ · %2$lld up, %3$lld down',
    '1J': '1Y', '3J': '3Y',
    'Abmelden': 'Sign out', 'Aktie': 'Stock', 'Aktien': 'Stocks', 'Aktivitäten': 'Activities', 'Alle': 'All', 'Alle anzeigen': 'Show all',
    'Anleihe': 'Bond', 'Anleihen': 'Bonds', 'Ansicht': 'View', 'Anteil am Depot': 'Share of portfolio', 'Art': 'Type', 'Aufteilung': 'Allocation',
    'Auslieferung': 'Transfer out', 'Bankkonten': 'Bank accounts', 'Basis': 'Base', 'Beträge verbergen': 'Hide amounts', 'Beträge zeigen': 'Show amounts',
    'Bewegung heute': 'Movers today', 'Bitte melde dich erneut an.': 'Please sign in again.', 'Branche': 'Sector', 'Brutto': 'Gross', 'Code': 'Code',
    'Dein Depot\nauf einen Blick': 'Your portfolio\nat a glance', 'Deine Position': 'Your position', 'Depot': 'Depot', 'Depot %@': 'Portfolio %@',
    'Derivat': 'Derivative', 'Derivate': 'Derivatives',
    'Die Anmeldung mit Passkey hat nicht geklappt. Du kannst stattdessen einen Code von der Website nutzen. (%lld)': 'Signing in with a passkey did not work. You can use a code from the website instead. (%lld)',
    'Die letzten %lld Aktivitäten. Ältere findest du auf der Website.': 'The latest %lld activities. Older ones are on the website.',
    'Dieser Passkey passt nicht.': 'This passkey does not match.', 'Dieses Gerät abmelden?': 'Sign out this device?',
    'Dividende': 'Dividend', 'Dividenden': 'Dividends', 'Dividenden %@': 'Dividends %@', 'Einlieferung': 'Transfer in', 'Einsatz': 'Invested', 'Einstieg': 'Cost basis',
    'Erträge': 'Income', 'Erträge %@': 'Income %@', 'Fehler %lld': 'Error %lld', 'Fonds': 'Funds', 'Gebühren und Steuern': 'Fees and taxes',
    'Gerät koppeln': 'Link device', 'Gesamtvermögen': 'Net worth', 'Geschlossene Positionen (%lld)': 'Closed positions (%lld)', 'Gewinn': 'Gain',
    'Größte Zahler': 'Top payers', 'Guthaben %@': 'Cash %@', 'Handel': 'Trades', 'Heute': 'Today', 'IZF · größter Rückgang %@': 'IRR · max drawdown %@',
    'Import, Steuern und weitere Analysen findest du auf der Website.': 'Import, taxes and more analysis are on the website.',
    'Importiere deine Belege auf der Website, dann erscheint dein Depot hier.': 'Import your statements on the website and your portfolio shows up here.',
    'Jahr': 'Year', 'Kauf': 'Buy', 'Keine Daten': 'No data', 'Keine Verbindung. Es wird der letzte Stand gezeigt.': 'No connection. Showing the last known state.',
    'Konto': 'Account', 'Krypto': 'Crypto', 'Kurs': 'Price', 'Kurse von %@': 'Prices from %@', 'Kursgewinn': 'Price gain',
    'Letzte Aktivitäten': 'Recent activities', 'Letzte Zahlungen': 'Recent payments', 'Mehr': 'More',
    'Mit Code von der Website koppeln': 'Link with a code from the website', 'Mit Passkey anmelden': 'Sign in with passkey', 'Monat': 'Month', 'Monate %@': 'Months %@',
    'Name': 'Name', 'Name oder ISIN': 'Name or ISIN', 'Noch keine Aktivitäten': 'No activities yet', 'Noch keine Dividenden': 'No dividends yet', 'Positionen': 'Holdings',
    'Portfoliowert': 'Portfolio value', 'Pro Jahr': 'Per year', 'Realisiert': 'Realized', 'Region': 'Region', 'Reihe': 'Series', 'Rendite': 'Return', 'Rendite pro Jahr': 'Return per year',
    'Sobald Ausschüttungen oder Zinsen gebucht sind, erscheinen sie hier.': 'Distributions and interest show up here once they are booked.',
    'Sonstiges': 'Other', 'Sortierung': 'Sort', 'Steuern': 'Taxes', 'TTWROR': 'TTWROR', 'Tag': 'Day', 'Unerwartete Antwort': 'Unexpected response',
    'Verbinden': 'Connect', 'Verkauf': 'Sell', 'Verlauf nicht geladen': 'History not loaded', 'Website öffnen': 'Open website', 'Weitere': 'Other', 'Wert': 'Value',
    'Wertentwicklung, Dividenden und Kurse, direkt aus deinem Depot auf %@.': 'Performance, dividends and prices, straight from your portfolio on %@.',
    'Zinsen': 'Interest', 'Lädt': 'Loading', 'Deine Käufe': 'Your purchases', 'noch %@ von %@': '%1$@ of %2$@ left', 'Weniger anzeigen': 'Show less', 'Alle %lld Käufe anzeigen': 'Show all %lld purchases',
    'Wie sich jeder Kauf seit dem Kauftag entwickelt hat. Verkäufe bauen zuerst die ältesten Käufe ab.': 'How each purchase has done since the day you bought. Sales use up the oldest purchases first.',
    'Dividenden,\ndie mitwachsen': 'Dividends\nthat grow with you', 'Ausschüttungen pro Monat und Jahr und deine größten Zahler.': 'Payouts per month and year, and your biggest payers.',
    'Sieh, wo dein\nGeld steckt': 'See where your\nmoney is', 'Aufteilung nach Art, Region und Branche, über alle Positionen.': 'Allocation by type, region and sector across all holdings.',
    'Ohne Passwort,\nohne Broker-Login': 'No password,\nno broker login', 'Du meldest dich mit deinem Passkey an. Die Zugangsdaten deines Brokers braucht die App nie.': 'You sign in with your passkey. The app never needs your broker credentials.', 'Beispieldepot ansehen': 'View sample portfolio', 'Beispieldepot verlassen': 'Leave sample portfolio', 'Zurück': 'Back', 'gesamt %@': 'total %@', 'kein Kurs': 'no price', 'netto %@': 'net %@', 'noch nie': 'never',
    'seit Beginn': 'since start', 'seit Kauf': 'since purchase', 'verkauft am %@': 'sold on %@', 'zu %@': 'vs %@',
    'Öffne auf der Website dein Konto und tippe auf „Code anzeigen“.': 'Open your account on the website and tap “Show code”.',
    'Allzeithoch': 'All-time high', 'Höchststand': 'High', 'Zeitraffer': 'Time-lapse', 'Sieh zu, wie dein Depot gewachsen ist': 'Watch how your portfolio has grown',
    'Eingezahlt': 'Invested', 'Tippe auf eine Position': 'Tap a holding', 'Jeder Punkt steht für denselben Betrag': 'Every dot stands for the same amount',
    'Anhalten': 'Pause', 'Abspielen': 'Play', 'Wo dein Geld steckt': 'Where your money is', 'Dreh den Globus oder tippe auf ein Land': 'Spin the globe or tap a country',
    'Jeder helle Punkt steht für denselben Betrag': 'Every bright dot stands for the same amount',
    'Übersicht': 'Overview',
    'Geht auch per Schütteln.': 'Shaking the phone works too.', 'Buchungen abgleichen': 'Sync transactions',
    'Holt neue Käufe, Dividenden und Zinsen.': 'Fetches new buys, dividends and interest.',
    'Hinterlege Handynummer und PIN, danach reicht ein Tipp.': 'Save your phone number and PIN, after that one tap is enough.',
    'Lese Buchungen …': 'Reading transactions …', 'Melde an …': 'Signing in …',
    'Bestätige die Anmeldung in der Trade-Republic-App.': 'Confirm the sign-in in the Trade Republic app.',
    'Gib den Code aus deiner Authenticator-App ein.': 'Enter the code from your authenticator app.',
    'Die Anmeldung wurde nicht rechtzeitig bestätigt.': 'The sign-in was not confirmed in time.',
    'Alles aktuell, nichts Neues.': 'All up to date, nothing new.', '1 neue Buchung übernommen.': '1 new transaction added.',
    '%lld neue Buchungen übernommen.': '%lld new transactions added.', 'Keine Verbindung.': 'No connection.',
    'Senden': 'Send', 'Jetzt aktualisieren': 'Update now', 'Einrichten': 'Set up', 'Zugangsdaten ändern': 'Change credentials',
    'Zugangsdaten entfernen': 'Remove credentials', 'Handynummer': 'Phone number', 'PIN': 'PIN', '+49 …': '+49 …', '4 Ziffern': '4 digits',
    'Speichern': 'Save', 'Abbrechen': 'Cancel', 'Trade Republic': 'Trade Republic',
    'Beides liegt nur im Schlüsselbund dieses iPhones. Zum Anmelden geht es verschlüsselt über %@ an Trade Republic und wird dort nicht gespeichert. Jede Anmeldung bestätigst du in der Trade-Republic-App.': 'Both are kept only in the keychain of this iPhone. To sign in they travel encrypted via %@ to Trade Republic and are not stored there. You confirm every sign-in in the Trade Republic app.',
    'X-Ray': 'X-Ray', 'Welche Einzeltitel in deinen Fonds stecken': 'The single stocks inside your funds', 'Titel oder ISIN': 'Name or ISIN',
    'Einzeltitel': 'Single stocks', '%lld davon hältst du auch direkt': '%lld of them you also hold directly', 'Größte 10 Titel': 'Top 10 holdings', 'Klumpenrisiko': 'Concentration',
    'Über Fonds': 'Through funds', '%@ davon Einzeltiteln zugeordnet': '%@ of it mapped to single stocks', 'Vollständige Listen': 'Complete lists', '%lld von %lld': '%1$lld of %2$lld',
    'Stand ab %@': 'As of %@ or newer', 'Fonds im Depot': 'Funds in the portfolio', 'Verteilung': 'Breakdown', 'Länder': 'Countries', 'Branchen': 'Sectors', 'Währungen': 'Currencies',
    'Treffer (%lld)': 'Results (%lld)', 'über %@': 'through %@', 'nicht aufgeschlüsselt': 'not broken down', 'in 1 Fonds': 'in 1 fund', 'in %lld Fonds': 'in %lld funds',
    'Tippe auf einen Fonds oder Titel': 'Tap a fund or a holding', 'Die feinen Punkte sind die übrigen %lld Titel': 'The fine dots are the other %lld holdings',
    'Weitere Fonds': 'Other funds', 'Direkt gehalten': 'Held directly', '%@ des Depots': '%@ of the portfolio', 'Nochmal abspielen': 'Play again',
    'direkt gehalten': 'held directly', 'direkt und %@': 'directly and %@',
    'Die %lld größten von %lld Titeln. Die Suche findet alle.': 'The %1$lld largest of %2$lld holdings. Search finds all of them.', 'Die %lld größten von %lld Treffern.': 'The %1$lld largest of %2$lld results.',
    'Nur mit den zehn größten Titeln durchleuchtet: %@. Der Rest steht als „Übrige Titel“ in der Liste.': 'Looked through with the ten largest holdings only: %@. The rest is listed as “Other holdings”.',
    # Messages the server sends in German
    'Nicht bei Trade Republic angemeldet.': 'Not signed in to Trade Republic.',
    'Trade Republic hat die Anmeldung abgelehnt. Prüfe Handynummer und PIN.': 'Trade Republic rejected the sign-in. Check phone number and PIN.',
    'Die Anmeldung ist abgelaufen, bitte neu starten.': 'The sign-in has expired, please start again.',
    'Der Code ist ungültig oder abgelaufen.': 'The code is invalid or has expired.', 'Unbekannte Position': 'Unknown holding',
}

here = os.path.dirname(os.path.abspath(__file__))
unit = lambda v: {'stringUnit': {'state': 'translated', 'value': v}}
# German gets explicit entries as well, so the app bundle carries both languages and iOS offers both in Settings.
strings = {k: {'localizations': {'de': unit(k), 'en': unit(v)}} for k, v in sorted(EN.items())}
with open(os.path.join(here, '..', 'Depot', 'Localizable.xcstrings'), 'w') as f:
    json.dump({'sourceLanguage': 'de', 'strings': strings, 'version': '1.0'}, f, ensure_ascii=False, indent=2)
    f.write('\n')
print(len(strings), 'keys')
