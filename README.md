# Streamer Stock Market

An unofficial multiplayer trading game planned for Twitch viewers on Chrome. All balances are fictional. There are no deposits, withdrawals or prizes.

## Getting started

Phase 2 runs locally with fictional markets and virtual accounts. See [PROGRESS.md](PROGRESS.md) for results and open issues, [PROJECT_SPEC.md](PROJECT_SPEC.md) for V1 and [AGENTS.md](AGENTS.md) for development conventions.

Use Node.js 24.21 or later from this directory. No packages, credentials or network access are required.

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

The economy settings live in economy.ts. The host supplies synthetic market updates and trusted playback eligibility. No browser, authentication, network service or deployment is included.
