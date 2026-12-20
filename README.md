# Twitch Trader | Invite-only beta

Load the extracted **Twitch-Trader-Beta.zip** using Load unpacked in Chrome or Brave developer mode. Use only one build at a time because the application ID is shared. Refresh Twitch, click the graph and sign in. The hosted build uses HTTPS and WSS and requires no local server. Run `npm run build:beta` to rebuild from source. The following local instructions apply only to the development build.

### Owner operations

Use the Workers Free account, Wrangler login and wrangler.jsonc for the separate beta Worker. After deployment, run `.\Set-Beta.ps1 -ClientId YOUR_ID -Logins 'login1,login2'` in PowerShell to replace the entire invitation list. The masked prompt checks each login with Twitch and writes BETA_AUTH to Cloudflare. It uses the last local ranking snapshot if present, otherwise the seed. Rerun after refreshing ranks. No local credentials or starter accounts are accepted by the hosted build.

The store sign-in screen offers Try demo. Temporary guests share an isolated simulated market with labelled bots. Allow time for candles to accumulate after an idle start. End demo removes the guest early. Sessions expire after 30 minutes.

For linked accounts use Portfolio > Delete account and confirm with DELETE. For support requests verify control of the linked Twitch identity before assisting. Never request passwords or tokens. Check for missed rounds and separately handle invitations and support mail. Shared chart history remains. Deleting the game account leaves the Twitch account intact.

Before switching rounds, set the Worker secret ARCHIVED_ROUNDS to a comma-separated list of every non-default round, including the current and proposed names. Keep this list on rollback. Deletion includes shared automatically and skips the active round during archive cleanup. Retry failed deletions before changing rounds.

For a fresh beta ledger use the Worker dashboard to add or change the **MARKET_ROUND** secret to a new lowercase handle such as beta-002 and deploy. Record the previous value (initially shared) to restore it. Reconnect after changing rounds. This preserves old data and stops its ticks. Keep a separate release namespace. Set TEST_BOTS to 0 to disable simulated orders, or PAUSE to 1 to pause trading in wrangler.jsonc before redeployment. Only the operator can change these settings. Bots use the same ledger while a client is connected. Their activity is marked and volume is separate.

# Streamer Stock Market

An unofficial multiplayer trading game planned for Twitch viewers on Chrome. All balances are fictional. There are no deposits, withdrawals or prizes.

## Getting started

The local beta preview provides a local Chrome Manifest V3 extension and a four-tab trading interface. See [PROGRESS.md](PROGRESS.md) for results and open issues, [PROJECT_SPEC.md](PROJECT_SPEC.md) for V1 and [AGENTS.md](AGENTS.md) for development conventions.

## Load the Chrome extension

1. Keep the local backend running at http://127.0.0.1:8787. If stopped, run `npm start` from the repository after installing dependencies.
2. Open `chrome://extensions` in Chrome and turn on Developer mode. Choose **Load unpacked** and select the **chrome-extension** directory containing manifest.json. If using Twitch-Trader.zip, extract it first.
3. Reload existing Twitch tabs. Click the line graph on the top navigation bar or hover over a stream and click it beside the player controls. A listed channel opens its Trade view. Other pages open Market.
4. Drag the title bar, resize from any edge or corner and use the title bar buttons to minimise, restore or close. The browser saves the last size and position.

This is a development build. It needs the local server and does not use a hosted service. The default extension uses Luna's simulated account. The SIM badge means viewer counts and prices are simulated even when streamer names are real. No real viewing rewards or Twitch login are active by default.

Under the chart, Top traders ranks the selected stock by all-time realised profit plus current position P&L at estimated liquidation value. Holders ranks open positions by shares. The tables show opted-in users and your own unranked private row. Public Twitch names remain disabled in the private launcher.

