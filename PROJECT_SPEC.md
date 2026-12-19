# STREAMER STOCK MARKET (TWITCH TRADER)
## Master Development Specification & Roadmap — V1

# 1. Project objective

Develop a lightweight Chrome browser extension that integrates a multiplayer, fictional streamer stock market directly into Twitch.

Players buy and sell streamer stocks using virtual currency. Stock prices respond to real Twitch activity and collective player trading activity.

The experience should resemble a simplified version of Axiom or TradingView, designed specifically for Twitch viewers.

The core gameplay loop is:

Watch Twitch → Earn virtual currency → Trade streamer stocks → Make or lose money → Compete on leaderboards.

The initial release must be simple, entertaining, secure and inexpensive to operate.

# 2. Core requirements

- One browser extension installation.
- No additional software required by players.
- Twitch account authentication.
- Shared multiplayer market.
- Live candlestick charts.
- Basic buying and selling.
- Persistent portfolios.
- Daily and all-time trading P&L.
- Competitive leaderboards.
- Passive viewing income.
- Virtual currency only.
- No real money, deposits, withdrawals or monetary prizes.
- No paid APIs or AI dependencies.
- £0 recurring hosting target at launch.
- No automatic paid infrastructure upgrades.
- Minimal interference with normal Twitch usage.

Do not introduce unnecessary features or overengineer the initial release.

# 3. Proposed technology stack

| Component | Technology |
|---|---|
| Browser extension | Chrome Manifest V3 |
| Frontend | TypeScript, HTML and CSS |
| Backend | Cloudflare Workers |
| Market engine | Cloudflare Durable Objects |
| Database | Durable Objects SQLite |
| Live communication | WebSockets |
| Charting | Lightweight Charts |
| Authentication | Twitch OAuth |
| Streamer information | Official Twitch API |

Validate these technologies before implementation.

Prefer lightweight dependencies and straightforward architecture. Avoid introducing additional frameworks unless they provide a clear practical benefit.

# 4. Twitch integration

## 4.1 Video player button

Add a small, clean line graph icon alongside Twitch's existing video player controls.

Icon requirements:

- Simple stock market-style line graph.
- Not a candlestick icon.
- Recognisable at small sizes.
- Matches Twitch's existing control icons.
- Monochrome SVG.
- Appropriate hover effect and tooltip.
- No unnecessary text or visual clutter.

Clicking the icon opens the trading interface with the current streamer automatically selected, provided that streamer is listed.

Video playback must continue uninterrupted.

## 4.2 Global navigation button

Add a matching line graph icon to Twitch's main navigation.

This provides access to the market from:

- Live channels.
- Offline channels.
- Twitch homepage.
- Browsing pages.

Both buttons must open the same trading interface.

## 4.3 Trading window

The trading interface should:

- Use a clean, dark trading-terminal aesthetic.
- Remain separate from Twitch's native interface.
- Be draggable and resizable.
- Support minimising and closing.
- Remember its previous position and size.
- Avoid unnecessarily obstructing the stream.
- Handle Twitch's dynamic navigation.
- Prevent duplicate buttons or windows.

Prioritise functionality before visual polish.

# 5. Authentication and player identity

Use official Twitch OAuth authentication.

First-time user experience:

1. Install the extension.
2. Open the market.
3. Select Connect Twitch Account.
4. Authorise through Twitch.
5. Receive a virtual trading account and starting balance.

No separate registration, username or password.

Associate player accounts with their permanent Twitch user ID, not their changeable username.

Store only necessary account information:

- Twitch user ID.
- Twitch username and display name.
- Profile picture, if permitted.
- Virtual currency balance.
- Portfolio holdings.
- Transaction history.
- Viewing reward records.
- Account creation date.
- Daily P&L cycle information.
- Leaderboard participation preference.

Streamers and ordinary viewers use the same account system.

Authenticated Twitch usernames appear on leaderboards for participating users. This allows recognisable streamers, community members and KOLs to compete using their actual identities.

Public leaderboard participation must be disclosed and optional.

Never trust an unverified username scraped from Twitch's website as proof of identity.

# 6. Initial economy configuration

The following values are provisional and must remain configurable.

| Parameter | Initial value |
|---|---:|
| Starting balance | $10,000 |
| Viewing reward interval | 10 minutes |
| Viewing reward amount | $100 |
| Daily viewing reward cap | $3,000 |
| Initial streamer count | 20–50 |
| Market update interval | 10 seconds |
| Twitch data refresh interval | 60 seconds |
| Daily P&L cycle | 24 hours |

