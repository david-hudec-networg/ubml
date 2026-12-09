/**
 * How ubml add writes a name into a new document.
 */

import { describe, it, expect } from 'vitest';
import { formatDisplayName } from '../../src/cli/commands/add/items.js';

describe('formatDisplayName', () => {
  it('capitalises each word of an accented name, however its letters are composed', () => {
    expect(formatDisplayName('příjem-objednávky')).toBe('Příjem Objednávky');
    expect(formatDisplayName('příjem objednávky'.normalize('NFD')).normalize('NFC')).toBe('Příjem Objednávky');
  });
});
