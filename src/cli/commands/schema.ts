/**
 * Schema command for UBML CLI.
 *
 * Provides interactive exploration of the UBML schema to help users
 * understand what they can model and how.
 *
 * @module ubml/cli/commands/schema
 */

import { Command } from 'commander';
import chalk from 'chalk';
import { getTypeString } from '../../schema/utils.js';
import {
  getAllDocumentTypes,
  getDocumentTypeInfo,
  getAllElementTypes,
  getElementTypeInfo,
  getSuggestedWorkflow,
  createDocumentYaml,
  getIdPrefixCategoryMap,
  getCommonProperties,
  type DocumentTypeInfo,
} from '../../schema/index.js';
import { DOCUMENT_TYPES, type DocumentType } from '../../metadata.js';
import { documentSchemas } from '../../generated/bundled.js';
import { INDENT, header, subheader, dim, success, highlight, code, descriptionLines } from '../formatters/text';
import { addCommandFor, fileNamesFor, minimalStartFor } from './init';

/** Where a property's description starts: under its name, one step in. */
const DESCRIPTION_INDENT = INDENT + INDENT + '  ';

/**
 * Get human-readable hint for common regex patterns.
 */
function getPatternHint(pattern: string): string | undefined {
  const hints: Record<string, string> = {
    '^[A-Z]{2}\\\\d{5,}$': 'Format: Two uppercase letters + 5+ digits',
    '^AC\\\\d{5,}$': 'Format: AC + 5+ digits (e.g., AC00001, AC00010)',
    '^ST\\\\d{5,}$': 'Format: ST + 5+ digits (e.g., ST00001, ST00010)',
    '^PR\\\\d{5,}$': 'Format: PR + 5+ digits (e.g., PR00001, PR00010)',
    '^EN\\\\d{5,}$': 'Format: EN + 5+ digits (e.g., EN00001, EN00010)',
    '^[0-9]+(\\\\.[0-9]+)?(min|h|d|wk|mo)$': 'Format: Number + unit (min/h/d/wk/mo)',
  };
  
  return hints[pattern];
}

// =============================================================================
// Display Functions
// =============================================================================

/**
 * Display overview of all document types.
 */
function displayOverview(): void {
  console.log();
  console.log(header('UBML Schema Overview'));
  console.log(dim('────────────────────────────────────────────────────────────'));
  console.log();
  console.log('UBML (Unified Business Modeling Language) uses YAML files to model');
  console.log('business processes, actors, entities, and more.');
  console.log();
  console.log(subheader('Document Types:'));
  console.log();

  const docTypes = getAllDocumentTypes();

  // Group by category using schema-derived categoryDisplayName
  const categoryOrder = ['core', 'analysis', 'strategy', 'advanced'];
  const grouped = new Map<string, DocumentTypeInfo[]>();

  for (const info of docTypes) {
    const displayName = info.categoryDisplayName;
    if (!grouped.has(displayName)) {
      grouped.set(displayName, []);
    }
    grouped.get(displayName)!.push(info);
  }

  // Sort each category by workflow order
  for (const types of grouped.values()) {
    types.sort((a, b) => a.workflowOrder - b.workflowOrder);
  }

  // Display in category order
  for (const category of categoryOrder) {
    const types = docTypes.filter((d) => d.category === category);
    if (types.length === 0) continue;

    const displayName = types[0].categoryDisplayName;
    console.log(INDENT + chalk.bold(displayName));
    for (const info of types.sort((a, b) => a.workflowOrder - b.workflowOrder)) {
      console.log(INDENT + INDENT + highlight(info.filePattern.padEnd(28)) + dim(info.title));
    }
    console.log();
  }

  console.log(dim('────────────────────────────────────────────────────────────'));
  console.log();
  console.log('Use ' + code('ubml schema <type>') + ' to see details about a document type.');
  console.log('Use ' + code('ubml schema --workflow') + ' to see the recommended modeling workflow.');
  console.log();
}

/**
 * Display recommended workflow for new users.
 */
function displayWorkflow(): void {
  console.log();
  console.log(header('Recommended UBML Workflow'));
  console.log(dim('────────────────────────────────────────────────────────────'));
  console.log();
  console.log('Follow these steps to build a complete business model:');
  console.log();

  const workflow = getSuggestedWorkflow();
  for (const step of workflow) {
    const info = getDocumentTypeInfo(step.type);
    if (!info) continue;
    console.log(
      INDENT +
        chalk.bold.green(`${step.step}.`) +
        ` Create ${highlight(info.filePattern)}`
    );
    console.log(INDENT + INDENT + dim(step.reason));
    console.log();
  }

  console.log(dim('────────────────────────────────────────────────────────────'));
  console.log();
  console.log('Quick start:');
  console.log(INDENT + code('ubml init my-project') + dim('        # Create a new workspace'));
  console.log(INDENT + code('cd my-project'));
  console.log(INDENT + code('ubml add') + dim('                   # See what you can add to it'));
  console.log(INDENT + code('ubml validate .') + dim('            # Validate all files'));
  console.log();
}