All currency is fictional.

Keep economy parameters in a central configuration rather than hardcoding values throughout the project.

# 7. Hybrid market engine

This is the most important component.

The market must be entertaining with one player, ten players or thousands of players.

Stock prices should be influenced by:

- Current streamer viewership.
- Historical viewership relative to normal performance.
- Changes in viewership.
- Streaming activity.
- Collective buying pressure.
- Collective selling pressure.
- Simulated market-maker liquidity.

The market should naturally respond to Twitch events, viral moments, unusually successful streams and changes in streamer popularity through available data and player trading activity.

Do not introduce paid news feeds, AI sentiment analysis or manual news curation.

## Market requirements

- Market operates 24/7.
- Offline streamers remain tradable.
- Going offline must not automatically crash a stock.
- Going live must not guarantee profitable trades.
- Prices must remain positive.
- Small trades must not cause disproportionate price movements.
- Large trades should have appropriately scaled market impact.
- Prevent obvious repeatable profit exploits.
- Support meaningful price movement without active players.
- Maintain liquidity during periods of low activity.
- Never fabricate real player trades.
- Distinguish simulated market-maker activity from actual player activity.

Use a configurable, independently testable pricing algorithm.

Do not simply convert current viewer count directly into stock price.

Test the economy extensively before building the production interface.

# 8. Trading mechanics

V1 supports basic market buying and selling only.

## Buying

- Select a streamer stock.
- Enter a quantity or virtual currency amount.
- Display an estimated execution price.
- Validate available balance.
- Execute the transaction on the server.
- Update holdings and balance.
- Display the actual execution price.

## Selling

- Select an owned streamer stock.
- Enter the quantity to sell.
- Validate available holdings.
- Execute the transaction on the server.
- Update holdings and balance.

## Transaction requirements

- Server-authoritative execution prices.
- Atomic transactions.
- Duplicate transaction protection.
- Safe concurrent requests.
- No negative balances.
- No overselling.
- Appropriate numerical precision.
- Accurate average entry prices.
- Persistent transaction records.

The frontend must never be able to directly modify balances, prices or holdings.

# 9. Passive viewing income

Players earn virtual currency by watching live Twitch streams.

Initial proposed reward:

$100 per 10 eligible viewing minutes.

Purpose:

- Allow players who lose their money to recover.
- Encourage continued engagement.
- Reward normal Twitch usage.
- Avoid requiring account resets.

Requirements:

- Live stream playback required.
- Muted playback permitted.
- Multiple simultaneous streams must not multiply earnings.
- Configurable daily reward cap.
- Server-side reward accounting.
- Basic anti-abuse protections.
- Prevent duplicate reward claims.
- Rewards continue while the trading window is closed, provided eligible Twitch playback continues.

Client-side playback detection cannot conclusively prove human attention.

Implement reasonable safeguards without invasive monitoring or excessive engineering.

Viewing rewards must not count as trading profit.

# 10. Profit and loss accounting

Track the following statistics:

- Realised P&L.
- Unrealised P&L.
- All-time trading P&L.
- Daily trading P&L.
- Total portfolio value.
- Total viewing income.

## 10.1 Daily P&L

Display a prominent Daily P&L statistic showing how much virtual money the player has gained or lost through trading during their current personal 24-hour period.

The cycle begins when the player executes their first successful trade.

Example:

- First trade: Monday at 7:35 PM.
- First daily reset: Tuesday at 7:35 PM.
- Next daily reset: Wednesday at 7:35 PM.
- Subsequent resets occur every 24 hours.

The cycle must not reset at midnight or when the player closes the extension.

Requirements:

- Personal 24-hour cycle anchored to the first successful trade.
- Persist the original cycle anchor on the server.
- Continue cycling even when the player is offline.
- Display daily profit or loss in virtual dollars and percentage terms.
- Display a countdown until the next reset.
- Positive values displayed in green.
- Negative values displayed in red.
- Include realised and unrealised trading gains and losses.
- Exclude passive viewing income.
- Exclude starting capital.
- Reset the daily measurement without affecting holdings, balances or all-time P&L.
- Correctly handle positions held across multiple daily cycles.
- Calculate resets using server-side UTC timestamps.

Calculate daily dollar P&L as:

Current portfolio equity − portfolio equity at the cycle boundary − external virtual currency credits received during the cycle.

