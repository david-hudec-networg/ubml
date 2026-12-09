/**
 * Item Generators for UBML CLI Add Command
 *
 * Generate sample items for different document sections.
 *
 * @module ubml/cli/commands/add/items
 */

import { 
  type DocumentType, 
  type IdPrefix,
  formatId,
} from '../../../metadata.js';
import { TEMPLATE_DATA } from '../../../templates.js';

export interface SectionItem {
  id: string;
  properties: Record<string, unknown>;
  commentedProps?: Record<string, unknown>;
}

/**
 * Format a name for display in comments.
 */
export function formatDisplayName(name: string): string {
  return name
    .replace(/-/g, ' ')
    .replace(/(?<![\p{L}\p{M}\p{N}_])(?<![\p{L}\p{M}\p{N}]['’])\p{L}/gu, (c) => c.toUpperCase());
}

/**
 * Generate sample items for a section based on document type and section.
 */
export function generateSectionItems(
  docType: DocumentType,
  section: typeof TEMPLATE_DATA[DocumentType]['sections'][number],
  name: string,
  startAt: (prefix: IdPrefix) => number
): SectionItem[] {
  const items: SectionItem[] = [];
  const prefix = section.idPrefix;
  
  // Build required properties from schema
  const requiredProps: Record<string, unknown> = {};
  const optionalProps: Record<string, unknown> = {};
  
  for (const prop of section.properties) {
    if (prop.required) {
      if (prop.name === 'name') {
        requiredProps.name = 'TODO: Add name';
      } else if (prop.name === 'id') {
        // id will be set from the key
        requiredProps.id = formatId(prefix as IdPrefix, startAt(prefix as IdPrefix));
      } else if (prop.enumValues && prop.enumValues.length > 0) {
        // Use first enum value as default, or schema default
        requiredProps[prop.name] = prop.default ?? prop.enumValues[0];
      } else if (prop.default !== undefined) {
        requiredProps[prop.name] = prop.default;
      } else if (prop.type === 'ref') {
        // Reference fields get a placeholder of the kind the schema demands -
        // a step link wants ST#####, not AC#####.
        const refPrefix = (prop.refPrefix ?? 'AC') as IdPrefix;
        requiredProps[prop.name] = formatId(refPrefix, startAt(refPrefix));
      } else if (prop.type === 'array') {
        requiredProps[prop.name] = [];
      } else if (prop.type === 'object') {
        requiredProps[prop.name] = {};
      } else {
        requiredProps[prop.name] = 'TODO';
      }
    } else {
      // Collect interesting optional props to show as comments
      if (['description', 'duration', 'unit', 'target', 'baseline'].includes(prop.name)) {
        if (prop.enumValues && prop.enumValues.length > 0) {
          optionalProps[prop.name] = prop.enumValues[0];
        } else if (prop.type === 'string') {
          optionalProps[prop.name] = '...';
        } else if (prop.type === 'number') {
          optionalProps[prop.name] = 0;
        }
      }
    }
  }
  
  // Apply section defaults from schema
  if (section.defaults) {
    Object.assign(requiredProps, section.defaults);
  }
  
  // Handle special cases per document/section type
  switch (docType) {
    case 'process':
      if (section.name === 'processes') {
        return generateProcessItems(section, name, startAt);
      }
      break;
    case 'actors':
      if (section.name === 'actors') {
        return generateActorItems(section, startAt);
      }
      if (section.name === 'skills') {
        return generateSkillItems(section, startAt);
      }
      break;
    case 'hypotheses':
      if (section.name === 'hypothesisTrees') {
        return generateHypothesisTreeItems(section, name, startAt);
      }
      break;
  }
  
  // Default: single item with required props
  items.push({
    id: formatId(prefix as IdPrefix, startAt(prefix as IdPrefix)),
    properties: requiredProps,
    commentedProps: Object.keys(optionalProps).length > 0 ? optionalProps : undefined,
  });
  
  return items;
}

/**
 * Generate process items with proper step structure.
 */
export function generateProcessItems(
  section: typeof TEMPLATE_DATA[DocumentType]['sections'][number],
  name: string,
  startAt: (prefix: IdPrefix) => number
): SectionItem[] {
  const displayName = formatDisplayName(name);
  
  const st = startAt('ST');
  const prId = formatId('PR', startAt('PR'));
  const st1 = formatId('ST', st);
  const st2 = formatId('ST', st + 1);
  const stEnd = formatId('ST', st + 199);
  const acRef = formatId('AC', startAt('AC'));
  
  // Build steps inline - processes need nested structure.
  // The ID is the key; the schema has no `id` property on a process.
  const processContent = `
    name: ${JSON.stringify(displayName)}
    description: "TODO: Describe what this process achieves"
    level: 3
    steps:
      ${st1}:
        name: "Start"
        kind: start
        description: "Process entry point"
      ${st2}:
        name: "First Activity"
        kind: action
        description: "TODO: What happens in this step?"
        # duration: "1h"
        # RACI:
        #   responsible: [${acRef}]
      ${stEnd}:
        name: "End"
        kind: end
        description: "Process completes"
    links:
      - from: ${st1}
        to: ${st2}
      - from: ${st2}
        to: ${stEnd}`;
  
  // Return as raw YAML to preserve nesting
  return [{
    id: prId,
    properties: {
      __raw: processContent,
    },
  }];
}

/**
 * Generate actor items with different types.
 */
export function generateActorItems(
  section: typeof TEMPLATE_DATA[DocumentType]['sections'][number],
  startAt: (prefix: IdPrefix) => number
): SectionItem[] {
  const defaults = section.defaults || {};
  const ac = startAt('AC');
  
  return [
    {
      id: formatId('AC', ac),
      properties: {
        name: 'Process Owner',
        type: defaults.type ?? 'role',
        kind: defaults.kind ?? 'human',
        description: 'Responsible for process outcomes',
      },
    },
    {
      id: formatId('AC', ac + 10),
      properties: {
        name: 'Core System',
        type: 'system',
        kind: 'system',
        description: 'Primary application',
      },
    },
  ];
}

/**
 * Generate skill items.
 */
export function generateSkillItems(
  _section: typeof TEMPLATE_DATA[DocumentType]['sections'][number],
  startAt: (prefix: IdPrefix) => number
): SectionItem[] {
  return [
    {
      id: formatId('SK', startAt('SK')),
      properties: {
        name: 'Domain Expertise',
        description: 'Deep knowledge of the business domain',
      },
    },
  ];
}

/**
 * Generate hypothesis tree items with proper nested structure.
 */
export function generateHypothesisTreeItems(
  section: typeof TEMPLATE_DATA[DocumentType]['sections'][number],
  name: string,
  startAt: (prefix: IdPrefix) => number
): SectionItem[] {
  const displayName = formatDisplayName(name);
  const htId = formatId('HT', startAt('HT'));

  // Nodes are HY-keyed objects under root/children, not a list of {id, ...}.
  const hy = startAt('HY');
  const h1 = formatId('HY', hy);
  const h2 = formatId('HY', hy + 10);
  const h3 = formatId('HY', hy + 20);

  const treeContent = `
    name: ${JSON.stringify(`${displayName} Analysis`)}
    SCQH:
      situation: "TODO: Current state description"
      complication: "TODO: What problem exists?"
      question: "How can we improve?"
      hypothesis: "By doing X we can achieve Y"
    root:
      ${h1}:
        text: "Main hypothesis to validate"
        type: hypothesis
        status: untested
        children:
          ${h2}:
            text: "Sub-hypothesis 1"
            type: hypothesis
            status: untested
          ${h3}:
            text: "Sub-hypothesis 2"
            type: hypothesis
            status: untested`;
  
  return [{
    id: htId,
    properties: {
      __raw: treeContent,
    },
  }];
}
