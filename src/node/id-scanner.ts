/**
 * UBML ID Scanner (Node.js)
 * 
 * Manages ID sequences for UBML workspaces.
 * 
 * Uses a git-ignored cache file (.ubml/id-cache.json) for fast next-ID
 * generation. Falls back to file scanning when cache is missing.
 */

import { readdirSync, readFileSync, writeFileSync, existsSync, mkdirSync } from 'fs';
import { dirname, join, relative, sep } from 'path';
import { parse as parseYaml } from 'yaml';
import {
  ID_CONFIG,
  ID_PREFIXES,
  formatId,
  parseIdNumber,
  getIdPrefix,
  isValidId,
  type IdPrefix,
} from '../metadata.js';

/**
 * ID statistics stored in workspace document.
 * Maps prefix to highest used ID number.
 */
export type IdStats = Partial<Record<IdPrefix, number>>;

/**
 * Result of scanning a workspace for IDs.
 */
export interface WorkspaceIdScan {
  /** All existing IDs grouped by prefix */
  idsByPrefix: Map<IdPrefix, Set<string>>;
  /** Total number of IDs found */
  totalCount: number;
  /** Files scanned */
  filesScanned: number;
  /** Files and folders that could not be read, so the ids in them are not counted */
  skipped: string[];
}

/**
 * Find the workspace file in a directory.
 * Returns the path to the workspace file, or undefined if not found.
 */
export function findWorkspaceFile(dir: string): string | undefined {
  try {
    const entries = readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isFile() && entry.name.endsWith('.workspace.ubml.yaml')) {
        return join(dir, entry.name);
      }
    }
    // Also check for workspace.ubml.yaml without prefix
    for (const entry of entries) {
      if (entry.isFile() && entry.name === 'workspace.ubml.yaml') {
        return join(dir, entry.name);
      }
    }
  } catch {
    // Directory doesn't exist or can't be read
  }
  return undefined;
}

/**
 * The nearest folder at or above dir that holds a workspace file: the workspace
 * dir belongs to.
 */
export function owningWorkspace(dir: string): string | undefined {
  for (let at = dir; ; at = dirname(at)) {
    if (findWorkspaceFile(at)) return at;
    if (dirname(at) === at) return undefined;
  }
}

/**
 * ID statistics cache file structure.
 * Stored in .ubml/id-cache.json (git-ignored).
 */
export interface IdStatsCache {
  version: number;
  maxIds: IdStats;
}

/**
 * Get the path to the ID cache file for a workspace.
 */
export function getIdCachePath(dir: string): string {
  return join(dir, '.ubml', 'id-cache.json');
}

/**
 * Ensure the .ubml directory exists.
 */
function ensureUbmlDir(dir: string): void {
  const ubmlDir = join(dir, '.ubml');
  if (!existsSync(ubmlDir)) {
    mkdirSync(ubmlDir, { recursive: true });
  }
}

/**
 * Read idStats from the cache file.
 * Returns undefined if cache file doesn't exist or is invalid.
 */
export function readIdStats(dir: string): IdStats | undefined {
  const cachePath = getIdCachePath(dir);
  
  try {
    if (!existsSync(cachePath)) {
      return undefined;
    }
    
    const content = readFileSync(cachePath, 'utf8');
    const cache = JSON.parse(content) as IdStatsCache;
    
    if (cache && cache.version === 1 && typeof cache.maxIds === 'object') {
      return cache.maxIds;
    }
  } catch {
    // File can't be read or parsed
  }
  return undefined;
}

/**
 * Write idStats to the cache file.
 * Creates the .ubml directory if it doesn't exist.
 */