Portfolio equity includes available cash and the current market value of holdings.

Buying and selling must not themselves be treated as profit or loss.

For positions held across a reset, use their market value at the cycle boundary as the new daily measurement baseline.

Define and test a consistent percentage-return calculation that accounts for viewing reward credits without treating those credits as trading gains.

Daily P&L must remain accurate when a player is offline during a reset. Use persisted market history and account records to reconstruct the correct boundary value where necessary.

Avoid scheduling a separate recurring background task for every player if the same result can be calculated efficiently when required.

## 10.2 All-time P&L

All-time trading P&L must reflect trading performance since account creation.

Exclude:

- Starting balance.
- Passive viewing income.
- Any other non-trading currency credits.

Maintain all-time P&L independently of daily resets.

# 11. Trading interface

Use four primary tabs:

Market | Trade | Portfolio | Leaderboard

## 11.1 Market

Display:

- Searchable streamer stocks.
- Streamer names.
- Unique stock identifiers or tickers.
- Current fictional stock prices.
- Percentage price changes.
- Top gainers and losers.
- Live or offline indicators.

Selecting a streamer opens the Trade tab.

## 11.2 Trade

Display:

- Live candlestick chart.
- Current stock price.
- Percentage price change.
- Actual player trading volume.
- Basic chart timeframe selection.
- Buy and sell controls.
- Available balance.
- Current holdings.
- Average entry price.
- Position P&L.
- Daily account P&L.
- Recent actual player trades, if available.

The navigation icon is a line graph, but the trading chart itself remains a candlestick chart.

Keep the layout clean and compact.

## 11.3 Portfolio

Display:

- Total portfolio value.
- Available virtual currency.
- Daily P&L.
- Daily P&L reset countdown.
- All-time P&L.
- Realised P&L.
- Unrealised P&L.
- Owned stocks.
- Average entry prices.
- Current position values.
- Individual position P&L.
- Basic transaction history.
- Total viewing income earned.

Daily P&L should be one of the most prominent statistics.

## 11.4 Leaderboard

Provide two ranking categories.

**Net worth**

Rank players by total cash and current portfolio value.

**Trading profit**

Rank players by all-time trading P&L, excluding starting capital and viewing income.

Display:

- Rank.
- Authenticated Twitch username.
- Profile picture, if permitted.
- Relevant ranking statistic.
- Daily P&L where appropriate.

Do not add separate daily competitions, seasons or complex ranking systems in V1.

# 12. Real-time market synchronisation

All players must receive the same authoritative market prices and candle data.

Requirements:

- Market updates approximately every 10 seconds.
- Batch market updates where practical.
- Use WebSockets for connected trading interfaces.
- Execute trades immediately, subject to network latency.
- Update balances following confirmed transactions.
- Persist historical candle data efficiently.
- Disconnect unnecessary market subscriptions when the trading window closes.
- Reconnect safely after network interruptions.
- Display disconnected or stale market status.
- Prevent trading against invalid or unavailable market state.

Viewing reward accounting must operate independently of whether the trading interface is open.

Never calculate independent authoritative markets on individual clients.

# 13. Security and anti-cheat

The backend controls:

- Prices.
- Currency balances.
- Stock ownership.
- Trade execution.
- Viewing rewards.
- Daily and all-time P&L.
- Leaderboard rankings.

Implement:

- Authenticated requests.
- Server-side validation.
- Transaction rate limits.
- Duplicate request protection.
- Atomic database operations.
- Basic reward abuse prevention.
- Secure session handling.
- Safe credential storage.
- Recovery following interrupted transactions.

Never expose Twitch application secrets or backend credentials in extension code.

Use minimum necessary browser and Twitch permissions.

Do not trust client-side calculations for authoritative financial game statistics.

# 14. Hosting and operating costs

Launch using free infrastructure where feasible.

Do not prematurely optimise for thousands of concurrent players.

Initial objective: support a small public beta and establish actual resource usage.

Implement:

- Efficient database operations.
- Batched updates.
- Reasonable connection limits.
- Request rate limits.
- Basic usage monitoring.
- Graceful capacity restrictions.
- Emergency market pause.
- Safe recovery following server restarts.

Do not automatically upgrade to paid infrastructure.

If the project becomes popular enough to exceed free hosting capacity, paid hosting and voluntary donations can be considered later.

Donations must not provide trading advantages.

Large-scale infrastructure optimisation is not an initial development priority.

