/**
 * Help command for UBML CLI.
 *
 * Unified help interface that consolidates documentation topics.
 * Topics are now derived from schema metadata.
 *
 * @module ubml/cli/commands/help
 */

import { Command } from 'commander';
import chalk from 'chalk';
import {
  getDocumentTypeInfo,
  getElementTypeInfo,
  getSuggestedWorkflow,
  getHelpTopicsByCategory,
  findHelpTopic,
  getIdPrefixCategoryMap,
  getConceptInfo,
  type HelpTopicCategory,
} from '../../schema/index.js';
import { 
  ID_PREFIXES, 
  ID_CONFIG, 
  type IdPrefix,
  type DocumentType,
} from '../../metadata.js';
import { INDENT, header, subheader, dim, code, highlight, descriptionLines } from '../formatters/text';
import { SCAFFOLDED_TYPES, addCommandFor, fileNamesFor, minimalStartFor } from './init';

// =============================================================================
// Helpers
// =============================================================================

function showTopicNotFound(topic: string): void {
  console.error(chalk.red(`Unknown topic: ${topic}`));
  console.error();
  console.error('Run ' + code('ubml help') + ' to see all topics.');
  process.exit(1);
}

// =============================================================================
// Topic Content
// =============================================================================

const TOPICS: Record<string, () => void> = {
  // Getting started
  quickstart: showQuickstart,
  start: showQuickstart,
  
  // Concepts
  concepts: showConcepts,
  overview: showConcepts,
  
  // Element types
  step: () => showElementHelp('step'),
  actor: () => showElementHelp('actor'),
  entity: () => showElementHelp('entity'),
  process: () => showDocumentHelp('process'),
  hypothesis: () => showElementHelp('hypothesis'),
  scenario: () => showElementHelp('scenario'),
  
  // Document types
  workspace: () => showDocumentHelp('workspace'),
  actors: () => showDocumentHelp('actors'),
  entities: () => showDocumentHelp('entities'),
  hypotheses: () => showDocumentHelp('hypotheses'),
  scenarios: () => showDocumentHelp('scenarios'),
  metrics: () => showDocumentHelp('metrics'),
  strategy: () => showDocumentHelp('strategy'),
  glossary: () => showDocumentHelp('glossary'),
  links: () => showDocumentHelp('links'),
  sources: () => showDocumentHelp('sources'),
  insights: () => showDocumentHelp('insights'),
  
  // Control flow concepts - use schema introspection
  blocks: () => showConceptHelp('Block'),
  phases: () => showConceptHelp('Phase'),
  usecases: () => showConceptHelp('UseCase'),
  
  // Reference
  ids: showIdPatterns,
  duration: showDurationFormats,
  raci: showRaciHelp,
  workflow: showWorkflow,
  backfill: showBackfill,
  
  // VS Code
  vscode: showVscodeHelp,
  editor: showVscodeHelp,
};

// =============================================================================
// Help Content Functions
// =============================================================================

