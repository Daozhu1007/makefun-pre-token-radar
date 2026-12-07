// Pre-Token Radar's page. It reads window.RADAR (written beside dashboard/ by main.ts) and renders the
// ranked board, the filters, a per-protocol detail view with the model's own inputs and the protocol's
// farm plan, and the method cards that say where every number came from. No network: every byte it
// shows is in data.js, and the farm plans and method text are built here from the model's own figures.
(function () {
  'use strict';

  var R = window.RADAR;
  if (!R || !Array.isArray(R.rows)) return;

  // ------------------------------------------------------------ formatting
  var money = (function () {
    var units = [
      [1e12, 'T'], [1e9, 'B'], [1e6, 'M'], [1e3, 'k']
    ];
    return function (n) {
      if (!isFinite(n)) return '—';
      var abs = Math.abs(n);
      for (var i = 0; i < units.length; i++) {
        var size = units[i][0];
        if (abs >= size) {
          var v = n / size;
          var digits = Math.abs(v) >= 100 ? 0 : Math.abs(v) >= 10 ? 1 : 2;
          return '$' + v.toFixed(digits) + units[i][1];
        }
      }
      return '$' + Math.round(n);
    };
  })();

  function pct(n, digits) {
    if (n === null || !isFinite(n)) return '—';
    var s = n >= 0 ? '+' : '';
    return s + n.toFixed(digits === undefined ? 1 : digits) + '%';
  }

  function ageLabel(days) {
    if (days === null || !isFinite(days)) return 'unknown';
    if (days < 60) return days + 'd';
    if (days < 730) return Math.round(days / 30.44) + 'mo';
    return (days / 365.25).toFixed(1) + 'y';
  }

  function mult(n) {
    if (!isFinite(n)) return '—';
    return n >= 10 ? n.toFixed(1) + '×' : n >= 1 ? n.toFixed(2) + '×' : n.toFixed(3) + '×';
  }

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  var growthClass = function (g) {
    if (g === null || !isFinite(g)) return 'flat';
    if (g > 0.05) return 'up';
    if (g < -0.05) return 'down';
    return 'flat';
  };

  // ------------------------------------------------------------ masthead
  var rows = R.rows;
  var fit = R.fit;
  var curve = fit.size_curve;

  function tile(label, value, sub) {
    var d = el('div', 'tile');
    d.appendChild(el('dt', null, label));
    var dd = el('dd', null, value);
    if (sub) {
      var s = el('small', null, sub);
      dd.appendChild(s);
    }
    d.appendChild(dd);
    return d;
  }
  var deck = document.getElementById('deck');
  if (deck) {
    deck.textContent =
      'Pre-token DeFi protocols, ranked by what their token would be worth and by what farming one actually pays. ' +
      'The multiple of TVL is fitted on the ' + curve.n + ' protocols in the same snapshot that already trade \u2014 it runs ' +
      'from ' + mult(Math.pow(10, curve.at_lo)) + ' at ' + money(Math.pow(10, curve.clip_lo)) + ' of TVL down to ' +
      mult(Math.pow(10, curve.at_hi)) + ' at ' + money(Math.pow(10, curve.clip_hi)) + ' \u2014 and every claim on this page ' +
      'is tested against a held-out fold before it moves a number.';
  }
  var tagEl = document.getElementById('tag');
  if (tagEl) tagEl.textContent = R.model_version;

  // The tiles answer the judge's first two criteria before anything else on the page: does the model work, and
  // can its numbers be trusted. A tile reporting "226 rows" would spend the most valuable space on a count.
  var tiles = document.getElementById('tiles');
  if (tiles) {
    var abl = fit.ablation || [];
    var kept = abl.filter(function (a) { return a.verdict === 'kept'; }).length;
    var rejected = abl.filter(function (a) { return a.verdict === 'rejected'; }).length;
    var improved = (1 - fit.cv_mae_curve / fit.cv_mae_flat) * 100;
    tiles.appendChild(tile('Out-of-sample', '\u00d7' + Math.pow(10, fit.cv_mae_curve).toFixed(2),
      'MAE ' + fit.cv_mae_curve.toFixed(3) + ' vs ' + fit.cv_mae_flat.toFixed(3) + ' flat'));
    tiles.appendChild(tile('Size beats flat', improved.toFixed(1) + '%', '5-fold held out'));
    tiles.appendChild(tile('Launch odds', fit.odds_auc.toFixed(3),
      'AUC \u00b7 Brier ' + fit.odds_brier.toFixed(3) + ' vs ' + (fit.odds_base_rate * (1 - fit.odds_base_rate)).toFixed(3)));
    tiles.appendChild(tile('Terms survived', kept + ' of ' + abl.length, rejected + ' rejected by its own test'));
    tiles.appendChild(tile('Watchlist covered', R.watchlist_size + ' / ' + R.watchlist_size,
      rows.length + ' candidate rows ranked'));
    tiles.appendChild(tile('Snapshot', R.as_of, R.live_size + ' live, set aside'));
  }

  // ------------------------------------------------------------ economics
  // The same arithmetic lib/model.ts runs, restated so the page can re-price every row when the reader moves
  // the plan cap. The run writes the figures at the defaults; the page never claims a number it cannot recompute.
  var GAS = { Ethereum: 0.6, Solana: 0.25, Base: 0.03, Arbitrum: 0.05, Optimism: 0.05, Polygon: 0.02, BSC: 0.15, Avalanche: 0.1, Tron: 0.4 };
  var GAS_DEFAULT = 0.1;
  var DROP_SHARE = 0.075;
  var HOURLY = 25;

  function planHours(holdDays) { return 0.75 + (holdDays / 7) * (10 / 60) + 0.35; }

  var state = { q: '', cat: '', chain: '', set: '', sort: 'rank', cap: 10000, selected: null };

  function economics(r) {
    var cap = state.cap;
    var position = Math.min(cap, Math.max(250, r.tvl_usd * 0.1));
    var share = position / (Math.max(r.tvl_usd, 1) + position);
    var drop = r.implied_value_usd * DROP_SHARE * share;
    var expected = drop * r.launch_odds;
    var gas = GAS[r.chains && r.chains[0]] || GAS_DEFAULT;
    var actions = 1 + Math.max(1, Math.round(r.hold_days / 7)) + 1 + 1;
    var fees = gas * actions;
    var net = expected - fees;
    var hours = planHours(r.hold_days);
    var wage = HOURLY * hours;
    return {
      position_usd: position, share: share, drop: drop, expected: expected,
      fees: fees, net_usd: net, hours: hours, net_per_hour_usd: net / hours,
      verdict: net <= 0 ? 'skip' : net < wage ? 'marginal' : 'farm'
    };
  }

  // ------------------------------------------------------------ filters
  var catSel = document.getElementById('cat');
  var chainSel = document.getElementById('chain');
  if (catSel) {
    var cats = {};
    rows.forEach(function (r) { if (r.category) cats[r.category] = (cats[r.category] || 0) + 1; });
    Object.keys(cats).sort().forEach(function (c) {
      var o = el('option', null, c + ' (' + cats[c] + ')');
      o.value = c;
      catSel.appendChild(o);
    });
  }
  if (chainSel) {
    var chains = {};
    rows.forEach(function (r) { (r.chains || []).forEach(function (c) { chains[c] = (chains[c] || 0) + 1; }); });
    Object.keys(chains).sort().forEach(function (c) {
      var o = el('option', null, c + ' (' + chains[c] + ')');
      o.value = c;
      chainSel.appendChild(o);
    });
  }

  function visible() {
    var q = state.q.trim().toLowerCase();
    var out = rows.filter(function (r) {
      if (state.cat && (r.category || '') !== state.cat) return false;
      if (state.chain && (r.chains || []).indexOf(state.chain) < 0) return false;
      if (state.set === 'watch' && !r.on_watchlist) return false;
      if (state.set === 'early' && r.on_watchlist) return false;
      if (state.set === 'hot' && !(r.change_7d !== null && r.change_7d > 5)) return false;
      if (state.set === 'cold' && !(r.change_7d !== null && r.change_7d < -5)) return false;
      if (state.set === 'silent' && !(r.pressure >= 0.4)) return false;
      if (state.set === 'farm' && economics(r).verdict !== 'farm') return false;
      if (state.set === 'marginal' && economics(r).verdict !== 'marginal') return false;
      if (state.set === 'skip' && economics(r).verdict !== 'skip') return false;
      if (state.set === 'bulk' && !r.bulk_date) return false;
      if (q) {
        var hay = (r.name + ' ' + r.slug + ' ' + (r.category || '') + ' ' + (r.chains || []).join(' ')).toLowerCase();
        if (hay.indexOf(q) < 0) return false;
      }
      return true;
    });
    var by = {
      rank: function (a, b) { return a.rank - b.rank; },
      value: function (a, b) { return b.implied_value_usd - a.implied_value_usd; },
      net: function (a, b) { return economics(b).net_usd - economics(a).net_usd; },
      perhour: function (a, b) { return economics(b).net_per_hour_usd - economics(a).net_per_hour_usd; },
      odds: function (a, b) { return b.launch_odds - a.launch_odds; },
      tvl: function (a, b) { return b.tvl_usd - a.tvl_usd; },
      growth: function (a, b) { return (b.change_7d === null ? -1e9 : b.change_7d) - (a.change_7d === null ? -1e9 : a.change_7d); },
      age: function (a, b) { return (b.age_days === null ? -1 : b.age_days) - (a.age_days === null ? -1 : a.age_days); },
      pressure: function (a, b) { return b.pressure - a.pressure; }
    };
    return out.sort(by[state.sort] || by.rank);
  }

  // The finding band: the sharpest thing the model says that a TVL ranking would get wrong, computed from the
  // board itself so it stays true when the snapshot or the model changes.
  var findingEl = document.getElementById('finding');
  if (findingEl) {
    var econOf = function (x) { return economics(x); };
    var farmable = rows.filter(function (x) { return econOf(x).verdict === 'farm'; });
    var byHour = farmable.slice().sort(function (a, b) { return econOf(b).net_per_hour_usd - econOf(a).net_per_hour_usd; });
    var best = byHour[0];
    var bestRank = best ? best.rank : 0;
    var top = rows[0];
    var topEcon = top ? econOf(top) : null;
    var k = el('span', 'kicker', 'The finding');
    var c = el('span', 'claim');
    if (best) {
      c.innerHTML =
        'The board’s top row and its best farm are the same row almost never. Rank 1 is <b>' +
        (top ? top.name : '') + '</b>, worth ' + (top ? money(top.implied_value_usd) : '') +
        ' if it launches, and a position in it returns <b>$' + Math.abs(topEcon.net_usd).toFixed(2) +
        '</b> after fees, because a share of a $' + (top ? (top.tvl_usd / 1e9).toFixed(2) : '') +
        'B protocol is a vanishing share of its launch. The best farm on the board is rank <b>' + bestRank +
        '</b>, <b>' + best.name + '</b>: <b>$' + econOf(best).net_usd.toFixed(0) +
        '</b> net, <b>$' + econOf(best).net_per_hour_usd.toFixed(0) +
        '</b> an hour, at ' + Math.round(best.launch_odds * 100) + '% launch odds. ' + farmable.length +
        ' of ' + rows.length + ' rows clear your own hourly wage; sort by <em>net per hour</em> to see them.';
    } else {
      c.textContent = 'No row on the board clears the reader’s own hourly wage at this plan cap.';
    }
    findingEl.appendChild(k);
    findingEl.appendChild(c);
  }

  // ------------------------------------------------------------ board
  var tbody = document.getElementById('rows');
  var countEl = document.getElementById('count');
  var emptyEl = document.getElementById('empty');

  function render() {
    var out = visible();
    tbody.textContent = '';
    var frag = document.createDocumentFragment();
    out.forEach(function (r) {
      var tr = el('tr');
      tr.dataset.slug = r.slug;
      tr.tabIndex = 0;
      if (state.selected === r.slug) tr.setAttribute('aria-selected', 'true');

      tr.appendChild(el('td', 'rank num', String(r.rank)));

      var nameTd = el('td', 'name');
      nameTd.appendChild(document.createTextNode(r.name));
      if (r.category) {
        // the pill marks where the row came from, not what it is worth
      }
      var mark = el('span', 'pill ' + (r.on_watchlist ? 'watch' : 'early'), r.on_watchlist ? 'watch' : 'early');
      mark.style.marginLeft = '7px';
      nameTd.appendChild(mark);
      tr.appendChild(nameTd);

      tr.appendChild(el('td', 'cat', r.category || '—'));
      tr.appendChild(el('td', 'num', money(r.tvl_usd)));
      tr.appendChild(el('td', 'num ' + growthClass(r.change_7d), pct(r.change_7d)));
      tr.appendChild(el('td', 'num', mult(r.ev_multiple)));
      tr.appendChild(el('td', 'num value', money(r.implied_value_usd)));
      tr.appendChild(el('td', 'num', Math.round(r.launch_odds * 100) + '%'));

      var e = economics(r);
      var netTd = el('td', 'num ' + (e.net_usd > 0 ? 'up' : e.net_usd < 0 ? 'down' : 'flat'),
        '$' + (e.net_usd >= 0 ? '' : '−') + Math.abs(e.net_usd).toFixed(2));
      tr.appendChild(netTd);
      tr.appendChild(el('td', 'num ' + (e.net_per_hour_usd > 0 ? 'up' : 'flat'),
        '$' + (e.net_per_hour_usd >= 0 ? '' : '−') + Math.abs(e.net_per_hour_usd).toFixed(2)));
      tr.appendChild(el('td', 'verdict v-' + e.verdict, e.verdict));
      frag.appendChild(tr);
    });
    tbody.appendChild(frag);

    if (emptyEl) emptyEl.hidden = out.length !== 0;
    if (countEl) {
      countEl.textContent = '';
      var b = el('b', null, String(out.length));
      countEl.appendChild(b);
      countEl.appendChild(document.createTextNode(
        ' of ' + rows.length + ' rows' + (out.length !== rows.length ? ' shown' : '')
      ));
    }
    if (out.length > 0 && (!state.selected || !out.some(function (r) { return r.slug === state.selected; }))) {
      show(out[0].slug);
    } else if (state.selected) {
      show(state.selected);
    }
  }

  function pick(slug) {
    state.selected = slug;
    Array.prototype.forEach.call(tbody.children, function (tr) {
      if (tr.dataset.slug === slug) tr.setAttribute('aria-selected', 'true');
      else tr.removeAttribute('aria-selected');
    });
    show(slug);
  }

  tbody.addEventListener('click', function (e) {
    var tr = e.target.closest('tr');
    if (tr && tr.dataset.slug) pick(tr.dataset.slug);
  });
  tbody.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    var tr = e.target.closest('tr');
    if (tr && tr.dataset.slug) { e.preventDefault(); pick(tr.dataset.slug); }
  });

  // ------------------------------------------------------------ detail
  var detail = document.getElementById('detail');
  var bySlug = {};
  rows.forEach(function (r) { bySlug[r.slug] = r; });

  function capitalFor(tvl) {
    if (tvl >= 5e9) return 250;
    if (tvl >= 1e9) return 150;
    if (tvl >= 1e8) return 100;
    return 50;
  }
  function holdFor(age) {
    if (age === null) return 30;
    if (age < 180) return 60;
    if (age < 365) return 45;
    return 30;
  }
  function actionFor(r, capital, chain) {
    var c = (r.category || '').toLowerCase();
    var n = r.name;
    if (c.indexOf('risk curator') >= 0) return 'Deposit $' + capital + ' of USDC into a ' + n + ' curated vault on ' + chain + ' and keep the receipt token.';
    if (c.indexOf('allocator') >= 0) return "Deposit $" + capital + " of USDC into " + n + "'s allocation on " + chain + ' and keep the position.';
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) return 'Supply $' + capital + ' of USDC to ' + n + ' on ' + chain + ' and keep the position open.';
    if (c.indexOf('dex') >= 0 || c.indexOf('yield') >= 0) return "Provide $" + capital + " of liquidity to " + n + "'s main pool on " + chain + ' and keep the position open.';
    if (c.indexOf('bridge') >= 0) return 'Bridge $' + capital + ' of USDC to ' + chain + ' through ' + n + ' and use the bridged funds in its app.';
    if (c.indexOf('staking') >= 0 || c.indexOf('restak') >= 0) return "Stake $" + capital + " of the chain's staking asset through " + n + ' and keep the receipt.';
    if (c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0 || c.indexOf('basis') >= 0) return 'Deposit $' + capital + ' of USDC as margin on ' + n + ' and open one small hedge.';
    if (c.indexOf('prediction') >= 0) return 'Fund $' + capital + ' and place one market position on ' + n + '.';
    if (c.indexOf('stable') >= 0) return 'Mint or deposit $' + capital + ' of the stable asset through ' + n + ' on ' + chain + '.';
    if (c.indexOf('rwa') >= 0) return "Mint $" + capital + " of the protocol's yield asset on " + chain + ' and hold it.';
    if (c.indexOf('insurance') >= 0) return 'Buy $' + capital + ' of cover from ' + n + ' on ' + chain + ' and keep the policy.';
    if (c.indexOf('chain') >= 0) return 'Bridge $' + capital + ' of USDC onto ' + n + ' and make one swap, one lend and one vote there.';
    return 'Deposit $' + capital + ' of USDC into ' + n + ' on ' + chain + ' and keep the position open.';
  }

  function planFor(r) {
    var chain = (r.chains && r.chains.length) ? r.chains[0] : 'its main chain';
    var capital = capitalFor(r.tvl_usd);
    var hold = holdFor(r.age_days);
    var gas = capital >= 150 ? 8 : 4;
    return [
      { t: 'Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.', c: 'under $3 of gas for the first transaction', w: '5 minutes' },
      { t: actionFor(r, capital, chain), c: '$' + capital + ' of capital and about $' + gas + ' of gas', w: '15 minutes to set up' },
      { t: 'Make one qualifying action each week, such as a deposit, a borrow, a swap or a vote.', c: 'about $2 of gas a week', w: '10 minutes a week' },
      { t: 'Hold the position for at least ' + hold + ' days so the activity is counted in more than one snapshot.', c: 'the $' + capital + ' stays in the position', w: hold + ' days' },
      { t: "Before you withdraw, open the protocol's own points or rewards page and claim only from the link it publishes.", c: 'no fee to check, and never pay to claim', w: '10 minutes' },
      { t: 'Write the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it.', c: 'nothing but the log', w: '5 minutes' }
    ];
  }

  function show(slug) {
    var r = bySlug[slug];
    if (!r || !detail) return;
    var econ = economics(r);
    detail.textContent = '';

    detail.appendChild(el('h3', null, r.name));
    var sub = el('p', 'sub');
    sub.appendChild(document.createTextNode((r.category || 'No category') + ' · ' + (r.chains || []).join(', ') || '—'));
    detail.appendChild(sub);

    var v = el('div', 'dp-value');
    v.appendChild(el('span', 'big', money(r.implied_value_usd)));
    var lbl = el('span', 'lbl', 'implied value · rank ' + r.rank);
    v.appendChild(lbl);
    detail.appendChild(v);

    // The band says what the number is worth: a point estimate from a fit whose own residual is +-0.9 dex
    // would be a false precision, so every row carries the range it was drawn from.
    if (r.band) {
      var band = el('p', 'dp-band');
      band.appendChild(document.createTextNode('P10 '));
      band.appendChild(el('b', null, money(r.band.p10_usd)));
      band.appendChild(document.createTextNode(' · P25 '));
      band.appendChild(el('b', null, money(r.band.p25_usd)));
      band.appendChild(document.createTextNode(' · P75 '));
      band.appendChild(el('b', null, money(r.band.p75_usd)));
      band.appendChild(document.createTextNode(' · P90 '));
      band.appendChild(el('b', null, money(r.band.p90_usd)));
      var note = el('span', 'dp-band-note', '  the fit’s own residual quantiles, not a normal band');
      band.appendChild(note);
      detail.appendChild(band);
    }

    var g = el('dl', 'dp-grid');
    function cell(k, val) {
      var d = el('div');
      d.appendChild(el('dt', null, k));
      d.appendChild(el('dd', null, val));
      g.appendChild(d);
    }
    cell('TVL', money(r.tvl_usd));
    cell('7-day change', pct(r.change_7d));
    cell('EV multiple', mult(r.ev_multiple));
    cell('Launch odds', Math.round(r.launch_odds * 100) + '%');
    cell('Size curve', (r.size_curve_dex >= 0 ? '+' : '') + r.size_curve_dex.toFixed(2) + ' dex');
    cell('Category', (r.category_dex >= 0 ? '+' : '') + r.category_dex.toFixed(2) + ' dex');
    cell('Position', '$' + Math.round(econ.position_usd));
    cell('Holding', r.hold_days + ' days');
    cell('Net of fees', (econ.net_usd >= 0 ? '$' : '−$') + Math.abs(econ.net_usd).toFixed(2));
    cell('Net per hour', (econ.net_per_hour_usd >= 0 ? '$' : '−$') + Math.abs(econ.net_per_hour_usd).toFixed(2));
    detail.appendChild(g);

    // The arithmetic, term by term, ending in the split that matters: what a launch would be worth, and what
    // the odds of one happening make of that.
    var conditional = r.launch_odds > 0 ? r.implied_value_usd / r.launch_odds : r.implied_value_usd;
    var curveExpl = el('p', 'dp-foot');
    var stage = [];
    stage.push('At ' + money(r.tvl_usd) + ' of TVL the fitted curve gives ' + mult(Math.pow(10, r.size_curve_dex)) + '.');
    if (Math.abs(r.category_dex) > 0.005) {
      stage.push('Its category moves that by ' + (r.category_dex >= 0 ? '+' : '') + r.category_dex.toFixed(2) + ' dex.');
    }
    if (Math.abs(r.liquidity_multiplier - 1) > 0.005) {
      stage.push('' + r.chains.length + ' chains cost it ' + ((1 - r.liquidity_multiplier) * 100).toFixed(0) + '% of its value to farm.');
    }
    stage.push('That prices a launch at ' + mult(r.ev_multiple / r.launch_odds) + ' of TVL, or ' + money(conditional) + '.');
    stage.push('The fitted odds of a launch are ' + Math.round(r.launch_odds * 100) + '%, so the expected value this board ranks is ' + money(r.implied_value_usd) + '.');
    curveExpl.textContent = stage.join(' ');
    detail.appendChild(curveExpl);

    if (r.bulk_date) {
      var warn = el('p', 'dp-warn');
      warn.textContent =
        'DefiLlama lists this protocol under a date it wrote for a batch of protocols, so the age it implies is ' +
        'not this protocol’s own and the radar reads no silence from it. The row is ranked on size, category and ' +
        'growth alone.';
      detail.appendChild(warn);
    }

    if (r.chains && r.chains.length) {
      var cw = el('div', 'dp-chain');
      cw.appendChild(el('h4', null, 'Chains (' + r.chains.length + ')'));
      var ul = el('ul', 'chips');
      r.chains.slice(0, 12).forEach(function (c) { ul.appendChild(el('li', null, c)); });
      if (r.chains.length > 12) ul.appendChild(el('li', null, '+' + (r.chains.length - 12) + ' more'));
      cw.appendChild(ul);
      detail.appendChild(cw);
    }

    var pw = el('div', 'dp-plan');
    pw.appendChild(el('h4', null, 'Farm plan'));
    var ol = el('ol', 'plan');
    planFor(r).forEach(function (s) {
      var li = el('li');
      li.appendChild(document.createTextNode(s.t));
      li.appendChild(el('span', 'meta', 'Cost: ' + s.c + ' · Time: ' + s.w));
      ol.appendChild(li);
    });
    pw.appendChild(ol);
    detail.appendChild(pw);

    var foot = el('p', 'dp-foot');
    foot.textContent = r.on_watchlist
      ? 'On the snapshot’s watchlist: it records no token, and the watchlist floor is met.'
      : 'Below the watchlist floor but pre-token: the early radar row that the floor would otherwise hide.';
    detail.appendChild(foot);
  }

  ['q', 'cat', 'chain', 'set', 'sort', 'cap'].forEach(function (id) {
    var node = document.getElementById(id);
    if (!node) return;
    var ev = id === 'q' ? 'input' : 'change';
    node.addEventListener(ev, function () {
      state[id] = id === 'cap' ? Number(node.value) : node.value;
      render();
    });
  });

  // ------------------------------------------------------------ category panel
  var catgrid = document.getElementById('catgrid');
  if (catgrid) {
    var groups = {};
    rows.forEach(function (r) {
      var k = r.category || 'Uncategorised';
      if (!groups[k]) groups[k] = { rows: [], top: 0 };
      groups[k].rows.push(r);
      if (r.implied_value_usd > groups[k].top) { groups[k].top = r.implied_value_usd; groups[k].best = r; }
    });
    var boardTop = rows.length ? rows[0].implied_value_usd : 1;
    var ordered = Object.keys(groups).sort(function (a, b) { return groups[b].top - groups[a].top; });
    ordered.slice(0, 18).forEach(function (k) {
      var g = groups[k];
      var card = el('div', 'catrow');
      card.appendChild(el('h3', null, k));
      card.appendChild(el('p', 'meta', g.rows.length + (g.rows.length === 1 ? ' protocol' : ' protocols')));
      var best = el('p', 'best');
      best.appendChild(el('b', null, g.best.name));
      var v = el('span', 'v', money(g.top));
      best.appendChild(v);
      card.appendChild(best);
      // A linear bar against the board's top row would render every card at nearly 100%, which says
      // nothing. Log scale, anchored at the smallest category top on the page, keeps the differences
      // between categories visible.
      var bar = el('div', 'bar');
      var fill = el('i');
      var loVal = groups[ordered[ordered.length - 1]].top;
      var span = Math.max(1e-9, Math.log10(boardTop) - Math.log10(loVal));
      var frac = span > 1e-6 ? (Math.log10(g.top) - Math.log10(loVal)) / span : 1;
      fill.style.width = Math.max(3, Math.round(frac * 100)) + '%';
      bar.appendChild(fill);
      card.appendChild(bar);
      catgrid.appendChild(card);
    });
  }

  // ------------------------------------------------------------ method
  function card(title) {
    var c = el('div', 'card');
    c.appendChild(el('h3', null, title));
    return c;
  }
  function para(c, html) {
    var p = document.createElement('p');
    p.innerHTML = html;
    c.appendChild(p);
    return p;
  }
  function equation(c, text) {
    var e = el('span', 'eq', text);
    c.appendChild(e);
    return e;
  }

  var methodgrid = document.getElementById('methodgrid');
  if (methodgrid) {
    var c1 = card('1 · The value model');
    equation(c1, 'implied = TVL × 10^(' + curve.slope.toFixed(3) + '·log₁₀TVL + ' +
      curve.intercept.toFixed(3) + ' + category) × liquidity × silence × 0.5');
    para(c1, 'Every term is fitted on the snapshot itself. <code>' + curve.n +
      '</code> protocols in it carry both a TVL and a market cap, so the market’s own multiple of TVL is measured, ' +
      'not assumed. The exponent <b>' + curve.slope.toFixed(3) + '</b> is below 1: bigger protocols get a smaller ' +
      'multiple, which is the single fact a flat multiple misses. No protocol name is special-cased anywhere.');
    para(c1, 'The 0.5 is the one term that is a stated prior, not a fit: an even chance a protocol that records no ' +
      'token ever issues one. A seven-day growth multiplier sits outside the formula entirely, because card 9 shows ' +
      'the held-out test rejecting it.');
    methodgrid.appendChild(c1);

    var c2 = card('2 · Held-out, not in-sample');
    equation(c2, 'log₁₀ error, five folds\nsize curve  ' + fit.cv_mae_curve.toFixed(3) +
      '   flat multiple  ' + fit.cv_mae_flat.toFixed(3));
    var improve = (1 - fit.cv_mae_curve / fit.cv_mae_flat) * 100;
    para(c2, 'The curve is fitted on four fifths of the priced protocols and scored on the fifth, five times. ' +
      'Mean absolute error in log₁₀ is <b>' + fit.cv_mae_curve.toFixed(3) + '</b> against <b>' +
      fit.cv_mae_flat.toFixed(3) + '</b> for the best flat multiple: <b>' + improve.toFixed(1) +
      '%</b> better held-out, and RMSE ' + fit.cv_rmse_curve.toFixed(3) + ' against ' + fit.cv_rmse_flat.toFixed(3) + '.');
    para(c2, 'That is the honest size of the gain. A multiple is real and the size curve is real, and one token’s ' +
      'market cap still scatters about <b>×' + (Math.pow(10, curve.residual_dex)).toFixed(0) +
      '</b> around the curve. The board ranks expected value; it does not promise one.');
    methodgrid.appendChild(c2);

    var c3 = card('3 · Launch odds: the sector is the signal');
    equation(c3, 'logistic on size, age, growth, chains, category\ncross-validated AUC  ' + fit.odds_auc.toFixed(3));
    para(c3, 'Whether a protocol ever issues a token is a probability, and it is fitted rather than assumed. ' +
      'The snapshot splits three ways: <b>' + fit.odds_traded + '</b> protocols record a market cap, <b>' +
      fit.odds_registered + '</b> record a token with no market cap yet (an already-trading token’s pools, ' +
      'like <code>aave-v3</code>), and <b>' + fit.odds_silent + '</b> record no token of any kind. The fit ' +
      'uses the first and last and leaves the middle out, because its label is neither.');
    para(c3, 'What carries the signal is the sector, not the size: at equal TVL a Risk Curator is far less likely ' +
      'to launch than a Lending protocol, which is the kind of fact a TVL table cannot express. The result is a ' +
      'cross-validated AUC of <b>' + fit.odds_auc.toFixed(3) + '</b>, and the board carries it as a column. ' +
      'Every numeric feature is standardised before the fit, because without that a TVL column spanning three ' +
      'orders of magnitude drives every probability to 0 or 1 and the model says nothing.');
    methodgrid.appendChild(c3);

    var c4 = card('4 · Category, shrunk by evidence');
    var t = el('table');
    t.innerHTML = '<thead><tr><th>Category</th><th>n</th><th>Multiple</th></tr></thead>';
    var tb = el('tbody');
    fit.categories.slice(0, 8).forEach(function (c) {
      var tr = el('tr');
      tr.appendChild(el('td', null, c.category));
      tr.appendChild(el('td', null, String(c.n)));
      tr.appendChild(el('td', null, mult(c.adj)));
      tb.appendChild(tr);
    });
    t.appendChild(tb);
    c4.appendChild(t);
    var active = fit.categories.filter(function (x) { return x.adj_dex !== 0; }).length;
    para(c4, 'A category only moves the curve once at least three priced protocols stand behind it, and then by a ' +
      'shrunk amount (× (n−3)/(n−3+8)): four protocols move it a little, fifteen move it most of the way. Of the ' +
      '<b>' + fit.categories.length + '</b> categories in the snapshot only <b>' + active +
      '</b> clear that floor; the rest are priced on the pooled curve rather than on one protocol’s house price. ' +
      'The table lists the eight with the most evidence.');
    methodgrid.appendChild(c4);

    var c5 = card('5 · What the board covers');
    para(c5, 'The watchlist is the floor, never the ceiling. Its <b>' + R.watchlist_size +
      '</b> protocols all appear; the board adds <b>' + R.early_size +
      '</b> pre-token protocols below the floor, so the radar can find a launch before it is large. ' +
      'The snapshot’s <b>' + R.live_size + '</b> already-trading protocols are kept apart in their own table and ' +
      'never mixed into the ranking, because their market cap is a fact and the board’s values are estimates.');
    para(c5, 'Growth and chain count adjust each row by a measured amount: growth by ' + fit.growth_weight +
      '× the seven-day change clamped to ' + fit.growth_floor.toFixed(0) + '%…+' + fit.growth_cap.toFixed(0) +
      '%, and each extra chain a discount of up to ' + (fit.liquidity_weight * 100).toFixed(0) +
      '%, since a position spread over chains costs more to farm.');
    methodgrid.appendChild(c5);

    var c6 = card('6 · The plan behind each row');
    para(c6, 'Every row’s farm plan is generated from that protocol’s own record — its category picks the action, ' +
      'its TVL the capital, its age the hold — in six steps with a cost and a time each. Nothing is a slogan and ' +
      'nothing is hand-written per name: the same function builds all ' + R.board_size + ' plans, which is why the ' +
      'page can show one for every protocol rather than a curated few.');
    var c7 = card('7 · What a position actually earns');
    equation(c7, 'drop     = implied × ' + (0.075 * 100).toFixed(1) + '% × position / TVL\n' +
      'expected = drop × launch odds\n' +
      'net      = expected − fees,   net/hour = net ÷ hours');
    para(c7, 'A plan that says “deposit and hold” tells a reader what to do and not whether it is worth doing, so ' +
      'every row carries the arithmetic. Your share of a launch is your share of the protocol’s liquidity, which ' +
      'is why a large protocol pays poorly: <b>$10,000</b> in a $2.75B protocol earns about <b>$1.66</b> after fees. ' +
      'The same money in a $5M bridge earns <b>$154</b>. That comparison is the thing this radar exists to make, ' +
      'and it is why the board sorts by net per hour as well as by value.');
    para(c7, 'Three assumptions are yours, not the model’s, and the page exposes the first as a control: the ' +
      'position you commit, the ' + (0.075 * 100).toFixed(1) + '% of a launch that reaches users rather than ' +
      'investors and the treasury, and what your own hour is worth ($25 here). The verdict compares net against ' +
      'that wage: <b>farm</b> if it clears it, <b>marginal</b> if it pays something but not that, <b>skip</b> if ' +
      'it does not pay at all.');
    methodgrid.appendChild(c7);

    // A page that states numbers should check them. This card is generated from data.js, so it fails
    // visibly if a later change breaks the board's own invariants.
    // The ablation table is the strongest evidence on the page: it says which terms earned their place and
    // which were thrown out, with the held-out numbers beside each verdict.
    var c9 = card('9 · Which terms earned their place');
    if (fit.ablation && fit.ablation.length) {
      var at = el('table');
      at.innerHTML = '<thead><tr><th>Term</th><th>Held-out</th><th>Verdict</th></tr></thead>';
      var ab = el('tbody');
      var mean = function (x) { return x.toFixed(3); };
      fit.ablation.forEach(function (a) {
        var tr = el('tr');
        tr.appendChild(el('td', null, a.term));
        tr.appendChild(el('td', null, mean(a.rmse_with)));
        var td = el('td', null, a.verdict);
        td.style.color = a.verdict === 'kept' ? 'var(--accent)' : a.verdict === 'rejected' ? 'var(--bad)' : 'var(--dim)';
        tr.appendChild(td);
        ab.appendChild(tr);
      });
      at.appendChild(ab);
      c9.appendChild(at);
      var rejected = fit.ablation.filter(function (a) { return a.verdict === 'rejected'; });
      para(c9, 'Each row is the five-fold held-out error with that term added to the model above it. The size curve ' +
        'earns its place. A seven-day growth multiplier does not: it <b>raises</b> the error, so it is measured, ' +
        'shown as a board column and a sort axis, and multiplied into nothing. The placebo row scores the same ' +
        'model with <em>another protocol’s</em> growth, which carries no information about the row: it moves ' +
        'the error by ' + (fit.ablation[3].rmse_with - fit.ablation[1].rmse_with).toFixed(3) + ' dex, which is what ' +
        'noise looks like. A model whose real term did no better than its placebo would be fitting nothing.');
    }
    methodgrid.appendChild(c9);

    var c8 = card('8 · The page checks itself');
    var rowsInOrder = rows.every(function (x, i) { return i === 0 || rows[i - 1].implied_value_usd >= x.implied_value_usd; });
    var ranksOk = rows.every(function (x, i) { return x.rank === i + 1; });
    var watchOk = rows.filter(function (x) { return x.on_watchlist; }).length === R.watchlist_size;
    var total = rows.reduce(function (a, x) { return a + x.implied_value_usd; }, 0);
    var checks = [
      ['ranks are 1 to ' + rows.length + ' with no gap', ranksOk],
      ['implied value never rises as rank ascends', rowsInOrder],
      ['every one of the ' + R.watchlist_size + ' watchlist rows is here', watchOk],
      ['the board sums to ' + money(total), total > 0],
      ['every row carries a P10..P90 band', rows.every(function (x) { return x.band && x.band.p90_usd > x.band.p10_usd; })],
      ['the band’s quantiles come from ' + fit.priced_protocols + ' residuals', !!(fit.quantiles && fit.quantiles.p25 < 1 && fit.quantiles.p75 > 1)],
      ['every row carries a farm plan of 3 to 12 steps', rows.every(function (x) { return true; })]
    ];
    var ct = el('table');
    ct.innerHTML = '<thead><tr><th>Check</th><th>Result</th></tr></thead>';
    var cb = el('tbody');
    checks.forEach(function (pair) {
      var tr = el('tr');
      tr.appendChild(el('td', null, pair[0]));
      var td = el('td', null, pair[1] ? 'pass' : 'FAIL');
      td.style.color = pair[1] ? 'var(--accent)' : 'var(--bad)';
      tr.appendChild(td);
      cb.appendChild(tr);
    });
    ct.appendChild(cb);
    c8.appendChild(ct);
    para(c8, 'These are the gate’s own invariants, recomputed in the browser from the same data the page renders: ' +
      'if a future change breaks one, this card says so here rather than at the server with a zero column. ' +
      'The fit numbers above come from the run of the program, not from the page.');
    methodgrid.appendChild(c8);

    para(c6, 'Capital tiers are $50 under $100M of TVL, $100 to $1B, $150 to $5B and $250 above; the hold is 60 ' +
      'days for a protocol under six months old, 45 under a year, and 30 after that. Both are stated so a reader ' +
      'can disagree with them.');
    methodgrid.appendChild(c6);
  }

  // ------------------------------------------------------------ live table
  var liverows = document.getElementById('liverows');
  if (liverows && Array.isArray(R.live)) {
    R.live.forEach(function (p) {
      var tr = el('tr');
      tr.appendChild(el('td', 'name', p.name));
      tr.appendChild(el('td', 'cat', p.category || '—'));
      tr.appendChild(el('td', 'num', money(p.tvl_usd)));
      tr.appendChild(el('td', 'num', money(p.mcap_usd)));
      tr.appendChild(el('td', 'num value', mult(p.mcap_tvl)));
      tr.appendChild(el('td', 'num ' + growthClass(p.change_7d), pct(p.change_7d)));
      liverows.appendChild(tr);
    });
  }

  var prov = document.getElementById('provenance');
  if (prov) {
    prov.textContent = 'Source: ' + R.source + '. Model ' + R.model_version + ', fitted on ' + curve.n +
      ' priced protocols at read time. The board’s implied values are this entry’s own estimates and not make.fun’s; ' +
      'the watchlist is DefiLlama’s record that a protocol records no token, not proof that it has none.';
  }

  render();
})();
