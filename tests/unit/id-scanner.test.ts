/**
 * ID Scanner Tests
 *
 * Unit tests for the ID scanning and caching functionality.
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync, existsSync, writeFileSync, readFileSync, mkdirSync } from 'fs';
import { basename, dirname, join } from 'path';
import { tmpdir } from 'os';
import {
  scanWorkspaceIds,
  getNextAvailableId,
  getNextAvailableIds,
  checkIdConflict,
  readIdStats,
  writeIdStats,
  syncedFrom,
  syncIdStats,
  skippedNote,
  type IdStats,
} from '../../src/node/id-scanner.js';
import { serialize } from '../../src/index.js';

describe('ID Scanner', () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'ubml-test-id-scanner-'));
  });

  afterEach(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  /**
   * Helper to create a workspace file
   */
  function createWorkspaceFile(name: string = 'test'): string {
    const filename = `${name}.workspace.ubml.yaml`;
    const path = join(tempDir, filename);
    const content = serialize({
      ubml: '1.2',
      name: 'Test Workspace',
    });
    writeFileSync(path, content);
    return path;
  }

  /**
   * Helper to create a UBML file with IDs
   */
  function createFileWithIds(filename: string, ids: Record<string, unknown>): void {
    const path = join(tempDir, filename);
    const content = serialize({
      ubml: '1.2',
      ...ids,
    });
    writeFileSync(path, content);
  }

  /**
   * Helper to create cache file
   */
  function createCacheFile(stats: IdStats): void {
    const ubmlDir = join(tempDir, '.ubml');
    mkdirSync(ubmlDir, { recursive: true });
    const cachePath = join(ubmlDir, 'id-cache.json');
    writeFileSync(cachePath, JSON.stringify({
      version: 1,
      maxIds: stats,
    }, null, 2));
  }

  /**
   * Helper to read cache file
   */
  function readCacheFile(): IdStats | undefined {
    const cachePath = join(tempDir, '.ubml', 'id-cache.json');
    if (!existsSync(cachePath)) return undefined;
    const content = JSON.parse(readFileSync(cachePath, 'utf8'));
    return content.maxIds;
  }

  describe('readIdStats', () => {
    it('should return undefined when cache does not exist', () => {
      const stats = readIdStats(tempDir);
      expect(stats).toBeUndefined();
    });

    it('should read valid cache file', () => {
      createCacheFile({ AC: 5, PR: 10 });
      const stats = readIdStats(tempDir);
      expect(stats).toEqual({ AC: 5, PR: 10 });
    });

    it('should return undefined for invalid cache format', () => {
      const ubmlDir = join(tempDir, '.ubml');
      mkdirSync(ubmlDir, { recursive: true });
      const cachePath = join(ubmlDir, 'id-cache.json');
      writeFileSync(cachePath, 'invalid json');
      
      const stats = readIdStats(tempDir);
      expect(stats).toBeUndefined();
    });

    it('should return undefined for wrong cache version', () => {
      const ubmlDir = join(tempDir, '.ubml');
      mkdirSync(ubmlDir, { recursive: true });
      const cachePath = join(ubmlDir, 'id-cache.json');
      writeFileSync(cachePath, JSON.stringify({
        version: 2,
        maxIds: { AC: 5 },
      }));
      
      const stats = readIdStats(tempDir);
      expect(stats).toBeUndefined();
    });
  });

  describe('writeIdStats', () => {
    it('should create .ubml directory if it does not exist', () => {
      createWorkspaceFile();
      writeIdStats(tempDir, { AC: 5 });
      
      expect(existsSync(join(tempDir, '.ubml'))).toBe(true);
    });

    it('should write cache file with correct format', () => {
      createWorkspaceFile();
      writeIdStats(tempDir, { AC: 5, PR: 10 });
      
      const cache = readCacheFile();
      expect(cache).toEqual({ AC: 5, PR: 10 });
    });

    it('should merge with existing cache (keep higher values)', () => {
      createWorkspaceFile();
      createCacheFile({ AC: 10, PR: 5 });
      
      writeIdStats(tempDir, { AC: 5, PR: 10, ST: 15 });
      
      const cache = readCacheFile();
      expect(cache).toEqual({ AC: 10, PR: 10, ST: 15 });
    });

    it('should not decrease existing values', () => {
      createWorkspaceFile();
      createCacheFile({ AC: 20 });
      
      writeIdStats(tempDir, { AC: 10 });
      
      const cache = readCacheFile();
      expect(cache).toEqual({ AC: 20 });
    });
  });

  describe('scanWorkspaceIds', () => {
    it('should find no IDs in empty workspace', () => {
      createWorkspaceFile();
      
      const scan = scanWorkspaceIds(tempDir);
      
      expect(scan.totalCount).toBe(0);
      expect(scan.filesScanned).toBe(1);
    });

    it('should find IDs in process file', () => {
      createWorkspaceFile();
      createFileWithIds('process.ubml.yaml', {
        processes: {
          PR00001: { name: 'Process 1' },
          PR00002: { name: 'Process 2' },
        },
      });
      
      const scan = scanWorkspaceIds(tempDir);
      
      expect(scan.totalCount).toBe(2);
      expect(scan.idsByPrefix.get('PR')?.size).toBe(2);
      expect(scan.idsByPrefix.get('PR')?.has('PR00001')).toBe(true);
      expect(scan.idsByPrefix.get('PR')?.has('PR00002')).toBe(true);
    });

    it('should find IDs across multiple files', () => {
      createWorkspaceFile();
      createFileWithIds('process.ubml.yaml', {
        processes: {
          PR00001: { name: 'Process 1' },
        },
      });
      createFileWithIds('actors.ubml.yaml', {
        actors: {
          AC00001: { name: 'Actor 1' },
          AC00002: { name: 'Actor 2' },
        },
      });
      
      const scan = scanWorkspaceIds(tempDir);
      
      expect(scan.totalCount).toBe(3);
      expect(scan.idsByPrefix.get('PR')?.size).toBe(1);
      expect(scan.idsByPrefix.get('AC')?.size).toBe(2);
    });

    it('should find nested IDs in steps', () => {
      createWorkspaceFile();
      createFileWithIds('process.ubml.yaml', {
        processes: {
          PR00001: {
            name: 'Process 1',
            steps: {
              ST00001: { name: 'Step 1' },
              ST00002: { name: 'Step 2' },
            },
          },
        },
      });
      
      const scan = scanWorkspaceIds(tempDir);
      
      expect(scan.totalCount).toBe(3); // 1 process + 2 steps
      expect(scan.idsByPrefix.get('PR')?.size).toBe(1);
      expect(scan.idsByPrefix.get('ST')?.size).toBe(2);
    });

    it('names a file it cannot parse, and counts none of its ids', () => {
      createWorkspaceFile();
      writeFileSync(join(tempDir, 'invalid.ubml.yaml'), 'processes:\n  PR00099:\n    name: [Billing\n');

      const scan = scanWorkspaceIds(tempDir);

      expect(scan.skipped).toEqual([join(tempDir, 'invalid.ubml.yaml')]);
      expect(scan.totalCount).toBe(0);
      expect(skippedNote(scan, tempDir, tempDir)).toBe('Could not read invalid.ubml.yaml, so the ids in it are not counted. Run ubml validate invalid.ubml.yaml to see why.');
    });

    it('says nothing when it read every file', () => {
      createWorkspaceFile();

      expect(skippedNote(scanWorkspaceIds(tempDir), tempDir)).toBeUndefined();
    });

    it('points at ubml validate for a file it could not read, and not for a folder, which validate says nothing about', () => {
      createWorkspaceFile();
      const scan = scanWorkspaceIds(tempDir);

      expect(skippedNote({ ...scan, skipped: [join(tempDir, 'locked')] }, tempDir)).toBe('Could not read locked, so the ids in it are not counted.');
    });

    it('gives the ubml validate command from where it is run, quoting a path with a space', () => {
      createWorkspaceFile();
      const scan = { ...scanWorkspaceIds(tempDir), skipped: [join(tempDir, 'my docs', 'broken.process.ubml.yaml')] };

      expect(skippedNote(scan, tempDir, dirname(tempDir))).toBe(
        `Could not read my docs/broken.process.ubml.yaml, so the ids in it are not counted. Run ubml validate "${basename(tempDir)}/my docs/broken.process.ubml.yaml" to see why.`
      );
    });

    it('sends several files it could not read to ubml validate one by one', () => {
      createWorkspaceFile();
      const scan = { ...scanWorkspaceIds(tempDir), skipped: [join(tempDir, 'a.process.ubml.yaml'), join(tempDir, 'b.process.ubml.yaml')] };

      expect(skippedNote(scan, tempDir, tempDir)).toBe('Could not read a.process.ubml.yaml, b.process.ubml.yaml, so the ids in them are not counted. Run ubml validate on each file to see why.');
    });

    it('names the folder it was asked to scan when that cannot be read, and not one that is not there', () => {
      const file = join(tempDir, 'notes.txt');
      writeFileSync(file, '');

      expect(skippedNote(scanWorkspaceIds(file), file, tempDir)).toBe('Could not read notes.txt, so the ids in it are not counted.');
      expect(scanWorkspaceIds(join(tempDir, 'missing')).skipped).toEqual([]);
    });
  });

  describe('getNextAvailableId', () => {
    it('should generate first ID when no cache and no files', () => {
      createWorkspaceFile();
      
      const { id, usedStats } = getNextAvailableId('AC', tempDir, { updateStats: false });
      
      expect(id).toBe('AC01000'); // Default addOffset is 1000
      expect(usedStats).toBe(false);
    });

    it('should use cache when available', () => {
      createWorkspaceFile();
      createCacheFile({ AC: 1050 });
      
      const { id, usedStats } = getNextAvailableId('AC', tempDir, { updateStats: false });
      
      expect(id).toBe('AC01060'); // Rounded to next multiple of 10
      expect(usedStats).toBe(true);
    });

    it('should scan files when cache is missing', () => {
      createWorkspaceFile();
      createFileWithIds('actors.ubml.yaml', {
        actors: {
          AC01020: { name: 'Actor 1' },
        },
      });
      
      const { id, usedStats } = getNextAvailableId('AC', tempDir, { updateStats: false });
      
      expect(id).toBe('AC01030'); // Next multiple of 10 after 1020
      expect(usedStats).toBe(false);
    });

    it('should update cache when updateStats is true', () => {
      createWorkspaceFile();
      
      getNextAvailableId('AC', tempDir, { updateStats: true });
      
      const cache = readCacheFile();
      expect(cache).toBeDefined();
      expect(cache?.AC).toBe(1000);
    });

    it('should respect useGaps option', () => {
      createWorkspaceFile();
      createCacheFile({ AC: 1005 });
      
      const withGaps = getNextAvailableId('AC', tempDir, { useGaps: true, updateStats: false });
      expect(withGaps.id).toBe('AC01010'); // Rounded to 10
      
      const withoutGaps = getNextAvailableId('AC', tempDir, { useGaps: false, updateStats: false });
      expect(withoutGaps.id).toBe('AC01006'); // Exactly next
    });

    it('should respect minStart option', () => {
      createWorkspaceFile();

      const { id } = getNextAvailableId('AC', tempDir, { minStart: 2000, updateStats: false });

      expect(id).toBe('AC02000');
    });

    it('should not consume the ID it reports', () => {
      createWorkspaceFile();
      createCacheFile({ AC: 1050 });

      // Asking three times must answer the same three times: a query that
      // mutates the cache climbs, and the caller cannot tell.
      const first = getNextAvailableId('AC', tempDir).id;
      const second = getNextAvailableId('AC', tempDir).id;
      const third = getNextAvailableId('AC', tempDir).id;

      expect([first, second, third]).toEqual(['AC01060', 'AC01060', 'AC01060']);
      expect(readCacheFile()?.AC).toBe(1050);
    });

    it('should continue an existing low-numbered sequence instead of jumping to addOffset', () => {
      createWorkspaceFile();
      createFileWithIds('actors.ubml.yaml', {
        actors: {
          AC00011: { name: 'Actor 11' },
        },
      });

      const { id } = getNextAvailableId('AC', tempDir, { updateStats: false });

      // Not AC01000: minStart floors an empty workspace, not a continuation.
      expect(id).toBe('AC00020');
    });
  });

  describe('getNextAvailableIds', () => {
    it('should generate multiple IDs for same prefix', () => {
      createWorkspaceFile();
      
      const ids = getNextAvailableIds([{ prefix: 'AC', count: 3 }], tempDir, { updateStats: false });
      
      const acIds = ids.get('AC');
      expect(acIds).toBeDefined();
      expect(acIds?.length).toBe(3);
      expect(acIds).toEqual(['AC01000', 'AC01010', 'AC01020']);
    });

    it('should generate IDs for multiple prefixes', () => {
      createWorkspaceFile();
      
      const ids = getNextAvailableIds([
        { prefix: 'AC', count: 2 },
        { prefix: 'PR', count: 2 },
      ], tempDir, { updateStats: false });
      
      expect(ids.get('AC')).toEqual(['AC01000', 'AC01010']);
      expect(ids.get('PR')).toEqual(['PR01000', 'PR01010']);
    });

    it('starts after the highest id the files hold, where getNextAvailableId does', () => {
      createWorkspaceFile();
      createFileWithIds('actors.ubml.yaml', {
        actors: {
          AC00011: { name: 'Actor 11' },
        },
      });

      const ids = getNextAvailableIds([{ prefix: 'AC', count: 2 }], tempDir, { updateStats: false });

      expect(ids.get('AC')).toEqual(['AC00020', 'AC00030']);
      expect(ids.get('AC')?.[0]).toBe(getNextAvailableId('AC', tempDir).id);
    });

    it('should use cache when available', () => {
      createWorkspaceFile();
      createCacheFile({ AC: 1050 });
      
      const ids = getNextAvailableIds([{ prefix: 'AC', count: 2 }], tempDir, { updateStats: false });
      
      expect(ids.get('AC')).toEqual(['AC01060', 'AC01070']);
    });

    it('should update cache when updateStats is true', () => {
      createWorkspaceFile();
      
      getNextAvailableIds([{ prefix: 'AC', count: 3 }], tempDir, { updateStats: true });
      
      const cache = readCacheFile();
      expect(cache?.AC).toBe(1020); // Last generated ID
    });

    it('should respect useGaps option', () => {
      createWorkspaceFile();
      createCacheFile({ AC: 1000 });
      
      const withGaps = getNextAvailableIds([{ prefix: 'AC', count: 3 }], tempDir, { useGaps: true, updateStats: false });
      expect(withGaps.get('AC')).toEqual(['AC01010', 'AC01020', 'AC01030']);
      
      const withoutGaps = getNextAvailableIds([{ prefix: 'AC', count: 3 }], tempDir, { useGaps: false, updateStats: false });
      expect(withoutGaps.get('AC')).toEqual(['AC01001', 'AC01002', 'AC01003']);
    });
  });

  describe('syncIdStats', () => {
    it('raises the cache but lowers nothing when a file could not be read', () => {
      createWorkspaceFile();
      createCacheFile({ AC: 1020, PR: 5 });
      createFileWithIds('actors.ubml.yaml', {
        actors: {
          AC00011: { name: 'Actor 11' },
        },
      });
      createFileWithIds('process.ubml.yaml', {
        processes: {
          PR00030: { name: 'Process 30' },
        },
      });
      writeFileSync(join(tempDir, 'billing.actors.ubml.yaml'), 'actors: [AC01020');
      const scan = scanWorkspaceIds(tempDir);

      const stats = syncIdStats(tempDir, scan);

      expect(readCacheFile()).toEqual({ AC: 1020, PR: 30 });
      expect(stats).toEqual({ AC: 1020, PR: 30 });
      expect(syncedFrom(tempDir, scan)).toBe(true);
    });

    it('makes no cache from a scan that missed a file', () => {
      createWorkspaceFile();
      createFileWithIds('actors.ubml.yaml', {
        actors: {
          AC00011: { name: 'Actor 11' },
        },
      });
      writeFileSync(join(tempDir, 'billing.actors.ubml.yaml'), 'actors: [AC01020');

      expect(syncIdStats(tempDir)).toEqual({});
      expect(readCacheFile()).toBeUndefined();
    });

    it('should lower a cached value that is ahead of the files', () => {
      createWorkspaceFile();
      createCacheFile({ AC: 1020 });
      createFileWithIds('actors.ubml.yaml', {
        actors: {
          AC00011: { name: 'Actor 11' },
        },
      });

      const stats = syncIdStats(tempDir);

      // The scan is authoritative. Keeping the larger value leaves syncids
      // unable to repair the stale high-water mark it exists to repair.
      expect(stats.AC).toBe(11);
      expect(readCacheFile()?.AC).toBe(11);
    });

    it('should sync cache from files', () => {
      createWorkspaceFile();
      createFileWithIds('actors.ubml.yaml', {
        actors: {
          AC01020: { name: 'Actor 1' },
          AC01030: { name: 'Actor 2' },
        },
      });
      createFileWithIds('process.ubml.yaml', {
        processes: {
          PR01050: { name: 'Process 1' },
        },
      });
      
      const stats = syncIdStats(tempDir);
      
      expect(stats).toEqual({ AC: 1030, PR: 1050 });
      
      // Verify cache was written
      const cache = readCacheFile();
      expect(cache).toEqual({ AC: 1030, PR: 1050 });
    });

    it('should handle empty workspace', () => {
      createWorkspaceFile();
      
      const stats = syncIdStats(tempDir);
      
      expect(stats).toEqual({});
    });

    it('should update existing cache', () => {
      createWorkspaceFile();
      createCacheFile({ AC: 1000 });
      createFileWithIds('actors.ubml.yaml', {
        actors: {
          AC01050: { name: 'Actor 1' },
        },
      });
      
      syncIdStats(tempDir);
      
      const cache = readCacheFile();
      expect(cache?.AC).toBe(1050);
    });
  });

  describe('syncedFrom', () => {
    it('tells whether the cache holds what a sync from a scan writes', () => {
      createWorkspaceFile();
      createCacheFile({ AC: 5 });
      createFileWithIds('actors.ubml.yaml', {
        actors: {
          AC00011: { name: 'Actor 11' },
        },
      });
      const scan = scanWorkspaceIds(tempDir);

      expect(syncedFrom(tempDir, scan)).toBe(false);
      syncIdStats(tempDir, scan);
      expect(syncedFrom(tempDir, scan)).toBe(true);
    });
  });

  describe('checkIdConflict', () => {
    it('should return false for non-existent ID', () => {
      createWorkspaceFile();
      createFileWithIds('actors.ubml.yaml', {
        actors: {
          AC01000: { name: 'Actor 1' },
        },
      });
      
      const hasConflict = checkIdConflict('AC01010', tempDir);
      
      expect(hasConflict).toBe(false);
    });

    it('should return true for existing ID', () => {
      createWorkspaceFile();
      createFileWithIds('actors.ubml.yaml', {
        actors: {
          AC01000: { name: 'Actor 1' },
        },
      });
      
      const hasConflict = checkIdConflict('AC01000', tempDir);
      
      expect(hasConflict).toBe(true);
    });

    it('should return false for invalid ID', () => {
      createWorkspaceFile();
      
      const hasConflict = checkIdConflict('INVALID', tempDir);
      
      expect(hasConflict).toBe(false);
    });
  });

  describe('cache file format', () => {
    it('should create properly formatted cache file', () => {
      createWorkspaceFile();
      writeIdStats(tempDir, { AC: 1000, PR: 2000 });
      
      const cachePath = join(tempDir, '.ubml', 'id-cache.json');
      const content = JSON.parse(readFileSync(cachePath, 'utf8'));
      
      expect(content).toEqual({
        version: 1,
        maxIds: {
          AC: 1000,
          PR: 2000,
        },
      });
    });

    it('should be human-readable JSON', () => {
      createWorkspaceFile();
      writeIdStats(tempDir, { AC: 1000 });
      
      const cachePath = join(tempDir, '.ubml', 'id-cache.json');
      const content = readFileSync(cachePath, 'utf8');
      
      // Should be pretty-printed
      expect(content).toContain('\n');
      expect(content).toContain('  ');
    });
  });
});
