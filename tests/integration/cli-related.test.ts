/**
 * `ubml related`: the candidates a person decides on. The comparison itself is
 * pinned in tests/unit/similarity.test.ts; these assert what a reader gets - only
 * earlier sources, in the order they were gained, and the layout printed.
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { spawnSync } from 'child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join, resolve } from 'path';
import { SCHEMA_VERSION } from '../../src/constants.js';

const bin = resolve(process.cwd(), 'dist', 'cli.js');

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
  const standard = (): string[][] => [
    ['IN00001', 'SR00001', SIGN_OFF],
    ['IN00002', 'SR00001', PICK_LISTS],
    ['IN00003', 'SR00002', SIGN_OFF_AGAIN],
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
        // SR00001 was gained first, so it comes first whatever its date.
        '  SR00001: { name: Kickoff workshop, date: "2025-03-02" }',
        '  SR00002: { name: Finance interview, date: "2025-02-10" }',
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

    expect(lines[0]).toBe(`IN00003  SR00002 2025-02-10  ${SIGN_OFF_AGAIN}`);
    expect(lines[1]).toMatch(/^ {2}0\.\d\d {2}IN0000[16] {2}SR00001 2025-03-02 {2}proposed {2}\S/);
    expect(out).toMatch(/\n\nIN00004 {2}SR00002 2025-02-10 {2}Sign-off of the delivery note/);
    expect(out).not.toMatch(/^ {2}0\.\d\d {2}IN\d+ {2}SR00002 /m);
    expect(lines.at(-2)).toMatch(/^\d+ candidates across 2 insights \(2 checked\)\. Link real repeats or contradictions with related /);
    expect(lines.at(-2)).toMatch(/ and settled ones with supersedes, then run ubml related SR00002 --done\.$/);
  });

  it('goes by SR id, never by date, and refuses a source it does not have', () => {
    workspace(...standard());
    expect(ubml('SR00001').stdout).toMatch(/^No source gained before SR00001 /);
    expect(ubml('SR00099').stderr).toContain('No source SR00099 in this workspace.');
  });
});