function showQuickstart(): void {
  console.log();
  console.log(header('UBML Quick Start Guide'));
  console.log(dim('─'.repeat(60)));
  console.log();
  
  console.log(subheader('1. Initialize a Workspace'));
  console.log();
  console.log(INDENT + code('ubml init my-project') + dim('     # Scaffold - never write one by hand'));
  console.log(INDENT + code('cd my-project'));
  console.log(INDENT + dim('README.md says what each file holds and the order they are worked in'));
  console.log();

  console.log(subheader('2. Register the Evidence First'));
  console.log();
  console.log(INDENT + code('ubml import call.vtt sources/<name>.md') + dim('   # convert a transcript'));
  console.log(INDENT + dim('Record it in sources.ubml.yaml: what it is, when, who was there.'));
  console.log(INDENT + dim('The stored text is what every quote is checked against.'));
  console.log();

  console.log(subheader('3. Draw Claims From It'));
  console.log();
  console.log(INDENT + dim('One claim each, quoted verbatim, citing the source it came from.'));
  console.log(INDENT + code('ubml help insights') + dim('         # what a claim carries'));
  console.log();

  console.log(subheader('4. Walk Them With Somebody Who Was There'));
  console.log();
  console.log(INDENT + code('ubml walk next') + dim('             # the next claim, source beside it'));
  console.log(INDENT + code('ubml walk legend') + dim('           # what each status means'));
  console.log(INDENT + code('ubml walk set <id> validated'));
  console.log();

  console.log(subheader('5. Model What Was Settled'));
  console.log();
  console.log(INDENT + code('ubml add') + dim('                   # see what you can add'));
  console.log(INDENT + dim('Every element carries derivedFrom, naming the claim it rests on.'));
  console.log();

  console.log(subheader('6. Validate'));
  console.log();
  console.log(INDENT + code('ubml validate .') + dim('            # zero errors before anything is merged'));
  console.log(INDENT + code('ubml show tree') + dim('             # see the shape'));
  console.log();

  console.log(dim('\u2500'.repeat(60)));
  console.log(dim('A model built before its evidence is an opinion. Sources first, always.'));
  console.log(dim('More: ubml help <topic>  |  Topics: concepts, step, actor, ids'));
  console.log();
}

function showConcepts(): void {
  console.log();
  console.log(header('UBML Core Concepts'));
  console.log(dim('─'.repeat(60)));
  console.log();
  
  console.log(subheader('Workspace'));
  console.log(INDENT + 'The root of your UBML project. Contains metadata and');
  console.log(INDENT + 'references to other documents.');
  console.log(INDENT + dim('File: *.workspace.ubml.yaml'));
  console.log();
  
  console.log(subheader('Processes'));
  console.log(INDENT + 'Business workflows with steps, decisions, and links.');
  console.log(INDENT + 'Processes can be hierarchical (L1-L4) for detail levels.');
  console.log(INDENT + dim('File: ' + fileNamesFor('process')));
  console.log();
  
  console.log(subheader('Steps'));
  console.log(INDENT + 'Activities within a process:');
  console.log(INDENT + highlight('action') + INDENT + '- Work activity or task');
  console.log(INDENT + highlight('decision') + INDENT + '- Gateway/decision point');
  console.log(INDENT + highlight('start/end') + ' - Process boundaries');
  console.log(INDENT + highlight('wait') + INDENT + '  - Waiting for trigger');
  console.log();
  
  console.log(subheader('Actors'));
  console.log(INDENT + 'Who participates in processes:');
  console.log(INDENT + highlight('role') + INDENT + '- Job function (preferred for RACI)');
  console.log(INDENT + highlight('team') + INDENT + '- Department or group');
  console.log(INDENT + highlight('system') + '  - IT system or application');
  console.log(INDENT + highlight('external') + '- External party');
  console.log();
  
  console.log(subheader('Entities'));
  console.log(INDENT + 'Business objects that flow through processes.');
  console.log(INDENT + 'Documents, data objects, physical items.');
  console.log();
  
  console.log(dim('─'.repeat(60)));
  console.log(dim('More: ubml help <type>  |  Types: step, actor, process, entity'));
  console.log();
}

function showElementHelp(elementType: string): void {
  const info = getElementTypeInfo(elementType);
  if (!info) {
    console.error(chalk.red(`Unknown element type: ${elementType}`));
    return;
  }
  
  console.log();
  console.log(header(`${elementType.charAt(0).toUpperCase() + elementType.slice(1)} Reference`));
  console.log(dim('─'.repeat(60)));
  console.log();
  
  // Show properties
  console.log(subheader('Properties'));
  console.log();
  
  for (const prop of info.properties) {
    const req = prop.required ? chalk.red('*') : ' ';
    const typeInfo = prop.enumValues 
      ? prop.enumValues.slice(0, 5).join(' | ') + (prop.enumValues.length > 5 ? ' ...' : '')
      : prop.type;
    
    console.log(`${req} ${highlight(prop.name)}: ${typeInfo}`);
    
    if (prop.examples && prop.examples.length > 0) {
      const ex = prop.examples[0];
      const exStr = typeof ex === 'string' ? `"${ex}"` : JSON.stringify(ex);
      console.log(INDENT + dim('Example:') + ` ${exStr}`);
    }
  }
  
  console.log();
  console.log(dim('─'.repeat(60)));
  console.log(dim(`${chalk.red('*')} = required`));
  console.log();
}

