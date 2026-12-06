/**
 * `ubml next` — what is outstanding, and who owes the next move.
 *
 * The tests assert the contract rather than the wording: one undecided thing
 * reads as one item, scope is a union, unreviewed work gates the rest, and
 * nobody is named as an answerer unless the workspace says so.
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from 'vitest';
import { execSync } from 'child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join, resolve } from 'path';
import { SCHEMA_VERSION } from '../../src/constants.js';

let dir: string;

// The built binary, as the other CLI suites use. Spawning tsx per test is slow
// enough to flake against the default timeout.
const ubmlBin = resolve(process.cwd(), 'dist', 'cli.js');

const write = (name: string, body: string[]): void =>
  writeFileSync(join(dir, name), `${body.join('\n')}\n`, 'utf8');

function runUbml(args: string): string {
  return execSync(`node ${ubmlBin} ${args} -d "${dir}"`, {
    encoding: 'utf8',
    env: { ...process.env, FORCE_COLOR: '0' },
  });
}

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'ubml-next-'));

  write('insights.ubml.yaml', [
    `ubml: "${SCHEMA_VERSION}"`,
    'name: Insights',
    'insights:',
    '  IN00001:',
    '    text: An undecided thing standing on its own.',
    '    status: deferred',
    '    tags: [billing]',
    '  IN00002:',
    '    text: The head of something undecided with nothing authored.',
    '    status: deferred',
    '    tags: [billing]',
    '    related: [IN00003]',
    '  IN00003:',
    '    text: A consequence of that same undecided thing.',
    '    status: deferred',
    '    tags: [billing]',
    '  IN00004:',
    '    text: A question for a named person.',
    '    status: deferred',
    '    tags: [fulfilment]',
    '    custom:',
    '      answeredBy: AC00004',
    '  IN00005:',
    '    text: A claim in another capability entirely.',
    '    status: deferred',
    '    tags: [warehousing]',
    '  IN00006:',
    '    text: A settled claim.',
    '    status: validated',
    '    tags: [billing]',
    '  IN00008:',
    '    text: A question for a named person, written as a field.',
    '    status: deferred',
    '    tags: [fulfilment]',
    '    answeredBy: AC00009',
  ]);
});

afterAll(() => rmSync(dir, { recursive: true, force: true }));

// Each run spawns the CLI, so the distinct ones are taken once here and the
// tests read them. Six spawns for six assertions is load this suite does not
// need to add.
let oneTag: string;
let twoTags: string;
let filtered: string;
let midWalk: string;
let nobody: string;

describe('ubml next', () => {
  beforeAll(() => {
    oneTag = runUbml('next billing');
    twoTags = runUbml('next fulfilment billing');
    filtered = runUbml('next fulfilment billing --with AC00004');
    nobody = runUbml('next fulfilment billing --with nobody');

    write('more.insights.ubml.yaml', [
      `ubml: "${SCHEMA_VERSION}"`,
      'name: More',
      'insights:',
      '  IN00007:',
      '    text: Extracted and never reviewed.',
      '    status: proposed',
      '    tags: [billing]',
    ]);
    midWalk = runUbml('next billing');
    rmSync(join(dir, 'more.insights.ubml.yaml'));
  }, 60_000);

  it('keeps linked claims with nothing authored as one item', () => {
    expect(oneTag).toContain('The head of something undecided with nothing authored.');
    expect(oneTag).not.toContain('A consequence of that same undecided thing.');
    expect(oneTag).toContain('1 more claim');
  });

  it('takes several tags as a union', () => {
    expect(twoTags).toContain('A question for a named person.');
    expect(twoTags).toContain('The head of something undecided with nothing authored.');
    expect(twoTags).not.toContain('A claim in another capability entirely.');
  });

  it('names an answerer only when the workspace does', () => {
    expect(twoTags).toContain('AC00004');
    expect(twoTags).toContain('unassigned');
  });

  it('reads the field, and still reads the key that predates it', () => {
    // `custom.answeredBy` is what workspaces used before answeredBy was a
    // field. Both have to resolve, or promoting it silently unassigns every
    // question somebody has already answered for.
    const both = runUbml('next fulfilment');

    expect(both).toContain('AC00009');   // the field, on IN00008
    expect(both).toContain('AC00004');   // custom.answeredBy, on IN00004

    expect(runUbml('next --with AC00009')).toContain('written as a field');
    expect(runUbml('next --with AC00004')).not.toContain('written as a field');
  });

  it('says in its help that the answerer is read from answeredBy, and that the older key is still read', () => {
    // The two keys resolve, as the test above shows; the help has to name the one that is the field.
    const help = runUbml('next --help');

    expect(help).toContain('Who answers a claim is read from its answeredBy; it is never inferred.');
    expect(help).toContain('Workspaces that kept it in custom.answeredBy are still read.');
    expect(help).not.toContain('read from its custom.answeredBy');
  });

  it('leaves settled claims out', () => {
    expect(oneTag).not.toContain('A settled claim.');
  });

  it('narrows to what one person can answer', () => {
    expect(filtered).toContain('A question for a named person.');
    expect(filtered).not.toContain('The head of something undecided with nothing authored.');
  });

  it('names the filter when it leaves nothing', () => {
    expect(nobody).toContain('Nothing deferred to anyone matching "nobody".');
    expect(nobody).not.toContain('Nothing is waiting on anybody');
  });

  it('says the list is incomplete while anything is unreviewed', () => {
    expect(midWalk).toContain('incomplete');
    expect(midWalk).toContain('walk next');
  });
});

describe('ubml next, sources not yet checked for links', () => {
  let own: string;

  const next = (args = ''): string =>
    execSync(`node ${ubmlBin} next ${args} -d "${own}"`, { encoding: 'utf8', env: { ...process.env, FORCE_COLOR: '0' } });
  const listed = (out: string): string[] => [...out.matchAll(/^ {2}(SR\d+) /gm)].map((m) => m[1]);

  beforeEach(() => {
    own = mkdtempSync(join(tmpdir(), 'ubml-next-sources-'));
    writeFileSync(join(own, 'sources.ubml.yaml'), [
      `ubml: "${SCHEMA_VERSION}"`,
      'sources:',
      '  SR00001:',
      '    name: Kickoff workshop',
      '    date: "2025-02-10"',
      '    linksChecked: "2025-04-01"',
      '  SR00002:',
      '    name: Finance interview',
      '    date: "2025-03-02"',
      '  SR00003:',
      '    name: Warehouse walkthrough',
      '    date: "2025-01-05"',
      '  SR00004:',
      '    name: Corridor conversation',
      '  SR00005:',
      '    name: Nobody cites this',
      '',
    ].join('\n'));
    writeFileSync(join(own, 'insights.ubml.yaml'), [
      `ubml: "${SCHEMA_VERSION}"`,
      'insights:',
      ...[['IN00001', 'SR00001', 'billing'], ['IN00002', 'SR00002', 'billing'], ['IN00003', 'SR00003', 'warehousing'], ['IN00004', 'SR00004', 'warehousing']]
        .flatMap(([id, source, tag]) => [
          `  ${id}:`, '    text: Invoices are only sent after the account manager signs off the delivery note.',
          '    status: validated', `    source: ${source}`, `    tags: [${tag}]`,
        ]),
      '',
    ].join('\n'));
  });

  afterEach(() => rmSync(own, { recursive: true, force: true }));

  it('lists a source an insight cites and no linksChecked marks, lowest SR id first, with the command that checks it', () => {
    const out = next();

    // SR00003 is the oldest by date, and still comes after SR00002: the id is the order.
    expect(listed(out)).toEqual(['SR00002', 'SR00003', 'SR00004']);
    expect(out).toContain('3 sources not yet checked for links to earlier sources');
    expect(out).toContain('  SR00003 2025-01-05 Warehouse walkthrough\n    ubml related SR00003\n');
    expect(out).toContain('  SR00004 undated Corridor conversation\n    ubml related SR00004\n');
  });

  it('never lists a checked source, whatever its insights resemble', () => {
    // SR00001's claim is word for word SR00002's, so ubml related has candidates for it.
    expect(next()).not.toContain('SR00001');
    expect(next()).not.toContain('SR00005');
  });

  it('orders by the number in the SR id, which a sort of the letters would not', () => {
    writeFileSync(join(own, 'sources.ubml.yaml'), `ubml: "${SCHEMA_VERSION}"\nsources:\n  SR100000:\n    name: Late\n  SR99999:\n    name: Early\n`);
    writeFileSync(join(own, 'insights.ubml.yaml'), [
      `ubml: "${SCHEMA_VERSION}"`, 'insights:', '  IN00001:', '    text: One.', '    source: SR100000', '  IN00002:', '    text: Two.', '    source: SR99999', '',
    ].join('\n'));

    expect(listed(next())).toEqual(['SR99999', 'SR100000']);
  });

  it('follows the tags: only the sources an insight in scope cites', () => {
    expect(listed(next('billing'))).toEqual(['SR00002']);
    expect(listed(next('warehousing'))).toEqual(['SR00003', 'SR00004']);
  });

  it('leaves the section out for what one person can answer, and when every source is checked', () => {
    expect(next('--with AC00004')).not.toContain('not yet checked');

    for (const id of ['SR00002', 'SR00003', 'SR00004']) {
      execSync(`node ${ubmlBin} related ${id} --done -d "${own}"`, { encoding: 'utf8' });
    }
    expect(next()).not.toContain('not yet checked');
  });

  it('stops listing a source once ubml related --done has recorded it', () => {
    execSync(`node ${ubmlBin} related SR00003 --done -d "${own}"`, { encoding: 'utf8' });

    expect(listed(next())).toEqual(['SR00002', 'SR00004']);
    expect(next()).toContain('2 sources not yet checked');
  });
});
