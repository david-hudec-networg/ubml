/**
 * The examples in the schemas' descriptions: an editor shows them on hover as
 * the way to write a section or an element, so each must be a document
 * validation accepts.
 *
 * Checked: the example of every section of every document type, and each
 * example in a type's description that is written as a whole section or as an
 * element keyed by its id.
 */

import { describe, it, expect, beforeAll } from 'vitest';
import { SCHEMA_VERSION } from '../../src/constants.js';
import { documentSchemas, typeSchemas } from '../../src/generated/bundled.js';
import { parse } from '../../src/parser.js';
import { createValidator } from '../../src/validator.js';

interface Schema {
  description?: string;
  properties?: Record<string, Schema>;
  patternProperties?: Record<string, Schema>;
  $ref?: string;
  $defs?: Record<string, Schema>;
}

interface Example {
  where: string;
  type: string;
  yaml: string;
}

/** The block under each example heading of a description, unindented. */
function exampleBlocks(description = ''): string[] {
  const lines = description.split('\n');
  return lines.flatMap((line, at) => {
    if (!/^[ \t]*(EXAMPLES?|Examples?)( - [^:]*)?:[ \t]*$/.test(line)) return [];
    const depth = line.search(/\S/);
    const block: string[] = [];
    for (const next of lines.slice(at + 1)) {
      if (next.trim() && next.search(/\S/) <= depth) break;
      block.push(next);
    }
    const indent = Math.min(...block.filter((l) => l.trim()).map((l) => l.search(/\S/)));
    return Number.isFinite(indent) ? [block.map((l) => l.slice(indent)).join('\n').trim()] : [];
  });
}

/** The block as the section it shows: the section itself, or one element of it keyed by id. */
function asSection(section: string, block: string): string | undefined {
  if (block.startsWith(`${section}:`)) return block;
  if (/^[A-Z]+\d{5,}:/.test(block)) return `${section}:\n${block.replace(/^/gm, '  ')}`;
  return undefined;
}

function schemaExamples(): Example[] {
  const holders = new Map<string, { type: string; section: string }>();
  const examples: Example[] = [];
  for (const [type, schema] of Object.entries(documentSchemas) as [string, Schema][]) {
    for (const [section, property] of Object.entries(schema.properties ?? {})) {
      const ref = Object.values(property.patternProperties ?? {})[0]?.$ref;
      if (ref) holders.set(ref.replace(/^(\.\.\/)+/, ''), { type, section });
      for (const block of exampleBlocks(property.description)) {
        const yaml = asSection(section, block);
        if (yaml) examples.push({ where: `${type}.${section}`, type, yaml });
      }
    }
  }
  for (const [name, schema] of Object.entries(typeSchemas) as [string, Schema][]) {
    for (const [def, definition] of Object.entries(schema.$defs ?? {})) {
      const holder = holders.get(`types/${name}.types.yaml#/$defs/${def}`);
      if (!holder) continue;
      for (const block of exampleBlocks(definition.description)) {
        const yaml = asSection(holder.section, block);
        if (yaml) examples.push({ where: `${name} ${def}`, type: holder.type, yaml });
      }
    }
  }
  return examples;
}

const examples = schemaExamples();
let validator: Awaited<ReturnType<typeof createValidator>>;

beforeAll(async () => {
  validator = await createValidator();
});

describe('Schema examples', () => {
  it('finds the examples of the sections and of the types they hold', () => {
    expect(examples.map((e) => e.where)).toEqual(
      expect.arrayContaining(['actors.actors', 'metrics.roiAnalyses', 'strategy.products', 'metrics ROI', 'hypothesis HypothesisTree']),
    );
  });

  it.each(examples.map((e) => [e.where, e] as const))('%s is valid', async (_where, example) => {
    const parsed = parse(`ubml: "${SCHEMA_VERSION}"\n${example.yaml}\n`, `${example.type}.ubml.yaml`);
    expect(parsed.ok).toBe(true);

    const result = await validator.validateDocument(parsed.document!);

    expect(result.errors.map((e) => `${e.path ?? ''} ${e.message}`)).toEqual([]);
  });
});
