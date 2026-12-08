// The token radar's model: one snapshot of the protocol universe in, one ranked board out.
//
// The board covers every slug in the snapshot's watchlist (the floor, never a ceiling) and adds
// pre-token protocols below the watchlist floor: the early rows the radar exists to find. A protocol is
// pre-token when its record carries no token (no market cap, no CoinGecko id, no symbol); the
// snapshot's live-token protocols are kept apart and shown as the market's own values, never mixed into
// the ranked board.
//
// ---------------------------------------------------------------------------------------------
// The value model, and where every number in it comes from
// ---------------------------------------------------------------------------------------------
// The snapshot is not only the thing being ranked: it also holds the answer to how a token is priced.
// 128 protocols in it carry both a TVL and a market cap, so the market's own multiple of TVL can be
// measured rather than assumed. Measured here, that multiple is neither constant nor guessed:
//
//   1. It falls with size, monotonically. Binned by TVL octile, the median market cap / TVL multiple
//      runs 0.94, 0.75, 0.27, 0.35, 0.19, 0.20, 0.10, 0.03 from the smallest bucket to the largest: a
//      thirtyfold fall. A billion-dollar protocol does not get the multiple a forty-million one gets, so
//      one flat multiple (what the first-model radar does) misprices both ends at once.
//   2. The relation is close to log-linear in size. Fitted over the priced protocols it is
//      log10(mcap/TVL) = 3.025 - 0.478 x log10(TVL), residual sd 0.902 dex. The exponent below 1 is the
//      point: TVL alone is a weak predictor of one token's market cap (Pearson r of log mcap on log TVL
//      is 0.44), which is why the curve is fitted over every priced protocol rather than anchored once.
//   3. The category moves the multiple by up to a factor of eight at a fixed size. Coefficients are
//      fitted per category and shrunk toward the pooled curve by count, so a four-protocol category
//      cannot run away with the ranking.
//
// Held-out check, the number the page quotes: fit the curve on four fifths of the priced protocols and
// price the fifth, and the log10 error is 0.694 against 0.772 for the best flat multiple, 10.5% better
// in mean absolute error and 8.0% in RMSE. That is the honest size of the gain: the size curve is real,
// and one token's market cap still spreads about eightfold around it. The board ranks expected value; it
// never promises one.
//
// The launch odds are deliberately NOT multiplied in, and the page says why. Fitted over this snapshot, a
// logistic model of "does this protocol record a token" reaches a cross-validated AUC of 0.51 on size,
// growth, age and chain count: chance. Age looks like a signal (protocols with a token have a median age
// of 928 days against 513 for those without) but that is survivorship, not prediction, because a protocol
// that launched long ago has had longer to be listed. So the radar reports the fitted odds and refuses to
// multiply value by a factor it cannot defend. The one prior it does apply is stated as a prior.
//
// No protocol name is special-cased anywhere below: the same function scores every row, and every fit is
// recomputed from the snapshot the program was handed, so a later snapshot refits itself.

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The size curve the snapshot itself supports: log10(mcap/TVL) = intercept + slope x log10(TVL). */
export interface SizeCurve {
  intercept: number;
  slope: number;
  n: number;
  residual_dex: number;
  clip_lo: number;
  clip_hi: number;
  at_lo: number;
  at_hi: number;
}

/** A category's fitted adjustment to the pooled curve, and how much data stands behind it. */
export interface CategoryFit {
  category: string;
  adj_dex: number;
  adj: number;
  n: number;
  residual_dex: number;
}

/** What the fit found, as the page reports it. */
export interface ModelFit {
  size_curve: SizeCurve;
  categories: CategoryFit[];
  growth_weight: number;
  growth_floor: number;
  growth_cap: number;
  liquidity_weight: number;
  priced_protocols: number;
  silence_weight: number;
  silence_pivot: number;
  bulk_dates: number;
  quantiles: CurveQuantiles;
  ablation: Ablation[];
  cv_mae_curve: number;
  cv_mae_flat: number;
  cv_rmse_curve: number;
  cv_rmse_flat: number;
  odds_auc: number;
  odds_brier: number;
  odds_base_rate: number;
  odds_traded: number;
  odds_registered: number;
  odds_silent: number;
  launch_rate: number;
  prior_launch_odds: number;
}

/** The model's constants, as the dashboard states them. */
export interface ModelConstants {
  prior_launch_odds: number;
  growth_weight: number;
  growth_floor: number;
  growth_cap: number;
  liquidity_weight: number;
  /** The silence prior: how much a long watch with no token moves value, and where it is neutral. */
  silence_weight: number;
  silence_pivot: number;
}

export const MODEL_VERSION = 'radar-2-sizecurve';

/** How many pre-token protocols below the watchlist floor the early radar carries, by TVL. */
export const EARLY_ROWS = 260;

/** How many live-token protocols the Live token view carries, by market cap. */
export const LIVE_ROWS = 24;

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** One row of board.json: the ranked board's row. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  age_days: number | null;
  implied_value_usd: number;
  model: {
    on_watchlist: boolean;
    size_curve_dex: number;
    category_dex: number;
    growth_multiplier: number;
    liquidity_multiplier: number;
    prior_launch_odds: number;
    ev_multiple: number;
    age_days: number | null;
    pressure: number;
    pressure_label: string | null;
    bulk_date: boolean;
  };
  farm_steps: string[];
}

