# Phase 2 complete — local transaction engine

Implemented economy.ts and economy.test.ts with Node's built-in SQLite. Local files support restart recovery. Immediate transactions serialise writers across connections. Market impact, positions, cash and the replayable receipt commit together. Successful trades are limited to five per second per account by default.

## Accounting decisions

- Whole shares or buy budgets. Integer cents, rounded up on purchases and down on sales after pricing the entire fill. Allocate pooled cost to partial sales by nearest cent using integer arithmetic. Realised plus unrealised equals equity less starting cash and viewing credits.
- Anchor the first cycle immediately before the first successful trade. Later openings use the last persisted market state strictly before each personal UTC boundary. Events at the boundary belong to the new cycle. Before any mutation, reconstruct the latest opening from the unchanged holdings and cash if necessary. No per-player timers.
- Daily percentage equals 100 × (equity − opening equity − cycle credits) / (opening equity + cycle credits). Credits count as capital for the whole period regardless of arrival time. Zero capital gives no percentage.
- One playback clock per account. Require consecutive eligible samples at most 75 seconds apart. Award $100 per ten eligible minutes, capped at $3,000 per UTC calendar day independently of trading cycles. Eligibility is simulated until Phase 4.

## Manipulation investigation

At the opening price, buying 97 MINTARC cost $9,896.33. Multiplying the last quote by the position suggested $173.14 profit. The actual sale returned $9,876.55. Valuing every holding at its full executable exit quote shows the correct $19.78 loss both before and after selling. This includes spread and depth in daily and all-time equity. Splitting orders across all 20 stocks produced no self-marking gains in the test.

**Open risk for competitive rankings.** Two accounts buying 90 MINTARC each and exiting in purchase order transferred $288.21 profit to the first at a $325.49 loss to the second. Combined wealth fell $37.28. Exit valuation fixes single-account inflation but cannot prevent coordinated transfers. Review abuse controls before public ranking. No changes to Phase 1 pricing.

## Verification and limits

Node 24.21.0 passed 22/22 tests (14 economy, 8 market). Covered cross-thread duplicate orders and races for cash and holdings, injected rollback, file reopen, four missed cycles, exact boundaries, partial sales, reward timing, duplicate tabs, UTC cap, percentage returns, manipulation and 1,000 seeded mixed steps. Two initial restart test cleanup failures were fixed by making close idempotent. No cloud or real playback tests. Local mark and receipt logs grow without retention limits and are unsuitable for direct free-tier deployment.

## Next task — Phase 3, not started

Isolate local SQLite access behind a storage interface and run the same transaction and restart cases against a local SQLite Durable Object. Preserve boundary marks and atomic receipts while batching market writes. No public deployment.

# Phase 1 complete — local simulation

Implemented market.ts, simulate.ts and market.test.ts. Twenty fictional tickers use three liquidity depths. A 10-second step combines weak log-price mean reversion, independent noise and live volatility. Fresh minute samples compare viewers with an adaptive live-only baseline and the previous live sample. Offline gaps preserve the baseline. Orders move a separate bounded inventory curve. Execution averages the curve across each order with a provisional 0.1% half-spread. All flow is synthetic.

## Verification

Node 24.21.0 ran both CLI scenarios and passed 8/8 tests. Seed 42 produced the following results.

- 24 hours without orders, 172,800 stock ticks. Identical replay, all stocks moved, minimum low-to-high range 5.48%, daily realised volatility 6.60–6.73%, largest live/offline move 0.13%.
- 30 days with alternating pressure and quiet periods, 5,184,000 stock ticks. Prices stayed between $70.43 and $135.04 (rounded), daily realised volatility 6.74–10.07%, largest tick 1.33%.
- Tested audience sensitivity, depth, saturation, invalid inputs, splitting and reversing orders, 500 random closed trading sequences and 500 ten-minute launch trades. Fixed-reference round trips lost spread. Launch trades showed both gains and losses.

Volatility limits are provisional simulation checks. These scenarios cannot rule out every exploit. Persistent net demand can saturate impact. A large order can temporarily inflate marked wealth relative to liquidation value. Check ranking manipulation and rounding when accounts exist. Floating-point quotes are for simulation only. Phase 0 restrictions still apply to real integrations.

# Phase 0 feasibility report

**Review complete. Proceed with fictional Phase 1 only.** The proposed stack is technically plausible for a small beta. Live data rights, viewing incentives and integration permissions remain open. No code, credentials, deployment or spending.

## Product and platform gates

