/**
 * `descriptionLines`: a schema description as the lines to print.
 *
 * A description is written as a block of text with paragraphs, lists and an
 * example in it. The CLI prints it whole, so the lines come out as written,
 * indented to sit under what they describe, with nothing the YAML left behind:
 * the trailing newline of a block scalar, spaces at the end of a line.
 */

import { describe, it, expect } from 'vitest';
import { descriptionLines } from '../../src/cli/formatters/text.js';

describe('descriptionLines', () => {
  it('gives each line of the description, indented', () => {
    expect(descriptionLines('First line.\nSecond line.', '    ')).toEqual(['    First line.', '    Second line.']);
  });

  it('drops the newline a block scalar ends with', () => {
    expect(descriptionLines('One sentence.\n', '  ')).toEqual(['  One sentence.']);
    expect(descriptionLines('One sentence.\n\n\n', '  ')).toEqual(['  One sentence.']);
  });

  it('keeps a blank line empty, so no line is indentation alone', () => {
    const lines = descriptionLines('A paragraph.\n\nAnother paragraph.\n', '      ');

    expect(lines).toEqual(['      A paragraph.', '', '      Another paragraph.']);
  });

  it('drops the spaces a line ends in, and a line that holds only spaces is blank', () => {
    expect(descriptionLines('Ends in spaces   \n   \nNext.', '  ')).toEqual(['  Ends in spaces', '', '  Next.']);
  });

  it('keeps the indentation a line has within the description, as an example is laid out', () => {
    const lines = descriptionLines('Example:\n  about: [TM00004, EN00002]\n    nested', '    ');

    expect(lines).toEqual(['    Example:', '      about: [TM00004, EN00002]', '        nested']);
  });

  it('drops blank lines before the first line but not that line\'s own indentation', () => {
    expect(descriptionLines('\n\n  Indented start.', '')).toEqual(['  Indented start.']);
  });

  it('reads a Windows line ending as a line ending', () => {
    expect(descriptionLines('One.\r\nTwo.\r\n', '  ')).toEqual(['  One.', '  Two.']);
  });

  it('indents by nothing when no indentation is given', () => {
    expect(descriptionLines('Plain.\n\nText.')).toEqual(['Plain.', '', 'Text.']);
  });

  it.each(['', '\n', '   \n  \n'])('gives no lines for %j', (description) => {
    expect(descriptionLines(description, '  ')).toEqual([]);
  });
});