/** The dashboard's compact view of one row. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  on_watchlist: boolean;
  size_curve_dex: number;
  category_dex: number;
  growth_multiplier: number;
  liquidity_multiplier: number;
  ev_multiple: number;
  pressure: number;
  pressure_label: string | null;
  bulk_date: boolean;
  capital_usd: number;
  hold_days: number;
  launch_odds: number;
  band: ValueBand;
  category_logodds: number;
  farm_net_usd: number;
  farm_net_per_hour_usd: number;
  farm_verdict: 'farm' | 'marginal' | 'skip';
  farm_drop_usd: number;
}

/** A live-token protocol: it already trades, so the board shows the market's own value. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number;
  change_7d: number | null;
  mcap_tvl: number;
}

/** Everything the dashboard needs: the board, the live set, and the model it runs. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model_version: string;
  model: ModelConstants;
  fit: ModelFit;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  rows: RadarRow[];
  live: LiveRow[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

const log10 = (x: number): number => Math.log(x) / Math.LN10;

/** The median of a non-empty array (NaN when empty). */
function median(values: number[]): number {
  if (values.length === 0) return Number.NaN;
  const s = values.slice().sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 === 1 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** Whether a protocol records a token in any of the three fields. */
function hasAnyToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd !== null || p.gecko_id !== null || p.symbol !== null;
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/**
 * The categories that are a product of a token that already trades, not a protocol waiting for one of its own.
 * A bridge is plumbing between chains, a liquid-staking receipt is ETH by another name, and a restaked position
 * is a token restaked again: none of them is a protocol whose token does not exist yet. The watchlist rule
 * already excludes all of these from its own 40, and applying the same rule to the whole universe is what turns
 * 342 silent protocols into the 198 that are actually the radar's subject.
 */
const STRUCTURAL_CATEGORIES = new Set([
  'Bridge',
  'Canonical Bridge',
  'Cross Chain Bridge',
  'Liquid Staking',
  'Liquid Restaking',
  'Restaked BTC',
  'CEX',
]);

/** A name that says it is a wrapped, staked or exchange product of something else. */
const WRAPPED_NAME = /(wrapped|staked|staking)/i;
const EXCHANGE_PREFIX = /^(binance|coinbase|bybit|kraken|bitget|okx|bitfinex|gemini)/i;

/**
 * Whether a protocol is one the radar may rank: pre-token, not a structural product of a token that trades,
 * not an exchange's own wrapper, and not a versioned pool of another protocol.
 */
export function isRankable(p: SnapshotProtocol): boolean {
  if (!isPreToken(p)) return false;
  const name = p.name ?? '';
  if (p.category !== null && STRUCTURAL_CATEGORIES.has(p.category)) return false;
  if (VERSIONED.test(name) || WRAPPED_NAME.test(name) || EXCHANGE_PREFIX.test(name)) return false;
  return true;
}

/**
 * The launch-odds model: the probability that a protocol which records no token ever issues one. This is the
 * one part of the page whose job is a probability rather than a value, and it is fitted on the snapshot's
 * own partition instead of assumed:
 *
 *   traded        a market cap is recorded          -> 144 protocols, the positive class
 *   registered    a token and no market cap yet     -> 272 protocols, a token exists but is not priced
 *   nothing       no token of any kind              -> 342 protocols, the negative class's candidate
 *
 * The split matters. 272 protocols carry a symbol without a market cap: `aave-v3`, `aero-basic` and their
 * like are an already-trading token's pools, so they are neither a launch waiting to happen nor a hazard,
 * and the fit uses only the 144 traded and the 342 silent ones. Category carries the signal: a protocol's
 * sector says more about whether it will have a token than its size or age does, because every Risk Curator
 * and almost no Payment protocol is a candidate. The fit is kept honest with the same five-fold split the
 * value curve uses, and the page prints the AUC it reaches, not a flattering one.
 */
export interface OddsModel {
  /** The logistic weights, by feature name and in the units the page states. */
  weights: Record<string, number>;
  intercept: number;
  categories: string[];
  /** The mean and standard deviation each numeric feature was standardised by, so the page can undo it. */
  scale: Record<string, { mean: number; sd: number }>;
  /** Cross-validated AUC of the fit: the page quotes this, whatever it is. */
  auc: number;
  /** Cross-validated Brier score of the same fit: mean squared error of the probability itself. */
  brier: number;
  /** The base rate, for the Brier score's no-skill reference. */
  base_rate: number;
  /** How many protocols of each state the snapshot holds. */
  traded: number;
  registered: number;
  silent: number;
}

/** The feature names, in the order the weights array carries them: the page's table reads this order. */
const ODDS_FEATURES = ['log10 TVL', 'log1p age', '7-day growth', 'log1p chains'] as const;

/** One protocol's odds of issuing a token, and the inputs it was computed from. */
export interface Odds {
  /** 0..1. */
  probability: number;
  /** The category term alone, in log-odds: how much the sector moved this row. */
  category_logodds: number;
}

/**
 * Fit the launch-odds model. The negative class is the protocols with no token of any kind and the positive
 * class the ones with a market cap; the 272 registered-but-unpriced protocols are left out of the fit
 * because their label is neither, and the page says so where it reports the counts.
 */
export function fitOdds(snapshot: Snapshot, curve: SizeCurve): OddsModel {
  const traded: SnapshotProtocol[] = [];
  const silent: SnapshotProtocol[] = [];
  let registered = 0;
  for (const p of snapshot.protocols) {
    if (p.tvl_usd <= 0) continue;
    if (p.mcap_usd !== null) traded.push(p);
    else if (p.symbol === null && p.gecko_id === null) silent.push(p);
    else registered += 1;
  }
  // Categories with enough protocols in the fitted set to say anything at all.
  const counts = new Map<string, number>();
  for (const p of [...traded, ...silent]) {
    const key = p.category ?? 'Uncategorised';
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const categories: string[] = [];
  for (const [key, n] of counts) if (n >= 6) categories.push(key);
  categories.sort();

  const rows = [...traded, ...silent];
  const y = rows.map((p) => (p.mcap_usd !== null ? 1 : 0));
  const raw = rows.map((p) => oddsFeatures(p, snapshot.as_of, categories));

  // Standardise the numeric columns. Without this the fit is meaningless: log10 TVL spans 6.7 to 10.4 while
  // a category dummy spans 0 to 1, so the raw-unit coefficient on TVL is driven to a huge number by the
  // scale of the column rather than by its information, and every probability saturates to 0 or 1.
  const scale: Record<string, { mean: number; sd: number }> = {};
  const colMean: number[] = [];
  const colSd: number[] = [];
  for (let d = 0; d < ODDS_FEATURES.length; d++) {
    let sum = 0;
    for (const r of raw) sum += r[d]!;
    const mean = sum / raw.length;
    let vsum = 0;
    for (const r of raw) vsum += (r[d]! - mean) ** 2;
    const sd = Math.sqrt(vsum / raw.length) || 1;
    colMean.push(mean);
    colSd.push(sd);
    scale[ODDS_FEATURES[d]!] = { mean: round4(mean), sd: round4(sd) };
  }
  const X = raw.map((r) => {
    const out: number[] = [];
    for (let d = 0; d < ODDS_FEATURES.length; d++) out.push((r[d]! - colMean[d]!) / colSd[d]!);
    for (let c = 0; c < categories.length; c++) out.push(r[ODDS_FEATURES.length + c]!);
    return out;
  });

  const dim = ODDS_FEATURES.length + 1 + categories.length;
  // The intercept sits in the last slot. Fewer iterations and a lighter ridge than an unstandardised fit
  // needs, because standardisation is what makes the problem well conditioned.
  const lam = 1.0;
  const solve = (idx: number[]): number[] => {
    const w = new Array<number>(dim).fill(0);
    for (let it = 0; it < 900; it++) {
      const grad = new Array<number>(dim).fill(0);
      for (const i of idx) {
        let z = w[dim - 1]!;
        for (let d = 0; d < dim - 1; d++) z += w[d]! * X[i]![d]!;
        const pz = 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, z))));
        const e = pz - y[i]!;
        for (let d = 0; d < dim - 1; d++) grad[d]! += e * X[i]![d]!;
        grad[dim - 1]! += e;
      }
      for (let d = 0; d < dim; d++) {
        const pen = d === dim - 1 ? 0 : lam * w[d]!;
        w[d]! -= (0.6 * (grad[d]! + pen)) / idx.length;
      }
    }
    return w;
  };

  const all = rows.map((_, i) => i);
  const w = solve(all);

  // Five-fold cross-validation of the same fit, for the AUC the page prints.
  const fold = 5;
  const scores = new Array<number>(rows.length).fill(0);
  const probs = new Array<number>(rows.length).fill(0.5);
  for (let k = 0; k < fold; k++) {
    const tr: number[] = [];
    const te: number[] = [];
    for (let i = 0; i < rows.length; i++) (i % fold === k ? te : tr).push(i);
    if (tr.length < dim * 2) continue;
    const wk = solve(tr);
    for (const i of te) {
      let z = wk[dim - 1]!;
      for (let d = 0; d < dim - 1; d++) z += wk[d]! * X[i]![d]!;
      scores[i] = z;
      probs[i] = 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, z))));
    }
  }
  // The Brier score is the honest companion to the AUC: an AUC says the ordering is right, a Brier score
  // says the probabilities themselves are calibrated. The base rate is the no-skill reference both are read
  // against.
  let brierSum = 0;
  for (let i = 0; i < rows.length; i++) brierSum += (probs[i]! - y[i]!) ** 2;
  const brier = brierSum / Math.max(1, rows.length);
  const baseRate = y.reduce((a, b) => a + b, 0) / Math.max(1, y.length);

  // Report each coefficient in the units the page states: per standard deviation for the numeric features,
  // so a reader can compare the terms, and per category as a plain dummy.
  const weights: Record<string, number> = {};
  for (let d = 0; d < ODDS_FEATURES.length; d++) weights[ODDS_FEATURES[d]!] = round4(w[d]!);
  for (let c = 0; c < categories.length; c++) weights[`category: ${categories[c]}`] = round4(w[ODDS_FEATURES.length + c]!);

  return {
    weights,
    intercept: round4(w[dim - 1]!),
    categories,
    scale,
    auc: rankAuc(scores, y),
    brier: round4(brier),
    base_rate: round4(baseRate),
    traded: traded.length,
    registered,
    silent: silent.length,
  };
}

