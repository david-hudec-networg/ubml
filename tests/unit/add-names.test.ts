/**
 * How ubml add writes a name into a new document.
 */

import { describe, it, expect } from 'vitest';
import { formatDisplayName } from '../../src/cli/commands/add/items.js';
import { createCommentedTemplate } from '../../src/cli/commands/add/templates.js';
import { parse } from '../../src/index.js';

describe('formatDisplayName', () => {
  it('capitalises each word of an accented name, however its letters are composed', () => {
    expect(formatDisplayName('příjem-objednávky')).toBe('Příjem Objednávky');
    expect(formatDisplayName('příjem objednávky'.normalize('NFD')).normalize('NFC')).toBe('Příjem Objednávky');
  });
});

describe('createCommentedTemplate', () => {
  it('writes a name with a line break on one line of the header comment, so the file parses', () => {
    const yaml = createCommentedTemplate('actors', 'billing\r\nteam', () => 1000);

    expect(yaml).toContain('# Billing Team\n');
    expect(parse(yaml, 'billing-team.actors.ubml.yaml').errors).toEqual([]);
  });
});
