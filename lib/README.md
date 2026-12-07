# lib/model.ts

One snapshot in, one ranked board out. This file is the entry's actual work: `main.ts` is a thin build step over
it and the page only renders what it returns.

## The fit

| Quantity | How it is fitted | What the page quotes |
| --- | --- | --- |
| Size curve | OLS of log10(mcap/TVL) on log10(TVL), 128 priced protocols | exponent −0.478, residual 0.902 dex |
| Held-out error | Five folds, curve vs the best flat multiple | 0.704 dex against 0.779, 9.7% better |
| Category adjustment | Mean residual per category, shrunk, floored at 3 protocols | 11 of 34 categories clear the floor |
| Launch odds | Logistic on size, age, growth, chains and category, standardised | cross-validated AUC 0.727 |
| Farm economics | Share of TVL × drop share × implied value × odds, less fees | net, net/hour, verdict |

## The three token states

The snapshot is not two groups but three, and treating it as two mislabels 272 protocols:

- **traded** — a market cap is recorded (144). The positive class of the odds fit, and the observations the size
  curve is fitted on.
- **registered** — a token is recorded with no market cap yet (272). `aave-v3`, `aero-basic` and their like are an
  already-trading token's pools. They are in neither class of the odds fit.
- **silent** — no token of any kind (342). The negative class, and the universe the board ranks from.

## What is stated rather than fitted

Three numbers on the page are assumptions, and they are labelled as such:

- **50% launch prior** in the value term, so the board ranks expected value rather than a conditional one.
- **±20% silence prior**: a protocol watched for years without a token is closer to a launch than one listed last
  month. Adding age to the *value* fit makes the held-out error worse (0.694 → 0.702), so this is a capped prior,
  not a fit, and the page says exactly that.
- **7.5% drop share** and the reader's own plan cap and hourly wage, all of which the page exposes.

A listing date DefiLlama wrote for a batch is not a protocol's own. 30 of the 128 fitted protocols share a date with
at least three others; the radar reads no silence from those rows and prints "bulk date" instead of a false age.