For a one-session live check, a single Twitch login in .local/test-channel adds a 21st channel on the next ranked Twitch startup. A successful check consumes the file. The temporary listing expires on the first successful Helix refresh after 15 minutes or on restart. Existing positions become sell-only. Helix price check prints the TB difference versus an unchanged audience with identical market noise and holdings. The first sample sets a baseline.

## Local beta checks

In PowerShell set `$env:BETA_LIMITS='1'` before starting the server to rehearse a two-socket beta. The default preview keeps the existing local limits. Each roughly one-minute reporting window allows up to 48 requests and pauses admissions at 2,500 market row reads. New accounts and writes also pause at 32 market row writes. In-flight queries and alarms can cross thresholds. The counters are local estimates and reset on restart. Use a fresh shell for normal development.

Run `npm test` for the 4/24/64-player bursts and overload check. For the optional 70-second socket test and accelerated two-day retention check run `$env:BETA_SOAK='1'; node --test --test-name-pattern='beta soak|two days' backend.test.ts` in PowerShell. Tests use disposable local storage. See PROGRESS.md for measured limits and remaining release blockers.

## Development

Use Node.js 24.21 and npm from this directory. The first install downloads development dependencies. No cloud account, deployment or paid service is required.

```sh
npm ci
npm run check
npm test
npm run test:ui
npm run build:extension
npm start
```

The UI test uses installed Microsoft Edge in headless mode. Set TRADER_BROWSER to chrome to use installed Chrome instead. For the extension test, run `npx playwright-core install chromium --no-shell` once and run `npm run test:extension`. The test uses a disposable Chrome for Testing profile, a local package copy pointed at a disposable port, an intercepted Twitch fixture and a temporary database. Rebuild after code changes and reload the extension. Packaging uses Windows tar.exe or zip on other systems.

## Streamer selection

