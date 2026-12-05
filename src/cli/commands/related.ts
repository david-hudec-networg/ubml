/**
 * Insights from earlier sources that may repeat, contradict or settle one.
 *
 * Extraction reads one source at a time, so a claim that repeats, contradicts or
 * settles one from another source is never linked to it, and nothing says so.
 * This finds the likely pairs by wording alone, the same way every time, and
 * leaves the judgement, and the `related` and `supersedes` links, to a person.
 *
 * Sources are taken in the order they were gained, which is their SR id and
 * never their date. An insight is offered only the insights of lower-numbered
 * sources, so a backfill is linked as if each source had been linked on arrival
 * and every pair comes up once, when the later source is checked.
 *
 * @module ubml/cli/commands/related
 */

import { readdirSync, readFileSync } from 'fs';
import { relative, resolve } from 'path';
import { Command } from 'commander';
import chalk from 'chalk';
import { parse as parseYaml } from 'yaml';
import { detectDocumentType } from '../../metadata.js';
import { buildIndex, rank } from '../../utils/similarity.js';

interface Claim {
  id: string;
  text: string;
  source: string | null;
  status: string;
  /** Every id named in `related` or `supersedes`. */
  links: string[];
}

interface Loaded {
  /** Every insight, in id order. */
  claims: Claim[];
  /** Each source's date, by source id. */
  dates: Map<string, string | null>;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];

const digits = (id: string): number => Number(id.replace(/\D/g, ''));

/** Where a source falls in the order sources were gained: its SR number, null for anything else. */
const gained = (source: string | null): number | null =>
  source !== null && /^SR\d+$/.test(source) ? digits(source) : null;

/** Whether an insight comes from a source gained before the one numbered `own`. */
const gainedBefore = (own: number) => (claim: Claim): boolean => {
  const at = gained(claim.source);
  return at !== null && at < own;
};

function fail(message: string): never {
  console.error(chalk.red(message));
  process.exit(1);
}

function load(dir: string): Loaded {
  const root = resolve(dir);
  const claims: Claim[] = [];
  const dates = new Map<string, string | null>();

  const scan = (folder: string): void => {
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
      const path = resolve(folder, entry.name);
      if (entry.isDirectory() && !entry.name.startsWith('.')) scan(path);
      const type = entry.isFile() ? detectDocumentType(entry.name) : undefined;
      if (type !== 'insights' && type !== 'sources') continue;

      let doc: unknown;
      try {
        doc = parseYaml(readFileSync(path, 'utf8'));
      } catch (error) {
        fail(`Cannot read ${relative(root, path)}: ${(error as Error).message}`);
      }
      const section = isRecord(doc) && isRecord(doc[type]) ? doc[type] : {};
      for (const [id, value] of Object.entries(section)) {
        const body = isRecord(value) ? value : {};
        if (type === 'sources') {
          dates.set(id, typeof body.date === 'string' ? body.date : null);
        } else {
          claims.push({
            id,
            text: typeof body.text === 'string' ? body.text : '',
            source: typeof body.source === 'string' ? body.source : null,
            status: typeof body.status === 'string' ? body.status : 'proposed',
            links: [...strings(body.related), ...strings([body.supersedes])],
          });
        }
      }
    }
  };

  try {
    scan(root);
  } catch (error) {
    fail(`Cannot read ${dir}: ${(error as Error).message}`);
  }
  claims.sort((a, b) => digits(a.id) - digits(b.id) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return { claims, dates };
}

interface Block {
  insight: string;
  source: string | null;
  date: string | null;
  text: string;
  candidates: Array<{
    id: string;
    source: string | null;
    date: string | null;
    status: string;
    score: number;
    text: string;
  }>;
}

const pair = (a: string, b: string): string => (a < b ? `${a}|${b}` : `${b}|${a}`);

/** For each target (an index into `claims`): the likeliest insights of earlier sources not yet linked to it. */
function compare({ claims, dates }: Loaded, targets: number[], limit: number, min: number): Block[] {
  const index = buildIndex(claims.map((c) => c.text));
  const linked = new Set(claims.flatMap((c) => c.links.map((other) => pair(c.id, other))));
  const dateOf = (source: string | null): string | null => (source ? dates.get(source) ?? null : null);

  return targets.flatMap((at) => {
    const target = claims[at];
    const own = gained(target.source);
    if (own === null) return [];
    const earlier = gainedBefore(own);
    const keep = (doc: number): boolean => earlier(claims[doc]) && !linked.has(pair(target.id, claims[doc].id));
    const candidates = rank(index, at, keep, min)
      .slice(0, limit)
      .map(({ doc, score }) => ({
        id: claims[doc].id,
        source: claims[doc].source,
        date: dateOf(claims[doc].source),
        status: claims[doc].status,
        score,
        text: claims[doc].text,
      }));
    return candidates.length
      ? [{ insight: target.id, source: target.source, date: dateOf(target.source), text: target.text, candidates }]
      : [];
  });
}

