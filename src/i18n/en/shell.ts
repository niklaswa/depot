/** App frame: navigation, search, sign-in, account, shared controls, charts, world map, milestones. */
const en: Record<string, string> = {
  // Navigation and page headers
  Analyse: 'Analysis', Aktivitäten: 'Activities', Dividenden: 'Dividends', 'Portfolios & Ansichten': 'Portfolios & views', Ansichten: 'Views', Bankkonto: 'Bank account', Konto: 'Account', Verwalten: 'Manage', Mehr: 'More',
  'Allokation, Rendite und Prognose deines Depots.': 'Allocation, returns and forecast of your portfolio.',
  'Alle Käufe, Verkäufe und Ausschüttungen.': 'All buys, sells and distributions.',
  'Ausschüttungen pro Monat und Jahr und was als Nächstes kommt.': 'Distributions per month and year, and what is coming next.',
  'Freistellungsauftrag, Verlusttöpfe und steuerrelevante Buchungen.': 'Exemption order, loss pots and tax-relevant transactions.',
  'Portfolios, Tags und gespeicherte Ansichten verwalten.': 'Manage portfolios, tags and saved views.',
  'Wertpapiere, die du im Auge behältst.': 'Securities you keep an eye on.',
  'Abrechnungen als PDF einlesen oder aus Parqet übernehmen.': 'Read statements as PDF or bring them over from Parqet.',
  '1J': '1Y', '3J': '3Y', '5J': '5Y',

  // Filter
  'Ansicht speichern': 'Save view', 'Name der Ansicht': 'Name of the view', 'Ansicht gespeichert': 'View saved', Assetklassen: 'Asset classes',
  '{n} Position': '{n} position', '{n} Positionen': '{n} positions', 'Als Ansicht speichern': 'Save as view', Zurücksetzen: 'Reset',
  'Gefilterte Ansicht': 'Filtered view', 'Gesamtes Depot': 'Entire portfolio',

  // Quick search
  'Strg K': 'Ctrl K', 'Suchen …': 'Search …', Suchen: 'Search', Schnellsuche: 'Quick search', 'Position oder Seite suchen': 'Search position or page',
  Positionen: 'Positions', Beobachtet: 'Watched', Seiten: 'Pages', 'Seite öffnen': 'Open page', verkauft: 'sold', Wertpapier: 'Security',
  'Nichts gefunden für „{q}“': 'Nothing found for “{q}”', wählen: 'select', öffnen: 'open', schließen: 'close',

  // Sign-in and landing
  Anmelden: 'Sign in', 'Konto erstellen': 'Create account', Abmelden: 'Sign out',
  'Abgebrochen oder kein passender Passkey auf diesem Gerät.': 'Cancelled, or no matching passkey on this device.',
  'Melde dich mit dem Passkey an, den du für Depot angelegt hast.': 'Sign in with the passkey you created for Depot.',
  'Du brauchst kein Passwort. Dein Gerät legt einen Passkey an, mit dem du dich künftig anmeldest.': 'You do not need a password. Your device creates a passkey that you sign in with from now on.',
  'Dein Name': 'Your name', 'Dieser Browser unterstützt keine Passkeys.': 'This browser does not support passkeys.',
  'Warte auf Passkey …': 'Waiting for passkey …', 'Mit Passkey anmelden': 'Sign in with passkey', 'Passkey anlegen': 'Create passkey',
  'Trade Republic per PDF': 'Trade Republic via PDF',
  'Abrechnungen, Sparpläne, Dividenden und Steuerbelege einfach hineinziehen. Die PDFs bleiben auf deinem Gerät.': 'Just drop in statements, savings plans, dividends and tax documents. The PDFs stay on your device.',
  'Rendite, die stimmt': 'Returns you can trust',
  'Wertentwicklung, IZF, TTWROR, Drawdown und der Vergleich mit MSCI World, DAX oder jedem anderen Wertpapier.': 'Performance, IRR, TTWROR, drawdown and the comparison with MSCI World, DAX or any other security.',
  'X-Ray für ETFs': 'X-ray for ETFs',
  'Sieh, welche Einzeltitel, Länder und Branchen wirklich in deinen Fonds stecken, und wo sich Positionen überschneiden.': 'See which individual stocks, countries and sectors are really inside your funds, and where positions overlap.',
  'Dividenden im Blick': 'Dividends at a glance',
  'Zahlungen pro Monat und Jahr, Rendite auf den Einstand und ein Kalender für die nächsten zwölf Monate.': 'Payments per month and year, yield on cost and a calendar for the next twelve months.',
  'Vorschau mit Beispieldaten': 'Preview with sample data', 'Dein Depot auf einen Blick': 'Your portfolio at a glance',
  'Portfolio-Tracker für Aktien, ETFs und Krypto: Wertentwicklung, Dividenden, Allokation und Steuern in einer Übersicht. Kostenlos, ohne Passwort und ohne Broker-Zugangsdaten.': 'Portfolio tracker for stocks, ETFs and crypto: performance, dividends, allocation and taxes in one overview. Free, without a password and without broker credentials.',
  'Kostenlos starten': 'Start for free', Beispieldepot: 'Sample portfolio', 'Mit einem Konto verwaltest du dein eigenes.': 'With an account you manage your own.',
  'Du siehst ein Beispieldepot. Mit einem Konto verwaltest du dein eigenes.': 'You are looking at a sample portfolio. With an account you manage your own.',

  // Account
  Geburtsdatum: 'Date of birth', 'freiwillig, für die Meilensteine unter Bankkonto': 'optional, for the milestones under Bank account',
  'Konto löschen': 'Delete account', 'Konto endgültig löschen': 'Delete account permanently',
  'Dein Konto wird mit allen Aktivitäten, Tags und Passkeys endgültig gelöscht. Das lässt sich nicht rückgängig machen.': 'Your account will be deleted permanently, with all activities, tags and passkeys. This cannot be undone.',
  'Passkey hinzugefügt.': 'Passkey added.', 'Nicht hinzugefügt (abgebrochen oder auf diesem Gerät schon vorhanden).': 'Not added (cancelled, or already present on this device).',
  'Weiteren Passkey hinzufügen': 'Add another passkey',
  'iPhone-App': 'iPhone app', 'Mit einem Code meldest du die App ohne Passkey an. Er gilt fünf Minuten und nur einmal.': 'A code signs the app in without a passkey. It is valid for five minutes and only once.',
  'Code für die App': 'Code for the app', 'Code anzeigen': 'Show code', 'verbunden am {from}, zuletzt aktiv am {last}': 'connected on {from}, last active on {last}', Trennen: 'Disconnect',

  // Status, prices, offline
  'Portfolio wird geladen': 'Loading portfolio', 'Wird geladen': 'Loading', Design: 'Theme', 'Neu laden': 'Reload', 'noch nie': 'never',
  'Offline, Stand von {time}': 'Offline, as of {time}', 'Kurse werden geladen, noch {n} Wertpapiere': 'Loading prices, {n} securities left', 'Kurse von {time}': 'Prices from {time}',
  'Kurse aktualisieren': 'Refresh prices', 'Aktualisiere …': 'Refreshing …', 'Kurse aktualisiert': 'Prices updated', 'Kurse sind schon aktuell': 'Prices are already up to date',
  'Ohne Verbindung lassen sich keine Kurse laden': 'Prices cannot be loaded without a connection',
  'Du siehst den Stand von {time}. Änderungen und neue Kurse gibt es wieder mit Verbindung.': 'You are looking at the state of {time}. Changes and new prices are back once you are connected.',
  'Du bist offline. Änderungen sind erst mit Verbindung möglich.': 'You are offline. Changes are possible once you are connected again.',
  'Keine Verbindung zum Server. Bitte später erneut versuchen.': 'No connection to the server. Please try again later.',
  'Eine neue Version von Depot ist da.': 'A new version of Depot is available.',
  'Da ist etwas schiefgelaufen.': 'Something went wrong.', 'Die Ansicht konnte nicht dargestellt werden. Deine Daten sind davon nicht betroffen.': 'This view could not be displayed. Your data is not affected.',
  'Aktivität gespeichert': 'Activity saved', 'Aktivität gelöscht': 'Activity deleted', 'Weitere Depots': 'Other portfolios', 'Mein Portfolio': 'My portfolio',

  // Dialogs and shared controls
  Speichern: 'Save', Löschen: 'Delete', Abbrechen: 'Cancel', Schließen: 'Close', Entfernen: 'Remove',
  'Name, WKN oder ISIN': 'Name, WKN or ISIN', 'Keine Einträge': 'No entries',
  'Icon wählen': 'Choose icon', Automatisch: 'Automatic', 'Banken und Broker': 'Banks and brokers', Symbole: 'Symbols',
  Ordner: 'Folder', Geldbörse: 'Wallet', Kurs: 'Price', Anteile: 'Shares', Münze: 'Coin', Stern: 'Star', Flagge: 'Flag', Etikett: 'Label', Balken: 'Bars', Kalender: 'Calendar',

  // Charts
  '{n} Tsd.': '{n}k', '{from} bis {to}': '{from} to {to}', 'Auswahl aufheben': 'Clear selection', 'Bereich im Diagramm ziehen, um ihn zu messen': 'Drag across the chart to measure a span',
  Vollbild: 'Full screen', 'Vollbild verlassen': 'Exit full screen', 'Vollbild verlassen (Esc)': 'Exit full screen (Esc)', Diagramm: 'Chart', Summe: 'Total', Sonstige: 'Other',

  // Themes
  Klassisch: 'Classic', Hell: 'Light', Mitternacht: 'Midnight', Papier: 'Paper', Weihnachten: 'Christmas',

  // World map
  Nordamerika: 'North America', Europa: 'Europe', 'Asien und Pazifik': 'Asia and Pacific', 'Übrige Welt': 'Rest of the world',
  'Weltkarte der Verteilung nach Ländern: {list}': 'World map of the allocation by country: {list}', 'Ohne festen Ort auf der Karte: {list}': 'Without a fixed place on the map: {list}', 'und {n} weitere': 'and {n} more',

  // Milestones
  Meilensteine: 'Milestones', 'Mit {age}': 'At {age}', Heute: 'Today', Depot: 'Portfolio', Guthaben: 'Cash', 'Geburtsdatum ändern': 'Change date of birth',
  'Mit deinem Geburtsdatum siehst du hier, wie viel du an jedem Geburtstag insgesamt hattest. Die Angabe ist freiwillig.': 'With your date of birth you see here how much you had in total on each birthday. Giving it is optional.',
  'Gesamtvermögen aus Depot und Guthaben am jeweiligen Geburtstag, darunter die Veränderung zum Eintrag davor. Die Daten beginnen am {date}.': 'Total wealth from portfolio and cash on each birthday, below it the change from the entry before. The data starts on {date}.',
  'Der nächste Meilenstein ist dein {age}. Geburtstag am {date}.': 'The next milestone is when you turn {age}, on {date}.',
};
export default en;
