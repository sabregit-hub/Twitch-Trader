# Clean launch — launch-001

Cloudflare Worker 1a26a856 runs launch-001 with live bots off. Previous shared ledger archived in place, paused and retained for rollback and account erasure. Keep both names in ARCHIVED_ROUNDS. Old sessions expire. Fresh accounts receive 10,000 TB when connecting. Store listing currently 0.7.4.

Passed four targeted tests covering isolation, rollback, seats, demo and erasure. Hosted demo showed a labelled bot and its token failed on live. Signed store build reconnected FundedRS, verified 10,000 TB, zero P&L, no holdings or history, both rankings empty, 20 stocks, changing prices and a valid quote. No orders submitted. All listed channels showed offline.

Next task is to verify viewer-count changes when a listed channel is live. Use revised demo-only bot wording at the next store update.

# 0.7.5 — deployed Worker and local Brave beta

Shared 1% default, 0.5/1/2/5% presets and 0–50% custom tolerance stored locally. Normal orders use the displayed estimate. Quick Buy requests a fresh estimate on click. The ledger compares exact average fill prices atomically, including the original protection on retries. Old clients remain supported. Old servers reject protected orders. No priority fees or bribes.

Strict checks, 55 backend and simulation tests, three Chrome tests and one UI test passed. Worker 82daef10 deployed. Hosted demo rejected an adverse quote and filled a protected 5 TB buy once across a retry. Verified balance, isolation and session cleanup. Rebuilt beta-extension and ZIP, reloaded Brave, confirmed version 0.7.5 and refreshed Twitch directory button. No live player trades placed. Next task is owner testing on the linked account. Google submission 0.7.4 untouched.

## Phase 8 — public beta 0.7.4 pending Google review

Worker 967d87a4 deployed on Free, open to 50 linked Twitch accounts per round, one panel each. Store distribution public, all regions, free. Google confirmed submission. Automatic publication disabled. Staging expires 30 days after approval.

Strict checks, 54 engine/backend, three Chrome and one UI test passed. Local open-mode burst with synthetic identities confirmed 50 simultaneous sockets and 150 fills with identical updates, positive cash and correct holdings. Hosted support, privacy and OAuth start returned 200, anonymous portfolio 401. No sustained production load test. Daily limits can still interrupt play. No custom slippage guard or priority fees.

Next task is to check Google's decision and resolve Twitch branding and data permissions before manual publication. Check signed install when available and monitor daily usage. Deletion and re-entry can reset starting funds.

## Previous private draft 0.7.3

Uploaded and verified the package, listing and reviewer instructions. Worker e918eee7 hosts the isolated 30-minute demo, updated privacy and support pages and confirmed account deletion. Live access remains FundedRS only. No submission or paid changes.

Passed type checks, 53 engine/backend tests, three Chrome tests and one UI test. Hosted guest bought 5 TB, balance changed, live access failed and ending the demo invalidated the token. Linked erasure tested locally across rounds and restart with synthetic accounts only. Signed store installation remains untested.

Next task is publisher review of the three Google data-use certifications and Twitch branding and data permissions, then obtain approval for private review with publication deferred. Maintain ARCHIVED_ROUNDS before switching ledgers. Assess fresh starting balances after deletion and rejoining before opening access.

## Previous draft — public information pages live

Worker c23b0611 serves /privacy and /support without sign-in on the existing free beta host. Google verified the publisher email and saved both URLs and free, private distribution. No submission, certification, paid change or new account access. Type checks, dry run and two targeted hosted tests passed. Live GET matched the HTML, HEAD returned 200, POST returned 405 and anonymous market requests returned 401.

Google's only listed draft blocker was the data-use certification. The 100-account opening remains disabled.

# Private beta — store OAuth and admission

Google saved draft 0.7.2 (nkiophgiipichpccejbjepknlfnebaej), description, Games category, English, icon, three screenshots and promo. Twitch shows both exact redirects. Worker b8cf12b2 deployed invite-only. Checked both OAuth start URLs live, denied unknown origin and anonymous access. Strict checks and 51 tests passed including simulated exchange, origin mismatch, concurrent final seat and restart. OPEN_BETA is disabled. The limit of 100 linked humans per round is independent of two simultaneous beta sockets.

