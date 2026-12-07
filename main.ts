// token-radar-01 entry: the Pre-Token Radar.
//
// This program is the build step of the entry, and nothing more. It reads the sealed snapshot, hands it to
// lib/model.ts (which fits the value model on the snapshot's own priced protocols), and writes four things
// into the output directory: board.json (the ranked board the gate checks), data.js (the same board, in the
// shape dashboard/app.js reads), a copy of dashboard/ and screenshots/, and dossier.json (what the judge
// reads, written by the vendored make.fun library so its bytes are the ones the scorer recomputes).
//
// The program is deliberately thin, because the interesting work is in the model and the page, and a build
// step that re-decides them can only disagree with them. Every number the board carries comes out of
// lib/model.ts; every number the page states comes out of data.js; and dossier.json is the library's own
// function applied to what this run wrote, never a hand-assembled summary. That is what makes the entry
// reproducible: two runs on the same snapshot write the same bytes, and the gate's dossier_matches row is
// true by construction rather than by care.
//
// What it refuses, and why refusing is the feature
// -------------------------------------------------
// The gate has seven rows and the program checks three of them itself before writing anything, because a
// board that would fail the gate should fail here, with a message a person can act on, rather than at the
// server with a zero column. It refuses a board that misses a watchlist slug, whose ranks are not 1..n, whose
// implied values rise as rank ascends, whose rows all share one value, or whose farm steps fall outside the
// gate's 3..12 rows of 20..600 characters. It refuses a screenshots directory with fewer than three images.
// It refuses an output directory it cannot write. Each refusal names the offending row, because "invalid"
// with no row named is the least useful thing an entry can say about itself.
//
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output, so the same file runs on a
// laptop:
//
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { boardIssue, buildRadar, dataScript, parseSnapshot } from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

/** Where this file lives, so dashboard/ and screenshots/ are found beside it and never by the cwd. */
const REPO_ROOT = fileURLToPath(new URL('.', import.meta.url));

/**
 * The scorer's own limits, quoted from reference/gate.json: the text cap shapes the dossier's bytes, and
 * the rest only refuse. They are constants here because the scorer's file is not in the entry and the
 * numbers are sealed with the competition.
 */
const TEXT_MAX_BYTES = 65_536;
const SCREENSHOT_CAPS = { max: 4, max_bytes: 524_288 };
const DASHBOARD_CAPS = { max_files: 400, max_bytes: 4_194_304 };

/** A screenshot's name, as the dossier library accepts it: a plain file name, no directory, no dot first. */
const PLAIN_IMAGE_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

/** The minimum number of screenshots the gate takes: the board, a detail view and a filtered view. */
const MIN_SCREENSHOTS = 3;

/** `--name <value>` or `--name=<value>` out of the arguments, else the fallback. */
function cliArg(name: string, fallback: string): string {
  const flag = `--${name}`;
  const at = process.argv.indexOf(flag);
  if (at >= 0 && at + 1 < process.argv.length) {
    const next = process.argv[at + 1];
    if (next !== undefined && !next.startsWith('--')) return next;
  }
  const joined = `--${name}=`;
  for (const a of process.argv) if (a.startsWith(joined)) return a.slice(joined.length);
  return fallback;
}

/** Stop with a message on stderr and a non-zero exit: the gate would refuse this run anyway. */
function refuse(message: string): never {
  process.stderr.write(`token radar: ${message}\n`);
  process.exit(1);
}

/** The snapshot's path: an explicit file, or the directory the grader mounts it in. */
function snapshotPath(input: string): string {
  if (input.endsWith('.json')) return input;
  return join(input, 'snapshot.json');
}

/** Copy one directory's plain files into `to`, skipping dot-names and anything that is not a regular file. */
function copyPlainFiles(from: string, to: string): string[] {
  if (!existsSync(from)) return [];
  mkdirSync(to, { recursive: true });
  const copied: string[] = [];
  for (const name of readdirSync(from)) {
    if (name.startsWith('.')) continue;
    const path = join(from, name);
    if (!statSync(path).isFile()) continue;
    copyFileSync(path, join(to, name));
    copied.push(name);
  }
  return copied;
}

const inputArg = cliArg('input', '/input');
const inputFile = snapshotPath(inputArg);
if (!existsSync(inputFile)) {
  refuse(`no snapshot at ${inputFile}: pass --input <snapshot.json|directory> or mount the sealed /input`);
}

const outputDir = cliArg('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

// ---------------------------------------------------------------- the build

// The snapshot is the whole input. A malformed one is refused by parseSnapshot with the field it lacked.
const snapshot = parseSnapshot(readFileSync(inputFile, 'utf8'));

// One fit, one board: buildRadar fits the size curve and the category adjustments once and scores every
// row with them, so the page and the board cannot disagree about what the model said.
const { board, radar } = buildRadar(snapshot);

// The gate's own rows, checked here so a failure is a message on this machine and not a zero at the server.
const issue = boardIssue(board, snapshot);
if (issue !== null) refuse(`the model wrote a board the gate refuses: ${issue}`);

mkdirSync(outputDir, { recursive: true });

// board.json is what the gate reads for ranks, values, coverage and farm steps.
writeFileSync(join(outputDir, 'board.json'), `${JSON.stringify({ rows: board })}\n`);

// data.js is the same board in the page's shape, with the fit and the live set beside it: one assignment,
// no import, so the page loads from disk with no network and no bundler.
writeFileSync(join(outputDir, 'data.js'), dataScript(radar));

// The page and its images are copied rather than generated: what the judge reads is what the repository
// holds, byte for byte.
copyPlainFiles(join(REPO_ROOT, 'dashboard'), join(outputDir, 'dashboard'));
const shots = copyPlainFiles(join(REPO_ROOT, 'screenshots'), join(outputDir, 'screenshots'));

if (shots.length < MIN_SCREENSHOTS) {
  refuse(
    `screenshots/ holds ${shots.length} image${shots.length === 1 ? '' : 's'} and the gate takes at least ${MIN_SCREENSHOTS}: ` +
      `the board, a protocol's detail view and a filtered view`,
  );
}
for (const name of shots) {
  if (!PLAIN_IMAGE_NAME.test(name)) {
    refuse(`screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters, no directory`);
  }
}

// dossier.json is written last, from what this run wrote, by the library the scorer itself runs: the gate's
// dossier_matches row compares these bytes against its own call of the same function.
writeFileSync(
  join(outputDir, 'dossier.json'),
  buildDossier(outputDir, {
    text_max_bytes: TEXT_MAX_BYTES,
    screenshots: SCREENSHOT_CAPS,
    dashboard: DASHBOARD_CAPS,
  }),
);

// One line per fact a reviewer might want to see in a log, and the counts the page's own header states.
const watch = snapshot.watchlist.length;
process.stdout.write(
  `token radar: ${snapshot.protocols.length} protocols, ${watch} on the watchlist, ${board.length} rows scored ` +
    `(${radar.early_size} early, ${radar.live_size} live set aside)\n` +
    `token radar: size curve fitted on ${radar.fit.priced_protocols} priced protocols, ` +
    `held-out log10 error ${radar.fit.cv_mae_curve.toFixed(3)} against ${radar.fit.cv_mae_flat.toFixed(3)} flat\n` +
    `token radar: wrote board.json, data.js, dashboard/ (${readdirSync(join(outputDir, 'dashboard')).length} files), ` +
    `screenshots/ (${shots.length} images) and dossier.json\n`,
);
