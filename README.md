# Depot

A self-hosted portfolio tracker for stocks, ETFs and crypto. It runs as a single Cloudflare Worker with a D1 database, signs you in with a passkey and keeps broker credentials out of the picture: you import receipts, the app does the maths.

![Dashboard with sample data](docs/dashboard.png)

![iOS app with sample data](docs/app.png)

## What it does

- **Performance that adds up.** Value over time, time-weighted return (TTWROR), money-weighted return (IRR), drawdown, and a comparison against MSCI World, S&P 500, DAX or any other instrument.
- **Trade Republic and comdirect by PDF.** Drop statements, savings plan receipts, dividends and tax documents into the browser. The PDFs are parsed on your device and never uploaded.
- **X-Ray for funds.** See which single stocks, countries and sectors sit inside your ETFs, where positions overlap, and a world map of where the money actually is. The full constituent lists are fetched from the issuers (iShares, Vanguard, Amundi, Xtrackers, VanEck) for every fund somebody holds and refreshed monthly.
- **Dividends.** Payments per month and year, yield on cost and a calendar for the next twelve months.
- **Taxes (Germany).** Exemption order, loss pots, advance lump sum (Vorabpauschale) and a planner for using the allowance.
- **Market overview.** Heatmap of the largest shares, movers of the day, 52-week highs and lows, sectors with valuation, and market news for the S&P 500, STOXX Europe 600, DAX and other indices.
- **Bank accounts.** Balances and transactions through PSD2 (Enable Banking) or CSV, total wealth across depot and cash, and milestones per birthday.
- **Live quotes.** Daily closes plus the running day, refreshed on a schedule and whenever the page is open.
- **Works offline.** Installable PWA that shows the last known state without a connection.
- **Backups.** Snapshots of all activities with one-click restore.
- **Native iOS app** in [`ios/`](ios), using this Worker as its backend.
- **German and English.** The website follows the browser language and can be switched in the account dialog, the app follows the language set for it in iOS Settings.

## How it is built

| Part | Where | Notes |
| --- | --- | --- |
| Web app | `src/` | React 19 single-page app, built with Vite, charts with ECharts |
| API and cron | `worker/` | Cloudflare Worker, D1 for storage, passkeys via SimpleWebAuthn |
| Shared logic | `shared/` | Portfolio model, tax rules, parsers; used by the browser, the Worker and the scripts |
| iOS app | `ios/` | SwiftUI and Swift Charts, talks to `/api/app` |
| Scripts | `scripts/` | Local imports and fund constituents |

The portfolio model lives in `shared/calc.ts` and is the single source of truth: the browser runs it for the web app, the Worker runs it for the iOS app.

Prices and master data come from the public onvista API, addressed by ISIN. Logos are fetched server side and cached in D1, so the logo service never sees a visitor.

## Running it

```bash
npm install
```

```bash
npm run dev
```

`npm run dev` serves the built app from `dist/` on port 8787 with a local D1 database, so run `npx vite build` first. Secrets for local use go into `.dev.vars`:

```
APP_PASSWORD=...     # bearer token for the scripts
SESSION_SECRET=...   # signs session cookies
```

Deploying builds the web app and publishes the Worker:

```bash
npm run deploy
```

## iOS app

The app is generated with [XcodeGen](https://github.com/yonaskolb/XcodeGen):

```bash
cd ios && xcodegen
```

The Apple team that signs the app is read from `ios/Local.xcconfig`, which is not in the repository; copy `ios/Local.xcconfig.example` and set your team.

It signs in with the same passkey as the website. For that the Worker serves `/.well-known/apple-app-site-association`, listing the app IDs from `APPLE_APP_IDS` (`TEAMID.top.niklas.depot`), set with `npx wrangler secret put APPLE_APP_IDS` and in `.dev.vars` for local use. Without a passkey, a one-time code from the account dialog on the website links a device instead. The sign-in screen also opens the sample portfolio without an account; debug builds start in it with the launch argument `-demo YES`.

## Privacy

There is no tracking and no third-party script. Broker logins are never stored: Trade Republic data arrives as PDFs or through a session you confirm in the broker's app, bank data through a consent you grant at your bank. Every account's data is separated by user.

## License

[MIT](LICENSE)