The [TwitchTracker ranking](https://twitchtracker.com/channels/ranking/english/personality) covers 30 days. Its [public API](https://twitchtracker.com/api) exposes individual channel summaries. The backend selects the 20 best overall ranks among the English-language candidates in roster.ts, including offline channels. It cannot guarantee the exact full-site top 20. Ranks are refreshed daily. A failure keeps the previous roster. Run `npm run refresh:roster` before starting for a manual refresh. The ranked preview persists in .local/preview-ranked. Set FICTIONAL_ONLY=1 for the offline fictional fixture with no ranking requests.

In Twitch extension mode Helix resolves logins to user IDs and polls streams about every ten seconds while connected and every minute when idle. Those IDs identify stocks across rank changes. Ranked simulation uses logins. Dropped positions remain available to sell from Portfolio. Never reuse a rank as the key to a holding.

## Local multiplayer

Open [Luna's preview](http://127.0.0.1:8787/) and optionally [Moss's preview](http://127.0.0.1:8787/?player=Moss) in a second tab. Both are fictional local test identities. Select a stock to open Trade. The chart starts with two hours of simulated prices. Trade markers, volume, history and rankings use only confirmed local orders. The chart overlay can be dragged or hidden.

Buy by entering TBucks (TB) or picking a size, then confirm in the order ticket. The presets select an amount without executing. Sell by TBuck proceeds or percentage, including 100% to close. The order unit button switches sell modes. Portfolio values use the executable sale price. The daily timer starts with the first fill. Leaderboard participation is opt-in.

Miniflare runs the Worker and one SQLite Durable Object at `http://127.0.0.1:8787`. The console prints fresh tokens for Luna and Moss on each launch. State persists in the ignored .local directory. Send the first authenticated request to initialise the market. Use Ctrl+C to stop. For an emergency pause restart with environment variable PAUSED set to 1. Clear it and restart to resume. Leave this development service on loopback.

Send `Authorization: Bearer <token>` for HTTP. Example PowerShell session in another terminal

```powershell
$base = 'http://127.0.0.1:8787'
$headers = @{ Authorization = 'Bearer ' + (Read-Host 'Local token') }
Invoke-RestMethod "$base/market" -Headers $headers
$payload = @{ request = [guid]::NewGuid().ToString(); order = @{ ticker = 'XQC'; side = 'buy'; tbCents = 1000 } } | ConvertTo-Json
Invoke-RestMethod "$base/trade" -Headers $headers -Method Post -ContentType application/json -Body $payload
Invoke-RestMethod "$base/portfolio" -Headers $headers
```

- GET /market, /candles?ticker=MINTARC, /portfolio, /history and /leaderboard. History returns the last 100 transactions. Candles include up to 240 closed UTC minutes plus the latest bar. Prices and OHLC are in TBucks. Volume is executed shares. Ledger amounts use hundredths of a TBuck. GET /view batches the requested tab's data.
- POST /estimate and /trade take an order as above. Buy orders also accept budget in cents instead of shares. Retry the same trade with its original request ID. POST /participation with `{"enabled":true}` to join both rankings or false to leave.
- Use `new WebSocket('ws://127.0.0.1:8787/socket', ['market', token])` for read-only market snapshots. Each connection receives the latest full state, then updates on ticks and fills. Close when unused. On reconnect refetch candles and portfolio. Treat expired validUntil, non-open status or disconnection as unavailable.

## Optional Twitch integration

The default server and tests need no Twitch account. Run `node --test twitch.test.ts` for an isolated provider simulation. All external provider calls in that suite are intercepted. The standalone preview is disabled in Twitch mode.

### Live Chrome test on Windows

1. Enable two-factor authentication and [register a dedicated Twitch application](https://dev.twitch.tv/console/apps). Use a unique name, choose the relevant game category and select Confidential for the server-side code exchange. Add the exact redirect URL below. Click Manage and generate a Client Secret once. Keep it private. [Twitch registration instructions](https://dev.twitch.tv/docs/authentication/register-app/).
2. Stop any preview using port 8787. Double-click Start-Twitch.cmd here. Enter the Client ID and the masked Client Secret in that window. They go to Node over standard input and must be entered again after shutdown. The launcher never writes credentials to a file. Keep the same secret for these tests because changing it changes the account lookup key.
3. Wait for Helix ready and keep the terminal open. Load or reload the unpacked chrome-extension folder and refresh Twitch. Click the graph and Connect Twitch Account. Authorize on Twitch. Check the signed-in username, absence of SIM, 20 listings and live status after one minute. Prices are always fictional. Public names and playback reports are disabled in this launcher. The private test uses .local/twitch-ranked and separate portfolios from the demo.
4. If login fails, check the exact callback and extension ID. If an app check fails, share only the error text. Never share a secret, grant code, callback containing query parameters or session token. Close the terminal to stop. Run npm start to return to simulation.

For the optional extension OAuth path use TWITCH_ENABLED=1 and TWITCH_EXTENSION=1 with server-only TWITCH_CLIENT_ID and TWITCH_CLIENT_SECRET. Register `https://cbgjdmjgokagefbcbnlmpjiapelbokib.chromiumapp.org/twitch` as the exact redirect. Leave TWITCH_LISTINGS unset for the ranked feed. Open the extension and select Connect Twitch Account. This setup needs an authorised app and live verification. Never put Twitch credentials in the package.

For local OAuth testing with a registered confidential app, set TWITCH_ENABLED to 1 and supply TWITCH_CLIENT_ID and TWITCH_CLIENT_SECRET through the server process environment. Keep secrets out of the repository, browser and logs. The exact callback is `http://127.0.0.1:8787/oauth/callback`. Confirm Twitch accepts and registers this loopback URI before testing. Start with `npm start` and open `http://127.0.0.1:8787/oauth/start` in the same browser that will complete consent.

This requests basic identity without email access. The local callback returns a private game session in JSON for API testing. Treat it like a password. Use it as the bearer token above. One session per account lasts at most 50 minutes. Reauthorise after a restart. A keyed lookup of the permanent user ID links the account in .local/twitch. Changing the app secret changes that lookup. Authenticated POST /disconnect removes the link and participation and attempts Twitch revocation. Reconnecting after unlinking creates a new account.

Additional settings are off by default. Review the open policy and deletion issues in PROGRESS.md before enabling them.

- TWITCH_LISTINGS accepts a JSON mapping of existing fictional tickers to distinct Twitch user ID strings. Profiles refresh once per minute. Active audiences are polled every ten seconds. Unmapped stocks remain simulated. Market status stays stale until the first complete refresh.
- TWITCH_PUBLIC_NAMES set to 1 permits the existing participation endpoint for signed-in players. Public rankings still require individual opt-in.
- TWITCH_REWARDS set to 1 enables authenticated POST /playback. With opt-in, the extension reports playback state once per minute for mapped channels independently of the market window. The sampler requires an advancing live video with infinite duration. Real viewing eligibility remains unverified.

## Standalone simulation

```sh
node simulate.ts
node --test market.test.ts economy.test.ts
```

The first table covers 24 hours without orders. The second covers 30 days of synthetic order pressure. Prices are fictional dollars. Changes and volatility are fractions (0.01 means 1%). dailyRms is the square root of summed squared tick returns divided by days under the square root. Transition moves exclude simultaneous orders.

Tune pricing and timing in market.ts. Keep the refresh interval a multiple of the tick interval. simulate.ts supplies repeatable fictional inputs. Its seed is for testing only.

## Local economy

Run this example in `node --experimental-strip-types --input-type=module` via standard input or put it in a local .ts file beside economy.ts.

```ts
import { Economy } from './economy.ts'
const game = new Economy()
game.create('player')
game.trade('player', 'order-1', { ticker: 'MINTARC', side: 'buy', tbCents: 10000 })
console.log(game.portfolio('player'), game.history('player'))
game.close()
```

The default SQLite database is in memory. Pass a file path to Economy to persist sessions. Create each account once. Use a distinct request ID per trade or playback sample and reuse it on retries. Times are UTC epoch milliseconds. For TBuck orders, tbCents specifies exact cost or proceeds. Fractional quantities use one million lots per share. Selling by lots closes partial or complete positions. The older whole-share API remains available for compatibility.

Economy settings and shared accounting live in ledger.ts. The standalone economy.ts adapter takes trusted simulation inputs. The Worker never accepts player IDs, prices or reward amounts as authoritative client inputs.

## Beta 0.7.1

Reload beta-extension and refresh Twitch. Enable Quick Buy to execute a preset immediately. Leave it off to preview the amount. Drag the chart or use its slider to browse history. The 10s view holds one hour. Twitch can repeat a viewer count across polls.

Market cap uses a fixed illustrative supply of one million shares. Hourly turnover counts each fill once across accounts, with simulated volume identified separately. ATH starts from retained candles on upgrade and persists within the market round. Buyer photos use available Twitch profiles for your own and publicly participating accounts. Missing photos use fallback markers. Under Callouts, a position worth strictly over 1,000 TB on liquidation permits a 160-character post per stock every five minutes.
Run npm run build:store to rebuild store/Upload.zip for the private Chrome Web Store draft. Only upload that ZIP. See store/Submission.md for listing materials and OAuth setup. The assigned item ID needs backend and Twitch registration before review.

### Hosted registration
The registered store ID is nkiophgiipichpccejbjepknlfnebaej. Keep both exact Twitch callbacks registered. Each sign-in is bound to its originating build. A deployment may require another sign-in.

The hosted Worker defaults to the verified invite list. Only OPEN_BETA=1 opts into first-come admission. Leave it unset until launch approval. Up to 100 linked Twitch accounts per MARKET_ROUND, including existing accounts, can be admitted. Bots do not consume seats. Unlinking frees the link. Closing open registration restores invite-only login. The two concurrent beta connections are independent of this count. Before opening, validate sustained capacity, provide a clear full-capacity message in the next store build, and resolve privacy and provider gates.