Next task is to finalise privacy contact and retention/deletion, provider clearance and reviewer access before submission. Check signed extension login when available. Test sustained connection capacity and improve full-beta feedback before enabling wider registration. No public release.

# Private Chrome Web Store preparation — 0.7.2 draft

Owner session showed live audience changes and bot turnover. Exact per-tick attribution and sustained capacity remain unverified. Built store/Upload.zip with icons, no development key and a runtime OAuth redirect. Listing-kit.zip contains simulated screenshots, promo, privacy draft and submission instructions. Strict checks and both MV3 tests passed. Extracted store ZIP launched in Chrome for Testing and generated the correct test redirect. No dashboard upload, submission or deployment.

Next task is to obtain the draft item ID. Pair the authorised origin and redirect end-to-end while retaining unpacked beta access. Resolve reviewer access, privacy hosting, deletion, data permissions and tester eligibility before review. Keep the existing two-socket limit.

# Phase 7 — private beta 0.7.1

Deployed Worker 8f770796 with the existing invite list, bots and ledger. Built beta-extension and ZIP. Increased bounded viewer momentum. Added shared 10s polling and candles, market-wide hourly TB turnover, indicative cap, persistent ATH, Twitch photos, buyer markers, chart navigation, optional instant buys and holder callouts.

Strict checks, 50 regression tests including 64 local sockets and cooldown expiry across restart, one two-player UI test and two MV3 tests passed. Hosted sign-in start returned 200 and anonymous market and callouts returned 401. Prior highs outside retained data cannot be recovered. Provider counts may lag.

Next task is a FundedRS session in the reloaded beta to verify live portraits, changed viewer samples, bot activity and Workers Free usage before expanding invitations.

# Phase 7 — invite-only hosted beta

Created private GitHub repository and deployed twitch-trader-beta on the confirmed Workers Free account. Only verified Twitch IDs in the Worker secret are admitted. A dedicated SQLite namespace and stable lookup key separate the beta from local accounts. Three labelled bot accounts use the shared ledger with individual schedules, strategies and balances. The operator can switch named ledgers for a clean start or rollback. Anonymous requests and forged OAuth finishes were denied on the hosted Worker. The packaged Chrome client reached its hosted sign-in dialog. Browser and server fixtures covered invited and denied accounts, bot trades, isolation and round rollback. Owner sign-in and sustained cloud capacity still need verification. Public release, live rewards, data retention and coordinated ranking safeguards remain pending.

# Phase 7 — live Helix pagination fixed

Twitch accepted the app credentials and returned 21 profiles. Get Streams returned one live row and a pagination cursor. The previous implementation rejected every cursor, causing the launcher to misreport a connectivity failure. The client now follows bounded pages, retains channel filters, restarts pagination on token renewal and rejects incomplete, oversized and looping results. Provider failures identify the lookup stage. Type checks and 45 regression tests passed, including short pages, an empty final page, a failed continuation and cursor loops.

The private server launched with all 20 regular channels and temporary Forsen. First live Helix sample at 16:50:26 UTC was 7,539 viewers. The diagnostic launcher exited when its output pipe closed. Restarted independently at 16:52:52 UTC and confirmed the active extension session endpoint and 21 listings after a full refresh. At 16:53:53 UTC Forsen changed from 7,539 to 7,881 viewers. Reconstructing the counterfactual tick with the previous audience and identical other inputs gave +0.0148152 TB attributable to that change. Both isolated Chrome tests passed. No trades placed. Rotate the disclosed secret privately before further development and decouple durable account identity from secret rotation before beta.

# Phase 7 — live startup race fixed

Reproduced "Twitch feed unavailable" with valid fixture credentials when an alarm was already fetching Helix. The startup check now waits for the in-flight update while keeping the next alarm scheduled. All 10 Twitch tests and strict type checks passed, including the overlapping valid and rejected credential cases. No real credential was read. The local ledger had one linked account with no trades. App-secret rotation can change the account lookup key.

