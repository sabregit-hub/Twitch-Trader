# Development instructions

Read this file, PROGRESS.md and the relevant PROJECT_SPEC.md sections in order. Resume the recorded next task. Section 17 governs workflow.

- Work on one phase or independently testable task. Stop at the agreed boundary. Inspect relevant files only, reuse working code and prefer targeted edits. Avoid repeated scans, alternative implementations, unnecessary dependencies, refactors and documentation churn.
- Use TypeScript and central economy configuration. Keep pricing independently testable with fictional inputs. Validate the simulation before substantial UI work.
- Keep prices, rewards, trades, accounts and rankings server-authoritative. Use precise arithmetic, atomic idempotent operations and persisted UTC anchors. Exclude credits from trading profit. Never ship secrets or confuse simulated liquidity with player trades.
- Follow the policy gates in PROGRESS.md. Use minimal permissions and official APIs. Resolve routine decisions independently. Ask about material changes to scope, functionality, economics, cost, privacy, security or compliance. Never purchase, enable paid services or deploy publicly without approval.
- Diagnose failures before retrying. Run focused checks and broader tests at phase boundaries. Preserve security and integrity. Record decisions, verified results, limitations and the exact next task in PROGRESS.md. Keep to the four initial documents unless necessary. Use local Git checkpoints.
- Report briefly under Completed, Tests, Issues or blockers, Next task. Avoid full file dumps and unverified claims.