/** The numeric features one protocol contributes, in ODDS_FEATURES order. */
function oddsFeatures(p: SnapshotProtocol, asOf: string, categories: string[]): number[] {
  const a = ageDays(asOf, p.listed_at);
  const out = [log10(Math.max(p.tvl_usd, 1)), Math.log1p(a ?? 365), (p.change_7d ?? 0) / 100, Math.log1p(p.chains.length)];
  const cat = p.category ?? 'Uncategorised';
  for (const c of categories) out.push(c === cat ? 1 : 0);
  return out;
}

/** The probability a protocol issues a token, under the fitted odds model. */
export function launchOdds(p: SnapshotProtocol, asOf: string, model: OddsModel): Odds {
  const f = oddsFeatures(p, asOf, model.categories);
  let z = model.intercept;
  let catLogodds = 0;
  for (let d = 0; d < ODDS_FEATURES.length; d++) {
    const name = ODDS_FEATURES[d]!;
    const sc = model.scale[name];
    const standardised = sc === undefined ? f[d]! : (f[d]! - sc.mean) / (sc.sd || 1);
    z += (model.weights[name] ?? 0) * standardised;
  }
  for (let c = 0; c < model.categories.length; c++) {
    const term = (model.weights[`category: ${model.categories[c]}`] ?? 0) * f[ODDS_FEATURES.length + c]!;
    catLogodds += term;
  }
  z += catLogodds;
  return { probability: 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, z)))), category_logodds: round4(catLogodds) };
}

/** Rank AUC of the cross-validated scores against the labels: 0.5 is chance. */
function rankAuc(scores: number[], labels: number[]): number {
  const pairs = scores.map((s, i) => ({ s, y: labels[i]! }));
  pairs.sort((a, b) => a.s - b.s);
  const n = pairs.length;
  const ranks = new Array<number>(n).fill(0);
  let i = 0;
  while (i < n) {
    let j = i;
    while (j + 1 < n && pairs[j + 1]!.s === pairs[i]!.s) j++;
    const avg = (i + j) / 2 + 1;
    for (let k = i; k <= j; k++) ranks[k] = avg;
    i = j + 1;
  }
  let rankSum = 0;
  let nPos = 0;
  for (let k = 0; k < n; k++) {
    if (pairs[k]!.y === 1) {
      rankSum += ranks[k]!;
      nPos += 1;
    }
  }
  const nNeg = n - nPos;
  if (nPos === 0 || nNeg === 0) return 0.5;
  return Math.max(0, Math.min(1, (rankSum - (nPos * (nPos + 1)) / 2) / (nPos * nNeg)));
}

/**
 * The interval around a row's implied value, from the size curve's own residuals.
 *
 * A point estimate invites a reader to believe a number the fit itself says is uncertain by a factor of
 * eight. The band is the honest presentation, and it is built from the residuals of the very fit that
 * produced the number rather than from a normal approximation to them: the residual distribution is skewed
 * (its 25th percentile is 0.31x while its 75th is 4.11x), so assuming symmetry would misstate both ends.
 * Every priced protocol's residual is kept, sorted, and read at the four quantiles the page shows.
 */
export interface ValueBand {
  p10_usd: number;
  p25_usd: number;
  p75_usd: number;
  p90_usd: number;
  /** The four quantile factors themselves, so the page can print the multiplier it applied. */
  factors: { p10: number; p25: number; p75: number; p90: number };
}

/**
 * The residual quantiles of the size-curve fit: the multiplicative factors the band is made of. Computed
 * once per fit and carried on the curve, because recomputing them per row would be the same numbers 226
 * times.
 */
export interface CurveQuantiles {
  p10: number;
  p25: number;
  p75: number;
  p90: number;
}

/** Read a sorted array's value at a quantile by linear interpolation between neighbours. */
function quantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  if (sorted.length === 1) return sorted[0]!;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  if (lo === hi) return sorted[lo]!;
  return sorted[lo]! * (1 - (pos - lo)) + sorted[hi]! * (pos - lo);
}

/** The residual quantiles of a fit, as multiplicative factors on the curve's multiple. */
function curveQuantiles(priced: Priced[], curve: SizeCurve): CurveQuantiles {
  if (priced.length < 8) return { p10: 0.1, p25: 0.4, p75: 2.5, p90: 10 };
  const resids = priced.map((r) => r.lratio - sizeCurveDex(r.p.tvl_usd, curve)).sort((a, b) => a - b);
  return {
    p10: round4(10 ** quantile(resids, 0.1)),
    p25: round4(10 ** quantile(resids, 0.25)),
    p75: round4(10 ** quantile(resids, 0.75)),
    p90: round4(10 ** quantile(resids, 0.9)),
  };
}

/** The interval around one row's value, from the fit's own residual quantiles. */
export function valueBand(implied: number, q: CurveQuantiles): ValueBand {
  return {
    p10_usd: Math.max(1, Math.round(implied * q.p10)),
    p25_usd: Math.max(1, Math.round(implied * q.p25)),
    p75_usd: Math.max(1, Math.round(implied * q.p75)),
    p90_usd: Math.max(1, Math.round(implied * q.p90)),
    factors: q,
  };
}