**Next task.** Retry Start-Twitch.cmd with the latest matching secret. Confirm real startup and the still-queued Forsen probe before reporting a live result.

# Phase 7 — resize controls, stock rankings and temporary live probe

Window resizing now supports all sides and corners. The chart activity bar includes Top traders (realised plus open position P&L on this ticker) and Holders (current share count). Account names remain opt-in. Private users see only their own unranked row alongside public results. No changes to public-name defaults.

Queued Forsen via the local one-use marker for a 15-minute 21st listing. The probe compares actual price against a fresh unchanged viewer count at identical noise, holdings and prior state. Existing 20 listings stay intact. The server needs a restart by the owner because credentials are supplied interactively. The extension needs a reload and Twitch refresh.

Strict checks, 43 regression tests, Edge and both Chrome extension workflows passed, including all eight resize handles, ranking isolation, closed positions, opt-out and simulated audience change and expiry. An isolated zero-noise replay using independently observed Forsen counts of 6,746 and 7,166 produced +0.02003 TB relative to unchanged viewers. This is not a live Helix result.

**Next task.** Verify the active 21st listing across real Helix samples and record the viewer-only price difference. Keep deployment on hold.

# Phase 7 — private Twitch session verified, positive viewer sample pending

The owner ran the private launcher and completed OAuth. Verified the OAuth-only backend configuration, linked account, portfolio and Connected market in Brave. All 20 displayed tickers, prices and statuses matched the same SQLite frame. Read-only checks across 27 frames and multiple refresh windows found a maximum 10.38 s tick gap and four completed minute candles. An independent public status check (api.ivr.fi) agreed on all 20 Twitch IDs and offline statuses and identified a separate live channel also visible on Twitch. No transactions, account changes or launcher edits made. Rewards and public names remain disabled.

**Next task.** Check a listed live channel through two one-minute samples, comparing its displayed viewer counts with the pricing input and Twitch. Reconnect and revocation testing remain separate. Keep the provider, privacy and market integrity gates below before any deployment.

# Phase 7 — private live integration setup (earlier)

Start-Twitch.cmd collects the ID and masked secret for a single Windows session via standard input. The server checks Helix users and live status for 20 ranked channels before declaring readiness. The private launcher leaves public names and viewing rewards off. Loopback only. The preview was stopped to free port 8787.

The actual workerd runtime rejected redirect mode error. Changed the provider transport to manual redirects with non-success rejection and explicit form encoding. Unauthenticated requests from workerd to Twitch validation and Helix users reached Twitch and returned the expected 401 responses. Type checks, 41 regression tests, Edge and both Chrome workflows passed. The second Chrome test used the packaged extension and real local server, with a simulated authorization popup and provider. Verified the Chrome redirect, sign-in, ranked selection and a TBuck purchase. Tested masked-input conversion and pipe formatting with dummy values. Real credentials, consent and live data remain unverified.

**Next task.** Register the confidential app as described in README, start the private launcher, then verify consent, one-minute Helix updates, account recovery and disconnect with the owner. Provider data permissions, deletion and market integrity remain open before public beta.

# Phase 7 in progress — local beta validation

**Next task.** Resolve Twitch data retention, redistribution and identity deletion requirements, then verify live OAuth and Helix with owner-provided app credentials in a private environment. Keep the loopback restriction and simulated preview until those checks pass. Before hosting, address coordinated portfolio manipulation, verify Cloudflare Free account settings and obtain explicit deployment approval. No publication, paid plan, cloud resources or Phase 8 work.

## Local results

- Strict TypeScript and 39 tests passed. Edge passed the two-player workflow. Chrome for Testing took 495 ms from player click to connected chart with OHLC in one fixture run. The extension test covered navigation, playback, fullscreen, resizing and a fill.
- Isolated Miniflare bursts, three orders per player, with the optional beta limits off. Clients agreed on the final snapshot and version sequence. Holdings, history, activity and volume matched. Socket 65 was refused.