export function writeIdStats(
  dir: string,
  stats: IdStats,
  options: {
    /**
     * Replace the cached value instead of keeping the larger of the two.
     * A scan of the files is authoritative and may legitimately be LOWER than
     * what is cached - after a branch switch, or when ids were deleted. Merging
     * there would keep a stale high-water mark forever, which is exactly what
     * the caller doing the scan is trying to correct.
     */
    replace?: boolean;
  } = {}
): boolean {
  try {
    ensureUbmlDir(dir);
    const cachePath = getIdCachePath(dir);

    // Merge with existing stats (only update, don't remove)
    const existingStats = readIdStats(dir) ?? {};
    const mergedStats: IdStats = { ...existingStats };

    for (const [prefix, value] of Object.entries(stats)) {
      const existingValue = mergedStats[prefix as IdPrefix] ?? 0;
      if (value !== undefined && (options.replace || value > existingValue)) {
        mergedStats[prefix as IdPrefix] = value;
      }
    }

    const cache: IdStatsCache = {
      version: 1,
      maxIds: mergedStats,
    };
    
    writeFileSync(cachePath, JSON.stringify(cache, null, 2), 'utf8');
    return true;
  } catch {
    return false;
  }
}

/**
 * Recursively extract all IDs from a YAML structure.
 */
function extractIdsFromContent(content: unknown): Set<string> {
  const ids = new Set<string>();

  function traverse(value: unknown): void {
    if (value && typeof value === 'object') {
      if (Array.isArray(value)) {
        for (const item of value) {
          traverse(item);
        }
      } else {
        for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
          // Check if key is an ID
          if (isValidId(key)) {
            ids.add(key);
          }
          traverse(val);
        }
      }
    }
  }

  traverse(content);
  return ids;
}

/**
 * Scan a workspace directory for all existing UBML IDs.
 * 
 * @param dir - The workspace directory to scan
 * @param skip - A file to leave out, such as one about to be overwritten
 * @returns Map of prefix to set of existing IDs
 */
export function scanWorkspaceIds(dir: string, skip?: string): WorkspaceIdScan {
  const idsByPrefix = new Map<IdPrefix, Set<string>>();
  let totalCount = 0;
  let filesScanned = 0;
  const skipped: string[] = [];

  // Initialize empty sets for all prefixes
  for (const prefix of Object.keys(ID_PREFIXES) as IdPrefix[]) {
    idsByPrefix.set(prefix, new Set());
  }

  // Find all UBML files
  function scanDirectory(currentDir: string): void {
    try {
      const entries = readdirSync(currentDir, { withFileTypes: true });
      
      for (const entry of entries) {
        const fullPath = join(currentDir, entry.name);
        
        if (entry.isDirectory() && !entry.name.startsWith('.')) {
          scanDirectory(fullPath);
        } else if (entry.isFile() && entry.name.endsWith('.ubml.yaml') && (skip === undefined || relative(skip, fullPath) !== '')) {
          try {
            const content = readFileSync(fullPath, 'utf8');
            const parsed = parseYaml(content);
            const ids = extractIdsFromContent(parsed);
            
            for (const id of ids) {
              const prefix = getIdPrefix(id);
              if (prefix) {
                idsByPrefix.get(prefix)?.add(id);
                totalCount++;
              }
            }
            filesScanned++;
          } catch {
            skipped.push(fullPath);
          }
        }
      }
    } catch (error) {
      // The folder asked for holds no ids if it is not there; any other that cannot be read may.
      if (currentDir !== dir || (error as { code?: string }).code !== 'ENOENT') skipped.push(currentDir);
    }
  }

  scanDirectory(dir);

  return { idsByPrefix, totalCount, filesScanned, skipped };
}

/**
 * What to tell a reader about the files and folders a scan of dir could not read,
 * or nothing when it read them all. Each is named by its path in dir, but dir
 * itself and the file to run ubml validate on by their path from cwd.
 */
export function skippedNote(scan: WorkspaceIdScan, dir: string, cwd: string = process.cwd()): string | undefined {
  if (scan.skipped.length === 0) return undefined;
  const shown = (path: string, from: string): string => relative(from, path).split(sep).join('/') || '.';
  const names = scan.skipped.map((path) => shown(path, path === dir ? cwd : dir)).join(', ');
  const them = scan.skipped.length === 1 ? 'it' : 'them';
  // ubml validate says why a file could not be read, and nothing about a folder.
  const files = scan.skipped.filter((path) => path.endsWith('.ubml.yaml')).map((path) => shown(path, cwd));
  const file = files.length === 1 && (/\s/.test(files[0]) ? `"${files[0]}"` : files[0]);
  const why = file ? ` Run ubml validate ${file} to see why.` : files.length > 0 ? ' Run ubml validate on each file to see why.' : '';
  return `Could not read ${names}, so the ids in ${them} are not counted.${why}`;
}

