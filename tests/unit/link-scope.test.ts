/**
 * A link joins two steps of one process.
 *
 * Each process stands on its own, and one process reaches another through a
 * step's `calls` (DD-005). The validator warns about a link between steps of
 * two processes, wherever the link is written, and says nothing about a link
 * inside one process.
 */

import { describe, it, expect } from 'vitest';
import { SCHEMA_VERSION } from '../../src/constants.js';
import { documentSchemas } from '../../src/generated/bundled.js';
import { parse, validate } from '../../src/index.js';

const CODE = 'ubml/link-crosses-process';

/** The `links` of a process, as YAML lines at the depth a process holds them; none when there are none. */
const linksOf = (links: string[]) => (links.length ? `    links:\n${links.map((link) => `      - ${link}`).join('\n')}\n` : '');

/** Sales: ST00001 "Take order" and ST00002 "Order approved". */
const sales = (links: string[] = [], subprocesses = '') => `
ubml: "${SCHEMA_VERSION}"
name: "Sales"
processes:
  PR00001:
    name: "Sell goods"
    steps:
      ST00001: { name: "Take order", kind: action }
      ST00002: { name: "Order approved", kind: action }
${linksOf(links)}${subprocesses}`;

/** Warehouse: ST00003 "Pick goods" and ST00004 "Ship goods". */
const warehouse = (links: string[] = []) => `
ubml: "${SCHEMA_VERSION}"
name: "Warehouse"
processes:
  PR00002:
    name: "Pick and ship"
    steps:
      ST00003: { name: "Pick goods", kind: action }
      ST00004: { name: "Ship goods", kind: action }
${linksOf(links)}`;

/** A links document. */
const linksDocument = (...links: string[]) => `
ubml: "${SCHEMA_VERSION}"
name: "Links"
links:
${links.map((link) => `  - ${link}`).join('\n')}
`;

const check = (...files: [string, string][]) => validate(files.map(([name, body]) => parse(body, name).document!));

const crossings = <W extends { code?: string }>(result: { warnings: W[] }) => result.warnings.filter((w) => w.code === CODE);

const message = (from: string, fromProcess: string, to: string, toProcess: string) =>
  `Link from "${from}" (process "${fromProcess}") to "${to}" (process "${toProcess}") crosses processes - ` +
  `a link joins two steps of one process; one process hands work to another through a step's calls (DD-005)`;

describe('a link between steps of two processes', () => {
  it('warns when it is written in a process, naming both processes and the place of the link', async () => {
    const result = await check(
      ['sales.process.ubml.yaml', sales(['{ from: ST00001, to: ST00002 }', '{ from: ST00002, to: ST00003 }'])],
      ['warehouse.process.ubml.yaml', warehouse()],
    );

    const found = crossings(result);
    expect(found.map((w) => w.message)).toEqual([message('ST00002', 'PR00001', 'ST00003', 'PR00002')]);
    expect(found[0].filepath).toBe('sales.process.ubml.yaml');
    expect(found[0].path).toBe('processes.PR00001.links[1]');
    expect(found[0].line).toBeGreaterThan(0);
  });

  it('warns when it is written in a links document, whichever way it runs', async () => {
    const result = await check(
      ['sales.process.ubml.yaml', sales()],
      ['warehouse.process.ubml.yaml', warehouse()],
      ['handoffs.links.ubml.yaml', linksDocument('{ from: ST00003, to: ST00002 }')],
    );

    const found = crossings(result);
    expect(found.map((w) => w.message)).toEqual([message('ST00003', 'PR00002', 'ST00002', 'PR00001')]);
    expect(found[0].filepath).toBe('handoffs.links.ubml.yaml');
    expect(found[0].path).toBe('links[0]');
    expect(found[0].line).toBeGreaterThan(0);
  });

  it('is a warning: the workspace has no error for it', async () => {
    const result = await check(
      ['sales.process.ubml.yaml', sales(['{ from: ST00002, to: ST00003 }'])],
      ['warehouse.process.ubml.yaml', warehouse()],
    );

    expect(crossings(result)).toHaveLength(1);
    expect(result.errors).toEqual([]);
  });

  it('crosses into a subprocess too: a step of a subprocess belongs to the subprocess', async () => {
    const subprocess = [
      '    subprocesses:',
      '      PR00003:',
      '        name: "Check credit"',
      '        steps:',
      '          ST00005: { name: "Look up credit limit", kind: action }',
      '',
    ].join('\n');
    const result = await check([
      'sales.process.ubml.yaml',
      sales(['{ from: ST00002, to: ST00005 }'], subprocess),
    ]);

    expect(crossings(result).map((w) => w.message)).toEqual([message('ST00002', 'PR00001', 'ST00005', 'PR00003')]);
    expect(result.errors).toEqual([]);
  });
});

describe('a link between steps of one process', () => {
  it('does not warn when it is written in the process', async () => {
    const result = await check(
      ['sales.process.ubml.yaml', sales(['{ from: ST00001, to: ST00002 }'])],
      ['warehouse.process.ubml.yaml', warehouse(['{ from: ST00003, to: ST00004 }'])],
    );

    expect(crossings(result)).toEqual([]);
  });

  it('does not warn when a links document keeps it apart from the process file', async () => {
    const result = await check(
      ['sales.process.ubml.yaml', sales()],
      ['warehouse.process.ubml.yaml', warehouse()],
      ['sales-flow.links.ubml.yaml', linksDocument('{ from: ST00001, to: ST00002 }', '{ from: ST00003, to: ST00004 }')],
    );

    expect(crossings(result)).toEqual([]);
    expect(result.errors).toEqual([]);
  });
});

describe('a link to a step defined nowhere', () => {
  it('is an undefined reference and not a crossing', async () => {
    const result = await check(['sales.process.ubml.yaml', sales(['{ from: ST00002, to: ST09999 }'])]);

    expect(crossings(result)).toEqual([]);
    expect(result.errors.some((e) => e.code === 'ubml/undefined-reference' && e.message.includes('ST09999'))).toBe(true);
  });
});

describe('the links document description', () => {
  it('names the code the validator reports', () => {
    const description = (documentSchemas.links as unknown as { description: string }).description.replace(/\s+/g, ' ');

    expect(description).toContain(`\`ubml validate\` warns about a link between steps of two processes (\`${CODE}\`).`);
  });
});