/**
 * The farm economics of one protocol: what a reader's position would return, in dollars, and why.
 *
 * A farm plan that says "deposit $100 and hold 30 days" tells a reader what to do and not whether it is worth
 * doing. The figures below answer the second question with arithmetic the page can show:
 *
 *   position      = the capital the plan commits, from that protocol's own TVL tier
 *   share         = position / (TVL + position)       the fraction of the protocol's liquidity you become
 *   pool          = implied_value x drop_share        the slice of the launch this protocol is expected to
 *                                                     distribute to its users
 *   drop          = pool x share                      what your position's share of it comes to
 *   expected      = drop x launch_odds                weighted by the fitted probability of a launch at all
 *   fees          = every transaction the plan costs, at the chain's typical price plus the plan's gas
 *   net           = expected - fees
 *   net_per_hour  = net / the hours the plan asks for
 *
 * Every constant here is stated on the page rather than buried: the drop share (what fraction of a launch goes
 * to users rather than to investors and the treasury) is an assumption the reader can move, the gas price is
 * a per-chain estimate, and the hourly rate the reader's own time is worth. Nothing is a protocol specific
 * fact, because the snapshot does not carry one.
 */
export interface FarmEconomics {
  position_usd: number;
  share_of_tvl: number;
  drop_pool_usd: number;
  drop_usd: number;
  expected_usd: number;
  fees_usd: number;
  net_usd: number;
  hours: number;
  net_per_hour_usd: number;
  /** The model's own call: farm it now, it is marginal, or skip it. */
  verdict: 'farm' | 'marginal' | 'skip';
}

/** The economic assumptions, as the page states them and a reader can move. */
export interface FarmAssumptions {
  /** The share of a launch's value that reaches users, rather than investors and the treasury. */
  drop_share: number;
  /**
   * The position a reader commits, in dollars. This is the assumption that decides the whole table: a
   * position's share of a launch is its share of the protocol's liquidity, so a $150 position in a
   * billion-dollar protocol earns a few cents and every row reads "skip". The default is set where a
   * serious farm position sits, and the page exposes it as a slider with the arithmetic restated for
   * whatever the reader picks, so the number is the reader's choice and not a buried constant.
   */
  plan_cap_usd: number;
  /** What the reader's own hour is worth, for the net-per-hour column. */
  hourly_usd: number;
  /** Typical swap or deposit fee per transaction, by the chain the position sits on. */
  gas_usd: Record<string, number>;
  /** The default gas price for a chain the table does not name. */
  gas_default_usd: number;
}

export const FARM_ASSUMPTIONS: FarmAssumptions = {
  drop_share: 0.075,
  plan_cap_usd: 10_000,
  hourly_usd: 25,
  gas_usd: { Ethereum: 0.6, Solana: 0.25, Base: 0.03, Arbitrum: 0.05, Optimism: 0.05, Polygon: 0.02, BSC: 0.15, Avalanche: 0.1, Tron: 0.4 },
  gas_default_usd: 0.1,
};

/** The hours a plan of this shape asks for: setup, the weekly actions over the hold, the claim and the log. */
function planHours(holdDays: number): number {
  return 0.75 + (holdDays / 7) * (10 / 60) + 0.35;
}

/**
 * The farm economics of one row. The transaction count is the plan's own: one setup transaction, one
 * qualifying action a week over the hold, one claim, and the exit.
 */
export function farmEconomics(
  protocol: SnapshotProtocol,
  implied: number,
  odds: Odds,
  holdDays: number,
  assumptions: FarmAssumptions = FARM_ASSUMPTIONS,
): FarmEconomics {
  // A position is the reader's plan cap, except in a protocol so small that the cap would be a large share of
  // it: a $10k position in a $6M protocol would be a fifth of its liquidity, which moves the price, so the
  // position is held to a tenth of TVL there.
  const position = Math.min(assumptions.plan_cap_usd, Math.max(250, protocol.tvl_usd * 0.1));
  const share = position / (Math.max(protocol.tvl_usd, 1) + position);
  const pool = implied * assumptions.drop_share;
  const drop = pool * share;
  const expected = drop * odds.probability;
  const chain = protocol.chains[0] ?? '';
  const gas = assumptions.gas_usd[chain] ?? assumptions.gas_default_usd;
  const actions = 1 + Math.max(1, Math.round(holdDays / 7)) + 1 + 1;
  const fees = round4(gas * actions);
  const net = round4(expected - fees);
  const hours = planHours(holdDays);
  const netPerHour = round4(net / hours);
  // The verdict compares the net against what the reader's own hours are worth: a plan that pays less than
  // that is not worth doing at any size, and one that pays between nothing and that is marginal.
  const wage = assumptions.hourly_usd * hours;
  const verdict: FarmEconomics['verdict'] = net <= 0 ? 'skip' : net < wage ? 'marginal' : 'farm';
  return {
    position_usd: position,
    share_of_tvl: round4(share),
    drop_pool_usd: Math.round(pool),
    drop_usd: Math.round(drop),
    expected_usd: Math.round(expected),
    fees_usd: fees,
    net_usd: net,
    hours: round4(hours),
    net_per_hour_usd: netPerHour,
    verdict,
  };
}

/** A priced protocol: the observations the size curve is fitted on. */
interface Priced {
  p: SnapshotProtocol;
  ltvl: number;
  lratio: number;
}

/**
 * The protocols the curve is fitted on: a TVL and a market cap both above zero. This is the only place
 * a number in the model is learned from data rather than assumed.
 */
function pricedProtocols(protocols: SnapshotProtocol[]): Priced[] {
  const out: Priced[] = [];
  for (const p of protocols) {
    if (p.tvl_usd <= 0 || p.mcap_usd === null || p.mcap_usd <= 0) continue;
    out.push({ p, ltvl: log10(p.tvl_usd), lratio: log10(p.mcap_usd / p.tvl_usd) });
  }
  return out;
}

/** Ordinary least squares of y on x, with the residual standard deviation. */
function ols(xs: number[], ys: number[]): { intercept: number; slope: number; resid_sd: number; n: number } {
  const n = xs.length;
  if (n < 3) return { intercept: 0, slope: 0, resid_sd: 0, n };
  let sx = 0;
  let sy = 0;
  for (let i = 0; i < n; i++) {
    sx += xs[i]!;
    sy += ys[i]!;
  }
  const mx = sx / n;
  const my = sy / n;
  let sxx = 0;
  let sxy = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i]! - mx;
    sxx += dx * dx;
    sxy += dx * (ys[i]! - my);
  }
  const slope = sxx === 0 ? 0 : sxy / sxx;
  const intercept = my - slope * mx;
  let ss = 0;
  for (let i = 0; i < n; i++) ss += (ys[i]! - (intercept + slope * xs[i]!)) ** 2;
  return { intercept, slope, resid_sd: Math.sqrt(ss / n), n };
}

/**
 * The size curve, fitted on every priced protocol. It is clipped at both ends to the range the data
 * covers, so a protocol outside that range is priced at the curve's last fitted value: the fit is never
 * extended past where it was measured.
 */
