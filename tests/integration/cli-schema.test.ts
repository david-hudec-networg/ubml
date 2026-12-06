/**
 * `ubml schema` and `ubml help <type>` print a description whole.
 *
 * A description says what a thing is for, when to use it and shows an example;
 * its first line says only what it is. Cutting every description to that line
 * left a reader of the CLI with the summary and none of the guidance the schema
 * was written to give, so the text the schema holds reaches the reader intact.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { DOCUMENT_TYPES } from '../../src/metadata.js';
import { documentSchemas, typeSchemas } from '../../src/generated/bundled.js';
import { ubml } from './printed-commands.js';

type Schema = { description?: string; properties?: Record<string, Schema> };

const documents = documentSchemas as unknown as Record<string, Schema>;
const insight = (typeSchemas.knowledge as unknown as { $defs: Record<string, Schema> }).$defs.Insight.properties!;

/** The non-blank lines of a description, as they should be printed. */
const written = (description: string | undefined): string[] =>
  (description ?? '')
    .split('\n')
    .map((line) => line.trimEnd())
    .filter((line) => line !== '');

/** The lines of `description` that are not in `output` as whole lines, each after `indent`. */
const missing = (output: string, description: string | undefined, indent = ''): string[] => {
  const printed = new Set(output.split('\n'));
  return written(description).filter((line) => !printed.has(indent + line));
};

describe('descriptions printed whole', () => {
  let dir: string;

  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'ubml-test-schema-'));
  });

  afterAll(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  describe('ubml schema <type>', () => {
    it.each(DOCUMENT_TYPES)('prints every line of the description of %s', (type) => {
      const ran = ubml(['schema', type], dir);

      expect(ran.status).toBe(0);
      expect(written(documents[type].description).length).toBeGreaterThan(1);
      expect(missing(ran.output, documents[type].description)).toEqual([]);
    });
  });

  describe('ubml help <type>', () => {
    it.each(DOCUMENT_TYPES)('prints every line of the description of %s', (type) => {
      const ran = ubml(['help', type], dir);

      expect(ran.status).toBe(0);
      expect(missing(ran.output, documents[type].description)).toEqual([]);
    });
  });

  describe('ubml schema <type> --properties', () => {
    it.each(['about', 'status', 'attribution'])(
      'prints every line of the description of Insight.%s, indented under its name',
      (name) => {
        const output = ubml(['schema', 'insights', '--properties'], dir).output;

        expect(written(insight[name].description).length).toBeGreaterThan(1);
        expect(missing(output, insight[name].description, '      ')).toEqual([]);
      },
    );

    it('prints every line of the description of a property of the document, where the document holds the elements itself', () => {
      const output = ubml(['schema', 'glossary', '--properties'], dir).output;

      expect(missing(output, documents.glossary.properties!.terms.description, '      ')).toEqual([]);
    });

    it('sets a description of several lines off from what follows it, and leaves one line as compact as it was', () => {
      const lines = ubml(['schema', 'insights', '--properties'], dir).output.split('\n');
      const lastOfAbout = lines.indexOf('      ' + written(insight.about.description).at(-1));
      const kind = lines.findIndex((line) => /^ {4}[* ]kind\s+<enum>/.test(line));

      expect(lastOfAbout).toBeGreaterThan(-1);
      expect(kind).toBeGreaterThan(-1);
      expect(lines[lastOfAbout + 1]).toBe('');
      expect(lines[kind + 1]).toBe('      ' + written(insight.kind.description)[0]);
      expect(lines[kind + 2]).toMatch(/^ {6}Values: /);
      expect(lines[kind + 3]).toMatch(/^ {4}[* ]status\s+<enum>/);
    });

    it.each(DOCUMENT_TYPES)('ends no line of the output for %s in spaces', (type) => {
      const output = ubml(['schema', type, '--properties'], dir).output;

      expect(output).not.toMatch(/[ \t]+$/m);
    });
  });
});
