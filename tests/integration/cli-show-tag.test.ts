/**
 * `ubml show --tag`: everything a tag marks, whatever its type. The views draw a few
 * kinds of element; this reads every document, so these assert what is found - every
 * type, at any depth, an exact match, in id order - and what is left out.
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { spawnSync } from 'child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join, resolve } from 'path';
import { SCHEMA_VERSION } from '../../src/constants.js';

const bin = resolve(process.cwd(), 'dist', 'cli.js');

describe('ubml show --tag', () => {
  let dir: string;

  const ubml = (...args: string[]): { status: number | null; stdout: string; stderr: string } => {
    const ran = spawnSync('node', [bin, 'show', ...args, '-d', dir], {
      encoding: 'utf8',
      env: { ...process.env, FORCE_COLOR: '0' },
    });
    return { status: ran.status, stdout: ran.stdout, stderr: ran.stderr };
  };
  const write = (name: string, ...body: string[]): void => {
    mkdirSync(dirname(join(dir, name)), { recursive: true });
    writeFileSync(join(dir, name), [`ubml: "${SCHEMA_VERSION}"`, ...body, ''].join('\n'));
  };
  /** What a listing prints: a blank line, one line per element, and a count. */
  const listing = (lines: string[], count: string): string => `\n${lines.join('\n')}\n\n${count}\n\n`;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'ubml-show-tag-'));
    write('a.insights.ubml.yaml',
      'insights:',
      '  IN00002:',
      '    text: The invoice goes out only after the delivery note is signed off.',
      '    tags: [billing]',
      '  IN00001:',
      '    text: Pick lists are printed at six.',
      '    tags: [fulfilment]',
      '  IN00003:',
      '    text: |',
      '      Late invoices',
      '      are chased monthly.',
      '    tags: [billing, audit]',
    );
    write('sources.ubml.yaml', 'sources:', '  SR00001: { name: Kickoff workshop, date: "2025-02-10", tags: [billing] }');
    // Read after the insights, and sorted before them.
    write('z.actors.ubml.yaml',
      'actors:',
      '  AC00001: { name: Finance team, type: team, tags: [billing] }',
      '  AC00002: { name: Warehouse crew, type: team }',
    );
    write('models/process.ubml.yaml',
      'processes:',
      '  PR00001:',
      '    name: Invoice a delivery',
      '    tags: [billing]',
      '    steps:',
      '      ST00001: { name: Check the delivery note, kind: action, tags: [billing] }',
      '      ST00002: { name: Send the invoice, kind: action }',
    );
    write('entities.ubml.yaml', 'entities:', '  EN00001: { name: Invoice, tags: [Billing] }');
    write('.hidden/insights.ubml.yaml', 'insights:', '  IN00009: { text: Left out with its folder., tags: [billing] }');
    writeFileSync(join(dir, 'broken.insights.ubml.yaml'), 'insights: [unclosed\n  - nope: : :\n');
  });

  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('lists every element carrying the tag, of every type and at any depth, in id order', () => {
    const ran = ubml('--tag', 'billing');

    expect(ran.status).toBe(0);
    expect(ran.stdout).toBe(listing([
      'AC00001 Finance team',
      'IN00002 The invoice goes out only after the delivery note is signed off.',
      'IN00003 Late invoices are chased monthly.',
      'PR00001 Invoice a delivery',
      'SR00001 Kickoff workshop',
      'ST00001 Check the delivery note',
    ], '6 elements tagged billing'));
  });

  it('matches the tag exactly, and leaves out what does not carry it', () => {
    expect(ubml('--tag', 'audit').stdout).toBe(listing(['IN00003 Late invoices are chased monthly.'], '1 element tagged audit'));
    expect(ubml('--tag', 'Billing').stdout).toBe(listing(['EN00001 Invoice'], '1 element tagged Billing'));
    expect(ubml('--tag', 'bill').stdout).toContain('No element is tagged bill.');
  });

  it('says so when nothing carries the tag', () => {
    const ran = ubml('--tag', 'nothing');

    expect(ran).toMatchObject({ status: 0, stdout: '\nNo element is tagged nothing.\n\n' });
  });

  it('takes no view, because the views draw only some of the types', () => {
    for (const view of ['tree', 'summary']) {
      expect(ubml(view, '--tag', 'billing')).toMatchObject({ status: 1, stdout: '' });
    }
    expect(ubml('tree', '--tag', 'billing').stderr).toContain('--tag lists elements of every type, so it takes no view.');
  });

  it('leaves the views as they were', () => {
    expect(ubml('actors').stdout).toContain('AC00001 Finance team');
  });
});