/**
 * The number that follows maxNum, the highest of a prefix: the next multiple of
 * 10 with gaps, or minStart while the prefix has no ids yet. minStart is only a
 * floor for an empty prefix: once ids exist the sequence continues from them, or
 * a workspace numbered from 1 gets a 989-wide hole and two disjoint ranges in
 * one document.
 */
export function nextIdNumber(
  maxNum: number,
  { useGaps = true, minStart = ID_CONFIG.addOffset }: { useGaps?: boolean; minStart?: number } = {}
): number {
  if (maxNum === 0) return minStart;
  return useGaps ? Math.ceil((maxNum + 1) / 10) * 10 : maxNum + 1;
}

/**
 * Get the next available ID for a prefix in a workspace.
 * 
 * Uses workspace idStats for fast lookup when available.
 * Falls back to file scanning when stats are missing.
 * 
 * @param prefix - The ID prefix (e.g., 'AC', 'PR')
 * @param dir - The workspace directory to scan
 * @param options - Options for ID generation
 * @returns The next available ID and whether stats were used
 */
export function getNextAvailableId(
  prefix: IdPrefix,
  dir: string,
  options: { 
    /** Use gaps of 10 for easier insertion */
    useGaps?: boolean;
    /** Minimum starting number (defaults to addOffset) */
    minStart?: number;
    /**
     * Record the returned ID as the new high-water mark.
     *
     * Only true when the caller is about to write that ID into a document.
     * Asking what the next ID would be must not consume it: a query that
     * mutates the cache returns a different answer every time it is asked, and
     * the caller has no way to tell that is happening.
     */
    updateStats?: boolean;
  } = {}
): { id: string; usedStats: boolean } {
  const { useGaps = true, minStart = ID_CONFIG.addOffset, updateStats = false } = options;
  
  // Try to use workspace stats first (fast path)
  const stats = readIdStats(dir);
  let maxNum: number;
  let usedStats = false;
  
  if (stats && typeof stats[prefix] === 'number') {
    // Use stored stats - assert type since we just checked
    maxNum = stats[prefix] as number;
    usedStats = true;
  } else {
    // Fall back to scanning (slow path)
    const scan = scanWorkspaceIds(dir);
    const existingIds = scan.idsByPrefix.get(prefix) ?? new Set();
    
    // Find the highest existing ID number
    maxNum = 0;
    for (const id of existingIds) {
      const num = parseIdNumber(id);
      if (num !== undefined && num > maxNum) {
        maxNum = num;
      }
    }
  }
  
  const nextNum = nextIdNumber(maxNum, { useGaps, minStart });
  const id = formatId(prefix, nextNum);
  
  // Update workspace stats
  if (updateStats) {
    const newMaxNum = parseIdNumber(id) ?? nextNum;
    writeIdStats(dir, { [prefix]: newMaxNum } as IdStats);
  }
  
  return { id, usedStats };
}

/**
 * Get a batch of next available IDs for multiple prefixes.
 * Useful when creating a template that needs multiple IDs.
 * 
 * Uses workspace idStats for fast lookup when available.
 * 
 * @param prefixes - Array of prefixes and counts needed
 * @param dir - The workspace directory to scan
 * @returns Map of prefix to array of available IDs
 */