/**
 * Display detailed information about a document type.
 */
function displayDocumentType(type: DocumentType, options: { properties?: boolean; template?: boolean }): void {
  const info = getDocumentTypeInfo(type);
  if (!info) {
    console.error(`Unknown document type: ${type}`);
    return;
  }

  console.log();
  console.log(header(info.title));
  console.log(dim('────────────────────────────────────────────────────────────'));
  console.log();
  // The whole description says what the document is for and how it is used; the
  // short one stands in only for a schema that has none.
  const description = descriptionLines(info.fullDescription);
  for (const line of description.length > 0 ? description : [info.shortDescription]) {
    console.log(line);
  }
  console.log();
  console.log(subheader('File Pattern:') + ' ' + highlight(fileNamesFor(info.type)));
  console.log(subheader('Example:') + '      ' + code(info.exampleFilename));
  console.log();

  if (info.sections.length > 0) {
    console.log(subheader('Sections:'));
    console.log();
    for (const section of info.sections) {
      const prefix = section.idPrefix ? dim(` (${section.idPrefix}###)`) : '';
      const req = section.required ? success(' [required]') : '';
      console.log(INDENT + highlight(section.name) + prefix + req);
      console.log(INDENT + INDENT + dim(section.description));
    }
    console.log();
  }

  // Show element details if --properties flag is set
  if (options.properties) {
    displayElementProperties(info);
  }

  // Show template if --template flag is set
  if (options.template) {
    displayTemplate(type);
  }

  if (!options.template) {
    console.log(dim('────────────────────────────────────────────────────────────'));
    console.log();
    console.log('Use ' + code(`ubml schema ${type} --template`) + ' to see a starter template.');
    console.log('Use ' + code(`ubml schema ${type} --properties`) + ' to see all available properties.');
    const another = addCommandFor(type);
    if (another) console.log('Use ' + code(another) + ' to create a new file of this type.');
    const first = minimalStartFor(type);
    if (first) console.log('In a workspace made by ' + code('ubml init --minimal') + ', ' + code(first) + ` writes ${type}.ubml.yaml.`);
    console.log();
  }
}

/**
 * Display one property: its name and type, its description whole, then the short
 * facts that follow it (the values it takes, examples).
 *
 * A description of several lines is set off from the facts below it and from the
 * property after it, so where one ends and the next begins stays visible. One
 * line stays as compact as it was.
 */
function displayProperty(
  name: string,
  type: string,
  required: boolean,
  description: string,
  facts: string[] = [],
): void {
  const req = required ? success('*') : ' ';
  console.log(INDENT + INDENT + req + highlight(name.padEnd(20)) + dim(`<${type}>`));

  const lines = descriptionLines(description, DESCRIPTION_INDENT);
  for (const line of lines) {
    console.log(dim(line));
  }

  const setOff = lines.length > 1;
  if (setOff && facts.length > 0) {
    console.log();
  }
  for (const fact of facts) {
    console.log(fact);
  }
  if (setOff) {
    console.log();
  }
}

/**
 * Display element properties for a document type.
 */
function displayElementProperties(docInfo: DocumentTypeInfo): void {
  console.log(subheader('Element Properties:'));
  console.log();

  let hasProperties = false;

  for (const section of docInfo.sections) {
    if (!section.idPrefix) continue;

    // Find the corresponding element type
    const elementTypes = getAllElementTypes();
    const element = elementTypes.find((e) => e.prefix === section.idPrefix);
    if (!element) continue;

    const info = getElementTypeInfo(element.type);
    if (!info || info.properties.length === 0) continue;

    hasProperties = true;
    console.log(INDENT + chalk.bold(section.name) + dim(` (${section.idPrefix}###)`));
    console.log();

    for (const prop of info.properties) {
      const facts: string[] = [];
      if (prop.enumValues) {
        facts.push(DESCRIPTION_INDENT + dim('Values: ') + prop.enumValues.join(', '));
      }
      if (prop.examples && prop.examples.length > 0) {
        const examplesStr = prop.examples
          .slice(0, 3) // Show max 3 examples
          .map((ex) => (typeof ex === 'string' ? `"${ex}"` : JSON.stringify(ex)))
          .join(', ');
        facts.push(DESCRIPTION_INDENT + dim('Examples: ') + examplesStr);
      }
      if (prop.pattern) {
        const hint = getPatternHint(prop.pattern);
        if (hint) {
          facts.push(DESCRIPTION_INDENT + dim(hint));
        }
      }
      displayProperty(prop.name, prop.type, prop.required, prop.description, facts);
    }
    console.log();
  }

  // If no element properties found, show document-level properties
  if (!hasProperties) {
    console.log(INDENT + dim('Document properties (not element-based):'));
    console.log();
    
    // Get all properties from the document schema
    const schema = documentSchemas[docInfo.type] as Record<string, unknown> | undefined;
    if (schema) {
      const properties = (schema.properties ?? {}) as Record<string, Record<string, unknown>>;
      const required = (schema.required ?? []) as string[];
      
      // Use schema-derived common properties (no hardcoding!)
      const skipProps = getCommonProperties();
      
      for (const [propName, propSchema] of Object.entries(properties)) {
        if (skipProps.has(propName)) continue;
        
        displayProperty(
          propName,
          getTypeString(propSchema),
          required.includes(propName),
          (propSchema.description as string) ?? '',
        );
      }
      console.log();
    }
  }

  console.log(dim('* = required'));
  console.log();
}

