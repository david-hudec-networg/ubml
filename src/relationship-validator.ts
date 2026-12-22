/**
 * Open relationship check (browser-safe).
 *
 * How many of one entity relate to how many of another is a fact about the
 * business that is often learned after the relationship itself. A relationship
 * without a `type` says the two are connected and the cardinality is not known
 * yet, so it is reported until the type is set. It is a warning: the open
 * question belongs in the model, not in a description.
 */

import type { UBMLDocument } from './parser.js';
import type { ReferenceWarning } from './semantic-validator.js';
import { isBody } from './usecase-validator.js';

/** Warn about every entity relationship that has no `type`. */
export function validateRelationshipTypes(documents: UBMLDocument[]): ReferenceWarning[] {
  const warnings: ReferenceWarning[] = [];

  for (const document of documents) {
    const entities = isBody(document.content) ? document.content.entities : undefined;
    if (!isBody(entities)) continue;

    for (const [entityId, entity] of Object.entries(entities)) {
      if (!isBody(entity) || !isBody(entity.relationships)) continue;

      for (const [name, relationship] of Object.entries(entity.relationships)) {
        // An empty `type:` is null, which the schema already reports.
        if (!isBody(relationship) || 'type' in relationship) continue;

        const segments = ['entities', entityId, 'relationships', name];
        const location = document.getSourceLocation(`/${segments.join('/')}`);
        warnings.push({
          message:
            `Relationship "${name}" from "${entityId}" to "${String(relationship.target)}" has no type - ` +
            `find out how many of one relate to how many of the other, or remove the relationship`,
          filepath: document.meta.filename || 'unknown',
          path: segments.join('.'),
          code: 'ubml/relationship-type-open',
          ...(location && { line: location.line, column: location.column }),
        });
      }
    }
  }

  return warnings;
}
