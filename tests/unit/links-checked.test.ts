/**
 * `linksChecked` on a source.
 *
 * A source says when its insights were last compared with those of the sources
 * gained before it.
 * It is optional, because a workspace written before the field existed has
 * checked nothing, and it is a date like the source's own `date`.
 */

import { describe, it, expect } from 'vitest';
import { SCHEMA_VERSION } from '../../src/constants.js';
import { typeSchemas } from '../../src/generated/bundled.js';
import { parse, createValidator } from '../../src/index.js';

const sources = (body: string) =>
  `ubml: "${SCHEMA_VERSION}"\nsources:\n  SR00001:\n    name: Kickoff workshop\n${body}`;

async function validate(yaml: string) {
  const parsed = parse(yaml, 'sources.ubml.yaml');
  expect(parsed.ok).toBe(true);
  return (await createValidator()).validateDocument(parsed.document!);
}

describe('linksChecked', () => {
  it('validates on a source that carries it', async () => {
    const result = await validate(sources('    date: "2026-01-15"\n    linksChecked: "2026-02-01"\n'));

    expect(result.errors).toHaveLength(0);
    expect(result.valid).toBe(true);
  });

  it('validates written without quotes, as YAML reads a plain date', async () => {
    const result = await validate(sources('    linksChecked: 2026-02-01\n'));

    expect(result.errors).toHaveLength(0);
    expect(result.valid).toBe(true);
  });

  it('is optional: absent means not checked yet', async () => {
    const result = await validate(sources('    type: workshop\n'));

    expect(result.errors).toHaveLength(0);
    expect(result.valid).toBe(true);
  });

  it.each(['yesterday', '2026-13-01', '01/02/2026'])('rejects %s, which is not a date', async (value) => {
    const result = await validate(sources(`    linksChecked: "${value}"\n`));

    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.path?.includes('linksChecked'))).toBe(true);
  });

  it('is described where the other source fields are', () => {
    const defs = (typeSchemas as Record<string, { $defs: Record<string, { properties: Record<string, Record<string, unknown>> }> }>)
      .knowledge.$defs;
    const field = defs.Source.properties.linksChecked;

    expect(field.format).toBe(defs.Source.properties.date.format);
    expect(field.description).toContain('ubml related <SR> --done');
    expect(field.description).toContain('Absent means not checked yet.');
    expect(field.description).toContain('checked against the insights of every source gained before it');
  });
});
