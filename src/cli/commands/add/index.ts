/**
 * Add command for UBML CLI.
 *
 * Creates new UBML document files with proper templates and structure.
 *
 * @module ubml/cli/commands/add
 */

import { Command } from 'commander';
import chalk from 'chalk';
import { existsSync, writeFileSync, readdirSync, mkdirSync } from 'fs';
import { join, resolve, basename, dirname, relative, sep } from 'path';
import { findWorkspaceFile, getIdCachePath, nextIdNumber, readIdStats, scanWorkspaceIds, skippedNote, syncedFrom, syncIdStats } from '../../../node/id-scanner';
import {
  getDocumentTypeInfo,
  getSuggestedNextStep,
} from '../../../schema/index.js';
import { 
  DOCUMENT_TYPES, 
  type DocumentType,
  detectDocumentType,
  parseIdNumber,
  type IdPrefix,
} from '../../../metadata.js';
import { INDENT, success, highlight, code, dim } from '../../formatters/text';
import { toKebabCase } from '../../../utils/index.js';
import { createCommentedTemplate } from './templates.js';
import { hasUbmlFiles, ONE_FILE_TYPES, PER_PROCESS_TYPES, SCAFFOLDED_TYPES } from '../init';

/**
 * Find existing UBML files in a directory.
 */
function findExistingUbmlFiles(dir: string): { path: string; type: DocumentType }[] {
  const files: { path: string; type: DocumentType }[] = [];

  try {
    const entries = readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isFile() && entry.name.endsWith('.ubml.yaml')) {
        const type = detectDocumentType(entry.name);
        if (type) {
          files.push({ path: join(dir, entry.name), type });
        }
      }
    }
  } catch {
    // Directory doesn't exist or can't be read
  }

  return files;
}

/**
 * The nearest folder at or above dir that holds a workspace file: the workspace
 * dir belongs to.
 */
function owningWorkspace(dir: string): string | undefined {
  for (let at = dir; ; at = dirname(at)) {
    if (findWorkspaceFile(at)) return at;
    if (dirname(at) === at) return undefined;
  }
}

/**
 * The UBML files of the workspace dir belongs to, in its folder and every folder
 * below but those holding a workspace of their own; outside a workspace, dir's.
 */
function workspaceFiles(dir: string): { path: string; type: DocumentType }[] {
  const top = owningWorkspace(dir);
  if (!top) return findExistingUbmlFiles(dir);
  const files: { path: string; type: DocumentType }[] = [];
  const visit = (at: string): void => {
    files.push(...findExistingUbmlFiles(at));
    try {
      for (const entry of readdirSync(at, { withFileTypes: true })) {
        const sub = join(at, entry.name);
        if (entry.isDirectory() && !entry.name.startsWith('.') && !findWorkspaceFile(sub)) visit(sub);
      }
    } catch {
      // A folder that cannot be read holds nothing to list.
    }
  };
  visit(top);
  return files;
}

/**
 * Get existing document types in the workspace.
 */
function getExistingTypes(dir: string): DocumentType[] {
  return [...new Set(workspaceFiles(dir).map((f) => f.type))];
}

/**
 * The command that makes a suggested document in dir: init makes the
 * workspace, or add where dir holds UBML files init will not write over, and
 * add makes the rest.
 */
function runFor(type: DocumentType, dir: string): string {
  if (type !== 'workspace') return `ubml add ${type}`;
  return hasUbmlFiles(dir) ? 'ubml add workspace' : 'ubml init .';
}

/**
 * Show what can be added and suggest next steps.
 */