/**
 * Display a template for a document type.
 */
function displayTemplate(type: DocumentType): void {
  console.log(subheader('Template:'));
  console.log();

  const template = createDocumentYaml(type, { useComments: true });
  // Colorize YAML output
  const lines = template.split('\n');
  for (const line of lines) {
    if (line.startsWith('#')) {
      console.log(dim(line));
    } else if (line.includes(':')) {
      const [key, ...rest] = line.split(':');
      const value = rest.join(':');
      console.log(highlight(key) + ':' + value);
    } else {
      console.log(line);
    }
  }
  console.log();
}

/**
 * Display all element types (ID patterns).
 */
function displayElements(): void {
  console.log();
  console.log(header('UBML Element Types'));
  console.log(dim('────────────────────────────────────────────────────────────'));
  console.log();
  console.log('Elements are identified by prefixed IDs. Each prefix indicates the type:');
  console.log();

  const elements = getAllElementTypes();

  // Get categories derived from schema (no hardcoding!)
  const categoryMap = getIdPrefixCategoryMap();

  for (const [categoryName, prefixes] of Object.entries(categoryMap)) {
    const items = elements.filter((e) => prefixes.includes(e.prefix));
    if (items.length === 0) continue;
    console.log(INDENT + chalk.bold(categoryName));
    for (const item of items) {
      console.log(
        INDENT + INDENT +
        code(item.prefix.padEnd(4)) +
        highlight(item.type.padEnd(16)) +
        dim(`Example: ${item.prefix}001`)
      );
    }
    console.log();
  }

  console.log(dim('────────────────────────────────────────────────────────────'));
  console.log();
  console.log('Use ' + code('ubml schema <type> --properties') + ' to see properties for a document type.');
  console.log();
}

// =============================================================================
// Command Definition
// =============================================================================

/**
 * Create the schema command.
 */
export function schemaCommand(): Command {
  const command = new Command('schema');

  command
    .description('Explore UBML schema and learn what you can model')
    .argument('[type]', 'Document type to show details for')
    .option('-w, --workflow', 'Show recommended modeling workflow')
    .option('-e, --elements', 'Show all element types and ID patterns')
    .option('-p, --properties', 'Show detailed property information')
    .option('-t, --template', 'Show a starter template for the type')
    .option('--json', 'Output in JSON format')
    .addHelpText('after', `
Examples:
  ${chalk.dim('# Show overview of all document types')}
  ubml schema

  ${chalk.dim('# Show recommended workflow for new users')}
  ubml schema --workflow

  ${chalk.dim('# Show details for process documents')}
  ubml schema process

  ${chalk.dim('# Show a template for a new process file')}
  ubml schema process --template

  ${chalk.dim('# Show all properties for actors')}
  ubml schema actors --properties

  ${chalk.dim('# Show all element ID patterns')}
  ubml schema --elements
`)
    .action((type: string | undefined, options: {
      workflow?: boolean;
      elements?: boolean;
      properties?: boolean;
      template?: boolean;
      json?: boolean;
    }) => {
      // JSON output mode
      if (options.json) {
        if (type && isValidDocumentType(type)) {
          const info = getDocumentTypeInfo(type as DocumentType);
          console.log(JSON.stringify(info, null, 2));
        } else {
          const allTypes = getAllDocumentTypes();
          console.log(JSON.stringify(allTypes, null, 2));
        }
        return;
      }

      // Workflow mode
      if (options.workflow) {
        displayWorkflow();
        return;
      }

      // Elements mode
      if (options.elements) {
        displayElements();
        return;
      }

      // Specific type mode
      if (type) {
        if (!isValidDocumentType(type)) {
          console.error(chalk.red(`Error: Unknown document type "${type}"`));
          console.error();
          console.error('Available types:');
          for (const t of DOCUMENT_TYPES) {
            console.error(INDENT + highlight(t));
          }
          process.exit(1);
        }

        displayDocumentType(type as DocumentType, {
          properties: options.properties,
          template: options.template,
        });
        return;
      }

      // Default: show overview
      displayOverview();
    });

  return command;
}

/**
 * Check if a string is a valid document type.
 */
function isValidDocumentType(type: string): boolean {
  return DOCUMENT_TYPES.includes(type as DocumentType);
}
