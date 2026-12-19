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

## Verification and next task

Reviewed linked sources and checked quota arithmetic. No runtime, OAuth, browser or load testing performed.

**Phase 1 first task** — Create a standalone TypeScript simulation with central configuration, 20 fictional stocks, a seeded generator and a pure 10-second pricing step. Run a repeatable 24-hour no-trader scenario with changing audiences and live/offline transitions. Assert identical replay, finite positive prices and measurable movement, then record volatility and transition results before testing trading pressure and manipulation. No network, UI or deployment.
