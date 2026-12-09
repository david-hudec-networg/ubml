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

type Schema = { description?: string; required?: string[]; properties?: Record<string, Schema> };

const documents = documentSchemas as unknown as Record<string, Schema>;
const insight = (typeSchemas.knowledge as unknown as { $defs: Record<string, Schema> }).$defs.Insight.properties!;
const term = (typeSchemas.knowledge as unknown as { $defs: Record<string, Schema> }).$defs.Term;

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

    it('lists the fields of a term as the keyed section of another document lists its own', () => {
      const output = ubml(['schema', 'glossary', '--properties'], dir).output;

      expect(output).toMatch(/^ {2}terms \(TM###\)$/m);
      for (const name of Object.keys(term.properties!)) {
        const mark = term.required!.includes(name) ? '\\*' : ' ';
        expect(output, `${name} is listed`).toMatch(new RegExp(`^ {4}${mark}${name}\\s+<`, 'm'));
      }
      expect(output).not.toContain('not element-based');
    });

    it('prints every line of the description of a term field, indented under its name', () => {
      const output = ubml(['schema', 'glossary', '--properties'], dir).output;

      expect(written(term.properties!.translations.description).length).toBeGreaterThan(1);
      expect(missing(output, term.properties!.translations.description, '      ')).toEqual([]);
    });

    it('prints every line of the description of a property of the document, where the document has no keyed elements', () => {
      const output = ubml(['schema', 'links', '--properties'], dir).output;

      expect(written(documents.links.properties!.links.description).length).toBeGreaterThan(1);
      expect(missing(output, documents.links.properties!.links.description, '      ')).toEqual([]);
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

describe('the file names a document takes', () => {
  let dir: string;

  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'ubml-test-schema-files-'));
  });

  afterAll(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it.each(['schema', 'help'])('ubml %s process names the file it starts as and the file each further process gets', (command) => {
    const output = ubml([command, 'process'], dir).output;

    expect(output).toContain('process.ubml.yaml, or <name>.process.ubml.yaml for each further process');
    expect(output).not.toContain('*.process.ubml.yaml');
  });

  it.each(['schema', 'help'])('ubml %s actors names the file it starts as and the business domain files it splits into', (command) => {
    const output = ubml([command, 'actors'], dir).output;

    expect(output).toContain('actors.ubml.yaml, or <domain>.actors.ubml.yaml once split');
    expect(output).not.toContain('*.actors.ubml.yaml');
  });

  it.each(['schema', 'help'])('ubml %s sources names its one file and no split', (command) => {
    const output = ubml([command, 'sources'], dir).output;

    expect(output).toContain('sources.ubml.yaml');
    expect(output).not.toMatch(/(\*|<domain>)\.sources\.ubml\.yaml/);
  });

  it.each([[['schema']], [['schema', '--workflow']], [['help', 'concepts']], [['help', 'vscode']]])('ubml %s shows no file pattern but the workspace one with a prefix', (args) => {
    expect(ubml(args, dir).output).not.toMatch(/\*\.(?!workspace\.)[a-z]+\.ubml\.yaml/);
  });
});