function showWhatCanBeAdded(dir: string): void {
  const existingFiles = workspaceFiles(dir);
  const existingTypes = [...new Set(existingFiles.map((f) => f.type))];
  const top = owningWorkspace(dir) ?? dir;

  console.log();
  console.log(chalk.bold.cyan('UBML Document Types'));
  console.log(dim('────────────────────────────────────────────────────────────'));
  console.log();

  if (existingFiles.length > 0) {
    console.log(chalk.bold('Existing files:'));
    for (const file of existingFiles) {
      console.log(INDENT + success('✓') + ' ' + relative(top, file.path).split(sep).join('/') + dim(` (${file.type})`));
    }
    console.log();
  }

  // Show suggested next step
  const nextStep = getSuggestedNextStep(existingTypes);
  if (nextStep) {
    console.log(chalk.bold('Suggested next:'));
    const info = getDocumentTypeInfo(nextStep.type);
    if (info) {
      console.log(INDENT + highlight(nextStep.type) + ' - ' + info.title);
      console.log(INDENT + dim(nextStep.reason));
      console.log();
      console.log(INDENT + 'Run: ' + code(runFor(nextStep.type, dir)));
      console.log();
    }
  }

  console.log(chalk.bold('Available document types:'));
  console.log();

  for (const type of DOCUMENT_TYPES) {
    const info = getDocumentTypeInfo(type);
    if (!info) continue;
    const exists = existingTypes.includes(type);
    const marker = exists ? dim(' (exists)') : '';
    console.log(INDENT + highlight(type.padEnd(12)) + info.title + marker);
  }

  console.log();
  console.log(dim('────────────────────────────────────────────────────────────'));
  console.log();
  console.log('Usage: ' + code('ubml add <type> [name]'));
  console.log();
  console.log('Examples:');
  const example = (command: string, file: string): void => {
    console.log(INDENT + code(command.padEnd(36)) + dim(`# Creates ${file}`));
  };
  const unheld = DOCUMENT_TYPES.find((type) => type !== 'workspace' && !existingTypes.includes(type));
  if (unheld) example(`ubml add ${unheld}`, `${unheld}.ubml.yaml`);
  example('ubml add process order-fulfillment', 'order-fulfillment.process.ubml.yaml');
  console.log();
}

/**
 * The outermost folder at or above dir that holds a workspace file, since
 * `ubml validate` run there checks every file below it, nested workspaces too.
 */
function workspaceRoot(dir: string): string | undefined {
  let root: string | undefined;
  for (let at = dir; ; at = dirname(at)) {
    if (findWorkspaceFile(at)) root = at;
    if (dirname(at) === at) return root;
  }
}

/**
 * Where a new document's sample ids of each type start: where ubml nextid would,
 * after the highest id of that type under root, read from the files rather than
 * the id cache. The file being overwritten does not count, so --force keeps its ids.
 */
function sampleIdStarts(root: string, overwritten: string): (prefix: IdPrefix) => number {
  const scan = scanWorkspaceIds(root, overwritten);
  const note = skippedNote(scan, root);
  if (note) console.error(chalk.yellow(note));
  const { idsByPrefix } = scan;
  return (prefix) =>
    nextIdNumber([...(idsByPrefix.get(prefix) ?? [])].reduce((max, id) => Math.max(max, parseIdNumber(id) ?? 0), 0));
}

/**
 * Add a new UBML document file.
 */