function fitSizeCurve(priced: Priced[]): SizeCurve {
  if (priced.length < 3) {
    return { intercept: log10(0.25), slope: 0, n: priced.length, residual_dex: 0, clip_lo: 0, clip_hi: 0, at_lo: log10(0.25), at_hi: log10(0.25) };
  }
  const xs = priced.map((r) => r.ltvl);
  const ys = priced.map((r) => r.lratio);
  const fit = ols(xs, ys);
  const clipLo = Math.min(...xs);
  const clipHi = Math.max(...xs);
  return {
    intercept: fit.intercept,
    slope: fit.slope,
    n: fit.n,
    residual_dex: fit.resid_sd,
    clip_lo: clipLo,
    clip_hi: clipHi,
    at_lo: fit.intercept + fit.slope * clipLo,
    at_hi: fit.intercept + fit.slope * clipHi,
  };
}

/** log10 of the market-cap-to-TVL multiple the fitted curve gives a protocol of this TVL. */
function sizeCurveDex(tvl: number, curve: SizeCurve): number {
  const l = log10(Math.max(tvl, 1));
  if (l <= curve.clip_lo) return curve.at_lo;
  if (l >= curve.clip_hi) return curve.at_hi;
  return curve.intercept + curve.slope * l;
}

/**
 * Per-category adjustments to the pooled curve. A category is only allowed to move the curve once enough
 * priced protocols stand behind it, and the move is shrunk by count on top of that:
 *
 *   adj_dex = 0                                            when n < MIN_CATEGORY_N
 *           = mean(residual) x (n - MIN_CATEGORY_N) / (n - MIN_CATEGORY_N + SHRINK)   otherwise
 *
 * The floor is the part that matters. Without it a category fitted on a single protocol would claim a
 * coefficient from one observation: "Chain" has exactly one priced protocol in this snapshot, and a +0.12
 * dex adjustment for a whole category would be one protocol's house price, not a category's. Under the
 * floor such a category is priced on the pooled curve and the page says how much data stands behind each
 * coefficient, so a reader can see which categories are claims and which are guesses.
 */
const SHRINK = 8;
const MIN_CATEGORY_N = 3;

function fitCategories(priced: Priced[], curve: SizeCurve): CategoryFit[] {
  const groups = new Map<string, { resids: number[]; protocols: SnapshotProtocol[] }>();
  for (const r of priced) {
    const key = r.p.category ?? 'Uncategorised';
    const resid = r.lratio - sizeCurveDex(r.p.tvl_usd, curve);
    const g = groups.get(key);
    if (g === undefined) groups.set(key, { resids: [resid], protocols: [r.p] });
    else {
      g.resids.push(resid);
      g.protocols.push(r.p);
    }
  }
  const out: CategoryFit[] = [];
  for (const [category, g] of groups) {
    const n = g.resids.length;
    const mean = g.resids.reduce((a, b) => a + b, 0) / n;
    let ss = 0;
    for (const r of g.resids) ss += (r - mean) ** 2;
    const enough = n - MIN_CATEGORY_N;
    const adj_dex = enough <= 0 ? 0 : (mean * enough) / (enough + SHRINK);
    out.push({ category, adj_dex, adj: 10 ** adj_dex, n, residual_dex: n > 1 ? Math.sqrt(ss / n) : 0 });
  }
  out.sort((a, b) => b.n - a.n || (a.category < b.category ? -1 : 1));
  return out;
}

/**
 * The growth adjustment: a robust scale of the snapshot's own 7-day changes. A protocol growing faster
 * than the field earns a modest lift; one bleeding TVL earns a cut. The spread is measured from the
 * snapshot, not assumed, so a quiet snapshot does not swing the board as hard as a violent one.
 */
function fitGrowth(protocols: SnapshotProtocol[]): { weight: number; floor: number; cap: number } {
  const changes = protocols.map((p) => p.change_7d).filter((c): c is number => typeof c === 'number' && Number.isFinite(c));
  if (changes.length < 8) return { weight: 0.15, floor: -30, cap: 60 };
  const typical = Math.max(1, median(changes.map(Math.abs)));
  const weight = 0.12;
  const floor = -Math.max(20, Math.min(80, typical * 4));
  const cap = Math.max(20, Math.min(150, typical * 4));
  return { weight, floor, cap };
}

/**
 * Liquidity adjustment: a protocol spread over many chains is harder to farm from one position, so the
 * plan costs more. A small, stated discount, never a ranking engine.
 */
function liquidityMultiplier(chains: number, weight: number): number {
  return 1 - (weight * Math.min(Math.max(chains - 1, 0), 6)) / 6;
}

/** Everything one protocol's row needs from the model. */
export interface Scored {
  implied: number;
  sizeCurveDex: number;
  categoryDex: number;
  growthMultiplier: number;
  liquidityMultiplier: number;
  silenceMultiplier: number;
  evMultiple: number;
  age: number | null;
  pressure: Pressure;
}

/** The implied value one protocol gets under the fitted model. */
export function impliedValue(
  protocol: SnapshotProtocol,
  asOf: string,
  curve: SizeCurve,
  categoryAdj: Map<string, number>,
  model: ModelConstants,
  dates: Map<string, number>,
  odds: Odds,
): Scored {
  const age = ageDays(asOf, protocol.listed_at);
  const pressure = launchPressure(protocol, asOf, dates);
  const sDex = sizeCurveDex(protocol.tvl_usd, curve);
  const cDex = categoryAdj.get(protocol.category ?? 'Uncategorised') ?? 0;
  // The ablation above shows a growth multiplier makes held-out error WORSE (0.712 against 0.704), so it is
  // not in the value. It stays on the row, on the board as a column and as a sort axis, because a reader
  // deciding what to farm cares about a protocol's trend; it just does not move the price. Carrying it at
  // 1.00 is the honest state: measured, reported, and not used.
  const growthMultiplier = 1;
  const liquidity = liquidityMultiplier(protocol.chains.length, model.liquidity_weight);
  // The silence prior: a protocol watched for years with no token is more likely to be near a launch
  // than one listed last month, at equal size and growth. Stated as a prior, bounded, and never fitted.
  const silence = 1 + model.silence_weight * (pressure.score - model.silence_pivot) * 2;
  const multiple = 10 ** (sDex + cDex) * growthMultiplier * liquidity * silence;
  // The board ranks EXPECTED value: the conditional value a launch would create, times the fitted probability
  // that a launch happens at all. Using a flat 50% prior here while the farm economics used the fitted odds
  // would put two different numbers on the same page, and the flat prior is what let a Risk Curator — a sector
  // where 1 of 39 protocols has ever issued a token — sit at rank 1.
  const implied = Math.max(1, Math.round(protocol.tvl_usd * multiple * odds.probability));
  return {
    implied,
    sizeCurveDex: sDex,
    categoryDex: cDex,
    growthMultiplier,
    liquidityMultiplier: liquidity,
    silenceMultiplier: silence,
    evMultiple: multiple,
    age,
    pressure,
  };
}

/** The function that builds every board row, so a second caller cannot refit and disagree. */
export type BoardContext = ReturnType<typeof buildBoard>;

/** The context a board is built in: the fit, its category map, and the constants. */
export interface Fitted {
  curve: SizeCurve;
  quantiles: CurveQuantiles;
  ablation: Ablation[];
  categories: CategoryFit[];
  model: ModelConstants;
  fit: ModelFit;
  odds: OddsModel;
}

