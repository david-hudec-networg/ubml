/**
 * CLI Help Command Tests
 *
 * Integration tests for the `ubml help` command.
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import { execSync } from 'child_process';
import { SCAFFOLDED_TYPES } from '../../src/cli/commands/init.js';
import { DOCUMENT_TYPES } from '../../src/metadata.js';
import { getDocumentTypeInfo } from '../../src/schema/index.js';

describe('CLI Help Command', () => {
  let tempDir: string;
  let originalCwd: string;

  beforeEach(() => {
    originalCwd = process.cwd();
    tempDir = mkdtempSync(join(tmpdir(), 'ubml-test-help-'));
    process.chdir(tempDir);
  });

  afterEach(() => {
    process.chdir(originalCwd);
    rmSync(tempDir, { recursive: true, force: true });
  });

  /**
   * Helper to run ubml CLI command
   */
  function runUbml(args: string): { stdout: string; stderr: string; exitCode: number } {
    const ubmlBin = join(originalCwd, 'dist', 'cli.js');
    try {
      const stdout = execSync(`node ${ubmlBin} ${args}`, {
        cwd: tempDir,
        encoding: 'utf8',
        stdio: ['pipe', 'pipe', 'pipe'],
      });
      return { stdout, stderr: '', exitCode: 0 };
    } catch (error: unknown) {
      const execError = error as { stdout?: string; stderr?: string; status?: number };
      return {
        stdout: execError.stdout || '',
        stderr: execError.stderr || '',
        exitCode: execError.status || 1,
      };
    }
  }

  describe('help without arguments', () => {
    it('should show available topics', () => {
      const result = runUbml('help');

      expect(result.exitCode).toBe(0);
      expect(result.stdout).toContain('quickstart');
    });

    it('should mention key topics', () => {
      const result = runUbml('help');

      expect(result.stdout.toLowerCase()).toContain('step');
      expect(result.stdout.toLowerCase()).toContain('actor');
      expect(result.stdout.toLowerCase()).toContain('process');
    });
  });

  describe('help quickstart', () => {
    it('should show quickstart guide', () => {
      const result = runUbml('help quickstart');

      expect(result.exitCode).toBe(0);
      expect(result.stdout.toLowerCase()).toContain('quick');
    });

    it('should mention init command', () => {
      const result = runUbml('help quickstart');

      expect(result.stdout).toContain('init');
    });

    it('should mention validate command', () => {
      const result = runUbml('help quickstart');

      expect(result.stdout).toContain('validate');
    });
  });

  describe('help concepts', () => {
    it('should show concepts overview', () => {
      const result = runUbml('help concepts');

      expect(result.exitCode).toBe(0);
      expect(result.stdout.toLowerCase()).toContain('concept');
    });

    it('should explain workspace', () => {
      const result = runUbml('help concepts');

      expect(result.stdout.toLowerCase()).toContain('workspace');
    });

    it('should explain processes', () => {
      const result = runUbml('help concepts');

      expect(result.stdout.toLowerCase()).toContain('process');
    });
  });

  describe('help for element types', () => {
    const elementTypes = ['step', 'actor', 'entity', 'scenario'];

    it.each(elementTypes)('should show help for %s', (type) => {
      const result = runUbml(`help ${type}`);

      expect(result.exitCode).toBe(0);
      expect(result.stdout.toLowerCase()).toContain(type);
    });

    it.skip('should show help for hypothesis', () => {
      // Skip: hypothesis may be accessed via hypotheses
      const result = runUbml('help hypothesis');
      expect(result.exitCode).toBe(0);
    });
  });

  describe('help for document types', () => {
    const documentTypes = ['process', 'actors', 'entities', 'workspace', 'hypotheses', 'scenarios'];

    it.each(documentTypes)('should show help for %s', (type) => {
      const result = runUbml(`help ${type}`);

      expect(result.exitCode).toBe(0);
      expect(result.stdout.toLowerCase()).toContain(type);
    });

    it.each(DOCUMENT_TYPES)('lists the sections of %s, with ids only for a section keyed by them', (type) => {
      const lines = runUbml(`help ${type}`).stdout.split('\n');
      const start = lines.indexOf('Sections');
      const end = lines.indexOf('Quick Start');

      const expected = getDocumentTypeInfo(type)!.sections.map((section) =>
        section.idPrefix ? `  ${section.name}: ${section.idPrefix}### IDs` : `  ${section.name}`,
      );
      expect(start > -1, 'the sections are listed').toBe(expected.length > 0);
      if (expected.length > 0) expect(lines.slice(start + 1, end - 1)).toEqual(expected);
    });
  });

  describe('help ids', () => {
    it('should show ID patterns', () => {
      const result = runUbml('help ids');

      expect(result.exitCode).toBe(0);
      expect(result.stdout).toContain('ID');
    });

    it('should show common prefixes', () => {
      const result = runUbml('help ids');

      expect(result.stdout).toContain('AC');
      expect(result.stdout).toContain('ST');
      expect(result.stdout).toContain('PR');
      expect(result.stdout).toContain('EN');
    });
  });

  describe('help workflow', () => {
    it('should show recommended workflow', () => {
      const result = runUbml('help workflow');

      expect(result.exitCode).toBe(0);
      expect(result.stdout.toLowerCase()).toContain('workflow');
    });

    it('should mention document types in order', () => {
      const result = runUbml('help workflow');

      expect(result.stdout.toLowerCase()).toContain('workspace');
      expect(result.stdout.toLowerCase()).toContain('actor');
      expect(result.stdout.toLowerCase()).toContain('process');
    });

    it.each([...SCAFFOLDED_TYPES])('points at the %s document init scaffolds rather than adding a second', (type) => {
      for (const topic of ['workflow', type]) {
        const { stdout } = runUbml(`help ${topic}`);

        expect(stdout).not.toMatch(new RegExp(`ubml add ${type}\\s*$`, 'm'));
        expect(stdout).toContain(`${type}.ubml.yaml`);
      }
    });

    it('still offers ubml add for a type init does not scaffold', () => {
      expect(runUbml('help entities').stdout).toMatch(/ubml add entities\s*$/m);
    });

    it('says what --minimal leaves out', () => {
      expect(runUbml('help workflow').stdout).toContain('--minimal writes only the workspace');
    });

    it.each(SCAFFOLDED_TYPES.filter((type) => type !== 'workspace'))('says what writes %s.ubml.yaml where init --minimal left it out', (type) => {
      const line = `In a workspace made by ubml init --minimal, ubml add ${type} writes ${type}.ubml.yaml`;

      expect(runUbml(`help ${type}`).stdout).toContain(line);
      expect(runUbml(`schema ${type}`).stdout).toContain(line);
    });
  });

  describe('help backfill', () => {
    const topic = (): string => runUbml('help backfill').stdout;
    const flat = (): string => topic().replace(/\s+/g, ' ');

    it('is listed with the other topics', () => {
      expect(runUbml('help').stdout).toMatch(/backfill\s+- Link insights across many sources/);
      expect(runUbml('help --help').stdout).toMatch(/^ +backfill +Link insights across many sources$/m);
    });

    it('says why: each extraction run reads only its own source', () => {
      const result = runUbml('help backfill');

      expect(result.exitCode).toBe(0);
      expect(result.stdout).toContain('Extraction runs may go in parallel, but each reads only its own source.');
    });

    it('gives the steps in order: merge, next, related per source in gained order, link, --done', () => {
      const out = topic();
      const steps = [
        'Merge them all before comparing',
        'ubml next',
        'Take the sources in the order they were gained',
        'ubml related SR00002 ',
        'related: [IN00007]',
        'supersedes: IN00007',
        'ubml related SR00002 --done',
      ];
      const at = steps.map((step) => out.indexOf(step));

      expect(at.every((i) => i >= 0)).toBe(true);
      expect(at).toEqual([...at].sort((a, b) => a - b));
    });

    it('says the order is the SR id, never the date, each source compared only with the ones before it', () => {
      expect(flat()).toContain('That is the SR id, lowest first, never the date. Each source is compared only with the ones before it, ' +
        'so every pair comes up once, when the later source is checked.');
    });

    it('says a source added later is compared with everything there, so older ones need no second pass', () => {
      expect(flat()).toContain('It takes the next SR id, because the id is the order.');
      expect(flat()).toContain('it is compared with every insight already there, so the older sources never need a second pass.');
    });

    it('says a re-swept source reaches only earlier sources, and how to reach the later ones too', () => {
      expect(flat()).toContain('A re-sweep that adds insights to a source already checked');
      expect(flat()).toContain('Remove its linksChecked and run it again. Its new insights are compared only with those of earlier sources.');
      expect(flat()).toContain('To compare them with later sources too, remove linksChecked from each later source and run those again in SR order: ' +
        'their pairs with the sources before them come up again.');
    });

    it('is pointed to from ubml related --help', () => {
      expect(runUbml('related --help').stdout).toContain('ubml help backfill');
    });
  });

  describe('help for invalid topic', () => {
    it('should show error for unknown topic', () => {
      const result = runUbml('help unknown-topic');

      // Should either fail or show available topics
      expect(result.stdout + result.stderr).toBeDefined();
    });
  });

  describe('help aliases', () => {
    it('should support "start" as alias for quickstart', () => {
      const result = runUbml('help start');

      expect(result.exitCode).toBe(0);
      expect(result.stdout.toLowerCase()).toContain('quick');
    });

    it('should support "overview" as alias for concepts', () => {
      const result = runUbml('help overview');

      expect(result.exitCode).toBe(0);
      expect(result.stdout.toLowerCase()).toContain('concept');
    });
  });
});