- **Competition.** [SteamerStocks](https://stockexchange.gg/faq) describes virtual Twitch trading with $100,000 starting funds. The archived [Twitch Stocks](https://github.com/chrisleee/twitch-stocks) used audience performance. Focus V1 on in-player access and a shared hybrid market. These examples establish precedent only, without evidence of approval or current usage.
- **Real data blocked pending clearance.** The [Twitch Developer Services Agreement](https://legal.twitch.com/legal/developer-agreement) §VI covers derived insights and restricts third-party sharing. Its storage rule allows a narrow 24-hour cache without onward sharing unless rights or authorisation apply. Before using real data, obtain written clarification and any required permission for historical viewer baselines, persistent derived candles, public stock names, leaderboard identities and processing by the hosting provider. Aggregation and player opt-in alone do not settle these rights. Use synthetic data meanwhile.
- **Rewards and page controls.** [Twitch’s engagement guidance](https://help.twitch.tv/s/article/how-to-handle-view-follow-bots?language=en_US) prohibits artificial view inflation. It does not clearly resolve capped rewards for ordinary muted playback. Confirm this use before enabling rewards. Never auto-open streams or coordinate viewing. The [Terms of Service](https://legal.twitch.com/en/legal/terms-of-service) restrict modifications and interference. Confirm permission for injected controls before Phase 6, preserve ads and playback, and review the working name against [brand guidance](https://www.twitch.tv/p/brand/) before publication.
- **Privacy.** Explain playback detection even while the panel is closed, obtain informed consent, transmit minimal eligibility signals and avoid browsing histories. Default public rankings off. Document purposes, processors, retention and deletion. On revocation invalidate sessions, unlink identity and delete covered data as required by §VI, including on user request. Resolve applicable launch-region and minors’ privacy obligations before beta.
- **Distribution.** [Chrome Web Store policies](https://developer.chrome.com/docs/webstore/program-policies/policies) allow consideration of prize-free simulations. Keep currency non-redeemable. Disclose the single purpose and playback monitoring prominently in the listing and UI, publish a matching privacy policy and request only necessary Twitch and backend access. Store approval is uncertain. [Developer registration](https://developer.chrome.com/docs/webstore/register) has a one-time fee for new publishers, separate from hosting.

## Technical decisions to validate in later phases

- [Get Streams](https://dev.twitch.tv/docs/api/reference/streams) accepts up to 100 user IDs. Request 100 results for the 20–50 listings in one server call per minute with an app token. Treat failed or incomplete refreshes as stale. Viewer count cannot establish individual playback.
- Use [Chrome Identity](https://developer.chrome.com/docs/extensions/reference/api/identity) with [Twitch authorisation code flow](https://dev.twitch.tv/docs/authentication/getting-tokens-oauth/). Register the exact HTTPS backend callback, bind random single-use state to the initiating client, exchange codes server-side and return only a short-lived, single-use session handoff to the fixed extension redirect. Verify client and user IDs. [Validate](https://dev.twitch.tv/docs/authentication/validate-tokens/) at startup and hourly for maintained sessions. Avoid email and unrelated scopes.
- Bundle compiled TypeScript and chart code locally under [MV3](https://developer.chrome.com/docs/extensions/develop/migrate/what-is-mv3). Retain the [Apache 2.0 licence](https://github.com/tradingview/lightweight-charts/blob/master/LICENSE) and NOTICE, show [TradingView attribution and link](https://tradingview.github.io/lightweight-charts/docs) on the chart.

## £0 hosting feasibility

[Workers Free](https://developers.cloudflare.com/workers/platform/limits/) allows 100,000 requests/day and 10 ms HTTP CPU per request. [Durable Objects Free](https://developers.cloudflare.com/durable-objects/platform/pricing/) separately allows 100,000 requests, 13,000 GB-s, 5 million row reads and 100,000 row writes daily. [SQLite storage](https://developers.cloudflare.com/durable-objects/platform/limits/) is limited to 1 GB per object and 5 GB per account.

Use one authoritative SQLite Durable Object with WebSocket broadcasts. A continuously active object at 0.125 GB estimates 10,800 GB-s/day. At 8,640 ticks/day, per-stock persistence takes 172,800–432,000 writes. Instead test one packed market snapshot per tick plus one alarm scheduling write, about 17,280 writes/day before trades, indexes, rewards and cleanup. Preserve exact boundary marks for P&L. Alarms count as requests. Outbound socket messages are free. Even 70 continuous viewers sending one HTTP heartbeat/minute exceed Workers Free at 100,800/day.

In Phase 3 measure write amplification, storage growth, CPU and heartbeat load. Cap admissions and pause before exhaustion. Test alarm recovery and stale-state rejection. Stay on Free with no automatic upgrades. Capacity remains unproven.

## Phase 0 verification

Reviewed linked sources and checked quota arithmetic. No runtime, OAuth, browser or load testing performed.