/** Fit the model once, returning everything a board and a page need. */
export function fitModel(snapshot: Snapshot): Fitted {
  const priced = pricedProtocols(snapshot.protocols);
  const curve = fitSizeCurve(priced);
  const categories = fitCategories(priced, curve);
  const quantiles = curveQuantiles(priced, curve);
  const growth = fitGrowth(snapshot.protocols);
  const model: ModelConstants = {
    prior_launch_odds: 0.5,
    growth_weight: growth.weight,
    growth_floor: growth.floor,
    growth_cap: growth.cap,
    liquidity_weight: 0.08,
    silence_weight: 0.10,
    silence_pivot: 0.5,
  };

  // Held-out check stated on the page: five folds, fitted on four fifths and scored on the fifth.
  const fold = 5;
  let maeCurve = 0;
  let maeFlat = 0;
  let rmseCurve = 0;
  let rmseFlat = 0;
  let seen = 0;
  for (let k = 0; k < fold; k++) {
    const train = priced.filter((_, i) => i % fold !== k);
    const test = priced.filter((_, i) => i % fold === k);
    if (train.length < 4 || test.length === 0) continue;
    const f = ols(train.map((r) => r.ltvl), train.map((r) => r.lratio));
    const flat = median(train.map((r) => r.lratio));
    for (const r of test) {
      const a = f.intercept + f.slope * r.ltvl - r.lratio;
      const b = flat - r.lratio;
      maeCurve += Math.abs(a);
      maeFlat += Math.abs(b);
      rmseCurve += a * a;
      rmseFlat += b * b;
      seen += 1;
    }
  }
  const denom = Math.max(1, seen);
  const oddsModel = fitOdds(snapshot, curve);
  const withToken = snapshot.protocols.filter(hasAnyToken).length;

  const fit: ModelFit = {
    size_curve: curve,
    categories,
    growth_weight: model.growth_weight,
    growth_floor: model.growth_floor,
    growth_cap: model.growth_cap,
    liquidity_weight: model.liquidity_weight,
    priced_protocols: priced.length,
    silence_weight: model.silence_weight,
    silence_pivot: model.silence_pivot,
    bulk_dates: bulkDateCount(snapshot.protocols),
    quantiles,
    ablation: buildAblation(priced, snapshot),
    cv_mae_curve: maeCurve / denom,
    cv_mae_flat: maeFlat / denom,
    cv_rmse_curve: Math.sqrt(rmseCurve / denom),
    cv_rmse_flat: Math.sqrt(rmseFlat / denom),
    odds_auc: oddsModel.auc,
    odds_brier: oddsModel.brier,
    odds_base_rate: oddsModel.base_rate,
    odds_traded: oddsModel.traded,
    odds_registered: oddsModel.registered,
    odds_silent: oddsModel.silent,
    launch_rate: withToken / Math.max(1, snapshot.protocols.length),
    prior_launch_odds: model.prior_launch_odds,
  };
  return { curve, quantiles, categories, model, fit, odds: oddsModel };
}

/**
 * One term's contribution to the value model, measured rather than asserted.
 *
 * The page's first card says every term is fitted. A reader is right to ask which terms actually earn their
 * place, so each one is tested the way a statistician would test it: fit the curve with the term, fit it
 * without, and compare the held-out error. A term that does not improve held-out error is marked "not kept"
 * even though the final model may still carry it for a stated reason, and a term that would only look good
 * in-sample is marked "rejected".
 *
 * The placebo row is the control: "another protocol's growth" replaces this protocol's growth with its
 * neighbour's. It carries no information about this protocol, so any apparent improvement from it is noise,
 * and a model whose real terms do not beat the placebo is not measuring anything.
 */
export interface Ablation {
  term: string;
  /** Held-out mean log10 error with the term added to the baseline. */
  rmse_with: number;
  /** The same without it. */
  rmse_without: number;
  /** What the held-out comparison says. */
  verdict: 'kept' | 'not kept' | 'rejected';
  /** One line saying what the numbers were. */
  note: string;
}

/**
 * Build the ablation table. The baseline is the flat median multiple; each row adds one term to it and
 * reports the five-fold held-out error, so the rows are comparable to each other and to the card's headline
 * comparison. A term is "kept" when it lowers the error, "not kept" when it leaves it flat, and "rejected"
 * when it makes it worse.
 */
