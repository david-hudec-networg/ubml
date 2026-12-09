/**
 * How many files each kind of document is held in.
 *
 * The validator keeps the rule in DOCUMENT_MULTIPLICITY, and the descriptions of
 * the document schemas say it to a reader of `ubml schema <type>` and
 * `ubml help <type>`. A change to one has to reach the other, and what a
 * description says the validator keeps has to be something it does keep.
 */

import { describe, it, expect } from 'vitest';
import { documentSchemas } from '../../src/generated/bundled.js';
import { parse } from '../../src/parser.js';
import { createDocument } from '../../src/schema/index.js';
import {
  DOCUMENT_MULTIPLICITY,
  validateDocuments,
  validateWorkspaceStructure,
} from '../../src/semantic-validator.js';
import { DOCUMENT_TYPES, type DocumentType } from '../../src/metadata.js';
import { fileNamesFor } from '../../src/cli/commands/init.js';

const described = (type: string) =>
  ((documentSchemas as unknown as Record<string, { description: string }>)[type].description as string).replace(/\s+/g, ' ');

function docs(...files: [string, string][]) {
  return files.map(([name, body]) => {
    const result = parse(`ubml: "1.4"\n${body}`, name);
    if (!result.document) throw new Error('fixture did not parse: ' + name);
    return result.document;
  });
}

const ACTOR = (id: string) => `actors:\n  ${id}:\n    name: Clerk\n    type: role\n    kind: human\n`;
const ENTITY = (id: string) => `entities:\n  ${id}:\n    name: Order\n`;
const INSIGHT = (id: string) => `insights:\n  ${id}:\n    text: Orders wait for approval.\n`;
const SOURCE = (id: string) => `sources:\n  ${id}:\n    name: Kickoff interview\n`;
const STRATEGY = 'valueStreams:\n  VS00001:\n    name: Deliver orders\n';
const GLOSSARY = 'terms:\n  TM00001:\n    term: Site\n    definition: A place.\n';

/** A kind of document held as a catalog, the body of a file that defines one id of it, and the prefix of its ids. */
const CATALOGS: [string, (id: string) => string, string][] = [
  ['actors', ACTOR, 'AC'],
  ['entities', ENTITY, 'EN'],
  ['insights', INSIGHT, 'IN'],
  ['sources', SOURCE, 'SR'],
];

describe('what the descriptions say about how many files', () => {
  it.each([
    ['glossary', 'singleton', 'One glossary per workspace'],
    ['strategy', 'singleton', 'One strategy per workspace'],
    ['actors', 'catalog', 'Actors are a shared catalog: one set for the whole workspace'],
    ['entities', 'catalog', 'Entities are a shared catalog: one information model for the whole workspace'],
    ['insights', 'catalog', 'Insights are a shared catalog: one body of knowledge for the whole workspace'],
    ['metrics', 'catalog', 'Metrics are a shared catalog: one set of definitions for the whole workspace'],
    ['process', 'multiple', 'One process per file'],
    ['sources', 'multiple', 'Sources are one catalog for the whole workspace'],
  ] as [DocumentType, string, string][])('%s is %s in the validator, and the description says so', (type, multiplicity, sentence) => {
    expect(DOCUMENT_MULTIPLICITY[type]).toBe(multiplicity);
    expect(described(type)).toContain(sentence);
  });

  it('gives each further process a file of its own', () => {
    expect(described('process')).toContain('each further process gets a file of its own, named for it');
  });

  it.each(['actors', 'entities', 'metrics'])('%s is split by business domain once its file outgrows a reading', (type) => {
    expect(described(type)).toContain('until it grows too big to read in one go');
    expect(described(type)).toContain('split into several files by business domain, never by');
  });

  it.each(['actors', 'entities', 'metrics'])('%s keeps its ids unique across the files it is split into', (type) => {
    expect(described(type)).toContain('ids stay unique across the workspace, whichever file holds them');
  });

  it.each(['sources', 'insights'])('%s stay in one file and carry topic tags instead of a filename prefix', (type) => {
    expect(described(type)).toContain('held in one file however large it grows');
    expect(described(type)).toContain('topic tags instead of a filename prefix');
  });

  it('names the template `ubml schema <type> --template` prints for its type, as `ubml add` names the file', () => {
    expect(createDocument('process').name).toBe('process');
  });

  it.each(DOCUMENT_TYPES.filter((type) => type !== 'workspace'))('%s gives the file named for its type as its default and its example, as `ubml init` names the files it writes', (type) => {
    const cli = (documentSchemas as unknown as Record<string, { 'x-ubml-cli': { defaultFilename: string; exampleFilename: string } }>)[type]['x-ubml-cli'];

    expect(cli.defaultFilename).toBe(type);
    expect(cli.exampleFilename).toBe(`${type}.ubml.yaml`);
  });

  it.each(DOCUMENT_TYPES.filter((type) => type !== 'workspace'))('%s names its files as `ubml schema` and `ubml help` print them', (type) => {
    expect(described(type)).toContain(`FILE NAMING: ${fileNamesFor(type)}`);
  });
});

describe('what the validator does with the files', () => {
  it.each([
    ['glossary', GLOSSARY],
    ['strategy', STRATEGY],
  ])('warns about a second %s file, as the description says', (type, body) => {
    const result = validateWorkspaceStructure(docs([`one.${type}.ubml.yaml`, body], [`two.${type}.ubml.yaml`, body]));

    const warning = result.warnings.find((w) => w.code === 'ubml/multiple-singleton');
    expect(warning?.message).toContain(type);
  });

  it.each(CATALOGS)('takes a %s catalog split into files without a word, while ids differ', (type, body, prefix) => {
    const files = docs(
      [`sales.${type}.ubml.yaml`, body(`${prefix}00001`)],
      [`operations.${type}.ubml.yaml`, body(`${prefix}00002`)],
    );

    expect(validateWorkspaceStructure(files).warnings.map((w) => w.code)).not.toContain('ubml/multiple-singleton');
    expect(validateDocuments(files).errors).toEqual([]);
  });

  it.each(CATALOGS)('refuses an id that two %s files both define', (type, body, prefix) => {
    const id = `${prefix}00001`;
    const result = validateDocuments(docs([`sales.${type}.ubml.yaml`, body(id)], [`operations.${type}.ubml.yaml`, body(id)]));

    expect(result.errors.map((e) => e.code)).toEqual(['ubml/duplicate-id']);
    expect(result.errors[0].message).toContain(id);
  });
});
