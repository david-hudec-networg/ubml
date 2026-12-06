/**
 * `translations` on a glossary term.
 *
 * `term` is the word the model uses. A group that works in another language has a
 * word of its own for the same thing, and `translations` records the preferred
 * one per language, keyed by a language code. `aliases` stays the place for other
 * words for the thing, in any language.
 */

import { describe, it, expect } from 'vitest';
import { SCHEMA_VERSION } from '../../src/constants.js';
import { documentSchemas } from '../../src/generated/bundled.js';
import { parse, validate, createValidator } from '../../src/index.js';

const validator = createValidator();

function glossary(translations?: string) {
  const parsed = parse(
    [
      `ubml: "${SCHEMA_VERSION}"`,
      'terms:',
      '  TM00001:',
      '    term: Site',
      '    definition: A place the business delivers to or keeps goods in.',
      ...(translations === undefined ? [] : [`    translations: ${translations}`]),
      '',
    ].join('\n'),
    'glossary.ubml.yaml',
  );
  expect(parsed.ok).toBe(true);
  return parsed.document!;
}

async function check(translations?: string) {
  return (await validator).validateDocument(glossary(translations));
}

describe('translations on a glossary term', () => {
  it('records the preferred word per language', async () => {
    const result = await check('{ de: Standort, fr: Site }');

    expect(result.errors).toHaveLength(0);
    expect(result.valid).toBe(true);
  });

  it('is optional: a term without translations is complete', async () => {
    const result = await check();

    expect(result.errors).toHaveLength(0);
    expect(result.valid).toBe(true);
  });

  it('passes the whole validator as a document of a workspace', async () => {
    const result = await validate([glossary('{ de: Standort }')]);

    expect(result.errors).toHaveLength(0);
    expect(result.valid).toBe(true);
  });

  it.each(['de', 'fr', 'fil', 'pt-BR', 'en-US', 'zh-CN'])('accepts %s as a language code', async (code) => {
    const result = await check(`{ ${code}: Word }`);

    expect(result.errors).toHaveLength(0);
    expect(result.valid).toBe(true);
  });

  it.each(['DE', 'd', 'deu1', 'de_DE', 'de-de', 'de-DEU', 'de-', '-DE', 'english', ''])(
    'refuses %j as a language code, naming it',
    async (code) => {
      const result = await check(`{ ${JSON.stringify(code)}: Word }`);

      expect(result.valid).toBe(false);
      expect(result.errors).toHaveLength(1);
      expect(result.errors[0].path).toBe('/terms/TM00001/translations');
      expect(result.errors[0].ajvError?.params?.additionalProperty).toBe(code);
    },
  );

  it.each([
    ['an empty string', '""'],
    ['a number', '5'],
    ['null', 'null'],
    ['a list', '[Standort]'],
    ['a map', '{ word: Standort }'],
  ])('refuses %s as the word for a language', async (_name, word) => {
    const result = await check(`{ de: ${word} }`);

    expect(result.valid).toBe(false);
    expect(result.errors.length).toBeGreaterThan(0);
    expect(result.errors.every((e) => e.path === '/terms/TM00001/translations/de')).toBe(true);
  });

  it.each(['Standort', '[Standort]'])('refuses %s in place of a map from language to word', async (value) => {
    const result = await check(value);

    expect(result.errors.map((e) => [e.code, e.path])).toEqual([['type', '/terms/TM00001/translations']]);
  });
});

describe('as described in the schema', () => {
  const flat = (text: string) => text.replace(/\s+/g, ' ');

  type Property = { description: string };
  const term = Object.values(
    (
      documentSchemas.glossary as {
        properties: { terms: { patternProperties: Record<string, { properties: Record<string, Property> }> } };
      }
    ).properties.terms.patternProperties,
  )[0].properties;

  it('puts a sentence of its own on the first line, which `ubml add` prints', () => {
    for (const name of ['aliases', 'translations']) {
      expect(term[name].description.split('\n')[0], name).toMatch(/^[A-Z].*\.$/);
    }
    expect(term.translations.description.split('\n')[0]).toBe('The preferred word for this term in each other language.');
  });

  it('tells aliases from translations: any word in any language, or the preferred word per language', () => {
    expect(term.aliases.description).toContain('Other words for the same thing, in any language.');
    expect(flat(term.aliases.description)).toContain('The preferred word in each language goes in `translations`');
    expect(flat(term.translations.description)).toContain('Other words for the thing, in any language, are `aliases`.');
  });

  it('names the key format and shows an example', () => {
    expect(flat(term.translations.description)).toContain('Keyed by language code');
    expect(term.translations.description).toContain('`pt-BR`');
    expect(term.translations.description).toContain('de: "Standort"');
  });
});