function showDocumentHelp(docType: string): void {
  const info = getDocumentTypeInfo(docType as DocumentType);
  if (!info) {
    console.error(chalk.red(`Unknown document type: ${docType}`));
    return;
  }
  
  console.log();
  console.log(header(`${info.title} Document`));
  console.log(dim('─'.repeat(60)));
  console.log();
  // The whole description, as `ubml schema <type>` prints it; the short one
  // stands in only for a schema that has none.
  const description = descriptionLines(info.fullDescription);
  for (const line of description.length > 0 ? description : [info.shortDescription || 'No description available.']) {
    console.log(line);
  }
  console.log();
  
  console.log(subheader('File Pattern'));
  console.log(INDENT + fileNamesFor(docType as DocumentType));
  console.log();
  
  if (info.sections.length > 0) {
    console.log(subheader('Sections'));
    for (const section of info.sections) {
      // Only a section keyed by ids has a prefix; the others are plain properties.
      const ids = section.idPrefix ? `: ${dim(`${section.idPrefix}### IDs`)}` : '';
      console.log(INDENT + highlight(section.name) + ids);
    }
    console.log();
  }
  
  console.log(subheader('Quick Start'));
  for (const line of howToStart(docType as DocumentType)) console.log(INDENT + line);
  const first = minimalStartFor(docType as DocumentType);
  if (first) console.log(INDENT + dim('In a workspace made by ') + code('ubml init --minimal') + dim(', ') + code(first) + dim(` writes ${docType}.ubml.yaml`));
  console.log();
}

/**
 * Show help for a concept type (Block, Phase, etc.) by reading from schema.
 */
function showConceptHelp(conceptName: string): void {
  const info = getConceptInfo(conceptName);
  if (!info) {
    console.error(chalk.red(`Unknown concept type: ${conceptName}`));
    return;
  }
  
  console.log();
  console.log(header(`${conceptName} Reference`));
  console.log(dim('─'.repeat(60)));
  console.log();
  
  // Display the full description from the schema
  console.log(info.description);
  console.log();
  
  // Show key properties
  if (info.properties.length > 0) {
    console.log(subheader('Properties'));
    console.log();
    
    for (const prop of info.properties) {
      const req = prop.required ? chalk.red('*') : ' ';
      const typeInfo = prop.enumValues 
        ? prop.enumValues.slice(0, 5).join(' | ') + (prop.enumValues.length > 5 ? ' ...' : '')
        : prop.type;
      
      console.log(`${req} ${highlight(prop.name)}: ${typeInfo}`);
      
      // Show description if not too long
      const firstLine = prop.description.split('\n')[0];
      if (firstLine && firstLine.length < 80) {
        console.log(INDENT + dim(firstLine));
      }
      
      if (prop.default !== undefined) {
        console.log(INDENT + dim('Default:') + ` ${prop.default}`);
      }
    }
    console.log();
  }
  
  console.log(dim('─'.repeat(60)));
  console.log(dim(`${chalk.red('*')} = required`));
  console.log();
}


function showIdPatterns(): void {
  console.log();
  console.log(header('UBML ID Patterns'));
  console.log(dim('─'.repeat(60)));
  console.log();
  console.log(`Format: ${highlight('PREFIX')} + ${ID_CONFIG.digitLength} digits (e.g., AC00001, PR01000)`);
  console.log();
  
  // Get categories derived from schema (no hardcoding!)
  const categories = getIdPrefixCategoryMap();
  
  for (const [category, prefixes] of Object.entries(categories)) {
    console.log(subheader(category));
    for (const prefix of prefixes) {
      const type = ID_PREFIXES[prefix as IdPrefix];
      if (type) {
        console.log(INDENT + `${highlight(prefix)}##### - ${type}`);
      }
    }
    console.log();
  }
  
  console.log(dim('─'.repeat(60)));
  console.log(dim('Tip: Use gaps of 10 (AC00010, AC00020) for easy insertion'));
  console.log(dim('Get next ID: ubml nextid AC'));
  console.log();
}