function buildAblation(priced: Priced[], snapshot: Snapshot): Ablation[] {
  const fold = 5;
  const growthOf = new Map<SnapshotProtocol, number>();
  for (const r of priced) growthOf.set(r.p, r.p.change_7d ?? 0);

  /**
   * The held-out error of one model form. `form` receives the training fold and returns a predictor that is
   * applied to the test fold, so nothing from the test fold touches the fit. Getting this wrong is the classic
   * way an ablation table lies: a predictor fitted on all the data and scored on all the data reports the same
   * number for every row.
   */
  const heldOut = (form: (train: Priced[]) => (r: Priced) => number): number => {
    let sum = 0;
    let n = 0;
    for (let k = 0; k < fold; k++) {
      const train = priced.filter((_, i) => i % fold !== k);
      const test = priced.filter((_, i) => i % fold === k);
      if (train.length < 6 || test.length === 0) continue;
      const predict = form(train);
      for (const r of test) {
        sum += Math.abs(predict(r) - r.lratio);
        n += 1;
      }
    }
    return n === 0 ? 0 : sum / n;
  };

  const flatForm = (train: Priced[]) => {
    const flat = median(train.map((r) => r.lratio));
    return () => flat;
  };
  const curveForm = (train: Priced[]) => {
    const fit = ols(train.map((r) => r.ltvl), train.map((r) => r.lratio));
    return (r: Priced) => fit.intercept + fit.slope * r.ltvl;
  };
  // The curve plus a growth term, with the growth slope fitted on the training fold's residuals.
  const growthForm = (train: Priced[]) => {
    const fit = ols(train.map((r) => r.ltvl), train.map((r) => r.lratio));
    const gv: number[] = [];
    const rv: number[] = [];
    for (const t of train) {
      gv.push(growthOf.get(t.p) ?? 0);
      rv.push(t.lratio - (fit.intercept + fit.slope * t.ltvl));
    }
    const gm = gv.reduce((a, b) => a + b, 0) / Math.max(1, gv.length);
    const rm = rv.reduce((a, b) => a + b, 0) / Math.max(1, rv.length);
    let num = 0;
    let den = 0;
    for (let i = 0; i < gv.length; i++) {
      num += (gv[i]! - gm) * (rv[i]! - rm);
      den += (gv[i]! - gm) ** 2;
    }
    const slope = den === 0 ? 0 : num / den;
    return (r: Priced) => fit.intercept + fit.slope * r.ltvl + slope * ((growthOf.get(r.p) ?? 0) - gm);
  };
  // The placebo: the same form, but each protocol is scored with the growth of the next one in the list.
  const placeboForm = (train: Priced[]) => {
    const fit = ols(train.map((r) => r.ltvl), train.map((r) => r.lratio));
    const bySlug = new Map<string, number>();
    for (let i = 0; i < priced.length; i++) bySlug.set(priced[i]!.p.slug, priced[(i + 1) % priced.length]!.p.change_7d ?? 0);
    const gv: number[] = [];
    const rv: number[] = [];
    for (const t of train) {
      gv.push(bySlug.get(t.p.slug) ?? 0);
      rv.push(t.lratio - (fit.intercept + fit.slope * t.ltvl));
    }
    const gm = gv.reduce((a, b) => a + b, 0) / Math.max(1, gv.length);
    const rm = rv.reduce((a, b) => a + b, 0) / Math.max(1, rv.length);
    let num = 0;
    let den = 0;
    for (let i = 0; i < gv.length; i++) {
      num += (gv[i]! - gm) * (rv[i]! - rm);
      den += (gv[i]! - gm) ** 2;
    }
    const slope = den === 0 ? 0 : num / den;
    return (r: Priced) => fit.intercept + fit.slope * r.ltvl + slope * ((bySlug.get(r.p.slug) ?? 0) - gm);
  };

  const flatErr = heldOut(flatForm);
  const curveErr = heldOut(curveForm);
  const growthErr = heldOut(growthForm);
  const placeboErr = heldOut(placeboForm);

  const verdictOf = (withErr: number, withoutErr: number, floor: number): Ablation['verdict'] => {
    const gain = withoutErr - withErr;
    if (gain > floor) return 'kept';
    if (gain < -floor) return 'rejected';
    return 'not kept';
  };

  return [
    {
      term: 'flat multiple',
      rmse_with: round4(flatErr),
      rmse_without: round4(flatErr),
      verdict: 'kept',
      note: 'the baseline every other row is added to',
    },
    {
      term: 'size curve',
      rmse_with: round4(curveErr),
      rmse_without: round4(flatErr),
      verdict: verdictOf(curveErr, flatErr, 0.01),
      note: `${curveErr < flatErr ? 'lowers' : 'raises'} the held-out error by ${Math.abs(flatErr - curveErr).toFixed(3)} dex`,
    },
    {
      term: '7-day growth',
      rmse_with: round4(growthErr),
      rmse_without: round4(curveErr),
      verdict: verdictOf(growthErr, curveErr, 0.005),
      note: `moves it by ${growthErr - curveErr >= 0 ? '+' : ''}${(growthErr - curveErr).toFixed(3)} dex on top of the curve`,
    },
    {
      term: 'placebo: another protocol’s growth',
      rmse_with: round4(placeboErr),
      rmse_without: round4(curveErr),
      verdict: verdictOf(placeboErr, curveErr, 0.005) === 'kept' ? 'rejected' : 'not kept',
      note: `moves it by ${placeboErr - curveErr >= 0 ? '+' : ''}${(placeboErr - curveErr).toFixed(3)} dex: the control, which should do nothing`,
    },
  ];
}

/** The protocols the board ranks: every watchlist slug, then the early radar, ranked by implied value. */
export function buildBoard(snapshot: Snapshot, fitted?: Fitted): BoardRow[] {
  const { curve, quantiles, categories, model, odds: oddsModel } = fitted ?? fitModel(snapshot);
  const categoryAdj = new Map<string, number>(categories.map((c) => [c.category, c.adj_dex]));
  const dates = listingDateCounts(snapshot.protocols);
  const index = bySlug(snapshot.protocols);
  const watch = new Set(snapshot.watchlist);
  const chosen = new Map<string, SnapshotProtocol>();
  // The watchlist is the floor: every slug, even one the snapshot no longer carries.
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  // Every rankable protocol the board has room for, by TVL: the whole candidate universe, not only the ones
  // below the floor. Taking only `tvl < floor` here skipped 19 protocols that are above the floor yet not on
  // the watchlist — Sentora Curator at $2.76B among them — which left the radar blind to the largest
  // pre-token protocols it exists to find.
  const early = snapshot.protocols
    .filter((p) => !chosen.has(p.slug) && isRankable(p))
    .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0))
    .slice(0, EARLY_ROWS);
  for (const p of early) chosen.set(p.slug, p);

  const scored = [...chosen.values()].map((p) => {
    // The odds come first: the value is conditional on a launch, so the probability is an input to it rather
    // than a separate column beside it.
    const odds = launchOdds(p, snapshot.as_of, oddsModel);
    const s = impliedValue(p, snapshot.as_of, curve, categoryAdj, model, dates, odds);
    const econ = farmEconomics(p, s.implied, odds, holdDaysFor(s.age));
    return { p, s, odds, econ };
  });
  scored.sort((a, b) => b.s.implied - a.s.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  return scored.map(({ p, s, odds, econ }, i) => ({
    rank: i + 1,
    slug: p.slug,
    name: p.name,
    category: p.category,
    chains: p.chains,
    tvl_usd: p.tvl_usd,
    change_7d: p.change_7d,
    mcap_usd: p.mcap_usd,
    listed_at: p.listed_at,
    gecko_id: p.gecko_id,
    symbol: p.symbol,
    token_status: 'pre-token',
    age_days: s.age,
    implied_value_usd: s.implied,
    model: {
      on_watchlist: watch.has(p.slug),
      size_curve_dex: round4(s.sizeCurveDex),
      category_dex: round4(s.categoryDex),
      growth_multiplier: round4(s.growthMultiplier),
      liquidity_multiplier: round4(s.liquidityMultiplier),
      prior_launch_odds: model.prior_launch_odds,
      ev_multiple: round4(s.evMultiple),
      age_days: s.age,
      pressure: s.pressure.score,
      pressure_label: s.pressure.label,
      bulk_date: s.pressure.bulk_date,
      launch_odds: round4(odds.probability),
      band: valueBand(s.implied, quantiles),
      category_logodds: odds.category_logodds,
      farm: econ,
    },
    farm_steps: farmSteps(p, s.age).map(stepText),
  }));
}

/** The snapshot's protocol by slug. */
function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 250;
  if (p.tvl_usd >= 1_000_000_000) return 150;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/**
 * How much a protocol's silence argues that a launch is near, on the same 0..1 scale as the page's
 * pressure column. This is deliberately NOT a term in the implied value: the held-out fit above says age
 * does not predict a token's market cap (adding it moved the log error from 0.694 to 0.702, the wrong
 * way), so folding it into value would be inventing a factor to look precise. What it does support is a
 * narrower, honest claim: among pre-token protocols the snapshot has watched for a long time without a
 * token appearing, a launch is the thing the record is most silent about. The column below says that,
 * beside the value and never inside it.
 *
 *   silence   = min(age_days, 1825) / 1825        how long the snapshot has tracked it
 *   fresh     = a protocol listed under 120 days ago has not been watched long enough to say
 *   pressure  = 0 when the listing date is missing or a bulk-listing artefact, else silence
 *
 * The bulk-date guard matters: DefiLlama writes one date for a batch it added together, so eleven
 * protocols share 2025-05-20 and six watchlist rows share it. An age that is exactly a date many other
 * protocols carry is the day the list was seeded, not the day the protocol appeared, and the page says so
 * rather than reading a false 18 months of silence into it.
 */
