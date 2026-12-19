# Streamer Stock Market

An unofficial multiplayer trading game planned for Twitch viewers on Chrome. All balances are fictional. There are no deposits, withdrawals or prizes.

## Getting started

Phase 3 runs locally with fictional markets and virtual accounts. See [PROGRESS.md](PROGRESS.md) for results and open issues, [PROJECT_SPEC.md](PROJECT_SPEC.md) for V1 and [AGENTS.md](AGENTS.md) for development conventions.

Use Node.js 24.21 and npm from this directory. The first install downloads development dependencies. No cloud account, deployment or paid service is required.

```sh
npm ci
npm run check
npm test
npm start
```

## Local multiplayer

Miniflare runs the Worker and one SQLite Durable Object at `http://127.0.0.1:8787`. The console prints fresh tokens for Luna and Moss on each launch. State persists in the ignored .local directory. Send the first authenticated request to initialise the market. Use Ctrl+C to stop. For an emergency pause restart with environment variable PAUSED set to 1. Clear it and restart to resume. Leave this development service on loopback.

Send `Authorization: Bearer <token>` for HTTP. Example PowerShell session in another terminal

```powershell
$base = 'http://127.0.0.1:8787'
$headers = @{ Authorization = 'Bearer ' + (Read-Host 'Local token') }
Invoke-RestMethod "$base/market" -Headers $headers
$payload = @{ request = [guid]::NewGuid().ToString(); order = @{ ticker = 'MINTARC'; side = 'buy'; shares = 2 } } | ConvertTo-Json
Invoke-RestMethod "$base/trade" -Headers $headers -Method Post -ContentType application/json -Body $payload
Invoke-RestMethod "$base/portfolio" -Headers $headers
```

- GET /market, /candles?ticker=MINTARC, /portfolio, /history and /leaderboard. History returns the last 100 transactions. Candles include up to 240 closed UTC minutes plus the latest bar. Prices and OHLC are fictional dollars. Volume is executed shares. Ledger amounts use cents.
- POST /estimate and /trade take an order as above. Buy orders also accept budget in cents instead of shares. Retry the same trade with its original request ID. POST /participation with `{"enabled":true}` to join both rankings or false to leave.
- Use `new WebSocket('ws://127.0.0.1:8787/socket', ['market', token])` for read-only market snapshots. Each connection receives the latest full state, then updates on ticks and fills. Close when unused. On reconnect refetch candles and portfolio. Treat expired validUntil, non-open status or disconnection as unavailable.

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
game.trade('player', 'order-1', { ticker: 'MINTARC', side: 'buy', budget: 50000 })
console.log(game.portfolio('player'), game.history('player'))
game.close()
```

The default SQLite database is in memory. Pass a file path to Economy to persist sessions. Create each account once. Use a distinct request ID per trade or playback sample and reuse it on retries. Amounts are cents, quantities are whole shares and times are UTC epoch milliseconds. Budget buys take the largest affordable whole quantity within the specified budget and reject fills exceeding available cash.

Economy settings and shared accounting live in ledger.ts. The standalone economy.ts adapter takes trusted simulation inputs. The Worker never accepts player IDs, prices or reward claims as authoritative client inputs. Twitch authentication and playback detection remain outside Phase 3.
