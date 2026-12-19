# Twitch Trader — Private Beta | Chrome Web Store draft

## Owner checklist
1. Sign in at https://chrome.google.com/webstore/devconsole with the Google account that should own this item. Register if necessary, enable two-step verification, verify the contact email and complete publisher/trader declarations accurately. Do not share login details. Check publisher-wide trusted testers before adding anyone.
2. Add a new item and upload ONLY store/Upload.zip. Save as draft. Do not submit, publish or distribute this file for sideloading. Record the 32-letter item ID. Do not use the local unpacked ID.
3. In the Twitch app add https://ITEM_ID.chromiumapp.org/twitch with ITEM_ID replaced. Keep the existing redirect. The operator must explicitly allow the new extension origin in cloud.ts and worker.ts and bind its matching redirect through OAuth start and finish, including Durable Object handling. Test both IDs, wrong origins, uninvited users and reconnects. Never allow arbitrary extension origins.
4. Approve the privacy text, fill its placeholders and host at a public HTTPS address without login. Confirm Twitch branding, profile use, data storage and sharing rights before review. Establish and test deletion across active and archived rounds. Confirm tester terms and contact details.
5. Set distribution to Private, trusted testers only. Review the actual eligible Google accounts and territories. Limit initially to owner plus one concurrent tester. Separately verify each Twitch login via Helix and allowlist permanent IDs. Avoid changing the ledger. Do not broaden access for reviewers.
6. Provide a working, approved review method in Test instructions. Confirm a dedicated authorised review identity or prepare a separate review sandbox before submitting. Never provide the owner's credentials or app secrets. Request deferred publishing if available. Verify installation from the store before inviting more testers.

## Listing
Name — Twitch Trader — Private Beta
Category — Games (or closest available entertainment category)
Language — English
Price — Free
Icon — Icon.png | Small promotional tile — Promo.png
Screenshots — 01-Market, 02-Trade, 03-Portfolio. Actual game UI captured locally using fictional demonstration accounts and simulated data. Check final appearance against signed build.

## Description to paste
Invitation required. Both your Google account and Twitch account must be approved for this private beta.

Play a fictional stock market alongside Twitch. Open the graph icon in Twitch navigation or the player controls. The extension reads the channel path on Twitch to select a listed streamer. Sign in with Twitch to keep your portfolio across sessions.

• Compare streamer prices, audience counts and hourly trading volume.
• Explore candlesticks and place virtual market orders. Enabling Quick Buy makes each preset an immediate purchase.
• Follow your holdings, trading results and personal daily reset.
• Choose whether to appear in rankings. Posting a stock callout shares your message and position value with beta participants.

Prices reflect audience changes, simulated market activity and orders. Labelled test bots trade alongside invited players. Screenshots use simulated examples. Beta balances and history may reset. Viewing income is disabled.

TBucks are fictional. No deposits, purchases for real money, withdrawals, prizes or cash value. No ownership interest in any streamer. Unofficial and independent of Twitch and featured creators.

## Privacy practices draft
Single purpose — Play a shared virtual streamer trading game inside Twitch.
storage — Remember panel position and size, session state, listed channels and panel verification data.
identity — Use Chrome's interactive web authentication flow to link an invited Twitch account. No Google profile or Twitch password requested by the extension.
Hosted backend — HTTPS and WSS to twitch-trader-beta.trader-c10d4f26.workers.dev for access checks, account state, trades, chart data, rankings and callouts.
Twitch site access — Insert the two entry buttons, detect Twitch navigation and select the current listed channel. No general browsing access.
Remote code — No. Packaged scripts implement the client. External inputs are OAuth responses, game data and profile images.
Disclose personal identifiers, authentication information and user-generated callouts (personal communications where applicable). Include Twitch channel context/website content, game actions and any applicable web history or user activity categories after verifying the final data flow. Review network IP handling and support email processing. No actual bank, payment or real investment information. Confirm all limited-use declarations personally against the final policy before certifying.

## Reviewer instructions draft — blocked until access works
Use the designated review identity supplied through the dashboard. Visit https://www.twitch.tv/directory and click the line graph near the user menu. Select Connect Twitch Account and authorise. Verify the Market tab loads. Open a stock, select 1 TB with Quick Buy unchecked, then click Buy. Confirm the order and position in Portfolio. Return to Trade and sell the position. Check the Leaderboard. Public sharing is optional. No payment is involved. Test bots are labelled. Viewing rewards are off. Remove the extension via chrome://extensions after review.

## Tester instructions
Use the approved Google profile and private listing link. Disable any unpacked test copy first. Install, refresh Twitch, open the graph icon and connect the approved Twitch account. Start with 10,000 virtual TB. Daily trading results reset every 24 hours from your first fill. Market orders may move the quote. A liquidation value above 1,000 TB permits a callout every five minutes per stock. Do not post personal information, abuse other testers or manipulate rankings. Report bugs to the listing support address with UTC time, browser version, stock, expected and actual results. Redact personal data. Never include tokens, login URLs or secrets.
