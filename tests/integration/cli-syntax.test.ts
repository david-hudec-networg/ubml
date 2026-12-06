/**
 * `ubml syntax <element>` lists the fields of an element.
 *
 * The scaffold `ubml add` writes points to it for the fields it leaves out, so
 * an element a scaffold names has to be one the command knows.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { SCHEMA_VERSION } from '../../src/constants.js';
import { typeSchemas } from '../../src/generated/bundled.js';
import { ubml } from './printed-commands.js';

type Schema = { properties: Record<string, unknown>; required: string[] };

const term = (typeSchemas.knowledge as unknown as { $defs: Record<string, Schema> }).$defs.Term;

describe('ubml syntax', () => {
  let dir: string;

  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'ubml-test-syntax-'));
    writeFileSync(join(dir, 'test.workspace.ubml.yaml'), `ubml: "${SCHEMA_VERSION}"\nname: test\n`);
  });

  afterAll(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it('lists the fields of a term, the required ones marked', () => {
    const ran = ubml(['syntax', 'term'], dir);

    expect(ran.status).toBe(0);
    for (const name of Object.keys(term.properties)) {
      const line = ran.output.split('\n').find((l) => l.trim().startsWith(`${name}:`));
      expect(line, `${name} is listed`).toBeDefined();
      expect(line!.endsWith('(required)'), `${name} is marked required only if it is`).toBe(term.required.includes(name));
    }
  });

  it('is the command the glossary scaffold points to for the fields it leaves out', () => {
    const added = ubml(['add', 'glossary', 'sample'], dir);
    expect(added.status, added.output).toBe(0);

    const file = readdirSync(dir).find((name) => name.endsWith('.glossary.ubml.yaml'))!;
    const pointers = [...readFileSync(join(dir, file), 'utf8').matchAll(/\(run: ubml (syntax \w+)\)/g)].map((m) => m[1]);

    expect(pointers).toContain('syntax term');
    for (const pointer of pointers) {
      const ran = ubml(pointer.split(' '), dir);
      expect(ran.status, `ubml ${pointer}: ${ran.output}`).toBe(0);
    }
  });
});
