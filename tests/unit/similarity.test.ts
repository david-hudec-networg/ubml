/**
 * The wording comparison behind `ubml related`: accent-free lower case, padded
 * character trigrams, TF-IDF weights of length 1, cosine. Every step is pinned,
 * because a candidate list nobody can predict is one nobody trusts.
 */

import { describe, it, expect } from 'vitest';
import { buildIndex, normalize, rank, trigrams } from '../../src/utils/similarity.js';

const everything = (): boolean => true;

describe('normalize', () => {
  it('drops accents, precomposed or not, and keeps the letters', () => {
    expect(normalize('Příliš žluťoučký kůň úpěl ďábelské ódy')).toBe('prilis zlutoucky kun upel dabelske ody');
    expect(normalize('café')).toBe(normalize('café'));
  });

  it('lower-cases and turns anything that is not a letter or digit into a space', () => {
    expect(normalize('Pay-by-Invoice (EU/US), Q3: 2025!')).toBe('pay by invoice eu us q3 2025');
    expect(normalize('Привет, мир')).toBe('привет мир');
  });
});

describe('trigrams', () => {
  it('pads each word with a space either side and never reaches across two words', () => {
    expect([...trigrams('cat').keys()]).toEqual([' ca', 'cat', 'at ']);
    expect([...trigrams('a to').keys()]).toEqual([' a ', ' to', 'to ']);
  });

  it('counts a trigram for every time it occurs', () => {
    expect(trigrams('aaaa').get('aaa')).toBe(2);
  });
});

describe('ranking', () => {
  it('weights by count and idf = ln((1 + N) / (1 + df)) + 1, scaled to length 1', () => {
    // 'abc' and 'abd' share ' ab': df 2 there, 1 for every other trigram.
    const { vectors } = buildIndex(['abc', 'abd', '']);
    const shared = Math.log(4 / 3) + 1;
    const own = Math.log(4 / 2) + 1;
    const length = Math.sqrt(shared ** 2 + 2 * own ** 2);

    expect(vectors[0].get(' ab')).toBeCloseTo(shared / length, 12);
    expect(vectors[0].get('abc')).toBeCloseTo(own / length, 12);
    expect(vectors[2].size).toBe(0);
  });

  it('weights a repeated trigram by how often it occurs', () => {
    const [vector] = buildIndex(['aaaa', 'zz']).vectors;

    expect((vector.get('aaa') as number) / (vector.get(' aa') as number)).toBeCloseTo(2, 12);
  });

  it('scores two texts by the product of the weights of what they share', () => {
    const [only] = rank(buildIndex(['abc', 'abd', '']), 0, everything, 0);
    const [shared, own] = [Math.log(4 / 3) + 1, Math.log(4 / 2) + 1];

    expect(only.doc).toBe(1);
    expect(only.score).toBeCloseTo(shared ** 2 / (shared ** 2 + 2 * own ** 2), 12);
  });

  it('puts the closer wording first, never offers the text itself, and honours keep and min', () => {
    const index = buildIndex([
      'invoices wait for the account manager',
      'the account manager signs off invoices',
      'pick lists are printed at six',
      'account manager',
      'invoices wait for the account manager',
    ]);
    const ranked = rank(index, 0, everything, 0);

    expect(ranked.map((r) => r.doc)).toEqual([4, 1, 3]);
    expect(ranked[0].score).toBeCloseTo(1, 12);
    expect(rank(index, 0, (doc) => doc !== 1, 0).map((r) => r.doc)).toEqual([4, 3]);
    expect(rank(index, 0, everything, ranked[1].score).map((r) => r.doc)).toEqual([4, 1]);
    expect(rank(index, 2, everything, 0.35)).toEqual([]);
  });

  it('keeps 5,000 insights quick, which a pairwise scan of them does not', () => {
    let seed = 7;
    const random = (): number => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
    const words = Array.from({ length: 900 }, (_, i) => `w${(i * 7919).toString(36)}${i % 13}`);
    const texts = Array.from({ length: 5000 }, () =>
      Array.from({ length: 12 + Math.floor(random() * 12) }, () => words[Math.floor(random() ** 2.2 * words.length)]).join(' '));

    const started = Date.now();
    const index = buildIndex(texts);
    for (let doc = 0; doc < 500; doc++) rank(index, doc, everything, 0.35);

    expect(Date.now() - started).toBeLessThan(8000);
  });
});