function addDocument(
  type: DocumentType,
  name: string | undefined,
  options: { dir: string; force: boolean }
): void {
  const dir = resolve(options.dir);
  
  // Warn if not in a workspace
  if (!owningWorkspace(dir)) {
    console.log(chalk.yellow('Note: No workspace found. Run "ubml init ." first.'));
  }
  
  const info = getDocumentTypeInfo(type);
  if (!info) {
    console.error(chalk.red(`Error: Unknown document type: ${type}`));
    process.exit(1);
  }

  // Generate filename
  const named = name ? toKebabCase(name) : '';
  if (name && !named && /[\p{L}\p{N}]/u.test(name)) {
    console.error(chalk.red(`Error: No file name can be made from "${name}".`));
    console.error();
    console.error('Name it in Latin letters or digits; the name inside the file can say more.');
    process.exit(1);
  }
  const baseName = named || (type === 'workspace' ? basename(dir) || 'my-workspace' : '');
  const filename = baseName ? `${baseName}.${type}.ubml.yaml` : `${type}.ubml.yaml`;
  const filepath = join(dir, filename);

  const held = findExistingUbmlFiles(dir).filter((f) => f.type === type);
  const workspace = type === 'workspace' ? held.find((f) => f.path !== filepath || !options.force) : undefined;
  if (workspace) {
    console.error(chalk.red(`Error: This folder already has a workspace: ${basename(workspace.path)}`));
    console.error();
    console.error('A folder holds one workspace. Edit that one.');
    process.exit(1);
  }

  const oneFile = (ONE_FILE_TYPES as readonly DocumentType[]).includes(type);
  const sameType = type === 'workspace' || (named && !oneFile) ? undefined : workspaceFiles(dir).find((f) => f.type === type);
  if (sameType) {
    const article = /^[aeiou]/.test(type) ? 'an' : 'a';
    const where = relative(owningWorkspace(dir) ?? dir, sameType.path).split(sep).join('/');
    console.error(chalk.red(`Error: This workspace already has ${article} ${type} document: ${where}`));
    console.error();
    if (oneFile) {
      console.error(`Add to that one: a workspace keeps one ${type} file.`);
    } else if ((PER_PROCESS_TYPES as readonly DocumentType[]).includes(type)) {
      console.error(`One ${type} file per process, named for it:`);
      console.error(INDENT + code(`ubml add ${type} <name>`));
    } else {
      console.error('Add to that one; split it by business domain once it is too big to read in one go:');
      console.error(INDENT + code(`ubml add ${type} <domain>`));
    }
    process.exit(1);
  }

  // Check if file exists
  if (existsSync(filepath) && !options.force) {
    console.error(chalk.red(`Error: File already exists: ${filename}`));
    console.error();
    console.error('Use ' + code('--force') + ' to overwrite, or specify a different name:');
    console.error(INDENT + code(`ubml add ${type} my-custom-name`));
    process.exit(1);
  }

  // Create template - prefer commented template for better analyst guidance
  const root = workspaceRoot(dir) ?? dir;
  const content = createCommentedTemplate(type, (named && name) || baseName || type, sampleIdStarts(root, filepath));

  // Write file
  mkdirSync(dir, { recursive: true });
  writeFileSync(filepath, content);
  // An id cache left by `ubml syncids`, here or in a folder above, would otherwise hand out the ids just written.
  for (let at = dir; ; at = dirname(at)) {
    if (readIdStats(at)) {
      const scan = scanWorkspaceIds(at);
      syncIdStats(at, scan);
      if (!syncedFrom(at, scan)) {
        const cache = relative(process.cwd(), getIdCachePath(at)).split(sep).join('/');
        console.error(chalk.yellow(`Could not write ${cache}, so ubml nextid may hand out an id this file holds; run ubml syncids once it can be written.`));
      }
    }
    if (at === root || dirname(at) === at) break;
  }

  console.log();
  console.log(success('✓') + ' Created ' + highlight(filename));
  console.log();
  console.log(chalk.bold('File type:') + ' ' + info.title);
  console.log(chalk.bold('Location:') + '  ' + dim(filepath));
  console.log();

  // Show sections in the file
  if (info.sections.length > 0) {
    console.log(chalk.bold('Contains:'));
    for (const section of info.sections.filter((s) => s.idPrefix)) {
      console.log(INDENT + highlight(section.name) + dim(` (${section.idPrefix}###)`));
    }
    console.log();
  }

  // Show next steps
  console.log(chalk.bold('Next steps:'));
  console.log(INDENT + '1. Edit the template to match your business');
  console.log(INDENT + '2. Run ' + code('ubml validate .') + ' to check for errors');
  console.log();

  // Suggest what to add next
  const existingTypes = getExistingTypes(dir);
  existingTypes.push(type);
  const nextStep = getSuggestedNextStep(existingTypes);
  if (nextStep) {
    console.log(chalk.bold('Then:'));
    console.log(INDENT + 'Add ' + highlight(nextStep.type) + ' - ' + nextStep.reason);
    console.log(INDENT + 'Run: ' + code(runFor(nextStep.type, dir)));
    console.log();
  }
}

/**
 * Create the add command.
 */
export function addCommand(): Command {
  const command = new Command('add');
  const unscaffolded = DOCUMENT_TYPES.find((type) => !(SCAFFOLDED_TYPES as readonly DocumentType[]).includes(type));

  command
    .description('Add a new UBML document to your workspace')
    .argument('[type]', 'Document type to add')
    .argument('[name]', 'Name for the document (used in filename)')
    .option('-d, --dir <directory>', 'Directory to create the file in', '.')
    .option('-f, --force', 'Overwrite existing file', false)
    .addHelpText('after', `
Examples:
  ${chalk.dim('# Show available document types')}
  ubml add

  ${chalk.dim('# Add a document of a type init does not scaffold')}
  ubml add ${unscaffolded}

  ${chalk.dim('# Add a named process document beside the one init wrote')}
  ubml add process customer-onboarding

  ${chalk.dim('# Add actors to a subdirectory')}
  ubml add actors sales --dir ./sales

Document Types:
${DOCUMENT_TYPES.map(type => {
  const info = getDocumentTypeInfo(type);
  return `  ${type.padEnd(12)} ${info?.shortDescription ?? ''}`;
}).join('\n')}
`)
    .action((
      type: string | undefined,
      name: string | undefined,
      options: { dir: string; force: boolean }
    ) => {
      // If no type specified, show what can be added
      if (!type) {
        showWhatCanBeAdded(resolve(options.dir));
        return;
      }

      // Validate type
      if (!DOCUMENT_TYPES.includes(type as DocumentType)) {
        console.error(chalk.red(`Error: Unknown document type "${type}"`));
        console.error();
        console.error('Available types: ' + DOCUMENT_TYPES.join(', '));
        console.error();
        console.error('Run ' + code('ubml add') + ' to see details.');
        process.exit(1);
      }

      addDocument(type as DocumentType, name, options);
    });

  return command;
}
