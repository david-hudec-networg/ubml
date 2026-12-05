/**
 * `ubml related`: the candidates a person decides on. The comparison itself is
 * pinned in tests/unit/similarity.test.ts; these assert what a reader gets - only
 * earlier sources, in the order they were gained, nothing already linked either
 * way round, the layout printed and the JSON handed to a script.
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { spawnSync } from 'child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join, resolve } from 'path';
import { parse } from 'yaml';
import { SCHEMA_VERSION } from '../../src/constants.js';

const bin = resolve(process.cwd(), 'dist', 'cli.js');

interface Block {
  insight: string;
  source: string | null;
  date: string | null;
  text: string;
  candidates: Array<{ id: string; source: string | null; date: string | null; status: string; score: number; text: string }>;
}

const SIGN_OFF = 'Invoices are only sent after the account manager has signed off the delivery note.';
const SIGN_OFF_AGAIN = 'Invoices go out only once the account manager signs off the delivery note.';
const SIGN_OFF_REORDERED = 'Account manager signs off the delivery note before the invoice is sent.';
const SIGN_OFF_GONE = 'Sign-off of the delivery note by the account manager is no longer needed, invoices are sent automatically.';
const PICK_LISTS = 'The warehouse prints the pick lists every morning at six.';

describe('ubml related', () => {
  let dir: string;

  const ubml = (...args: string[]): { status: number | null; stdout: string; stderr: string } => {
    const ran = spawnSync('node', [bin, 'related', ...args, '-d', dir], {
      encoding: 'utf8',
      env: { ...process.env, FORCE_COLOR: '0' },
    });
    return { status: ran.status, stdout: ran.stdout, stderr: ran.stderr };
  };
  const json = (...args: string[]): Block[] => JSON.parse(ubml(...args, '--json').stdout);
  const ids = (blocks: Block[]): string[] => blocks.flatMap((b) => b.candidates.map((c) => c.id));

  /** Insights as [id, source, text, ...extra lines]; an empty source leaves the line out. SR00001 and SR00002 are dated, SR00003 is not. */
  const workspace = (...insights: string[][]): void => {
    const lines = insights.flatMap(([id, source, text, ...extra]) => [
      `  ${id}:`,
      `    text: ${JSON.stringify(text)}`,
      ...(source ? [`    source: ${source}`] : []),
      ...extra.map((line) => `    ${line}`),
    ]);
    writeFileSync(join(dir, 'insights.ubml.yaml'), [`ubml: "${SCHEMA_VERSION}"`, 'insights:', ...lines, ''].join('\n'));
  };

  /** The sign-off rule worded in SR00001 and again in SR00002, and a second thing, the pick lists, worded twice. */
  const standard = (link: Record<string, string> = {}): string[][] => [
    ['IN00001', 'SR00001', SIGN_OFF, ...(link.IN00001 ? [link.IN00001] : [])],
    ['IN00002', 'SR00001', PICK_LISTS],
    ['IN00003', 'SR00002', SIGN_OFF_AGAIN, ...(link.IN00003 ? [link.IN00003] : [])],
    ['IN00004', 'SR00002', SIGN_OFF_GONE, 'status: validated'],
    ['IN00005', 'SR00003', 'Pick lists are printed at six every morning in the warehouse.'],
    ['IN00006', 'SR00001', SIGN_OFF_REORDERED],
  ];

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'ubml-related-'));
    writeFileSync(
      join(dir, 'sources.ubml.yaml'),
      [
        `ubml: "${SCHEMA_VERSION}"`,
        'sources:',
        '  SR00001: { name: Kickoff workshop, date: "2025-02-10" }',
        '  SR00002: { name: Finance interview, date: "2025-03-02" }',
        '  SR00003: { name: Warehouse walkthrough }',
        '',
      ].join('\n'),
    );
  });

  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('lists, for every insight of a source, the closest insights of earlier sources, and what to do next', () => {
    workspace(...standard());

    const out = ubml('SR00002').stdout;
    const lines = out.split('\n');

    expect(lines[0]).toBe(`IN00003  SR00002 2025-03-02  ${SIGN_OFF_AGAIN}`);
    expect(lines[1]).toMatch(/^ {2}0\.\d\d {2}IN0000[16] {2}SR00001 2025-02-10 {2}proposed {2}\S/);
    expect(out).toMatch(/\n\nIN00004 {2}SR00002 2025-03-02 {2}Sign-off of the delivery note/);
    expect(out).not.toMatch(/^ {2}0\.\d\d {2}IN\d+ {2}SR00002 /m);
    expect(lines.at(-2)).toMatch(/^\d+ candidates across 2 insights \(2 checked\)\. Link real repeats or contradictions with related /);
    expect(lines.at(-2)).toMatch(/ and settled ones with supersedes, then run ubml related SR00002 --done\.$/);
  });

  it('ranks by how alike the wording is, the closest first', () => {
    workspace(
      ['IN00001', 'SR00001', SIGN_OFF],
      ['IN00002', 'SR00001', SIGN_OFF_REORDERED],
      ['IN00003', 'SR00001', PICK_LISTS],
      ['IN00004', 'SR00002', 'Invoices are sent only after the account manager signs off the delivery note.'],
    );

    const [block] = json('IN00004', '--min', '0.1');

    expect(block.candidates.map((c) => c.id)).toEqual(['IN00001', 'IN00002', 'IN00003']);
    expect(block.candidates[0].score).toBeGreaterThan(block.candidates[1].score);
    expect(block.candidates[1].score).toBeGreaterThan(block.candidates[2].score);
  });

  it('takes a single insight as well as a source', () => {
    workspace(...standard());

    const out = ubml('IN00005').stdout;

    expect(out).toMatch(/^IN00005 {2}SR00003 undated {2}Pick lists/);
    expect(out).toMatch(/\n {2}0\.\d\d {2}IN00002 {2}SR00001 2025-02-10 {2}proposed {2}The warehouse/);
    expect(out.trimEnd().split('\n').at(-1)).toMatch(/^1 candidate across 1 insight \(1 checked\)\. Link .*supersedes\.$/);
    expect(json('IN00005').map((b) => b.insight)).toEqual(['IN00005']);
  });

  it('never offers another insight of the same source', () => {
    // IN00003 is IN00002 word for word, in the same source.
    workspace(['IN00001', 'SR00001', SIGN_OFF], ['IN00002', 'SR00002', SIGN_OFF_AGAIN], ['IN00003', 'SR00002', SIGN_OFF_AGAIN]);

    expect(ids(json('IN00002'))).toEqual(['IN00001']);
    expect(json('SR00002').flatMap((b) => b.candidates).every((c) => c.source !== 'SR00002')).toBe(true);
  });

  it('offers only sources gained earlier, which is a lower SR id and never an earlier date', () => {
    // SR00001 was registered first but is dated after SR00002, which is dated after SR00003.
    writeFileSync(join(dir, 'sources.ubml.yaml'), [
      `ubml: "${SCHEMA_VERSION}"`, 'sources:',
      '  SR00001: { name: Kickoff workshop, date: "2025-03-02" }',
      '  SR00002: { name: Finance interview, date: "2025-02-10" }',
      '  SR00003: { name: Warehouse walkthrough, date: "2025-01-05" }', '',
    ].join('\n'));
    workspace(['IN00001', 'SR00001', SIGN_OFF], ['IN00002', 'SR00002', SIGN_OFF_AGAIN], ['IN00003', 'SR00003', SIGN_OFF_REORDERED]);

    expect(json('SR00001')).toEqual([]);
    expect(ids(json('SR00002'))).toEqual(['IN00001']);
    expect(ids(json('SR00003', '--limit', '9')).sort()).toEqual(['IN00001', 'IN00002']);
    expect(json('SR00002')[0].candidates[0]).toMatchObject({ source: 'SR00001', date: '2025-03-02' });
  });

  it('brings every pair up once, when the later source is checked', () => {
    workspace(...standard());

    const pairs = (source: string): string[] =>
      json(source, '--min', '0.1', '--limit', '50').flatMap((b) => b.candidates.map((c) => [b.insight, c.id].sort().join(' ')));
    const all = ['SR00001', 'SR00002', 'SR00003'].flatMap(pairs);

    expect(pairs('SR00001')).toEqual([]);
    expect(all.length).toBeGreaterThan(6);
    expect(new Set(all).size).toBe(all.length);
    expect(pairs('SR00002')).toContain('IN00001 IN00003');
    expect(pairs('SR00003')).not.toContain('IN00001 IN00003');
  });

  it('says so when no source was gained before, and for an insight that cites none', () => {
    workspace(...standard(), ['IN00009', '', SIGN_OFF]);

    expect(ubml('SR00001').stdout).toBe('No source gained before SR00001 has an insight, so there is nothing to compare its insights ' +
      'with. Run ubml related SR00001 --done to record the check.\n');
    expect(ubml('IN00001').stdout).toBe('No source gained before SR00001 has an insight, so there is nothing to compare IN00001 with.\n');
    expect(ubml('IN00009').stdout).toBe('IN00009 cites no source, so there is no earlier source to compare it with.\n');
    expect([json('SR00001'), json('IN00009')]).toEqual([[], []]);
    expect(ids(json('SR00002'))).not.toContain('IN00009');
  });

  it.each([
    ['related', 'IN00003', 'related: [IN00001]'],
    ['related', 'IN00001', 'related: [IN00003]'],
    ['supersedes', 'IN00003', 'supersedes: IN00001'],
    ['supersedes', 'IN00001', 'supersedes: IN00003'],
  ])('skips a pair joined by %s, written on %s', (_field, writer, link) => {
    workspace(...standard({ [writer]: link }));

    expect(ids(json('IN00003'))).not.toContain('IN00001');
    // What else was alike is still offered, and takes the place the pair left.
    expect(ids(json('IN00003'))).toContain('IN00006');
    expect(ids(json('IN00003', '--limit', '1'))).toEqual(['IN00006']);
  });

  it('finds the same words under other accents and case', () => {
    workspace(
      ['IN00001', 'SR00001', 'Příliš žluťoučký kůň úpěl ďábelské ódy'],
      ['IN00002', 'SR00002', 'PRILIS ZLUTOUCKY KUN UPEL DABELSKE ODY!'],
    );

    const [block] = json('IN00002');

    expect(block.candidates.map((c) => c.id)).toEqual(['IN00001']);
    expect(block.candidates[0].score).toBeCloseTo(1, 6);
  });

  it('prints JSON as a list of insights with their candidates, leaving out an insight with none', () => {
    workspace(...standard(), ['IN00007', 'SR00002', 'Holiday cover is arranged a month ahead.'], ['IN00008', 'SR00003', SIGN_OFF_GONE]);

    const blocks = json('SR00002');

    expect(blocks.map((b) => b.insight)).toEqual(['IN00003', 'IN00004']);
    expect(Object.keys(blocks[0])).toEqual(['insight', 'source', 'date', 'text', 'candidates']);
    expect(blocks[0]).toMatchObject({ source: 'SR00002', date: '2025-03-02', text: SIGN_OFF_AGAIN });
    expect(Object.keys(blocks[0].candidates[0])).toEqual(['id', 'source', 'date', 'status', 'score', 'text']);
    expect(blocks[0].candidates[0]).toMatchObject({ source: 'SR00001', date: '2025-02-10', status: 'proposed' });
    expect(blocks[0].candidates[0].score).toBeGreaterThan(0.35);
    expect(blocks[0].candidates[0].score).toBeLessThanOrEqual(1);
    expect(json('IN00008').flatMap((b) => b.candidates).find((c) => c.id === 'IN00004')?.status).toBe('validated');
  });

  it('shows 5 candidates over 0.35 unless --limit and --min say otherwise', () => {
    workspace(
      ...Array.from({ length: 8 }, (_, i) => [`IN0000${i + 1}`, 'SR00001', SIGN_OFF]),
      ['IN00010', 'SR00002', SIGN_OFF],
      ['IN00011', 'SR00002', PICK_LISTS],
    );

    expect(json('SR00002')[0].candidates).toHaveLength(5);
    expect(json('SR00002', '--limit', '2')[0].candidates).toHaveLength(2);
    expect(json('SR00002', '--min', '1.0')).toEqual([]);
    expect(ubml('SR00002', '--min', '1.0').stdout).toContain('No candidate scores 1 or above across 2 insights.');
  });

  it('cuts the insight at 110 characters and a candidate at 100 in print, and not at all in JSON', () => {
    const long = `${SIGN_OFF} ${'And it matters a great deal to the customer. '.repeat(6)}`.trim();
    workspace(['IN00001', 'SR00001', long], ['IN00002', 'SR00002', long]);

    const lines = ubml('IN00002').stdout.split('\n');

    expect(lines[0]).toBe(`IN00002  SR00002 2025-03-02  ${long.slice(0, 110)}…`);
    expect(lines[1].endsWith(`  proposed  ${long.slice(0, 100)}…`)).toBe(true);
    expect(json('IN00002')[0].candidates[0].text).toBe(long);
  });

  it('refuses what it cannot answer, and says why', () => {
    workspace(...standard());

    expect(ubml('IN00099')).toMatchObject({ status: 1, stdout: '' });
    expect(ubml('IN00099').stderr).toContain('No insight IN00099 in this workspace.');
    expect(ubml('SR00099').stderr).toContain('No source SR00099 in this workspace.');
    expect(ubml('AC00001').stderr).toContain('SR00001');
    for (const [option, value] of [['--limit', '0'], ['--limit', 'many'], ['--min', '1.5'], ['--min', '-0.1']]) {
      expect(ubml('SR00002', option, value)).toMatchObject({ status: 1, stdout: '' });
    }
    writeFileSync(join(dir, 'broken.insights.ubml.yaml'), 'insights: [unclosed\n  - nope: : :\n');
    expect(ubml('SR00002').stderr).toContain('Cannot read broken.insights.ubml.yaml');
  });

  describe('--done', () => {
    // Awkward on purpose: comments, a blank line, a nested list and a trailing comment,
    // all of which a parse-and-reserialise would quietly rewrite.
    const SOURCES = [
      `ubml: "${SCHEMA_VERSION}"`,
      '',
      '# who and when',
      'sources:',
      '  SR00001:   # the kickoff',
      '    name: Kickoff workshop',
      '    date: "2025-02-10"',
      '    participants:',
      '      - AC00001',
      '      - "Marie (external)"',
      '',
      '  SR00002:',
      '    name: Finance interview',
      '    date: "2025-03-02"   # a Sunday',
      '',
    ].join('\n');
    const file = (): string => join(dir, 'sources.ubml.yaml');
    const day = (): string => {
      const now = new Date();
      return [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n, i) => String(n).padStart(i ? 2 : 4, '0')).join('-');
    };

    beforeEach(() => {
      workspace(...standard());
      writeFileSync(file(), SOURCES);
    });

    it('writes linksChecked, quoted, onto that source and changes nothing else in the file', () => {
      const before = day();
      ubml('SR00001', '--done');
      const after = day();
      const written = readFileSync(file(), 'utf8');

      const added = written.split('\n').filter((line) => !SOURCES.split('\n').includes(line));
      expect(added).toHaveLength(1);
      expect(added[0]).toMatch(/^ {4}linksChecked: "\d{4}-\d{2}-\d{2}"$/);
      expect([before, after]).toContain(added[0].match(/\d{4}-\d{2}-\d{2}/)?.[0]);
      // After the last line of SR00001's own block, below its nested list, and before SR00002.
      expect(written).toContain('      - "Marie (external)"\n    linksChecked: "');
      expect(written.indexOf('linksChecked')).toBeLessThan(written.indexOf('SR00002:'));
      expect(written.split('\n').filter((line) => !line.includes('linksChecked'))).toEqual(SOURCES.split('\n'));
      const read = parse(written) as { sources: Record<string, Record<string, unknown>> };
      expect(read.sources.SR00002).toEqual((parse(SOURCES) as typeof read).sources.SR00002);
    });

    it('says what it wrote, and a second run replaces the date rather than adding another', () => {
      writeFileSync(file(), SOURCES.replace('    name: Kickoff workshop\n', '    name: Kickoff workshop\n    linksChecked: "2020-01-01"   # by hand\n'));

      const ran = ubml('SR00001', '--done');

      expect(ran.status).toBe(0);
      expect(ran.stdout).toMatch(/^SR00001 → linksChecked \d{4}-\d{2}-\d{2}\n/);
      const written = readFileSync(file(), 'utf8');
      expect(written.match(/linksChecked/g)).toHaveLength(1);
      expect(written).toMatch(/\n {4}linksChecked: "\d{4}-\d{2}-\d{2}"   # by hand\n/);
      expect(written).not.toContain('2020-01-01');
    });

    it('is an error on an insight, which belongs to a source, and names the source to give', () => {
      const ran = ubml('IN00003', '--done');

      expect(ran.status).toBe(1);
      expect(ran.stderr).toContain('--done marks a whole source as checked, so it takes an SR id, not IN00003.');
      expect(ran.stderr).toContain('ubml related SR00002 --done');
      expect(readFileSync(file(), 'utf8')).toBe(SOURCES);
    });

    it('is an error for a source no sources document defines, and writes nothing', () => {
      const ran = ubml('SR00003', '--done');

      expect(ran.status).toBe(1);
      expect(ran.stderr).toContain('No sources document defines SR00003');
      expect(readFileSync(file(), 'utf8')).toBe(SOURCES);
    });

    it('says why, and writes nothing, for a source written in a form it does not edit', () => {
      const flow = `ubml: "${SCHEMA_VERSION}"\nsources:\n  SR00001: { name: Kickoff workshop }\n`;
      writeFileSync(file(), flow);

      const ran = ubml('SR00001', '--done');

      expect(ran.status).toBe(1);
      expect(ran.stderr).toContain('Nothing was written.');
      expect(readFileSync(file(), 'utf8')).toBe(flow);
    });
  });
});
