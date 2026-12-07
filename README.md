# makefun-pre-token-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/Daozhu1007/makefun-pre-token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/Daozhu1007/makefun-pre-token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A pre-token radar for DeFi. It reads a sealed snapshot of the 758 protocols DefiLlama tracks, ranks the ones that
record no token yet, gives every one an implied value and a costed farm plan, and renders the result as a dashboard
that needs no network. The value model is fitted on the snapshot's own data rather than assumed: 128 protocols in
the snapshot carry both a TVL and a market cap, so the market's multiple of TVL is measured, and it turns out to fall
with size — from about 0.94× at the smallest protocols to 0.03× at the largest.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json
```

Then open `out/dashboard/index.html` in a browser. Node 22.18 or later; no dependencies, no build step.

## What is in here

| Path | What it is |
| --- | --- |
| `main.ts` | The build step: reads the snapshot, checks the gate's own rows, writes `board.json`, `data.js`, the page and `dossier.json`. |
| `lib/model.ts` | The model: the size curve, the per-category adjustments, the growth and silence terms, the launch-odds fit, and the farm plans. |
| `dashboard/` | The page: `index.html`, `app.css`, `app.js` — one table, a detail view, filters, and the method cards. |
| `dashboard/MODEL.md` | The method statement the judge reads: every claim, its evidence, and what is stated rather than fitted. |
| `screenshots/` | Three captures of the page: the board, a protocol's detail view, and a filtered view. |
| `vendor/makefun-board.ts` | The bounty's dashboard-dossier library, copied byte for byte from the kit; it writes `dossier.json`. |

## The model in one paragraph

`implied = TVL × 10^(slope·log₁₀TVL + intercept + category) × growth × liquidity × silence × 0.5`.

The curve is fitted by ordinary least squares over the snapshot's priced protocols; the exponent comes out at
−0.478, so bigger protocols get smaller multiples, which is the single fact a flat multiple misses. Categories move
the curve only when at least three priced protocols stand behind them, and then by a shrunk amount. A five-fold
held-out check scores the curve at 0.704 dex of mean absolute error against 0.779 for the best flat multiple, a 9.7%
improvement; one token's market cap still scatters about eightfold around the curve, and the page says so.

The page's card 9 tests each term the way a statistician would: fit with it, fit without it, compare the held-out
error. The size curve earns its place (0.704 against 0.779). A seven-day growth multiplier does not — it *raises* the
error to 0.712 — so it is shown as a board column and a sort axis and multiplied into nothing. The placebo row scores
the same model with another protocol's growth and moves the error by 0.009 dex, which is what noise looks like.

Whether a protocol ever issues a token is fitted separately, on the snapshot's own three-way split: 144 protocols
record a market cap, 272 record a token with no market cap yet (an already-trading token's pools, which the fit leaves
out), and 342 record no token at all. The sector carries the signal, not the size, and the cross-validated AUC is
0.727. The board carries that probability as a column and multiplies it into the farm economics.

Every row also carries the interval it came from: the fit's own residual quantiles (P10 0.06x, P25 0.31x, P75 4.11x,
P90 8.48x), read off the 128 priced protocols rather than from a normal band. The residual distribution is skewed, so
assuming symmetry would misstate both ends.

The finding the page leads with is the one a TVL table cannot show: at a $10,000 position the four protocols at or
above $1B of TVL return $2.82 each after fees, and the 199 under $100M return $30.86 — eleven times as much. Size works
against the farmer, because a position's share of a launch is its share of the liquidity.

The economics is where the radar earns its keep: your share of a launch is your share of the protocol's liquidity, so
$10,000 in a $2.75B protocol earns about $1.66 after fees while the same money in a $5M bridge earns $154. Every row
carries the drop, the fees, the net and the net per hour, and a verdict — farm, marginal or skip — against what the
reader's own hour is worth. The plan cap is a control on the page, so a reader re-prices the whole board for their own
budget.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
