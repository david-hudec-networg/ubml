/**
 * A relationship whose cardinality is not known yet.
 *
 * It holds a target and no `type`. The validator accepts it and warns until
 * the type is set, so the open question stays in the model.
 */

import { describe, it, expect } from 'vitest';
import { SCHEMA_VERSION } from '../../src/constants.js';
import { parse, validate } from '../../src/index.js';

const CODE = 'ubml/relationship-type-open';

const entities = (relationship: string) => `
ubml: "${SCHEMA_VERSION}"
name: "Entities"
entities:
  EN00001:
    name: "Order"
    relationships:
      site: ${relationship}
  EN00002:
    name: "Site"
`;

const check = async (yaml: string) => {
  const result = await validate([parse(yaml, 'test.entities.ubml.yaml').document!]);
  return { errors: result.errors, open: result.warnings.filter((warning) => warning.code === CODE) };
};

describe('a relationship without a type', () => {
  it('is valid, and reported where it is written', async () => {
    const { errors, open } = await check(entities('{ target: EN00002 }'));
    expect(errors).toEqual([]);
    expect(open).toHaveLength(1);
    expect(open[0].message).toContain('"site" from "EN00001" to "EN00002"');
    expect(open[0].path).toBe('entities.EN00001.relationships.site');
    expect(open[0].line).toBe(8);
  });

  it('is not reported once the type is set', async () => {
    const { errors, open } = await check(entities('{ target: EN00002, type: many-to-one }'));
    expect(errors).toEqual([]);
    expect(open).toEqual([]);
  });
});

describe('a relationship the schema still refuses', () => {
  it.each([
    ['no target', '{ type: many-to-one }'],
    ['an empty type', '{ target: EN00002, type: }'],
    ['a type that is no cardinality', '{ target: EN00002, type: open }'],
  ])('%s', async (_what, relationship) => {
    const { errors } = await check(entities(relationship));
    expect(errors.length).toBeGreaterThan(0);
  });
});
