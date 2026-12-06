/**
 * What the glossary schema says the glossary is for.
 *
 * The rules are written in descriptions, where `ubml schema glossary`,
 * `ubml help glossary` and an editor's hover read them. Almost none of them can
 * be validated, so what keeps a rewrite from dropping one is that each is pinned
 * here, and that the examples they carry are checked to be UBML the validator
 * accepts.
 */

import { describe, it, expect } from 'vitest';
import { SCHEMA_VERSION } from '../../src/constants.js';
import { documentSchemas, typeSchemas } from '../../src/generated/bundled.js';
import { parse, createValidator } from '../../src/index.js';
import { validateWorkspaceStructure } from '../../src/semantic-validator.js';

type Schema = {
  description: string;
  properties?: Record<string, Schema>;
};

const glossary = documentSchemas.glossary as unknown as Schema;
const terms = glossary.properties!.terms;
const term = (typeSchemas.knowledge as unknown as { $defs: { Term: Schema } }).$defs.Term.properties!;

/** A description on one line, so a phrase is found wherever the schema wraps it. */
const flat = (text: string) => text.replace(/\s+/g, ' ').trim();

/** The indented block under the first line of `description` that matches `after`, out of its indentation. */
function exampleAfter(description: string, after: RegExp): string[] {
  const lines = description.split('\n');
  const start = lines.findIndex((line) => after.test(line));
  expect(start, `no line of the description matches ${after}`).toBeGreaterThan(-1);

  const block: string[] = [];
  for (const line of lines.slice(start + 1)) {
    if (!line.startsWith('  ')) break;
    block.push(line.slice(2));
  }
  return block;
}

function document(filename: string, lines: string[]) {
  const parsed = parse([`ubml: "${SCHEMA_VERSION}"`, ...lines, ''].join('\n'), filename);
  expect(parsed.ok).toBe(true);
  return parsed.document!;
}

describe('the glossary description says how a glossary is used', () => {
  it.each([
    ['one glossary per workspace', 'One glossary per workspace; `ubml validate` warns about a second one.'],
    [
      'one term for each meaning the model keeps',
      'One term for each meaning the model keeps. Two meanings the model keeps are two terms, even when people use one word for both.',
    ],
    ['the term is the word the model uses', '`term` is the word the model uses, and elements are named with it.'],
    [
      'other words and the preferred word per language',
      'Other words for the same thing are `aliases`; the preferred word in each language is in `translations`.',
    ],
    [
      'a group using a word for a meaning the model does not keep',
      'A group that uses a word for a meaning the model does not keep gets no second term. What it says is an insight about the term and about the element it means.',
    ],
    [
      'conflicting accounts',
      'Accounts that conflict stay in insights, with status `disputed`, until they are settled.',
    ],
  ])('states %s', (_rule, sentence) => {
    expect(flat(glossary.description)).toContain(sentence);
  });

  it('is right that a second glossary is warned about', () => {
    const second = (name: string) => document(name, ['terms:', '  TM00001:', '    term: Site', '    definition: A place.']);
    const result = validateWorkspaceStructure([second('one.glossary.ubml.yaml'), second('two.glossary.ubml.yaml')]);

    const warning = result.warnings.find((w) => w.code === 'ubml/multiple-singleton');
    expect(warning?.message).toContain('glossary');
  });

  it('shows the file names as alternatives, since a workspace holds one glossary', () => {
    expect(flat(glossary.description)).toContain('Examples (a workspace holds one glossary, so these are alternative names):');
  });
});

describe('the fields say what they are for', () => {
  it('terms: one term per kept meaning, and where another group\'s word is recorded', () => {
    const text = flat(terms.description);

    expect(text).toContain('One term for each meaning the model keeps.');
    expect(text).toContain('Two meanings the model keeps are two terms with two different words, each with its own definition');
    expect(text).toContain('A group that uses a word for a meaning the model does not keep gets no second term.');
    expect(text).toContain('Record what it says as an insight about the term and about the element it means by the word');
    expect(text).toContain('Accounts that conflict stay in insights, with status `disputed`, until they are settled.');
  });

  it('term: the word the model uses, which elements are named with', () => {
    expect(term.term.description.split('\n')[0]).toBe('The word the model uses for this meaning.');
    expect(flat(term.term.description)).toContain('Elements of the model are named with it');
  });

  it('definition: the one meaning the model keeps', () => {
    expect(term.definition.description.split('\n')[0]).toBe('Clear, concise definition of the term.');
    expect(flat(term.definition.description)).toContain('It states the one meaning the model keeps for the term.');
  });

  it('aliases: not a word another group uses for something else', () => {
    expect(flat(term.aliases.description)).toContain(
      'A word another group uses for something else is not an alias: record it as an insight about the term.',
    );
  });

  it('category and context mean what they meant before', () => {
    expect(flat(term.category.description)).toBe('Category for grouping terms. Examples: "Process", "Technical", "Business", "Legal"');
    expect(term.context.description).toBe('Where or how this term is used.');
  });
});

describe('the examples in the descriptions are UBML the validator accepts', () => {
  it('the terms example, with its aliases and translations', async () => {
    const block = exampleAfter(terms.description, /^Example:$/);
    const result = (await createValidator()).validateDocument(document('glossary.ubml.yaml', block));

    expect(block.join('\n')).toContain('translations:');
    expect(result.errors).toHaveLength(0);
    expect(result.valid).toBe(true);
  });

  it('the insight about a word and the element another group means by it', async () => {
    const block = exampleAfter(terms.description, /the element it means by the word:$/);
    const result = (await createValidator()).validateDocument(
      document('insights.ubml.yaml', ['insights:', ...block.map((line) => '  ' + line)]),
    );

    expect(block.join('\n')).toContain('about: [TM00004, EN00005]');
    expect(result.errors).toHaveLength(0);
    expect(result.valid).toBe(true);
  });
});