# 15. Explicitly excluded from V1

Do not implement:

- Leverage.
- Short selling.
- Futures or options.
- Limit orders.
- Stop losses.
- Real-money trading.
- Cryptocurrency integration.
- Wallet connections.
- Premium memberships.
- Achievements.
- Daily missions.
- Custom cosmetics.
- Private messaging.
- Social feeds.
- Mobile applications.
- AI-generated content.
- AI sentiment analysis.
- Manually curated market news.
- Complex notification systems.
- Seasonal competitions.
- Donation systems.

Do not introduce additional features without explicit approval.

# 16. Development roadmap

## Phase 0 — Feasibility

Conduct a focused investigation into:

- Existing competing products.
- Twitch developer terms.
- Permitted use of streamer information and viewership data.
- Twitch OAuth requirements.
- Chrome Web Store policies.
- Current free hosting allowances.
- Charting library licensing.
- Relevant privacy and platform-policy requirements.

Use official documentation wherever possible.

Do not perform excessive research into hypothetical future scaling requirements.

Deliver a concise feasibility report with sources and identified blockers.

**Completion criteria:** No unresolved critical blocker before implementing affected functionality.

## Phase 1 — Local market simulation

Build a standalone market engine using approximately 20 fictional streamer stocks.

No Twitch integration, cloud deployment or polished frontend.

Simulate:

- Changing viewership.
- Streamers going live and offline.
- Different liquidity levels.
- Buying and selling pressure.
- Market manipulation attempts.
- Periods without active traders.
- Extended market operation.

**Completion criteria:**

- Meaningful price movement.
- Positive prices.
- Reasonable volatility.
- No obvious guaranteed-profit strategy.
- Configurable market parameters.
- Repeatable automated tests.

## Phase 2 — Transaction engine and economy

Implement:

- Virtual player accounts.
- Starting balances.
- Buying and selling.
- Portfolio accounting.
- Average entry prices.
- Realised and unrealised P&L.
- Daily P&L cycles.
- All-time P&L.
- Viewing reward accounting.
- Transaction history.

Test daily P&L specifically for:

- First successful trade.
- Failed trades not starting the cycle.
- 24-hour resets.
- Positions held across resets.
- Viewing rewards received during a cycle.
- Players offline during resets.
- Multiple missed reset periods.
- Server restarts.
- Percentage calculations.

**Completion criteria:**

- No negative balances or overselling.
- No duplicated currency.
- Accurate P&L calculations.
- Viewing rewards excluded from trading profit.
- Correct daily reset behaviour.
- Safe concurrent transactions.

## Phase 3 — Multiplayer backend

Implement:

- Authoritative market state.
- Persistent database.
- WebSocket communication.
- Shared candle history.
- Player portfolios.
- Leaderboard calculations.
- Persistent daily P&L cycle information.

**Completion criteria:**

- Multiple clients receive identical authoritative prices.
- Transactions remain consistent.
- Portfolios survive server restarts.
- Daily P&L survives server restarts.
- Reconnection restores correct state.
- Basic load tests pass.

## Phase 4 — Twitch authentication and data

Implement:

- Twitch OAuth.
- Permanent player identity.
- Streamer discovery.
- Live status.
- Viewership data.
- Viewing reward eligibility detection.

**Completion criteria:**

- Secure authentication.
- No exposed secrets.
- Persistent account identity.
- Correct handling of stale Twitch data.
- Basic viewing reward safeguards.
- Compliance with verified API restrictions.

## Phase 5 — Trading frontend

Build the four-tab interface.

- Market.
- Trade.
- Portfolio.
- Leaderboard.

Integrate candlestick charts, buy and sell controls, portfolio statistics and daily P&L.

**Completion criteria:**

- All primary workflows function.
- Accurate market information.
- Accurate portfolio information.
- Visible daily P&L and reset countdown.
- Clear transaction feedback.
- Responsive interface.
- Consistent visual styling.

## Phase 6 — Twitch browser integration

Package the frontend as a Chrome extension.

Implement:

- Small line graph icon in Twitch video player controls.
- Matching global navigation icon.
- Automatic current-streamer selection.
- Draggable trading window.
- Resizing and minimisation.
- Dynamic navigation handling.
- Saved interface preferences.

**Completion criteria:**

- Single extension installation.
- Both entry points work.
- No interruption to normal playback.
- No duplicated interface elements.
- Live and offline channel support.
- Theatre mode and fullscreen tested where supported.

