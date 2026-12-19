# Streamer Stock Market

An unofficial multiplayer trading game planned for Twitch viewers on Chrome. All balances are fictional. There are no deposits, withdrawals or prizes.

## Getting started

Phase 1 is a local simulation. See [PROGRESS.md](PROGRESS.md) for results and open issues, [PROJECT_SPEC.md](PROJECT_SPEC.md) for V1 and [AGENTS.md](AGENTS.md) for development conventions.

Use Node.js 24.21 or later from this directory. No packages, credentials or network access are required.

```sh
node simulate.ts
node --test market.test.ts
```

The first table covers 24 hours without orders. The second covers 30 days of synthetic order pressure. Prices are fictional dollars. Changes and volatility are fractions (0.01 means 1%). dailyRms is the square root of summed squared tick returns divided by days under the square root. Transition moves exclude simultaneous orders.

Tune pricing and timing in market.ts. Keep the refresh interval a multiple of the tick interval. simulate.ts supplies repeatable fictional inputs. Its seed is for testing only. No player accounts, extension or server exist yet.
