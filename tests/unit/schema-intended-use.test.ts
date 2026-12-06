/**
 * Intended uses the schema descriptions state.
 *
 * Each of these was written in the docs and nowhere a reader of the schema looks:
 * not in `ubml schema <type>`, `ubml help <type>`, or an editor's hover. Where the
 * description now carries it, a test pins the statement, so a rewrite of the text
 * cannot drop it without a test saying so.
 */

import { describe, it, expect } from 'vitest';
import { documentSchemas } from '../../src/generated/bundled.js';

/** A description on one line, so a phrase is found wherever the schema wraps it. */
const flat = (text: string) => text.replace(/\s+/g, ' ').trim();

const documentDescription = (type: string) =>
  flat((documentSchemas as unknown as Record<string, { description: string }>)[type].description);

describe('the workspace description says what a workspace models', () => {
  it('one organization, or one business area of it', () => {
    expect(documentDescription('workspace')).toContain('A workspace models one organization, or one business area of it');
  });

  it('a self-contained unit: what is needed to understand it is inside it or referenced from it', () => {
    expect(documentDescription('workspace')).toContain(
      'It is a self-contained unit: everything needed to understand the business area is inside it or explicitly referenced from it.',
    );
  });

  it('no longer says a workspace is a business domain or an initiative', () => {
    expect(documentDescription('workspace')).not.toContain('business domain or initiative');
  });
});