function showDurationFormats(): void {
  console.log();
  console.log(header('Duration Formats'));
  console.log(dim('─'.repeat(60)));
  console.log();
  console.log('UBML uses ONE canonical duration format: number + unit');
  console.log(dim('(See P9.1: No Alternative Representations)'));
  console.log();
  
  console.log(subheader('Format: {number}{unit}'));
  console.log();
  console.log(INDENT + `${highlight('30min')}  - 30 minutes`);
  console.log(INDENT + `${highlight('2h')}     - 2 hours`);
  console.log(INDENT + `${highlight('1.5d')}   - 1.5 days (12 working hours)`);
  console.log(INDENT + `${highlight('1wk')}    - 1 week (5 working days)`);
  console.log(INDENT + `${highlight('3mo')}    - 3 months`);
  console.log();
  
  console.log(subheader('Available Units'));
  console.log();
  console.log(INDENT + `${highlight('min')} - minutes`);
  console.log(INDENT + `${highlight('h')}   - hours`);
  console.log(INDENT + `${highlight('d')}   - days (8 working hours)`);
  console.log(INDENT + `${highlight('wk')}  - weeks (5 working days)`);
  console.log(INDENT + `${highlight('mo')}  - months`);
  console.log();
  
  console.log(subheader('Decimals Supported'));
  console.log();
  console.log(INDENT + `${highlight('1.5h')}   - 1 hour 30 minutes`);
  console.log(INDENT + `${highlight('0.5d')}   - 4 hours (half day)`);
  console.log(INDENT + `${highlight('2.5wk')}  - 2 weeks 2.5 days`);
  console.log();
  
  console.log(dim('─'.repeat(60)));
  console.log(dim('Working day = 8 hours, Working week = 5 days'));
  console.log(dim('Use decimals for compound durations (1.5h not 1h30m)'));
  console.log();
}

function showRaciHelp(): void {
  console.log();
  console.log(header('RACI Matrix'));
  console.log(dim('─'.repeat(60)));
  console.log();
  console.log('RACI defines responsibility assignments for steps:');
  console.log();
  
  console.log(INDENT + `${highlight('R')}esponsible - Does the work (typically one actor)`);
  console.log(INDENT + `${highlight('A')}ccountable - Approves/signs off (exactly one actor)`);
  console.log(INDENT + `${highlight('C')}onsulted   - Provides input (two-way communication)`);
  console.log(INDENT + `${highlight('I')}nformed    - Kept up to date (one-way communication)`);
  console.log();
  
  console.log(subheader('Example'));
  console.log();
  console.log(dim(`  steps:
    ST00001:
      name: "Review Contract"
      kind: action
      RACI:
        responsible: [AC00001]  # Legal Counsel
        accountable: AC00002    # Department Head
        consulted: [AC00003]    # Finance
        informed: [AC00004]     # Stakeholder`));
  console.log();
  
  console.log(dim('─'.repeat(60)));
  console.log(dim('Note: responsible and consulted are arrays, accountable is single'));
  console.log();
}

function howToStart(type: DocumentType): string[] {
  const another = addCommandFor(type);
  if (!another) return [code('ubml init') + dim(` scaffolds ${type}.ubml.yaml - keep them all in it, each tagged by topic.`)];
  if (type === 'workspace') return [code(another) + dim(' writes <name>.workspace.ubml.yaml')];
  if (!(SCAFFOLDED_TYPES as readonly DocumentType[]).includes(type)) return [code(another)];
  const grow = type === 'process'
    ? 'with a first process; give each further process a file of its own:'
    : '- add to it; split it by business domain once it is too big to read in one go:';
  return [code('ubml init') + dim(` scaffolds ${type}.ubml.yaml ${grow}`), code(another)];
}

