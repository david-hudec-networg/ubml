/**
 * `about` on an insight may name a glossary term.
 *
 * A claim about how people use a word is about the word and about the element
 * each group means by it. A term has an id of its own, so the claim points at it
 * the way it points at an actor or an entity, and a term nobody defined is a
 * dangling reference like any other.
 */

import { describe, it, expect } from 'vitest';
import { SCHEMA_VERSION } from '../../src/constants.js';
import { typeSchemas } from '../../src/generated/bundled.js';
import { parse, validate, createValidator } from '../../src/index.js';

function document(filename: string, body: string[]) {
  const parsed = parse([`ubml: "${SCHEMA_VERSION}"`, ...body, ''].join('\n'), filename);
  expect(parsed.ok).toBe(true);
  return parsed.document!;
}

const glossary = () =>
  document('glossary.ubml.yaml', [
    'terms:',
    '  TM00001:',
    '    term: Site',
    '    definition: A place the business delivers to or keeps goods in.',
  ]);

const entities = () =>
  document('entities.ubml.yaml', ['entities:', '  EN00001:', '    name: Delivery address']);

const insights = (about: string) =>
  document('insights.ubml.yaml', [
    'insights:',
    '  IN00001:',
    "    text: Planners say 'site' for a delivery address, the warehouse says it for a depot.",
    `    about: ${about}`,
  ]);

describe('an insight about a glossary term', () => {
  it('names the term beside the element the claim means', async () => {
    const result = await validate([glossary(), entities(), insights('[TM00001, EN00001]')]);

    expect(result.errors).toHaveLength(0);
    expect(result.valid).toBe(true);
  });

  it('counts as a reference to the term, so the term is not reported as unused', async () => {
    const result = await validate([glossary(), entities(), insights('[TM00001, EN00001]')]);
    const unused = result.warnings.filter((w) => w.code === 'ubml/unused-id').map((w) => w.message);

    expect(unused.join('\n')).not.toContain('TM00001');
    expect(unused.join('\n')).not.toContain('EN00001');
  });

  it('is accepted by the schema alone, which does not look for the term', async () => {
    const result = (await createValidator()).validateDocument(insights('[TM00001]'));

    expect(result.errors).toHaveLength(0);
    expect(result.valid).toBe(true);
  });

  it('is an error when no glossary defines the term, suggesting the one that is close', async () => {
    const result = await validate([glossary(), insights('[TM00099]')]);

    expect(result.valid).toBe(false);
    expect(result.errors.map((e) => e.code)).toEqual(['ubml/undefined-reference']);
    expect(result.errors[0].message).toContain('TM00099');
    expect(result.errors[0].message).toContain('TM00001');
  });

  it('is an error with no glossary at all', async () => {
    const result = await validate([insights('[TM00001]')]);

    expect(result.valid).toBe(false);
    expect(result.errors.map((e) => e.code)).toEqual(['ubml/undefined-reference']);
    expect(result.errors[0].message).toContain('TM00001');
  });

  it.each(['TM00099', 'EN00099', 'AC00099', 'PR00099'])(
    'is reported the way a dangling %s is: as an undefined reference',
    async (id) => {
      const result = await validate([insights(`[${id}]`)]);

      expect(result.errors.map((e) => e.code)).toEqual(['ubml/undefined-reference']);
      expect(result.errors[0].message).toContain(`"${id}"`);
    },
  );

  it.each(['SR00001', 'IN00002', 'TM1', 'Site'])('still refuses %s, which is not something a claim is about', async (id) => {
    const result = (await createValidator()).validateDocument(insights(`[${id}]`));

    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.path?.includes('/about/0'))).toBe(true);
  });

  it('is described where the other kinds of reference are', () => {
    const defs = (typeSchemas as Record<string, { $defs: Record<string, { properties: Record<string, Record<string, unknown>> }> }>)
      .knowledge.$defs;
    const about = defs.Insight.properties.about;

    expect(about.description).toContain('actors, entities, processes, or glossary terms');
    expect(about.description).toContain('Name a glossary term when the claim is about how people use a word');
    expect(about.description).toContain('together with the element they actually mean by it');
  });
});