export function getNextAvailableIds(
  prefixes: { prefix: IdPrefix; count: number }[],
  dir: string,
  options: { useGaps?: boolean; updateStats?: boolean } = {}
): Map<IdPrefix, string[]> {
  const { useGaps = true, updateStats = true } = options;
  const stats = readIdStats(dir);
  const result = new Map<IdPrefix, string[]>();
  const newStats: IdStats = {};
  
  // Only scan if we don't have stats for at least one prefix
  let scan: WorkspaceIdScan | undefined;
  
  for (const { prefix, count } of prefixes) {
    const ids: string[] = [];
    let maxNum: number;
    
    if (stats && typeof stats[prefix] === 'number') {
      // Use stored stats - assert type since we just checked
      maxNum = stats[prefix] as number;
    } else {
      // Fall back to scanning
      if (!scan) {
        scan = scanWorkspaceIds(dir);
      }
      const existingIds = scan.idsByPrefix.get(prefix) ?? new Set();
      maxNum = 0;
      for (const id of existingIds) {
        const num = parseIdNumber(id);
        if (num !== undefined && num > maxNum) {
          maxNum = num;
        }
      }
    }
    
    // Start where getNextAvailableId would
    let nextNum = nextIdNumber(maxNum, { useGaps });
    
    // Generate the requested number of IDs
    for (let i = 0; i < count; i++) {
      const id = formatId(prefix, nextNum);
      ids.push(id);
      nextNum += useGaps ? 10 : 1;
    }
    
    result.set(prefix, ids);
    
    // Track highest generated number for stats update
    if (ids.length > 0) {
      const lastId = ids[ids.length - 1];
      const lastNum = parseIdNumber(lastId);
      if (lastNum !== undefined) {
        newStats[prefix] = lastNum;
      }
    }
  }
  
  // Update workspace stats
  if (updateStats && Object.keys(newStats).length > 0) {
    writeIdStats(dir, newStats);
  }
  
  return result;
}

/** The highest id number of each prefix a scan found, for the prefixes it found any of. */
function highestIds(scan: WorkspaceIdScan): IdStats {
  const stats: IdStats = {};
  for (const [prefix, ids] of scan.idsByPrefix.entries()) {
    let maxNum = 0;
    for (const id of ids) {
      const num = parseIdNumber(id);
      if (num !== undefined && num > maxNum) {
        maxNum = num;
      }
    }
    if (maxNum > 0) {
      stats[prefix] = maxNum;
    }
  }
  return stats;
}

/**
 * Sync idStats from actual file contents.
 * Use this to initialize cache or recover from inconsistencies.
 * 
 * @param dir - The workspace directory to scan
 * @param scan - A scan of dir already made, so that it is not scanned twice
 * @returns The synced stats; after a scan that missed a file, the cache as it now stands, or none
 */
export function syncIdStats(dir: string, scan: WorkspaceIdScan = scanWorkspaceIds(dir)): IdStats {
  const stats = highestIds(scan);
  
  // Write to cache. A scan that read every file is authoritative, so replace
  // rather than merge - a merge would silently discard a corrected value that
  // is lower than the stale one, leaving syncids unable to repair the case it
  // exists for. A scan that missed a file only raises a cache that is there,
  // and makes none: the ids in that file may be higher than any it counted.
  const complete = scan.skipped.length === 0;
  if (Object.keys(stats).length > 0 && (complete || readIdStats(dir))) {
    writeIdStats(dir, stats, { replace: complete });
  }

  return complete ? stats : (readIdStats(dir) ?? {});
}

/**
 * Whether the id cache in dir holds what syncIdStats writes from scan: each
 * prefix the scan counted at its highest id, or at least that after a scan that
 * missed a file. It does not where the cache could not be written.
 */
export function syncedFrom(dir: string, scan: WorkspaceIdScan): boolean {
  const cached = readIdStats(dir) ?? {};
  const complete = scan.skipped.length === 0;
  return Object.entries(highestIds(scan)).every(([prefix, max = 0]) => {
    const held = cached[prefix as IdPrefix] ?? 0;
    return complete ? held === max : held >= max;
  });
}

/**
 * Check if an ID would conflict with existing IDs in the workspace.
 * 
 * @param id - The ID to check
 * @param dir - The workspace directory to scan
 * @returns True if the ID already exists
 */
export function checkIdConflict(id: string, dir: string): boolean {
  const prefix = getIdPrefix(id);
  if (!prefix) return false;
  
  const scan = scanWorkspaceIds(dir);
  return scan.idsByPrefix.get(prefix)?.has(id) ?? false;
}