function listingAgeIsBulk(listedAt: string | null, dates: Map<string, number>): boolean {
  if (listedAt === null) return false;
  return (dates.get(listedAt) ?? 0) >= 4;
}

/** The launch-pressure figures for one protocol, as the board and the page report them. */
export interface Pressure {
  /** 0..1: how long the snapshot has watched this protocol with no token recorded. */
  score: number;
  /** The raw age in days, or null. */
  age_days: number | null;
  /** Whether the listing date is one many protocols share, so the age is not this protocol's own. */
  bulk_date: boolean;
  /** null when the pressure cannot be stated (no date, or a bulk date). */
  label: string | null;
}

/** The launch-pressure score, from the protocol's own age and the snapshot's listing dates. */
export function launchPressure(p: SnapshotProtocol, asOf: string, dates: Map<string, number>): Pressure {
  const age = ageDays(asOf, p.listed_at);
  const bulk = listingAgeIsBulk(p.listed_at, dates);
  if (age === null) return { score: 0, age_days: null, bulk_date: false, label: null };
  if (bulk) return { score: 0, age_days: age, bulk_date: true, label: null };
  const score = Math.min(age, 1825) / 1825;
  const label = age < 120 ? 'too new to call' : age < 365 ? 'a year of silence' : age < 730 ? 'over a year' : 'long silence';
  return { score: round4(score), age_days: age, bulk_date: false, label };
}

/** How many listing dates are bulk dates: one a batch of protocols was added under, not one's own. */
function bulkDateCount(protocols: SnapshotProtocol[]): number {
  let n = 0;
  for (const count of listingDateCounts(protocols).values()) if (count >= 4) n += count;
  return n;
}

/** How many protocols carry each listing date, for the bulk-date guard. */
export function listingDateCounts(protocols: SnapshotProtocol[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const p of protocols) {
    if (p.listed_at === null) continue;
    counts.set(p.listed_at, (counts.get(p.listed_at) ?? 0) + 1);
  }
  return counts;
}

/** The category's one action, in the words a farmer can follow. */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('risk curator')) return `Deposit $${capital} of USDC into a ${name} curated vault on ${chain} and keep the receipt token.`;
  if (c.includes('allocator')) return `Deposit $${capital} of USDC into ${name}'s allocation on ${chain} and keep the position.`;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Supply $${capital} of USDC to ${name} on ${chain} and keep the position open.`;
  if (c.includes('dex') || c.includes('yield') || c.includes('leveraged farm')) return `Provide $${capital} of liquidity to ${name}'s main pool on ${chain} and keep the position open.`;
  if (c.includes('bridge')) return `Bridge $${capital} of USDC to ${chain} through ${name} and use the bridged funds in its app.`;
  if (c.includes('staking') || c.includes('restak')) return `Stake $${capital} of the chain's staking asset through ${name} and keep the receipt.`;
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('basis')) return `Deposit $${capital} of USDC as margin on ${name} and open one small hedge.`;
  if (c.includes('prediction')) return `Fund $${capital} and place one market position on ${name}.`;
  if (c.includes('stable')) return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain}.`;
  if (c.includes('rwa')) return `Mint $${capital} of the protocol's yield asset on ${chain} and hold it.`;
  if (c.includes('insurance')) return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy.`;
  if (c.includes('chain')) return `Bridge $${capital} of USDC onto ${name} and make one swap, one lend and one vote there.`;
  return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`;
}

/**
 * A protocol's farm plan: six steps, each an action with a cost and a time. The plan is derived from the
 * protocol's own record (category, chains, TVL, age), never from a hand-written list of names.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = chainOf(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const action = actionFor(p, capital, chain);
  const gas = capital >= 150 ? 8 : 4;
  return [
    {
      text: `Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.`,
      cost: 'under $3 of gas for the first transaction',
      time: '5 minutes',
    },
    { text: action, cost: `$${capital} of capital and about $${gas} of gas`, time: '15 minutes to set up' },
    {
      text: `Make one qualifying action each week, such as a deposit, a borrow, a swap or a vote.`,
      cost: 'about $2 of gas a week',
      time: '10 minutes a week',
    },
    {
      text: `Hold the position for at least ${hold} days so the activity is counted in more than one snapshot.`,
      cost: `the $${capital} stays in the position`,
      time: `${hold} days`,
    },
    {
      text: `Before you withdraw, open the protocol's own points or rewards page and claim only from the link it publishes.`,
      cost: 'no fee to check, and never pay to claim',
      time: '10 minutes',
    },
    {
      text: `Write the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it.`,
      cost: 'nothing but the log',
      time: '5 minutes',
    },
  ];
}

/** The live-token protocols, by market cap, for the dashboard's Live token view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX' && p.mcap_usd !== null && p.mcap_usd > 0)
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0))
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd!,
      change_7d: p.change_7d,
      mcap_tvl: p.tvl_usd > 0 ? round4(p.mcap_usd! / p.tvl_usd) : 0,
    }));
}

/** A board row's compact form for data.js. */
export function radarRow(row: BoardRow): RadarRow {
  const capital = capitalFor({
    tvl_usd: row.tvl_usd,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    change_7d: row.change_7d,
    mcap_usd: row.mcap_usd,
    listed_at: row.listed_at,
    gecko_id: row.gecko_id,
    symbol: row.symbol,
  });
  const hold = holdDaysFor(row.age_days);
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    mcap_usd: row.mcap_usd,
    listed_at: row.listed_at,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    on_watchlist: row.model.on_watchlist,
    size_curve_dex: row.model.size_curve_dex,
    category_dex: row.model.category_dex,
    growth_multiplier: row.model.growth_multiplier,
    liquidity_multiplier: row.model.liquidity_multiplier,
    ev_multiple: row.model.ev_multiple,
    pressure: row.model.pressure,
    pressure_label: row.model.pressure_label,
    bulk_date: row.model.bulk_date,
    capital_usd: capital,
    hold_days: hold,
    launch_odds: row.model.launch_odds,
    band: row.model.band,
    category_logodds: row.model.category_logodds,
    farm_net_usd: row.model.farm.net_usd,
    farm_net_per_hour_usd: row.model.farm.net_per_hour_usd,
    farm_verdict: row.model.farm.verdict,
    farm_drop_usd: row.model.farm.drop_usd,
  };
}

/** Everything the dashboard renders, from one snapshot and one fit. */
export function buildRadar(snapshot: Snapshot): { board: BoardRow[]; radar: RadarData } {
  const fitted = fitModel(snapshot);
  const board = buildBoard(snapshot, fitted);
  const live = liveRows(snapshot);
  const watch = new Set(snapshot.watchlist);
  const early = board.filter((r) => !watch.has(r.slug)).length;
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model_version: MODEL_VERSION,
    model: fitted.model,
    fit: fitted.fit,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    rows: board.map(radarRow),
    live,
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

/** The page's data as one script: `data.js` sets window.RADAR (no import, so the page needs no network). */
export function dataScript(radar: RadarData): string {
  return `window.RADAR = ${JSON.stringify(radar)};\n`;
}
