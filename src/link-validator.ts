/**
 * Link scope check (browser-safe).
 *
 * A link joins two steps of one process. Each process stands on its own, so
 * other processes can call it and it can be changed, moved or reused without
 * breaking them; a link into the middle of another process would make that
 * process's inner steps something the first depends on. One process reaches
 * another through a step's `calls` (DD-005), so a link between steps of two
 * processes is reported. It is a warning, so that a workspace written while
 * the validator let it pass keeps passing (DD-002).
 */

import type { UBMLDocument } from './parser.js';
import type { ReferenceWarning } from './semantic-validator.js';
import { collectProcesses, isBody } from './usecase-validator.js';

/**
 * Warn about every link whose two steps belong to different processes,
 * whether the link is written in a process or in a links document.
 */
export function validateLinkScope(documents: UBMLDocument[]): ReferenceWarning[] {
  const found = documents.map((document) => ({ document, processes: collectProcesses(document.content) }));

  // The process each step belongs to, across the workspace. A step id defined
  // twice is reported as a duplicate elsewhere; its first definition counts here.
  const owner = new Map<string, string>();
  for (const { processes } of found) {
    for (const process of processes) {
      for (const stepId of process.steps.keys()) {
        if (!owner.has(stepId)) owner.set(stepId, process.id);
      }
    }
  }

  const warnings: ReferenceWarning[] = [];

  /** Check the `links` held at `holder`, a path of segments from the document root. */
  const check = (document: UBMLDocument, holder: string[], links: unknown): void => {
    if (!Array.isArray(links)) return;
    links.forEach((link, index) => {
      if (!isBody(link) || typeof link.from !== 'string' || typeof link.to !== 'string') return;

      // A step defined nowhere is already reported as an undefined reference.
      const from = owner.get(link.from);
      const to = owner.get(link.to);
      if (from === undefined || to === undefined || from === to) return;

      const location = document.getSourceLocation(`/${[...holder, 'links', String(index)].join('/')}`);
      warnings.push({
        message:
          `Link from "${link.from}" (process "${from}") to "${link.to}" (process "${to}") crosses ` +
          `processes - a link joins two steps of one process; one process hands work to another ` +
          `through a step's calls (DD-005)`,
        filepath: document.meta.filename || 'unknown',
        path: `${[...holder, 'links'].join('.')}[${index}]`,
        code: 'ubml/link-crosses-process',
        ...(location && { line: location.line, column: location.column }),
      });
    });
  };

  for (const { document, processes } of found) {
    if (isBody(document.content)) check(document, [], document.content.links);
    for (const process of processes) check(document, process.at, process.body.links);
  }

  return warnings;
}