interface Options {
  dir: string;
  limit: string;
  min: string;
  json?: boolean;
}

const cut = (text: string, width: number): string => {
  const line = text.replace(/\s+/g, ' ').trim();
  return line.length > width ? `${line.slice(0, width)}…` : line;
};
const where = (source: string | null, date: string | null): string =>
  source ? `${source} ${date ?? 'undated'}` : 'no source';
const count = (n: number, noun: string): string => `${n} ${noun}${n === 1 ? '' : 's'}`;

function run(arg: string, options: Options): void {
  const id = arg.toUpperCase();
  const limit = Number(options.limit);
  const min = Number(options.min);
  if (!Number.isInteger(limit) || limit < 1) fail('--limit takes a whole number, 1 or more.');
  if (!(min >= 0 && min <= 1)) fail('--min takes a score from 0 to 1.');
  const isSource = /^SR\d{5,}$/.test(id);
  if (!isSource && !/^IN\d{5,}$/.test(id)) {
    fail(`Give a source such as SR00001 or an insight such as IN00001, not ${arg}.`);
  }

  const loaded = load(options.dir);
  const targets = loaded.claims.flatMap((c, at) => ((isSource ? c.source === id : c.id === id) ? [at] : []));
  if (!targets.length && !(isSource && loaded.dates.has(id))) {
    fail(`No ${isSource ? 'source' : 'insight'} ${id} in this workspace.`);
  }

  const blocks = compare(loaded, targets, limit, min);
  if (options.json) {
    console.log(JSON.stringify(blocks, null, 2));
    return;
  }
  for (const block of blocks) {
    console.log(`${block.insight}  ${where(block.source, block.date)}  ${cut(block.text, 110)}`);
    for (const c of block.candidates) {
      const line = `${c.score.toFixed(2)}  ${c.id}  ${where(c.source, c.date)}  ${c.status}  ${cut(c.text, 100)}`;
      console.log(`  ${line}`);
    }
    console.log();
  }

  const total = blocks.reduce((n, b) => n + b.candidates.length, 0);
  const done = isSource ? `ubml related ${id} --done` : '';
  const link = 'Link real repeats or contradictions with related and settled ones with supersedes';
  const origin = isSource ? id : loaded.claims[targets[0]]?.source ?? null;
  const own = gained(origin);
  if (!targets.length) {
    console.log(`${id} is cited by no insight, so there is nothing to compare.`);
  } else if (own === null) {
    console.log(`${id} cites no source, so there is no earlier source to compare it with.`);
  } else if (!loaded.claims.some(gainedBefore(own))) {
    console.log(`No source gained before ${origin} has an insight, so there is nothing to compare ` +
      `${isSource ? 'its insights' : id} with.` + (isSource ? ` Run ${done} to record the check.` : ''));
  } else if (!total) {
    console.log(`No candidate scores ${min} or above across ${count(targets.length, 'insight')}.` +
      (isSource ? ` Run ${done} to record the check.` : ''));
  } else {
    console.log(`${count(total, 'candidate')} across ${count(blocks.length, 'insight')} (${targets.length} checked). ` +
      (isSource ? `${link}, then run ${done}.` : `${link}.`));
  }
}

export function relatedCommand(): Command {
  return new Command('related')
    .description('Insights from earlier sources that may repeat, contradict or settle one')
    .argument('<id>', 'SR##### for every insight citing that source, IN##### for one insight')
    .option('-d, --dir <path>', 'Workspace directory', '.')
    .option('--limit <n>', 'Candidates to show per insight', '5')
    .option('--min <score>', 'Lowest similarity to show, from 0 to 1', '0.35')
    .option('--json', 'Print JSON instead of text')
    .addHelpText(
      'after',
      [
        '',
        'Ranked by wording alone (character trigrams, TF-IDF, cosine).',
        'Only earlier sources are offered: a lower SR id, the order they were gained, never an earlier date.',
        'A pair already joined by related or supersedes, either way round, is left out.',
        '',
        'Examples:',
        '  ubml related SR00003              every insight citing SR00003, against earlier sources',
        '  ubml related IN00012 --min 0.5    one insight, only the closer ones',
      ].join('\n'),
    )
    .action((id: string, options: Options) => run(id, options));
}