function showWorkflow(): void {
  console.log();
  console.log(header('Recommended Modeling Workflow'));
  console.log(dim('─'.repeat(60)));
  console.log();
  
  const workflow = getSuggestedWorkflow();
  let step = 1;
  
  for (const item of workflow) {
    const info = getDocumentTypeInfo(item.type);
    console.log(`${step}. ${highlight(item.type)} - ${info?.title || item.type}`);
    console.log(INDENT + dim(item.reason));
    for (const line of howToStart(item.type)) console.log(INDENT + line);
    console.log();
    step++;
  }
  
  console.log(dim('─'.repeat(60)));
  console.log(dim('ubml init --minimal writes only the workspace; ubml add <type> creates each of the others'));
  console.log(dim('This order minimizes forward references and validates progressively'));
  console.log();
}

function showBackfill(): void {
  // A command or YAML line with its note in a column of its own, as the other topics do by hand.
  const line = (indent: string, text: string, note: string, width: number): void =>
    console.log(indent + code(text) + dim(`${' '.repeat(width - text.length)}# ${note}`));

  console.log();
  console.log(header('Linking Insights Across Many Sources'));
  console.log(dim('─'.repeat(60)));
  console.log();
  console.log('Extraction runs may go in parallel, but each reads only its own source.');
  console.log('An insight that repeats, contradicts or settles one from another source');
  console.log('gets no link, and nothing says the comparison was never made.');
  console.log();

  console.log(subheader('1. Extract and merge every source first'));
  console.log(INDENT + 'Run the extractions side by side, one per source.');
  console.log(INDENT + 'Merge them all before comparing, so every insight is in the workspace.');
  console.log();

  console.log(subheader('2. See what is left'));
  line(INDENT, 'ubml next', 'sources not yet checked, lowest SR id first', 29);
  console.log();

  console.log(subheader('3. Take the sources in the order they were gained'));
  console.log(INDENT + 'That is the SR id, lowest first, never the date. Each source is compared');
  console.log(INDENT + 'only with the ones before it, so every pair comes up once, when the');
  console.log(INDENT + 'later source is checked.');
  line(INDENT, 'ubml related SR00002', 'per insight, the likeliest from earlier sources', 29);
  console.log(INDENT + 'Read each pair and link what is real:');
  line(INDENT + INDENT, 'related: [IN00007]', 'on either: a repeat or a contradiction', 21);
  line(INDENT + INDENT, 'supersedes: IN00007', 'on the newer: the claim it settles; retire that one', 21);
  console.log(INDENT + 'A candidate is a place to look, ranked by wording alone. Leave the rest.');
  console.log();

  console.log(subheader('4. Record the check'));
  line(INDENT, 'ubml related SR00002 --done', 'sets linksChecked on the source to today', 29);
  console.log();

  console.log(subheader('A source added later'));
  console.log(INDENT + 'It takes the next SR id, because the id is the order. Take steps 3 and 4');
  console.log(INDENT + 'for it: it is compared with every insight already there, so the older');
  console.log(INDENT + 'sources never need a second pass.');
  console.log();

  console.log(subheader('A re-sweep that adds insights to a source already checked'));
  console.log(INDENT + 'Remove its linksChecked and run it again. Its new insights are compared');
  console.log(INDENT + 'only with those of earlier sources. To compare them with later sources');
  console.log(INDENT + 'too, remove linksChecked from each later source and run those again in');
  console.log(INDENT + 'SR order: their pairs with the sources before them come up again.');
  console.log();

  console.log(dim('─'.repeat(60)));
  console.log(dim('A linked pair is not offered again; a checked source is not listed by ubml next.'));
  console.log(dim('More: ubml related --help'));
  console.log();
}

