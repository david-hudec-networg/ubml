/**
 * How alike two texts are in their wording, and which of many are likeliest.
 *
 * Accent-free lower case, each word's character trigrams padded with a space
 * either side, TF-IDF weights scaled to length 1, cosine. Every step is fixed, so
 * the same texts always give the same scores, and an inverted index visits only
 * the texts that share a trigram, which keeps thousands of texts quick.
 *
 * @module ubml/utils/similarity
 */

/** Accent-free lower case: NFD, combining marks dropped, anything not a letter or digit a space. */
export function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/** Character trigrams of each word padded with a space either side, and how often each occurs. */
export function trigrams(text: string): Map<string, number> {
  const counts = new Map<string, number>();
  for (const word of normalize(text).split(' ').filter(Boolean)) {
    const chars = Array.from(` ${word} `);
    for (let i = 0; i + 3 <= chars.length; i++) {
      const gram = chars[i] + chars[i + 1] + chars[i + 2];
      counts.set(gram, (counts.get(gram) ?? 0) + 1);
    }
  }
  return counts;
}

export interface Index {
  /** Each text's trigram weights: TF-IDF, scaled to length 1. */
  vectors: Map<string, number>[];
  /** For each trigram, the texts holding it and its weight in each. */
  postings: Map<string, { docs: number[]; weights: number[] }>;
}

/** idf = ln((1 + N) / (1 + df)) + 1, over all the texts, empty ones included. */
export function buildIndex(texts: string[]): Index {
  const counts = texts.map(trigrams);
  const df = new Map<string, number>();
  for (const grams of counts) for (const gram of grams.keys()) df.set(gram, (df.get(gram) ?? 0) + 1);

  const postings: Index['postings'] = new Map();
  const vectors = counts.map((grams, doc) => {
    const vector = new Map<string, number>();
    for (const [gram, tf] of grams) {
      vector.set(gram, tf * (Math.log((1 + texts.length) / (1 + (df.get(gram) as number))) + 1));
    }
    const length = Math.sqrt([...vector.values()].reduce((sum, w) => sum + w * w, 0));
    for (const [gram, weight] of vector) {
      vector.set(gram, weight / length);
      const posting = postings.get(gram) ?? { docs: [], weights: [] };
      posting.docs.push(doc);
      posting.weights.push(weight / length);
      postings.set(gram, posting);
    }
    return vector;
  });
  return { vectors, postings };
}

/**
 * The texts most like `target` by cosine, best first, ties to the earlier text.
 * Only texts sharing a trigram with it are visited, which keeps a big workspace quick.
 */
export function rank(
  { vectors, postings }: Index,
  target: number,
  keep: (doc: number) => boolean,
  min: number,
): Array<{ doc: number; score: number }> {
  const dot = new Float64Array(vectors.length);
  const touched: number[] = [];
  for (const [gram, weight] of vectors[target]) {
    const { docs, weights } = postings.get(gram) as { docs: number[]; weights: number[] };
    for (let i = 0; i < docs.length; i++) {
      if (docs[i] === target) continue;
      if (dot[docs[i]] === 0) touched.push(docs[i]);
      dot[docs[i]] += weight * weights[i];
    }
  }
  return touched
    .filter((doc) => dot[doc] >= min && keep(doc))
    .map((doc) => ({ doc, score: Math.min(1, dot[doc]) }))
    .sort((a, b) => b.score - a.score || a.doc - b.doc);
}
