# Demo walkthrough (Step 8)

This is a guide for running the end-to-end demo as a marketing manager. Everything is synthetic and nothing is ever sent or published.

## Journey

Overview, Signal Intelligence, Signal details, Analyse, Decision Studio, Constraint validation, Recommendation, Draft creation, Approval, Decision history, Feedback.

The "Demo journey" bar under the top bar shows progress. A step is marked done only when the page sees the real action (for example, the constraint step is marked once the check list has been scrolled into view). Each chip links to the page for that step.

## Scenarios

The Overview "Guided demo" card offers three scenarios. They are not written in advance. `src/features/demo/scenarios.ts` picks them from the engine's output on the supplied data, so the picks change if the data or rules change.

| Scenario | Selection rule | Pick on the current data |
| --- | --- | --- |
| A response can be considered | Outcome is Recommend on the library default action, no failing rule. Most channels first, fewest Manual Reviews next. | SB01 (T28, A06) |
| Hold: a guardrail blocks every action | Trigger matched, every candidate blocked by a hard rule. | CC01 (R29 blocks A06 and A11) |
| Hold: too early to act | Trigger matched but its own timing condition fails. A review date is given. | SB04 |

`node scripts/verify-demo.mjs` checks that each pick meets its rule, that picks do not depend on input order, and that no "allowed" scenario is invented when nothing is recommended.

## Hold and Do Nothing

A00 is always a valid outcome. For a Hold / Monitor result, Decision Studio offers "Record the Hold / Monitor decision". For a recommendation, it offers "Choose Do Nothing (A00) instead". Both create a logged decision (DEC-nnn). Nothing is drafted, so the Draft step is shown as skipped and the logged decision counts as the decision step.

## Reset

"Reset demo" in the journey bar deletes all drafts, logged decisions, feedback and journey marks (four localStorage keys, listed in `src/features/demo/reset.ts`) and returns to the Overview. The JSON fixtures in `src/mocks/` are never written to, so the original mock state is restored exactly.

## Checks

- `npm run verify:decisions`, `npm run verify:drafts`, `npm run verify:demo`, `npm run mocks:validate`.
- The browser journey (clicks through every step for all three scenarios) was run against the dev server with Edge over the debugging protocol.