## Phase 7 — Free-tier deployment and beta

Deploy to validated free infrastructure.

Test progressively larger player populations.

Monitor:

- Backend requests.
- Database reads and writes.
- Compute usage.
- WebSocket connections.
- Transaction latency.
- Market consistency.
- Extension performance.

**Completion criteria:**

- £0 recurring hosting configuration.
- No automatic paid upgrades.
- Safe capacity restrictions.
- Stable beta operation.
- Documented infrastructure limitations.

## Phase 8 — Public release

Prepare:

- Chrome Web Store listing.
- Extension icon.
- Screenshots.
- Privacy policy.
- Game rules.
- Unofficial Twitch affiliation disclaimer.
- Installation instructions.
- Basic bug-reporting process.

Publish only after critical functionality, security and compliance checks pass.

# 17. Mandatory Codex development instructions

## Usage efficiency

The project owner has a limited Codex usage allowance.

Conserve tokens, context and execution time throughout development.

Follow these rules:

1. Work on one development phase or coherent subtask at a time.
2. Do not attempt to implement the entire project in one pass.
3. Inspect relevant files only.
4. Do not repeatedly scan the entire repository unnecessarily.
5. Reuse existing working code.
6. Prefer targeted edits over complete file rewrites.
7. Do not repeatedly regenerate documentation.
8. Avoid unnecessary dependencies and frameworks.
9. Do not produce lengthy explanations of routine implementation details.
10. Run targeted tests during development and broader tests at meaningful phase boundaries.
11. Investigate actual error causes before attempting repeated fixes.
12. Do not repeatedly execute identical failing commands.
13. Avoid premature optimisation.
14. Do not create multiple alternative implementations of the same feature.
15. Do not repeatedly request approval for routine technical decisions.
16. Do not implement functionality outside the agreed scope.
17. Preserve working functionality when making changes.
18. Never sacrifice transaction integrity or security merely to reduce usage.

## Project documentation

Maintain only the following essential project documentation initially:

**PROJECT_SPEC.md**

Contains this master specification and roadmap.

**AGENTS.md**

Contains concise development instructions, architectural conventions and usage-efficiency requirements.

**PROGRESS.md**

Contains:

- Current development phase.
- Completed tasks.
- Relevant implementation decisions.
- Tests completed.
- Known issues.
- Outstanding blockers.
- Exact next development task.

**README.md**

Contains setup instructions, development commands and essential project information.

Add additional documentation only when genuinely necessary.

## Context management

At the beginning of a new development session:

1. Read AGENTS.md.
2. Read PROGRESS.md.
3. Consult the relevant section of PROJECT_SPEC.md.
4. Inspect only the files required for the current task.
5. Continue from the recorded next task.

Do not restart the planning process every session.

Do not repeatedly summarise the entire project.

Do not recreate previously completed functionality.

## Development workflow

For each task:

1. Identify the smallest coherent implementation.
2. Implement it.
3. Run relevant tests.
4. Fix genuine failures.
5. Update PROGRESS.md concisely.
6. Stop at the agreed phase or task boundary.

If a task is too large, divide it into smaller independently testable subtasks.

Preserve a working repository at every meaningful checkpoint.

Use version control to create recoverable checkpoints where available.

## Decision-making

Automatically resolve routine technical decisions using established project requirements and official documentation.

Only request clarification when a decision materially changes:

- Product functionality.
- Agreed V1 scope.
- Operating costs.
- Security.
- Privacy.
- Platform compliance.
- Fundamental market economics.

Never purchase services, enable paid infrastructure or publicly deploy without approval.

Do not claim that functionality works unless it has been tested.

## Completion reports

Keep task completion reports concise.

Use this format:

- Completed:
- Tests:
- Issues or blockers:
- Next task:

Do not output entire source files in the conversation when those files already exist in the repository.

# 18. Initial execution instruction

Save this specification into PROJECT_SPEC.md.

Create a concise AGENTS.md containing the permanent development and usage-efficiency instructions.

Create PROGRESS.md and README.md.

Begin Phase 0 only.

Perform the focused feasibility checks, record the findings and identify any genuine blockers.

Do not build the complete extension yet.

Once Phase 0 is complete, record the exact next task required to begin Phase 1.

The market simulation must be validated before substantial frontend development.

The objective is to release a simple, enjoyable and reliable multiplayer Twitch stock market without unnecessary development complexity or recurring operating costs.
