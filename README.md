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
| `screenshots/` | Three captures of the page: the board, a protocol's detail view, and a filtered view. |
| `vendor/makefun-board.ts` | The bounty's dashboard-dossier library, copied byte for byte from the kit; it writes `dossier.json`. |

## The model in one paragraph

`implied = TVL × 10^(slope·log₁₀TVL + intercept + category) × growth × liquidity × silence × 0.5`.

The curve is fitted by ordinary least squares over the snapshot's priced protocols; the exponent comes out at
−0.478, so bigger protocols get smaller multiples, which is the single fact a flat multiple misses. Categories move
the curve only when at least three priced protocols stand behind them, and then by a shrunk amount. A five-fold
held-out check scores the curve at 0.704 dex of mean absolute error against 0.779 for the best flat multiple, a 9.7%
improvement; one token's market cap still scatters about eightfold around the curve, and the page says so. The launch
odds are measured and then deliberately not used: a logistic fit reaches a cross-validated AUC of 0.511, which is
chance, so the radar reports it instead of multiplying by it. The one prior it does apply — that a protocol watched
for years without a token is closer to a launch than one listed last month — is capped at ±20% and stated as the only
term on the page that is not fitted.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