| Sockets | Fills | Order burst | p95 | Market requests | SQL reads | SQL writes |
|---:|---:|---:|---:|---:|---:|---:|
| 4 | 12 | 73 ms | 26 ms | 29 | 496 | 132 |
| 24 | 72 | 668 ms | 229 ms | 149 | 5,848 | 792 |
| 64 | 192 | 1,931 ms | 675 ms | 389 | 30,664 | 2,112 |

- Cached immutable completed candles for one market minute and indexed trade activity. The first Trade view with trends read 127 rows, a repeat read 7 on seeded history. Live candles, portfolio marks and fills still read authoritative storage.
- A 70-second two-client test covered seven real alarms, candle rollover, quotes, entry and exit. First 60.086 s logged 25 requests, 394 market rows read, 29 written and 610,304 database bytes. A local workerd process used about 31 ms CPU over a 61 s sample. These measurements exclude identity SQL, alarm writes, demo setup and cloud accounting. The short test does not establish sustained capacity.
- An accelerated 17,280 idle updates tested pruning. SQLite used 48,418,816 bytes after day one and 48,472,064 after day two. Day two used 33,116 reads and 28,798 writes. Adding 8,640 alarm schedules projects 37,438 idle writes per day. The test directly advances simulated frames and excludes trades, rewards, OAuth and external requests. Persistent event history still grows.
- Optional BETA_LIMITS=1 caps admissions at two sockets and applies soft limits over each resident reporting window. Tests confirmed excess connections and writes were refused without changing confirmed holdings, cash or history. Counters reset on restart. Limits cannot prevent billing for rejected traffic or enforce account-wide quotas.

## Hosting decision