function showVscodeHelp(): void {
  console.log();
  console.log(header('VS Code Integration'));
  console.log(dim('─'.repeat(60)));
  console.log();
  
  console.log(subheader('Setup'));
  console.log(INDENT + '1. Install the ' + highlight('YAML') + ' extension by Red Hat');
  console.log(INDENT + '2. Run ' + code('ubml init') + ' to create .vscode/settings.json');
  console.log(INDENT + '3. Reload the window (Cmd+Shift+P → "Reload Window")');
  console.log();
  
  console.log(subheader('Features'));
  console.log(INDENT + '• ' + highlight('Autocomplete') + ' - Press Ctrl+Space in YAML files');
  console.log(INDENT + '• ' + highlight('Validation') + ' - Red squiggles show errors');
  console.log(INDENT + '• ' + highlight('Hover docs') + ' - Hover over properties for help');
  console.log(INDENT + '• ' + highlight('Formatting') + ' - Right-click → Format Document');
  console.log();
  
  console.log(subheader('Keyboard Shortcuts'));
  console.log(INDENT + `${highlight('Ctrl+Space')}  - Trigger autocomplete`);
  console.log(INDENT + `${highlight('Ctrl+.')}      - Quick fixes for errors`);
  console.log(INDENT + `${highlight('F2')}          - Rename symbol`);
  console.log();
  
  console.log(dim('─'.repeat(60)));
  console.log(dim('Tip: The YAML extension uses UBML schemas from ubml.talxis.com'));
  console.log();
}

function showTopicList(): void {
  console.log();
  console.log(header('UBML Help Topics'));
  console.log(dim('─'.repeat(60)));
  console.log();
  
  const topicsByCategory = getHelpTopicsByCategory();
  
  const categoryLabels: Record<HelpTopicCategory, string> = {
    'getting-started': 'Getting Started',
    'documents': 'Document Types',
    'elements': 'Elements',
    'reference': 'Reference',
  };

  const categoryOrder: HelpTopicCategory[] = ['getting-started', 'documents', 'elements', 'reference'];

  for (const category of categoryOrder) {
    const topics = topicsByCategory[category];
    if (topics.length === 0) continue;

    console.log(subheader(categoryLabels[category]));
    for (const topic of topics) {
      console.log(INDENT + `${highlight(topic.name.padEnd(12))} - ${topic.description}`);
    }
    console.log();
  }
  
  console.log(dim('─'.repeat(60)));
  console.log('Usage: ' + code('ubml help <topic>'));
  console.log();
}

// =============================================================================
// Command Definition
// =============================================================================

/**
 * Create the help command.
 */
export function helpCommand(): Command {
  const command = new Command('help');

  command
    .description('Show help for UBML topics')
    .argument('[topic]', 'Help topic (e.g., quickstart, step, ids)')
    .addHelpText('after', `
Examples:
  ${chalk.dim('# Show all topics')}
  ubml help

  ${chalk.dim('# Quick start guide')}
  ubml help quickstart

  ${chalk.dim('# Learn about steps')}
  ubml help step

  ${chalk.dim('# ID pattern reference')}
  ubml help ids

Topics:
  quickstart   Getting started guide
  concepts     Core UBML concepts
  step         Step properties and examples
  actor        Actor properties and types
  process      Process document structure
  ids          ID pattern reference
  duration     Duration format guide
  raci         RACI matrix explained
  backfill     Link insights across many sources
  vscode       VS Code integration
`)
    .action((topic?: string) => {
      if (!topic) {
        showTopicList();
        return;
      }
      
      const normalizedTopic = topic.toLowerCase();
      
      // First try schema-driven topic lookup
      const helpTopic = findHelpTopic(normalizedTopic);
      
      if (helpTopic) {
        switch (helpTopic.type) {
          case 'document':
            showDocumentHelp(helpTopic.name);
            break;
          case 'element':
            showElementHelp(helpTopic.name);
            break;
          case 'static': {
            // Static topics still use the TOPICS map for content
            const handler = TOPICS[helpTopic.name] ?? TOPICS[normalizedTopic];
            if (handler) {
              handler();
            } else {
              showTopicNotFound(topic);
            }
            break;
          }
        }
        return;
      }
      
      // Check hardcoded TOPICS
      const handler = TOPICS[normalizedTopic];
      if (handler) {
        handler();
      } else {
        showTopicNotFound(topic);
      }
    });

  return command;
}