[Workers Free](https://developers.cloudflare.com/workers/platform/limits/) allows 100,000 daily requests and 10 ms HTTP CPU per request. [Durable Objects Free](https://developers.cloudflare.com/durable-objects/platform/pricing/) includes 100,000 requests, 13,000 GB-s, 5 million row reads and 100,000 row writes per day. Alarm invocations consume requests and scheduling consumes writes. A single always-resident 128 MB object projects 10,800 GB-s/day. Two continuous Trade tabs at one view and one estimate per tick project 34,560 requests plus 8,640 alarms, before fills, playback, reconnects and other clients. A 64-player burst is not a sustainable hosting target. Confirm actual CPU, usage, data access and overload recovery on Free before opening a beta. The [Twitch developer agreement](https://legal.twitch.com/en/legal/developer-agreement/) still leaves the project's historical data use and sharing unresolved. No live credentials or provider clearance were supplied.

# Phase 6 update — original chart

Replaced the third-party chart and attribution with an original Canvas renderer for both preview and MV3. Preserved the dense trading layout, candles, OHLC, crosshair, zoom, pan, log scale and player markers. The Inter font licence remains bundled. Type checks, Edge workflow with candle pixel and interaction checks, and Chrome extension fixture passed. Rebuilt ZIP and checked package for TradingView and Axiom references. Phase 7 remains on hold pending the integration checks below.

# Phase 6 complete — local Chrome package

Built chrome-extension and Twitch-Trader.zip from the existing terminal. MV3 bundles the UI, chart library, font and licences locally. The isolated content script adds matching line graph buttons to Twitch navigation and player controls. One tab-bound extension frame supports channel selection, dragging, resizing, minimising, restoring and closing. It handles navigation, replaced controls and fullscreen container changes. Local storage retains geometry. Closing the frame releases its market socket.

## Roster and identity

Owner clarified that the 20 listings should follow a rolling 30-day English-language ranking, including offline personalities. [TwitchTracker](https://twitchtracker.com/channels/ranking/english/personality) prohibits scraping and its [API](https://twitchtracker.com/api) provides individual summaries. Daily refresh selects the 20 best summary ranks among the candidates in roster.ts. The API lookup succeeded and included caseoh_, zackrawrr, xqc, hasanabi and jynxzi. This approximation can omit people outside the pool. Simulated mode uses real logins with fictional viewers and prices. In optional Twitch mode Helix updates once per minute and stock keys follow verified IDs. Reordering preserves candles and holdings. Dropped holdings are sell-only until closed or relisted.

The optional extension flow uses a fixed Chrome identity callback, single-use state, a separate binding and server-side code exchange. Only the game session is stored in extension session storage. Opt-in playback checks for mapped channels run independently of the market window. Live OAuth, real playback accounting, platform permissions and the Phase 4 retention issues remain unverified. No Twitch credentials, public deployment or paid infrastructure were used.

## Verification

All strict TypeScript checks, 36 regression tests, the two-player Edge workflow and the Chrome for Testing MV3 workflow passed. Local load covered 24 sockets and 72 orders in 481 ms, p95 179 ms. Tests included issuer and callback checks with simulated Twitch responses, rank changes, offline exits and keyed candle history.

On a signed-out public xQc page, both icons independently opened the connected local simulation with xQc selected. The intercepted Chrome fixture covered homepage, directory, offline and live channel routing, replacement controls, no duplicates, a real local TBuck order, saved geometry, minimise/restore, close, theatre mode, fullscreen and uninterrupted generated video playback. Resizing initially lost pointer capture to the iframe and was fixed. Fullscreen and playback continuity have not been validated on live Twitch. No installation in the owner's normal browser profile.

**Next task — Phase 7, not started.** Resolve the remaining live integration and provider clearance issues, then validate free-tier capacity and obtain explicit approval before any deployment.

# Phase 5 complete — local trading interface

Market, Trade, Portfolio and Leaderboard run in the local browser preview. The default server uses isolated Luna and Moss accounts, 20 simulated channels and two hours of simulated price history at first launch. Volume, recent trades and markers use actual local fills. No Twitch credentials, public deployment, paid services or browser extension involved.

The Trade layout follows the supplied Axiom reference with a compact quote strip, TradingView Lightweight Charts candlesticks (1/5/15 minutes), a movable quick-size panel, right-hand ticket and activity table. Presets populate the ticket for confirmation. Per owner clarification, the interface buys by TBuck amount, including 1, 10 and 100 TB. Sells accept TB proceeds or a percentage. One TBuck equals 100 existing currency units in the ledger (one previous fictional dollar). Fixed millionths of a share allow small fills while preserving cent rounding, pooled basis and exit valuation. Legacy whole-share requests remain supported.

## Verification

Strict Worker, Node and browser TypeScript checks passed. All 34 regression tests passed, including fractional splits, full exits and the 24-client load test (72 orders in 514 ms, p95 184 ms). The separate headless Edge browser test passed on two players across four tabs. It covered search, chart intervals, order validation, TBuck purchases, recovery after a lost confirmation, partial and full sales, P&L countdown, opt-in/out, reconnect and narrow layouts. Inspected desktop and 390px previews. Batched tab reads and bounded read retries resolved excessive refresh requests during rapid testing.

## Limits and next task

The preview uses local demo sessions only. The Phase 4 live verification, data permissions and coordinated trading issues below remain open. Browser testing used Edge on Windows. Twitch page behaviour, Chrome extension permissions, fullscreen and theatre mode remain untested.

# Phase 4 — local implementation tested, live verification outstanding

## Policy review

The [Twitch Developer Services Agreement](https://legal.twitch.com/legal/developer-agreement) §VI covers derived insights, sharing, unlinking and deletion. The storage provision has a limited 24-hour cache exception without onward sharing. A user opting in does not establish Twitch permission. The owner authorised building all paths. No written Twitch clearance was supplied or established for historical audience baselines, market broadcasts, leaderboard names or third-party processing. [Engagement guidance](https://help.twitch.tv/s/article/how-to-handle-view-follow-bots?language=en_US) prohibits artificial inflation and does not expressly approve watch-time credits. The [Terms of Service](https://legal.twitch.com/en/legal/terms-of-service) still require review before injecting page controls. No live settings were activated.

## Implementation

- Implemented [authorisation code and app grants](https://dev.twitch.tv/docs/authentication/getting-tokens-oauth/), five-minute single-use browser-bound state, [token validation](https://dev.twitch.tv/docs/authentication/validate-tokens/), client and permanent subject checks, private sessions and [disconnect](https://dev.twitch.tv/docs/authentication/revoke-tokens/). No email scope. The SQLite link uses a keyed ID lookup and independent game account key. Names and tokens stay in memory. Session lifetime is capped at 50 minutes with five-minute rechecks and fresh login after cold starts. Detected revocations unlink accounts and remove ranking participation.
- [Get Users](https://dev.twitch.tv/docs/api/reference/users) resolves configured IDs, including renamed channels. [Get Streams](https://dev.twitch.tv/docs/api/reference/streams) batches live counts. Only complete samples affect pricing. Failed refreshes suppress stale data and block fills. Zero-viewer live channels remain distinct from offline channels.
- Optional playback samples require server-confirmed live status, advancing playback and recent server timestamps. Muted video is eligible. Account-wide time limits, request replay protection and the UTC cap remain in the ledger. No browser injection.

## Verification and limitations

Both strict TypeScript checks and 32/32 tests passed, including four Twitch tests using simulated responses. Verified callback binding, expiry and replay, mismatched identity, unexpected scopes, app token renewal, incomplete responses, rate-limit errors, private defaults, renamed-user account recovery, opt-in rankings, stale trade rejection, stalled playback, duplicate rewards, revocation and disconnect. Regression load passed with 24 sockets and 72 orders in 721 ms, p95 263 ms. Fixed a missing-listings binding error and a test clock that reset before the restart fixture initialised.

No Twitch app credentials were available. No real OAuth, Helix, browser playback, public deployment or paid services were used. The loopback callback and empty scope request need live verification. Sessions may end on object eviction. App-secret rotation needs a link migration. Leaderboards show active Twitch sessions only. Revocations outside an active session, deletion of retained derived history and preventing repeat starting grants after unlinking remain unresolved. Browser reports cannot establish human attention. Coordinated trading risk remains open.

**Outstanding Phase 4 work.** Verify the registered callback, minimum-scope grant, live ID match, revocation and deletion with an authorised test app. Resolve the data and reward gates before enabling live distribution.

# Phase 3 complete — local multiplayer backend

One loopback Worker routes authenticated local players to a shared SQLite Durable Object in Miniflare. ledger.ts shares the tested Phase 2 rules between Node and the Worker. Each fill commits the account, market frame, candle volume and receipt atomically. Private portfolio/history responses stay off the public market socket. Both rankings use opt-in identities and executable exit values.

Alarms target 10 seconds. Versioned WebSocket snapshots include all 20 prices and current one-minute OHLCV. Reconnecting fetches full state. Store one packed frame per tick or fill for 24 hours plus the prior boundary mark. Keep one day of completed minute bars. Downtime produces no invented trades or missed candles. Reject trading after 30 seconds without a tick or while paused.

## Verification

- Node 24.21.0, Miniflare 5.20261216.0. Both strict TypeScript checks and 28/28 tests passed (8 market, 14 ledger, 6 backend).
- Real local WebSockets, opt-in/out, isolated accounts, shared candles, duplicate requests, concurrent oversells, rate limiting, restart, pause and reconnect passed. A test-only clock jump covered four missed personal cycles, stale rejection, alarm recovery and old-frame pruning.
- Local load run with 24 sockets and three waves of 24 simultaneous trades completed 72 fills in 532 ms. Order response p95 was 194 ms. Every socket received the same version sequence. All 24 histories, holdings and aggregate volume reconciled. These are local observations, not cloud performance guarantees.

## Operating limits and next task

Local safeguards include 64 sockets total, two per identity, 20 requests per second per resident identity, five successful trades per second, 2 KiB request bodies, a 900 MB storage guard for new accounts and POSTs, and periodic usage logs. A three-frame smoke sample averaged 3.28 KB of JSON per frame before SQLite overhead. The trade log grows with usage. Indexes, pruning and trade writes also consume quotas. Cloud CPU, billing counters, sustained load and future heartbeat costs remain unverified. No deployment, paid resources, player reward endpoint or Twitch calls.

Phase 0 policy gates and coordinated ranking manipulation remain open. Local tokens rotate at restart and are solely for fictional players.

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
